// Pure transforms from Hyperliquid's public API answers to the hub's own small types. No fetching here (that is
// lib/hub/sources.ts) and no run-time imports, so the tests load it with Node's type stripping. Every function throws
// on data it cannot trust; the loader then keeps the last good value or shows "Unavailable", never a guess.
// Field meanings are from the data spec (DATA.md sections 2 and 4) and Hyperliquid's API docs.
import type { CoinLargest, CoinMark, CoinSplit, FundingRow, MarksData, TaoPerpCtx, WhaleCandidate, WhalesData } from "./types";

export const INFO_URL = "https://api.hyperliquid.xyz/info";
export const LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";
/** Hyperliquidity Provider, the protocol vault. Its child vaults come from vaultDetails. */
export const HLP_VAULT = "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303";

/** How many accounts the whale tracker reads each minute (weight 2 each; DATA.md section 4.5). */
export const WHALE_ACCOUNTS = 150;

const ADDRESS = /^0x[0-9a-f]{40}$/;

class BadData extends Error {
  constructor(message: string) {
    super(`hyperliquid: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A perp name the hub shows as it is: letters and digits, at least one capital or digit ("BTC", "kPEPE", "0G"). */
const PERP_NAME = /^(?=.*[A-Z0-9])[A-Za-z0-9]{1,20}$/;

/**
 * `POST /info {type:"metaAndAssetCtxs"}` (the main dex) -> every listed perp's mark (and mid, when its book has one),
 * 24 hour volume and open interest:
 * the TAO "Now" and the Bittensor section's USD figures and the crypto heatmap read this one answer (hub-marks-v4).
 * Paired by position in the answer, then used by name, never by index. A delisted perp is skipped, and so is a row without a finite positive markPx and prevDayPx or a plain name
 * (never guessed: no oracle price stands in for a mark). A dayNtlVlm or openInterest that cannot be read is kept as
 * null (only the heatmap needs them, so one bad field never takes away a perp's mark). `listed` counts every listed
 * perp, so the heatmap can say how many of them it shows. Throws BadData when the answer is not [meta, contexts] of
 * equal length, or when fewer than half of the listed perps can be read (a changed format fails the read, so the last
 * good entry is served, instead of shrinking the hub). Since v4 (Dec 14, 2026) the TAO perp's own context fields are
 * kept too (taoPerpCtx), found by TAO's name in the universe, never by its index.
 */
export function parseMarks(raw: unknown): MarksData {
  if (!Array.isArray(raw) || raw.length !== 2) throw new BadData("metaAndAssetCtxs is not [meta, ctxs]");
  const [meta, ctxs] = raw;
  if (!isObj(meta) || !Array.isArray(meta.universe) || !Array.isArray(ctxs) || meta.universe.length !== ctxs.length) {
    throw new BadData("metaAndAssetCtxs universe and contexts do not line up");
  }
  const out: CoinMark[] = [];
  const seen = new Set<string>();
  let listed = 0;
  meta.universe.forEach((u: unknown, i: number) => {
    const c = ctxs[i];
    if (!isObj(u) || u.isDelisted === true) return;
    listed++;
    if (typeof u.name !== "string" || !PERP_NAME.test(u.name) || seen.has(u.name) || !isObj(c)) return;
    const markPx = n(c.markPx);
    const prevDayPx = n(c.prevDayPx);
    if (!(Number.isFinite(markPx) && markPx > 0 && Number.isFinite(prevDayPx) && prevDayPx > 0)) return;
    const amount = (v: unknown) => {
      const x = n(v);
      return Number.isFinite(x) && x >= 0 ? x : null;
    };
    seen.add(u.name);
    const midPx = n(c.midPx);
    const row: CoinMark = { coin: u.name, markPx, prevDayPx, dayNtlVlm: amount(c.dayNtlVlm), openInterest: amount(c.openInterest) };
    if (Number.isFinite(midPx) && midPx > 0) row.midPx = midPx;
    out.push(row);
  });
  if (!out.length || out.length < listed / 2) throw new BadData(`only ${out.length} of ${listed} listed perps have a usable mark`);
  return { coins: out, listed, taoPerp: taoPerpCtx(meta.universe, ctxs) };
}

/** The perp the TAO perp panel reads, by its name in the universe (Hyperliquid's index for it may change). */
export const TAO_PERP = "TAO";

/**
 * The TAO perp's context fields beyond its mark row (hub-marks-v4, Dec 14, 2026; about 120 bytes): funding (the rate
 * for the hour being accrued), premium, oraclePx and dayBaseVlm from its context, maxLeverage from its meta. TAO is
 * found by its name, never by its index; a TAO that is delisted, missing or listed twice gives null (never a guess).
 * Each field is null on its own when it cannot be read: a signed decimal for funding and premium, a positive price for
 * the oracle, an amount of 0 or more for the volume, a positive whole number for the leverage.
 */
export function taoPerpCtx(universe: unknown[], ctxs: unknown[]): TaoPerpCtx | null {
  const at = universe.flatMap((u, i) => (isObj(u) && u.name === TAO_PERP ? [i] : []));
  if (at.length !== 1) return null;
  const u = universe[at[0]] as Record<string, unknown>;
  const c = ctxs[at[0]];
  if (u.isDelisted === true || !isObj(c)) return null;
  const signed = (v: unknown) => {
    const x = dec(v);
    return Number.isFinite(x) ? x : null;
  };
  const oracle = n(c.oraclePx);
  const base = n(c.dayBaseVlm);
  const lev = n(u.maxLeverage);
  return {
    funding: signed(c.funding),
    premium: signed(c.premium),
    oraclePx: Number.isFinite(oracle) && oracle > 0 ? oracle : null,
    dayBaseVlm: Number.isFinite(base) && base >= 0 ? base : null,
    maxLeverage: Number.isInteger(lev) && lev > 0 ? lev : null,
  };
}

/**
 * `POST /info {type:"allMids"}` (weight 2; about 25 KB and 1,436 entries on Dec 7, 2026, spot pairs included) -> the mid
 * price of every perp on the main dex, by its own name: the live endpoint (app/(swarm)/swarm/api/hub/live) sends these
 * to the browser every few seconds, so the heatmap and the TAO and BTC prices follow the market between the page's
 * minute refreshes. Spot pairs ("@107", "PURR/USDC") and builder-deployed markets ("xyz:SP500") are left out by their
 * names; a value that is not a finite positive number is left out (never guessed). Throws BadData when the answer is
 * not an object or holds no perp at all (a changed format then keeps the browser's last numbers).
 */
export function parseAllMids(raw: unknown): Record<string, number> {
  if (!isObj(raw)) throw new BadData("allMids is not an object");
  const out: Record<string, number> = {};
  let n = 0;
  for (const [name, v] of Object.entries(raw)) {
    if (!PERP_NAME.test(name)) continue;
    const px = n2(v);
    if (!(Number.isFinite(px) && px > 0)) continue;
    out[name] = px;
    n++;
  }
  if (!n) throw new BadData("allMids has no perp mid");
  return out;
}

/** A mid as Hyperliquid writes it: a decimal string ("47901.5"); a number is taken as it is. */
const n2 = (v: unknown): number => (typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN);

/** A perp's funding rate for the hour being accrued, a fraction an hour (0.0000125 = 0.00125% an hour). */
export type PerpRate = [coin: string, hourly: number];

/**
 * The same `metaAndAssetCtxs` answer (the marks read, hub-marks-v4) -> each listed perp's funding rate for the hour
 * being accrued, by its own name, in the answer's order: the Fear & Greed panel's Perps view (Dec 15, 2026), at no new
 * request. Only a signed decimal is taken ("-0.0000034"; a finite number as it is); a perp whose rate cannot be read, a
 * delisted perp and a name the marks would not show are left out, never guessed. Never throws (the marks are what
 * fails a read): a changed format gives fewer rows, and the view says how many it has. About 3.5 KB for 179 perps.
 */
export function perpRates(raw: unknown): PerpRate[] {
  if (!Array.isArray(raw) || raw.length !== 2) return [];
  const [meta, ctxs] = raw;
  if (!isObj(meta) || !Array.isArray(meta.universe) || !Array.isArray(ctxs) || meta.universe.length !== ctxs.length) return [];
  const out: PerpRate[] = [];
  const seen = new Set<string>();
  meta.universe.forEach((u: unknown, i: number) => {
    const c = ctxs[i];
    if (!isObj(u) || u.isDelisted === true || typeof u.name !== "string" || !PERP_NAME.test(u.name) || seen.has(u.name) || !isObj(c)) return;
    const f = c.funding;
    const rate = typeof f === "string" && /^-?\d+(\.\d+)?$/.test(f) ? Number(f) : typeof f === "number" ? f : NaN;
    if (!Number.isFinite(rate)) return;
    seen.add(u.name);
    out.push([u.name, rate]);
  });
  return out;
}

/** `vaultDetails` of HLP -> the addresses to leave out of the whale list (HLP and its child vaults), lowercase. */
export function hlpExclusions(raw: unknown): Set<string> {
  const out = new Set([HLP_VAULT]);
  const rel = isObj(raw) && isObj(raw.relationship) ? raw.relationship : null;
  const kids = rel && isObj(rel.data) && Array.isArray(rel.data.childAddresses) ? rel.data.childAddresses : null;
  if (!kids) throw new BadData("vaultDetails has no child vault list");
  for (const a of kids) if (typeof a === "string") out.add(a.toLowerCase());
  return out;
}

/** A leaderboard row's month volume (USD, from windowPerformances), or null when the row has no month. */
function monthVolume(row: Record<string, unknown>): number | null {
  const perf = Array.isArray(row.windowPerformances) ? row.windowPerformances : [];
  const month = perf.find((w: unknown) => Array.isArray(w) && w[0] === "month");
  if (!Array.isArray(month) || !isObj(month[1])) return null;
  return n(month[1].vlm);
}

/**
 * The leaderboard file -> the whale list, without HLP and its children: accounts that traded in the last 30 days
 * (month volume > 0), largest account value first, top `limit`. Only addresses and account values are kept: no
 * nicknames (they are user-chosen) and never the 39 MB file itself.
 */
export function pickWhaleCandidates(raw: unknown, exclude: Set<string>, limit = WHALE_ACCOUNTS): { whales: WhaleCandidate[] } {
  const rows = isObj(raw) && Array.isArray(raw.leaderboardRows) ? raw.leaderboardRows : null;
  if (!rows) throw new BadData("leaderboard has no leaderboardRows");
  const whales: WhaleCandidate[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!isObj(row) || typeof row.ethAddress !== "string") continue;
    const address = row.ethAddress.toLowerCase();
    if (!ADDRESS.test(address) || exclude.has(address) || seen.has(address)) continue;
    seen.add(address);
    const accountValue = n(row.accountValue);
    const vlm = monthVolume(row);
    if (vlm !== null && vlm > 0 && Number.isFinite(accountValue) && accountValue > 0) whales.push({ address, accountValue });
  }
  whales.sort((a, b) => b.accountValue - a.accountValue);
  if (!whales.length) throw new BadData("no active accounts on the leaderboard");
  return { whales: whales.slice(0, limit) };
}

/** One side of one coin while the answers are summed: notional, positions, the size and size times entry for the
 * weighted entry, the unrealized PnL, and whether a position lacked its entry or its PnL. */
type SideSum = { usd: number; n: number; size: number; cost: number; pnl: number; noEntry: boolean; noPnl: boolean };
const sideSum = (): SideSum => ({ usd: 0, n: 0, size: 0, cost: 0, pnl: 0, noEntry: false, noPnl: false });
/** A side's size weighted entry: null with no position, or when one of its positions had no readable entry. */
const sideEntry = (s: SideSum): number | null => (s.n && !s.noEntry && s.size > 0 ? s.cost / s.size : null);
/** A side's unrealized PnL: 0 with no position, null when one of its positions had no readable PnL. */
const sidePnl = (s: SideSum): number | null => (s.noPnl ? null : s.pnl);
/** A decimal as Hyperliquid writes it, signed ("-0.852412"); a number is taken as it is; anything else is NaN. */
const dec = (v: unknown): number => (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN);

/**
 * `clearinghouseState` answers -> Long vs short: long and short notional per coin, and the counts its "How to read
 * this" gives. `whales` is the whale universe (the 150 accounts): an answer from any other address never enters the
 * sums. Side comes from the sign of szi, notional from positionValue (size times the mark when Hyperliquid answered);
 * those, and the coin's name, are all a position needs: one without them is skipped. Since Dec 14, 2026 each side also
 * gets its size weighted average entry (sum of |szi| x entryPx over sum of |szi|) and its unrealized PnL (the sum of
 * unrealizedPnl); a position without a readable entry or PnL still counts in the notional, and makes its side's average
 * or PnL null rather than one over part of the side. Liquidation prices, leverage and funding are never read. No answer
 * at all from the whales throws. Only the sums, averages and counts are returned (and cached), never a position.
 * Since v6 (Dec 14, 2026) each coin also gets its largest single account's notional on each side (`largest`: a
 * number per coin and side rounded up to the dollar, never an address), for the TAO perp panel's concentration guard; the per account sums
 * behind it live only inside this call.
 */
export function parseWhales(answers: { address: string; state: unknown }[], opts: { queried: number; whales?: string[] }): WhalesData {
  const whaleSet = opts.whales ? new Set(opts.whales) : null;
  const sums = new Map<string, { long: SideSum; short: SideSum; accounts: Set<string>; byAccount: { long: Map<string, number>; short: Map<string, number> } }>();
  const holders = new Set<string>();
  let answered = 0;
  let positionsTotal = 0;
  for (const { address, state } of answers) {
    if (!ADDRESS.test(address) || (whaleSet && !whaleSet.has(address)) || !isObj(state) || !Array.isArray(state.assetPositions)) continue;
    answered++;
    for (const item of state.assetPositions) {
      const p = isObj(item) && isObj(item.position) ? item.position : null;
      if (!p || typeof p.coin !== "string" || !/^[A-Za-z0-9:]{1,20}$/.test(p.coin)) continue;
      const szi = n(p.szi);
      const notionalUsd = n(p.positionValue);
      if (!szi || !Number.isFinite(szi) || !Number.isFinite(notionalUsd) || notionalUsd <= 0) continue;
      let s = sums.get(p.coin);
      if (!s) sums.set(p.coin, (s = { long: sideSum(), short: sideSum(), accounts: new Set(), byAccount: { long: new Map(), short: new Map() } }));
      const side = szi > 0 ? s.long : s.short;
      side.usd += notionalUsd;
      const mine = szi > 0 ? s.byAccount.long : s.byAccount.short;
      mine.set(address, (mine.get(address) ?? 0) + notionalUsd);
      side.n++;
      const entry = dec(p.entryPx);
      if (Number.isFinite(entry) && entry > 0) {
        side.size += Math.abs(szi);
        side.cost += Math.abs(szi) * entry;
      } else side.noEntry = true;
      const pnl = dec(p.unrealizedPnl);
      if (Number.isFinite(pnl)) side.pnl += pnl;
      else side.noPnl = true;
      s.accounts.add(address);
      holders.add(address);
      positionsTotal++;
    }
  }
  if (answered === 0) throw new BadData("no clearinghouseState answers");
  const byCoin: CoinSplit[] = [...sums]
    .map(([coin, s]) => ({
      coin,
      longUsd: s.long.usd,
      shortUsd: s.short.usd,
      longN: s.long.n,
      shortN: s.short.n,
      accounts: s.accounts.size,
      longEntry: sideEntry(s.long),
      shortEntry: sideEntry(s.short),
      longPnl: sidePnl(s.long),
      shortPnl: sidePnl(s.short),
    }))
    .sort((a, b) => b.longUsd + b.shortUsd - (a.longUsd + a.shortUsd) || (a.coin < b.coin ? -1 : 1));
  // rounded up to the dollar: the entry stays small, and the guard can only trip sooner, never later
  const most = (m: Map<string, number>) => Math.ceil(Math.max(0, ...m.values()));
  const largest: CoinLargest[] = byCoin.map(({ coin }) => {
    const s = sums.get(coin)!;
    return { coin, long: most(s.byAccount.long), short: most(s.byAccount.short) };
  });
  return {
    byCoin,
    accountsQueried: opts.queried,
    accountsAnswered: answered,
    accountsWithPositions: holders.size,
    positionsTotal,
    largest,
  };
}

/** The oldest `time` among the answers (ms): the whale panel is as old as its oldest account read. */
export function oldestStateTime(answers: { state: unknown }[], fallback: number): number {
  let t = Infinity;
  for (const { state } of answers) {
    const time = isObj(state) ? n(state.time) : NaN;
    if (Number.isFinite(time) && time > 1.6e12) t = Math.min(t, time);
  }
  return Number.isFinite(t) ? t : fallback;
}


// ---------- TAO funding history (hub-hl-tao-funding-v1, Dec 14, 2026, the TAO perp panel)

/** Rows Hyperliquid returns at most per fundingHistory answer: a longer window is read in pages. */
export const FUNDING_PAGE_ROWS = 500;
const HOUR_MS = 3_600_000;

/**
 * `POST /info {type:"fundingHistory", coin, startTime, endTime}` answers (pages of at most 500 hourly rows
 * {coin, fundingRate, premium, time}) -> one row per UTC hour paid, [hour, rate], oldest first. The hour is the payment
 * time floored to the hour (Hyperliquid stamps it a few ms after the hour); a second row for the same hour keeps the
 * later one; a row for another coin, without a time after 2020, or without a signed decimal rate is skipped (premium is
 * not kept). Throws BadData when an answer is not a list, or when no row at all can be read (the loader then keeps
 * the last good entry).
 */
export function parseFunding(pages: unknown[], coin = TAO_PERP): FundingRow[] {
  const byHour = new Map<number, number>();
  for (const page of pages) {
    if (!Array.isArray(page)) throw new BadData("fundingHistory is not a list");
    for (const r of page) {
      if (!isObj(r) || r.coin !== coin) continue;
      const time = typeof r.time === "number" ? r.time : NaN;
      const rate = dec(r.fundingRate);
      if (!(Number.isFinite(time) && time > 1.6e12) || !Number.isFinite(rate)) continue;
      byHour.set(Math.floor(time / HOUR_MS) * HOUR_MS, rate);
    }
  }
  if (!byHour.size) throw new BadData(`fundingHistory has no ${coin} row`);
  return [...byHour].sort((a, b) => a[0] - b[0]);
}

/** A funding read must reach the newest hour: its last row no more than this before the read's end (a payment is
 * stamped a few ms after its hour, so the newest row is at most 1 hour and a few seconds old on a good read). */
export const FUNDING_FRESH_MS = 2 * HOUR_MS;

/**
 * Reads TAO's `fundingHistory` from `start` to `end` (ms) and returns parseFunding's rows (review fix, Dec 14, 2026: the
 * paging was in the loader, untested). `post` sends one info request body and returns its answer (the loader passes
 * hlInfo). Hyperliquid answers at most 500 rows a request, oldest first, so the next request starts 1 ms after the last
 * row it got, until a page reaches the newest hour (within FUNDING_FRESH_MS of `end`), comes back empty, makes no
 * progress, or `maxPages` were read; a short page does not end the read on its own (a smaller page size would only cost
 * more requests). Throws BadData when an answer is not a list, or when the rows stop more than FUNDING_FRESH_MS before
 * `end`: a read cut short never stands in for the current window (the last good entry stays instead).
 */
export async function readFundingPages(
  post: (body: Record<string, unknown>) => Promise<unknown>,
  start: number,
  end: number,
  opts: { coin?: string; maxPages?: number } = {},
): Promise<FundingRow[]> {
  const coin = opts.coin ?? TAO_PERP;
  const maxPages = opts.maxPages ?? 8;
  const pages: unknown[] = [];
  let from = start;
  for (let i = 0; i < maxPages; i++) {
    const page = await post({ type: "fundingHistory", coin, startTime: from, endTime: end });
    if (!Array.isArray(page)) throw new BadData("fundingHistory is not a list");
    pages.push(page);
    const last = page.length ? (page[page.length - 1] as { time?: unknown }).time : undefined;
    if (typeof last !== "number" || !(last >= from) || last >= end - FUNDING_FRESH_MS) break;
    from = last + 1;
  }
  const rows = parseFunding(pages, coin);
  const newest = rows[rows.length - 1][0];
  if (newest < end - FUNDING_FRESH_MS) throw new BadData(`fundingHistory stops at ${new Date(newest).toISOString()}, before the newest hour`);
  return rows;
}

/**
 * The panel's rows from its two funding reads (N2 review fix, Dec 14, 2026): the 90 day history (read daily) and the
 * last 7 days (read hourly), one row an hour, the recent read's row winning for an hour both hold, oldest first.
 */
export function mergeFunding(history: FundingRow[], recent: FundingRow[]): FundingRow[] {
  const byHour = new Map<number, number>();
  for (const [t, rate] of history) byHour.set(t, rate);
  for (const [t, rate] of recent) byHour.set(t, rate);
  return [...byHour].sort((a, b) => a[0] - b[0]);
}
