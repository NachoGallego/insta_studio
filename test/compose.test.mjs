import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCompositor } from '../lib/compose.mjs';
import { loadBrand } from '../lib/brand.mjs';

const photo = fileURLToPath(new URL('./fixtures/photo.jpg', import.meta.url));
const brand = loadBrand('acme', { root: fileURLToPath(new URL('./fixtures', import.meta.url)) });
const keepDir = process.env.INSTA_KEEP_TEST_PNGS; // set to a folder to eyeball the output
const dir = keepDir ?? mkdtempSync(join(tmpdir(), 'insta-compose-'));

const base = {
  audience: 'clientes', topic: 't', category: 'Electricidad', caption: 'c', hashtags: [], imagePrompt: 'p',
  headline: '¿Cuánto cuesta cambiar un enchufe?', subline: '¡Te lo contamos! Precio orientativo en Sevilla, año 2026.',
  cta: 'Encuentra tu profesional en example.com',
};
const posts = [
  { ...base, id: '01', template: 'tip' },
  { ...base, id: '02', template: 'list', headline: '5 señales de una avería eléctrica', items: ['Enchufes que se calientan', 'Luces que parpadean', 'Olor a quemado', 'Saltos del diferencial', 'Cables con más de 30 años'] },
  { ...base, id: '03', template: 'cta', audience: 'profesionales', headline: 'Se buscan electricistas en Sevilla', cta: 'Registro gratis y sin comisiones' },
];

function pngSize(path) {
  const b = readFileSync(path);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

let compositor;
before(async () => { compositor = await openCompositor(); });
after(async () => { await compositor.close(); });

for (const post of posts) {
  test(`${post.template} renders a 1080x1350 PNG with Spanish text`, async () => {
    const out = join(dir, `${post.id}.png`);
    await compositor.compose(post, brand, photo, out, dir);
    assert.ok(existsSync(out));
    assert.deepEqual(pngSize(out), { width: 1080, height: 1350 });
  });
}

test('overflowing headline fails loudly and writes no PNG', async () => {
  const out = join(dir, '09.png');
  const post = { ...base, id: '09', template: 'tip', headline: 'Un titular demasiado largo para caber. '.repeat(10) };
  await assert.rejects(compositor.compose(post, brand, photo, out, dir), /09: headline overflows/);
  assert.ok(!existsSync(out));
});

test('overflowing list items fail loudly', async () => {
  const post = { ...posts[1], id: '08', items: Array(5).fill('Un elemento de lista muy largo que ocupa varias líneas seguidas. '.repeat(3)) };
  await assert.rejects(compositor.compose(post, brand, photo, join(dir, '08.png'), dir), /08: items overflows/);
});

test('missing font fails with an actionable message', async () => {
  const bad = { ...brand, fonts: { heading: 'Nonexistent Font', body: 'Inter' }, fontSlugs: { heading: 'nonexistent-font', body: 'inter' } };
  await assert.rejects(compositor.compose({ ...posts[0], id: '07' }, bad, photo, join(dir, '07.png'), dir),
    /acme: font "Nonexistent Font" failed to load \(npm i @fontsource\/nonexistent-font\)/);
});
