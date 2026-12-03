import { TEMPLATES } from './posts.mjs';

/** Placeholder text of about 80% of max chars (never empty). */
const fit = (text, max) => {
  const n = Math.max(1, Math.floor(max * 0.8));
  return text.repeat(Math.ceil(n / text.length) + 1).slice(0, n).trim() || text[0];
};

/**
 * One placeholder post per template, so the owner sees the brand's look during setup.
 * They pass validatePost; the batch mix check does not apply to samples.
 */
export function samplePosts(brand) {
  const L = brand.limits;
  return TEMPLATES.map((template, i) => {
    const audience = brand.audiences[i % brand.audiences.length];
    return {
      id: String(i + 1).padStart(2, '0'),
      template,
      audience: audience.id,
      category: null,
      topic: `sample ${template}`,
      headline: fit('Sample headline ', L.headline),
      subline: fit('Sample subline text ', L.subline),
      ...(template === 'list' ? { items: Array.from({ length: L.itemsMin }, (_, k) => fit(`Sample item ${k + 1} `, L.item)) } : {}),
      cta: audience.cta,
      caption: 'Sample caption: placeholder text to preview the layout.',
      hashtags: Array.from({ length: L.tagsMin }, (_, k) => `#sample${k + 1}`),
      imagePrompt: brand.imageStyle,
    };
  });
}
