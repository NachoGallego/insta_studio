// posts.json → PNGs.  Usage: node render.mjs <brand> <dir>
// <dir> must contain posts.json; stats.json is used when present. Re-runnable: cached pictures in <dir>/raw are reused.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from './lib/env.mjs';
import { loadBrand } from './lib/brand.mjs';
import { generateImage } from './lib/flux.mjs';
import { openCompositor } from './lib/compose.mjs';
import { renderBatch } from './lib/render.mjs';

const [brandId, dir] = process.argv.slice(2);
if (!brandId || !dir) {
  console.error('Usage: node render.mjs <brand> <dir>');
  process.exit(1);
}
try {
  const brand = loadBrand(brandId);
  const env = loadEnv(['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']);
  const statsPath = join(dir, 'stats.json');
  const stats = existsSync(statsPath) ? JSON.parse(readFileSync(statsPath, 'utf8')) : null;
  const generate = (prompt) => generateImage(prompt, { accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN });
  const compositor = await openCompositor();
  try {
    const { ok, failed } = await renderBatch(dir, { brand, generate, compositor, stats });
    for (const id of ok) console.log(`✓ ${id}  ${join(dir, `${id}.png`)}`);
    for (const f of failed) console.log(`✗ ${f.id}  ${f.error}`);
    if (failed.length) process.exitCode = 1;
  } finally {
    await compositor.close();
  }
} catch (e) {
  console.error(`render: ${e.message}`);
  process.exit(1);
}
