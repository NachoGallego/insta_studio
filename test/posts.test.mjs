import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBrand } from '../lib/brand.mjs';
import { validateBatch, validatePost, fullImagePrompt, IMAGE_SUFFIX, TEMPLATES } from '../lib/posts.mjs';

const root = fileURLToPath(new URL('./fixtures', import.meta.url));
const brand = loadBrand('acme', { root });
const stats = {
  demand: [{ category: 'Pintura', count: 22 }, { category: 'Fontanería', count: 6 }],
  supply: [{ category: 'Pintura', count: 8 }, { category: 'Fontanería', count: 0 }],
};
const TAGS = ['#One', '#Two', '#Three', '#Four', '#Five', '#Six', '#Seven', '#Ocho'];

function post(over = {}) {
  return {
    id: '01', audience: 'clientes', topic: 'humedades', category: 'Pintura', template: 'tip',
    headline: 'Headline', subline: 'Subline.', cta: 'Call to action', caption: 'Texto del post.',
    hashtags: TAGS, imagePrompt: 'A painter at work in a bright room', ...over,
  };
}
function batch(mutate) {
  const posts = [
    post({ id: '01' }),
    post({ id: '02', template: 'list', items: ['Uno', 'Dos', 'Tres'] }),
    post({ id: '03', template: 'cta' }),
    post({ id: '04', audience: 'profesionales', category: 'Fontanería' }),
    post({ id: '05', audience: 'profesionales', category: null }),
  ];
  const b = { date: '2026-11-30', posts };
  mutate?.(b);
  return b;
}
const check = (b, ctx = { brand, stats }) => validateBatch(b, ctx);
const hasError = (errors, re) => assert.ok(errors.some((e) => re.test(e)), `expected ${re} in ${JSON.stringify(errors)}`);

test('valid batch has no errors', () => {
  assert.deepEqual(check(batch()), []);
});

test('rejects unknown template and audience', () => {
  hasError(check(batch((b) => { b.posts[0].template = 'reel'; })), /^01: .*template/);
  hasError(check(batch((b) => { b.posts[0].audience = 'todos'; })), /^01: .*audience/);
});

test('rejects duplicate ids', () => {
  hasError(check(batch((b) => { b.posts[1].id = '01'; })), /duplicate id 01/);
});

test('rejects bad date', () => {
  hasError(check(batch((b) => { b.date = '30-11-2026'; })), /^batch: date/);
});

test('limits come from the brand', () => {
  hasError(check(batch((b) => { b.posts[0].headline = 'x'.repeat(61); })), /^01: headline/);
  hasError(check(batch((b) => { b.posts[0].subline = 'x'.repeat(91); })), /^01: subline/);
  const tight = { ...brand, limits: { ...brand.limits, headline: 5 } };
  hasError(check(batch(), { brand: tight, stats }), /^01: headline is 8 chars \(max 5\)/);
});

test('list template needs 3-5 items of at most 40 chars', () => {
  hasError(check(batch((b) => { b.posts[1].items = ['a', 'b']; })), /^02: items/);
  hasError(check(batch((b) => { delete b.posts[1].items; })), /^02: items/);
  hasError(check(batch((b) => { b.posts[1].items = ['a', 'b', 'x'.repeat(41)]; })), /^02: items/);
});

test('hashtags must be 8-15 well-formed tags', () => {
  hasError(check(batch((b) => { b.posts[0].hashtags = TAGS.slice(0, 7); })), /^01: hashtags/);
  hasError(check(batch((b) => { b.posts[0].hashtags = [...TAGS.slice(0, 7), 'Sevilla']; })), /^01: hashtags/);
  hasError(check(batch((b) => { b.posts[0].hashtags = [...TAGS.slice(0, 7), '#mal tag']; })), /^01: hashtags/);
});

test('requiresSupply audience cannot target a category with zero supply', () => {
  const errors = check(batch((b) => { b.posts[0].category = 'Fontanería'; }));
  hasError(errors, /^01: no supply for Fontanería; don't send clientes there/);
  // profesionales do not require supply
  assert.deepEqual(errors.filter((e) => e.startsWith('04:')), []);
});

test('without stats a zero-supply category is allowed', () => {
  assert.deepEqual(check(batch((b) => { b.posts[0].category = 'Fontanería'; }), { brand, stats: null }), []);
});

test('category not in brand categories is rejected', () => {
  hasError(check(batch((b) => { b.posts[0].category = 'Astronautas'; })), /^01: .*Astronautas/);
});

test('brand without categories rejects a non-null category', () => {
  const { categories, ...rest } = brand;
  const plain = { ...rest };
  hasError(check(batch(), { brand: plain, stats: null }), /^01: category/);
  const b = batch((x) => { x.posts.forEach((p) => { p.category = null; }); });
  assert.deepEqual(check(b, { brand: plain, stats: null }), []);
});

test('forbidden claims are rejected in any copy field with the brand reason', () => {
  for (const [field, text] of [['headline', 'Siempre gratis'], ['subline', 'es SIEMPRE  gratis'], ['cta', 'Siempregratis'], ['caption', 'Siempre gratis!']]) {
    const errs = check(batch((b) => { b.posts[3][field] = text; }));
    hasError(errs, new RegExp(`^04: ${field}: no free-forever claims \\("`));
  }
  hasError(check(batch((b) => { b.posts[1].items = ['Registro siempre gratis', 'b', 'c']; })), /^02: items: no free-forever claims/);
  hasError(check(batch((b) => { b.posts[3].hashtags = [...TAGS.slice(0, 7), '#SiempreGratis']; })), /^04: hashtags: no free-forever claims/);
});

test('error quotes the matched text', () => {
  hasError(check(batch((b) => { b.posts[3].caption = 'Es Siempre Gratis hoy'; })), /\("Siempre Gratis"\)/);
});

test('brand without forbidden rules never flags claims', () => {
  const open = { ...brand, forbiddenRes: [] };
  assert.deepEqual(check(batch((b) => { b.posts[3].caption = 'Siempre gratis'; }), { brand: open, stats }), []);
});

test('global-flag forbidden regex stays correct across repeated tests', () => {
  const g = { ...brand, forbiddenRes: [{ re: /siempre\s*gratis/gi, reason: 'no free-forever claims' }] };
  const b = batch((x) => { x.posts[3].caption = 'siempre gratis'; x.posts[4].caption = 'siempre gratis'; });
  for (let i = 0; i < 3; i++) {
    const errs = check(b, { brand: g, stats });
    hasError(errs, /^04: caption/);
    hasError(errs, /^05: caption/);
  }
});

test('allowed claims pass', () => {
  assert.deepEqual(check(batch((b) => { b.posts[3].caption = 'Registro gratis y sin comisiones.'; })), []);
});

test('empty image prompt is rejected', () => {
  hasError(check(batch((b) => { b.posts[0].imagePrompt = '  '; })), /^01: imagePrompt/);
});

test('mix error lists each audience with expected and actual counts', () => {
  const errs = check(batch((b) => { b.posts[3].audience = 'clientes'; }));
  hasError(errs, /^batch: .*clientes 3 expected, got 4.*profesionales 2 expected, got 1/);
  hasError(check(batch((b) => { b.posts.push(post({ id: '06' })); })), /^batch: /);
});

test('validatePost checks one post without the mix', () => {
  assert.deepEqual(validatePost(post(), { brand, stats }), []);
  hasError(validatePost(post({ headline: '' }), { brand, stats }), /^01: headline/);
});

test('fullImagePrompt trims and appends the fixed suffix', () => {
  const p = fullImagePrompt({ imagePrompt: ' a plumber ' });
  assert.ok(p.startsWith('a plumber'));
  assert.ok(p.endsWith(IMAGE_SUFFIX));
  assert.match(IMAGE_SUFFIX, /no text/);
  assert.deepEqual(TEMPLATES, ['tip', 'list', 'cta']);
});
