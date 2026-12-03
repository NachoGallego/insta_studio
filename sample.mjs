// Render one sample post per template.  Usage: node sample.mjs <brand>
// Writes brands/<id>/out/sample/{posts.json,NN.png,NN.txt}; one generated picture, cached and reused.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from './lib/env.mjs';
import { loadBrand } from './lib/brand.mjs';
import { generateImage } from './lib/flux.mjs';
import { openCompositor } from './lib/compose.mjs';
import { fullImagePrompt, validatePost } from './lib/posts.mjs';
import { samplePosts } from './lib/sample.mjs';

const [brandId] = process.argv.slice(2);
if (!brandId) {
  console.error('Usage: node sample.mjs <brand>');
  process.exit(1);
}
try {
  const brand = loadBrand(brandId);
  const posts = samplePosts(brand);
  const errors = posts.flatMap((p) => validatePost(p, { brand, stats: null }));
  if (errors.length) throw new Error(`sample posts are invalid:\n  ${errors.join('\n  ')}`);
  const env = loadEnv(['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']);
  const dir = join(brand.dir, 'out', 'sample');
  mkdirSync(join(dir, 'raw'), { recursive: true });
  writeFileSync(join(dir, 'posts.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), posts }, null, 2));
  const raw = join(dir, 'raw', 'sample.jpg');
  if (!existsSync(raw)) {
    writeFileSync(raw, await generateImage(fullImagePrompt(posts[0]), { accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN }));
  }
  const compositor = await openCompositor();
  try {
    for (const p of posts) {
      await compositor.compose(p, brand, raw, join(dir, `${p.id}.png`), join(dir, 'html'));
      writeFileSync(join(dir, `${p.id}.txt`), `${p.caption}\n\n${p.hashtags.join(' ')}\n`);
      console.log(`✓ ${p.id}  ${join(dir, `${p.id}.png`)}`);
    }
  } finally {
    await compositor.close();
  }
} catch (e) {
  console.error(`sample: ${e.message}`);
  process.exit(1);
}
