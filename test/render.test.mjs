import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBatch } from '../lib/render.mjs';
import { loadBrand } from '../lib/brand.mjs';

const brand = loadBrand('acme', { root: fileURLToPath(new URL('./fixtures', import.meta.url)) });
const stats = {
  demand: [{ category: 'Pintura', count: 10 }],
  supply: [{ category: 'Pintura', count: 8 }, { category: 'Fontanería', count: 1 }],
};
const TAGS = ['#One', '#Two', '#Three', '#Four', '#Five', '#Six', '#Seven', '#Ocho'];
const post = (id, audience = 'clientes') => ({
  id, audience, topic: `tema ${id}`, category: 'Pintura', template: 'tip', headline: `Titular ${id}`, subline: 'Sub',
  cta: 'Call to action', caption: `Caption ${id}`, hashtags: TAGS, imagePrompt: `prompt ${id}`,
});
const validBatch = () => ({ date: '2026-11-30', posts: [post('01'), post('02'), post('03'), post('04', 'profesionales'), post('05', 'profesionales')] });

function setup(batch = validBatch()) {
  const dir = mkdtempSync(join(tmpdir(), 'insta-render-'));
  writeFileSync(join(dir, 'posts.json'), JSON.stringify(batch));
  const calls = [];
  const generate = async (prompt) => { calls.push(prompt); return Buffer.from('jpg'); };
  const compositor = { compose: async (p, b, img, out) => writeFileSync(out, 'png') };
  return { dir, calls, generate, compositor };
}

test('happy path renders every post with caption file and cached picture', async () => {
  const { dir, calls, generate, compositor } = setup();
  const res = await renderBatch(dir, { brand, generate, compositor, stats });
  assert.deepEqual(res, { ok: ['01', '02', '03', '04', '05'], failed: [] });
  const txt = readFileSync(join(dir, '01.txt'), 'utf8');
  assert.equal(txt, `Caption 01\n\n${TAGS.join(' ')}\n`);
  assert.ok(existsSync(join(dir, 'raw', '05.jpg')));
  assert.ok(existsSync(join(dir, '05.png')));
  assert.match(calls[0], /^prompt 01, photorealistic, no text/);
});

test('compose receives post, brand, image, output png and html work dir', async () => {
  const { dir, generate } = setup();
  const seen = [];
  const compositor = { compose: async (...a) => { seen.push(a); writeFileSync(a[3], 'png'); } };
  await renderBatch(dir, { brand, generate, compositor, stats });
  const [p, b, img, out, work] = seen[0];
  assert.equal(p.id, '01');
  assert.equal(b.id, 'acme');
  assert.equal(img, join(dir, 'raw', '01.jpg'));
  assert.equal(out, join(dir, '01.png'));
  assert.equal(work, join(dir, 'html'));
});

test('one failed picture does not stop the others', async () => {
  const { dir, compositor } = setup();
  const generate = async (prompt) => { if (prompt.startsWith('prompt 03')) throw new Error('flux: 429 rate limited'); return Buffer.from('jpg'); };
  const res = await renderBatch(dir, { brand, generate, compositor, stats });
  assert.deepEqual(res.ok, ['01', '02', '04', '05']);
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].id, '03');
  assert.match(res.failed[0].error, /429/);
  assert.ok(!existsSync(join(dir, '03.png')));
});

test('re-running reuses cached pictures', async () => {
  const { dir, calls, generate, compositor } = setup();
  await renderBatch(dir, { brand, generate, compositor, stats });
  calls.length = 0;
  await renderBatch(dir, { brand, generate, compositor, stats });
  assert.equal(calls.length, 0);
});

test('invalid batch is rejected before any picture is generated', async () => {
  const b = validBatch();
  b.posts.push(post('06'));
  const { dir, calls, generate, compositor } = setup(b);
  await assert.rejects(renderBatch(dir, { brand, generate, compositor, stats }), /posts\.json is invalid[\s\S]*batch: wrong mix/);
  assert.equal(calls.length, 0);
});

test('a failed re-render removes the stale PNG and caption', async () => {
  const { dir, generate, compositor } = setup();
  await renderBatch(dir, { brand, generate, compositor, stats });
  const failing = { compose: async (p, b, img, out) => { if (p.id === '02') throw new Error('02: headline overflows'); writeFileSync(out, 'png'); } };
  const res = await renderBatch(dir, { brand, generate, compositor: failing, stats });
  assert.deepEqual(res.failed.map((f) => f.id), ['02']);
  assert.ok(!existsSync(join(dir, '02.png')));
  assert.ok(!existsSync(join(dir, '02.txt')));
});
