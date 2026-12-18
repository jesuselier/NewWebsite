// Renders the burns page's share image in Chrome (no image model, kit fonts only), straight into public/. The fire is
// the page's own shader from lib/hub/charts/fireShader.ts (Node strips its types), drawn once at a fixed time through
// SwiftShader so the render is the same on any machine, then stored as a palette PNG.
// Usage: node design-lab/landing/burns-og/render.mjs
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { FIRE_FS, FIRE_RAMP, FIRE_VS, fireUnit } from '../../../lib/hub/charts/fireShader.ts';

const here = fileURLToPath(new URL('./', import.meta.url));
// a fixed frame: time 7.3 s (the reduced-motion still), heat 1.2 and a block's flare under the mark
const fire = { vs: FIRE_VS, fs: FIRE_FS, ramp: [...FIRE_RAMP], t: 7.3, heat: 1.2, flare: 0.9, unit: fireUnit(1200), base: 0.62 };
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/local/bin/chrome',
  args: ['--allow-file-access-from-files', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.route('**/*', (rt) => (/^(file|data):/.test(rt.request().url()) ? rt.continue() : rt.abort()));
await page.addInitScript((f) => { window.__fire = f; }, fire);
await page.goto(`file://${here}share-og.html`);
await page.evaluate(() => document.fonts.ready);
const fonts = await page.evaluate(async () => [
  await document.fonts.load('600 76px Unbounded'), await document.fonts.load('500 19px "JetBrains Mono"'),
].map((f) => f.length));
if (fonts.some((n) => !n)) throw new Error('kit fonts did not load');
await page.waitForFunction(() => window.__ready === true);
if (!(await page.evaluate(() => window.__fireDrawn === true))) throw new Error('the fire did not draw');
await page.waitForTimeout(300);
const out = fileURLToPath(new URL('../../../public/brand/swarm/social/swarm-burns-og-1200x630.png', import.meta.url));
// a 256 colour palette (sharp, from Next's own dependencies): the flames look the same and the file is half the size
const shot = await page.locator('#card').screenshot();
await sharp(shot).png({ palette: true, quality: 100, colours: 256, dither: 0.5, compressionLevel: 9 }).toFile(out);
await browser.close();
console.log(`rendered ${out}`);
