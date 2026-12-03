import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SELF = 'test/secrets.test.mjs';
const PATTERNS = [
  ['telegram token', /\d{8,10}:[A-Za-z0-9_-]{35}/],
  ['cloudflare api token', /CLOUDFLARE_API_TOKEN=[A-Za-z0-9_-]{20,}/],
  ['cloudflare account id', /CLOUDFLARE_ACCOUNT_ID=[0-9a-f]{32}/],
  ['telegram chat id', /TELEGRAM_CHAT_ID[A-Z0-9_]*=-?\d{5,}/],
];

/** Names of the secret patterns found in text (never the matched values). */
export function scan(text) {
  return PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

const isEnvFile = (f) => /(^|\/)\.env(\..*)?$/.test(f) && !/(^|\/)\.env\.example$/.test(f);

test('scanner flags real-looking values and ignores placeholders', () => {
  assert.deepEqual(scan('TELEGRAM_CHAT_ID=-1001234567'), ['telegram chat id']);
  assert.deepEqual(scan('CLOUDFLARE_ACCOUNT_ID=' + 'a'.repeat(32)), ['cloudflare account id']);
  assert.deepEqual(scan('CLOUDFLARE_API_TOKEN=' + 'A'.repeat(24)), ['cloudflare api token']);
  assert.deepEqual(scan(`token ${'1'.repeat(9)}:${'a'.repeat(35)}`), ['telegram token']);
  assert.deepEqual(scan('CLOUDFLARE_API_TOKEN=\nTELEGRAM_CHAT_ID=...\nCLOUDFLARE_ACCOUNT_ID=<id>'), []);
  assert.equal(isEnvFile('.env'), true);
  assert.equal(isEnvFile('brands/x/.env.local'), true);
  assert.equal(isEnvFile('.env.example'), false);
});

test('no env files or secret-looking values are tracked by git', () => {
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const bad = files.filter(isEnvFile).map((f) => `${f}: tracked env file`);
  for (const f of files.filter((f) => f !== SELF)) {
    let text;
    try { text = readFileSync(new URL(`../${f}`, import.meta.url)); } catch { continue; }
    if (text.includes(0)) continue; // binary
    for (const name of scan(text.toString('utf8'))) bad.push(`${f}: ${name}`);
  }
  assert.deepEqual(bad, []);
});
