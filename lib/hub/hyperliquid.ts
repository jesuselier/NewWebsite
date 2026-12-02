// Pure transforms from Hyperliquid's public API answers to the hub's own small types. No fetching here (that is
// lib/hub/sources.ts) and no run-time imports, so the tests load it with Node's type stripping. Every function throws
// on data it cannot trust; the loader then keeps the last good value or shows "Unavailable", never a guess.
// Field meanings are from the data spec (DATA.md sections 2 and 4) and Hyperliquid's API docs.
import type { CoinMissing, CoinPulse, CoinSplit, PulseData, WhaleCandidate, WhalePosition, WhalesData } from "./types";

export const INFO_URL = "https://api.hyperliquid.xyz/info";
export const LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";
/** Hyperliquidity Provider, the protocol vault. Its child vaults come from vaultDetails. */
export const HLP_VAULT = "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303";
export const EXPLORER_URL = "https://app.hyperliquid.xyz/explorer/address/";

/** The five coins of the Market pulse, in display order, with the names shown under the symbols. */
export const PULSE_COINS: { coin: string; name: string }[] = [
  { coin: "BTC", name: "Bitcoin" },
  { coin: "ETH", name: "Ethereum" },
  { coin: "SOL", name: "Solana" },
  { coin: "TAO", name: "Bittensor" },
  { coin: "HYPE", name: "Hyperliquid" },
];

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

/**
 * `POST /info {type:"metaAndAssetCtxs"}` -> the five coin cards and the core perps totals. Coins are looked up by name,
 * never by index. A coin that is missing, delisted or has no usable numbers becomes `available: false` and the others
 * still show. Totals count listed markets only (HIP-3 builder dexes are not in this answer at all).
 */
export function parsePulse(raw: unknown, coins = PULSE_COINS): PulseData {
  if (!Array.isArray(raw) || raw.length !== 2) throw new BadData("metaAndAssetCtxs is not [meta, ctxs]");
  const [meta, ctxs] = raw;
  if (!isObj(meta) || !Array.isArray(meta.universe) || !Array.isArray(ctxs) || meta.universe.length !== ctxs.length) {
    throw new BadData("metaAndAssetCtxs universe and contexts do not line up");
  }
  const byName = new Map<string, { delisted: boolean; ctx: Record<string, unknown> }>();
  let openInterestUsd = 0;
  let volume24hUsd = 0;
  let listedMarkets = 0;
  meta.universe.forEach((u: unknown, i: number) => {
    const ctx = ctxs[i];
    if (!isObj(u) || typeof u.name !== "string" || !isObj(ctx)) return;
    const delisted = u.isDelisted === true;
    byName.set(u.name, { delisted, ctx });
    if (delisted) return;
    const mark = Number.isFinite(n(ctx.markPx)) ? n(ctx.markPx) : n(ctx.oraclePx);
    const oi = n(ctx.openInterest) * mark;
    const vol = n(ctx.dayNtlVlm);
    if (Number.isFinite(oi)) openInterestUsd += oi;
    if (Number.isFinite(vol)) volume24hUsd += vol;
    listedMarkets++;
  });
  const cards: (CoinPulse | CoinMissing)[] = coins.map(({ coin, name }) => {
    const hit = byName.get(coin);
    const missing: CoinMissing = { coin, name, available: false };
    if (!hit || hit.delisted) return missing;
    const c = hit.ctx;
    const markPx = Number.isFinite(n(c.markPx)) && n(c.markPx) > 0 ? n(c.markPx) : n(c.oraclePx);
    const prev = n(c.prevDayPx);
    const funding = n(c.funding);
    const oiCoins = n(c.openInterest);
    const vol = n(c.dayNtlVlm);
    if (![markPx, funding, oiCoins, vol].every(Number.isFinite) || markPx <= 0 || oiCoins < 0 || vol < 0) return missing;
    return {
      coin,
      name,
      available: true,
      markPx,
      change24h: Number.isFinite(prev) && prev > 0 ? markPx / prev - 1 : null,
      fundingHourly: funding,
      fundingAnnualized: funding * 24 * 365,
      openInterestCoins: oiCoins,
      openInterestUsd: oiCoins * markPx,
      volume24hUsd: vol,
    };
  });
  if (!cards.some((c) => c.available)) throw new BadData("none of the pulse coins is in metaAndAssetCtxs");
  if (listedMarkets === 0 || !(openInterestUsd > 0) || !(volume24hUsd >= 0)) throw new BadData("no listed markets");
  return { coins: cards, totals: { openInterestUsd, volume24hUsd, listedMarkets } };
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

/**
 * The leaderboard file -> the whale list: drop HLP and its children, keep accounts that traded in the last 30 days
 * (month volume > 0), largest account value first, top `limit`. Only addresses and account values are kept: no
 * nicknames (they are user-chosen) and never the 39 MB file itself.
 */
export function pickWhaleCandidates(raw: unknown, exclude: Set<string>, limit = WHALE_ACCOUNTS): WhaleCandidate[] {
  const rows = isObj(raw) && Array.isArray(raw.leaderboardRows) ? raw.leaderboardRows : null;
  if (!rows) throw new BadData("leaderboard has no leaderboardRows");
  const out: WhaleCandidate[] = [];
  for (const row of rows) {
    if (!isObj(row) || typeof row.ethAddress !== "string") continue;
    const address = row.ethAddress.toLowerCase();
    if (!ADDRESS.test(address) || exclude.has(address)) continue;
    const accountValue = n(row.accountValue);
    if (!Number.isFinite(accountValue) || accountValue <= 0) continue;
    const perf = Array.isArray(row.windowPerformances) ? row.windowPerformances : [];
    const month = perf.find((w: unknown) => Array.isArray(w) && w[0] === "month");
    const monthVolume = Array.isArray(month) && isObj(month[1]) ? n(month[1].vlm) : 0;
    if (!(monthVolume > 0)) continue;
    out.push({ address, accountValue });
  }
  out.sort((a, b) => b.accountValue - a.accountValue);
  if (!out.length) throw new BadData("no active accounts on the leaderboard");
  return out.slice(0, limit);
}

/**
 * `clearinghouseState` answers for the whale list -> the largest open positions and long vs short per coin.
 * Side comes from the sign of szi; the mark is positionValue / size, the price Hyperliquid used for that position's
 * notional and unrealized PnL when it answered, so the three always agree.
 */
export function parseWhales(
  answers: { address: string; state: unknown }[],
  accountsQueried: number,
  keep = WHALE_POSITIONS_KEPT,
): WhalesData {
  const positions: WhalePosition[] = [];
  const holders = new Set<string>();
  let answered = 0;
  for (const { address, state } of answers) {
    if (!ADDRESS.test(address) || !isObj(state) || !Array.isArray(state.assetPositions)) continue;
    answered++;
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
      if (notionalUsd <= 0 || (liq !== null && !Number.isFinite(liq))) continue;
      const size = Math.abs(szi);
      positions.push({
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
      holders.add(address);
    }
  }
  if (answered === 0) throw new BadData("no clearinghouseState answers");
  positions.sort((a, b) => b.notionalUsd - a.notionalUsd);
  const sums = new Map<string, { longUsd: number; shortUsd: number; accounts: Set<string> }>();
  for (const p of positions) {
    let s = sums.get(p.coin);
    if (!s) sums.set(p.coin, (s = { longUsd: 0, shortUsd: 0, accounts: new Set() }));
    if (p.side === "long") s.longUsd += p.notionalUsd;
    else s.shortUsd += p.notionalUsd;
    s.accounts.add(p.address);
  }
  const byCoin: CoinSplit[] = [...sums]
    .map(([coin, s]) => ({ coin, longUsd: s.longUsd, shortUsd: s.shortUsd, accounts: s.accounts.size }))
    .sort((a, b) => b.longUsd + b.shortUsd - (a.longUsd + a.shortUsd));
  return {
    positions: positions.slice(0, keep),
    byCoin,
    accountsQueried,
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

/** Long share of a coin's whale notional, 0 to 1 (null when there is none). */
export function longShare(split: CoinSplit): number | null {
  const total = split.longUsd + split.shortUsd;
  return total > 0 ? split.longUsd / total : null;
}
