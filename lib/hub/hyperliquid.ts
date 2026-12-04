// Pure transforms from Hyperliquid's public API answers to the hub's own small types. No fetching here (that is
// lib/hub/sources.ts) and no run-time imports, so the tests load it with Node's type stripping. Every function throws
// on data it cannot trust; the loader then keeps the last good value or shows "Unavailable", never a guess.
// Field meanings are from the data spec (DATA.md sections 2 and 4) and Hyperliquid's API docs.
// Run-time imports: only the hub's other pure modules, by .ts path (holdings are computed inside the cached whale
// read, so the cache stores small summaries, never raw positions).
import { MIN_MONTH_VOLUME, TOP_TRADERS_KEPT, holdingsFor } from "./topTraders.ts";
import type { CoinMark, CoinSplit, MarksData, TopTrader, WhaleCandidate, WhalePosition, WhalesData } from "./types";

export const INFO_URL = "https://api.hyperliquid.xyz/info";
export const LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";
/** Hyperliquidity Provider, the protocol vault. Its child vaults come from vaultDetails. */
export const HLP_VAULT = "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303";
export const EXPLORER_URL = "https://app.hyperliquid.xyz/explorer/address/";

/** How many accounts the whale tracker reads each minute (weight 2 each; DATA.md section 4.5). */
export const WHALE_ACCOUNTS = 150;
/** How many positions the cache keeps (the page shows 25). */
export const WHALE_POSITIONS_KEPT = 50;

const ADDRESS = /^0x[0-9a-f]{40}$/;

class BadData extends Error {
  constructor(message: string) {
    super(`hyperliquid: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Hyperliquid's address for the explorer link, or null when it is not a plain 0x address. */
export function explorerUrl(address: string): string | null {
  return ADDRESS.test(address) ? `${EXPLORER_URL}${address}` : null;
}

/** A perp name the hub shows as it is: letters and digits, at least one capital or digit ("BTC", "kPEPE", "0G"). */
const PERP_NAME = /^(?=.*[A-Z0-9])[A-Za-z0-9]{1,20}$/;

/**
 * `POST /info {type:"metaAndAssetCtxs"}` (the main dex) -> every listed perp's mark, 24 hour volume and open interest:
 * the TAO "Now" and the Bittensor section's USD figures, the crypto heatmap, and The Attention Cycle's AXS and GALA
 * round trips all read this one answer (hub-marks-v3). Paired by position in the answer, then used by name, never by
 * index. A delisted perp is skipped, and so is a row without a finite positive markPx and prevDayPx or a plain name
 * (never guessed: no oracle price stands in for a mark). A dayNtlVlm or openInterest that cannot be read is kept as
 * null (only the heatmap needs them, so one bad field never takes away a perp's mark). `listed` counts every listed
 * perp, so the heatmap can say how many of them it shows. Throws BadData when the answer is not [meta, contexts] of
 * equal length, or when fewer than half of the listed perps can be read (a changed format fails the read, so the last
 * good entry is served, instead of shrinking the hub).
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
    out.push({ coin: u.name, markPx, prevDayPx, dayNtlVlm: amount(c.dayNtlVlm), openInterest: amount(c.openInterest) });
  });
  if (!out.length || out.length < listed / 2) throw new BadData(`only ${out.length} of ${listed} listed perps have a usable mark`);
  return { coins: out, listed };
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

/** Month numbers from a leaderboard row's windowPerformances, or null when the row has none. */
function monthOf(row: Record<string, unknown>): { pnl: number; roi: number; vlm: number } | null {
  const perf = Array.isArray(row.windowPerformances) ? row.windowPerformances : [];
  const month = perf.find((w: unknown) => Array.isArray(w) && w[0] === "month");
  if (!Array.isArray(month) || !isObj(month[1])) return null;
  return { pnl: n(month[1].pnl), roi: n(month[1].roi), vlm: n(month[1].vlm) };
}

/**
 * The leaderboard file -> two lists, both without HLP and its children:
 * - whales: accounts that traded in the last 30 days (month volume > 0), largest account value first, top `limit`;
 * - topTraders: accounts with month volume of at least $1M, ranked by month PnL, top 15 (BUILD-SPEC 7.3).
 * Only addresses and numbers are kept: no nicknames (they are user-chosen) and never the 39 MB file itself.
 */
export function pickWhaleCandidates(
  raw: unknown,
  exclude: Set<string>,
  limit = WHALE_ACCOUNTS,
): { whales: WhaleCandidate[]; topTraders: TopTrader[] } {
  const rows = isObj(raw) && Array.isArray(raw.leaderboardRows) ? raw.leaderboardRows : null;
  if (!rows) throw new BadData("leaderboard has no leaderboardRows");
  const whales: WhaleCandidate[] = [];
  const traders: TopTrader[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!isObj(row) || typeof row.ethAddress !== "string") continue;
    const address = row.ethAddress.toLowerCase();
    if (!ADDRESS.test(address) || exclude.has(address) || seen.has(address)) continue;
    seen.add(address);
    const accountValue = n(row.accountValue);
    const month = monthOf(row);
    if (!month) continue;
    if (Number.isFinite(accountValue) && accountValue > 0 && month.vlm > 0) whales.push({ address, accountValue });
    if (month.vlm >= MIN_MONTH_VOLUME && Number.isFinite(month.pnl) && Number.isFinite(month.roi) && Number.isFinite(accountValue)) {
      traders.push({ address, pnl: month.pnl, roi: month.roi, vlm: month.vlm, accountValue });
    }
  }
  whales.sort((a, b) => b.accountValue - a.accountValue);
  traders.sort((a, b) => b.pnl - a.pnl);
  if (!whales.length) throw new BadData("no active accounts on the leaderboard");
  return { whales: whales.slice(0, limit), topTraders: traders.slice(0, TOP_TRADERS_KEPT) };
}

/**
 * `clearinghouseState` answers -> what the whale section shows. `whales` is the whale universe (the 150 accounts):
 * the positions table and long vs short use only them. `traders` are the top-trader addresses (some outside the 150):
 * their holdings are summed for the "Holds now" column. Side comes from the sign of szi; the mark is one per coin: the
 * coin's whale notional divided by its whale size, so every row of a coin shows the same price (each position's own
 * positionValue / size differs in the last digits between accounts read moments apart). A malformed position is
 * skipped; a liquidation price of 0, below 0 or not a number throws BadData (the positions table's Liq. price column:
 * the last good entry is served, a position is never dropped from the totals unseen); no answer at all from the whales
 * throws.
 */
export function parseWhales(
  answers: { address: string; state: unknown }[],
  opts: { queried: number; whales?: string[]; traders?: string[]; keep?: number },
): Omit<WhalesData, "topTraders"> {
  const keep = opts.keep ?? WHALE_POSITIONS_KEPT;
  const whaleSet = opts.whales ? new Set(opts.whales) : null;
  const isWhale = (a: string) => (whaleSet ? whaleSet.has(a) : true);
  const all: WhalePosition[] = [];
  const answeredAll = new Set<string>();
  let answered = 0;
  for (const { address, state } of answers) {
    if (!ADDRESS.test(address) || !isObj(state) || !Array.isArray(state.assetPositions)) continue;
    answeredAll.add(address);
    if (isWhale(address)) answered++;
    for (const item of state.assetPositions) {
      const p = isObj(item) && isObj(item.position) ? item.position : null;
      if (!p || typeof p.coin !== "string" || !/^[A-Za-z0-9:]{1,20}$/.test(p.coin)) continue;
      const szi = n(p.szi);
      const notionalUsd = n(p.positionValue);
      const entryPx = n(p.entryPx);
      const unrealizedPnlUsd = n(p.unrealizedPnl);
      const lev = isObj(p.leverage) ? p.leverage : null;
      const levValue = lev ? n(lev.value) : NaN;
      const levType = lev && (lev.type === "cross" || lev.type === "isolated") ? lev.type : null;
      const liq = p.liquidationPx == null ? null : n(p.liquidationPx);
      if (!szi || ![szi, notionalUsd, entryPx, unrealizedPnlUsd, levValue].every(Number.isFinite) || !levType) continue;
      if (notionalUsd <= 0) continue;
      // A liquidation price of 0, below 0 or not a number cannot be shown, and dropping the position would change
      // every total without a sign: the read is refused instead.
      if (liq !== null && !(Number.isFinite(liq) && liq > 0)) throw new BadData(`${p.coin} position of ${address} has liquidation price ${String(p.liquidationPx)}`);
      const size = Math.abs(szi);
      all.push({
        address,
        coin: p.coin,
        side: szi > 0 ? "long" : "short",
        size,
        notionalUsd,
        entryPx,
        markPx: Number((notionalUsd / size).toPrecision(10)), // drop float noise (59524.99999999999)
        unrealizedPnlUsd,
        leverage: levValue,
        leverageType: levType,
        liquidationPx: liq,
      });
    }
  }
  if (answered === 0) throw new BadData("no clearinghouseState answers");
  const positions = all.filter((p) => isWhale(p.address));
  // one mark per coin (sum of notional / sum of size over the whales' positions)
  const coinMark = new Map<string, { usd: number; size: number }>();
  for (const p of positions) {
    const m = coinMark.get(p.coin) ?? { usd: 0, size: 0 };
    m.usd += p.notionalUsd;
    m.size += p.size;
    coinMark.set(p.coin, m);
  }
  for (const p of positions) {
    const m = coinMark.get(p.coin)!;
    p.markPx = Number((m.usd / m.size).toPrecision(10));
  }
  const holders = new Set(positions.map((p) => p.address));
  positions.sort((a, b) => b.notionalUsd - a.notionalUsd);
  const sums = new Map<string, { longUsd: number; shortUsd: number; longN: number; shortN: number; accounts: Set<string> }>();
  for (const p of positions) {
    let s = sums.get(p.coin);
    if (!s) sums.set(p.coin, (s = { longUsd: 0, shortUsd: 0, longN: 0, shortN: 0, accounts: new Set() }));
    if (p.side === "long") {
      s.longUsd += p.notionalUsd;
      s.longN++;
    } else {
      s.shortUsd += p.notionalUsd;
      s.shortN++;
    }
    s.accounts.add(p.address);
  }
  const byCoin: CoinSplit[] = [...sums]
    .map(([coin, s]) => ({ coin, longUsd: s.longUsd, shortUsd: s.shortUsd, longN: s.longN, shortN: s.shortN, accounts: s.accounts.size }))
    .sort((a, b) => b.longUsd + b.shortUsd - (a.longUsd + a.shortUsd) || (a.coin < b.coin ? -1 : 1));
  return {
    positions: positions.slice(0, keep),
    byCoin,
    holdings: holdingsFor(all, opts.traders ?? [], answeredAll),
    accountsQueried: opts.queried,
    accountsAnswered: answered,
    accountsWithPositions: holders.size,
    positionsTotal: positions.length,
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

