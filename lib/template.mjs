import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COLOR_KEYS } from './brand.mjs';

export const HEADING_WEIGHTS = [600, 700];
export const BODY_WEIGHTS = [400, 600, 700];
const FOOTER_CLASS = { tip: 'dark', list: 'dark', cta: 'clear' };

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fill = (tpl, values) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k] ?? '');
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const cssString = (s) => `'${String(s).replace(/[\\'"<>\n\r]/g, '')}'`;

/** Font weights to load, as [fontName, slug, weight] triples. Shared with the compositor's font check. */
export function fontFaces(brand) {
  return [
    ...HEADING_WEIGHTS.map((w) => [brand.fonts.heading, brand.fontSlugs.heading, w]),
    ...BODY_WEIGHTS.map((w) => [brand.fonts.body, brand.fontSlugs.body, w]),
  ];
}

/**
 * Builds the full HTML page for one post.
 * @param {object} post  a validated Post
 * @param {{imageUrl: string, root: string, brand: object}} opts  root = repo root (node_modules + templates)
 */
export function buildHtml(post, { imageUrl, root, brand }) {
  const rootUrl = pathToFileURL(root.endsWith('/') ? root : `${root}/`).href;
  const read = (f) => readFileSync(join(root, 'templates', f), 'utf8');
  const vars = [
    ...COLOR_KEYS.map((k) => `--${kebab(k)}:${brand.colors[k]}`),
    `--font-heading:${cssString(brand.fonts.heading)}`,
    `--font-body:${cssString(brand.fonts.body)}`,
  ].join(';');
  const head = [
    ...fontFaces(brand).map(([, slug, w]) => `<link rel="stylesheet" href="${escapeHtml(`${rootUrl}node_modules/@fontsource/${slug}/${w}.css`)}">`),
    `<style>:root{${vars}}</style>`,
    `<link rel="stylesheet" href="${rootUrl}templates/base.css">`,
  ].join('');
  const cta = escapeHtml(post.cta);
  const logo = brand.logo ? `<img src="${escapeHtml(pathToFileURL(join(brand.dir, brand.logo)).href)}" alt="">` : '';
  const footer = fill(read('footer.html'), { logo, wordmark: escapeHtml(brand.wordmark), cta, footerClass: FOOTER_CLASS[post.template] });
  return fill(read(`${post.template}.html`), {
    lang: escapeHtml(brand.language),
    head,
    footer,
    image: escapeHtml(imageUrl),
    headline: escapeHtml(post.headline),
    subline: escapeHtml(post.subline),
    cta,
    items: (post.items ?? []).map((i) => `<li>${escapeHtml(i)}</li>`).join(''),
  });
}
