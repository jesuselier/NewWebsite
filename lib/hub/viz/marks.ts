// Mark geometry for the hub's SVG charts (BUILD-SPEC section 5): bar paths with a rounded data end and a square
// baseline, line and area paths, text width estimates and a greedy label placer. Pure: no run-time imports.

/** One decimal place: SVG paths stay short and identical on the server and in the browser. */
export function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * A horizontal bar of thickness `thick` centred on `y`, starting at the baseline `x0` and `len` long, growing right
 * (dir 1) or left (dir -1). The data end is rounded (radius min(4, len / 2, thick / 2)); the baseline end is square.
 * Empty string when len <= 0.
 */
export function barPath(x0: number, y: number, len: number, thick: number, dir: 1 | -1): string {
  if (!(len > 0) || !(thick > 0)) return "";
  const r = r1(Math.min(4, len / 2, thick / 2));
  const y0 = r1(y - thick / 2);
  const y1 = r1(y + thick / 2);
  const a = r1(x0);
  if (dir > 0) {
    const b = r1(x0 + len);
    if (r <= 0) return `M${a},${y0}H${b}V${y1}H${a}Z`;
    return `M${a},${y0}H${r1(b - r)}A${r},${r} 0 0 1 ${b},${r1(y0 + r)}V${r1(y1 - r)}A${r},${r} 0 0 1 ${r1(b - r)},${y1}H${a}Z`;
  }
  const b = r1(x0 - len);
  if (r <= 0) return `M${a},${y0}H${b}V${y1}H${a}Z`;
  return `M${a},${y0}H${r1(b + r)}A${r},${r} 0 0 0 ${b},${r1(y0 + r)}V${r1(y1 - r)}A${r},${r} 0 0 0 ${r1(b + r)},${y1}H${a}Z`;
}

/**
 * A vertical bar (a column) of width `thick` centred on `x`, from the baseline `y0`, `len` tall, growing up (dir 1) or
 * down (dir -1). Rounded data end, square baseline, as barPath.
 */
export function colPath(x: number, y0: number, len: number, thick: number, dir: 1 | -1): string {
  if (!(len > 0) || !(thick > 0)) return "";
  const r = r1(Math.min(4, len / 2, thick / 2));
  const x0 = r1(x - thick / 2);
  const x1 = r1(x + thick / 2);
  const b = r1(y0);
  if (dir > 0) {
    const top = r1(y0 - len);
    if (r <= 0) return `M${x0},${b}V${top}H${x1}V${b}Z`;
    return `M${x0},${b}V${r1(top + r)}A${r},${r} 0 0 1 ${r1(x0 + r)},${top}H${r1(x1 - r)}A${r},${r} 0 0 1 ${x1},${r1(top + r)}V${b}Z`;
  }
  const bot = r1(y0 + len);
  if (r <= 0) return `M${x0},${b}V${bot}H${x1}V${b}Z`;
  return `M${x0},${b}V${r1(bot - r)}A${r},${r} 0 0 0 ${r1(x0 + r)},${bot}H${r1(x1 - r)}A${r},${r} 0 0 0 ${x1},${r1(bot - r)}V${b}Z`;
}

/** A polyline through the points; a null point breaks the line (a gap, never interpolated). */
export function linePath(points: ([number, number] | null)[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${r1(p[0])},${r1(p[1])}`;
    pen = true;
  }
  return d;
}

/** The area between a line and a horizontal baseline at `baseY` (for 10% washes); null points split the area. */
export function areaPath(points: ([number, number] | null)[], baseY: number): string {
  let d = "";
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length > 1) {
      d += `M${r1(run[0][0])},${r1(baseY)}`;
      for (const [x, y] of run) d += `L${r1(x)},${r1(y)}`;
      d += `L${r1(run[run.length - 1][0])},${r1(baseY)}Z`;
    }
    run = [];
  };
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) flush();
    else run.push(p);
  }
  flush();
  return d;
}

/**
 * Estimated width of a label in px, rounded up: JetBrains Mono advances 0.6 em per glyph; Hanken Grotesk averages
 * 0.56 em. Used to fit, truncate and de-collide labels in the layout (no DOM measuring).
 */
export function textWidth(s: string, size: number, font: "mono" | "body" = "mono"): number {
  const n = Array.from(s).length;
  return Math.ceil(n * size * (font === "mono" ? 0.6 : 0.56));
}

/** Shortens a label to fit `maxPx` with an ellipsis ("…" is not a dash). */
export function fitText(s: string, maxPx: number, size: number, font: "mono" | "body" = "mono"): string {
  if (textWidth(s, size, font) <= maxPx) return s;
  const chars = Array.from(s);
  while (chars.length > 1 && textWidth(`${chars.join("").trimEnd()}…`, size, font) > maxPx) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** A label candidate: its box (top-left x, y, width, height) and how much it matters (higher first). */
export type LabelBox = { x: number; y: number; w: number; h: number; priority: number };

/**
 * Greedy label placement: candidates in priority order (ties keep input order), each kept only when its box does not
 * come within `gap` px of a box already kept, until `maxCount` are kept. Returns the kept candidates in input order.
 */
export function placeLabels<T extends LabelBox>(candidates: T[], maxCount: number, gap = 2): T[] {
  const order = candidates.map((c, i) => ({ c, i })).sort((a, b) => b.c.priority - a.c.priority || a.i - b.i);
  const kept: { c: T; i: number }[] = [];
  for (const o of order) {
    if (kept.length >= maxCount) break;
    const a = o.c;
    const clash = kept.some(({ c: b }) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap);
    if (!clash) kept.push(o);
  }
  return kept.sort((a, b) => a.i - b.i).map((k) => k.c);
}

/** Boxes overlap (with `gap` px of air), for tests and layouts. */
export function overlaps(a: LabelBox, b: LabelBox, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}
