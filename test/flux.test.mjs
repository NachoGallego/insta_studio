import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateImage } from '../lib/flux.mjs';

test('generateImage surfaces Cloudflare errors with status', async () => {
  const fetch = async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'Authentication error' }] }), { status: 401 });
  await assert.rejects(generateImage('p', { accountId: 'a', token: 't', fetch }), /flux: 401 Authentication error/);
});

test('generateImage decodes the base64 image and sends prompt + steps', async () => {
  let sent;
  const fetch = async (url, init) => {
    sent = { url, body: JSON.parse(init.body), auth: init.headers.Authorization };
    return new Response(JSON.stringify({ success: true, result: { image: Buffer.from('abc').toString('base64') } }), { status: 200 });
  };
  const buf = await generateImage('a plumber', { accountId: 'acc', token: 'tok', fetch });
  assert.equal(buf.toString(), 'abc');
  assert.equal(sent.url, 'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/black-forest-labs/flux-1-schnell');
  assert.deepEqual(sent.body, { prompt: 'a plumber', steps: 8 });
  assert.equal(sent.auth, 'Bearer tok');
});

test('generateImage reports network errors as flux errors', async () => {
  const fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(generateImage('p', { accountId: 'a', token: 't', fetch }), /flux: network fetch failed/);
});

