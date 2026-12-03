import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const ID_RE = /^[a-z0-9-]+$/;
const FONT_RE = /^[A-Za-z0-9][A-Za-z0-9 ]*$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
export const COLOR_KEYS = ['primary', 'primaryDeep', 'background', 'muted', 'accent', 'accentSoft', 'onPrimary'];
export const DEFAULT_LIMITS = { headline: 60, subline: 90, item: 40, itemsMin: 3, itemsMax: 5, tagsMin: 8, tagsMax: 15 };

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isPosInt = (v) => Number.isInteger(v) && v >= 1;

/** Returns a list of errors, each starting with the field path. Empty list = valid. */
export function validateBrand(b) {
  const errs = [];
  if (!isObj(b)) return ['brand.json: must be a JSON object'];
  if (!isStr(b.id)) errs.push('id: required string');
  else if (!ID_RE.test(b.id)) errs.push('id: must match [a-z0-9-]+');
  for (const k of ['name', 'language', 'locale', 'wordmark', 'imageStyle'])
    if (!isStr(b[k])) errs.push(`${k}: required non-empty string`);
  if (b.website !== undefined && b.website !== null && !isStr(b.website)) errs.push('website: must be a string');
  if (b.logo !== undefined && b.logo !== null && !isStr(b.logo)) errs.push('logo: must be a file name string');

  if (!isObj(b.colors)) errs.push('colors: required object');
  else {
    for (const k of COLOR_KEYS)
      if (typeof b.colors[k] !== 'string' || !HEX_RE.test(b.colors[k])) errs.push(`colors.${k}: must be a #rrggbb hex colour`);
    for (const k of Object.keys(b.colors)) if (!COLOR_KEYS.includes(k)) errs.push(`colors.${k}: unknown colour key`);
  }

  if (!isObj(b.fonts)) errs.push('fonts: required object');
  else for (const k of ['heading', 'body']) {
    if (!isStr(b.fonts[k])) errs.push(`fonts.${k}: required font name`);
    else if (!FONT_RE.test(b.fonts[k])) errs.push(`fonts.${k}: letters, digits and spaces only`);
  }

  if (!Array.isArray(b.audiences) || b.audiences.length === 0) errs.push('audiences: required non-empty array');
  else {
    const seen = new Set();
    b.audiences.forEach((a, i) => {
      const p = `audiences[${i}]`;
      if (!isObj(a)) return errs.push(`${p}: must be an object`);
      if (typeof a.id !== 'string' || !ID_RE.test(a.id)) errs.push(`${p}.id: must match [a-z0-9-]+`);
      else if (seen.has(a.id)) errs.push(`${p}.id: duplicate audience id "${a.id}"`);
      else seen.add(a.id);
      if (!isPosInt(a.count)) errs.push(`${p}.count: must be an integer >= 1`);
      if (!isStr(a.goal)) errs.push(`${p}.goal: required non-empty string`);
      if (!isStr(a.cta)) errs.push(`${p}.cta: required non-empty string`);
      if (a.requiresSupply !== undefined && typeof a.requiresSupply !== 'boolean') errs.push(`${p}.requiresSupply: must be a boolean`);
    });
  }

  if (b.categories !== undefined) {
    if (!Array.isArray(b.categories) || b.categories.length === 0 || !b.categories.every(isStr)) errs.push('categories: must be a non-empty array of strings');
    else if (new Set(b.categories).size !== b.categories.length) errs.push('categories: must be unique');
  }

  if (b.forbidden !== undefined) {
    if (!Array.isArray(b.forbidden)) errs.push('forbidden: must be an array');
    else b.forbidden.forEach((f, i) => {
      const p = `forbidden[${i}]`;
      if (!isObj(f)) return errs.push(`${p}: must be an object`);
      if (!isStr(f.reason)) errs.push(`${p}.reason: required non-empty string`);
      if (typeof f.pattern !== 'string' || f.pattern === '') return errs.push(`${p}.pattern: required non-empty string`);
      if (f.flags !== undefined && typeof f.flags !== 'string') return errs.push(`${p}.flags: must be a string`);
      try { new RegExp(f.pattern, f.flags ?? ''); } catch (e) { errs.push(`${p}.pattern: does not compile (${e.message})`); }
    });
  }

  if (b.limits !== undefined) {
    if (!isObj(b.limits)) errs.push('limits: must be an object');
    else for (const [k, v] of Object.entries(b.limits)) {
      if (!(k in DEFAULT_LIMITS)) errs.push(`limits.${k}: unknown limit`);
      else if (!isPosInt(v)) errs.push(`limits.${k}: must be a positive integer`);
    }
  }

  if ('telegramChatId' in b) errs.push('telegramChatId: chat ids belong in .env (TELEGRAM_CHAT_ID_<ID>)');
  return errs;
}

export function listBrands({ root = process.env.INSTA_ROOT || REPO } = {}) {
  const dir = join(root, 'brands');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => ID_RE.test(n) && existsSync(join(dir, n, 'brand.json')))
    .sort();
}

export function loadBrand(id, { root = process.env.INSTA_ROOT || REPO } = {}) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error(`invalid brand id "${String(id)}" (use lower-case letters, digits, -)`);
  const dir = join(root, 'brands', id);
  const file = join(dir, 'brand.json');
  if (!existsSync(file)) throw new Error(`unknown brand "${id}" (brands/: ${listBrands({ root }).join(', ')})`);
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`brand.json is invalid:\n  brand.json: not valid JSON (${e.message})`); }
  const errs = validateBrand(raw);
  if (isObj(raw)) {
    if (isStr(raw.id) && raw.id !== id) errs.push(`id: must equal folder name "${id}"`);
    if (isStr(raw.logo)) {
      const p = join(dir, raw.logo);
      if (!existsSync(p) || !statSync(p).isFile() || /(^|[\\/])\.\.([\\/]|$)/.test(raw.logo)) errs.push(`logo: file not found in brands/${id}/ ("${raw.logo}")`);
    }
  }
  if (errs.length) throw new Error(`brand.json is invalid:\n  ${errs.join('\n  ')}`);
  const slug = (s) => s.toLowerCase().replace(/ /g, '-');
  return {
    ...raw,
    dir,
    limits: { ...DEFAULT_LIMITS, ...(raw.limits ?? {}) },
    batchSize: raw.audiences.reduce((n, a) => n + a.count, 0),
    forbiddenRes: (raw.forbidden ?? []).map((f) => ({ re: new RegExp(f.pattern, f.flags ?? ''), reason: f.reason })),
    fontSlugs: { heading: slug(raw.fonts.heading), body: slug(raw.fonts.body) },
  };
}
