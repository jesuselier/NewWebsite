// The burns page's live chain read (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026:
// Burns page"): storage keys, decoding, the pool tax of the next block and the display rule, for the browser and the
// server alike. Port of the research's burnsLive.mjs: subtensor v508 coinbase/pool_liquidity_tax.rs
// (pool_liquidity_tax_fraction_q64, matched_burns) and the burn counters of coinbase/tao.rs (TotalTaoBurned,
// TaoBurnedThisBlock). Keys are twox128(pallet) ++ twox128(item), then for a map the netuid as u16 little endian
// (Identity maps: SubnetTAO, SubnetAlphaIn, NetworkRegisteredAt and the rest) or twox64(netuid) ++ netuid
// (Twox64Concat: AlphaAssets.AlphaBurned), checked against the chain's own metadata codecs (runtime 508) and the hashers
// of @polkadot-api/substrate-bindings in tests/hub-burns-live.test.mjs.
//
// Pure: no imports, no I/O (the tests load it with Node's type stripping, and the browser bundle carries it).

/** The node the browser subscribes to, and the one it asks over HTTP (both answer CORS *; lib/hub/chain.ts's hosts). */
export const BURNS_WSS = "wss://entrypoint-finney.opentensor.ai:443";
export const BURNS_HTTP = "https://lite.chain.opentensor.ai:443";
/** The two that send blocks as they come: a line one of them refuses or lets go is tried at the other (Dec 31, 2026). */
export const LIVE_WSS = [BURNS_WSS, "wss://lite.chain.opentensor.ai:443"] as const;
/** The node for this try, of a line that has failed so many times in a row. */
export const liveNode = (failed: number): string => LIVE_WSS[failed % LIVE_WSS.length];
/** No block for this long (one comes every 12 s) and a line is dead, whatever it says: a phone that went from wifi to its own network is never told. */
export const QUIET_MS = 40_000;
/** The node that remembers every block, for a wallet's past (portfolio/_components/past.ts). */
export const ARCHIVE_HTTP = "https://archive.chain.opentensor.ai:443";

/** StorageValue keys (u64 little endian values unless noted). */
export const KEY = {
  number: "0x26aa394eea5630e07c48ae0c9558cef702a5c1b19ab7a04f536c519aca4983ac", // System.Number (u32)
  now: "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb", // Timestamp.Now (u64 ms)
  burned: "0x658faa385070e074c85bf6b568cf05554c64018ba8475248d0e12a4c69d89bac", // SubtensorModule.TotalTaoBurned
  thisBlock: "0x658faa385070e074c85bf6b568cf0555e24ceb4863c613ce8f3a8452e52b1029", // SubtensorModule.TaoBurnedThisBlock
  lastBlock: "0x658faa385070e074c85bf6b568cf05552691b8e1bf51be46f2d523e670d5ec1c", // SubtensorModule.TaoBurnedLastBlock
  recycled: "0x658faa385070e074c85bf6b568cf05555ebed771c1b5aa7118785d812b018b98", // SubtensorModule.TotalTaoRecycled
  mode: "0x658faa385070e074c85bf6b568cf0555c85fdcb5bca625dcbfbc4618b50fd8cd", // SubtensorModule.RemovalMode (enum u8: 0 Burn, 1 Recycle)
  bps: "0x658faa385070e074c85bf6b568cf05554df25233a2007b4979f87ea9f5743bd7", // SubtensorModule.PoolLiquidityTaxBps (u16)
  issued: "0x658faa385070e074c85bf6b568cf055557c875e4cff74148e4628f264b974c80", // SubtensorModule.TotalIssuance
  balances: "0xc2261276cc9d1f8598ea4b6a74b15c2f57c875e4cff74148e4628f264b974c80", // Balances.TotalIssuance (u64 on this chain)
  gap: "0x658faa385070e074c85bf6b568cf0555c4e932510daf776c59b31dac102cd9b7", // SubtensorModule.IssuanceAccountingGap (i128)
} as const;

/** Identity map prefixes: the key of netuid n is the prefix ++ u16le(n). */
export const MAP = {
  subnetTao: "0x658faa385070e074c85bf6b568cf05557a57dce016211512d1700561066b85a3",
  alphaIn: "0x658faa385070e074c85bf6b568cf05552ce12f7007574647d692ac7edf8b7a53",
  taoInEmission: "0x658faa385070e074c85bf6b568cf0555dd62ae7237581e8f6a684f1ecae06215",
  alphaInEmission: "0x658faa385070e074c85bf6b568cf05551905df3b2516a166b6f9fba54fef1cd8",
  excessTao: "0x658faa385070e074c85bf6b568cf0555857b0a5b920bc5e41cb0695a4b7d38e7", // SubtensorModule.SubnetExcessTao (chain buys)
  networksAdded: "0x658faa385070e074c85bf6b568cf05550e30450fc4d507a846032a7fa65d9a43",
  registeredAt: "0x658faa385070e074c85bf6b568cf0555271d29b9b717ce3d8c571f1cbc180fa2", // SubtensorModule.NetworkRegisteredAt (u64)
} as const;

/** AlphaAssets.AlphaBurned (Twox64Concat NetUid to AlphaBalance u64): the key of netuid n is this ++ twox64(u16le n) ++ u16le n. */
export const ALPHA_BURNED = "0x22675d5b0c6bb35f892f28ed2a462afda5747a0c54d7c3c36fa930aea935e151";

/** The 8 keys the browser subscribes to (state_subscribeStorage), in this order. */
export const LIVE_KEYS: readonly string[] = [KEY.number, KEY.now, KEY.burned, KEY.thisBlock, KEY.bps, KEY.issued, KEY.recycled, KEY.mode];

export function u16le(n: number): string {
  return (n & 0xff).toString(16).padStart(2, "0") + ((n >> 8) & 0xff).toString(16).padStart(2, "0");
}
export function subnetKey(prefix: string, netuid: number): string {
  return prefix + u16le(netuid);
}
/** The netuid of an Identity u16 map key (NetworksAdded, SubnetTAO, ...): its last two bytes. */
export function netuidOf(key: string): number {
  const t = key.slice(-4);
  return parseInt(t.slice(0, 2), 16) | (parseInt(t.slice(2, 4), 16) << 8);
}

// ---- xxHash64 (seed 0) for short inputs, what Twox64Concat hashes: a u16 netuid is 2 bytes
const M64 = (BigInt(1) << BigInt(64)) - BigInt(1);
const P1 = BigInt("11400714785074694791");
const P2 = BigInt("14029467366897019727");
const P3 = BigInt("1609587929392839161");
const P4 = BigInt("9650029242287828579");
const P5 = BigInt("2870177450012600261");
const rotl = (x: bigint, r: number): bigint => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M64;
const leAt = (b: Uint8Array, i: number, n: number): bigint => {
  let v = BigInt(0);
  for (let j = n - 1; j >= 0; j--) v = (v << BigInt(8)) | BigInt(b[i + j]);
  return v;
};

/** xxHash64 with seed 0 of an input shorter than 32 bytes (the single-lane path), as an unsigned 64-bit bigint. */
export function xxh64Short(bytes: Uint8Array): bigint {
  if (bytes.length >= 32) throw new Error("xxh64Short: 32 bytes or more");
  let h = (P5 + BigInt(bytes.length)) & M64;
  let i = 0;
  for (; i + 8 <= bytes.length; i += 8) {
    const k = (rotl((leAt(bytes, i, 8) * P2) & M64, 31) * P1) & M64;
    h = ((rotl(h ^ k, 27) * P1) & M64) + P4;
    h &= M64;
  }
  if (i + 4 <= bytes.length) {
    h ^= (leAt(bytes, i, 4) * P1) & M64;
    h = ((rotl(h, 23) * P2) & M64) + P3;
    h &= M64;
    i += 4;
  }
  for (; i < bytes.length; i++) {
    h ^= (BigInt(bytes[i]) * P5) & M64;
    h = (rotl(h, 11) * P1) & M64;
  }
  h ^= h >> BigInt(33);
  h = (h * P2) & M64;
  h ^= h >> BigInt(29);
  h = (h * P3) & M64;
  h ^= h >> BigInt(32);
  return h;
}

/** Twox64Concat of a u16 netuid: twox64 as 8 little-endian bytes, then the u16 itself (hex, no 0x). */
export function twox64Concat16(netuid: number): string {
  let h = xxh64Short(new Uint8Array([netuid & 0xff, (netuid >> 8) & 0xff]));
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += Number(h & BigInt(0xff)).toString(16).padStart(2, "0");
    h >>= BigInt(8);
  }
  return out + u16le(netuid);
}

/** AlphaBurned's key for a netuid. */
export function alphaBurnedKey(netuid: number): string {
  return ALPHA_BURNED + twox64Concat16(netuid);
}

/** The netuid of an AlphaBurned key (its last two bytes, the Concat part). */
export const netuidOfAlphaBurned = netuidOf;

/** Little-endian unsigned integer of a SCALE hex value (u16, u32, u64, u128); null for no value. */
export function uintLE(hex: string | null | undefined): bigint | null {
  if (typeof hex !== "string" || !/^0x(?:[0-9a-f]{2})*$/i.test(hex)) return null;
  let v = BigInt(0);
  for (let i = hex.length - 2; i >= 2; i -= 2) v = (v << BigInt(8)) | BigInt(parseInt(hex.slice(i, i + 2), 16));
  return v;
}

/** Little-endian two's complement integer of a SCALE hex value (i128 IssuanceAccountingGap); null for no value. */
export function intLE(hex: string | null | undefined): bigint | null {
  const v = uintLE(hex);
  if (v === null || typeof hex !== "string") return null;
  const bits = BigInt(((hex.length - 2) / 2) * 8);
  if (bits === BigInt(0)) return v;
  return v >> (bits - BigInt(1)) ? v - (BigInt(1) << bits) : v;
}

/** RemovalMode's value: Burn (0) or Recycle (1); null for no value or anything else. */
export function removalMode(hex: string | null | undefined): "Burn" | "Recycle" | null {
  const v = uintLE(hex);
  return v === BigInt(0) ? "Burn" : v === BigInt(1) ? "Recycle" : null;
}

/** One block's storage answer: what state_queryStorageAt returns per block, and what state_subscribeStorage sends. */
export type StorageSet = { block: string; changes: readonly (readonly [string, string | null])[] };

/**
 * A subscription's values so far: each notification carries only the keys that changed, so the last value of every key
 * is kept (a key set to null is removed on chain: TaoBurnedThisBlock between blocks reads absent, which is 0).
 */
export function mergeStorage(prev: ReadonlyMap<string, string | null> | null, set: StorageSet): Map<string, string | null> {
  const out = new Map(prev ?? []);
  for (const [k, v] of set.changes) out.set(String(k).toLowerCase(), v);
  return out;
}

/** One pool: SubnetTAO, and the rest only when the read asked for them (alpha null: not asked). */
export type LivePool = { netuid: number; tao: bigint; alpha: bigint | null; taoIn: bigint; alphaIn: bigint; excess: bigint };

/** One block as numbers. issued, recycled and mode are null when the read did not ask for them. */
export type LiveRead = {
  hash: string;
  number: number;
  ts: number;
  burned: bigint;
  thisBlock: bigint;
  lastBlock: bigint;
  bps: number;
  issued: bigint | null;
  recycled: bigint | null;
  mode: "Burn" | "Recycle" | null;
  pools: LivePool[];
};

/**
 * One state_queryStorageAt answer ([{ block, changes }]) or one subscription's merged values with their block, as
 * numbers: the block's hash, number and time, the counters (rao, bigint) and, when asked, each non-root subnet's pool.
 * Null when the block number or time is missing (nothing to show).
 */
export function readLive(answer: unknown, netuids: readonly number[] = [], merged?: ReadonlyMap<string, string | null>): LiveRead | null {
  const set = Array.isArray(answer) ? (answer[0] as StorageSet | undefined) : (answer as StorageSet | null);
  if (!set || typeof set !== "object") return null;
  let got: ReadonlyMap<string, string | null>;
  if (merged) got = merged;
  else if (Array.isArray(set.changes)) got = mergeStorage(null, set);
  else return null;
  const raw = (k: string): string | null => got.get(k.toLowerCase()) ?? null;
  const val = (k: string): bigint | null => uintLE(raw(k));
  const has = (k: string): boolean => got.has(k.toLowerCase());
  const zero = BigInt(0);
  const number = val(KEY.number);
  const ts = val(KEY.now);
  if (number === null || ts === null) return null;
  const out: LiveRead = {
    hash: String(set.block ?? ""),
    number: Number(number),
    ts: Number(ts),
    burned: val(KEY.burned) ?? zero,
    // removed by the block's roll, then set by its first burn: absent reads 0
    thisBlock: val(KEY.thisBlock) ?? zero,
    lastBlock: val(KEY.lastBlock) ?? zero,
    bps: Number(val(KEY.bps) ?? zero),
    issued: val(KEY.issued),
    recycled: has(KEY.recycled) ? (val(KEY.recycled) ?? zero) : null,
    // a StorageValue with a default: absent is Burn (v508 lib.rs TaoRemovalMode's default)
    mode: has(KEY.mode) ? (raw(KEY.mode) === null ? "Burn" : removalMode(raw(KEY.mode))) : null,
    pools: [],
  };
  for (const n of netuids) {
    if (n === 0) continue;
    const tao = val(subnetKey(MAP.subnetTao, n));
    if (tao === null) continue;
    const alphaKey = subnetKey(MAP.alphaIn, n);
    out.pools.push({
      netuid: n,
      tao,
      alpha: has(alphaKey) ? (val(alphaKey) ?? zero) : null,
      taoIn: val(subnetKey(MAP.taoInEmission, n)) ?? zero,
      alphaIn: val(subnetKey(MAP.alphaInEmission, n)) ?? zero,
      excess: val(subnetKey(MAP.excessTao, n)) ?? zero,
    });
  }
  return out;
}

/**
 * The keys of one read. "head": the 8 live keys (the HTTP fallback). "pools": Number, Now, PoolLiquidityTaxBps and
 * SubnetTAO of every non-root netuid (the browser's pools read, about 10.9 KB up), so readLive decodes it alone and
 * its block is the pools' block. "exact": also the counters, the next block's injection and the alpha side (about 706
 * keys at 140 subnets): the read Block by block's detail makes at a block's parent when a reader opens it
 * (lib/hub/burnsBlock.ts readBlockBurn), and the tests check the tax with.
 */
export function liveKeys(netuids: readonly number[], what: "head" | "pools" | "exact"): string[] {
  if (what === "head") return [...LIVE_KEYS];
  const k: string[] = what === "pools" ? [KEY.number, KEY.now, KEY.bps] : [KEY.number, KEY.now, KEY.burned, KEY.thisBlock, KEY.lastBlock, KEY.bps];
  for (const n of netuids) {
    if (n === 0) continue;
    k.push(subnetKey(MAP.subnetTao, n));
    if (what === "exact") k.push(subnetKey(MAP.alphaIn, n), subnetKey(MAP.taoInEmission, n), subnetKey(MAP.alphaInEmission, n), subnetKey(MAP.excessTao, n));
  }
  return k;
}

/** The Alpha panel's read: SubnetAlphaIn and AlphaBurned of every netuid. */
export function alphaKeys(netuids: readonly number[]): string[] {
  const k: string[] = [];
  for (const n of netuids) k.push(subnetKey(MAP.alphaIn, n), alphaBurnedKey(n));
  return k;
}

/** The Alpha read as [netuid, SubnetAlphaIn, AlphaBurned] rows (rao); a missing value reads 0 (both are ValueQuery). */
export function readAlpha(answer: unknown, netuids: readonly number[]): [netuid: number, alphaIn: bigint, alphaBurned: bigint][] | null {
  const set = Array.isArray(answer) ? (answer[0] as StorageSet | undefined) : null;
  if (!set || !Array.isArray(set.changes)) return null;
  const got = mergeStorage(null, set);
  const zero = BigInt(0);
  return netuids.map((n) => [n, uintLE(got.get(subnetKey(MAP.alphaIn, n).toLowerCase())) ?? zero, uintLE(got.get(alphaBurnedKey(n).toLowerCase())) ?? zero]);
}

/** What emissions put in each pool a block: SubnetTaoInEmission, and SubnetExcessTao (the chain's own buys of the token). */
export function emissionKeys(netuids: readonly number[]): string[] {
  return netuids.flatMap((n) => [subnetKey(MAP.taoInEmission, n), subnetKey(MAP.excessTao, n)]);
}

/** The emissions read as [netuid, rao a block] rows; a missing value reads 0 (both are ValueQuery). */
export function readEmissions(answer: unknown, netuids: readonly number[]): [netuid: number, rao: bigint][] | null {
  const set = Array.isArray(answer) ? (answer[0] as StorageSet | undefined) : null;
  if (!set || !Array.isArray(set.changes)) return null;
  const got = mergeStorage(null, set);
  const val = (k: string) => uintLE(got.get(k.toLowerCase())) ?? BigInt(0);
  return netuids.map((n) => [n, val(subnetKey(MAP.taoInEmission, n)) + val(subnetKey(MAP.excessTao, n))]);
}

/** One JSON-RPC request body. */
export function rpcBody(id: number, method: string, params: unknown[]): string {
  return JSON.stringify({ jsonrpc: "2.0", id, method, params });
}

/** The subscription request: the 8 live keys. */
export function subscribeBody(id: number): string {
  return rpcBody(id, "state_subscribeStorage", [LIVE_KEYS]);
}

/** A subscription notification's storage set, or null for anything else (the subscribe answer, a pong). */
export function storageOfMessage(msg: unknown): StorageSet | null {
  const m = msg as { method?: unknown; params?: { result?: unknown } } | null;
  if (!m || m.method !== "state_storage") return null;
  const r = m.params?.result as StorageSet | undefined;
  return r && typeof r.block === "string" && Array.isArray(r.changes) ? r : null;
}

// ---- the tax (subtensor v508 coinbase/pool_liquidity_tax.rs)
const Q = BigInt(64);
const ONE = BigInt(1) << Q;
const BLOCKS_PER_YEAR = BigInt(2_628_000);
export const POOL_TAX_FLOOR = BigInt(1_000_000);
export const MAX_TAX_BPS = 5000;

function lnOneMinusQ64(r: bigint): bigint {
  if (r === BigInt(0)) return BigInt(0);
  let term = r;
  let sum = BigInt(0);
  for (let k = 1; k <= 24; k++) {
    sum += term / BigInt(k);
    term = (term * r) >> Q;
    if (term === BigInt(0)) break;
  }
  return -sum;
}
function divTowardNeg(x: bigint, n: bigint): bigint {
  const q = x / n;
  return x % n !== BigInt(0) && x < BigInt(0) ? q - BigInt(1) : q;
}
function negExpm1Q64(x: bigint): bigint {
  if (x >= BigInt(0)) return BigInt(0);
  let term = ONE;
  let sum = term;
  for (let k = 1; k <= 24; k++) {
    term = (term * x) / (ONE * BigInt(k));
    sum += term;
    if (term === BigInt(0)) break;
  }
  const v = ONE - sum;
  return v > BigInt(0) ? v : BigInt(0);
}

/** Per-block fraction in Q64 for a yearly rate in bps (1,800 bps: 1,392,988,409,289). */
export function taxFractionQ64(bps: number): bigint {
  if (!(bps > 0)) return BigInt(0);
  const r = (BigInt(Math.min(Math.floor(bps), MAX_TAX_BPS)) << Q) / BigInt(10000);
  if (r >= ONE) return ONE;
  return negExpm1Q64(divTowardNeg(lnOneMinusQ64(r), BLOCKS_PER_YEAR)) + BigInt(1);
}

/** matched_burns: the TAO and alpha one pool burns at fraction f (both floored, the larger side scaled to the price). */
export function matchedBurns(tao: bigint, alpha: bigint, f: bigint, floor: bigint = POOL_TAX_FLOOR): [bigint, bigint] {
  const zero = BigInt(0);
  if (tao <= floor || alpha <= floor) return [zero, zero];
  const maxT = tao - floor;
  const maxA = alpha - floor;
  let wt = (tao * f) >> Q;
  let wa = (alpha * f) >> Q;
  if (wt > maxT) wt = maxT;
  if (wa > maxA) wa = maxA;
  if (wt === zero || wa === zero) return [zero, zero];
  if (wt * alpha <= wa * tao) {
    let ma = (alpha * wt) / tao;
    if (ma > maxA) ma = maxA;
    return ma === zero ? [zero, zero] : [wt, ma];
  }
  let mt = (tao * wa) / alpha;
  if (mt > maxT) mt = maxT;
  return mt === zero ? [zero, zero] : [mt, wa];
}

/** The TAO side alone, for a pool read without its alpha (the browser's pools read): within a few rao of matchedBurns. */
export function taoSideBurn(tao: bigint, f: bigint, floor: bigint = POOL_TAX_FLOOR): bigint {
  if (tao <= floor) return BigInt(0);
  const wt = (tao * f) >> Q;
  return wt > tao - floor ? tao - floor : wt;
}

/** What nextBlockTax takes: the rate and the pools. */
export type TaxSnap = { bps: number; pools: readonly LivePool[] };

/**
 * The TAO the tax burns in the block after a snapshot, at the snapshot's rate. `injection` false: the pools as read
 * (the browser's pools read: a pool without its alpha by the TAO side, within 44 rao of the chain in the tests); true:
 * after the next block's emission (the last block's SubnetTaoInEmission and SubnetAlphaInEmission, the best guess of
 * the next); 2: the last block's chain buys (SubnetExcessTao) added too, which matched the chain's own per-block tax:
 * runtime 508's PoolLiquidityTaxed events (one per subnet per block) to the rao, and since runtime 509 (one summary
 * event per subnet per epoch, the per-block amounts in PendingPoolLiquidityTax) the block totals within 1 rao and a
 * subnet within about 50 rao (lib/hub/burnsBlock.ts). Returns the total and each subnet's burn (rao).
 */
export function nextBlockTax(snap: TaxSnap, injection: boolean | 2 = true): { total: bigint; by: [number, bigint][] } {
  const f = taxFractionQ64(snap.bps);
  let total = BigInt(0);
  const by: [number, bigint][] = [];
  for (const p of snap.pools) {
    if (p.netuid === 0) continue;
    let bt: bigint;
    if (p.alpha === null) bt = taoSideBurn(p.tao, f);
    else {
      const t = injection ? p.tao + p.taoIn + (injection === 2 ? p.excess : BigInt(0)) : p.tao;
      const a = injection ? p.alpha + p.alphaIn : p.alpha;
      bt = matchedBurns(t, a, f)[0];
    }
    total += bt;
    by.push([p.netuid, bt]);
  }
  return { total, by };
}

/**
 * The tax one pool burns over `blocks` blocks whose pool went from t0 to t1 (rao), at fraction f: the trapezoid,
 * ((t0 + t1) x f x blocks) >> 65. One block at a flat pool is (2 t f) >> 65, the per-block (t f) >> 64 before its floor;
 * with blocks 1 and the factor k = f x blocks it is lib/hub/subnetFlows.ts poolTaxRao's (t0 + t1) k >> 65.
 */
export function spanTax(t0: bigint, t1: bigint, f: bigint, blocks: number): bigint {
  if (!(blocks > 0) || f <= BigInt(0)) return BigInt(0);
  return ((t0 + t1) * f * BigInt(Math.floor(blocks))) >> BigInt(65);
}

// ---- the display rule

/** What the page shows of the chain: the newest block seen, its time, and the counters as shown. */
export type LiveShown = { number: number; ts: number; burned: bigint; issued: bigint | null; thisBlock: bigint; bps: number };

/**
 * The next shown state from a block read (the socket's best block, or the HTTP fallback's finalized one). The counter
 * shown never decreases: the larger of the shown and the read, so a reorg or a finalized read behind the best never runs
 * it backwards. A block at or below the shown number changes nothing else, and is not a new block (no flare, no row).
 */
export function nextShown(shown: LiveShown | null, read: Pick<LiveRead, "number" | "ts" | "burned" | "issued" | "thisBlock" | "bps">): { shown: LiveShown; newBlock: boolean } {
  if (!shown) return { shown: { number: read.number, ts: read.ts, burned: read.burned, issued: read.issued, thisBlock: read.thisBlock, bps: read.bps }, newBlock: true };
  const burned = read.burned > shown.burned ? read.burned : shown.burned;
  if (read.number <= shown.number) return { shown: burned === shown.burned ? shown : { ...shown, burned }, newBlock: false };
  const issued = read.issued === null ? shown.issued : shown.issued !== null && shown.issued > read.issued ? shown.issued : read.issued;
  return { shown: { number: read.number, ts: read.ts, burned, issued, thisBlock: read.thisBlock, bps: read.bps }, newBlock: true };
}

/** The larger of two counter values (the monotone rule for any single counter). */
export function monotone(shown: bigint | null, seen: bigint): bigint {
  return shown !== null && shown > seen ? shown : seen;
}

/** A block's burn split: the pool tax (from the pools read) and the rest, never below 0. */
export function splitBlock(thisBlock: bigint, tax: bigint): { tax: bigint; other: bigint } {
  const other = thisBlock - tax;
  return { tax, other: other > BigInt(0) ? other : BigInt(0) };
}
