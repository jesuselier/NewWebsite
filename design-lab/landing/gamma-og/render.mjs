// Renders the gamma page's share image in Chrome (no image model, kit fonts only), straight into public/: the page's own
// shader at one moment, with the words over it.
// Usage: node design-lab/landing/gamma-og/render.mjs
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { GAMMA_FS, GAMMA_TAPS, GAMMA_VS, gammaCam } from '../../../lib/hub/charts/gammaShader.ts';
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
  uCss: [1200, 630], uT: [8.3], uGlow: [1.1], uPulse: [99], uSteps: [16], uCam: gammaCam(1200, 330),
  uSh: fireShield({ left: 0, top: 0, width: 1200, height: 630 }, { left: 170, top: 40, width: 860, height: 280 }),
};
await page.evaluate(({ vs, fs, u, taps }) => {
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
  g.uniform3fv(g.getUniformLocation(p, 'uTap'), taps);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
}, { vs: GAMMA_VS, fs: GAMMA_FS, u, taps: Array.from({ length: GAMMA_TAPS }, () => [0, 0, 99]).flat() });
await page.waitForTimeout(300);
const out = fileURLToPath(new URL('../../../public/brand/swarm/social/swarm-gamma-og-1200x630.png', import.meta.url));
// one hue, so 256 colours hold it: a quarter of the size, and chat apps that skip a heavy preview show it
await sharp(await page.locator('#card').screenshot()).png({ palette: true, colours: 256, dither: 0.6, compressionLevel: 9 }).toFile(out);
await browser.close();
console.log(`rendered ${out}`);
