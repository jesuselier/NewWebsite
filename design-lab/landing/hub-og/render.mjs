// Renders the Swarm share cards in Chrome (no image model, the site's own fonts only), straight into public/.
// Usage: node design-lab/landing/hub-og/render.mjs [card ...]
//        node design-lab/landing/hub-og/render.mjs --art=http://localhost:3000/swarm/front   takes hive.webp from the site itself
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const here = fileURLToPath(new URL('./', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/local/bin/chrome', args: ['--allow-file-access-from-files'] });
const art = process.argv.find((a) => a.startsWith('--art='))?.slice(6);
if (art) {
  // the front page's art alone, at the card's size and twice as sharp, once its sparks are on their way
  const page = await browser.newPage({ viewport: { width: 1200, height: 360 }, deviceScaleFactor: 2 });
  await page.goto(art, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: `body > *, .fp > *, main > * { visibility: hidden !important; } .fp-door { --u: ${360 / 212}px !important; position: fixed !important; inset: 0 !important; z-index: 99; visibility: visible !important; background: #0B0B0D; } .fp-door > :not(.mp-hive) { display: none !important; } .fp-door > .mp-hive { visibility: visible !important; }` });
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await page.locator('.mp-hive[data-on]').waitFor({ state: 'attached' });
  await page.waitForTimeout(4_000);
  await sharp(await page.screenshot()).webp({ quality: 96 }).toFile(`${here}hive.webp`);
  await browser.close();
  process.exit();
}
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const card of process.argv.length > 2 ? process.argv.slice(2) : ['front', 'hub', 'whales', 'terminal', 'trending', 'portfolio', 'crypto', 'scores', 'subnets']) {
  const page = await ctx.newPage();
  await page.goto(`file://${here}share-og.html?card=${card}`);
  const fonts = await page.evaluate(async () => [
    await document.fonts.load('800 112px "Bricolage Grotesque"'), await document.fonts.load('500 36px "Host Grotesk"')
  ].map(f => f.length));
  if (fonts.some(n => !n)) throw new Error('the fonts did not load');
  await page.waitForTimeout(300);
  const out = fileURLToPath(new URL(`../../../public/brand/swarm/social/swarm-${card}-share-1200x630.png`, import.meta.url));
  // 256 colours are plenty for black and white art, and keep each card under 300 KB
  await sharp(await page.locator('#card').screenshot()).png({ palette: true, colours: 256, effort: 10 }).toFile(out);
  await page.close();
  console.log(`rendered ${out}`);
}
await browser.close();
