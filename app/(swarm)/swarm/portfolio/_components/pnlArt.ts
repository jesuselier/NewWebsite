// The picture of a trade (PnlCard.tsx), drawn on a canvas of the member's own browser: the price from the entry to the
// exit in Swarm's honeycomb, whose cells light up between what was paid and what it was worth. One of the pictures made for
// it can stand over that, never behind it (Jesus, Jan 1, 2027: "the actual trade is difficult to see over the graphics").

import { referLink } from "@/lib/hub/affiliate";
import { logoSrc, monogram } from "@/lib/hub/bittensorScreener";
import { etDay } from "@/lib/hub/format";
import { artSrc, costs, heightAt, heldFor, marksFor, pctWords, stakingPart, type Deal, type Look, type Spot } from "@/lib/hub/pnl";
import { qrOf } from "@/lib/hub/qr";
import { SWARM_ORIGIN } from "@/lib/swarm";

/** What it is laid out in, and how many pixels each of those gets. */
export const W = 1200;
export const H = 675;
const SHARP = 2;
const PAD = 48;
const INK = "#0B0B0D";
const WHITE = "#F5F5F7";
const GRAY = "#AEAEB2";
const UP = "#30D158";
const DN = "#FF4245";
const BODY = '"Host Grotesk", "Host Fallback", system-ui, sans-serif';
const HEAD = '"Bricolage Grotesque", "Bricolage Fallback", system-ui, sans-serif';
/** Where things stand: the chart beside the number, or under a picture as wide as the card. `cell`: of the comb. */
const BARE = { x0: 632, x1: W - PAD - 24, y0: 120, y1: 420, big: 148, at: 336, cell: 15 };
const UNDER = { x0: PAD + 27, x1: W - PAD - 27, y0: 346, y1: 436, big: 124, at: 250, cell: 11 };
/** How large a picture is drawn, and where, for what it shows to fill the corner over the chart. */
const AT: Partial<Record<Look, [size: number, x: number, y: number]>> = { monolith: [0.68, 384, -36], coin: [0.7, 360, -58], bee: [0.84, 240, -46], mind: [0.72, 336, -76], bull: [0.67, 396, -34] };
/** What is left of it is dark from here down: the trade is read on black. */
const FLOOR = 326;
/** The code's plate. */
const CODE = 128;
/** As short as it can be, so that its squares are large: our own www address answers for it. */
const HOME = SWARM_ORIGIN.replace("www.", "");

const pictures = new Map<string, Promise<HTMLImageElement | null>>();
/** Ours alone: one from elsewhere would lock the canvas. Null: there is none (the logo route says so with one pixel). */
function picture(src: string): Promise<HTMLImageElement | null> {
  const had = pictures.get(src);
  if (had) return had;
  const got = new Promise<HTMLImageElement | null>((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth > 1 ? img : null);
    img.onerror = () => {
      pictures.delete(src);
      done(null);
    };
    img.src = src;
  });
  pictures.set(src, got);
  return got;
}

/** What it says, for who hears the page. */
export function dealWords(d: Deal, amount: string | null): string {
  return `${d.name}, ${pctWords(d.by)}${amount ? `, ${amount}` : ""}. Entry ${costs(d.entry, d.unit)}, ${d.open ? "now" : "exit"} ${costs(d.exit, d.unit)}. Held ${heldFor(d.to - d.from)}.`;
}

/** One cell of the comb. */
function cell(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.sin((i * Math.PI) / 3), y - r * Math.cos((i * Math.PI) / 3));
  c.closePath();
}

/** Draws it, once what it needs is there. `amount`: what it made, as words; null: left out. `from`: the member's Whop username, so that
 * whoever joins with the code counts as theirs; null: not known. False: `stale` said so in between, and nothing was drawn. */
export async function drawDeal(canvas: HTMLCanvasElement, d: Deal, line: readonly Spot[], amount: string | null, look: Look, from: string | null, stale: () => boolean): Promise<boolean> {
  const fonts = [`800 148px ${HEAD}`, `800 44px ${HEAD}`, `600 44px ${BODY}`, `400 30px ${BODY}`];
  const [logo, art] = (await Promise.all([d.logo ? picture(logoSrc(d.n, d.logo, true)) : null, look === "hive" ? null : picture(artSrc(look)), ...fonts.map((f) => document.fonts.load(f, "A1").catch(() => []))])) as (HTMLImageElement | null)[];
  if (stale()) return false;
  const c = canvas.getContext("2d");
  if (!c) return false;
  canvas.width = W * SHARP;
  canvas.height = H * SHARP;
  c.scale(SHARP, SHARP);
  const won = d.by >= 0;
  const tone = won ? UP : DN;
  c.fillStyle = INK;
  c.fillRect(0, 0, W, H);
  if (art) {
    const [size, dx, dy] = AT[look] ?? [1, 0, 0];
    c.drawImage(art, dx, dy, W * size, H * size);
    // its light takes the trade's color, and its brightest stays white
    c.globalCompositeOperation = "color";
    c.globalAlpha = 0.72;
    c.fillStyle = tone;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    // it comes out of the dark on the left, and goes back into it over the chart
    for (const [x0, y0, x1, y1] of [[dx, 0, dx + 320, 0], [0, FLOOR, 0, FLOOR - 120]]) {
      const shade = c.createLinearGradient(x0, y0, x1, y1);
      for (const [at, part] of [[0, 1], [0.4, 0.7], [1, 0]]) shade.addColorStop(at, `rgba(11, 11, 13, ${part})`);
      c.fillStyle = shade;
      c.fillRect(0, 0, W, H);
    }
  }
  const { x0: X0, x1: X1, y0: Y0, y1: Y1, big: BIG, at: MIDDLE, cell: r } = art ? UNDER : BARE;

  // the price, and what was paid for it
  const all = [d.entry, ...line.map((s) => s[1])];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const span = high - low || high || 1;
  const x = (t: number) => (d.to > d.from ? X0 + ((X1 - X0) * (t - d.from)) / (d.to - d.from) : X1);
  const y = (p: number) => Y1 - ((Y1 - Y0) * (p - low)) / span;
  const paid = y(d.entry);

  // the comb: lit between the two, brightest at the price
  const step = r * Math.sqrt(3);
  for (let row = 0, cy = art ? FLOOR + 6 : 6; cy < H + r; row++, cy += r * 1.5) {
    for (let cx = row % 2 ? step / 2 : 0; cx < W + r; cx += step) {
      const inside = cx >= X0 - step / 2 && cx <= X1 + step / 2;
      const at = inside ? y(heightAt(line, d.from + ((d.to - d.from) * (Math.min(X1, Math.max(X0, cx)) - X0)) / (X1 - X0))) : paid;
      const lit = inside && cy > Math.min(at, paid) - r * 0.4 && cy < Math.max(at, paid) + r * 0.4;
      cell(c, cx, cy, r - 1.5);
      if (lit) {
        const near = 1 - Math.min(1, Math.abs(cy - at) / Math.max(r, Math.abs(paid - at)));
        c.globalAlpha = 0.16 + 0.5 * near * near;
        c.fillStyle = at <= paid ? UP : DN;
        c.fill();
      } else {
        // it fades where the words are
        c.globalAlpha = 0.05 * Math.min(1, Math.max(0, art ? 1 - Math.abs(cy - (Y0 + Y1) / 2) / 110 : (cx - 420) / 360));
        c.strokeStyle = WHITE;
        c.lineWidth = 1.2;
        if (c.globalAlpha > 0) c.stroke();
      }
    }
  }
  c.globalAlpha = 0.4;
  c.fillStyle = WHITE;
  c.fillRect(X0, paid - 1, X1 - X0, 2);
  c.globalAlpha = 1;
  c.beginPath();
  for (const [t, p] of line) c.lineTo(x(t), y(p));
  c.lineJoin = c.lineCap = "round";
  c.strokeStyle = tone;
  c.lineWidth = 6;
  c.stroke();
  c.textAlign = "center";
  for (const m of marksFor(d.marks, x, 52)) {
    const [mx, my] = [x(m.t), y(m.p)];
    c.beginPath();
    c.arc(mx, my, 27, 0, Math.PI * 2);
    c.fillStyle = INK;
    c.fill();
    c.beginPath();
    c.arc(mx, my, 23, 0, Math.PI * 2);
    c.fillStyle = m.buy ? UP : DN;
    c.fill();
    c.fillStyle = INK;
    c.font = `800 28px ${BODY}`;
    c.fillText(m.buy ? "B" : "S", mx, my + 10);
  }

  // whose it is
  c.save();
  c.beginPath();
  c.arc(PAD + 40, PAD + 40, 40, 0, Math.PI * 2);
  c.clip();
  if (logo) {
    // a black logo on nothing needs the light under it, as everywhere on the site
    c.beginPath();
    c.arc(PAD + 40, PAD + 40, 39, 0, Math.PI * 2);
    c.fillStyle = "#EEEBE4";
    c.fill();
    const k = 80 / Math.min(logo.naturalWidth, logo.naturalHeight);
    c.drawImage(logo, PAD + 40 - (logo.naturalWidth * k) / 2, PAD + 40 - (logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k);
  } else {
    c.fillStyle = "#3A3A3C";
    c.fillRect(PAD, PAD, 80, 80);
    c.fillStyle = WHITE;
    c.font = `800 40px ${HEAD}`;
    c.fillText(monogram(d.name), PAD + 40, PAD + 54);
  }
  c.restore();
  c.textAlign = "left";
  /** As large as it can be in so much room. */
  const fit = (words: string, font: (px: number) => string, px: number, room: number): number => {
    c.font = font(px);
    const wide = c.measureText(words).width;
    const size = wide > room ? Math.floor((px * room) / wide) : px;
    c.font = font(size);
    return size;
  };
  c.fillStyle = WHITE;
  fit(d.name, (px) => `800 ${px}px ${HEAD}`, 48, 640);
  c.fillText(d.name, PAD + 104, PAD + 38);
  c.font = `400 30px ${BODY}`;
  c.fillStyle = GRAY;
  c.fillText(`SN${d.n}`, PAD + 104, PAD + 76);

  // what it made
  const big = pctWords(d.by);
  c.fillStyle = tone;
  const room = 512;
  fit(big, (px) => `800 ${px}px ${HEAD}`, BIG, room);
  c.fillText(big, PAD - 4, MIDDLE);
  const under = MIDDLE + 50;
  let along = PAD;
  if (amount) {
    c.fillStyle = WHITE;
    fit(amount, (px) => `600 ${px}px ${BODY}`, 36, room / 2);
    c.fillText(amount, PAD, under);
    along += c.measureText(amount).width + 20;
  }
  c.font = `400 30px ${BODY}`;
  c.fillStyle = GRAY;
  const [since, till] = [etDay(d.from), etDay(d.to)];
  c.fillText(d.open ? `Since ${since}` : since === till ? till : `${since} to ${till}`, along, under);

  // and how: as large as they can be beside whose card it is
  const more = stakingPart(d);
  const SITE = 24;
  const [qx, qy] = [W - PAD - CODE - 8, H - PAD - SITE * 0.72 - 12 - CODE];
  const facts = [["Entry", costs(d.entry, d.unit)], [d.open ? "Now" : "Exit", costs(d.exit, d.unit)], ["Held", heldFor(d.to - d.from)], ...(more === null ? [] : [["Staking", pctWords(more)]])];
  const widths = (px: number) => facts.map(([label, value]) => Math.max(...[[label, 400, px * 0.68], [value, 600, px]].map(([words, weight, size]) => ((c.font = `${weight} ${size}px ${BODY}`), c.measureText(`${words}`).width))));
  let px = 44;
  const whole = () => widths(px).reduce((sum, w) => sum + w + px, -px);
  while (px > 28 && PAD + whole() > qx - 48) px -= 2;
  let at = PAD;
  widths(px).forEach((wide, i) => {
    c.font = `600 ${px}px ${BODY}`;
    c.fillStyle = WHITE;
    c.fillText(facts[i][1], at, H - PAD);
    c.font = `400 ${px * 0.68}px ${BODY}`;
    c.fillStyle = GRAY;
    c.fillText(facts[i][0], at, H - PAD - px * 1.25);
    at += wide + px;
  });

  // where it is from, to be scanned
  c.fillStyle = WHITE;
  c.beginPath();
  c.roundRect(qx, qy, CODE, CODE, 12);
  c.fill();
  c.fillStyle = INK;
  const code = qrOf(from ? referLink(`${HOME}/`, from) : HOME) ?? [];
  // four squares of room all round, as a reader needs
  const dot = CODE / (code.length + 8);
  code.forEach((row, y) =>
    row.forEach((on, x) => {
      // a hair over, so that no seam shows between two
      if (on) c.fillRect(qx + (x + 4) * dot, qy + (y + 4) * dot, dot + 0.1, dot + 0.1);
    }),
  );
  // the address right under it (Jesus, Jan 1, 2027: "qr should be right above the joinswarm.ai")
  c.textAlign = "center";
  c.font = `600 ${SITE}px ${BODY}`;
  c.fillStyle = WHITE;
  c.fillText("joinswarm.ai", qx + CODE / 2, H - PAD);
  return true;
}
