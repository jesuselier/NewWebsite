// The heatmaps' View switch (Jesus, Dec 16, 2026: "A good idea could be having a toggle on the heat map & when you press
// it make it into one of those bubblemaps with the bubbles moving, you can move them around"): Tiles (the treemap, the
// default, the server's) or Bubbles (a field of drifting circles the reader can drag and fling, charts/BubbleField.tsx,
// loaded only when chosen). What the switch needs before the Bubbles code loads: its options, the stored choice's
// parse, the tiers by width and the How to read this text. Pure and small: it is in the page's first chunk.
import { heatHeights } from "./heatmap.ts";

export type HeatView = "tiles" | "bubbles";

/** Each heatmap's choice in this browser's localStorage (charts/../viewStore.ts). */
export const HEAT_VIEW_KEYS = { mkt: "swarm-hub-view-mkt-v1", sn: "swarm-hub-view-sn-v1" } as const;
export type HeatKind = keyof typeof HEAT_VIEW_KEYS;

/** A stored choice: "bubbles" only for exactly that, anything else (nothing, an old value) the default, Tiles. */
export function parseHeatView(s: string | null): HeatView {
  return s === "bubbles" ? "bubbles" : "tiles";
}

/** The switch's options, Tiles first (the default). */
export const HEAT_VIEWS: { value: HeatView; label: string }[] = [
  { value: "tiles", label: "Tiles" },
  { value: "bubbles", label: "Bubbles" },
];

/**
 * The field by plot width: `n` bubbles at most (the largest by the tiles' size), radius from `rMin` (a finger's
 * target, and room for a ticker) to `rMax` (about a quarter of the field's short side), the bubbles' circles filling
 * `fill` of the field (the ad's included on the crypto heatmap), the ad bubble's radius `adR`. The reference
 * (banterbubbles.com) shows up to 100; at the hub's 1,000 by 384 field 100 put 37 to 50 bubbles at the floor and left
 * them overlapping (DESIGN.md section 5), 60 do not. The field is the tiles' height (heatHeights), so the switch moves
 * nothing under the panel. The fill stays 0.6 (0.56 on phones): tried at 0.62 and 0.64 in the Dec 16, 2026 review
 * fixes, the first packing left overlaps (1.4 px at 0.64) and, with reduced motion, a still field crept by 3.7 px.
 */
export type BubbleTier = { n: number; rMin: number; rMax: number; fill: number; adR: number; h: number };

export const BUBBLE_TIERS = [
  { from: 880, n: 60, fill: 0.6, adR: 60 },
  { from: 600, n: 45, fill: 0.6, adR: 56 },
  { from: 0, n: 30, fill: 0.56, adR: 52 },
] as const;

export const BUBBLE_R_MIN = 20;

/** The tier at a plot width (CSS px): 880 and up desktop, 600 to 879 tablet, under 600 phone. */
export function bubbleTier(width: number): BubbleTier {
  const w = Math.max(240, Math.round(width));
  const h = heatHeights(w).tiles;
  const t = BUBBLE_TIERS.find((x) => w >= x.from) ?? BUBBLE_TIERS[BUBBLE_TIERS.length - 1];
  return { n: t.n, rMin: BUBBLE_R_MIN, rMax: Math.round(0.24 * Math.min(w, h)), fill: t.fill, adR: t.adR, h };
}

const [DESK, TAB, PHONE] = BUBBLE_TIERS;

/**
 * The Bubbles line of each heatmap's How to read this, shown while the Bubbles view is (the subnet one names its window,
 * "1D"). The field holds the panel's Top mover and its Gainers and Losers, then the largest (in Bubbles the crypto
 * heatmap's size switch picks by 24H volume or by open interest); a bubble's area is always its move, the largest
 * alone may be held at the cap.
 */
export function bubbleHow(kind: HeatKind, winLabel = "24H"): string {
  const counts = `${DESK.n} in all (${TAB.n} on tablets, ${PHONE.n} on phones)`;
  const rest = `area by the size of the ${winLabel} move, with a floor, only the largest ever at the cap; rim in the tiles' colour`;
  return kind === "mkt"
    ? `the Top mover, the Gainers and Losers, then the largest perps by the size switch's volume or open interest, ${counts}; ${rest}; perps without a ${winLabel} reading are left out; drag or fling them, they float back`
    : `the Top mover, the Gainers and Losers, then the largest subnets by market cap, ${counts}; ${rest}; subnets without a ${winLabel} reading are left out; drag or fling them, they float back; a tap opens one`;
}

/** The crypto heatmap's How to read this line for the ad bubble. */
export const BUBBLE_AD_HOW = "the BTCC bubble is an ad, not a perp: no number, tile or table counts it";
