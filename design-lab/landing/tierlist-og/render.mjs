// Renders the tier list page's share image in Chrome (no image model, kit fonts only), straight into public/.
// Usage: node design-lab/landing/tierlist-og/render.mjs
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const here = fileURLToPath(new URL('./', import.meta.url));
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
await page.goto(`file://${here}share-og.html`);
await page.evaluate(() => document.fonts.ready);
if (!(await page.evaluate(() => document.fonts.load('600 78px Unbounded').then(f => f.length)))) throw new Error('kit font did not load');
const out = fileURLToPath(new URL('../../../public/brand/swarm/social/swarm-tierlist-og-1200x630.png', import.meta.url));
await sharp(await page.locator('#card').screenshot()).png({ palette: true, colours: 256, dither: 0.6, compressionLevel: 9 }).toFile(out);
await browser.close();
console.log(`rendered ${out}`);
