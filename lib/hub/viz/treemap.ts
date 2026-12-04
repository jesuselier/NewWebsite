// Squarified treemap layout (Bruls, Huizing and van Wijk, "Squarified Treemaps", 2000) for the hub's heatmaps
// (lib/hub/charts/heatmap.ts). Pure: plain numbers in, rectangles out, no run-time imports (the tests load it with
// Node's type stripping).
//
// Each value gets a rectangle whose area is its share of the box, laid out largest first in rows along the box's
// shorter side; a row takes the next value as long as that does not make its worst aspect ratio worse. The order is
// deterministic (largest first, ties by input index), the rectangles tile the box exactly (no gaps, no overlaps; the
// last tile of a row and the last row end on the box's edge, so float error never leaves a sliver), and a value of 0,
// a negative or a non-finite value gets no rectangle.

export type Box = { x: number; y: number; w: number; h: number };

/** A laid-out value: `i` is its index in the input. */
export type TreeRect = Box & { i: number };

/** Worst aspect ratio of a row of areas (sum `s`, largest `hi`, smallest `lo`) laid along a side of length `side`. */
function worst(s: number, hi: number, lo: number, side: number): number {
  const s2 = s * s;
  const w2 = side * side;
  return Math.max((w2 * hi) / s2, s2 / (w2 * lo));
}

/**
 * The squarified layout of `values` in `box`. Returns one rectangle per positive finite value, in layout order
 * (largest first, ties by index). Areas are exactly proportional to the values (up to float rounding). `last`: the
 * index of a value laid out after all the others whatever its size (the heatmaps' merged "Other" tile), so it ends in
 * the box's bottom right corner instead of taking the place its size would give it.
 */
export function squarify(values: number[], box: Box, last?: number): TreeRect[] {
  const order = values
    .map((v, i) => ({ v, i }))
    .filter((o) => Number.isFinite(o.v) && o.v > 0)
    .sort((a, b) => Number(a.i === last) - Number(b.i === last) || b.v - a.v || a.i - b.i);
  if (!order.length || !(box.w > 0) || !(box.h > 0)) return [];
  const total = order.reduce((s, o) => s + o.v, 0);
  const scale = (box.w * box.h) / total;
  const areas = order.map((o) => o.v * scale);
  const out: TreeRect[] = [];
  let rect: Box = { ...box };
  let start = 0;
  while (start < areas.length) {
    const side = Math.min(rect.w, rect.h);
    // grow the row while its worst aspect ratio does not get worse
    let end = start + 1;
    let s = areas[start];
    let hi = areas[start];
    let lo = areas[start];
    while (end < areas.length) {
      const a = areas[end];
      const next = worst(s + a, Math.max(hi, a), Math.min(lo, a), side);
      if (next > worst(s, hi, lo, side)) break;
      s += a;
      hi = Math.max(hi, a);
      lo = Math.min(lo, a);
      end++;
    }
    const final = end === areas.length;
    if (rect.w >= rect.h) {
      // a column on the left, as wide as the row's area needs over the box's height (the last row fills the box)
      const cw = final ? rect.w : Math.min(rect.w, s / rect.h);
      let y = rect.y;
      for (let k = start; k < end; k++) {
        const h = k === end - 1 ? rect.y + rect.h - y : areas[k] / cw;
        out.push({ i: order[k].i, x: rect.x, y, w: cw, h });
        y += h;
      }
      rect = { x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h };
    } else {
      // a row along the top
      const rh = final ? rect.h : Math.min(rect.h, s / rect.w);
      let x = rect.x;
      for (let k = start; k < end; k++) {
        const w = k === end - 1 ? rect.x + rect.w - x : areas[k] / rh;
        out.push({ i: order[k].i, x, y: rect.y, w, h: rh });
        x += w;
      }
      rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh };
    }
    start = end;
  }
  return out;
}
