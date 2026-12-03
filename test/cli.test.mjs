import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatIdFor } from '../lib/telegram.mjs';
import { loadBrand } from '../lib/brand.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const ACME = join(REPO, 'test/fixtures/brands/acme');

function makeRoot(env = 'CLOUDFLARE_ACCOUNT_ID=x\nCLOUDFLARE_API_TOKEN=x\nTELEGRAM_BOT_TOKEN=x\n') {
  const root = mkdtempSync(join(tmpdir(), 'insta-root-'));
  for (const id of ['a', 'b']) {
    const d = join(root, 'brands', id);
    cpSync(ACME, d, { recursive: true });
    const j = JSON.parse(readFileSync(join(d, 'brand.json'), 'utf8'));
    writeFileSync(join(d, 'brand.json'), JSON.stringify({ ...j, id, name: `Brand ${id}` }));
  }
  writeFileSync(join(root, '.env'), env);
  return root;
}
const run = (cli, args, root) =>
  spawnSync('node', [join(REPO, cli), ...args], { env: { PATH: process.env.PATH, INSTA_ROOT: root }, encoding: 'utf8' });

for (const cli of ['render.mjs', 'history.mjs', 'telegram.mjs', 'sample.mjs']) {
  test(`${cli}: unknown brand names the available ones and exits 1`, () => {
    const r = run(cli, ['nope', 'add', '/tmp/x'], makeRoot());
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unknown brand "nope" \(brands\/: a, b\)/);
  });
  test(`${cli}: no arguments prints usage naming the brand and exits 1`, () => {
    const r = run(cli, [], makeRoot());
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Usage: node \S+ <brand>/);
  });
}

function batchDir() {
  const dir = mkdtempSync(join(tmpdir(), 'insta-batch-'));
  const tags = ['#One', '#Two', '#Three', '#Four', '#Five', '#Six', '#Seven', '#Ocho'];
  const p = (id) => ({ id, topic: `t${id}`, category: 'Pintura', audience: 'clientes', template: 'tip', headline: `H${id}`, hashtags: tags });
  writeFileSync(join(dir, 'posts.json'), JSON.stringify({ date: '2026-11-30', posts: [p('01'), p('02')] }));
  writeFileSync(join(dir, '01.png'), 'png');
  return dir;
}

test('history add writes only that brand\'s history file; recent reads it', () => {
  const root = makeRoot();
  const dir = batchDir();
  const add = run('history.mjs', ['a', 'add', dir], root);
  assert.equal(add.status, 0, add.stderr);
  assert.match(add.stdout, /added 1 post/);
  assert.ok(existsSync(join(root, 'brands/a/history.json')));
  assert.ok(!existsSync(join(root, 'brands/b/history.json')));
  const recent = run('history.mjs', ['a', 'recent', '2026-12-03'], root);
  assert.equal(recent.status, 0, recent.stderr);
  assert.deepEqual(JSON.parse(recent.stdout), [{ date: '2026-11-30', topic: 't01', category: 'Pintura', audience: 'clientes' }]);
  const other = run('history.mjs', ['b', 'recent', '2026-12-03'], root);
  assert.deepEqual(JSON.parse(other.stdout), []);
});

test('render with a missing key names the key and not the values', () => {
  const root = makeRoot('CLOUDFLARE_ACCOUNT_ID=secretvalue\n');
  const r = run('render.mjs', ['a', batchDir()], root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /CLOUDFLARE_API_TOKEN/);
  assert.ok(!r.stderr.includes('secretvalue'));
});

test('telegram with no chat id names both keys', () => {
  const r = run('telegram.mjs', ['b', batchDir()], makeRoot());
  assert.equal(r.status, 1);
  assert.match(r.stderr, /TELEGRAM_CHAT_ID_B/);
  assert.match(r.stderr, /TELEGRAM_CHAT_ID\b/);
});

test('chatIdFor: brand key beats the shared key; hyphens become underscores', () => {
  const brand = loadBrand('acme', { root: join(REPO, 'test/fixtures') });
  assert.equal(chatIdFor(brand, { TELEGRAM_CHAT_ID_ACME: '1', TELEGRAM_CHAT_ID: '2' }), '1');
  assert.equal(chatIdFor(brand, { TELEGRAM_CHAT_ID: '2' }), '2');
  assert.equal(chatIdFor({ id: 'my-brand' }, { TELEGRAM_CHAT_ID_MY_BRAND: '3' }), '3');
  assert.throws(() => chatIdFor(brand, {}), /TELEGRAM_CHAT_ID_ACME.*TELEGRAM_CHAT_ID/);
});

test('INSTA_ROOT is read at call time by loadBrand', () => {
  const root = makeRoot();
  process.env.INSTA_ROOT = root;
  try { assert.equal(loadBrand('a').name, 'Brand a'); } finally { delete process.env.INSTA_ROOT; }
});

test('check.mjs: unknown brand is reported and exits 1; no arguments prints usage', () => {
  const root = makeRoot();
  const r = run('check.mjs', ['nope'], root);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /✗ unknown brand "nope" \(brands\/: a, b\)/);
  const u = run('check.mjs', [], root);
  assert.equal(u.status, 1);
  assert.match(u.stderr, /Usage: node check\.mjs <brand>/);
});
