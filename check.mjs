// Is a brand ready?  Usage: node check.mjs <brand>   — config, fonts, keys, and live Cloudflare + Telegram reachability
// (sends one "connected" message to the brand's Telegram chat).
import { loadEnv } from './lib/env.mjs';
import { checkBrand } from './lib/check.mjs';

const [brandId] = process.argv.slice(2);
if (!brandId) {
  console.error('Usage: node check.mjs <brand>');
  process.exit(1);
}
try {
  const chatKey = `TELEGRAM_CHAT_ID_${brandId.toUpperCase().replace(/-/g, '_')}`;
  let env = {};
  try {
    env = loadEnv([], undefined, ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TELEGRAM_BOT_TOKEN', chatKey, 'TELEGRAM_CHAT_ID']);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e; // no .env at all: every key is reported missing
  }
  const problems = await checkBrand(brandId, { env });
  if (!problems.length) console.log('✓ all good');
  for (const p of problems) console.log(`✗ ${p}`);
  if (problems.length) process.exitCode = 1;
} catch (e) {
  console.error(`check: ${e.message}`);
  process.exit(1);
}
