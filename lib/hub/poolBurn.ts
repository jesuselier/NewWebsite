// The pool tax's burn (Dec 17, 2026, Jesus: "can u calculate burn from this new tax?"; design-lab/landing/HUB-NOTES.md
// "Dec 17, 2026: Pool tax burn"). Runtime 508's pool liquidity tax (subtensor v508 coinbase/pool_liquidity_tax.rs, run by
// block_step every block) takes floor(SubnetTAO x f / 2^64) from every non-root pool, f the per-block fraction of
// PoolLiquidityTaxBps (lib/hub/subnetFlows.ts poolTaxFractionQ64, POOL_TAX_RATES), with the matched alpha so the price
// stays, and destroys the TAO through recycle_or_burn_tao. The chain keeps no total of it: one PoolLiquidityTaxed event
// per subnet per block in runtime 508 (since runtime 509, one summary per subnet per epoch, the block's amounts kept
// in PendingPoolLiquidityTax until then), and SubtensorModule.TotalTaoBurned counts every burn together (fees and dust
// too). So the hub models it, from pools it already reads:
//   1D: the stake flow's own 1D window (its two archive reads, lib/hub/subnetFlows.ts windowBurn, WindowSums.burn), every
//       non-root pool by poolTaxRao, the same model as Stake flow's Pool tax line (which counts the counted pools only).
//   Since the start: the pools at a path of points, each pool's tax over each span by the same trapezoid (its mean pool
//       at the span's two ends times the span's factor, scheduleTax): the pools at block 9,737,500 (lib/hub/poolTaxStart.ts,
//       read once and committed), every day block after it the render already has (lib/hub/supply.ts NetDay: the
//       committed seed and the Data Cache's entries), then the head snapshot's pools (hub-bittensor-v3 tao_in).
// No new read and no new cache entry: the pools are all ones the page reads for something else. Checked against the
// chain's PoolLiquidityTaxed events at three blocks (tests/hub-bt-pool-burn.test.mjs): the formula on the pools before
// each block to 5 rao a subnet, the path model within 0.4% of the block's burn.
//
// Pure: data in, plain values out; run-time imports only from the hub's pure modules, by .ts path.
import { POOL_TAX_RATES, poolTaxRao, poolTaxRateAt, scheduleTax, type PoolTaxRate } from "./subnetFlows.ts";
import type { NetDay } from "./supply.ts";

/**
 * SubtensorModule.RemovalMode as read on the chain (Dec 17, 2026: Burn at block 9,737,500 and at the head, a stored
 * value; v508 lib.rs TaoRemovalMode, default Burn): in Burn mode recycle_or_burn_tao lowers the balances' issuance and
 * TotalStake and adds to TotalTaoBurned, and leaves TotalIssuance, the supply line's TAO issued, as it is (Recycle
 * would lower it too). Supply and halving's How says so (lib/hub/charts/supply.ts burnHow), so the seed script reads it
 * at the head and refuses to run while it differs (scripts/build-netday-seed.mjs poolTaxCanary).
 */
export const POOL_TAX_REMOVAL_MODE = "Burn";

const ZERO = BigInt(0);
const RAO = BigInt(1_000_000_000);

/** One subnet at a point of the path: its registration block (null: not known) and SubnetTAO, rao. */
export type PoolAt = { reg: number | null; tao: bigint };
/** A point of the path: a block, its time and every non-root subnet's pool there (root is never in it). */
export type PoolPoint = { block: number; ts: number; pools: Map<number, PoolAt> };

/** A day-block entry's pools (its per-subnet rows), root left out; null for an entry without them. */
export function pointOfDay(d: NetDay): PoolPoint | null {
  if (!d.subnets) return null;
  const pools = new Map<number, PoolAt>();
  for (const [n, reg, , , tao] of d.subnets) if (n !== 0) pools.set(n, { reg, tao: BigInt(tao) });
  return { block: d.block, ts: d.ts, pools };
}

/** The committed start (lib/hub/poolTaxStart.ts): [netuid, registeredAt, SubnetTAO] rows at `block`. */
export function pointOfRows(block: number, ts: number, rows: readonly (readonly [number, number | null, string])[]): PoolPoint {
  const pools = new Map<number, PoolAt>();
  for (const [n, reg, tao] of rows) if (n !== 0) pools.set(n, { reg, tao: BigInt(tao) });
  return { block, ts, pools };
}

/**
 * The head snapshot's pools (hub-bittensor-v3: each subnet's tao_in, which is SubnetTAO, in TAO, and its registration),
 * root left out. A pool in TAO is exact to the rao below 2^53 rao (9M TAO).
 */
export function pointOfSnapshot(block: number, ts: number, subnets: readonly { netuid: number; poolTao: number; registeredAt: number }[]): PoolPoint {
  const pools = new Map<number, PoolAt>();
  for (const s of subnets) if (s.netuid !== 0 && s.poolTao >= 0) pools.set(s.netuid, { reg: s.registeredAt, tao: BigInt(Math.round(s.poolTao * 1e9)) });
  return { block, ts, pools };
}

/**
 * The tax one span burned (rao), from the pools at its two ends, every non-root subnet: a subnet with the same
 * registration at both by the trapezoid (poolTaxRao: the mean pool times the span's factor, the floor respected); a
 * subnet registered inside the span (its end block included) at its later pool from its registration on, and the
 * netuid's earlier subnet at its earlier pool until then (each held flat: neither is read in between); a subnet at the
 * later end only, with no
 * registration inside the span, at its later pool over the span. A netuid at the earlier end only (its subnet dissolved
 * with none in its place: the chain moves its pool out at a block not read) is left out. `rates` for tests.
 */
export function spanBurn(a: PoolPoint, b: PoolPoint, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): bigint {
  let sum = ZERO;
  for (const v of spanBurnBy(a, b, rates).values()) sum += v;
  return sum;
}

/**
 * spanBurn by subnet: each netuid's share of the span's burn (rao), by the same rules; spanBurn is their sum. The
 * burns page's Pool tax by subnet (lib/hub/sources-burns.ts, Dec 17, 2026) adds these up along the path.
 */
export function spanBurnBy(a: PoolPoint, b: PoolPoint, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): Map<number, bigint> {
  const out = new Map<number, bigint>();
  if (b.block <= a.block) return out;
  const k = scheduleTax(a.block, b.block, rates).k;
  if (k <= ZERO) return out;
  const kOver = (x: number, y: number): bigint => scheduleTax(x, y, rates).k;
  for (const [n, z] of b.pools) {
    if (n === 0) continue;
    const p = a.pools.get(n);
    if (p && p.reg === z.reg) {
      out.set(n, poolTaxRao(p.tao, z.tao, k).tax);
      continue;
    }
    // registered at the span's end block: that block's tax ran before the registration, on the earlier subnet
    const at = z.reg !== null && z.reg > a.block && z.reg <= b.block ? z.reg : null;
    if (at === null) {
      out.set(n, poolTaxRao(z.tao, z.tao, k).tax);
      continue;
    }
    let v = poolTaxRao(z.tao, z.tao, kOver(at, b.block)).tax;
    if (p) v += poolTaxRao(p.tao, p.tao, kOver(a.block, at)).tax;
    out.set(n, v);
  }
  return out;
}

/** The day-block entries strictly between the start and the head with their per-subnet rows, as points, block ascending. */
function pathPoints(start: PoolPoint, days: readonly NetDay[], head: PoolPoint): PoolPoint[] {
  return days
    .filter((d) => d.block > start.block && d.block < head.block)
    .map(pointOfDay)
    .filter((p): p is PoolPoint => p !== null)
    .sort((x, y) => x.block - y.block);
}

/** The burn since the start: TAO, the path's ends, and how many day blocks it passed through. */
export type BurnSince = { rao: bigint; from: { block: number; ts: number }; to: { block: number; ts: number }; dayBlocks: number; spans: number };

/**
 * What the tax burned from `start` to `head` (rao), along the path start, every day-block entry strictly between them
 * with its per-subnet rows (block ascending), head: each span by spanBurn, summed. A day block not read yet only makes
 * its two spans one longer span. Null when the head is not after the start.
 */
export function burnSince(start: PoolPoint, days: readonly NetDay[], head: PoolPoint, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): BurnSince | null {
  if (head.block <= start.block) return null;
  const mid = pathPoints(start, days, head);
  const path = [start, ...mid, head];
  let rao = ZERO;
  for (let i = 1; i < path.length; i++) rao += spanBurn(path[i - 1], path[i], rates);
  return { rao, from: { block: start.block, ts: start.ts }, to: { block: head.block, ts: head.ts }, dayBlocks: mid.length, spans: path.length - 1 };
}

/**
 * burnSince by subnet (Dec 17, 2026, the burns page): each netuid's burn along the same path (rao), summed span by
 * span with spanBurnBy, so the values add up to burnSince(start, days, head).rao to the rao. A netuid's total spans
 * every subnet that held it (a netuid registered again keeps one row). Empty when the head is not after the start.
 */
export function burnSinceBySubnet(start: PoolPoint, days: readonly NetDay[], head: PoolPoint, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): Map<number, bigint> {
  const out = new Map<number, bigint>();
  if (head.block <= start.block) return out;
  const path = [start, ...pathPoints(start, days, head), head];
  for (let i = 1; i < path.length; i++) {
    for (const [n, v] of spanBurnBy(path[i - 1], path[i], rates)) out.set(n, (out.get(n) ?? ZERO) + v);
  }
  return out;
}

/** Rao to TAO. */
function tao(x: bigint): number {
  return Number(x / RAO) + Number(x % RAO) / 1e9;
}

/** The blocks in (start, end] that burn at a positive rate by `rates` (scheduleTax's rows, counted instead of summed). */
export function taxedBlocks(start: number, end: number, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): number {
  let n = 0;
  rates.forEach((r, i) => {
    const until = i + 1 < rates.length ? rates[i + 1].setAt : Infinity;
    const blocks = Math.min(end, until) - Math.max(start, r.setAt);
    if (blocks > 0 && r.bps > 0) n += blocks;
  });
  return n;
}

/**
 * Supply and halving's Pool tax burn (the key's line and How). `bps`: the rate now (bps a year), POOL_TAX_RATES's at
 * the head, with `rateFrom` the first block it burns (its row's setAt + 1); when the rate Stake flow's 1D window read at
 * its ends is not the schedule's (`ratesOk` false: root set a rate no row holds yet), the rate read at the window's end
 * (`readAt`) instead, with `rateFrom` null, or null when the two ends read different rates. `first`: the tax's first
 * block; `start` and `startTs`: the committed pools' block and time. `since`: the burn since the start (TAO, to the
 * head snapshot, through `dayBlocks` day blocks), null while `ratesOk` is false (it follows the schedule). `d1`: the
 * stake flow's 1D window (its blocks, TAO, the pools summed, the TAO block emission minted over the window's taxed
 * blocks, `minted`, the burn's share's base, and Stake flow's Pool tax over the same window, `flowTax`: the same model
 * over the subnets its check compared, so the burn less it is the pools the check left out), or null.
 */
export type PoolBurnView = {
  bps: number | null;
  rateFrom: number | null;
  readAt: number | null;
  ratesOk: boolean;
  first: number;
  start: number;
  startTs: number;
  since: { tao: number; to: number; toTs: number; dayBlocks: number } | null;
  d1: { tao: number; from: number; to: number; pools: number; minted: number | null; flowTax: number | null } | null;
};

/** Stake flow's 1D window as the view takes it: its blocks, its burn (WindowSums.burn) and its tax (WindowSums.tax). */
export type BurnWindow = {
  from: number;
  to: number;
  /** What the tax burned from every pool (null or absent: not known for the window). */
  burn: { tao: number; pools: number } | null | undefined;
  /** Stake flow's Pool tax: its TAO, the rate read at the window's end and the first taxed block; null: the rate is not
   * known for the window; absent: no taxed block. */
  tax: { tao: number; bps: number; from: number } | null | undefined;
};

/**
 * The view, from the committed start (`start`), the render's day blocks (`days`), the head snapshot (`head`), the stake
 * flow's 1D window (`d1`, null when it was not read) and the runtime's TAO a block (`emissionTao`, the snapshot's). The
 * window's rate, read on chain at its two ends, checks the schedule: when they disagree the 1D burn (which used the
 * rate read) stays and the since-start burn (which follows the schedule) hides, until a row is added. Null when the
 * schedule never burned between the start and the head, or nothing is left to show. `rates` for tests.
 */
export function poolBurnView(
  start: PoolPoint,
  days: readonly NetDay[],
  head: PoolPoint,
  d1: BurnWindow | null,
  emissionTao: number,
  rates: readonly PoolTaxRate[] = POOL_TAX_RATES,
): PoolBurnView | null {
  const first = scheduleTax(start.block, head.block, rates).from;
  if (first === null) return null;
  // the schedule against the chain: the window's rate and first taxed block, as read, against the schedule's
  let ratesOk = true;
  let readBps: number | null = null;
  if (d1 && d1.to > d1.from) {
    const sched = scheduleTax(d1.from, d1.to, rates);
    ratesOk = d1.tax === undefined ? sched.from === null : d1.tax !== null && d1.tax.bps === sched.bps && d1.tax.from === sched.from;
    readBps = d1.tax ? d1.tax.bps : d1.tax === undefined ? 0 : null;
  }
  const row = [...rates].reverse().find((r) => r.setAt <= head.block);
  const bps = ratesOk ? poolTaxRateAt(head.block, rates) : readBps;
  const rateFrom = ratesOk && row ? row.setAt + 1 : null;
  const path = ratesOk ? burnSince(start, days, head, rates) : null;
  const since = path ? { tao: tao(path.rao), to: path.to.block, toTs: path.to.ts, dayBlocks: path.dayBlocks } : null;
  let win: PoolBurnView["d1"] = null;
  if (d1 && d1.to > d1.from && d1.burn && Number.isFinite(d1.burn.tao) && d1.burn.tao >= 0) {
    // the window's taxed blocks: the schedule's, or with the rate read, every block of it at that rate
    const blocks = ratesOk ? taxedBlocks(d1.from, d1.to, rates) : d1.tax && d1.tax.bps > 0 ? d1.to - d1.tax.from + 1 : 0;
    const flowTax = d1.tax && Number.isFinite(d1.tax.tao) ? d1.tax.tao : null;
    win = { tao: d1.burn.tao, from: d1.from, to: d1.to, pools: d1.burn.pools, minted: emissionTao > 0 && blocks > 0 ? emissionTao * blocks : null, flowTax };
  }
  if (!since && !win) return null;
  return { bps, rateFrom, readAt: ratesOk || !d1 ? null : d1.to, ratesOk, first, start: start.block, startTs: start.ts, since, d1: win };
}
