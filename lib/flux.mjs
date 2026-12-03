const MODEL = '@cf/black-forest-labs/flux-1-schnell';

/**
 * Generates one picture with Cloudflare Workers AI (Flux Schnell, free daily allocation).
 * @returns {Promise<Buffer>} JPEG bytes (1024×1024)
 */
export async function generateImage(prompt, { accountId, token, fetch = globalThis.fetch, steps = 8 }) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, steps }),
    });
  } catch (e) {
    throw new Error(`flux: network ${e.message}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success || !body.result?.image) {
    throw new Error(`flux: ${res.status} ${body.errors?.[0]?.message ?? 'no image in response'}`);
  }
  return Buffer.from(body.result.image, 'base64');
}
