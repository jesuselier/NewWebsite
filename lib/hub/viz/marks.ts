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
 * Path data written short (Dec 20, 2026: the hub's charts carried about 200 KB of `d` in the HTML): every point is
 * rounded to one decimal, as r1 rounds it, and kept as a whole number of tenths; a subpath's first point is absolute
 * (`M12.3,45.6`, as before), every later one relative to the point before it, ROUNDED (`l1.5-2`), so nothing drifts and
 * the points drawn are exactly the rounded points of the absolute form. A step along one axis is `h` or `v`, numbers
 * drop a leading zero (".5", "-.5"), a separator is written only where the next number needs one, and a command is
 * not repeated for the next point. The server and the browser run the same writer, so the HTML hydrates as it is.
 */
export type PathPen = {
  /** A new subpath at (x, y), absolute. */
  move(x: number, y: number): void;
  /** A new subpath at (x, y), relative to the current point (dots in a row: `m` and a zero-length `h0`). */
  hop(x: number, y: number): void;
  /** A straight line to (x, y). */
  line(x: number, y: number): void;
  /** A zero-length segment at the current point (a dot with round caps). */
  dot(): void;
  /** Closes the subpath (the current point goes back to its start). */
  close(): void;
  /** The path data so far. */
  d(): string;
};

/** A whole number of tenths as path data: "12.5", ".5", "-.5", "3". */
function tenths(t: number): string {
  const s = String(t / 10);
  return s.startsWith("0.") ? s.slice(1) : s.startsWith("-0.") ? `-${s.slice(2)}` : s;
}

export function pathPen(): PathPen {
  let d = "";
  // the current point and the subpath's start, in tenths; the command a bare number would continue; whether the last
  // number written has a decimal point (".5" after "1.5" needs no space: "1.5.5" is 1.5 and .5)
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let open = "";
  let dot = false;
  let any = false;
  const nums = (cmd: string, ...ts: number[]) => {
    if (cmd !== open) {
      d += cmd;
      open = cmd;
      dot = false;
      any = false;
    }
    for (const t of ts) {
      const s = tenths(t);
      if (any && !s.startsWith("-") && !(s.startsWith(".") && dot)) d += " ";
      d += s;
      dot = s.includes(".");
      any = true;
    }
  };
  const to = (x: number, y: number) => {
    const tx = Math.round(x * 10);
    const ty = Math.round(y * 10);
    const dx = tx - cx;
    const dy = ty - cy;
    if (dy === 0 && dx !== 0) nums("h", dx);
    else if (dx === 0) nums("v", dy);
    else nums("l", dx, dy);
    cx = tx;
    cy = ty;
  };
  const move = (x: number, y: number) => {
    // as the absolute form wrote it (r1, a comma): a bare pair after it would be an absolute L, so the next segment
    // always names its command
    d += `M${r1(x)},${r1(y)}`;
    open = "M";
    cx = sx = Math.round(x * 10);
    cy = sy = Math.round(y * 10);
  };
  return {
    move,
    hop(x, y) {
      if (!d) return move(x, y);
      const tx = Math.round(x * 10);
      const ty = Math.round(y * 10);
      // a bare pair after `m` is a relative line, so a line may follow it without its own command
      nums("m", tx - cx, ty - cy);
      open = "l";
      cx = sx = tx;
      cy = sy = ty;
    },
    line: to,
    dot: () => nums("h", 0),
    close() {
      d += "z";
      open = "z";
      cx = sx;
      cy = sy;
    },
    d: () => d,
  };
}

/** A polyline through the points; a null point breaks the line (a gap, never interpolated). */
export function linePath(points: ([number, number] | null)[]): string {
  const pen = pathPen();
  let down = false;
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      down = false;
      continue;
    }
    if (down) pen.line(p[0], p[1]);
    else pen.move(p[0], p[1]);
    down = true;
  }
  return pen.d();
}

/** The area between a line and a horizontal baseline at `baseY` (for 10% washes); null points split the area. */
export function areaPath(points: ([number, number] | null)[], baseY: number): string {
  const pen = pathPen();
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length > 1) {
      pen.move(run[0][0], baseY);
      for (const [x, y] of run) pen.line(x, y);
      pen.line(run[run.length - 1][0], baseY);
      pen.close();
    }
    run = [];
  };
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) flush();
    else run.push(p);
  }
  flush();
  return pen.d();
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
