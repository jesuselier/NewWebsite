import { coinMark } from "@/lib/hub/charts/bubbles";
import { SMART_ROUND, SMART_TOPICS, smartTally, type SmartCoin, type SmartScore, type SmartTopic } from "@/lib/hub/smart";

// The picture of a score, 1200 x 630, drawn in the player's own browser (nothing is sent anywhere): the coin, the topic,
// the score and the address. Swarm's ground, type and hexagons; the five questions are five cells, lit for a right one.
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

export async function smartCard(coin: SmartCoin, topic: SmartTopic, score: SmartScore, right: readonly boolean[]): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  const head = (px: number) => `600 ${px}px Unbounded, "Unbounded Fallback", sans-serif`;
  const body = (px: number, w = 600) => `${w} ${px}px "Hanken Grotesk", "Hanken Fallback", sans-serif`;
  await Promise.all([document.fonts.load(head(60)), document.fonts.load(body(40)), document.fonts.load(body(40, 700))]).catch(() => null);
  const mark = coinMark(`cg:${coin.id}`, coin.sym);
  const [swarm, logo] = await Promise.all([image("/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg"), mark.src ? image(mark.src) : null]);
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
  if (swarm) g.drawImage(swarm, 68, 52, 196, 60);
  g.textBaseline = "alphabetic";
  g.textAlign = "right";
  g.font = body(28);
  g.fillStyle = MUTED;
  g.fillText("joinswarm.ai/smart", W - 72, 92);
  g.textAlign = "left";
  // what they hold
  const y = 232;
  if (logo) {
    g.save();
    g.beginPath();
    g.arc(108, y - 14, 36, 0, 2 * Math.PI);
    g.fillStyle = BONE;
    g.fill();
    g.clip();
    g.drawImage(logo, 72, y - 50, 72, 72);
    g.restore();
  }
  const x = logo ? 164 : 72;
  g.fillStyle = BONE;
  const who = `${coin.sym} holder`;
  fit(g, who, (p) => body(p, 700), 48, W - x - 72);
  g.fillText(who, x, y);
  // the score
  g.font = head(150);
  g.fillText(`${score.right}/${SMART_ROUND}`, 64, 420);
  g.font = body(40, 700);
  g.fillText(SMART_TOPICS.find((t) => t.id === topic)!.name, 72, 498);
  g.font = body(30);
  g.fillStyle = MUTED;
  g.fillText(smartTally(score), 72, 546);
  // five cells
  right.forEach((ok, i) => {
    const px = 700 + (i % 3) * 156 + (i > 2 ? 78 : 0);
    const py = i > 2 ? 438 : 303;
    hex(g, px, py, 76);
    g.fillStyle = ok ? LIT : "rgba(238,235,228,.05)";
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = ok ? LIT : "#3A3A40";
    g.stroke();
    if (ok) {
      g.beginPath();
      g.moveTo(px - 26, py + 2);
      g.lineTo(px - 7, py + 21);
      g.lineTo(px + 28, py - 18);
      g.lineWidth = 11;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.strokeStyle = INK;
      g.stroke();
    }
  });
  return new Promise((done) => c.toBlob(done, "image/png"));
}
