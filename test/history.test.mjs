import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendHistory, recentTopics } from '../lib/history.mjs';

const p = (id) => ({ id, audience: 'clientes', topic: `tema ${id}`, category: 'Pintura', template: 'tip', headline: `H ${id}` });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'insta-hist-'));
  const historyPath = join(dir, 'history.json');
  writeFileSync(historyPath, '[]\n');
  writeFileSync(join(dir, '01.png'), 'png');
  writeFileSync(join(dir, '02.png'), 'png');
  return { dir, historyPath, batch: { date: '2026-11-30', posts: [p('01'), p('02'), p('03')] } };
}

test('appends only posts whose PNG still exists', () => {
  const { dir, historyPath, batch } = setup();
  assert.equal(appendHistory(historyPath, batch, dir), 2);
  const h = JSON.parse(readFileSync(historyPath, 'utf8'));
  assert.deepEqual(h.map((e) => e.id), ['01', '02']);
  assert.deepEqual(h[0], { date: '2026-11-30', id: '01', topic: 'tema 01', category: 'Pintura', audience: 'clientes', template: 'tip', headline: 'H 01' });
});

test('appending the same batch twice adds entries once', () => {
  const { dir, historyPath, batch } = setup();
  appendHistory(historyPath, batch, dir);
  assert.equal(appendHistory(historyPath, batch, dir), 0);
  assert.equal(JSON.parse(readFileSync(historyPath, 'utf8')).length, 2);
});

test('recentTopics keeps the last 8 weeks only', () => {
  const history = [
    { date: '2026-09-01', topic: 'viejo', category: null, audience: 'clientes' },
    { date: '2026-11-01', topic: 'reciente', category: 'Pintura', audience: 'clientes' },
  ];
  assert.deepEqual(recentTopics(history, '2026-12-01').map((h) => h.topic), ['reciente']);
});
