// The pandemic gaming boom's chart (The Attention Cycle, AttentionSection.tsx): Newzoo's global games forecast for
// 2019, cut mid-year, against its 2020 forecast, raised in five months. One row per year: a line from the earlier
// forecast (a hollow dot) to the revised one (an arrow), on one axis in billions of US dollars, both ends labelled.
// Pure layout (BUILD-SPEC section 5): rows and a width in, a ChartModel out (lib/hub/viz/model.ts). No React, no DOM;
// run-time imports only from the hub's pure modules by .ts path.
import { r1, textWidth } from "../viz/marks.ts";
import { linear } from "../viz/scale.ts";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

/** One forecast revision as the chart needs it (lib/hub/attention.ts forecastRows): plain values only. */
export type ForecastRow = {
  key: string;
  /** The row's label over its line, at most 6 words: "2020 forecast, up in 5 months". */
  label: string;
  /** The tooltip's second line, at most 6 words: "2020 forecast, $159.3B to $177.8B". */
  name: string;
  /** Billions of US dollars. */
  first: number;
  revised: number;
  firstText: string;
  revisedText: string;
  /** The revision as the thesis states it ("+$18.5B"), or null where it states none. */
  change: string | null;
};

/** The axis: $140B to $180B, a gridline and a tick every $10B. */
export const FORECAST_DOMAIN = [140, 180] as const;
export const FORECAST_STEP = 10;

// 60 px a row: the tooltip is a compact card (a value and one line, about 62 px tall, no key rows), so over the
// second row it fits above that row, and under the first it fits within the chart's height (ChartTip places a
// card above the row it names, else below it); the panel clips anything past its edge.
const ROW = 60;
const LABEL_FS = 12;
const ARROW = 9;

/** "$150B". */
export function forecastTick(v: number): string {
  return `$${v}B`;
}

/**
 * Margins so every end label fits beside its end inside the width: the left end's label to its left, the right end's
 * to its right (and the end ticks' halves), solved over a few passes because the scale depends on them.
 */
function margins(rows: ForecastRow[], W: number): { lp: number; rp: number } {
  const [lo, hi] = FORECAST_DOMAIN;
  const tickHalf = Math.ceil(textWidth(forecastTick(hi), 11, "body") / 2);
  let lp = tickHalf;
  let rp = tickHalf;
  for (let i = 0; i < 4; i++) {
    const k = (W - lp - rp) / (hi - lo);
    for (const r of rows) {
      const left = Math.min(r.first, r.revised);
      const right = Math.max(r.first, r.revised);
      const lt = left === r.first ? r.firstText : r.revisedText;
      const rt = right === r.first ? r.firstText : r.revisedText;
      lp = Math.max(lp, textWidth(lt, LABEL_FS, "body") + 10 - (left - lo) * k);
      rp = Math.max(rp, textWidth(rt, LABEL_FS, "body") + 10 - (hi - right) * k);
    }
  }
  return { lp: Math.ceil(lp), rp: Math.ceil(rp) };
}

/**
 * The rows top to bottom (2019, then 2020): the label on its own line (a surface halo keeps the gridlines out of its
 * words), under it the revision: a hollow dot at the earlier forecast, a 2px line, an arrowhead at the revised one, in
 * the down coral for the cut and the up teal for the raise, each end's value beside it, outward. Gridlines every $10B
 * behind both rows, the ticks under the last. One hit per row, its tooltip a compact card.
 */
export function layoutForecast(rows: ForecastRow[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const [lo, hi] = FORECAST_DOMAIN;
  const { lp, rp } = margins(rows, W);
  const x = linear(lo, hi, lp, W - rp);
  const grid: SvgNode[] = [];
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  rows.forEach((r, i) => {
    const top = i * ROW;
    const ly = top + 30;
    const up = r.revised >= r.first;
    const tone = up ? "up" : "down";
    const x1 = x(r.first);
    const x2 = x(r.revised);
    const dir = up ? 1 : -1;
    nodes.push({ t: "text", x: 0, y: top + 13, s: r.label, c: "t-name halo", k: r.key });
    // the line from the hollow dot's edge to the arrow's base
    const from = x1 + dir * 5;
    const to = x2 - dir * ARROW;
    if ((to - from) * dir > 0) nodes.push({ t: "line", x1: r1(from), y1: ly, x2: r1(to), y2: ly, c: `viz-line s-${tone}`, k: r.key });
    nodes.push({ t: "circle", cx: r1(x1), cy: ly, r: 4.5, c: `ac-from s-${tone}`, k: r.key });
    nodes.push({ t: "path", d: `M${r1(x2)} ${ly}L${r1(x2 - dir * ARROW)} ${ly - 5.5}L${r1(x2 - dir * ARROW)} ${ly + 5.5}Z`, c: `m-${tone}`, k: r.key });
    // the end values, outward: the left end's to its left, the right end's to its right
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const leftT = x1 <= x2 ? r.firstText : r.revisedText;
    const rightT = x1 <= x2 ? r.revisedText : r.firstText;
    nodes.push({ t: "text", x: r1(leftX - 9), y: ly + 4, s: leftT, c: "t-lab", a: "end", k: r.key });
    nodes.push({ t: "text", x: r1(rightX + 9), y: ly + 4, s: rightT, c: "t-lab", k: r.key });
    hits.push({
      key: r.key,
      x: 0,
      y: top,
      w: W,
      h: ROW,
      cx: r1(Math.min(rightX + 12 + textWidth(rightT, LABEL_FS, "body"), W - 40)),
      cy: ly,
      // compact: the revision (or both ends where the thesis states no revision) and one line naming it
      tip: { value: r.change ?? `${r.firstText} to ${r.revisedText}`, name: r.name },
    });
  });
  const bottom = rows.length * ROW;
  for (let v = lo; v <= hi; v += FORECAST_STEP) {
    const gx = r1(x(v)) + 0.5;
    grid.push({ t: "line", x1: gx, x2: gx, y1: 0, y2: bottom - 6, c: "viz-grid" });
    nodes.push({ t: "text", x: r1(x(v)), y: bottom + 10, s: forecastTick(v), c: "t-tick", a: "middle" });
  }
  return { w: W, h: bottom + 16, nodes: [...grid, ...nodes], hits, hitMode: "y" };
}
