import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadBrand } from '../lib/brand.mjs';
import { validatePost, TEMPLATES } from '../lib/posts.mjs';
import { samplePosts } from '../lib/sample.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const brand = loadBrand('acme', { root: join(REPO, 'test/fixtures') });

test('one sample post per template, ids 01-03, audiences cycle, cta from audience', () => {
  const posts = samplePosts(brand);
  assert.deepEqual(posts.map((p) => p.id), ['01', '02', '03']);
  assert.deepEqual(posts.map((p) => p.template), TEMPLATES);
  posts.forEach((p, i) => {
    const a = brand.audiences[i % brand.audiences.length];
    assert.equal(p.audience, a.id);
    assert.equal(p.cta, a.cta);
    assert.equal(p.category, null);
    assert.equal(p.imagePrompt, brand.imageStyle);
  });
});

test('every sample post passes per-post validation', () => {
  for (const p of samplePosts(brand)) assert.deepEqual(validatePost(p, { brand, stats: null }), []);
});

test('respects custom limits', () => {
  const b = { ...brand, limits: { ...brand.limits, headline: 20, subline: 30, item: 10, itemsMin: 2, itemsMax: 2, tagsMin: 3, tagsMax: 4 } };
  for (const p of samplePosts(b)) assert.deepEqual(validatePost(p, { brand: b, stats: null }), []);
});
