// Usage: node history.mjs <brand> add <dir>    — record the batch's kept posts (PNG still present)
//        node history.mjs <brand> recent [yyyy-MM-dd]  — topics used in the last 8 weeks
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBrand } from './lib/brand.mjs';
import { appendHistory, recentTopics } from './lib/history.mjs';

const [brandId, cmd, arg] = process.argv.slice(2);
const usage = () => {
  console.error('Usage: node history.mjs <brand> add <dir> | recent [yyyy-MM-dd]');
  process.exit(1);
};
if (!brandId) usage();
try {
  const brand = loadBrand(brandId);
  const file = join(brand.dir, 'history.json');
  if (cmd === 'add' && arg) {
    const batch = JSON.parse(readFileSync(join(arg, 'posts.json'), 'utf8'));
    console.log(`history: added ${appendHistory(file, batch, arg)} post(s)`);
  } else if (cmd === 'recent') {
    const history = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    const today = arg ?? new Date().toISOString().slice(0, 10);
    console.log(JSON.stringify(recentTopics(history, today), null, 2));
  } else usage();
} catch (e) {
  console.error(`history: ${e.message}`);
  process.exit(1);
}
