// Renders the New Year page's share image from the page itself (its art's still frame), straight into public/media.
// Usage: build and start the site, then node design-lab/landing/new-year-og/render.mjs http://127.0.0.1:3111
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3000');
const site = 'www.martinezaccess.com';
const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${site} ${base.host}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })).newPage();
await page.route(/_vercel\//, (r) => r.abort());
await page.goto(`http://${site}/`, { waitUntil: 'load' });
await page.addStyleTag({ content: `
  .ny-btn, .ny-fine, .ny-steps, .ny-logo, .ny-foot, .ny-wins { display: none !important; }
  .ny-hero { flex: none; height: 630px; padding: 0 40px !important; }
  .ny-year { font-size: 262px !important; }
  .ny-hero h1 { margin-top: 20px !important; font-size: 78px !important; }
  .ny-lede { max-width: 980px !important; margin: 24px 0 0 !important; font-size: 34px !important; }` });
await page.waitForSelector('.ny-hero[data-art]');
await page.waitForTimeout(600);
const out = fileURLToPath(new URL('../../../public/media/new-year-og-1200x630.png', import.meta.url));
await sharp(await page.screenshot()).png({ palette: true, colours: 256, dither: 0.8, compressionLevel: 9 }).toFile(out);
await browser.close();
console.log(`rendered ${out}`);
