// Whale liquidation ladders (BUILD-SPEC 7.1). Pure: run-time imports only from the hub's other pure modules, by .ts
// path (Node type stripping in the tests).
//
// Two halves:
// - ladderFor: runs INSIDE the cached whale read (lib/hub/hyperliquid.ts parseWhales), over every position of the 150
//   accounts, so the cache stores four small ladders instead of raw positions. Built by the foundation stage; its
//   output shape (Ladder in lib/hub/types.ts) is what the cache holds, so change it only with a cache key bump.
// - ladderWindow, packPath, roundLadder: render time, the window the chart draws and the small props the page sends
//   (owned by the whale section).
import type { Ladder, LadderBand, LadderFold, LiqCoin, PathPoint, WhalePosition } from "./types";
import { bandStep } from "./viz/scale.ts";

/** The liquidation chart's coin switch, in order. */
export const LIQ_COINS: LiqCoin[] = ["BTC", "ETH", "SOL", "HYPE"];
/** Bands are kept for liquidation prices within this span of the mark; the rest fold into farAbove / farBelow. */
export const SPAN_LO = 0.3;
export const SPAN_HI = 1.7;

class BadData extends Error {
  constructor(message: string) {
    super(`liquidation: ${message}`);
    this.name = "BadData";
  }
}

const fold = (): LadderFold => ({ n: 0, usd: 0, longN: 0, longUsd: 0, shortN: 0, shortUsd: 0 });
function addTo(f: LadderFold, p: WhalePosition) {
  f.n++;
  f.usd += p.notionalUsd;
  if (p.side === "long") {
    f.longN++;
    f.longUsd += p.notionalUsd;
  } else {
    f.shortN++;
    f.shortUsd += p.notionalUsd;
  }
}

/**
 * One coin's ladder from the whale positions: mark M = sum(positionValue) / sum(|szi|) over the coin's positions;
 * step = bandStep(M); bands of `step` keyed by floor(liq / step) for liquidation prices in [0.3 M, 1.7 M]; prices
 * outside fold into farAbove / farBelow; null liquidation prices into `none`. Side totals carry the size-weighted
 * average entry and summed unrealized PnL. A long liquidating above the mark (or a short below it) stays on its true
 * side in its band. Null when no position holds the coin. Throws BadData on a liquidation price of 0, below 0 or not
 * finite (never guessed).
 */
export function ladderFor(positions: WhalePosition[], coin: LiqCoin): Ladder | null {
  const ps = positions.filter((p) => p.coin === coin);
  if (!ps.length) return null;
  let notional = 0;
  let size = 0;
  for (const p of ps) {
    if (!(p.notionalUsd > 0) || !(p.size > 0)) throw new BadData(`${coin}: a position with no size or value`);
    if (p.liquidationPx !== null && !(Number.isFinite(p.liquidationPx) && p.liquidationPx > 0)) {
      throw new BadData(`${coin}: liquidation price ${String(p.liquidationPx)}`);
    }
    notional += p.notionalUsd;
    size += p.size;
  }
  const mark = Number((notional / size).toPrecision(10));
  const step = bandStep(mark);
  const lo = mark * SPAN_LO;
  const hi = mark * SPAN_HI;
  const bands = new Map<number, LadderBand>();
  const farAbove = fold();
  const farBelow = fold();
  const none = fold();
  const sides = {
    long: { usd: 0, n: 0, entrySize: 0, size: 0, upnl: 0 },
    short: { usd: 0, n: 0, entrySize: 0, size: 0, upnl: 0 },
  };
  const accounts = new Set<string>();
  for (const p of ps) {
    accounts.add(p.address);
    const s = sides[p.side];
    s.usd += p.notionalUsd;
    s.n++;
    s.entrySize += p.entryPx * p.size;
    s.size += p.size;
    s.upnl += p.unrealizedPnlUsd;
    const liq = p.liquidationPx;
    if (liq === null) {
      addTo(none, p);
      continue;
    }
    if (liq > hi) {
      addTo(farAbove, p);
      continue;
    }
    if (liq < lo) {
      addTo(farBelow, p);
      continue;
    }
    const k = Math.floor(liq / step);
    let b = bands.get(k);
    if (!b) bands.set(k, (b = { lo: Number((k * step).toPrecision(12)), longUsd: 0, longN: 0, shortUsd: 0, shortN: 0, largestUsd: 0, largestSide: p.side }));
    if (p.side === "long") {
      b.longUsd += p.notionalUsd;
      b.longN++;
    } else {
      b.shortUsd += p.notionalUsd;
      b.shortN++;
    }
    if (p.notionalUsd > b.largestUsd) {
      b.largestUsd = p.notionalUsd;
      b.largestSide = p.side;
    }
  }
  const side = (s: (typeof sides)["long"]) => ({ usd: s.usd, n: s.n, avgEntry: s.size > 0 ? s.entrySize / s.size : null, upnl: s.upnl });
  return {
    coin,
    mark,
    step,
    positions: ps.length,
    accounts: accounts.size,
    long: side(sides.long),
    short: side(sides.short),
    bands: [...bands.values()].sort((a, b) => a.lo - b.lo),
    farAbove,
    farBelow,
    none,
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (whale section). Pure, so the server (lib/hub props) and the browser (the chart) agree to the digit.

/** What the chart draws for one coin: the price window and the bands inside it, the rest folded into the ledger. */
export type LadderWindow = {
  /** Window bounds on the price axis, whole steps: lo = floor(min(0.5 M, 30D low) / step) x step, hi likewise up. */
  lo: number;
  hi: number;
  /** Bands with lo in [lo, hi), low to high. */
  bands: LadderBand[];
  /** Positions liquidating at or above `aboveFrom` (bands above the window plus farAbove). */
  above: LadderFold;
  /** Positions liquidating below `belowTo` (bands below the window plus farBelow). */
  below: LadderFold;
  /** liquidationPx null (as stored). */
  none: LadderFold;
  /**
   * The price the ledger's "above" cell starts at: hi, or 1.7 x mark when a 30-day path reached past it (positions
   * beyond the band span are only known to be past 1.7 x mark, never placed on a guess).
   */
  aboveFrom: number;
  /** Likewise for "below": lo, or 0.3 x mark when the window reaches below it. */
  belowTo: number;
};

const EPS = 1e-9;
const snap = (v: number) => Number(v.toPrecision(12));

function foldBand(f: LadderFold, b: LadderBand) {
  f.n += b.longN + b.shortN;
  f.usd += b.longUsd + b.shortUsd;
  f.longN += b.longN;
  f.longUsd += b.longUsd;
  f.shortN += b.shortN;
  f.shortUsd += b.shortUsd;
}

/**
 * BUILD-SPEC 7.1 "Window": widen [0.5 M, 1.5 M] by the 30-day closes' range, snap to whole steps, fold the bands
 * outside into above / below. Ledger totals + plotted bands = all positions of the coin. `closes` may hold gaps (null)
 * and may be null altogether (the price paths are unavailable: the window is then [0.5 M, 1.5 M] snapped).
 */
export function ladderWindow(ladder: Ladder, closes: readonly (PathPoint | null)[] | null): LadderWindow {
  const { mark, step } = ladder;
  let low = 0.5 * mark;
  let high = 1.5 * mark;
  for (const p of closes ?? []) {
    if (!p || !(Number.isFinite(p[1]) && p[1] > 0)) continue;
    if (p[1] < low) low = p[1];
    if (p[1] > high) high = p[1];
  }
  const lo = snap(Math.floor(low / step + EPS) * step);
  const hi = snap(Math.ceil(high / step - EPS) * step);
  const bands: LadderBand[] = [];
  const above = { ...ladder.farAbove };
  const below = { ...ladder.farBelow };
  for (const b of ladder.bands) {
    if (b.lo < lo - EPS * step) foldBand(below, b);
    else if (b.lo > hi - step * (1 - EPS)) foldBand(above, b);
    else bands.push(b);
  }
  return {
    lo,
    hi,
    bands,
    above,
    below,
    none: { ...ladder.none },
    aboveFrom: ladder.farAbove.n ? Math.min(hi, snap(mark * SPAN_HI)) : hi,
    belowTo: ladder.farBelow.n ? Math.max(lo, snap(mark * SPAN_LO)) : lo,
  };
}

/**
 * A 30-day price path as the page sends it to the browser: one close per 4h slot from t0, null where Hyperliquid had
 * no candle (a gap, never interpolated), each close rounded to what the chart prints (lib/hub/format.ts price).
 */
export type LiqPath = { t0: number; dt: number; c: (number | null)[] };

export const PATH_STEP = 4 * 3_600_000;

/** A price rounded the way lib/hub/format.ts `price` prints it: whole dollars from $1,000, cents from $1, else 4 digits. */
export function roundPrice(v: number): number {
  const a = Math.abs(v);
  if (a >= 999.995) return Math.round(v);
  if (a >= 1) return Math.round(v * 100) / 100;
  return Number(v.toPrecision(4));
}

/** [t, close] pairs (oldest first, 4h apart) to the compact LiqPath; null for no points. */
export function packPath(points: readonly PathPoint[] | null | undefined, dt = PATH_STEP): LiqPath | null {
  if (!points || !points.length) return null;
  const t0 = points[0][0];
  const c: (number | null)[] = [];
  for (const [t, v] of points) {
    const i = Math.round((t - t0) / dt);
    if (i < c.length || !Number.isFinite(v)) continue;
    while (c.length < i) c.push(null);
    c.push(roundPrice(v));
  }
  return { t0, dt, c };
}

/** The LiqPath back to [t, close] points, gaps as null. */
export function unpackPath(p: LiqPath | null): (PathPoint | null)[] | null {
  if (!p) return null;
  return p.c.map((v, i) => (v === null ? null : ([p.t0 + i * p.dt, v] as PathPoint)));
}

/** A ladder with every dollar amount rounded to whole dollars and the entries to printed precision (smaller props). */
export function roundLadder(l: Ladder): Ladder {
  const f = (x: LadderFold): LadderFold => ({ n: x.n, usd: Math.round(x.usd), longN: x.longN, longUsd: Math.round(x.longUsd), shortN: x.shortN, shortUsd: Math.round(x.shortUsd) });
  const s = (x: Ladder["long"]): Ladder["long"] => ({ usd: Math.round(x.usd), n: x.n, avgEntry: x.avgEntry === null ? null : roundPrice(x.avgEntry), upnl: Math.round(x.upnl) });
  return {
    coin: l.coin,
    mark: l.mark,
    step: l.step,
    positions: l.positions,
    accounts: l.accounts,
    long: s(l.long),
    short: s(l.short),
    bands: l.bands.map((b) => ({ ...b, longUsd: Math.round(b.longUsd), shortUsd: Math.round(b.shortUsd), largestUsd: Math.round(b.largestUsd) })),
    farAbove: f(l.farAbove),
    farBelow: f(l.farBelow),
    none: f(l.none),
  };
}
