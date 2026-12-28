// Renders the Venice page's share image in Chrome (no image model, kit fonts only), straight into public/: the page's own
// shader at one moment, with the words over it.
// Usage: node design-lab/landing/venice-og/render.mjs
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { VENICE_FS, VENICE_VS } from '../../../lib/hub/charts/veniceShader.ts';
import { fireShield } from '../../../lib/hub/charts/shield.ts';
const here = fileURLToPath(new URL('./', import.meta.url));
const browser = await chromium.launch({ args: ['--allow-file-access-from-files', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto(`file://${here}share-og.html`);
await page.evaluate(() => document.fonts.ready);
const fonts = await page.evaluate(async () => [
  await document.fonts.load('600 92px Unbounded'), await document.fonts.load('500 22px "JetBrains Mono"')
].map(f => f.length));
if (fonts.some(n => !n)) throw new Error('kit fonts did not load');
const u = {
  uCss: [1200, 630], uT: [23.4], uHeat: [0.86], uOct: [5], uUnit: [96], uWater: [150],
  uSh: fireShield({ left: 0, top: 0, width: 1200, height: 630 }, { left: 170, top: 40, width: 860, height: 280 }),
};
await page.evaluate(({ vs, fs, u }) => {
  const c = document.getElementById('art');
  const g = c.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  const p = g.createProgram();
  for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
    const s = g.createShader(type);
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
    g.attachShader(p, s);
  }
  g.linkProgram(p);
  g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const a = g.getAttribLocation(p, 'a');
  g.enableVertexAttribArray(a);
  g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  g.viewport(0, 0, c.width, c.height);
  for (const [k, v] of Object.entries(u)) g[`uniform${v.length}f`](g.getUniformLocation(p, k), ...v);
  // two burns have just fallen in
  g.uniform4fv(g.getUniformLocation(p, 'uR'), new Float32Array([330, 0.42, 1.3, 1, 880, 0.3, 0.8, 0.9, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1, 0]));
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
}, { vs: VENICE_VS, fs: VENICE_FS, u });
await page.waitForTimeout(300);
const out = fileURLToPath(new URL('../../../public/brand/swarm/social/swarm-venice-og-1200x630.png', import.meta.url));
// one hue, so 256 colours hold it: a quarter of the size, and chat apps that skip a heavy preview show it
await sharp(await page.locator('#card').screenshot()).png({ palette: true, colours: 256, dither: 0.6, compressionLevel: 9 }).toFile(out);
await browser.close();
console.log(`rendered ${out}`);
