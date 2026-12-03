import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keptPosts, sendBatch, chatIds, call } from '../lib/telegram.mjs';

const TOKEN = '123:SECRET-token';
const post = (id, audience, category) => ({ id, audience, category, topic: 't', template: 'tip', headline: 'h' });

function setup({ ids = ['01', '02', '03'], captions = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'insta-tg-'));
  writeFileSync(join(dir, 'posts.json'), JSON.stringify({
    date: '2026-11-30',
    posts: [post('01', 'clientes', 'Pintura'), post('02', 'profesionales', null), post('03', 'clientes', 'Fontanería')],
  }));
  for (const id of ids) {
    writeFileSync(join(dir, `${id}.png`), `png-${id}`);
    writeFileSync(join(dir, `${id}.txt`), captions[id] ?? `Caption ${id}\n`);
  }
  return dir;
}

function fakeFetch(respond = () => ({ ok: true, result: {} })) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, body: init?.body });
    const body = respond(url);
    return { ok: body.ok, status: body.ok ? 200 : 400, json: async () => body };
  };
  return { fetch, calls };
}

test('keptPosts: kept PNGs in id order with prefixed caption', () => {
  const dir = setup({ ids: ['03', '02'] });
  const posts = keptPosts(dir, 'Acme');
  assert.deepEqual(posts.map((p) => p.id), ['02', '03']);
  assert.equal(posts[0].caption, 'Acme · Post 02 · profesionales · general\n\nCaption 02');
  assert.equal(posts[1].caption, 'Acme · Post 03 · clientes · Fontanería\n\nCaption 03');
  assert.equal(posts[1].png, join(dir, '03.png'));
});

test('sendBatch sends each kept post as a document, skipping deleted PNGs', async () => {
  const dir = setup({ ids: ['01', '03'] });
  const { fetch, calls } = fakeFetch();
  assert.deepEqual(await sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch }), ['01', '03']);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendDocument`);
  const form = calls[1].body;
  assert.equal(form.get('chat_id'), '42');
  assert.equal(form.get('caption'), 'Acme · Post 03 · clientes · Fontanería\n\nCaption 03');
  assert.equal(form.get('document').name, '03.png');
  assert.equal(await form.get('document').text(), 'png-03');
});

test('missing caption file fails before any send', async () => {
  const dir = setup({ ids: ['01', '02'] });
  writeFileSync(join(dir, '03.png'), 'png');
  const { fetch, calls } = fakeFetch();
  await assert.rejects(sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch }), /03/);
  assert.equal(calls.length, 0);
});

test('caption over 1024 chars fails before any send', async () => {
  const dir = setup({ captions: { '02': 'x'.repeat(1020) } });
  const { fetch, calls } = fakeFetch();
  await assert.rejects(sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch }), /02.*1024/);
  assert.equal(calls.length, 0);
});

test('no kept PNGs is an error', () => {
  assert.throws(() => keptPosts(setup({ ids: [] }), 'Acme'), /no PNGs to send/);
});

test('Telegram error surfaces its description without the token', async () => {
  const dir = setup();
  const { fetch } = fakeFetch(() => ({ ok: false, description: 'Bad Request: chat not found' }));
  await assert.rejects(sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch }),
    (e) => /telegram: .*chat not found/.test(e.message) && !e.message.includes('SECRET'));
});

test('network failure does not leak the token', async () => {
  const dir = setup();
  const fetch = async (url) => { throw new Error(`connect failed ${url}`); };
  await assert.rejects(sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch }),
    (e) => /telegram: network error/.test(e.message) && !e.message.includes('SECRET'));
});

test('chatIds lists unique chats from recent messages', async () => {
  const { fetch, calls } = fakeFetch(() => ({ ok: true, result: [
    { message: { chat: { id: 7, first_name: 'Ana' } } },
    { message: { chat: { id: 7, first_name: 'Ana' } } },
    { message: { chat: { id: -9, title: 'Grupo' } } },
    { edited_message: {} },
  ] }));
  assert.deepEqual(await chatIds(TOKEN, { fetch }), [{ id: 7, name: 'Ana' }, { id: -9, name: 'Grupo' }]);
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/getUpdates`);
});

test('onSent reports each post as it is sent, even when a later one fails', async () => {
  const dir = setup();
  let n = 0;
  const { fetch } = fakeFetch(() => (++n === 3 ? { ok: false, description: 'Too Many Requests' } : { ok: true, result: {} }));
  const seen = [];
  await assert.rejects(sendBatch(dir, { brandName: 'Acme', token: TOKEN, chatId: '42', fetch, onSent: (id) => seen.push(id) }), /Too Many/);
  assert.deepEqual(seen, ['01', '02']);
});

test('call is exported and posts to the method URL', async () => {
  const { fetch, calls } = fakeFetch(() => ({ ok: true, result: 5 }));
  assert.equal(await call(TOKEN, 'getMe', undefined, fetch), 5);
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/getMe`);
});
