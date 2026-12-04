// The 2021 proof's run up chart (The Attention Cycle, AttentionSection.tsx): each gaming stock's and gaming token's
// multiple, start to 2021 peak, as one bar on a log scale (1x to 10,000x), the stocks and the tokens in two labelled
// groups. Pure layout (BUILD-SPEC section 5): rows and a width in, a ChartModel out (lib/hub/viz/model.ts). No React,
// no DOM; run-time imports only from the hub's pure modules by .ts path.
import { barPath, r1, textWidth } from "../viz/marks.ts";
import type { ChartModel, Hit, KeyName, SvgNode } from "../viz/model";

/** One run as the chart needs it (lib/hub/attention.ts runUpRows): plain values only, so it travels as props. */
export type RunUpRow = {
  key: string;
  name: string;
  group: "stock" | "token";
  /** Peak over start (the thesis's stated multiple where it states one). */
  multiple: number;
  /** As printed: "6,123x". */
  value: string;
  /** A third word for the tooltip's name where the page computed the multiple ("computed multiple"), else null. */
  note: string | null;
  /** The tooltip's two lines: the start and the peak, each a price and what and when it was. */
  from: { a: string; b: string };
  to: { a: string; b: string };
};

/** The log axis: 1x to 10,000x, a gridline and a tick at every power of ten. */
export const RUN_UP_DECADES = 4;
export const RUN_UP_TICKS = ["1x", "10x", "100x", "1,000x", "10,000x"] as const;

/** Each group's label (in the chart), mark colour and key (blue stocks, violet tokens: categorical slots 1 and 2). */
export const RUN_UP_GROUPS = {
  stock: { label: "Stocks", noun: "stock", mark: "m-cat1", key: "cat1" as KeyName },
  token: { label: "Tokens", noun: "token", mark: "m-cat2", key: "cat2" as KeyName },
} as const;

const ROW = 28;
const HEAD = 24;
const GAP = 10;
const BAR = 14;

/** A bar's length as a share of the plot: log10(multiple) over 4, clamped to 0 to 1. */
export function runUpFrac(multiple: number): number {
  if (!(multiple > 1)) return 0;
  return Math.min(1, Math.log10(multiple) / RUN_UP_DECADES);
}

/**
 * Two groups (stocks, then tokens), each under its label, one bar per run from the 1x line: names in a column on the
 * left (they are short), the log axis's gridlines through both groups, the ticks under the last row (the last one
 * ends at the plot's edge). No numbers on the bars: the tiles above and the tooltip give them. One hit per row.
 */
export function layoutRunUp(rows: RunUpRow[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const LW = Math.max(...rows.map((r) => textWidth(r.name, 13, "body")), 40) + 12;
  // room right of the plot for half of the last tick label ("10,000x" centred on the 10,000x line)
  const RP = Math.ceil(textWidth(RUN_UP_TICKS[RUN_UP_TICKS.length - 1], 11, "body") / 2) + 2;
  const x0 = LW;
  const plot = W - LW - RP;
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  const grid: SvgNode[] = [];
  let y = 0;
  const groups = (["stock", "token"] as const).filter((g) => rows.some((r) => r.group === g));
  groups.forEach((g, gi) => {
    const G = RUN_UP_GROUPS[g];
    if (gi > 0) y += GAP;
    nodes.push({ t: "text", x: 0, y: r1(y + 16), s: G.label, c: "t-cap" });
    y += HEAD;
    for (const r of rows.filter((x) => x.group === g)) {
      const cy = y + ROW / 2;
      const len = Math.max(2, runUpFrac(r.multiple) * plot);
      nodes.push({ t: "text", x: 0, y: r1(cy + 4.5), s: r.name, c: "t-name", k: r.key });
      nodes.push({ t: "path", d: barPath(x0, cy, len, BAR, 1), c: G.mark, k: r.key });
      hits.push({
        key: r.key,
        x: 0,
        y,
        w: W,
        h: ROW,
        // the card opens right of the bar's end, so the bar stays in view
        cx: r1(Math.min(x0 + len + 8, W - 40)),
        cy: r1(cy),
        tip: {
          value: r.value,
          name: `${r.name}, ${G.noun}${r.note ? `, ${r.note}` : ""}`,
          rows: [
            { key: G.key, a: r.from.a, b: r.from.b },
            { key: G.key, a: r.to.a, b: r.to.b },
          ],
        },
      });
      y += ROW;
    }
  });
  const bottom = y;
  // gridlines at 10x to 10,000x (1x is the baseline), from the first row to the last, behind the bars
  for (let d = 1; d <= RUN_UP_DECADES; d++) {
    const x = r1(x0 + (d / RUN_UP_DECADES) * plot) + 0.5;
    grid.push({ t: "line", x1: x, x2: x, y1: HEAD - 2, y2: bottom, c: "viz-grid" });
  }
  grid.push({ t: "line", x1: x0 + 0.5, x2: x0 + 0.5, y1: HEAD - 2, y2: bottom, c: "viz-axis" });
  // a tick label at every power of ten where they all fit (6 px apart at least), else at 1x, 100x and 10,000x
  const ty = bottom + 16;
  const step = plot / RUN_UP_DECADES;
  const tw = RUN_UP_TICKS.map((s) => textWidth(s, 11, "body"));
  const fitsAll = tw.every((w, d) => d === 0 || (d === 1 ? tw[0] : tw[d - 1] / 2) + 6 + w / 2 <= step);
  RUN_UP_TICKS.forEach((s, d) => {
    if (!fitsAll && d % 2 === 1) return;
    const x = x0 + d * step;
    nodes.push({ t: "text", x: r1(x), y: ty, s, c: "t-tick", a: d === 0 ? "start" : "middle" });
  });
  return { w: W, h: bottom + 22, nodes: [...grid, ...nodes], hits, hitMode: "y" };
}
