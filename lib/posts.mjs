export const TEMPLATES = ['tip', 'list', 'cta'];

/** Appended to every Flux prompt: the model invents gibberish lettering otherwise. */
export const IMAGE_SUFFIX =
  ', photorealistic, no text, no letters, no words, no numbers, no signs, no logos, no watermarks, no brand names';

const TAG = /^#[\p{L}\p{N}_]+$/u;
const COPY_FIELDS = ['headline', 'subline', 'cta', 'caption'];

export const fullImagePrompt = (post) => post.imagePrompt.trim() + IMAGE_SUFFIX;

/** A copy of re without g/y so repeated matching never depends on lastIndex. */
const stateless = (re) => new RegExp(re.source, re.flags.replace(/[gy]/g, ''));

/**
 * Per-post content errors (no batch mix check), each prefixed with the post id.
 * stats: {demand:[{category,count}], supply:[{category,count}]} or null.
 */
export function validatePost(p, { brand, stats = null }) {
  const L = brand.limits;
  const errs = [];
  const err = (msg) => errs.push(`${p.id}: ${msg}`);
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  const audienceIds = brand.audiences.map((a) => a.id);
  const audience = brand.audiences.find((a) => a.id === p.audience);

  if (!audience) err(`audience must be one of ${audienceIds.join('/')}`);
  if (!TEMPLATES.includes(p.template)) err(`template must be one of ${TEMPLATES.join('/')}`);
  for (const f of ['topic', 'headline', 'cta', 'caption']) if (!str(p[f])) err(`${f} is required`);
  if (str(p.headline) && p.headline.length > L.headline) err(`headline is ${p.headline.length} chars (max ${L.headline})`);
  if (p.subline != null && p.subline.length > L.subline) err(`subline is ${p.subline.length} chars (max ${L.subline})`);

  if (p.template === 'list') {
    const items = p.items;
    if (!Array.isArray(items) || items.length < L.itemsMin || items.length > L.itemsMax) {
      err(`items: list template needs ${L.itemsMin}-${L.itemsMax} items`);
    } else if (items.some((i) => !str(i) || i.length > L.item)) {
      err(`items: each item must be 1-${L.item} chars`);
    }
  }

  const tags = p.hashtags;
  if (!Array.isArray(tags) || tags.length < L.tagsMin || tags.length > L.tagsMax) {
    err(`hashtags: need ${L.tagsMin}-${L.tagsMax}`);
  } else if (tags.some((t) => !TAG.test(t))) {
    err(`hashtags: malformed ${tags.filter((t) => !TAG.test(t)).join(' ')}`);
  }

  if (p.category != null) {
    if (!brand.categories) err(`category "${p.category}" not allowed: brand defines no categories (use null)`);
    else if (!brand.categories.includes(p.category)) err(`category "${p.category}" is not one of the brand categories`);
    else if (audience?.requiresSupply && stats) {
      const supply = stats.supply?.find((x) => x.category === p.category)?.count ?? 0;
      if (supply === 0) err(`no supply for ${p.category}; don't send ${p.audience} there`);
    }
  }

  for (const f of [...COPY_FIELDS, 'items', 'hashtags']) {
    const text = Array.isArray(p[f]) ? p[f].join(' ') : p[f];
    if (typeof text !== 'string') continue;
    for (const { re, reason } of brand.forbiddenRes ?? []) {
      const m = text.match(stateless(re));
      if (m) err(`${f}: ${reason} ("${m[0]}")`);
    }
  }
  if (!str(p.imagePrompt)) err('imagePrompt is required');
  return errs;
}

/**
 * Checks a posts.json batch against the brand's content rules.
 * @returns {string[]} errors, each prefixed with the post id or "batch:"; empty when valid.
 */
export function validateBatch(batch, ctx) {
  const { brand } = ctx;
  const posts = Array.isArray(batch?.posts) ? batch.posts : [];
  const errs = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(batch?.date ?? '')) errs.push('batch: date must be yyyy-MM-dd');
  const seen = new Set();
  for (const p of posts) {
    if (seen.has(p.id)) errs.push(`batch: duplicate id ${p.id}`);
    seen.add(p.id);
    errs.push(...validatePost(p, ctx));
  }
  const counts = brand.audiences.map((a) => ({ id: a.id, want: a.count, got: posts.filter((p) => p.audience === a.id).length }));
  const total = brand.audiences.reduce((n, a) => n + a.count, 0);
  if (posts.length !== total || counts.some((c) => c.got !== c.want)) {
    errs.push(`batch: wrong mix (${counts.map((c) => `${c.id} ${c.want} expected, got ${c.got}`).join('; ')}; ${total} posts expected, got ${posts.length})`);
  }
  return errs;
}
