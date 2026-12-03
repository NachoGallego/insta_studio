import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, cpSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildHtml } from '../lib/template.mjs';
import { loadBrand } from '../lib/brand.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures', import.meta.url));
const brand = loadBrand('acme', { root: fixtures });
const base = {
  id: '01', audience: 'clientes', topic: 't', category: 'Fontanería', template: 'tip',
  headline: '¿Goteras? <Llama> & "arregla"', subline: 'Sub', cta: 'Encuentra tu profesional en example.com',
  caption: 'c', hashtags: [], imagePrompt: 'p',
};
const opts = { imageUrl: 'file:///tmp/raw/01.jpg', root, brand };

test('text is HTML-escaped', () => {
  const html = buildHtml(base, opts);
  assert.ok(html.includes('¿Goteras? &lt;Llama&gt; &amp; &quot;arregla&quot;'));
  assert.ok(!html.includes('<Llama>'));
});

test('list items become one escaped <li> each', () => {
  const html = buildHtml({ ...base, template: 'list', items: ['Uno', 'Dos & tres', 'Cuatro', 'Cinco'] }, opts);
  assert.equal(html.match(/<li>/g).length, 4);
  assert.ok(html.includes('<li>Dos &amp; tres</li>'));
});

for (const template of ['tip', 'list', 'cta']) {
  test(`${template} template is fully filled and marks fit boxes`, () => {
    const html = buildHtml({ ...base, template, items: ['a', 'b', 'c'] }, opts);
    assert.ok(!html.includes('{{'), 'placeholder left');
    assert.ok((html.match(/data-fit=/g) ?? []).length >= 2);
    assert.ok(html.includes('data-fit="headline"'));
    assert.ok(html.includes(opts.imageUrl));
    assert.ok(html.includes('@fontsource/sora/700.css'));
    assert.ok(html.includes('@fontsource/inter/400.css'));
  });
}

test('missing subline renders empty, not "undefined"', () => {
  const { subline, ...noSub } = base;
  assert.ok(!buildHtml(noSub, opts).includes('undefined'));
});

test('brand colours, fonts and language are injected', () => {
  const html = buildHtml(base, opts);
  assert.ok(html.includes('--primary:#1f2d56'));
  assert.ok(html.includes('--primary-deep:#16203f'));
  assert.ok(html.includes('--on-primary:#ffffff'));
  assert.ok(html.includes("--font-heading:'Sora'"));
  assert.ok(html.includes("--font-body:'Inter'"));
  assert.ok(html.includes('lang="es-ES"'));
});

test('no logo -> no <img> in the footer, wordmark shown', () => {
  const html = buildHtml(base, opts);
  const footer = html.slice(html.indexOf('<div class="footer'));
  assert.ok(!footer.includes('<img'));
  assert.ok(footer.includes('<span>Acme</span>'));
});

test('logo set -> <img> pointing at the brand logo; wordmark is escaped', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'insta-tpl-'));
  cpSync(join(fixtures, 'brands', 'acme'), join(tmp, 'brands', 'acme'), { recursive: true });
  const bp = join(tmp, 'brands', 'acme', 'brand.json');
  writeFileSync(join(tmp, 'brands', 'acme', 'logo.png'), 'x');
  writeFileSync(bp, JSON.stringify({ ...JSON.parse(readFileSync(bp, 'utf8')), logo: 'logo.png', wordmark: 'A&B <Co>' }));
  const b = loadBrand('acme', { root: tmp });
  const html = buildHtml(base, { ...opts, brand: b });
  const footer = html.slice(html.indexOf('<div class="footer'));
  assert.match(footer, /<img src="file:[^"]*brands\/acme\/logo\.png" alt="">/);
  assert.ok(footer.includes('<span>A&amp;B &lt;Co&gt;</span>'));
});

test('only known colour keys and an escaped font href are emitted', () => {
  const b = { ...brand, colors: { ...brand.colors, 'x}</style><script>': '#fff' }, fonts: { ...brand.fonts, heading: 'A"B' }, fontSlugs: { ...brand.fontSlugs, heading: 'a"b' } };
  const html = buildHtml(base, { ...opts, brand: b });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('a"b'));
});
