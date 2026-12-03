import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBrand } from './brand.mjs';
import { fontFaces, HEADING_WEIGHTS, BODY_WEIGHTS } from './template.mjs';
import { call, chatIdFor } from './telegram.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const CF_KEYS = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'];

/**
 * Is a brand ready to render and send? Collects every problem instead of stopping at the first.
 * env: already-read keys (missing ones are reported). Live calls are skipped when their keys are missing.
 * Problems name keys, never values.
 * @returns {Promise<string[]>} empty = ok
 */
export async function checkBrand(id, { root = process.env.INSTA_ROOT || REPO, env = {}, fetch = globalThis.fetch } = {}) {
  const problems = [];
  let brand = null;
  try {
    brand = loadBrand(id, { root });
  } catch (e) {
    problems.push(...e.message.split('\n').map((l) => l.trim()).filter(Boolean));
  }

  if (brand) {
    const seen = new Set();
    for (const [name, slug, w] of fontFaces(brand)) {
      const pkg = join(root, 'node_modules/@fontsource', slug);
      if (!existsSync(join(pkg, 'package.json'))) {
        if (!seen.has(`pkg:${slug}`)) problems.push(`font "${name}" is not installed (run: npm i @fontsource/${slug})`);
        seen.add(`pkg:${slug}`);
      } else if (!existsSync(join(pkg, `${w}.css`)) && !seen.has(`${slug}:${w}`)) {
        seen.add(`${slug}:${w}`);
        const need = name === brand.fonts.heading && slug === brand.fontSlugs.heading ? HEADING_WEIGHTS : BODY_WEIGHTS;
        problems.push(`font "${name}" has no ${w} weight; pick a font with weights ${need.join(', ')} (heading 600/700, body 400/600/700)`);
      }
    }
  }

  const cfMissing = CF_KEYS.filter((k) => !env[k]);
  if (cfMissing.length) problems.push(`.env is missing ${cfMissing.join(', ')}`);
  const tgOk = !!env.TELEGRAM_BOT_TOKEN;
  if (!tgOk) problems.push('.env is missing TELEGRAM_BOT_TOKEN');
  let chatId = null;
  if (brand) {
    try { chatId = chatIdFor(brand, env); } catch (e) { problems.push(`.env: ${e.message.replace(/^telegram: /, '')}`); }
  }

  if (!cfMissing.length) {
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/models/search?per_page=1`, {
        headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) problems.push(`cloudflare: ${json.errors?.[0]?.message ?? `HTTP ${res.status}`}`);
    } catch {
      problems.push('cloudflare: network error');
    }
  }

  if (tgOk && chatId) {
    try {
      await call(env.TELEGRAM_BOT_TOKEN, 'getMe', undefined, fetch);
      const form = new FormData();
      form.set('chat_id', String(chatId));
      form.set('text', `insta-studio connected: ${brand.name}`);
      await call(env.TELEGRAM_BOT_TOKEN, 'sendMessage', form, fetch);
    } catch (e) {
      problems.push(e.message);
    }
  }
  return problems;
}
