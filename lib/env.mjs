import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
/**
 * Reads KEY=VALUE lines from <INSTA_ROOT or repo root>/.env. `keys` are required; `optional` keys are
 * returned only when set. Errors name keys, never values.
 */
export function loadEnv(keys, path = join(process.env.INSTA_ROOT || REPO, '.env'), optional = []) {
  const env = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new Error(`${path} is missing ${missing.join(', ')}`);
  return Object.fromEntries([...keys, ...optional.filter((k) => env[k])].map((k) => [k, env[k]]));
}
