import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { buildHtml, fontFaces } from './template.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SIZE = { width: 1080, height: 1350 };

/**
 * Returns names of [data-fit] boxes whose content doesn't fit. Runs in the page.
 * 8px slack: heading glyphs poke a few px outside their line boxes; a real overflow is a whole line (≥ 40px).
 */
function findOverflows() {
  const SLACK = 8;
  return [...document.querySelectorAll('[data-fit]')]
    .filter((el) => el.scrollHeight > el.clientHeight + SLACK || el.scrollWidth > el.clientWidth + SLACK)
    .map((el) => el.dataset.fit);
}

/** One headless Chromium for a whole batch. */
export async function openCompositor() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
  return {
    async compose(post, brand, imagePath, outPng, workDir) {
      mkdirSync(workDir, { recursive: true });
      const htmlPath = join(workDir, `${post.id}.html`);
      writeFileSync(htmlPath, buildHtml(post, { imageUrl: pathToFileURL(resolve(imagePath)).href, root: ROOT, brand }));
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      const faces = fontFaces(brand).map(([name, slug, w]) => ({ name, slug, spec: `${w} 10px "${name}"` }));
      const failed = await page.evaluate(async (fs) => {
        const bad = [];
        for (const f of fs) {
          // check() is vacuously true for a family with no @font-face, so also require a loaded face
          const loaded = await document.fonts.load(f.spec, 'ñ¿¡áé');
          if (loaded.length === 0 || !document.fonts.check(f.spec, 'ñ¿¡áé')) bad.push(f);
        }
        return bad.map(({ name, slug }) => ({ name, slug }));
      }, faces);
      if (failed.length) throw new Error(`${brand.id}: font "${failed[0].name}" failed to load (npm i @fontsource/${failed[0].slug})`);
      const overflows = await page.evaluate(findOverflows);
      if (overflows.length) throw new Error(`${post.id}: ${overflows.join(', ')} overflows (shorten the text)`);
      await page.screenshot({ path: outPng, clip: { x: 0, y: 0, ...SIZE } });
    },
    close: () => browser.close(),
  };
}
