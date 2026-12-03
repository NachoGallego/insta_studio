import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBatch, fullImagePrompt } from './posts.mjs';

/**
 * posts.json → raw/NN.jpg (cached) → NN.png + NN.txt for every post.
 * One post failing doesn't stop the others.
 * @returns {Promise<{ok: string[], failed: {id: string, error: string}[]}>}
 */
export async function renderBatch(dir, { brand, generate, compositor, stats = null }) {
  const batch = JSON.parse(readFileSync(join(dir, 'posts.json'), 'utf8'));
  const errors = validateBatch(batch, { brand, stats });
  if (errors.length) throw new Error(`posts.json is invalid:\n  ${errors.join('\n  ')}`);

  const rawDir = join(dir, 'raw');
  mkdirSync(rawDir, { recursive: true });
  const ok = [];
  const failed = [];
  for (const post of batch.posts) {
    try {
      // A failed re-render must not leave the previous version behind to be sent/recorded.
      for (const ext of ['png', 'txt']) rmSync(join(dir, `${post.id}.${ext}`), { force: true });
      const raw = join(rawDir, `${post.id}.jpg`);
      if (!existsSync(raw)) writeFileSync(raw, await generate(fullImagePrompt(post)));
      await compositor.compose(post, brand, raw, join(dir, `${post.id}.png`), join(dir, 'html'));
      writeFileSync(join(dir, `${post.id}.txt`), `${post.caption}\n\n${post.hashtags.join(' ')}\n`);
      ok.push(post.id);
    } catch (e) {
      failed.push({ id: post.id, error: e.message });
    }
  }
  return { ok, failed };
}
