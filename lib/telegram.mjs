import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://api.telegram.org/bot';
const MAX_CAPTION = 1024; // Telegram's limit for a media caption

/**
 * Posts of a batch whose NN.png the owner kept, in id order, with the caption to send.
 * Throws (before anything is sent) on a missing NN.txt, an over-long caption, or no kept posts.
 * @returns {Array<{id: string, png: string, caption: string}>}
 */
export function keptPosts(dir, brandName) {
  const { posts } = JSON.parse(readFileSync(join(dir, 'posts.json'), 'utf8'));
  const kept = posts
    .filter((p) => existsSync(join(dir, `${p.id}.png`)))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => {
      const txt = join(dir, `${p.id}.txt`);
      if (!existsSync(txt)) throw new Error(`telegram: ${p.id}.txt (caption) is missing`);
      const caption = `${brandName} · Post ${p.id} · ${p.audience} · ${p.category ?? 'general'}\n\n${readFileSync(txt, 'utf8').trim()}`;
      if (caption.length > MAX_CAPTION) {
        throw new Error(`telegram: ${p.id} caption is ${caption.length} chars, Telegram allows ${MAX_CAPTION}`);
      }
      return { id: p.id, png: join(dir, `${p.id}.png`), caption };
    });
  if (!kept.length) throw new Error(`telegram: no PNGs to send in ${dir}`);
  return kept;
}

/** Calls a Bot API method. The token is in the URL, so it never goes into an error. */
export async function call(token, method, body, fetch) {
  let res;
  try {
    res = await fetch(`${API}${token}/${method}`, { method: 'POST', body });
  } catch {
    throw new Error(`telegram: network error calling ${method}`);
  }
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`telegram: ${json.description ?? `HTTP ${res.status}`}`);
  return json.result;
}

/**
 * Sends each kept PNG as a file (no recompression) with its caption to one chat, in order.
 * onSent(id) fires after each successful send, so a mid-batch failure still shows what arrived.
 * @returns {Promise<string[]>} ids sent
 */
export async function sendBatch(dir, { brandName, token, chatId, fetch = globalThis.fetch, onSent = () => {} }) {
  const posts = keptPosts(dir, brandName);
  const sent = [];
  for (const p of posts) {
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set('caption', p.caption);
    form.set('document', new Blob([readFileSync(p.png)], { type: 'image/png' }), `${p.id}.png`);
    await call(token, 'sendDocument', form, fetch);
    sent.push(p.id);
    onSent(p.id);
  }
  return sent;
}

/** Chats that recently messaged the bot — for finding TELEGRAM_CHAT_ID once. */
export async function chatIds(token, { fetch = globalThis.fetch } = {}) {
  const updates = await call(token, 'getUpdates', undefined, fetch);
  const chats = new Map();
  for (const u of updates) {
    const c = u.message?.chat;
    if (c && !chats.has(c.id)) chats.set(c.id, { id: c.id, name: c.title ?? [c.first_name, c.last_name].filter(Boolean).join(' ') });
  }
  return [...chats.values()];
}

/** Chat id for a brand: TELEGRAM_CHAT_ID_<ID> (upper-case, '-' → '_'), else the shared TELEGRAM_CHAT_ID. */
export function chatIdFor(brand, env) {
  const key = `TELEGRAM_CHAT_ID_${brand.id.toUpperCase().replace(/-/g, '_')}`;
  const id = env[key] || env.TELEGRAM_CHAT_ID;
  if (!id) throw new Error(`telegram: set ${key} or TELEGRAM_CHAT_ID in .env`);
  return id;
}
