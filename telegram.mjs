// Send a reviewed batch to Telegram.  Usage: node telegram.mjs <brand> <dir>   — kept NN.png as files + NN.txt captions
//                                           node telegram.mjs <brand> chat-id — print chats that messaged the bot (setup)
import { loadEnv } from './lib/env.mjs';
import { loadBrand } from './lib/brand.mjs';
import { sendBatch, chatIds, chatIdFor } from './lib/telegram.mjs';

const [brandId, arg] = process.argv.slice(2);
if (!brandId || !arg) {
  console.error('Usage: node telegram.mjs <brand> <dir> | chat-id');
  process.exit(1);
}
try {
  const brand = loadBrand(brandId);
  const chatKey = `TELEGRAM_CHAT_ID_${brand.id.toUpperCase().replace(/-/g, '_')}`;
  const env = loadEnv(["TELEGRAM_BOT_TOKEN"], undefined, [chatKey, 'TELEGRAM_CHAT_ID']);
  if (arg === 'chat-id') {
    const chats = await chatIds(env.TELEGRAM_BOT_TOKEN);
    if (!chats.length) console.log('No messages yet: send any message to your bot in Telegram, then rerun.');
    for (const c of chats) console.log(`${c.id}  ${c.name}`);
  } else {
    const chatId = chatIdFor(brand, env);
    await sendBatch(arg, { brandName: brand.name, token: env.TELEGRAM_BOT_TOKEN, chatId, onSent: (id) => console.log(`✓ ${id}`) });
  }
} catch (e) {
  console.error(e.message.startsWith('telegram:') ? e.message : `telegram: ${e.message}`);
  process.exit(1);
}
