// The features' pictures: the swarm's own cells, lit in the shape of what each page is for (Dec 30, 2026; Jesus: "maybe
// don't leak the exact screenshots of the features on swarm so competitors can't easily copy it"). Drawings, never a page:
// no name, no number, nothing of how a members' page is laid out. Written to public/brand/swarm/front (the front page) and
// public/brand/swarm/reel (the members' sign-in page).
//   NODE_PATH=$(npm root -g) node scripts/build-feature-art.mjs [--to DIR] [name ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const at = args.indexOf("--to");
const to = at < 0 ? "public/brand/swarm" : args.splice(at, 2)[1];
const NAMES = ["terminal", "portfolio", "whales", "trending", "scores", "crypto", "news", "signals"];
const FRONT = ["portfolio", "whales", "trending", "scores"];
const want = args.length ? args : NAMES;

/** In the browser: the shape is drawn on a sheet that is never shown, then every cell takes the color it finds under it. */
function draw({ name, w, h, cell, scale, loop, quality = 0.9 }) {
  const GREEN = "#30D158", RED = "#FF4245", WHITE = "#F5F5F7";
  const sheet = new OffscreenCanvas(w, h);
  const g = sheet.getContext("2d", { willReadFrequently: true });
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gray = (v) => `rgb(${v} ${v} ${v})`;
  // a square of 100 in the middle, as large as the picture lets it be
  const fit = (bw, bh, room = 0.8) => { const k = Math.min((w * room) / bw, (h * room) / bh); g.translate(w / 2, h / 2); g.scale(k, k); g.translate(-bw / 2, -bh / 2); return k; };
  g.lineCap = "round";
  g.lineJoin = "round";
  const SHAPES = {
    terminal() {
      // candles of no market: a wave that ends where it starts, so the strip runs round without a seam and tells nothing
      const dx = cell * Math.sqrt(3), step = dx * 4, n = Math.round(w / step), turn = (2 * Math.PI) / n, k = Math.max(1, Math.round(n / 16));
      const wild = Array.from({ length: n }, () => (rnd() - 0.5) * 0.1), y = (i) => h * (0.5 - 0.2 * Math.sin(i * turn * k) - 0.12 * Math.sin(i * turn * k * 3 + 1) + wild[i % n]);
      for (let i = 0; i < n; i++) {
        const a = y(i), b = y(i + 1), x = i * step + dx * 0.4, top = Math.min(a, b), tall = Math.max(Math.abs(a - b), cell * 4);
        g.fillStyle = b < a ? GREEN : RED;
        g.fillRect(x, top, dx * 2.75, tall);
        g.fillRect(x + dx, top - cell * (3 + rnd() * 6), dx * 0.7, tall + cell * (7 + rnd() * 8));
      }
    },
    portfolio() {
      const p = [[-0.02, 0.8], [0.1, 0.72], [0.19, 0.76], [0.31, 0.58], [0.41, 0.63], [0.53, 0.44], [0.63, 0.5], [0.76, 0.28], [0.86, 0.2]].map(([x, y]) => [x * w, y * h]);
      g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(p.at(-1)[0], h * 1.1); g.lineTo(0, h * 1.1); g.closePath();
      const f = g.createLinearGradient(0, h * 0.2, 0, h); f.addColorStop(0, "#1C5A2E"); f.addColorStop(1, "#0D1A11"); g.fillStyle = f; g.fill();
      g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.strokeStyle = GREEN; g.lineWidth = cell * 3; g.stroke();
      g.beginPath(); g.arc(...p.at(-1), cell * 4.6, 0, 7); g.fillStyle = WHITE; g.fill();
    },
    whales() {
      fit(660, 330, 0.88);
      const body = new Path2D("M38 178C40 128 96 82 188 74 286 66 372 96 440 128 476 144 506 146 530 132 540 108 556 82 590 62 596 92 588 118 572 140 596 142 620 152 634 174 604 184 572 180 546 168 512 186 470 202 420 222 350 250 268 266 190 262 110 258 44 232 38 178Z");
      const f = g.createLinearGradient(0, 60, 0, 265); f.addColorStop(0, gray(245)); f.addColorStop(0.45, gray(150)); f.addColorStop(1, gray(70)); g.fillStyle = f; g.fill(body);
      g.save(); g.clip(body);
      // the pale belly and its folds
      g.fillStyle = gray(225); g.fill(new Path2D("M36 190C96 206 190 214 300 204 270 250 200 268 140 262 80 254 44 232 36 190Z"));
      g.strokeStyle = gray(95); g.lineWidth = 7; for (const d of [0, 1, 2]) { g.beginPath(); g.moveTo(66 + d * 14, 210 + d * 17); g.quadraticCurveTo(160, 230 + d * 17, 270 - d * 14, 214 + d * 16); g.stroke(); }
      g.restore();
      g.fillStyle = gray(200); g.fill(new Path2D("M222 226C226 268 252 304 300 320 304 286 290 250 268 224Z"));
      g.fillStyle = "#000"; g.beginPath(); g.arc(118, 168, 11, 0, 7); g.fill();
      // its breath
      g.strokeStyle = gray(210); g.lineWidth = 8; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(186 + s * 5, 58); g.bezierCurveTo(186 + s * 6, 24, 186 + s * 22, 14, 186 + s * 44, 34); g.stroke(); }
    },
    trending() {
      const n = 6, step = w / n, tops = [0.62, 0.46, 0.56, 0.32, 0.5, 0.14];
      tops.forEach((t, i) => {
        const x = (i + 0.5) * step, down = i === 2, col = down ? RED : i === 5 ? GREEN : ["#1E7A36", "#239443", "", "#28AC4D", "#1E7A36"][i], a = step * 0.3, y = down ? h * 0.9 : h * t, s = down ? -1 : 1;
        g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(x + a, y + s * a * 1.15); g.lineTo(x + a * 0.42, y + s * a * 1.15); g.lineTo(x + a * 0.42, down ? h * t : h * 1.05); g.lineTo(x - a * 0.42, down ? h * t : h * 1.05); g.lineTo(x - a * 0.42, y + s * a * 1.15); g.lineTo(x - a, y + s * a * 1.15); g.closePath(); g.fill();
      });
    },
    scores() {
      fit(200, 200, 0.84);
      const six = (r) => { g.beginPath(); for (let i = 0; i <= 6; i++) { const t = (Math.PI / 3) * i - Math.PI / 2; g.lineTo(100 + r * Math.cos(t), 100 + r * Math.sin(t)); } };
      g.lineWidth = 15; g.lineCap = "butt"; six(90); g.strokeStyle = gray(58); g.stroke();
      g.setLineDash([540 * 0.8, 999]); six(90); g.strokeStyle = GREEN; g.stroke(); g.setLineDash([]);
      g.lineCap = "round"; g.lineWidth = 17; g.strokeStyle = WHITE; g.beginPath(); g.moveTo(66, 103); g.lineTo(91, 128); g.lineTo(137, 78); g.stroke();
    },
    crypto() {
      fit(200, 200, 0.88);
      g.fillStyle = gray(48); g.beginPath(); g.arc(100, 100, 98, 0, 7); g.fill(); g.strokeStyle = gray(150); g.lineWidth = 8; g.beginPath(); g.arc(100, 100, 94, 0, 7); g.stroke();
      g.translate(100, 100); g.rotate(0.2); g.strokeStyle = WHITE; g.lineWidth = 13; g.lineCap = "butt"; g.lineJoin = "miter";
      g.stroke(new Path2D("M-28-48V48M-44-48H10C46-48 46-1 10-1H-28M10-1C54-1 54 48 10 48H-44M-12-48V-70M14-48V-70M-12 48V70M14 48V70"));
    },
    news() {
      fit(300, 190, 0.86);
      g.fillStyle = gray(66); g.beginPath(); g.roundRect(104, 0, 196, 122, 26); g.fill(); g.beginPath(); g.moveTo(240, 110); g.lineTo(272, 156); g.lineTo(276, 100); g.fill();
      g.fillStyle = "#000"; g.beginPath(); g.roundRect(-10, 42, 216, 130, 34); g.fill();
      g.fillStyle = WHITE; g.beginPath(); g.roundRect(0, 52, 196, 110, 26); g.fill(); g.beginPath(); g.moveTo(26, 146); g.lineTo(24, 190); g.lineTo(70, 150); g.fill();
      g.strokeStyle = "#000"; g.lineWidth = 12; for (const [y, x] of [[86, 166], [108, 166], [130, 112]]) { g.beginPath(); g.moveTo(32, y); g.lineTo(x, y); g.stroke(); }
    },
    signals() {
      fit(260, 200, 0.84);
      g.fillStyle = GREEN; g.beginPath(); g.arc(130, 100, 20, 0, 7); g.fill();
      g.lineWidth = 15; for (const [r, v] of [[50, 245], [84, 165], [118, 90]]) for (const s of [0, Math.PI]) { g.strokeStyle = gray(v); g.beginPath(); g.arc(130, 100, r, s - 0.72, s + 0.72); g.stroke(); }
    },
  };
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.save();
  SHAPES[name]();
  g.restore();
  const seen = g.getImageData(0, 0, w, h).data;

  const cv = document.createElement("canvas");
  cv.width = w * scale;
  cv.height = h * scale;
  const c = cv.getContext("2d");
  c.scale(scale, scale);
  c.fillStyle = "#0B0B0D";
  c.fillRect(0, 0, w, h);
  const hex = (x, y, r) => { c.moveTo(x, y - r); for (const [a, b] of [[0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]]) c.lineTo(x + a * r, y + b * r); c.closePath(); };
  const dx = cell * 1.732, dy = cell * 1.5, lit = [];
  for (let r = -1; r * dy < h + cell; r++) for (let q = -1; q * dx < w + cell; q++) {
    const x = q * dx + (r & 1 ? dx / 2 : 0), y = r * dy;
    // what lies under the middle of the cell
    let R = 0, G = 0, B = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const px = Math.round(x + i), py = Math.round(y + j);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const k = (py * w + px) * 4; R += seen[k]; G += seen[k + 1]; B += seen[k + 2]; n++;
    }
    if (!n) continue;
    const v = Math.max(R, G, B) / n, edge = 1 - Math.hypot(loop ? 0 : (x - w / 2) / (w * 0.62), (y - h / 2) / (h * (loop ? 0.51 : 0.72))), breath = 0.8 + rnd() * 0.28;
    if (v > 26) lit.push([x, y, `rgb(${[R, G, B].map((t) => Math.min(255, Math.round((t / n) * breath))).join(" ")})`, v]);
    else if (edge > 0) { c.globalAlpha = Math.min(1, edge * (loop ? 2.6 : 1.8)) * (0.55 + rnd() * 0.45); c.beginPath(); hex(x, y, cell * 0.86); c.fillStyle = "#19191B"; c.fill(); c.globalAlpha = 1; }
  }
  for (const [x, y, col] of lit) { c.beginPath(); hex(x, y, cell * 0.86); c.fillStyle = col; c.fill(); }
  // their light on the cells round them: the shape itself, blurred
  c.save(); c.globalCompositeOperation = "lighter"; for (const [a, r] of [[0.3, 3.4], [0.22, 1.1]]) { c.globalAlpha = a; c.filter = `blur(${cell * r * scale}px)`; for (const x of loop ? [-w, 0, w] : [0]) c.drawImage(sheet, x, 0, w, h); } c.restore();
  // a few on their way in, with a tail
  for (let i = 0; i < (w * h) / 26000; i++) {
    const x = loop ? cell * 9 + rnd() * (w - cell * 18) : rnd() * w, y = rnd() * h, k = (Math.round(Math.min(h - 1, y)) * w + Math.round(Math.min(w - 1, x))) * 4;
    if (seen[k] + seen[k + 1] + seen[k + 2] > 40) continue;
    const t = Math.atan2(h / 2 - y, w / 2 - x) + (rnd() - 0.5), far = cell * (3 + rnd() * 5), tail = c.createLinearGradient(x, y, x - Math.cos(t) * far, y - Math.sin(t) * far);
    tail.addColorStop(0, "rgb(245 245 247 / .55)"); tail.addColorStop(1, "rgb(245 245 247 / 0)");
    c.strokeStyle = tail; c.lineWidth = cell * 0.22; c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.cos(t) * far, y - Math.sin(t) * far); c.stroke();
    c.fillStyle = "#F5F5F7"; c.beginPath(); c.arc(x, y, cell * 0.3, 0, 7); c.fill();
  }
  return cv.toDataURL("image/webp", quality);
}

const browser = await chromium.launch();
const page = await browser.newPage();
const save = async (dir, file, o) => {
  const b = Buffer.from((await page.evaluate(draw, o)).split(",")[1], "base64");
  mkdirSync(`${to}/${dir}`, { recursive: true });
  writeFileSync(`${to}/${dir}/${file}.webp`, b);
  console.log(`${dir}/${file}.webp`, b.length);
};
for (const name of want) {
  await save("reel", name, { name, w: 360, h: 225, cell: 4, scale: 2, quality: 0.7 });
  if (name === "terminal") {
    // a whole number of cells and of candles from edge to edge
    await save("front", "terminal", { name, w: 1280, h: 400, cell: 10 / Math.sqrt(3), scale: 2, loop: true });
    await save("front", "terminal-phone", { name, w: 640, h: 260, cell: 10 / Math.sqrt(3), scale: 2, loop: true });
  }
  if (FRONT.includes(name)) await save("front", name, { name, w: 616, h: 340, cell: 5, scale: 2 });
}
await browser.close();
