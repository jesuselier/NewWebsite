// Top traders, 30 days (BUILD-SPEC 7.3): who ranks, what they hold now, and how they made it. Pure: run-time imports
// only from the hub's other pure modules, by .ts path (the tests load it with Node's type stripping).
//
// - Leaderboard side (which accounts): lib/hub/hyperliquid.ts pickWhaleCandidates, hourly, cached with the whale list.
// - holdingsFor: runs INSIDE the cached whale read (parseWhales) for the top 15 addresses, so the cache stores a few
//   numbers and the 5 largest positions per trader, never the raw answers.
// - How they made it (lib/hub/sources-traders.ts, one hourly cache entry per account): the account's own fills of the
//   last 30 days (userFillsByTime, aggregated by time, paged, capped), its portfolio month (the PnL line and its own
//   volume) and, only when its own volume is under half the leaderboard's, its sub-account count. parseFillPage,
//   summarizeFills, parsePortfolioMonth and subAccountCount turn the answers into the small TraderHow aggregate the
//   cache stores (about 3 KB per account; never a raw fill).
// - Render-time numbers and words (the row cells, the style read, the tiles): plain functions of the leaderboard row,
//   the TraderHow and the holding, below.
import { DAY_MS } from "./candles.ts";
import { compactUsd, share, signedCompactUsd } from "./format.ts";
import { valueAt, type PositionsView } from "./positions.ts";
import type { Tile } from "./charts/tiles";
import type { Holding, TopTrader, WhalePosition } from "./types";

/** Leaderboard rows ranked, and table rows shown. */
export const TOP_TRADERS_KEPT = 15;
/** Rows in the list, and accounts read for how they made it. */
export const TOP_TRADERS_SHOWN = 10;
/** Month volume an account needs to be ranked (accounts that did not trade, mostly spot holders, drop out). */
export const MIN_MONTH_VOLUME = 1_000_000;
/** Holdings below this notional read "No positions". */
export const HOLDS_MIN_USD = 100_000;
/** Positions kept per trader in the minute whale read (largest notional first). */
export const HELD_KEPT = 5;

/**
 * Each address's open positions summed: long and short notional, count, the largest position, and (only with at
 * least one position) `top`: the 5 largest and the 5 with the largest unrealized PnL, and `upnl`: the unrealized PnL
 * of every position by side. `answered` is the set of addresses whose clearinghouseState came back (an address that did not answer is
 * left out, never shown as empty).
 */
export function holdingsFor(positions: WhalePosition[], addresses: string[], answered: Set<string>): Record<string, Holding> {
  const out: Record<string, Holding> = {};
  const held: Record<string, WhalePosition[]> = {};
  for (const a of addresses) {
    if (!answered.has(a)) continue;
    out[a] = { longUsd: 0, shortUsd: 0, n: 0, largest: null };
    held[a] = [];
  }
  for (const p of positions) {
    const h = out[p.address];
    if (!h) continue;
    h.n++;
    if (p.side === "long") h.longUsd += p.notionalUsd;
    else h.shortUsd += p.notionalUsd;
    if (!h.largest || p.notionalUsd > h.largest.notionalUsd) h.largest = { coin: p.coin, side: p.side, notionalUsd: p.notionalUsd };
    held[p.address].push(p);
  }
  // kept only when the account holds a position (n 0 says "none"; absent with n above 0: an older cache entry)
  for (const a of Object.keys(out)) {
    const ps = held[a];
    if (!ps.length) continue;
    const big = [...ps].sort((x, y) => y.notionalUsd - x.notionalUsd).slice(0, HELD_KEPT);
    const moved = [...ps].sort((x, y) => Math.abs(y.unrealizedPnlUsd) - Math.abs(x.unrealizedPnlUsd)).slice(0, HELD_KEPT);
    const keep = new Set([...big, ...moved]);
    out[a].top = ps
      .filter((p) => keep.has(p))
      .sort((x, y) => y.notionalUsd - x.notionalUsd)
      .map((p) => ({ coin: p.coin, side: p.side, notionalUsd: p.notionalUsd, entryPx: p.entryPx, unrealizedPnlUsd: p.unrealizedPnlUsd, leverage: p.leverage }));
    const upnl = { long: 0, short: 0 };
    for (const p of ps) upnl[p.side] += p.unrealizedPnlUsd;
    out[a].upnl = upnl;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Holds now: words and numbers for a holding. Text colour, never a data colour.

/** Net notional of a holding (long minus short), or null when the account did not answer or holds under $100K. */
export function holdsNet(h: Holding | undefined): number | null {
  if (!h || h.n === 0 || h.longUsd + h.shortUsd < HOLDS_MIN_USD) return null;
  return h.longUsd - h.shortUsd;
}

/** The two parts of "Holds now": the words in tick colour and the amount in label colour ("Net short", "$105M"). */
export function holdsNowParts(h: Holding | undefined): { word: string; value: string } {
  if (!h) return { word: "n/a", value: "" };
  const net = holdsNet(h);
  if (net === null) return { word: "No positions", value: "" };
  if (net === 0) return { word: "Even", value: "" };
  return { word: net > 0 ? "Net long" : "Net short", value: compactUsd(Math.abs(net)) };
}

/** "Net short $105M", "Net long $X", "No positions" (under $100K), "n/a" (no answer). */
export function holdsNowWords(h: Holding | undefined): string {
  const p = holdsNowParts(h);
  return p.value ? `${p.word} ${p.value}` : p.word;
}

/**
 * "Holds now" as one signed number (net short reads negative): "-$105M", "+$2.23M", "$0" (even), "none" (under
 * $100K), "n/a" (no answer); `side` colours it (short coral, long teal; none for the rest).
 */
export function holdsSigned(h: Holding | undefined): { s: string; side?: "long" | "short" } {
  if (!h) return { s: "n/a" };
  const net = holdsNet(h);
  if (net === null) return { s: "none" };
  if (net === 0) return { s: "$0" };
  return { s: signedCompactUsd(net), side: net > 0 ? "long" : "short" };
}

// ------------------------------------------------------------------------------------------------------------------
// How they made it: the read (lib/hub/sources-traders.ts) and what the cache stores.

/** The fills window: the 30 days before the read. */
export const HOW_WINDOW_MS = 30 * DAY_MS;
/** userFillsByTime answers at most this many fills per call. */
export const FILL_PAGE = 2000;
/**
 * Calls of userFillsByTime per account at most (each weighs up to 120 of Hyperliquid's 1,200 a minute). Hyperliquid
 * keeps only an account's recent fills (about the last 10,000), so a busy account's history starts hours ago, whatever
 * the cap.
 */
export const FILL_PAGES_MAX = 3;
/** Coins kept per account: the largest by absolute realised PnL, plus the 3 best (the rest are summed as "Other"). */
export const HOW_COINS = 6;
/** Biggest realised closes kept per account. */
export const BEST_TRADES = 3;
/** Points kept of the portfolio's month PnL line (it has about 47). */
export const PNL_POINTS = 120;
/** A TraderHow older than this is not shown (the hourly read failed for 6 hours): its cells read n/a. */
export const HOW_MAX_AGE_MS = 6 * 3_600_000;

/**
 * The style read, made only from the numbers on the panel (the info disclosure prints the same thresholds):
 * - "Sub-accounts": the address's own month volume (portfolio) is under `ownShare` of the leaderboard's, which adds its
 *   sub-accounts: its own fills cannot explain its PnL.
 * - "Market maker": 30-day PnL / 30-day volume (the leaderboard's) under `edge`, and `maker` or more of the fills read
 *   added liquidity (crossed false).
 * - "High frequency": PnL / volume under `edge`, mostly taker.
 * - "Directional": PnL / volume of `edge` or more (the money is made on the moves, not the turnover).
 */
export const STYLE = { ownShare: 0.5, edge: 0.02, maker: 0.5 } as const;
export type TraderStyle = "Sub-accounts" | "Market maker" | "High frequency" | "Directional";

/** One fill as the read keeps it (a page's answers are parsed, summed, then dropped). */
export type Fill = {
  coin: string;
  px: number;
  sz: number;
  time: number;
  dir: string;
  side: "B" | "A";
  closedPnl: number;
  crossed: boolean;
  fee: number;
  feeToken: string;
  tid: number;
};

/** Which side a fill closes: "long", "short" (perps), "spot" (a spot sell), or null (it opens, or adds). */
export type CloseSide = "long" | "short" | "spot";

/** Realised PnL of one coin over the fills read, by the side the closes were on, and its closing fills. */
export type CoinPnl = { coin: string; long: number; short: number; spot: number; closes: number };

/** One of the biggest realised closes. */
export type BestTrade = { coin: string; side: CloseSide; px: number; time: number; pnl: number };

/** What the fills read add up to. Amounts in USD (USDC); `fees` counts only fees paid in USDC. */
export type FillStats = {
  fills: number;
  /** Fills that close (part of) a position: closedPnl is their realised PnL. */
  closes: number;
  /** Closes with closedPnl above 0. */
  wins: number;
  /** Fills that added liquidity (crossed false). */
  maker: number;
  /** Fees paid in USDC (a maker rebate is negative). */
  fees: number;
  /** sum(px x sz), USD. */
  volume: number;
  /** Realised PnL by the side closed: perp longs, perp shorts, spot sells. */
  long: number;
  short: number;
  spot: number;
  /** Top coins (see HOW_COINS), best first; the rest summed in `other` (coin = how many coins). */
  coins: CoinPnl[];
  other: { coins: number; long: number; short: number; spot: number; closes: number } | null;
  best: BestTrade[];
  /** Time of the first and last fill read (ms), null with none. */
  first: number | null;
  last: number | null;
};

/** A point of the portfolio's month PnL line: [time ms, cumulative PnL USD]. */
export type PnlPoint = [t: number, pnl: number];

/**
 * How one top trader made the 30-day PnL: hub-trader-v1, one cache entry per account, read hourly. `capped`: the read
 * stopped at FILL_PAGES_MAX (or would not have reached the window's end within it), so the fills are the oldest ones
 * Hyperliquid still had in the window, not all of them.
 */
export type TraderHow = {
  address: string;
  readAt: number;
  /** The window's start (readAt - 30 days). */
  from: number;
  pages: number;
  capped: boolean;
  stats: FillStats;
  /** The address's own month volume (portfolio), USD. */
  monthVlm: number;
  /** The portfolio's month PnL line, this address only. */
  pnl: PnlPoint[];
  /** Sub-accounts, read only when the own volume is under STYLE.ownShare of the leaderboard's; null when not read. */
  subAccounts: number | null;
  /** The portfolio's month line of account values, this address only (absent in an entry cached before it was kept). */
  av?: PnlPoint[];
};

class BadData extends Error {
  constructor(message: string) {
    super(`hyperliquid: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const COIN = /^[A-Za-z0-9:@/._-]{1,24}$/;

/**
 * One userFillsByTime answer -> its fills, oldest first as Hyperliquid sends them. `raw` is the answer's length (a full
 * page means more may follow). A malformed fill is skipped and counted in `bad`; an answer that is not a list throws.
 */
export function parseFillPage(answer: unknown): { fills: Fill[]; raw: number; bad: number } {
  if (!Array.isArray(answer)) throw new BadData("userFillsByTime is not a list");
  const fills: Fill[] = [];
  let bad = 0;
  for (const f of answer) {
    if (!isObj(f) || typeof f.coin !== "string" || !COIN.test(f.coin) || typeof f.dir !== "string" || (f.side !== "B" && f.side !== "A")) {
      bad++;
      continue;
    }
    const x: Fill = {
      coin: f.coin,
      px: n(f.px),
      sz: n(f.sz),
      time: n(f.time),
      dir: f.dir,
      side: f.side,
      closedPnl: n(f.closedPnl),
      crossed: f.crossed === true,
      fee: n(f.fee),
      feeToken: typeof f.feeToken === "string" ? f.feeToken : "",
      tid: n(f.tid),
    };
    if (![x.px, x.sz, x.time, x.closedPnl, x.fee, x.tid].every(Number.isFinite) || x.px <= 0 || x.sz <= 0) {
      bad++;
      continue;
    }
    fills.push(x);
  }
  return { fills, raw: answer.length, bad };
}

/**
 * The side a fill closes. Spot (a coin "@107" or "PURR/USDC"): a sell, or any fill with realised PnL. Perps: a fill
 * whose dir closes ("Close Long", "Close Short", and the flips "Long > Short", "Short > Long" close the old side) or
 * that carries realised PnL; a buy closes a short and a sell closes a long (checked against every dir on the Dec 3
 * read: no mismatch). Opening fills ("Open Long", "Open Short", spot "Buy") close nothing.
 */
export function closeSide(f: Pick<Fill, "coin" | "dir" | "side" | "closedPnl">): CloseSide | null {
  if (f.coin.startsWith("@") || f.coin.includes("/")) return f.dir === "Sell" || f.closedPnl !== 0 ? "spot" : null;
  if (f.dir.startsWith("Open")) return null;
  if (!/Close|>/.test(f.dir) && f.closedPnl === 0) return null;
  return f.side === "B" ? "short" : "long";
}

const total = (c: { long: number; short: number; spot: number }) => c.long + c.short + c.spot;

/** Every fill read, summed: realised PnL by coin and side, closes and wins, maker fills, fees, the biggest closes. */
export function summarizeFills(fills: Fill[]): FillStats {
  const byCoin = new Map<string, CoinPnl>();
  const out: FillStats = { fills: 0, closes: 0, wins: 0, maker: 0, fees: 0, volume: 0, long: 0, short: 0, spot: 0, coins: [], other: null, best: [], first: null, last: null };
  const closes: BestTrade[] = [];
  for (const f of fills) {
    out.fills++;
    if (!f.crossed) out.maker++;
    if (f.feeToken === "USDC") out.fees += f.fee;
    out.volume += f.px * f.sz;
    if (out.first === null || f.time < out.first) out.first = f.time;
    if (out.last === null || f.time > out.last) out.last = f.time;
    const side = closeSide(f);
    if (!side) continue;
    out.closes++;
    if (f.closedPnl > 0) out.wins++;
    out[side] += f.closedPnl;
    let c = byCoin.get(f.coin);
    if (!c) byCoin.set(f.coin, (c = { coin: f.coin, long: 0, short: 0, spot: 0, closes: 0 }));
    c[side] += f.closedPnl;
    c.closes++;
    if (f.closedPnl > 0) closes.push({ coin: f.coin, side, px: f.px, time: f.time, pnl: f.closedPnl });
  }
  const all = [...byCoin.values()];
  const byAbs = [...all].sort((a, b) => Math.abs(total(b)) - Math.abs(total(a)) || (a.coin < b.coin ? -1 : 1));
  const byPnl = [...all].sort((a, b) => total(b) - total(a) || (a.coin < b.coin ? -1 : 1));
  const keep = new Set([...byAbs.slice(0, HOW_COINS), ...byPnl.slice(0, 3)].map((c) => c.coin));
  out.coins = byPnl.filter((c) => keep.has(c.coin));
  const rest = all.filter((c) => !keep.has(c.coin));
  if (rest.length) {
    out.other = { coins: rest.length, long: 0, short: 0, spot: 0, closes: 0 };
    for (const c of rest) {
      out.other.long += c.long;
      out.other.short += c.short;
      out.other.spot += c.spot;
      out.other.closes += c.closes;
    }
  }
  out.best = closes.sort((a, b) => b.pnl - a.pnl || a.time - b.time).slice(0, BEST_TRADES);
  return out;
}

/**
 * Paging the window [from, to]: after the pages read so far (fill count, first and last fill time of each), the next
 * call's startTime, or done (and whether the cap stopped it). A page short of FILL_PAGE is the last one. A full page
 * starts the next call at its last fill's time (fills sharing that millisecond are read again and dropped by tid).
 * The read stops early, capped, when the pages read so far show the rest of the window cannot fit in the cap (a
 * page that covers minutes of a busy account's day): the weight is not spent on a sample a page or two larger.
 */
export function nextFillPage(pages: { n: number; first: number; last: number }[], from: number, to: number): { start: number } | { done: true; capped: boolean } {
  if (!pages.length) return { start: from };
  const p = pages[pages.length - 1];
  if (p.n < FILL_PAGE) return { done: true, capped: false };
  if (pages.length >= FILL_PAGES_MAX) return { done: true, capped: true };
  const covered = Math.max(1, p.last - pages[0].first);
  const perPage = covered / pages.length;
  const needed = Math.ceil(Math.max(0, to - p.last) / perPage);
  if (pages.length + needed > FILL_PAGES_MAX) return { done: true, capped: true };
  return { start: p.last };
}

/**
 * `portfolio` -> the "month" entry: the address's own volume, its PnL line and its account value line (time ascending,
 * each at most PNL_POINTS; the account values are empty when the entry has none).
 */
export function parsePortfolioMonth(answer: unknown): { vlm: number; pnl: PnlPoint[]; av: PnlPoint[] } {
  if (!Array.isArray(answer)) throw new BadData("portfolio is not a list");
  const month = answer.find((w: unknown) => Array.isArray(w) && w[0] === "month");
  const m = Array.isArray(month) && isObj(month[1]) ? month[1] : null;
  if (!m || !Array.isArray(m.pnlHistory)) throw new BadData("portfolio has no month PnL history");
  const vlm = n(m.vlm);
  if (!Number.isFinite(vlm) || vlm < 0) throw new BadData("portfolio month volume is not a number");
  const line = (raw: unknown): PnlPoint[] => {
    const out: PnlPoint[] = [];
    for (const p of Array.isArray(raw) ? raw : []) {
      if (!Array.isArray(p)) continue;
      const t = n(p[0]);
      const v = n(p[1]);
      if (Number.isFinite(t) && t > 1.6e12 && Number.isFinite(v)) out.push([t, v]);
    }
    out.sort((a, b) => a[0] - b[0]);
    if (out.length <= PNL_POINTS) return out;
    // keep the last point and an even spread before it
    const step = (out.length - 1) / (PNL_POINTS - 1);
    return Array.from({ length: PNL_POINTS }, (_, i) => out[Math.round(i * step)]);
  };
  return { vlm, pnl: line(m.pnlHistory), av: line(m.accountValueHistory) };
}

/** `subAccounts` -> how many sub-accounts the address has (null answer: none). */
export function subAccountCount(answer: unknown): number {
  if (answer === null) return 0;
  if (!Array.isArray(answer)) throw new BadData("subAccounts is not a list");
  return answer.length;
}

/** Amounts rounded to cents and the line to whole dollars: what the cache stores is no larger than it needs to be. */
export function roundHow(h: TraderHow): TraderHow {
  const c = (x: number) => Math.round(x * 100) / 100;
  const s = h.stats;
  const side = <T extends { long: number; short: number; spot: number }>(x: T): T => ({ ...x, long: c(x.long), short: c(x.short), spot: c(x.spot) });
  return {
    ...h,
    monthVlm: Math.round(h.monthVlm),
    pnl: h.pnl.map(([t, v]) => [t, Math.round(v)]),
    ...(h.av ? { av: h.av.map(([t, v]): PnlPoint => [t, Math.round(v)]) } : {}),
    stats: {
      ...side(s),
      fees: c(s.fees),
      volume: Math.round(s.volume),
      coins: s.coins.map(side),
      other: s.other && side(s.other),
      best: s.best.map((b) => ({ ...b, pnl: c(b.pnl) })),
    },
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Render time: the row cells, the style read, the tiles. A TraderHow is "usable" when it exists and is under 6 hours
// old; otherwise every cell it feeds reads n/a.

/** The TraderHow to show for an address at `now`, or undefined (not read yet, or too old). */
export function usableHow(how: TraderHow | undefined, now: number): TraderHow | undefined {
  return how && now - how.readAt <= HOW_MAX_AGE_MS ? how : undefined;
}

/** 30-day PnL / 30-day volume (the leaderboard's), or null without volume. */
export function edgeOf(t: TopTrader): number | null {
  return t.vlm > 0 ? t.pnl / t.vlm : null;
}

/** The address's own month volume / the leaderboard's (which adds sub-accounts). */
export function ownShareOf(t: TopTrader, how: TraderHow): number | null {
  return t.vlm > 0 ? how.monthVlm / t.vlm : null;
}

/** Share of the closes that made money, or null with no closes. */
export function winRate(s: FillStats): number | null {
  return s.closes ? s.wins / s.closes : null;
}

/** Share of the fills that added liquidity, or null with no fills. */
export function makerShare(s: FillStats): number | null {
  return s.fills ? s.maker / s.fills : null;
}

/** The style read (STYLE), or null when it cannot be made (no volume, or no fills read and not sub-accounts). */
export function traderStyle(t: TopTrader, how: TraderHow): TraderStyle | null {
  const own = ownShareOf(t, how);
  if (own !== null && own < STYLE.ownShare) return "Sub-accounts";
  const edge = edgeOf(t);
  if (edge === null) return null;
  if (edge >= STYLE.edge) return "Directional";
  const maker = makerShare(how.stats);
  if (maker === null) return null;
  return maker >= STYLE.maker ? "Market maker" : "High frequency";
}

/**
 * The long / short split as shares of the two sides' positive PnL: { long, short } summing to 1, or null when neither
 * side made money. A side that lost counts 0 here (its loss is in the table and the detail).
 */
export function sideSplit(s: { long: number; short: number }): { long: number; short: number } | null {
  const l = Math.max(0, s.long);
  const sh = Math.max(0, s.short);
  if (!(l + sh > 0)) return null;
  return { long: l / (l + sh), short: sh / (l + sh) };
}

/** The median of the numbers (null with none). */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Everything the list and the tiles need about one ranked account, at render time. */
export type TraderView = {
  rank: number;
  row: TopTrader;
  /** Undefined: not read yet, or older than 6 hours. */
  how?: TraderHow;
  /** Undefined: the account did not answer the minute read. */
  holding?: Holding;
  /** What it held over the 30 days, priced (lib/hub/positions.ts); undefined: not read yet, or older than 6 hours. */
  pos?: PositionsView;
  /** When the positions were read. */
  posAt?: number;
};

/** One account's positions read (lib/hub/sources-traders.ts). */
export type PositionsRead = { readAt: number; view: PositionsView };

/**
 * Whether the account trades through sub-accounts (its own month volume under STYLE.ownShare of the leaderboard's):
 * its own positions and PnL line cannot explain its leaderboard PnL, so they are not shown as its "how".
 */
export function viaSubAccounts(row: TopTrader, how: TraderHow | undefined): boolean {
  return !!how && traderStyle(row, how) === "Sub-accounts";
}

/**
 * The top 10 joined with their reads (a read older than HOW_MAX_AGE_MS is left out). An account that trades through
 * sub-accounts keeps no positions here, so its row, the tiles and the table never present its own small account as
 * the explanation for its PnL.
 */
export function traderViews(
  rows: TopTrader[],
  hows: Record<string, TraderHow>,
  holdings: Record<string, Holding>,
  now: number,
  positions: Record<string, PositionsRead> = {},
): TraderView[] {
  return rows.slice(0, TOP_TRADERS_SHOWN).map((row, i) => {
    const p = positions[row.address];
    const how = usableHow(hows[row.address], now);
    const fresh = p && now - p.readAt <= HOW_MAX_AGE_MS && !viaSubAccounts(row, how) ? p : undefined;
    return { rank: i + 1, row, how, holding: holdings[row.address], pos: fresh?.view, posAt: fresh?.readAt };
  });
}

/** The coin it made the most on (the priced coin with the largest PnL from its moves), or null (none made money). */
export function madeMostOn(pos: PositionsView | undefined): string | null {
  if (!pos) return null;
  const best = [...pos.lanes].sort((a, b) => b.pnl - a.pnl)[0];
  return best && best.pnl > 0 ? best.coin : null;
}

/** Share of its positions (runs) that made money, or null with none. */
export function winOf(pos: PositionsView | undefined): number | null {
  return pos && pos.trades ? pos.wins / pos.trades : null;
}

/**
 * How much of the 30-day PnL the positions explain: their PnL from the price moves plus the funding paid to them,
 * over the leaderboard's 30-day PnL; null without positions or without a positive PnL.
 */
export function explainedOf(v: TraderView): number | null {
  if (!v.pos || !(v.row.pnl > 0)) return null;
  return (v.pos.pnl + v.pos.funding) / v.row.pnl;
}

/** Leverage at its peak: the largest open notional over the account value then (the portfolio's line), or null. */
export function peakLeverage(v: TraderView): number | null {
  if (!v.pos || v.pos.peak === null || v.pos.peakAt === null) return null;
  const av = valueAt(v.how?.av, v.pos.peakAt);
  return av ? v.pos.peak / av : null;
}

/** The group's positions PnL: by side, and by coin (best first). */
export function groupView(views: TraderView[]): { long: number; short: number; total: number; coins: { coin: string; pnl: number }[] } {
  let long = 0;
  let short = 0;
  const coins = new Map<string, number>();
  for (const v of views) {
    if (!v.pos) continue;
    long += v.pos.long;
    short += v.pos.short;
    for (const l of v.pos.lanes) coins.set(l.coin, (coins.get(l.coin) ?? 0) + l.pnl);
  }
  return {
    long,
    short,
    total: long + short,
    coins: [...coins].map(([coin, pnl]) => ({ coin, pnl })).sort((a, b) => b.pnl - a.pnl || (a.coin < b.coin ? -1 : 1)),
  };
}

/**
 * The stat tiles over the list, over the top 10's positions: "PnL from shorts" (the shorts' share of the PnL the two
 * sides made, sideSplit), "Made most on" (the coin with the largest positions PnL, with its share of the group's) and
 * "Median win" (the share of positions that made money, over the accounts read). Nothing read: the values are n/a.
 * No ranked rows: no tiles.
 */
export function topTradersTiles(views: TraderView[]): Tile[] {
  if (!views.length) return [];
  const g = groupView(views);
  const split = sideSplit(g);
  const top = g.coins[0] && g.coins[0].pnl > 0 ? g.coins[0] : null;
  const wins = views.map((v) => winOf(v.pos)).filter((w): w is number => w !== null);
  const med = median(wins);
  return [
    { label: "PnL from shorts", value: split ? share(split.short) : null, key: "short" },
    { label: "Made most on", value: top ? coinName(top.coin) : null, unit: top && g.total > 0 ? `${share(Math.min(1, top.pnl / g.total))} of PnL` : undefined },
    { label: "Median win", value: med === null ? null : share(med) },
  ];
}

/** The list's accessible description (never shown): the same numbers as the tiles. */
export function topTradersAnswer(views: TraderView[]): string {
  const tiles = topTradersTiles(views);
  if (!tiles.length) return "";
  const [shorts, coin, win] = tiles;
  const read = views.filter((v) => v.pos).length;
  return (
    `Of the top ${views.length} by 30-day PnL (${read} with positions read): ${shorts.value ?? "n/a"} of the positions PnL from shorts, ` +
    `made most on ${coin.value ? `${coin.value}${coin.unit ? ` at ${coin.unit}` : ""}` : "n/a"}, median win ${win.value ?? "n/a"}.`
  );
}

/** A coin as the panel prints it: a HIP-3 market's dex after its name ("xyz:SILVER" -> "SILVER (xyz)"). */
export function coinName(coin: string): string {
  const m = /^([a-z0-9]{1,8}):(.+)$/.exec(coin);
  return m ? `${m[2]} (${m[1]})` : coin;
}

// ------------------------------------------------------------------------------------------------------------------
// The read itself, with the network call passed in (lib/hub/sources-traders.ts passes Hyperliquid's info endpoint and
// its weight limiter; the scratch checks pass a plain fetch), so the paging and the sums are the same code everywhere.

/** One info call; `maxWeight` is the most it can weigh on Hyperliquid's limit (charged before, settled after). */
export type InfoCall = (body: Record<string, unknown>, maxWeight: number) => Promise<unknown>;

/** Hyperliquid's weight of a userFillsByTime answer: 20, plus 1 per 20 fills. */
export const fillsWeight = (fills: number) => 20 + Math.floor(fills / 20);

/**
 * One account's TraderHow: its portfolio month, its fills of the 30 days before `now` (paged by nextFillPage, the
 * repeated fills of a shared millisecond dropped by tid; a further page only while `canPage()` says the weight is
 * there, else the read is capped), and its sub-account count when its own month volume is under STYLE.ownShare of
 * `leaderboardVlm`. Any failed call fails the read (the cache then keeps the last good one).
 */
export async function readTraderHow(address: string, leaderboardVlm: number, now: number, call: InfoCall, canPage: () => boolean = () => true): Promise<TraderHow> {
  const from = now - HOW_WINDOW_MS;
  const month = parsePortfolioMonth(await call({ type: "portfolio", user: address }, 20));
  const pages: { n: number; first: number; last: number }[] = [];
  const fills: Fill[] = [];
  const seen = new Set<number>();
  let capped = false;
  for (;;) {
    const next = nextFillPage(pages, from, now);
    if ("done" in next) {
      capped = next.capped;
      break;
    }
    if (pages.length && !canPage()) {
      capped = true;
      break;
    }
    const page = parseFillPage(await call({ type: "userFillsByTime", user: address, startTime: next.start, endTime: now, aggregateByTime: true }, fillsWeight(FILL_PAGE)));
    for (const f of page.fills) {
      if (seen.has(f.tid) || f.time < from || f.time > now) continue;
      seen.add(f.tid);
      fills.push(f);
    }
    const first = page.fills.length ? page.fills[0].time : next.start;
    const last = page.fills.length ? page.fills[page.fills.length - 1].time : next.start;
    pages.push({ n: page.raw, first, last });
    // a full page inside one millisecond would ask for the same page again
    if (page.raw >= FILL_PAGE && last <= next.start) {
      capped = true;
      break;
    }
  }
  const subAccounts = leaderboardVlm > 0 && month.vlm < STYLE.ownShare * leaderboardVlm ? subAccountCount(await call({ type: "subAccounts", user: address }, 20)) : null;
  return roundHow({ address, readAt: now, from, pages: pages.length, capped, stats: summarizeFills(fills), monthVlm: month.vlm, pnl: month.pnl, subAccounts, av: month.av });
}

// ------------------------------------------------------------------------------------------------------------------
// Spot pair names: a fill on a spot pair names it "@142"; spotMeta says which tokens that is ("UBTC/USDC"). Token
// names are chosen by their deployers, so only plain names (letters and digits, 1 to 12) are used; any other keeps "@142".

/** `spotMeta` -> { "@142": "UBTC/USDC", ... } for the pairs whose two tokens have plain names. */
export function parseSpotNames(answer: unknown): Record<string, string> {
  if (!isObj(answer) || !Array.isArray(answer.universe) || !Array.isArray(answer.tokens)) throw new BadData("spotMeta has no universe or tokens");
  const tokens = new Map<number, string>();
  for (const t of answer.tokens) if (isObj(t) && typeof t.name === "string" && /^[A-Za-z0-9]{1,12}$/.test(t.name) && Number.isInteger(t.index)) tokens.set(t.index as number, t.name);
  const out: Record<string, string> = {};
  for (const u of answer.universe) {
    if (!isObj(u) || typeof u.name !== "string" || !/^@\d{1,5}$/.test(u.name) || !Array.isArray(u.tokens)) continue;
    const base = tokens.get(u.tokens[0] as number);
    const quote = tokens.get(u.tokens[1] as number);
    if (base && quote) out[u.name] = `${base}/${quote}`;
  }
  return out;
}

/** A TraderHow with its spot coins named ("@142" -> "UBTC/USDC"); unknown ids stay as they are. */
export function nameSpot(how: TraderHow, names: Record<string, string>): TraderHow {
  const name = (c: string) => (c.startsWith("@") && names[c]) || c;
  if (!how.stats.coins.some((c) => c.coin.startsWith("@")) && !how.stats.best.some((b) => b.coin.startsWith("@"))) return how;
  return {
    ...how,
    stats: { ...how.stats, coins: how.stats.coins.map((c) => ({ ...c, coin: name(c.coin) })), best: how.stats.best.map((b) => ({ ...b, coin: name(b.coin) })) },
  };
}
