// Pure transforms from Hyperliquid's public API answers to the hub's own small types. No fetching here (that is
// lib/hub/sources.ts) and no run-time imports, so the tests load it with Node's type stripping. Every function throws
// on data it cannot trust; the loader then keeps the last good value or shows "Unavailable", never a guess.
// Field meanings are from the data spec (DATA.md sections 2 and 4) and Hyperliquid's API docs.
import type { CoinMark, CoinSplit, MarksData, WhaleCandidate, WhalesData } from "./types";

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
 * the TAO "Now" and the Bittensor section's USD figures and the crypto heatmap read this one answer (hub-marks-v3).
 * Paired by position in the answer, then used by name, never by index. A delisted perp is skipped, and so is a row without a finite positive markPx and prevDayPx or a plain name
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
    const midPx = n(c.midPx);
    const row: CoinMark = { coin: u.name, markPx, prevDayPx, dayNtlVlm: amount(c.dayNtlVlm), openInterest: amount(c.openInterest) };
    if (Number.isFinite(midPx) && midPx > 0) row.midPx = midPx;
    out.push(row);
  });
  if (!out.length || out.length < listed / 2) throw new BadData(`only ${out.length} of ${listed} listed perps have a usable mark`);
  return { coins: out, listed };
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

/**
 * `clearinghouseState` answers -> Long vs short: long and short notional per coin, and the counts its "How to read
 * this" gives. `whales` is the whale universe (the 150 accounts): an answer from any other address never enters the
 * sums. Side comes from the sign of szi, notional from positionValue (size times the mark when Hyperliquid answered);
 * those, and the coin's name, are all a position needs: one without them is skipped. No answer at all from the whales
 * throws. Only the sums and counts are returned (and cached), never a position.
 */
export function parseWhales(answers: { address: string; state: unknown }[], opts: { queried: number; whales?: string[] }): WhalesData {
  const whaleSet = opts.whales ? new Set(opts.whales) : null;
  const sums = new Map<string, { longUsd: number; shortUsd: number; longN: number; shortN: number; accounts: Set<string> }>();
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
      if (!s) sums.set(p.coin, (s = { longUsd: 0, shortUsd: 0, longN: 0, shortN: 0, accounts: new Set() }));
      if (szi > 0) {
        s.longUsd += notionalUsd;
        s.longN++;
      } else {
        s.shortUsd += notionalUsd;
        s.shortN++;
      }
      s.accounts.add(address);
      holders.add(address);
      positionsTotal++;
    }
  }
  if (answered === 0) throw new BadData("no clearinghouseState answers");
  const byCoin: CoinSplit[] = [...sums]
    .map(([coin, s]) => ({ coin, longUsd: s.longUsd, shortUsd: s.shortUsd, longN: s.longN, shortN: s.shortN, accounts: s.accounts.size }))
    .sort((a, b) => b.longUsd + b.shortUsd - (a.longUsd + a.shortUsd) || (a.coin < b.coin ? -1 : 1));
  return {
    byCoin,
    accountsQueried: opts.queried,
    accountsAnswered: answered,
    accountsWithPositions: holders.size,
    positionsTotal,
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

