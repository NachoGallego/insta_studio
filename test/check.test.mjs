import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBrand } from '../lib/check.mjs';
import { fontFaces } from '../lib/template.mjs';
import { loadBrand } from '../lib/brand.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const TOKEN = 'tok-SECRET-123';
const ENV = { CLOUDFLARE_ACCOUNT_ID: 'acc-SECRET-9', CLOUDFLARE_API_TOKEN: 'cf-SECRET-7', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: 'chat-SECRET-5' };

function makeRoot({ fonts = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'insta-check-'));
  cpSync(join(REPO, 'test/fixtures/brands/acme'), join(root, 'brands/acme'), { recursive: true });
  if (fonts) {
    for (const [, slug, w] of fontFaces(loadBrand('acme', { root }))) {
      const d = join(root, 'node_modules/@fontsource', slug);
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'package.json'), '{}');
      writeFileSync(join(d, `${w}.css`), '');
    }
  }
  return root;
}
const json = (body, status = 200) => ({ status, json: async () => body });
function fakeFetch({ cf = { success: true }, tg = {} } = {}) {
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    if (String(url).includes('cloudflare.com')) return json(cf);
    const method = String(url).split('/').pop();
    return json(tg[method] ?? { ok: true, result: {} });
  };
  f.calls = calls;
  return f;
}

test('all good → no problems; both services called', async () => {
  const fetch = fakeFetch();
  assert.deepEqual(await checkBrand('acme', { root: makeRoot(), env: ENV, fetch }), []);
  const cf = fetch.calls.find((c) => c.url.includes('cloudflare.com'));
  assert.match(cf.url, /accounts\/acc-SECRET-9\/ai\/models\/search\?per_page=1/);
  assert.equal(cf.opts.headers.Authorization, 'Bearer cf-SECRET-7');
  assert.ok(fetch.calls.some((c) => c.url.endsWith('/getMe')));
  const send = fetch.calls.find((c) => c.url.endsWith('/sendMessage'));
  assert.match(String(send.opts.body instanceof FormData ? send.opts.body.get('text') : send.opts.body), /insta-studio connected: Acme/);
});

test('missing keys are listed by name and the service is not called', async () => {
  const fetch = fakeFetch();
  const p = await checkBrand('acme', { root: makeRoot(), env: {}, fetch });
  const text = p.join('\n');
  for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID_ACME']) assert.match(text, new RegExp(k));
  assert.equal(fetch.calls.length, 0);
});

test('only cloudflare keys missing → telegram still checked', async () => {
  const fetch = fakeFetch();
  const p = await checkBrand('acme', { root: makeRoot(), env: { ...ENV, CLOUDFLARE_API_TOKEN: undefined }, fetch });
  assert.equal(p.length, 1);
  assert.match(p[0], /CLOUDFLARE_API_TOKEN/);
  assert.ok(fetch.calls.every((c) => !c.url.includes('cloudflare.com')));
  assert.ok(fetch.calls.some((c) => c.url.endsWith('/sendMessage')));
});

test('cloudflare failure reports its message', async () => {
  const fetch = fakeFetch({ cf: { success: false, errors: [{ message: 'Authentication error' }] } });
  assert.deepEqual(await checkBrand('acme', { root: makeRoot(), env: ENV, fetch }), ['cloudflare: Authentication error']);
});

test('telegram chat not found', async () => {
  const fetch = fakeFetch({ tg: { sendMessage: { ok: false, description: 'Bad Request: chat not found' } } });
  assert.deepEqual(await checkBrand('acme', { root: makeRoot(), env: ENV, fetch }), ['telegram: Bad Request: chat not found']);
});

test('missing font files point at npm i', async () => {
  const p = await checkBrand('acme', { root: makeRoot({ fonts: false }), env: ENV, fetch: fakeFetch() });
  assert.ok(p.some((x) => /npm i @fontsource\/sora/.test(x)));
  assert.ok(p.some((x) => /npm i @fontsource\/inter/.test(x)));
});

test('uninstalled font names the package', async () => {
  const p = await checkBrand('acme', { root: makeRoot({ fonts: false }), env: ENV, fetch: fakeFetch() });
  assert.ok(p.includes('font "Sora" is not installed (run: npm i @fontsource/sora)'));
  assert.ok(p.includes('font "Inter" is not installed (run: npm i @fontsource/inter)'));
});

test('installed font lacking a weight is reported with the requirement', async () => {
  const root = makeRoot();
  rmSync(join(root, 'node_modules/@fontsource/sora/600.css'));
  const p = await checkBrand('acme', { root, env: ENV, fetch: fakeFetch() });
  assert.ok(p.includes('font "Sora" has no 600 weight; pick a font with weights 600, 700 (heading 600/700, body 400/600/700)'));
});

test('invalid brand is reported, not thrown', async () => {
  const p = await checkBrand('nope', { root: makeRoot(), env: ENV, fetch: fakeFetch() });
  assert.match(p[0], /unknown brand "nope"/);
});

test('no secret value appears in any problem', async () => {
  const fetch = async () => { throw new Error(`boom ${TOKEN}`); };
  const p = await checkBrand('acme', { root: makeRoot({ fonts: false }), env: ENV, fetch });
  assert.ok(p.length > 0);
  for (const v of Object.values(ENV)) assert.ok(!p.join('\n').includes(v));
});
