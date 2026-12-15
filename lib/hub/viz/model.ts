// The chart model: what a pure layout function in lib/hub/charts/*.ts returns and what
// app/(swarm)/swarm/hub/_components/charts/ChartSvg.tsx draws. Plain numbers and strings only (JSON-safe), so a layout
// is testable in Node and the same model renders on the server and in the browser. Pure: no run-time imports.

/**
 * A key for a tooltip row or a legend item: which token its short line (or square, in a legend) is drawn in.
 * Maps 1:1 to the CSS classes `.k-<name>` in hub.css (never a raw colour in a model).
 */
export type KeyName = "long" | "short" | "up" | "down" | "price" | "ref" | "cat1" | "cat2" | "other" | "tick" | "label";

/** A tooltip: the value first (strong, --viz-label), the name second (--viz-tick), then rows with line keys. */
export type Tip = {
  value: string;
  name?: string;
  rows?: { key?: KeyName; a: string; b?: string }[];
};

/**
 * One SVG primitive. `c` is the CSS class list (vocabulary in hub.css: viz-grid, viz-axis, viz-ref, viz-price,
 * m-long, m-short, m-up, m-down, m-cat1, m-other, m-hollow-up, t-tick, t-lab, t-cap, t-name, t-empty, halo, ...).
 * `k` marks the node as a data mark (class "m") that belongs to the hit with the same key: while a hit is active, its
 * marks get class "on" and every other mark dims to --viz-dim. A node without `k` is chrome (grid, axis, labels of
 * the frame) and never dims. All text is a React text node (never HTML).
 */
export type SvgNode =
  | { t: "path"; d: string; c: string; k?: string }
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; c: string; k?: string }
  | { t: "rect"; x: number; y: number; w: number; h: number; rx?: number; c: string; k?: string }
  | { t: "circle"; cx: number; cy: number; r: number; c: string; k?: string }
  | { t: "text"; x: number; y: number; s: string; c: string; a?: "start" | "middle" | "end"; k?: string }
  | { t: "g"; c?: string; k?: string; clip?: string; kids: SvgNode[] };

/** A clip rectangle, referenced by `clip` on a group (ids are made unique per rendered figure by ChartSvg). */
export type ClipDef = { id: string; x: number; y: number; w: number; h: number };

/**
 * A hover / focus target. The box (x, y, w, h, in model units = CSS px at the model's width) is the hit area: at least
 * 24 px on its short side for rows and bands. `cx` is where a crosshair is drawn (time series) and where the tooltip
 * anchors; `cy` is the tooltip's vertical anchor (default: the box's middle). `dots` are drawn on hover (the point on
 * each line at that x). Keyboard order is the order of `hits`.
 */
export type Hit = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx?: number;
  cy?: number;
  dots?: { x: number; y: number; c?: string }[];
  tip: Tip;
  /**
   * "x" mode: within this many px of `cx` the hit wins over every hit without `snap`, the nearest snapping hit first
   * (a marked event between points closer than a finger, e.g. a supply step 0.05 px from a monthly point on a phone).
   */
  snap?: number;
};

/**
 * How the pointer picks a hit:
 * - "x": nearest `cx` (time series; the whole plot height is live, a crosshair snaps to the X),
 * - "y": the row whose box holds the pointer's y, else the nearest within `reach` px (bars, bands, rows),
 * - "box": the box that holds the pointer, else the nearest box within `reach` px (dots).
 */
export type HitMode = "x" | "y" | "box";

export type ChartModel = {
  /** viewBox width and height (the model is laid out at this width in CSS px). */
  w: number;
  h: number;
  nodes: SvgNode[];
  clips?: ClipDef[];
  hits: Hit[];
  hitMode: HitMode;
  /** Extra pointer reach in px for "y" and "box" (default 12). */
  reach?: number;
  /** The crosshair's vertical extent for "x" mode (default: the whole height). */
  crosshair?: { y0: number; y1: number };
  /** The hit keyboard focus starts on (default: ChartFigure's focusStart), e.g. Today on a line that runs past it. */
  start?: number;
};

/** The words a screen reader hears for a tooltip (the aria-live region repeats them). */
export function tipText(tip: Tip): string {
  const parts = [tip.value];
  if (tip.name) parts.push(tip.name);
  for (const r of tip.rows || []) parts.push(r.b ? `${r.a} ${r.b}` : r.a);
  return parts.join(". ");
}

/** An empty model: a frame of the given size with one centred line of text (e.g. "Price path unavailable"). */
export function emptyModel(w: number, h: number, message = ""): ChartModel {
  return {
    w,
    h,
    nodes: message ? [{ t: "text", x: w / 2, y: h / 2, s: message, c: "t-empty", a: "middle" }] : [],
    hits: [],
    hitMode: "y",
  };
}

/**
 * The hit under a pointer at (x, y) in model units, by the model's hitMode; null when nothing is within reach.
 * "x": the nearest crosshair x (cx, else the box's centre), a hit with `snap` first inside its snap. "y": the box whose vertical span holds y, else the nearest
 * within `reach`. "box": the box that holds the point, else the nearest box edge within `reach`.
 */
export function pickHit(model: Pick<ChartModel, "hits" | "hitMode" | "reach">, x: number, y: number): number | null {
  const hits = model.hits;
  if (!hits.length || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const reach = model.reach ?? 12;
  let best: number | null = null;
  let bestD = Infinity;
  if (model.hitMode === "x") {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.snap) continue;
      const d = Math.abs((h.cx ?? h.x + h.w / 2) - x);
      if (d <= h.snap && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best !== null) return best;
  }
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    let d: number;
    if (model.hitMode === "x") {
      d = Math.abs((h.cx ?? h.x + h.w / 2) - x);
    } else {
      const dy = y < h.y ? h.y - y : y > h.y + h.h ? y - (h.y + h.h) : 0;
      if (model.hitMode === "y") {
        if (dy === 0) return i;
        d = dy;
      } else {
        const dx = x < h.x ? h.x - x : x > h.x + h.w ? x - (h.x + h.w) : 0;
        if (dx === 0 && dy === 0) return i;
        d = Math.hypot(dx, dy);
      }
      if (d > reach) continue;
    }
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Keyboard stepping over hits: arrows step 1, PageUp / PageDown step 10, Home / End jump. null for other keys. */
export function stepHit(current: number | null, key: string, count: number): number | null {
  if (!count) return null;
  const at = current ?? -1;
  const clamp = (i: number) => Math.max(0, Math.min(count - 1, i));
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return current === null ? 0 : clamp(at + 1);
    case "ArrowLeft":
    case "ArrowUp":
      return current === null ? count - 1 : clamp(at - 1);
    case "PageDown":
      return clamp(at + 10);
    case "PageUp":
      return clamp((current ?? count) - 10);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
