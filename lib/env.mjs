import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_PATH = fileURLToPath(new URL('../.env', import.meta.url));
/** Reads the required KEY=VALUE lines from the repo-root .env. Errors name keys, never values. */
export function loadEnv(keys, path = DEFAULT_PATH) {
  const env = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new Error(`${path} is missing ${missing.join(', ')}`);
  return Object.fromEntries(keys.map((k) => [k, env[k]]));
}
