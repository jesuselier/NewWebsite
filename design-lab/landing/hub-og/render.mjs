// Renders the Swarm share cards in Chrome (no image model, the site's own fonts only), straight into public/.
// Usage: node design-lab/landing/hub-og/render.mjs [card ...]
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('./', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/local/bin/chrome', args: ['--allow-file-access-from-files'] });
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
  await page.locator('#card').screenshot({ path: out });
  await page.close();
  console.log(`rendered ${out}`);
}
await browser.close();
