import { SMART_IQ } from "@/lib/hub/smart";

// The quiz's curve, for the page (SmartCurve.tsx) and the score picture (smartCard.ts): the IQ scale's own bell, a normal
// curve around 100 with a step of 15, over a width of 0 to 1. The scale's ends (55 and 145) stand a little inside it.
const EDGE = 0.065;
const [LOW, HIGH] = [SMART_IQ[0], SMART_IQ[SMART_IQ.length - 1]];
export const iqX = (iq: number) => EDGE + ((iq - LOW) / (HIGH - LOW)) * (1 - 2 * EDGE);
const xIq = (x: number) => LOW + ((x - EDGE) / (1 - 2 * EDGE)) * (HIGH - LOW);
/** The curve's height at x, 0 to 1. */
export const bell = (x: number) => Math.exp(-(((xIq(x) - 100) / 15) ** 2) / 2);

/** The colors along it, from the low end to the high: night blue, violet, Swarm's teal, ice. */
export const CURVE_STOPS: readonly (readonly [at: number, r: number, g: number, b: number])[] = [
  [0, 38, 52, 104],
  [0.32, 58, 88, 214],
  [0.5, 122, 92, 255],
  [0.68, 74, 138, 255],
  [0.84, 25, 206, 212],
  [1, 216, 255, 250],
];
export function curveRgb(x: number): [number, number, number] {
  const i = Math.max(1, CURVE_STOPS.findIndex((s) => s[0] >= Math.min(1, Math.max(0, x))));
  const [a, b] = [CURVE_STOPS[i - 1], CURVE_STOPS[i]];
  const k = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((c) => Math.round(a[c] + (b[c] - a[c]) * k)) as [number, number, number];
}

/** Two coins on one curve, `gap` apart at least: the same place is shown as side by side. */
export function apart(a: number, b: number, gap: number): [number, number] {
  const d = b - a;
  if (Math.abs(d) >= gap) return [a, b];
  const push = (gap - Math.abs(d)) / 2;
  return d >= 0 ? [a - push, b + push] : [a + push, b - push];
}

/** A cell of the hive under the curve: a pointed hexagon. */
export function cell(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.cos((Math.PI / 3) * i - Math.PI / 2), y + r * Math.sin((Math.PI / 3) * i - Math.PI / 2));
  g.closePath();
}

const noise = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export type Cell = { x: number; y: number; light: number };
/** The cells that fit under a curve `w` wide and `h` high (y down, 0 at its top), brighter toward the high end. */
export function hive(w: number, h: number, r: number): Cell[] {
  const out: Cell[] = [];
  const dx = r * Math.sqrt(3);
  for (let row = 0; ; row++) {
    const y = h - r * 0.7 - row * r * 1.5;
    if (y < r * 0.6) break;
    for (let col = 0; col * dx < w + dx; col++) {
      const x = col * dx + (row % 2) * (dx / 2);
      const top = h - h * bell(x / w);
      if (y - r * 0.55 < top) continue;
      const near = 1 - Math.min(1, (y - top) / (h * 0.75));
      out.push({ x, y, light: (0.1 + 0.34 * near + 1.15 * Math.max(0, x / w - 0.6)) * (0.35 + 0.95 * noise(row * 97 + col)) });
    }
  }
  return out;
}
