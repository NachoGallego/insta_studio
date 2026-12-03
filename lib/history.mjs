import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const readHistory = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : []);

/** Appends the batch's posts that still have a PNG (the owner deletes rejects). Returns how many were added. */
export function appendHistory(historyPath, batch, dir) {
  const history = readHistory(historyPath);
  const seen = new Set(history.map((h) => `${h.date}/${h.id}`));
  const added = batch.posts
    .filter((p) => existsSync(join(dir, `${p.id}.png`)) && !seen.has(`${batch.date}/${p.id}`))
    .map(({ id, topic, category, audience, template, headline }) => ({ date: batch.date, id, topic, category, audience, template, headline }));
  writeFileSync(historyPath, `${JSON.stringify([...history, ...added], null, 2)}\n`);
  return added.length;
}

/** History entries from the last `weeks` weeks before `todayDay` (yyyy-MM-dd). */
export function recentTopics(history, todayDay, weeks = 8) {
  const cutoff = new Date(Date.parse(`${todayDay}T00:00:00Z`) - weeks * 7 * 86400000).toISOString().slice(0, 10);
  return history
    .filter((h) => h.date >= cutoff)
    .map(({ date, topic, category, audience }) => ({ date, topic, category, audience }));
}
