import { coinMark } from "@/lib/hub/charts/bubbles";
import { SMART_IQ, topicName, type SmartCoin, type SmartTopic } from "@/lib/hub/smart";
import { CURVE_STOPS, apart, bell, cell, curveRgb, hive, iqX } from "./curve";

// The picture of a match, 1200 x 630, drawn in the player's own browser (it is sent nowhere): who beat whom, and both on
// the IQ curve (curve.ts, as on the page), each with their number.
const W = 1200;
const H = 630;
const INK = "#0B0B0D";
const BONE = "#EEEBE4";
const MUTED = "#A29E93";
const ICE = "#BFF7F2";
/** The curve's box in it. */
const [LEFT, WIDE, TOP, BASE, COIN] = [50, 1100, 352, 552, 40];

function image(src: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const i = new Image();
    i.onload = () => done(i);
    i.onerror = () => done(null);
    i.src = src;
  });
}

/** Text no wider than `max`, smaller until it fits. */
function fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number) {
  let p = px;
  do g.font = font(p);
  while (g.measureText(text).width > max && (p -= 2) > 16);
}

export type CardSide = { coin: SmartCoin; iq: number };

export async function smartCard(topic: SmartTopic, won: "win" | "loss" | "tie", me: CardSide, them: CardSide): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  const head = (px: number) => `600 ${px}px Unbounded, "Unbounded Fallback", sans-serif`;
  const body = (px: number, w = 600) => `${w} ${px}px "Hanken Grotesk", "Hanken Fallback", sans-serif`;
  await Promise.all([document.fonts.load(head(60)), document.fonts.load(body(40)), document.fonts.load(body(40, 700))]).catch(() => null);
  const sides = [me, them];
  const marks = sides.map((s) => coinMark(`cg:${s.coin.id}`, s.coin.sym));
  const [swarm, ...logos] = await Promise.all([image("/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg"), ...marks.map((m) => (m.src ? image(m.src) : null))]);
  const ink = (x: number, a = 1) => `rgba(${curveRgb(x).join(",")},${a})`;
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  for (const [x, y, r, tone] of [[600, 330, 620, "rgba(104,84,255,.3)"], [1030, 560, 400, "rgba(25,206,212,.2)"]] as const) {
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, tone);
    glow.addColorStop(1, "rgba(11,11,13,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  if (swarm) g.drawImage(swarm, 48, 40, 196, 60);
  g.textBaseline = "alphabetic";
  g.fillStyle = MUTED;
  g.font = body(28);
  g.textAlign = "right";
  g.fillText("joinswarm.ai/smart", W - 60, 80);
  g.textAlign = "center";
  g.fillText(topicName(topic), W / 2, 80);
  // who beat whom
  const name = (s: CardSide) => (s.coin.id || !s.coin.sym.includes(" ") ? s.coin.sym : "Mystery");
  g.fillStyle = BONE;
  const title = `${name(me)} ${won === "win" ? "beat" : won === "loss" ? "lost to" : "tied"} ${name(them)}`;
  fit(g, title, head, 88, W - 140);
  g.fillText(title, W / 2, 196);
  // the curve, its hive and its scale
  for (const c of hive(WIDE, BASE - TOP, 8.4)) {
    cell(g, LEFT + c.x, TOP + c.y, 7.2);
    g.fillStyle = ink(c.x / WIDE, Math.min(1, c.light * 1.1));
    g.fill();
  }
  const line = g.createLinearGradient(LEFT, 0, LEFT + WIDE, 0);
  for (const [at] of CURVE_STOPS) line.addColorStop(at, ink(at));
  g.beginPath();
  for (let i = 0; i <= 200; i++) g.lineTo(LEFT + (WIDE * i) / 200, BASE - (BASE - TOP) * bell(i / 200));
  g.strokeStyle = line;
  g.lineWidth = 4;
  g.shadowColor = "rgba(122,92,255,.9)";
  g.shadowBlur = 22;
  g.stroke();
  g.shadowBlur = 0;
  g.font = body(24);
  for (const n of SMART_IQ) {
    g.fillStyle = n === SMART_IQ[SMART_IQ.length - 1] ? ICE : MUTED;
    g.fillText(`IQ ${n}`, LEFT + WIDE * iqX(n), 594);
  }
  // both players on it
  const at = apart(iqX(me.iq), iqX(them.iq), 132 / WIDE);
  sides.forEach((s, k) => {
    const x = LEFT + WIDE * at[k];
    const y = BASE - (BASE - TOP) * bell(at[k]) - COIN - 6;
    const up = won === "tie" || (won === "win") === (k === 0);
    g.beginPath();
    g.arc(x, y, COIN + 4, 0, 2 * Math.PI);
    g.fillStyle = up ? BONE : INK;
    g.fill();
    g.save();
    g.beginPath();
    g.arc(x, y, COIN, 0, 2 * Math.PI);
    g.fillStyle = logos[k] ? BONE : "#2A2A2F";
    g.fill();
    g.clip();
    if (logos[k]) g.drawImage(logos[k], x - COIN, y - COIN, COIN * 2, COIN * 2);
    g.restore();
    if (!logos[k]) {
      g.fillStyle = BONE;
      g.font = body(38, 700);
      g.fillText(marks[k].letter, x, y + 13);
    }
    g.fillStyle = up ? ICE : MUTED;
    g.font = head(46);
    g.fillText(String(s.iq), x, y - COIN - 18);
  });
  return new Promise((done) => c.toBlob(done, "image/png"));
}
