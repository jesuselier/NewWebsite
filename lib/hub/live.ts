// The hub's live numbers (Jesus, Dec 7, 2026: "they should always have data, it can update live as it updates in the
// market"). The page is the ISR copy, refreshed about every ten minutes (HubClient.tsx; once a minute until Dec 15,
// 2026); between those refreshes the browser asks our own live endpoint (LIVE_PATH, app/(swarm)/swarm/api/hub/live)
// every LIVE_POLL_MS while the tab is visible, for the fast numbers only: Hyperliquid's mid of every perp and every
// subnet's alpha price at the chain's newest finalized block. The Terminal and Trending hear each block's prices from the
// chain itself as well (chainPart below; whales/_components/tapeStore.ts). Everything else (volume, open interest, the archive's
// anchors and flows) keeps coming from the page's refresh.
//
// This module is the one place those numbers are decoded and turned into what the panels show, with the same formulas
// the server uses (change24h, priceChange, sumOfPrices, sumChange), so a live tile and a server-rendered tile can never
// disagree: given the server's own price, every function here returns the server's own value, unchanged. A live
// number only replaces a server one when it was read after it (a newer time, a newer block): a CDN copy older than the
// page never moves a number back. The heatmap's areas stay the server's until the next refresh, so nothing there jumps:
// only its numbers and colours follow the feed. A sorted list follows it with its order too (Dec 29, 2026): rows that
// kept the last refresh's order under numbers that moved on looked like no order at all.
// Pure: run-time imports only from the hub's pure modules, by .ts path.
import { change24h, shownPx, type MarketCoin } from "./market.ts";
import { RECENT_SPANS, hourAt, priceChange, spanFits, type AnchorTimes, type PriceList, type RecentKey } from "./bittensorRecent.ts";
import { LIVE_CHANGE_KEYS, ranks, type ScreenerItem } from "./bittensorScreener.ts";
import { DAY_MS } from "./candles.ts";
import { sumChange, sumOfPrices, type SumPoint, type SumSeries } from "./charts/sumPrices.ts";
import type { EmissionInput } from "./charts/emission";
import type { CoinMark, SourceId } from "./types";

/** The live endpoint, on our own origin (served at joinswarm.ai only: on the other site's host next.config.ts sends
 * /swarm/api/* back to joinswarm.ai). */
export const LIVE_PATH = "/swarm/api/hub/live";
/**
 * How long a visible tab waits after an answer with something newer in it. The endpoint's CDN copy lives 5 s (Cache-Control
 * s-maxage=5): the ask after that is handed the old copy while a new one is made, and the one LIVE_AGAIN_MS later gets
 * the new one. Until Dec 29, 2026 every ask was 5 s after the last, so every second one brought nothing: the numbers were
 * 5 to 15 s old and came after 5, 10 or 15 s (measured). Now they are 1 to 4 s old and come every 10 to 12 s, for as many
 * runs of the endpoint as before.
 */
export const LIVE_POLL_MS = 8_000;
/** After an answer with nothing newer: the new copy is being made. After as many in a row as there are steps, the usual wait. */
export const LIVE_AGAIN_MS = [1_200, 2_400] as const;
/** A request with no answer by then is given up (and counts as a failure). */
export const LIVE_TIMEOUT_MS = 8_000;
/** After 1, 2, 3, 4 or more failures in a row, the next ask waits this long; the last numbers stay on screen. */
export const LIVE_BACKOFF_MS = [10_000, 20_000, 40_000, 60_000] as const;

/** When the next ask goes out after `errors` failures in a row (0: the normal cadence), or `same` answers in a row with nothing newer. */
export function nextPollIn(errors: number, same = 0): number {
  if (!(errors > 0)) return LIVE_AGAIN_MS[same - 1] ?? LIVE_POLL_MS;
  return LIVE_BACKOFF_MS[Math.min(errors, LIVE_BACKOFF_MS.length) - 1];
}

// ---------- the wire format (the endpoint's JSON)

/**
 * What the endpoint answers. `hl`: Hyperliquid's mid of every perp on the main dex (USD, by Hyperliquid's own names)
 * and when they were read (ms). `bt`: the chain's newest finalized block, its time (Timestamp.Now, ms) and every
 * subnet's alpha price as [netuid, rao per alpha] (whole numbers, the chain's own unit: rao / 1e9 is exactly the TAO
 * price the server's snapshot decodes, lib/hub/bittensorRecent.ts decodePrices), root left out, netuid ascending.
 * Either part is null when the server has never had it.
 */
export type LiveWire = {
  v: 1;
  hl: { t: number; mids: Record<string, number>; tao?: readonly (readonly number[])[] } | null;
  bt: { t: number; block: number; p: [netuid: number, rao: number][] } | null;
};

/** The server's side: the wire answer from its reads (prices in TAO per alpha, as decodePrices gives them). */
export function liveWire(
  hl: { t: number; mids: Record<string, number>; tao?: readonly (readonly number[])[] } | null,
  bt: { t: number; block: number; prices: PriceList } | null,
): LiveWire {
  return {
    v: 1,
    hl: hl ? { t: hl.t, mids: hl.mids, ...(hl.tao ? { tao: hl.tao } : {}) } : null,
    bt: bt ? { t: bt.t, block: bt.block, p: bt.prices.map(([n, p]): [number, number] => [n, Math.round(p * 1e9)]) } : null,
  };
}

/** The live numbers as the panels read them. */
/** One of TAO's hourly candles, as lib/hub/taoPrice.ts has them. */
export type LiveBar = readonly [t: number, o: number, h: number, l: number, c: number];
export type LiveMids = { t: number; mids: ReadonlyMap<string, number>; tao?: readonly LiveBar[] };
export type LiveChain = { t: number; block: number; prices: ReadonlyMap<number, number>; list: PriceList };
export type LiveData = { hl: LiveMids | null; bt: LiveChain | null };

/** A block comes every 12 seconds, so a newest one this old means the chain stands still (Dec 30, 2026: from 06:22 UTC on). */
export const STILL_MS = 15 * 60_000;
/** When the newest block is from, once it is that much older than the exchange's price beside it; null: the chain runs, or it is not known. */
export const stillSince = ({ hl, bt }: LiveData): number | null => (hl && bt && hl.t - bt.t > STILL_MS ? bt.t : null);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** A plausible time in ms (2020 to 2099). */
const okT = (t: unknown): t is number => typeof t === "number" && t > 1.6e12 && t < 4.1e12;
const NAME = /^[A-Za-z0-9]{1,20}$/;

/** TAO's hourly candles, oldest first, or null when any of them is not one. */
function bars(raw: unknown): LiveBar[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 30) return null;
  let last = 0;
  for (const b of raw) {
    if (!Array.isArray(b) || b.length !== 5 || !b.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0)) return null;
    const [t, o, h, l, c] = b as number[];
    if (!okT(t) || t <= last || h < Math.max(o, c) || l > Math.min(o, c)) return null;
    last = t;
  }
  return raw as LiveBar[];
}

/**
 * The browser's side: the endpoint's JSON checked and decoded, or null when nothing in it can be trusted. Each part is
 * checked on its own: a bad part is dropped (null) and the other kept. A mid that is not a finite positive number is
 * left out; one bad subnet entry drops the whole chain part (a sum of prices never leaves a subnet out).
 */
export function parseLiveWire(raw: unknown): LiveData | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  let hl: LiveMids | null = null;
  if (isObj(raw.hl) && okT(raw.hl.t) && isObj(raw.hl.mids)) {
    const mids = new Map<string, number>();
    for (const [k, v] of Object.entries(raw.hl.mids)) if (NAME.test(k) && typeof v === "number" && Number.isFinite(v) && v > 0) mids.set(k, v);
    const tao = bars(raw.hl.tao);
    if (mids.size) hl = { t: raw.hl.t, mids, ...(tao ? { tao } : {}) };
  }
  let bt: LiveChain | null = null;
  const b = raw.bt;
  if (isObj(b) && okT(b.t) && Number.isSafeInteger(b.block) && (b.block as number) > 0 && Array.isArray(b.p) && b.p.length) {
    const prices = new Map<number, number>();
    let ok = true;
    for (const e of b.p) {
      const [n, rao] = Array.isArray(e) && e.length === 2 ? e : [NaN, NaN];
      if (!Number.isInteger(n) || n < 1 || n > 65_535 || prices.has(n) || !Number.isSafeInteger(rao) || rao < 0) {
        ok = false;
        break;
      }
      prices.set(n, rao / 1e9);
    }
    if (ok) bt = { t: b.t, block: b.block as number, prices, list: [...prices].sort((x, y) => x[0] - y[0]) };
  }
  return hl || bt ? { hl, bt } : null;
}

/**
 * The newer of each part: the mids read later, the chain at a later block (the CDN can hand out an older copy than the
 * last one, from another edge). Returns `prev` itself when nothing is newer, so the store tells no panel to redraw.
 */
export function mergeLive(prev: LiveData | null, next: LiveData): LiveData {
  const hl = next.hl && (!prev || !prev.hl || next.hl.t > prev.hl.t) ? next.hl : prev ? prev.hl : null;
  const bt =
    next.bt && (!prev || !prev.bt || next.bt.block > prev.bt.block || (next.bt.block === prev.bt.block && next.bt.t > prev.bt.t))
      ? next.bt
      : prev
        ? prev.bt
        : null;
  if (prev && hl === prev.hl && bt === prev.bt) return prev;
  return { hl, bt };
}

/** The runtime's own list of every subnet's price; the server's live read asks for it too (bittensorReader.ts readLiveHead). */
export const PRICES_CALL = "SwapRuntimeApi_current_alpha_price_all";
/**
 * That list as a browser gets it from the chain, for the block and time it was asked at: a SCALE Vec of (netuid u16, price
 * u64 in rao per alpha), little endian. Null when it is anything else, down to a byte left over, so a runtime that changes
 * its shape leaves the page on the endpoint's prices. Root is left out, as decodePrices leaves it.
 */
export function chainPart(hex: unknown, block: number, t: number): LiveChain | null {
  if (typeof hex !== "string" || !/^0x(?:[0-9a-f]{2})+$/.test(hex) || !okT(t) || !Number.isSafeInteger(block) || block <= 0) return null;
  const at = (i: number) => parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  const size = [1, 2, 4][at(0) & 3];
  if (!size || hex.length < 2 + size * 2) return null;
  let n = 0;
  for (let i = size - 1; i >= 0; i--) n = n * 256 + at(i);
  n = Math.floor(n / 4);
  if (!n || hex.length !== 2 + (size + n * 10) * 2) return null;
  const prices = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    const from = size + k * 10;
    const net = at(from) + at(from + 1) * 256;
    let rao = 0;
    for (let i = 9; i >= 2; i--) rao = rao * 256 + at(from + i);
    if (prices.has(net) || !Number.isSafeInteger(rao)) return null;
    prices.set(net, rao / 1e9);
  }
  prices.delete(0);
  return prices.size ? { t, block, prices, list: [...prices].sort((x, y) => x[0] - y[0]) } : null;
}

/**
 * Which panels' sources the live numbers keep current, and since when (liveStore.ts asOf; PanelShell's age note takes
 * the newer of it and the server's read). marks: the crypto heatmap's prices. bittensor: the screener's and the subnet
 * heatmap's prices (Emission share and Deregistration watch opt out: their numbers are the snapshot's). bthist: the Sum
 * of subnet prices' live point (Largest subnets, 30 days opts out).
 */
export function liveAsOf(d: LiveData): Partial<Record<SourceId, number>> {
  const out: Partial<Record<SourceId, number>> = {};
  if (d.hl) out.marks = d.hl.t;
  if (d.bt) {
    out.bittensor = d.bt.t;
    out.bthist = d.bt.t;
  }
  return out;
}

// ---------- Hyperliquid: the crypto heatmap, TAO and BTC

/**
 * The crypto heatmap's perps at the live mids: price the mid, 24H change the mid against the mark 24 hours ago
 * (change24h, the server's own formula); volume and open interest (the tiles' area and order) stay the server's. Only
 * mids read after the marks (`asOf`). The same array when nothing changes.
 */
export function liveMarketCoins(coins: MarketCoin[], asOf: number, hl: LiveMids | null): MarketCoin[] {
  if (!hl || !(hl.t > asOf)) return coins;
  let changed = false;
  const out = coins.map((c) => {
    const px = hl.mids.get(c.coin);
    if (px === undefined || px === c.price) return c;
    changed = true;
    return { ...c, price: px, ch24h: change24h(px, c.prev) };
  });
  return changed ? out : coins;
}

/** The TAO price panel's "Now": the server's mark and its 24h change, and the mark 24 hours ago they are measured from. */
export type TaoMark = { px: number; change24h: number | null; prev: number | null; asOf: number };

/** "Now" at the live TAO mid (read after the mark), its 24H change against the same mark 24 hours ago. */
export function liveTaoMark(mark: TaoMark | null, hl: LiveMids | null): TaoMark | null {
  const px = hl ? hl.mids.get("TAO") : undefined;
  if (!hl || px === undefined || (mark && (!(hl.t > mark.asOf) || px === mark.px))) return mark;
  const prev = mark ? mark.prev : null;
  return { px, change24h: prev !== null && prev > 0 ? change24h(px, prev) : null, prev, asOf: hl.t };
}

/**
 * A perp's price at the live mid with the mid's read time, once the mid was read after the server's price
 * (`server.at`); else the server's price, unchanged (null when the server has none and no mid has come). TAO DCA's
 * price now: the time moves on even when the price does not.
 */
export function livePrice(coin: string, server: { px: number; at: number } | null, hl: LiveMids | null): { px: number; at: number } | null {
  const px = hl ? hl.mids.get(coin) : undefined;
  if (!hl || px === undefined || !(px > 0) || (server && !(hl.t > server.at))) return server;
  return { px, at: hl.t };
}

/**
 * TAO vs BTC's "now" (Dec 14, 2026): both mids from one read and its time, and the marks 24 hours ago the 24H chip is
 * measured from (null when the server has none). The ratio is tao / btc.
 */
export type PairNow = { tao: number; btc: number; at: number; taoPrev: number | null; btcPrev: number | null };

/**
 * The server's TAO and BTC now, for TAO price's BTC view (charts/TaoBtc.tsx), from the marks read (hub-marks-v5): each
 * one's mid, the price the live mids keep current (market.ts shownPx), at the read's time, with each one's mark 24 hours
 * ago for the 24H chip (null when the read has none). Null without both prices. The pair the TAO vs BTC panel was served
 * until it became that view (Dec 16, 2026), one function so the page and its tests read the same one.
 */
export function pairNow(coins: readonly CoinMark[], at: number): PairNow | null {
  const t = coins.find((c) => c.coin === "TAO");
  const b = coins.find((c) => c.coin === "BTC");
  if (!t || !b || !(shownPx(t) > 0) || !(shownPx(b) > 0)) return null;
  return { tao: shownPx(t), btc: shownPx(b), at, taoPrev: t.prevDayPx > 0 ? t.prevDayPx : null, btcPrev: b.prevDayPx > 0 ? b.prevDayPx : null };
}

/**
 * TAO vs BTC at the live mids: both from the same live read, once it was read after the server's (`server.at`); the
 * marks 24 hours ago stay the server's. A live read without both mids leaves the server's. The server's own object
 * when nothing is newer.
 */
export function liveTaoBtc(server: PairNow | null, hl: LiveMids | null): PairNow | null {
  const tao = hl ? hl.mids.get("TAO") : undefined;
  const btc = hl ? hl.mids.get("BTC") : undefined;
  if (!hl || tao === undefined || btc === undefined || !(tao > 0) || !(btc > 0) || (server && !(hl.t > server.at))) return server;
  if (server && tao === server.tao && btc === server.btc) return server;
  return { tao, btc, at: hl.t, taoPrev: server ? server.taoPrev : null, btcPrev: server ? server.btcPrev : null };
}

/** TAO in BTC from a pair, and its 24H change: (TAO / its mark 24 hours ago) over (BTC / its mark 24 hours ago), less 1
 * (null without both marks). */
export function pairRatio(p: PairNow): { r: number; ch24: number | null } {
  const { taoPrev, btcPrev } = p;
  const ch24 = taoPrev !== null && btcPrev !== null && taoPrev > 0 && btcPrev > 0 ? p.tao / taoPrev / (p.btc / btcPrev) - 1 : null;
  return { r: p.tao / p.btc, ch24 };
}

/** Six significant digits: the TAO price the Emission share panel multiplies by (charts/emission.ts compactEmission). */
const s6 = (x: number) => Number(x.toPrecision(6));

/**
 * The page's TAO/USD for USD figures: the live TAO mid (six significant digits, as the server rounds its price) when it
 * was read after the server's (`asOf`: the marks' read time; 0 when the server's price is the chain's oracle), else the
 * server's.
 */
export function liveTaoUsd(server: number | null, asOf: number, hl: LiveMids | null): number | null {
  const px = hl ? hl.mids.get("TAO") : undefined;
  return hl && px !== undefined && hl.t > asOf ? s6(px) : server;
}

/** A daily candle as the TAO panel sends it: [days after t0, open, high, low, close, volume]. */
export type DayCandle = [d: number, o: number, h: number, l: number, c: number, v: number];

/**
 * The TAO panel's open candle at the live mid: today's (UTC) close becomes the mid, its high and low widened to it and
 * to the hourly candles of today that came with it.
 * Only while the server's last candle is today's and still open (`partial`), with mids read after the candles (`asOf`).
 */
export function liveTaoDays(days: DayCandle[], t0: number, partial: boolean, asOf: number, hl: LiveMids | null): DayCandle[] {
  const px = hl ? hl.mids.get("TAO") : undefined;
  const last = days.length ? days[days.length - 1] : null;
  if (!hl || px === undefined || !partial || !last || !(hl.t > asOf)) return days;
  if (t0 + last[0] * DAY_MS !== Math.floor(hl.t / DAY_MS) * DAY_MS || px === last[4]) return days;
  const [d, o, h, l, , v] = last;
  const today = (hl.tao ?? []).filter((b) => b[0] >= t0 + d * DAY_MS);
  return [...days.slice(0, -1), [d, o, Math.max(h, px, ...today.map((b) => b[2])), Math.min(l, px, ...today.map((b) => b[3])), px, v]];
}

// ---------- the chain: the screener, the subnet heatmap, the Sum of subnet prices

/** Six significant digits, as the server rounds Vol/Cap (bittensorScreener.ts sig6). */
const sig6 = (x: number) => Number(x.toPrecision(6));

/**
 * One screener row at a live price: the price; the five changes measured from the server's own anchor prices (`a`,
 * rao) with priceChange, the server's formula (the server measures from the row's own price too, so the row's price
 * gives the server's numbers exactly); the market cap at the same alpha supply (the snapshot's cap over its price);
 * Vol/Cap at that cap. Rank, emission, volume, liquidity and Root Prop stay the server's. `lapsed`: the short changes
 * whose anchors are now too old for their label (n/a, as the server would show them at this price's time). `step`: the
 * later price the 1H is measured from by now (bittensorRecent.ts hourAt), -1 the anchor's own.
 */
function liveItem(it: ScreenerItem, p: number, lapsed: readonly RecentKey[], step: number): ScreenerItem {
  const next: ScreenerItem = { ...it, priceTao: p };
  if (it.marketCapTao !== null && it.priceTao !== null && it.priceTao > 0) {
    const cap = p * (it.marketCapTao / it.priceTao);
    next.marketCapTao = cap;
    if (it.vol24h !== null && it.volCap !== null && cap > 0) next.volCap = sig6(it.vol24h / cap);
  }
  if (it.a) {
    LIVE_CHANGE_KEYS.forEach((k, i) => {
      const ref = k === "h1" && step >= 0 ? (it.hs?.[step] ?? null) : it.a ? it.a[i] : null;
      if (typeof ref === "number" && ref > 0 && typeof it[k] === "number") next[k] = priceChange(p, ref / 1e9);
    });
  }
  for (const k of lapsed) if (typeof next[k] === "number") next[k] = null;
  return next;
}

/**
 * The screener's rows (and the subnet heatmap's tiles) at the chain's live prices, when they are from a newer block
 * than the server's snapshot (`block`). `anchorTs`: the 1H, 4H and 1D anchors' times (bittensorRecent.ts anchorTimes);
 * a change whose anchor is too old for its label at the live block's time reads n/a (spanFits), on every row that
 * takes a live price. A live price of zero or a subnet the live read does not list leaves the row as the server sent it
 * (a zero price is not a reading to measure from). A row whose price did not change is the server's own object; the
 * same array when no row changed.
 */
export function liveScreenerItems(
  items: ScreenerItem[],
  block: number,
  bt: LiveChain | null,
  anchorTs: AnchorTimes = {},
): ScreenerItem[] {
  if (!bt || !(bt.block > block)) return items;
  const hour = hourAt(anchorTs, bt.t);
  const lapsed = RECENT_SPANS.filter((s) => !spanFits(s.ms, s.key === "h1" ? hour.ts : anchorTs[s.key], bt.t)).map((s) => s.key);
  let changed = false;
  const out = items.map((it) => {
    const p = bt.prices.get(it.netuid);
    if (p === undefined || !(p > 0)) return it;
    if (p === it.priceTao && hour.i < 0 && !lapsed.some((k) => typeof it[k] === "number")) return it;
    changed = true;
    return liveItem(it, p, lapsed, hour.i);
  });
  return changed ? out : items;
}

/** The later hour price the live rows' 1H is measured from (hourAt), or -1 for its own: the server's rows, or no live
 * price yet. */
export const liveHour = (block: number, bt: LiveChain | null, anchorTs: AnchorTimes): number => (bt && bt.block > block ? hourAt(anchorTs, bt.t).i : -1);

/** TAO's dollar price when each change began, null where it is not known; `hour`: at each later price of the 1H. */
export type TaoThen = Record<(typeof LIVE_CHANGE_KEYS)[number], number | null> & { hour: (number | null)[] };

/** The changes that can be measured in dollars: TAO's price is known where they began. */
export function dollarCols(then: TaoThen | null): (typeof LIVE_CHANGE_KEYS)[number][] {
  return then ? LIVE_CHANGE_KEYS.filter((k) => then[k] !== null && (k !== "h1" || then.hour.every((x) => x !== null))) : [];
}

/**
 * The rows with their changes in dollars: a subnet's price in dollars is its price in TAO times TAO's, so its change is
 * the two changes multiplied. `now`: TAO's dollar price; `hour`: liveHour. The amounts stay in TAO (moneyText multiplies
 * them where they are printed). One factor for a whole column, so no row changes its place in it.
 */
export function inDollars(items: ScreenerItem[], now: number, then: TaoThen | null, hour = -1): ScreenerItem[] {
  const by = dollarCols(then).map((k) => [k, now / ((k === "h1" && hour >= 0 ? (then!.hour[hour] ?? then!.h1) : then![k]) as number)] as const);
  if (!by.length || !(now > 0)) return items;
  return items.map((it) => {
    const next = { ...it };
    for (const [k, x] of by) {
      const v = it[k];
      if (typeof v === "number") next[k] = (1 + v) * x - 1;
    }
    return next;
  });
}

/** Cap # by the live market caps, for all the rows: the rank and the size beside it never disagree. The same objects where nothing changed. */
export function liveRanks(items: ScreenerItem[]): ScreenerItem[] {
  const rank = ranks(items);
  return items.every((it) => it.rank === (rank.get(it.netuid) ?? null)) ? items : items.map((it) => (it.rank === (rank.get(it.netuid) ?? null) ? it : { ...it, rank: rank.get(it.netuid) ?? null }));
}

/** The sorted rows with one of them kept at place `at`: a subnet whose details are open stays under the reader's eyes while the others move around it. */
export function withHeld<T extends { netuid: number }>(sorted: T[], netuid: number, at: number): T[] {
  const i = sorted.findIndex((r) => r.netuid === netuid);
  if (i < 0 || i === at) return sorted;
  const out = sorted.filter((_, k) => k !== i);
  out.splice(at, 0, sorted[i]);
  return out;
}

/**
 * The Sum of subnet prices with the chain's live block as its last point (replacing the server's live point, or after
 * the archive head), when that block is newer than the series' newest; the 1D and 30D changes measured from the same
 * readings with sumChange. The server's series itself otherwise.
 */
export function liveSumSeries(s: SumSeries, bt: LiveChain | null): SumSeries {
  if (!bt || !(bt.block > s.now.block) || !bt.list.length) return s;
  const { sum, n } = sumOfPrices(bt.list);
  const now: SumPoint = { block: bt.block, t: bt.t, sum, n, live: true };
  const last = s.points[s.points.length - 1];
  const points = last && last.live ? [...s.points.slice(0, -1), now] : [...s.points, now];
  return { ...s, points, now, ch1: sumChange(now, s.from1), ch30: sumChange(now, s.from30) };
}

/** The Emission share panel's input at the page's TAO price (liveTaoUsd); the server's own object when it is the same. */
export function liveEmission(input: EmissionInput, taoUsd: number | null): EmissionInput {
  return taoUsd === input.taoUsd ? input : { ...input, taoUsd };
}
