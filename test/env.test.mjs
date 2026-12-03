import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../lib/env.mjs';

function envFile() {
  const p = join(mkdtempSync(join(tmpdir(), 'insta-env-')), '.env');
  writeFileSync(p, 'A=secret1\nB="secret2"\nOTHER=x\n');
  return p;
}

test('returns only the requested keys', () => {
  assert.deepEqual(loadEnv(['A', 'B'], envFile()), { A: 'secret1', B: 'secret2' });
});

test('missing keys are named, values never shown', () => {
  assert.throws(() => loadEnv(['A', 'C'], envFile()), (e) => /missing C/.test(e.message) && !e.message.includes('secret1'));
});
