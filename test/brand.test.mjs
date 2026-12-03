import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBrand, validateBrand, listBrands } from '../lib/brand.mjs';

const ROOT = fileURLToPath(new URL('./fixtures', import.meta.url));
const good = () => JSON.parse(readFileSync(join(ROOT, 'brands/acme/brand.json'), 'utf8'));

function tmpRoot(obj, folder = 'acme') {
  const root = mkdtempSync(join(tmpdir(), 'brand-'));
  mkdirSync(join(root, 'brands', folder), { recursive: true });
  writeFileSync(join(root, 'brands', folder, 'brand.json'), JSON.stringify(obj));
  return root;
}

test('fixture loads with batchSize 5 and default limits', () => {
  const b = loadBrand('acme', { root: ROOT });
  assert.equal(b.batchSize, 5);
  assert.deepEqual(b.limits, { headline: 60, subline: 90, item: 40, itemsMin: 3, itemsMax: 5, tagsMin: 8, tagsMax: 15 });
  assert.deepEqual(b.fontSlugs, { heading: 'sora', body: 'inter' });
  assert.equal(b.dir, join(ROOT, 'brands', 'acme'));
  assert.ok(b.forbiddenRes[0].re.test('SIEMPRE gratis'));
  assert.equal(b.forbiddenRes[0].reason, 'no free-forever claims');
});

test('limits override merges with defaults', () => {
  const o = good(); o.limits = { headline: 50 };
  const b = loadBrand('acme', { root: tmpRoot(o) });
  assert.equal(b.limits.headline, 50);
  assert.equal(b.limits.subline, 90);
});

test('bad id is rejected before touching the filesystem', () => {
  assert.throws(() => loadBrand('../x', { root: ROOT }), /invalid brand id/);
  assert.throws(() => loadBrand('A b', { root: ROOT }), /invalid brand id/);
});

test('unknown brand lists existing ones', () => {
  assert.throws(() => loadBrand('nope', { root: ROOT }), /unknown brand "nope" \(brands\/: acme\)/);
});

test('listBrands', () => {
  assert.deepEqual(listBrands({ root: ROOT }), ['acme']);
});

test('invalid regex names forbidden[0]', () => {
  const o = good(); o.forbidden = [{ pattern: '(', flags: 'i', reason: 'x' }];
  assert.ok(validateBrand(o).some((e) => e.startsWith('forbidden[0]')));
  assert.throws(() => loadBrand('acme', { root: tmpRoot(o) }), /brand\.json is invalid:\n {2}forbidden\[0\]/);
});

test('duplicate audience id', () => {
  const o = good(); o.audiences[1].id = 'clientes';
  assert.ok(validateBrand(o).some((e) => e.startsWith('audiences[1].id')));
});

test('zero count', () => {
  const o = good(); o.audiences[0].count = 0;
  assert.ok(validateBrand(o).some((e) => e.startsWith('audiences[0].count')));
});

test('bad hex colour names colors.primary', () => {
  const o = good(); o.colors.primary = 'navy';
  assert.ok(validateBrand(o).some((e) => e.startsWith('colors.primary')));
});

test('missing logo file', () => {
  const o = good(); o.logo = 'logo.svg';
  assert.throws(() => loadBrand('acme', { root: tmpRoot(o) }), /logo: file not found/);
});

test('id must equal folder name', () => {
  const o = good(); o.id = 'other';
  assert.throws(() => loadBrand('acme', { root: tmpRoot(o) }), /id: must equal folder name "acme"/);
});

test('telegramChatId is refused', () => {
  const o = good(); o.telegramChatId = '123';
  const errs = validateBrand(o);
  assert.ok(errs.includes('telegramChatId: chat ids belong in .env (TELEGRAM_CHAT_ID_<ID>)'));
  assert.ok(!errs.join('\n').includes('123'));
});

test('missing required fields are named', () => {
  const errs = validateBrand({});
  for (const f of ['id', 'name', 'language', 'locale', 'wordmark', 'colors', 'fonts', 'audiences', 'imageStyle'])
    assert.ok(errs.some((e) => e.startsWith(f)), f);
});

test('categories and limits validation', () => {
  const o = good(); o.categories = ['A', 'A']; o.limits = { headline: 0 };
  const errs = validateBrand(o);
  assert.ok(errs.some((e) => e.startsWith('categories')));
  assert.ok(errs.some((e) => e.startsWith('limits.headline')));
});

test('font names that could inject markup are rejected', () => {
  const o = good(); o.fonts.heading = 'X"><script>';
  assert.ok(validateBrand(o).includes('fonts.heading: letters, digits and spaces only'));
});

test('unknown colour key is rejected', () => {
  const o = good(); o.colors.evil = '#ffffff';
  assert.ok(validateBrand(o).includes('colors.evil: unknown colour key'));
});
