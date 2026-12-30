// The heatmaps' View switch (Jesus, Dec 16, 2026: "A good idea could be having a toggle on the heat map & when you press
// it make it into one of those bubblemaps with the bubbles moving, you can move them around"): Tiles (the treemap, the
// server's, and the subnet heatmap's default) or Bubbles (a field of drifting circles the reader can drag and fling,
// charts/BubbleField.tsx, its own chunk; the crypto heatmap's default since Dec 21, 2026). What the switch needs before the Bubbles code loads: its options, the stored choice's
// parse and the tiers by width. Pure and small: it is in the page's first chunk.
import { MOVER_ROWS, heatHeights } from "./heatmap.ts";

export type HeatView = "tiles" | "bubbles";

/** Each heatmap's choice in this browser's localStorage (charts/../viewStore.ts). */
export const HEAT_VIEW_KEYS = { mkt: "swarm-hub-view-mkt-v1", sn: "swarm-hub-view-sn-v1" } as const;
export type HeatKind = keyof typeof HEAT_VIEW_KEYS;

/** What each heatmap opens on when this browser has stored no choice: the crypto one Bubbles, the subnet one Tiles. */
export const HEAT_VIEW_DEFAULTS: Record<HeatKind, HeatView> = { mkt: "bubbles", sn: "tiles" };

/** A stored choice: exactly "tiles" or "bubbles"; anything else (nothing, an old value) is that heatmap's default. */
export function parseHeatView(s: string | null, kind: HeatKind): HeatView {
  return s === "tiles" || s === "bubbles" ? s : HEAT_VIEW_DEFAULTS[kind];
}

/** The switch's options, Tiles first. */
export const HEAT_VIEWS: { value: HeatView; label: string }[] = [
  { value: "tiles", label: "Tiles" },
  { value: "bubbles", label: "Bubbles" },
];

/**
 * The field by plot width: `n` bubbles at most (the panel's movers, then the largest by the tiles' size), radius from
 * `rMin` (a finger's target, and room for a ticker) to `rMax` (about a quarter of the field's short side), the bubbles'
 * circles filling `fill` of the field (the ad's included on the crypto heatmap), the ad bubble's radius `adR`, the
 * field's height `h` (bubbleHeight). The reference (banterbubbles.com) shows up to 100. At the hub's 1,000 by 384 field
 * 100 put 37 to 50 bubbles at the floor and left them overlapping (DESIGN.md section 5), so the field held 60 until
 * Dec 16, 2026 (Jesus: "on pc when I go to bubbles it should expand a bit and include more coins, maybe the top 100"):
 * on desktop the field is now taller than the tiles (560 to 640 px) and holds 100, and the size rule (bubbles.ts
 * sizeRule) keeps at most half of them at the floor; 100 pack without an overlap from the 880 px plot up (HUB-NOTES,
 * Dec 16, 2026). Tablets and phones keep the tiles' height and 45 and 30. The fill stays 0.6 (0.56 on phones): tried at
 * 0.62 and 0.64 in the Dec 16, 2026 review fixes, the first packing left overlaps (1.4 px at 0.64) and, with reduced
 * motion, a still field crept by 3.7 px.
 */
export type BubbleTier = { n: number; rMin: number; rMax: number; fill: number; adR: number; h: number };

export const BUBBLE_TIERS = [
  { from: 880, n: 100, fill: 0.6, adR: 60 },
  { from: 600, n: 45, fill: 0.6, adR: 56 },
  { from: 0, n: 30, fill: 0.56, adR: 52 },
] as const;

export const BUBBLE_R_MIN = 20;

/**
 * The desktop field's height (plot 880 px and wider): half the plot's width, at least 560 and at most 640 px, so a 1,000
 * to 1,520 px plot gets 560 to 640 and the field with its legend and the panel's controls fits a 1440 by 900 window
 * with room to spare. Tablets and phones keep the tiles' height. charts-heatmap.css reserves the same height
 * (clamp(560px, 50cqw - 20px, 640px), its container 40 px wider than the plot) while Bubbles loads.
 */
export const BUBBLE_DESK_H = [560, 640] as const;

/** The Bubbles field's height at a plot width (CSS px): taller than the tiles on desktop, the tiles' below 880. */
export function bubbleHeight(width: number): number {
  const w = Math.max(240, Math.round(width));
  if (w < BUBBLE_TIERS[0].from) return heatHeights(w).tiles;
  return Math.min(BUBBLE_DESK_H[1], Math.max(BUBBLE_DESK_H[0], Math.round(w / 2)));
}

/** The tier at a plot width (CSS px): 880 and up desktop, 600 to 879 tablet, under 600 phone. */
export function bubbleTier(width: number): BubbleTier {
  const w = Math.max(240, Math.round(width));
  const h = bubbleHeight(w);
  const t = BUBBLE_TIERS.find((x) => w >= x.from) ?? BUBBLE_TIERS[BUBBLE_TIERS.length - 1];
  return { n: t.n, rMin: BUBBLE_R_MIN, rMax: Math.round(0.24 * Math.min(w, h)), fill: t.fill, adR: t.adR, h };
}

// ---------- the crypto Bubbles by market cap (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto
// bubblemaps", "I should see the biggest losers and biggest gainers there"): CoinGecko's list, read in the browser when
// the Bubbles view is shown (lib/hub/coingecko.ts, charts/../coinStore.ts). While it cannot be read, the field shows
// the perps as before.

/** The coins: the desktop tier's count, the largest real coins by market cap. */
export const COIN_POOL = BUBBLE_TIERS[0].n;

/**
 * The biggest gainers and losers that always get a bubble, each side: the panel's own Gainers and Losers lists' rows
 * (MOVER_ROWS, 5). On a phone that is 10 of its 30 bubbles, a third, and the 20 largest coins fill the rest (BTC to
 * about AVAX), so the field still reads as the market with the day's extremes in it; on tablets 10 of 45; on desktop
 * the 100 are all of them.
 */
export const COIN_MOVERS = MOVER_ROWS;

/** The field's summary's words for the movers (bubbles.ts bubbleAnswer), the coins' field. */
export const COIN_MOVER_WORDS = "the biggest 24H gainers and losers";

/**
 * The page's inline script (hub page.tsx, before the panels): marks <html data-hv> with each heatmap that opens on
 * Bubbles ("mkt", "sn", or both: the stored choice, else HEAT_VIEW_DEFAULTS), before the first paint, so
 * charts-heatmap.css can hold the taller desktop field's height while the server's tiles wait for hydration and the
 * Bubbles code (no jump when it swaps in). viewStore.ts keeps the mark in step with the switch afterwards. It reads
 * localStorage only, inside try (a blocked storage reads as no choice), and writes nothing but that attribute. Without JavaScript nothing is marked and the tiles show as they always have.
 */
export function heatViewScript(): string {
  const keys = JSON.stringify((Object.keys(HEAT_VIEW_KEYS) as HeatKind[]).map((k) => [k, HEAT_VIEW_KEYS[k], HEAT_VIEW_DEFAULTS[k]]));
  return (
    `(function(){var v=[],k=${keys},i,s;for(i=0;i<k.length;i++){s=null;try{s=localStorage.getItem(k[i][1])}catch(e){}` +
    `if((s==="tiles"||s==="bubbles"?s:k[i][2])==="bubbles")v.push(k[i][0])}` +
    `if(v.length)document.documentElement.setAttribute("data-hv",v.join(" "))})();`
  );
}
