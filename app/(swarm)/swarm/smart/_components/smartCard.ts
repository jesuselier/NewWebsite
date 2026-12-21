import { coinMark } from "@/lib/hub/charts/bubbles";
import { SMART_ROUND, topicName, type SmartCoin, type SmartTopic } from "@/lib/hub/smart";

// The picture of a match, 1200 x 630, drawn in the player's own browser (it is sent nowhere): who beat whom, both scores,
// the topic and the address. Swarm's ground, type and hexagons; each player's five questions are five cells, lit for a
// right one.
const W = 1200;
const H = 630;
const INK = "#0B0B0D";
const BONE = "#EEEBE4";
const MUTED = "#8C887F";
const LIT = "#069FA6";

function hex(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  g.closePath();
}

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

export type CardSide = { coin: SmartCoin; points: number; right: readonly boolean[] };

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
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  // a faint hive behind it
  g.lineWidth = 1.5;
  g.strokeStyle = "rgba(238,235,228,.055)";
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 16; col++) {
      hex(g, col * 82 + (row % 2) * 41, row * 71, 40);
      g.stroke();
    }
  if (swarm) g.drawImage(swarm, 56, 44, 196, 60);
  g.textBaseline = "alphabetic";
  g.textAlign = "right";
  g.font = body(28);
  g.fillStyle = MUTED;
  g.fillText("joinswarm.ai/smart", W - 60, 84);
  // who beat whom
  const name = (s: CardSide) => (s.coin.id || !s.coin.sym.includes(" ") ? s.coin.sym : "Mystery");
  g.textAlign = "center";
  g.fillStyle = BONE;
  const title = `${name(me)} ${won === "win" ? "beat" : won === "loss" ? "lost to" : "tied"} ${name(them)}`;
  fit(g, title, head, 84, W - 140);
  g.fillText(title, W / 2, 232);
  // each side: the coin, the points, the five cells
  sides.forEach((s, k) => {
    const x = k === 0 ? 318 : 882;
    const up = won === "tie" || (won === "win") === (k === 0);
    const points = s.points.toLocaleString("en-US");
    g.font = head(88);
    g.textAlign = "left";
    const wide = g.measureText(points).width;
    const from = x - (84 + 24 + wide) / 2;
    g.save();
    g.beginPath();
    g.arc(from + 42, 356, 42, 0, 2 * Math.PI);
    g.fillStyle = logos[k] ? BONE : "#2A2A2F";
    g.fill();
    g.clip();
    if (logos[k]) g.drawImage(logos[k], from, 314, 84, 84);
    g.restore();
    if (!logos[k]) {
      g.fillStyle = BONE;
      g.font = body(38, 700);
      g.textAlign = "center";
      g.fillText(marks[k].letter, from + 42, 370);
      g.textAlign = "left";
      g.font = head(88);
    }
    g.fillStyle = up ? BONE : MUTED;
    g.fillText(points, from + 84 + 24, 388);
    for (let i = 0; i < SMART_ROUND; i++) {
      const ok = !!s.right[i];
      const px = x + (i - 2) * 76;
      hex(g, px, 482, 38);
      g.fillStyle = ok ? LIT : "rgba(238,235,228,.05)";
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = ok ? LIT : "#3A3A40";
      g.stroke();
      if (!ok) continue;
      g.beginPath();
      g.moveTo(px - 13, 483);
      g.lineTo(px - 3, 493);
      g.lineTo(px + 14, 473);
      g.lineWidth = 6;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.strokeStyle = INK;
      g.stroke();
    }
  });
  g.textAlign = "center";
  g.font = body(32);
  g.fillStyle = MUTED;
  g.fillText(topicName(topic), W / 2, 580);
  return new Promise((done) => c.toBlob(done, "image/png"));
}
