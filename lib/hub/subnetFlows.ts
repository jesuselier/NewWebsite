// The subnet screener's Vol (24h), Vol/Cap and Root Prop, from the chain's own storage (read with the screener's
// 5-minute archive read, lib/hub/bittensorReader.ts readRecentRaw). Pure: no run-time imports, so the tests load it
// with Node's type stripping and the browser bundle may use flowCells.
//
// SubtensorModule.SubnetVolume (u128, rao): "the total amount of TAO bought and sold since the start of the network".
// In the runtime (opentensor/subtensor, pallets/subtensor/src/staking/stake_utils.rs, spec 498), swap_tao_for_alpha
// adds the TAO paid in (gross, fee included) and swap_alpha_for_tao adds the TAO paid out; every trade through the
// subnet's pool goes through one of the two: stakes and unstakes (StakeAdded, StakeRemoved), the alpha fee swapped for
// the block author on a sell, and the chain's own swaps (the per-block emission buyback, SubnetExcessTao; root claims,
// baskets). The counter is set to 0 when a subnet registers (subnets/subnet.rs) and removed when it is dissolved
// (subnets/dissolution.rs); otherwise it only grows (saturating_add). Checked on the archive node, Dec 4, 2026, over
// 10 blocks (9,648,566 to 9,648,576): SN62's increase was its StakeAdded TAO plus its SubnetExcessTao to the rao; on
// SN53, SN28 and SN54 the rest after StakeAdded, StakeRemoved and SubnetExcessTao matched the sells' alpha fees times
// the price within 0.02%. So 24h volume = the counter at the archive head minus the counter at the 1D anchor (the
// block closest to 24 hours before it), in TAO, buybacks included; n/a when the subnet registered after the anchor
// (the counter restarted) or the difference is negative.
//
// SubtensorModule.RootProp (U96F32, 32 fraction bits): "the subnet root proportion", written every block by
// update_root_prop (coinbase/block_step.rs) as root_proportion(netuid) = root_tao x TaoWeight / (root_tao x TaoWeight +
// alpha_issuance), root_tao = SubnetTAO[0], alpha_issuance = SubnetAlphaIn + SubnetAlphaOut + Swap's
// BalancerAlphaReservoir. Only for the subnets the chain emits to (get_subnets_to_emit_to: not root, a first emission
// block, SubtokenEnabled, NetworkRegistrationAllowed); for any other subnet the stored value is left from the last
// block it was emitted to (SN109 on Dec 4, 2026: 27.84% stored, 96.95% by the formula), so it reads n/a. Checked on the
// archive node at block 9,649,271: the stored value of every emitted-to subnet matched the formula within 2e-9.
//
// SubtensorModule.SubnetTaoFlow (i64, rao): the screener's Flow 1D and the detail's Flow 7D (Jesus, Dec 14, 2026: "build
// them out"), stake in minus stake out. In the runtime (staking/stake_utils.rs and coinbase/subnet_emissions.rs, as
// read Dec 7, 2026) record_tao_inflow adds the TAO a stake swaps into the pool and record_tao_outflow takes off the TAO
// an unstake takes out (the block author's fee included); the chain's own TAO (the emission it adds to the pool, its
// buybacks, root claims and basket swaps) is booked on SubnetProtocolFlow instead. So over any window the pool's TAO
// (SubnetTAO, u64) changes by exactly the two: dSubnetTAO = dSubnetTaoFlow + dSubnetProtocolFlow. Checked on the
// archive node, Dec 14, 2026 (head 9,716,984, spec 502): over 1D every one of 137 subnets to the rao, over 7D all 134
// within 0.00003 TAO. Root is left out (its pool grows by root claims booked on neither counter). Not an emission
// input: the chain pays emission by EMA price, not by flow.
//
// Shorts (Dec 16, 2026, second fix round): shorting went live at block 9,729,691 (runtime 506, then 507). The Lending
// pallet's lift and sale (and a close's buy back, the lift's return, a squeeze gain's burn) move SubnetTAO through
// swap_alpha_for_tao, swap_tao_for_alpha and the reserve helpers, and book neither counter (subtensor v507
// staking/lending.rs, pallets/lending; record_tao_* are called only from stake_into_subnet and
// unstake_from_subnet_with_flush_work, the same call sites as v502). So a subnet with a short in the window misses the
// identity while its SubnetTaoFlow is still exactly its stake in minus stake out. The check is therefore a guard on the
// counters, not a filter on stake:
//   - a window shows (flowOk) when, among the compared subnets with no Lending position on the books at either end, at
//     least one and at least as many balance within FLOW_CHECK_RAO as miss (the 30D and 90D day pair's rule): a counter
//     the runtime starts to reset, or a new path that books it wrongly, makes most of them miss and hides the window;
//   - in a window that shows, a subnet's flow counts when its pool balances (within FLOW_CHECK_RAO), when it had a
//     Lending position on the books at the window's start or end (Lending.SyntheticOutstanding, every short's sold
//     alpha, or Lending.LongLiftTotal, every long's lift: the chain's own test for a subnet with positions, interest.rs
//     DebtIndexes), or when its miss is at most FLOW_OFF_PCT of its own flow (a short opened and closed inside the
//     window leaves no books at either end and a miss of its fees and gain, SN53 0.40 TAO on -2,209 TAO on Dec 16,
//     2026; were the counter the cause, the flow would be off by that much at most). Those that miss are named
//     (`off`);
//   - any other subnet is left out of that window on its own (`leftOut`: its cells empty, in no sum).
// Shorts are not stake (the lift is a loan of pool liquidity), so their pool moves are never added to a flow.
// Third fix round (Dec 16, 2026, design-lab/landing/HUB-NOTES.md "Stake flow 30D and 90D after deploys"):
//   - a miss of at most FLOW_OFF_FLOOR_RAO (1 TAO) counts too, whatever its share of the flow: SN74, no position open,
//     missed by 0.18 TAO and flipped between counted (0.53% of its 1D flow) and left out (1.09%) from one regeneration
//     to the next; the books-free misses seen since shorting are 0.06 to 0.40 TAO;
//   - the 30D and 90D day pairs follow the same rule (classifyMiss and flowGuard below, used by both): their day
//     blocks hold the Lending books since then (hub-bt-net-day-v2, lib/hub/supply.ts dayPair). There a subnet with a
//     short on the books joins the guard's count when its miss is the short books' own change (shortsExplain: the
//     pool's unbooked change is minus the change in ShortLiftTotal plus ShortProceedsTotal, 19 of 21 booked cases on
//     Dec 16, 2026 within 0.1 TAO), so the guard still has subnets to judge by when most subnets carry shorts. The fix
//     round after it (same day, hub-bt-recent-v8) reads ShortLiftTotal and ShortProceedsTotal at 1D and 7D's ends too
//     (SHORT_BOOK_ITEMS, in the same calls), and windowFlows applies the same vote.
// Runtime 508 (Dec 17, 2026, design-lab/landing/HUB-NOTES.md "Stake flow after runtime 508"): a per-block pool
// liquidity tax (subtensor v508 coinbase/pool_liquidity_tax.rs, run by block_step after run_coinbase) burns
// floor(SubnetTAO x f / 2^64) from every non-root pool each block, with the matched SubnetAlphaIn so the price stays, and
// books it on neither counter. f is poolTaxFractionQ64 (the runtime's pool_liquidity_tax_fraction_q64, ported) of
// SubtensorModule.PoolLiquidityTaxBps, a yearly rate root sets (0 by default; 1,800 bps set in block 9,737,500, first
// burned in 9,737,501: POOL_TAX_RATES). Since then dSubnetTAO = dSubnetTaoFlow + dSubnetProtocolFlow - tax, so every
// window and day pair holding taxed blocks missed on nearly every subnet (about 0.054% of its pool a day) and hid. The
// check adds the modelled tax back (poolTaxRao: the mean of the two end pools x f x the taxed blocks) and allows
// FLOW_CHECK_RAO plus half the tax on the pool's change between the ends (the pool's path is not read). SubnetTaoFlow is
// unchanged (staking and unstaking are still its only writers, record_tao_* at the same call sites), so no flow moves,
// only the check. 1D and 7D read the rate at both ends in the same calls (POOL_TAX_ITEM): the schedule when it agrees,
// the rate read when both ends agree on another (logged: add a row), else the window hides (windowTax); day pairs use
// the schedule (their entries hold no rate, and are never read again).

/** The three counters behind the flows and their check, read at the head and at the start of each window. */
const TAO_FLOW_ITEMS = ["SubnetTaoFlow", "SubnetProtocolFlow", "SubnetTAO"] as const;
/**
 * A subnet's Lending books (pallet.item; u64, rao, ValueQuery: 0 before the pallet existed), read with the counters in
 * the same state_queryStorageAt calls (no new POST): positions open on it when either is above 0 (interest.rs removes
 * DebtIndexes on exactly that test). SyntheticOutstanding is the alpha its open shorts sold, minted and lift-funded
 * alike; LongLiftTotal the TAO its open longs lifted.
 */
export const LENDING_ITEMS = ["Lending.SyntheticOutstanding", "Lending.LongLiftTotal"] as const;
/**
 * The open shorts' lift and sale proceeds per subnet (fix round, Dec 16, 2026; hub-bt-recent-v8): read in the same
 * calls at every window end, so a shorted subnet whose pool miss is its shorts' own change (shortsExplain) votes in the
 * guard, as in the 30D and 90D day pairs, and 1D and 7D still have subnets to judge by when most carry shorts.
 */
export const SHORT_BOOK_ITEMS = ["Lending.ShortLiftTotal", "Lending.ShortProceedsTotal"] as const;
/**
 * The pool liquidity tax's yearly rate (runtime 508; u16 bps, ValueQuery, 0 by default and before the item existed): a
 * StorageValue, one key read in the same state_queryStorageAt as the maps at every window end (no new POST). The reader
 * keeps its one value under VALUE_NETUID; a runtime whose metadata lacks it reads the rest as before.
 */
export const POOL_TAX_ITEM = "SubtensorModule.PoolLiquidityTaxBps";
/** The netuid under which RawMaps holds a StorageValue's one value (lib/hub/bittensorReader.ts readSubnetMapsAt). */
export const VALUE_NETUID = -1;

/** The per-subnet storage items read at the archive head (one state_queryStorageAt with the 1H, 4H and 1D price calls). */
export const FLOW_HEAD_ITEMS = [
  "SubnetVolume",
  "RootProp",
  "FirstEmissionBlockNumber",
  "SubtokenEnabled",
  "NetworkRegistrationAllowed",
  "NetworkRegisteredAt",
  ...TAO_FLOW_ITEMS,
  ...LENDING_ITEMS,
  ...SHORT_BOOK_ITEMS,
  POOL_TAX_ITEM,
] as const;
/** The items read at the 1D anchor. */
export const FLOW_ANCHOR_ITEMS = ["SubnetVolume", ...TAO_FLOW_ITEMS, ...LENDING_ITEMS, ...SHORT_BOOK_ITEMS, POOL_TAX_ITEM] as const;
/** The items read at the 7-day window's start (the detail's Flow 7D; no price is read there). */
export const FLOW_WEEK_ITEMS = [...TAO_FLOW_ITEMS, ...LENDING_ITEMS, ...SHORT_BOOK_ITEMS, POOL_TAX_ITEM] as const;

export type FlowHeadItem = (typeof FLOW_HEAD_ITEMS)[number];

/**
 * Decoded storage per item and netuid, as the reader returns it (an absent key holds the item's default). A
 * SubtensorModule item by its name, another pallet's as "Pallet.Item" (LENDING_ITEMS); an item the runtime's metadata
 * does not have is absent. A StorageValue (POOL_TAX_ITEM) holds one pair, under VALUE_NETUID.
 */
export type RawMaps = Record<string, [netuid: number, value: unknown][]>;

/**
 * What the reader hands back for these columns: the registered netuids at the head (SubtensorModule.NetworksAdded) and
 * the decoded storage at the head, at the 1D anchor and at the 7-day window's start; a part that did not load is null.
 */
export type RawFlows = { netuids: number[] | null; head: RawMaps | null; anchor: RawMaps | null; week?: RawMaps | null };

/** A flow window: the screener's Flow 1D (from the 1D anchor) or the detail's Flow 7D (from the 7-day block). */
export type FlowWindow = "d1" | "w1";
/**
 * One flow: TAO, signed (stake in minus stake out); "new" when the subnet registered after the window started; "out"
 * when the window's pool check left it out (its pool missed for no Lending position and by more than FLOW_OFF_PCT of
 * its flow: an empty cell, never n/a); null when there is no reading.
 */
export type FlowValue = number | "new" | "out" | null;

/**
 * What the 10-minute cache entry holds (SubnetRecent.flows, hub-bt-recent-v9): the block the values are read at (the
 * archive head, the same as the 1H, 4H and 1D prices), the 24-hour window's start (the 1D anchor; null when it did not
 * load or its time is off), the 7-day window's start (the same rules), whether each window has flows to show (its
 * pool check's guard held; false: that window's flows are all null and the screener hides them), and per subnet
 * (netuid ascending, root left out) the TAO swapped in 24 hours, the root proportion, and the TAO flow over 1D and 7D,
 * each null for n/a or a subnet left out, (v4, Dec 14, 2026) each window's chain flow and root change (sums), (v5) each
 * window's subnets left out, (v6, Dec 16, 2026) each window's pool check counts, the subnets counted although their
 * pool missed, and the subnets with a Lending position on the books, and (v9, Dec 17, 2026) each window's pool tax in
 * its sums (WindowSums.tax; the check adds it back), and since the burn (same day, same key: an entry from before it
 * has no `burn`, and Supply and halving then leaves its 1D out until the entry is read again) what the tax burned from
 * every pool (WindowSums.burn). About 9 KB.
 */
export type SubnetFlows = {
  head: number;
  from: { block: number; ts: number } | null;
  week: { block: number; ts: number } | null;
  flowOk: Record<FlowWindow, boolean>;
  rows: [netuid: number, vol24hTao: number | null, rootProp: number | null, flow1d: number | null, flow7d: number | null][];
  /** Per window that was checked (Stake flow): chain flow over the subnets counted and root's pool change. */
  sums?: Record<FlowWindow, WindowSums | null>;
  /**
   * Per window: the netuids left out (their pool missed by more than FLOW_CHECK_RAO with no Lending position at
   * either end and by more than FLOW_OFF_PCT of their flow), ascending; empty when none, or the window did not show.
   */
  leftOut: Record<FlowWindow, number[]>;
  /** (v6) Per window that shows: the netuids counted although their pool missed by more than FLOW_CHECK_RAO, ascending. */
  off?: Record<FlowWindow, number[]>;
  /** (v6) Per window: the netuids with a Lending position on the books at its start or at the head, ascending. */
  lending?: Record<FlowWindow, number[]>;
  /** (v6) Per window that was checked: the subnets compared (counted and left out) and those within FLOW_CHECK_RAO. */
  check?: Record<FlowWindow, { compared: number; within: number } | null>;
  /**
   * (Dec 17, 2026, the shorts heatmap's Longs view; same key, read in the same calls) the open longs at the head: each
   * subnet whose Lending.LongLiftTotal is above 0, netuid ascending, with that TAO (what its open longs lifted out of
   * its pool; a buying long spends it on the subnet's alpha at once). [] when none is open; absent in an entry built
   * before it, or when the head's maps lack the item (a runtime without longs), so the heatmap then offers no Longs.
   */
  longs?: [netuid: number, liftTao: number][];
};

/**
 * A window's network sums for Stake flow (Dec 14, 2026, PLAN 3.7), from the counters the read already has (no new
 * POST): the chain's own flow, SubnetProtocolFlow's change summed over the same subnets as the window's flows; (v6)
 * those subnets' pools, SubnetTAO's change summed (stake flow plus chain flow plus what shorts moved, less the pool
 * tax); and root's pool, SubnetTAO[0] at the head minus at the window's start (null when either reading is missing).
 * TAO. (v9) `tax`: for a window holding taxed blocks, the modelled pool tax over the same subnets (TAO, 0 or more), the
 * rate at the window's end (bps a year) and the first taxed block in the window; null when the rate is not known for
 * the window (windowTax: the window hides); absent with no taxed block.
 */
export type WindowSums = { protoTao: number; poolTao?: number; rootDeltaTao: number | null; tax?: WindowTaxSum | null; burn?: WindowBurnSum | null };

/**
 * The pool tax burned over a window (Dec 17, 2026, Supply and halving's Pool tax burn 1D): the same model as `tax`
 * (poolTaxRao, the same factor), over every non-root pool read at both ends, the subnets the pool check left out
 * included (`tax` counts the counted ones only), and a subnet registered inside the window from its registration
 * (windowBurn). TAO, and how many pools; null when the rate is not known for the window; absent with no taxed block.
 */
export type WindowBurnSum = { tao: number; pools: number };

/** A window's pool tax (WindowSums.tax, and the 30D and 90D windows' in lib/hub/supply.ts). */
export type WindowTaxSum = { tao: number; bps: number; from: number };

/** One subnet's cells: TAO, a fraction, a fraction, and the two flows; null reads n/a. */
export type FlowCells = { vol24hTao: number | null; volCap: number | null; rootProp: number | null; flow1d: FlowValue; flow7d: FlowValue };

const RAO = 1e9;
const FRAC_32 = 2 ** 32;
const NONE: FlowCells = { vol24hTao: null, volCap: null, rootProp: null, flow1d: null, flow7d: null };
/** The pool check's tolerance: 0.05 TAO (rounding moves a subnet by at most 0.011 TAO over 30 days). */
export const FLOW_CHECK_RAO = BigInt(50_000_000);
/**
 * A pool miss with no Lending position on the books still counts when it is at most this percent of the subnet's own
 * flow over the window (a short opened and closed inside it): the flow is then off by that much at most.
 */
export const FLOW_OFF_PCT = 1;
/**
 * A pool miss up to this (rao: 1 TAO) still lets the flow count with no Lending books, whatever its share of the flow
 * (Dec 16, 2026: without it SN74's 0.18 TAO miss was counted in one regeneration and left out in the next).
 */
export const FLOW_OFF_FLOOR_RAO = BigInt(1_000_000_000);
/** Shorting went live on mainnet at this block (Dec 15, 2026, runtime 506): a window or day ending before it has none. */
export const SHORTS_FROM_BLOCK = 9_729_691;

/** A row of POOL_TAX_RATES: from block `setAt` on the rate reads `bps`, and the blocks after it burn at it. */
export type PoolTaxRate = { setAt: number; bps: number };

/**
 * The pool liquidity tax's rate on mainnet, as root set it: from block `setAt` on, POOL_TAX_ITEM reads `bps`, and every
 * block after it burns at that rate (the Sudo call runs in setAt's extrinsics, after that block's own block_step).
 * Before the first row the rate is 0 (the item's default; runtime 508 runs from block 9,737,441). Read on the archive:
 * 0 at 9,737,499, 1,800 at 9,737,500 (Sudo.Sudid and PoolLiquidityTaxBpsSet { bps: 1800 }, 20:52:48 UTC, Dec 16, 2026),
 * 139 PoolLiquidityTaxed events in 9,737,501, still 1,800 at 9,741,752. When root sets it again, add a row with the
 * PoolLiquidityTaxBpsSet event's block: 30D and 90D use these rows alone, 1D and 7D check them against their reads
 * (until then 1D hides up to a day, 7D up to a week, and each 30D and 90D day after the change is a gap). A late row
 * mends every day at once (day pairs are checked on every render); scripts/build-netday-seed.mjs refuses to write a
 * seed while the head's rate is not these rows'.
 */
export const POOL_TAX_RATES: readonly PoolTaxRate[] = [{ setAt: 9_737_500, bps: 1800 }];

/**
 * The runtime whose pool tax this model was checked against (subtensor v508: coinbase/pool_liquidity_tax.rs, block_step's
 * order, and no record_tao_* or record_protocol_* call for the burn). scripts/build-netday-seed.mjs notes a head runtime
 * newer than this: diff those files before trusting the model on it (a runtime that booked the burn on either counter,
 * or changed its maths, would leave every taxed window off and hidden, never wrong).
 */
export const POOL_TAX_SPEC = 508;

const ZERO = BigInt(0);
const Q64_BITS = BigInt(64);
const Q64_ONE = BigInt(1) << Q64_BITS;
/** The runtime's year in blocks (subtensor v508 staking/lending.rs BLOCKS_PER_YEAR). */
const BLOCKS_PER_YEAR = BigInt(2_628_000);
/** The runtime's cap on the rate (pool_liquidity_tax.rs MAX_POOL_LIQUIDITY_TAX_BPS: 50% a year). */
const MAX_TAX_BPS = 5_000;
/**
 * The tax's floor (pool_liquidity_tax.rs POOL_LIQUIDITY_TAX_FLOOR, rao): a pool at or under it burns nothing (and no
 * burn takes a pool under it). Dec 17, 2026, the burn (design-lab/landing/HUB-NOTES.md "Pool tax burn").
 */
export const POOL_TAX_FLOOR_RAO = BigInt(1_000_000);

/** ln(1 - r) in Q64 for r in [0, 1) (pool_liquidity_tax.rs ln_one_minus_q64: 24 terms of the series, then negated). */
function lnOneMinusQ64(r: bigint): bigint {
  if (r === ZERO) return ZERO;
  let term = r;
  let sum = ZERO;
  for (let k = 1; k <= 24; k++) {
    sum += term / BigInt(k);
    term = (term * r) >> Q64_BITS;
    if (term === ZERO) break;
  }
  return -sum;
}

/** x / n rounded toward minus infinity (div_q64_toward_neg; BigInt division truncates toward 0, as Rust's). */
function divTowardNeg(x: bigint, n: bigint): bigint {
  const q = x / n;
  return x % n !== ZERO && x < ZERO ? q - BigInt(1) : q;
}

/** 1 - e^x in Q64 for x below 0 (neg_expm1_q64: 24 terms of e^x's series), never below 0. */
function negExpm1Q64(x: bigint): bigint {
  if (x >= ZERO) return ZERO;
  let term = Q64_ONE;
  let sum = term;
  for (let k = 1; k <= 24; k++) {
    term = (term * x) / (Q64_ONE * BigInt(k));
    sum += term;
    if (term === ZERO) break;
  }
  const v = Q64_ONE - sum;
  return v > ZERO ? v : ZERO;
}

/**
 * The share of each pool the tax burns in one block, in Q64, for a yearly rate in bps: the runtime's own
 * pool_liquidity_tax_fraction_q64 (subtensor v508 coinbase/pool_liquidity_tax.rs), f = 1 - (1 - bps/10,000)^(1/2,628,000)
 * rounded up one unit, the rate capped at 5,000 bps. 1,800 bps: 1,392,988,409,289 (7.5514e-8 a block, 18.000% a year).
 */
export function poolTaxFractionQ64(bps: number): bigint {
  if (!(bps > 0)) return ZERO;
  const r = (BigInt(Math.min(Math.floor(bps), MAX_TAX_BPS)) << Q64_BITS) / BigInt(10_000);
  if (r >= Q64_ONE) return Q64_ONE;
  return negExpm1Q64(divTowardNeg(lnOneMinusQ64(r), BLOCKS_PER_YEAR)) + BigInt(1);
}

/** POOL_TAX_ITEM's value at a block by POOL_TAX_RATES (the rate the next block burns at); `rates` for tests. */
export function poolTaxRateAt(block: number, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): number {
  let bps = 0;
  for (const r of rates) if (r.setAt <= block) bps = r.bps;
  return bps;
}

/**
 * A window's pool tax as one Q64 factor: the sum over the window's blocks (start, end] of each block's fraction, so a
 * pool's tax is about its mean pool times this over 2^64 (poolTaxRao); `bps` the rate at the end, `from` the first
 * taxed block in the window (null: none), `read` true when the rate read at both ends was used instead of the schedule.
 */
export type WindowTax = { k: bigint; bps: number; from: number | null; read: boolean };

/**
 * WindowTax by POOL_TAX_RATES alone (30D and 90D's day pairs, and 1D and 7D when their reads agree with it): each row's
 * rate over the window's blocks after its setAt up to the next row's setAt (that block still burns at the old rate).
 * `rates` for tests (a schedule of several rows before the chain has one).
 */
export function scheduleTax(start: number, end: number, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): WindowTax {
  let k = ZERO;
  let from: number | null = null;
  rates.forEach((r, i) => {
    const until = i + 1 < rates.length ? rates[i + 1].setAt : Infinity;
    const lo = Math.max(start, r.setAt);
    const blocks = Math.min(end, until) - lo;
    if (blocks <= 0 || r.bps <= 0) return;
    k += poolTaxFractionQ64(r.bps) * BigInt(blocks);
    if (from === null) from = lo + 1;
  });
  return { k, bps: poolTaxRateAt(end, rates), from, read: false };
}

/** A rate as read (a u16), or null. */
function bpsOf(x: unknown): number | null {
  const v = typeof x === "bigint" ? Number(x) : x;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 65_535 ? v : null;
}

/**
 * 1D or 7D's pool tax from the rates read at its two ends (POOL_TAX_ITEM; null: not read, as when the item is not in
 * the answer or did not decode; a block before runtime 508 reads 0, the item's default, through the head's codecs):
 * the schedule when a read is missing or both agree with it; the one rate over the whole window when both ends read
 * the same rate the schedule does not have (root set it again before the window: add a row); null when the ends differ
 * and the schedule does not say where (the window hides: its check cannot be made). `rates` for tests.
 */
export function windowTax(start: number, end: number, bps0: unknown, bps1: unknown, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): WindowTax | null {
  const a = bpsOf(bps0);
  const b = bpsOf(bps1);
  if (a === null || b === null || (a === poolTaxRateAt(start, rates) && b === poolTaxRateAt(end, rates))) return scheduleTax(start, end, rates);
  if (a !== b) return null;
  const blocks = Math.max(0, end - start);
  return { k: poolTaxFractionQ64(a) * BigInt(blocks), bps: a, from: a > 0 && blocks > 0 ? start + 1 : null, read: true };
}

/**
 * One pool's modelled tax over a window (rao): its mean pool at the two ends (t0, t1: SubnetTAO, rao) times the
 * window's factor (WindowTax k) over 2^64; and `slack`, half the same factor on the pool's change between the ends,
 * what the pool's path between them can move the tax (the check allows FLOW_CHECK_RAO plus it). A pool at or under the
 * floor at both ends (POOL_TAX_FLOOR_RAO) burns nothing. The runtime rounds each block's burn down (at most 1 rao a
 * pool a block below this, not modelled).
 */
export function poolTaxRao(t0: bigint, t1: bigint, k: bigint): { tax: bigint; slack: bigint } {
  if (k <= ZERO || (t0 <= POOL_TAX_FLOOR_RAO && t1 <= POOL_TAX_FLOOR_RAO)) return { tax: ZERO, slack: ZERO };
  const d = t1 > t0 ? t1 - t0 : t0 - t1;
  return { tax: ((t0 + t1) * k) >> BigInt(65), slack: (d * k) >> BigInt(65) };
}

class BadData extends Error {
  constructor(message: string) {
    super(`bt flows: ${message}`);
    this.name = "BadData";
  }
}

/** An unsigned chain integer (a bigint from the codecs, or a safe integer), or null. */
function big(x: unknown): bigint | null {
  if (typeof x === "bigint") return x >= BigInt(0) ? x : null;
  if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) return BigInt(x);
  return null;
}

/** A signed chain integer (i64 from the codecs as a bigint, or a safe integer), or null. */
function signedBig(x: unknown): bigint | null {
  if (typeof x === "bigint") return x;
  if (typeof x === "number" && Number.isSafeInteger(x)) return BigInt(x);
  return null;
}

function byNetuid(maps: RawMaps | null | undefined, item: string): Map<number, unknown> | null {
  const list = maps ? maps[item] : undefined;
  return Array.isArray(list) ? new Map(list) : null;
}

/** RootProp's raw bits (U96F32) to a fraction; null when it is not one. */
export function rootPropOf(bits: unknown): number | null {
  const b = big(bits);
  if (b === null) return null;
  const f = Number(b) / FRAC_32;
  return f >= 0 && f <= 1 ? f : null;
}

/** The chain emits to this subnet (get_subnets_to_emit_to), so its stored RootProp was written in this block. */
export function emitsTo(firstEmission: unknown, subtokenEnabled: unknown, registrationAllowed: unknown): boolean {
  return firstEmission !== undefined && firstEmission !== null && subtokenEnabled === true && registrationAllowed === true;
}

/**
 * The TAO swapped between two readings of SubnetVolume (rao, u128), or null: a missing reading, a subnet registered
 * after the earlier one (its counter restarted at 0), or a counter that went down. Subtracted as bigints, then in TAO.
 */
export function volumeBetween(then: unknown, now: unknown, registeredAt: number | null, fromBlock: number): number | null {
  const a = big(then);
  const b = big(now);
  if (a === null || b === null) return null;
  if (registeredAt === null || registeredAt > fromBlock) return null;
  if (b < a) return null;
  return Number(b - a) / RAO;
}

/**
 * The TAO flow over a window (stake in minus stake out) and whether the pool agrees with it: the counters' readings at
 * the window's start (`then`) and at the head (`now`), each { flow, proto, tao } (SubnetTaoFlow and SubnetProtocolFlow,
 * i64; SubnetTAO, u64; rao). `miss` is the pool's change minus the two counters' changes, plus the pool tax burned in
 * the window (`tax`, rao, poolTaxRao; 0 before runtime 508's tax), in rao, absolute (0 when the books balance). Null
 * when a reading is missing.
 */
export function flowBetween(
  then: { flow: unknown; proto: unknown; tao: unknown },
  now: { flow: unknown; proto: unknown; tao: unknown },
  tax: bigint = ZERO,
): { tao: number; rao: bigint; miss: bigint } | null {
  const f0 = signedBig(then.flow);
  const f1 = signedBig(now.flow);
  const p0 = signedBig(then.proto);
  const p1 = signedBig(now.proto);
  const t0 = big(then.tao);
  const t1 = big(now.tao);
  if (f0 === null || f1 === null || p0 === null || p1 === null || t0 === null || t1 === null) return null;
  const flow = f1 - f0;
  const gap = t1 - t0 - (flow + (p1 - p0)) + tax;
  return { tao: Number(flow) / RAO, rao: flow, miss: gap < ZERO ? -gap : gap };
}

/**
 * A pool miss (rao, absolute) that still lets the flow count without Lending books: at most FLOW_OFF_FLOOR_RAO, or at
 * most FLOW_OFF_PCT of the flow (rao, signed), in integers. A miss within FLOW_CHECK_RAO always does.
 */
export function offCounts(miss: bigint, flowRao: bigint): boolean {
  if (miss <= FLOW_CHECK_RAO || miss <= FLOW_OFF_FLOOR_RAO) return true;
  const f = flowRao < BigInt(0) ? -flowRao : flowRao;
  return miss * BigInt(100) <= f * BigInt(FLOW_OFF_PCT);
}

/**
 * One compared subnet's pool check, the rule of every window (1D, 7D and each 30D or 90D day pair): `within` its pool
 * balances to FLOW_CHECK_RAO; `counts` within, or with a Lending position on the books at either end (`books`), or a
 * miss offCounts allows; `guard` what it tells the guard on the counters: "in" or "out" for a subnet with no position
 * (within or not), "in" for one with a position whose miss the short books explain (`explained`, shortsExplain), null
 * for any other with a position (its pool moved on neither counter for a reason we cannot see). `slack` (rao) widens
 * `within` by the pool tax model's own margin (poolTaxRao; 0 with no taxed block).
 */
export function classifyMiss(miss: bigint, flowRao: bigint, books: boolean, explained = false, slack: bigint = ZERO): { within: boolean; counts: boolean; guard: "in" | "out" | null } {
  const within = miss <= FLOW_CHECK_RAO + slack;
  const guard = !books ? (within ? "in" : "out") : explained ? "in" : null;
  return { within, counts: within || books || offCounts(miss, flowRao), guard };
}

/** The guard on the counters: a window or day shows when at least one subnet and at least as many are in as are out. */
export function flowGuard(cleanIn: number, cleanOut: number): boolean {
  return cleanIn > 0 && cleanOut <= cleanIn;
}

/**
 * Whether a subnet's unbooked pool change over a window (`resid`: SubnetTAO's change minus both counters', rao, signed)
 * is its open shorts' own: minus the change of ShortLiftTotal plus ShortProceedsTotal (`dShort`), within FLOW_CHECK_RAO
 * or 1% of that change, with no long open at either end (`longOpen`). A short opened and closed inside the window, or a
 * long, leaves the books short of the pool's move: not explained. Since runtime 508's pool tax `resid` holds the tax
 * added back, and `slack` (poolTaxRao) widens the tolerance as in classifyMiss.
 */
export function shortsExplain(resid: bigint, dShort: bigint, longOpen: boolean, slack: bigint = ZERO): boolean {
  if (longOpen) return false;
  const abs = (x: bigint) => (x < ZERO ? -x : x);
  const tol = abs(dShort) / BigInt(100);
  return abs(resid + dShort) <= (tol > FLOW_CHECK_RAO ? tol : FLOW_CHECK_RAO) + slack;
}

/**
 * A subnet's open shorts' ShortLiftTotal plus ShortProceedsTotal in these maps (SHORT_BOOK_ITEMS), rao; null when the
 * maps do not hold both (an older entry, a runtime without them).
 */
function shortBooks(maps: RawMaps | null | undefined, n: number): bigint | null {
  let sum = BigInt(0);
  for (const item of SHORT_BOOK_ITEMS) {
    const m = byNetuid(maps, item);
    if (!m) return null;
    const v = m.has(n) ? big(m.get(n)) : BigInt(0);
    if (v === null) return null;
    sum += v;
  }
  return sum;
}

/** A long open on the subnet in these maps (LongLiftTotal above 0). */
function longOpen(maps: RawMaps | null | undefined, n: number): boolean {
  const m = byNetuid(maps, "Lending.LongLiftTotal");
  const v = m ? big(m.get(n)) : null;
  return v !== null && v > BigInt(0);
}

/** Lending positions on a subnet's books in these maps (LENDING_ITEMS); false when the maps do not hold them. */
function hasPosition(maps: RawMaps | null | undefined, n: number): boolean {
  for (const item of LENDING_ITEMS) {
    const m = byNetuid(maps, item);
    const v = m ? big(m.get(n)) : null;
    if (v !== null && v > BigInt(0)) return true;
  }
  return false;
}

/**
 * One window after the pool check: the flows counted, by netuid; the netuids counted although their pool missed
 * (`off`), left out (`leftOut`), and with a Lending position on the books at either end (`lending`); the subnets
 * compared and those within FLOW_CHECK_RAO; whether the window shows (`ok`, the guard on the counters); the pool tax
 * (`tax`: the modelled tax over the counted subnets, rao, with the window's rate and first taxed block, `from` null
 * with none; null when the rate is not known for the window, which then does not show); and the guard's own count
 * (`votes`: the subnets it counts as balanced and as off, flowGuard; not kept in the cache entry).
 */
export type WindowCheck = {
  flows: Map<number, number>;
  off: number[];
  leftOut: number[];
  lending: number[];
  compared: number;
  within: number;
  ok: boolean;
  tax: { rao: bigint; bps: number; from: number | null } | null;
  votes: { in: number; out: number };
};

/** A StorageValue's one value in these maps (VALUE_NETUID), or null. */
function valueOf(maps: RawMaps | null | undefined, item: string): unknown {
  const m = byNetuid(maps, item);
  return m && m.has(VALUE_NETUID) ? m.get(VALUE_NETUID) : null;
}

/**
 * One window's pool check, or null when the window cannot be checked at all (no start block, or a counter map missing
 * at either end). Every subnet registered at or before the window's start (by the head's NetworkRegisteredAt) and read
 * at both ends is compared (see the header): within FLOW_CHECK_RAO it counts; with a Lending position on the books at
 * either end, or a miss at most FLOW_OFF_PCT of its flow, it counts and is `off`; else it is left out. The window
 * shows (`ok`) when, among the compared subnets with no position on the books (and those with one whose miss their
 * short books explain, shortsExplain; fix round, Dec 16, 2026), at least one and at least as many are within
 * FLOW_CHECK_RAO, or explained, as are not. A subnet registered after the start, or with a missing reading, is in neither (the
 * screener shows "new" or n/a). One log line names every miss. Since runtime 508 each pool's modelled tax over the
 * window is added back first (windowTax from the rate read at both ends, poolTaxRao); a window whose rate is not known
 * does not show, and says so in the log.
 */
export function windowFlows(
  label: string,
  head: RawMaps,
  then: RawMaps | null | undefined,
  start: { block: number } | null,
  netuids: number[],
  reg: Map<number, unknown>,
  headBlock: number,
): WindowCheck | null {
  if (!start || !then) return null;
  const at = (maps: RawMaps) => TAO_FLOW_ITEMS.map((item) => byNetuid(maps, item));
  const [f1, p1, t1] = at(head);
  const [f0, p0, t0] = at(then);
  if (!f1 || !p1 || !t1 || !f0 || !p0 || !t0) return null;
  // the pool tax over the window; with its rate unknown the schedule's is used for the log, and the window hides
  const rate = windowTax(start.block, headBlock, valueOf(then, POOL_TAX_ITEM), valueOf(head, POOL_TAX_ITEM));
  const k = (rate ?? scheduleTax(start.block, headBlock)).k;
  let taxRao = ZERO;
  const flows = new Map<number, number>();
  const off: number[] = [];
  const leftOut: number[] = [];
  const lending: number[] = [];
  let compared = 0;
  let within = 0;
  // the guard's count: compared subnets with no position on the books, within FLOW_CHECK_RAO and not
  let cleanIn = 0;
  let cleanOut = 0;
  const missed: string[] = [];
  for (const n of [...netuids].sort((a, b) => a - b)) {
    if (n === 0) continue;
    const r = big(reg.get(n));
    if (r === null || r > BigInt(headBlock) || r > BigInt(start.block)) continue;
    if (![f0, p0, t0, f1, p1, t1].every((m) => m.has(n))) continue;
    const a = big(t0.get(n));
    const z = big(t1.get(n));
    const tx = a !== null && z !== null ? poolTaxRao(a, z, k) : { tax: ZERO, slack: ZERO };
    const got = flowBetween({ flow: f0.get(n), proto: p0.get(n), tao: t0.get(n) }, { flow: f1.get(n), proto: p1.get(n), tao: t1.get(n) }, tx.tax);
    if (!got) continue;
    compared++;
    const books = hasPosition(then, n) || hasPosition(head, n);
    if (books) lending.push(n);
    // with a position open: its pool's unbooked change (signed, the pool tax added back) against its open shorts' own
    // change, for the guard only
    let explained = false;
    if (books) {
      const s0 = shortBooks(then, n);
      const s1 = shortBooks(head, n);
      const resid = (signedBig(t1.get(n)) ?? ZERO) - (signedBig(t0.get(n)) ?? ZERO) - got.rao - ((signedBig(p1.get(n)) ?? ZERO) - (signedBig(p0.get(n)) ?? ZERO)) + tx.tax;
      explained = s0 !== null && s1 !== null && shortsExplain(resid, s1 - s0, longOpen(then, n) || longOpen(head, n), tx.slack);
    }
    const c = classifyMiss(got.miss, got.rao, books, explained, tx.slack);
    if (c.guard === "in") cleanIn++;
    else if (c.guard === "out") cleanOut++;
    if (c.within) {
      within++;
      flows.set(n, got.tao);
      taxRao += tx.tax;
      continue;
    }
    if (c.counts) {
      off.push(n);
      flows.set(n, got.tao);
      taxRao += tx.tax;
      missed.push(`SN${n} ${Number(got.miss) / RAO}${books ? " (lending)" : ""}`);
      continue;
    }
    leftOut.push(n);
    missed.push(`SN${n} ${Number(got.miss) / RAO} (left out)`);
  }
  const ok = !!rate && flowGuard(cleanIn, cleanOut);
  const taxed = k > ZERO ? `, after ${Number(taxRao) / RAO} TAO of pool tax` : "";
  if (missed.length) console.warn(`[hub] bt flows: ${label} pool check: ${within} of ${compared} subnets within 0.05 TAO${taxed}${ok ? "" : ", counters off, no flows shown"}; the rest (TAO): ${missed.join(", ")}`);
  // every compared subnet has a position open: the guard has nothing to judge by (the window hides), said in the log
  if (compared && !cleanIn && !cleanOut) console.warn(`[hub] bt flows: ${label}: every compared subnet has a Lending position open, the guard has no subnet without one`);
  const r0 = valueOf(then, POOL_TAX_ITEM);
  const r1 = valueOf(head, POOL_TAX_ITEM);
  if (!rate) console.warn(`[hub] bt flows: ${label}: the pool tax rate reads ${String(r0)} bps at block ${start.block} and ${String(r1)} at ${headBlock}, which POOL_TAX_RATES does not explain; no flows shown (add a row, lib/hub/subnetFlows.ts)`);
  else if (rate.read) console.warn(`[hub] bt flows: ${label}: the pool tax rate reads ${rate.bps} bps at both ends, POOL_TAX_RATES says ${poolTaxRateAt(start.block)} and ${poolTaxRateAt(headBlock)}; the rate read is used (add a row, lib/hub/subnetFlows.ts)`);
  return { flows, off, leftOut, lending, compared, within, ok, tax: rate ? { rao: taxRao, bps: rate.bps, from: rate.from } : null, votes: { in: cleanIn, out: cleanOut } };
}

/**
 * The pool tax a window burned (rao) from every non-root pool, the root excluded (Dec 17, 2026; WindowBurnSum): a
 * subnet registered at or before the window's start (by the head's NetworkRegisteredAt) and read at both ends by
 * poolTaxRao with the window's factor, exactly as windowFlows models a counted subnet; one registered inside the window
 * at its head pool from its registration on, and the netuid's earlier subnet at its start pool until then (each pool
 * held flat: neither is read in between). `pools`: the subnets summed. Null when the window cannot be read (no start,
 * no SubnetTAO at either end) or its rate is not known (windowTax). The same reads as windowFlows (no new POST).
 */
export function windowBurn(
  head: RawMaps,
  then: RawMaps | null | undefined,
  start: { block: number } | null,
  netuids: number[],
  reg: Map<number, unknown>,
  headBlock: number,
): { rao: bigint; pools: number } | null {
  if (!start || !then) return null;
  const t1 = byNetuid(head, "SubnetTAO");
  const t0 = byNetuid(then, "SubnetTAO");
  if (!t1 || !t0) return null;
  const rate = windowTax(start.block, headBlock, valueOf(then, POOL_TAX_ITEM), valueOf(head, POOL_TAX_ITEM));
  if (!rate) return null;
  // a part of the window at the window's own rate: the rate read at both ends when it used one, else the schedule
  const kOver = (a: number, b: number): bigint => (rate.read ? poolTaxFractionQ64(rate.bps) * BigInt(Math.max(0, b - a)) : scheduleTax(a, b).k);
  let rao = ZERO;
  let pools = 0;
  for (const n of netuids) {
    if (n === 0) continue;
    const r = big(reg.get(n));
    const z = big(t1.get(n));
    if (r === null || r > BigInt(headBlock) || z === null) continue;
    const a = t0.has(n) ? big(t0.get(n)) : null;
    if (r <= BigInt(start.block)) {
      if (a === null) continue;
      rao += poolTaxRao(a, z, rate.k).tax;
    } else {
      const at = Number(r);
      rao += poolTaxRao(z, z, kOver(at, headBlock)).tax;
      if (a !== null) rao += poolTaxRao(a, a, kOver(start.block, at)).tax;
    }
    pools++;
  }
  return { rao, pools };
}

/**
 * A window's chain flow over the subnets counted in it, and root's pool change (WindowSums); with the window's check
 * (`tax`, WindowCheck), its pool tax: absent with no taxed block, null when the rate is not known; and with it, what
 * the tax burned from every pool (`burn`, windowBurn) under the same rule.
 */
export function windowSums(head: RawMaps, then: RawMaps | null | undefined, flows: Map<number, number>, tax?: WindowCheck["tax"], burn?: { rao: bigint; pools: number } | null): WindowSums {
  const [p1, t1] = ["SubnetProtocolFlow", "SubnetTAO"].map((item) => byNetuid(head, item));
  const [p0, t0] = ["SubnetProtocolFlow", "SubnetTAO"].map((item) => byNetuid(then, item));
  let proto = BigInt(0);
  let pool = BigInt(0);
  for (const n of flows.keys()) {
    const a = p0 ? signedBig(p0.get(n)) : null;
    const b = p1 ? signedBig(p1.get(n)) : null;
    if (a !== null && b !== null) proto += b - a;
    const x = t0 ? big(t0.get(n)) : null;
    const y = t1 ? big(t1.get(n)) : null;
    if (x !== null && y !== null) pool += y - x;
  }
  const r0 = t0 ? big(t0.get(0)) : null;
  const r1 = t1 ? big(t1.get(0)) : null;
  const out: WindowSums = { protoTao: Number(proto) / RAO, poolTao: Number(pool) / RAO, rootDeltaTao: r0 !== null && r1 !== null ? Number(r1 - r0) / RAO : null };
  if (tax === null) out.tax = null;
  else if (tax && tax.from !== null) out.tax = { tao: Number(tax.rao) / RAO, bps: tax.bps, from: tax.from };
  if (tax === null || (tax && tax.from !== null && burn === null)) out.burn = null;
  else if (tax && tax.from !== null && burn) out.burn = { tao: Number(burn.rao) / RAO, pools: burn.pools };
  return out;
}

/**
 * Checks the reader's answer and keeps what the screener shows. `head` is the archive head the maps were read at;
 * `from` the 1D anchor when buildRecent accepted its time (else null, and every volume and 1D flow reads n/a); `week`
 * the 7-day window's start under the same rule. Null when the head's maps did not load; BadData when they do not look
 * like the layout above.
 */
export function buildFlows(
  raw: RawFlows | null | undefined,
  head: number,
  from: { block: number; ts: number } | null,
  week: { block: number; ts: number } | null = null,
): SubnetFlows | null {
  if (!raw || !raw.netuids || !raw.head) return null;
  const vol = byNetuid(raw.head, "SubnetVolume");
  const prop = byNetuid(raw.head, "RootProp");
  const first = byNetuid(raw.head, "FirstEmissionBlockNumber");
  const subtoken = byNetuid(raw.head, "SubtokenEnabled");
  const allowed = byNetuid(raw.head, "NetworkRegistrationAllowed");
  const reg = byNetuid(raw.head, "NetworkRegisteredAt");
  if (!vol || !prop || !first || !subtoken || !allowed || !reg) throw new BadData("the head's maps are incomplete");
  const then = from ? byNetuid(raw.anchor, "SubnetVolume") : null;
  const seen = new Set<number>();
  for (const n of raw.netuids) {
    if (!Number.isInteger(n) || n < 0 || n > 65535) throw new BadData("a netuid is not a u16");
    if (seen.has(n)) throw new BadData(`SN${n} is listed twice`);
    seen.add(n);
  }
  const d1 = windowFlows("1D", raw.head, raw.anchor, from, raw.netuids, reg, head);
  const w1 = windowFlows("7D", raw.head, raw.week, week, raw.netuids, reg, head);
  // a window whose guard did not hold has no flows at all (flowOk false), never some of them
  const got = (c: WindowCheck | null, n: number): number | null => (c && c.ok ? (c.flows.get(n) ?? null) : null);
  const rows: SubnetFlows["rows"] = [];
  for (const n of raw.netuids) {
    if (n === 0) continue;
    const r = big(reg.get(n));
    const registeredAt = r !== null && r <= BigInt(head) ? Number(r) : null;
    const v24 = then && from && then.has(n) ? volumeBetween(then.get(n), vol.get(n), registeredAt, from.block) : null;
    const rp = registeredAt !== null && emitsTo(first.get(n), subtoken.get(n), allowed.get(n)) ? rootPropOf(prop.get(n)) : null;
    rows.push([n, v24, rp, got(d1, n), got(w1, n)]);
  }
  if (!rows.length) throw new BadData("no subnets");
  rows.sort((a, b) => a[0] - b[0]);
  // Root TAO and the chain flow come with every window that was checked (the chain flow shows only with its flows)
  // and (Dec 17, 2026) what the pool tax burned from every pool in each window, Supply and halving's 1D burn
  const sums = {
    d1: d1 ? windowSums(raw.head, raw.anchor, d1.flows, d1.tax, windowBurn(raw.head, raw.anchor, from, raw.netuids, reg, head)) : null,
    w1: w1 ? windowSums(raw.head, raw.week, w1.flows, w1.tax, windowBurn(raw.head, raw.week, week, raw.netuids, reg, head)) : null,
  };
  const shown = (c: WindowCheck | null, list: (c: WindowCheck) => number[]): number[] => (c && c.ok ? list(c) : []);
  const longs = headLongs(raw.head, raw.netuids);
  return {
    ...(longs ? { longs } : {}),
    head,
    from,
    week: w1 ? week : null,
    flowOk: { d1: !!d1 && d1.ok, w1: !!w1 && w1.ok },
    rows,
    sums,
    leftOut: { d1: shown(d1, (c) => c.leftOut), w1: shown(w1, (c) => c.leftOut) },
    off: { d1: shown(d1, (c) => c.off), w1: shown(w1, (c) => c.off) },
    lending: { d1: d1 ? d1.lending : [], w1: w1 ? w1.lending : [] },
    check: { d1: d1 ? { compared: d1.compared, within: d1.within } : null, w1: w1 ? { compared: w1.compared, within: w1.within } : null },
  };
}

/**
 * The open longs at the head (SubnetFlows.longs): every non-root netuid read whose Lending.LongLiftTotal is above 0,
 * ascending, with that TAO; null when the head's maps lack the item. A value that is not a u64 skips its netuid (with a
 * log line), as hasPosition does: the Longs view must never cost the entry its flows.
 */
export function headLongs(head: RawMaps, netuids: number[]): [number, number][] | null {
  const lift = byNetuid(head, "Lending.LongLiftTotal");
  if (!lift) return null;
  const out: [number, number][] = [];
  for (const n of [...netuids].sort((a, b) => a - b)) {
    if (n === 0 || !lift.has(n)) continue;
    const v = big(lift.get(n));
    if (v === null) {
      console.warn(`[hub] bt flows: SN${n} LongLiftTotal is not an amount, left out of the longs`);
      continue;
    }
    if (v > ZERO) out.push([n, Number(v) / RAO]);
  }
  return out;
}

/**
 * The open longs an entry holds (the shorts heatmap's Longs view): the head block they were read at and the rows; null
 * for an entry without them (built before Dec 17, 2026, or a runtime without longs).
 */
export function longsOf(flows: SubnetFlows | null | undefined): { block: number; rows: [number, number][] } | null {
  if (!flows || !Array.isArray(flows.longs)) return null;
  return { block: flows.head, rows: flows.longs };
}

/** Whether a window's flows can be shown: read, its pool check's guard held, with a start block. */
export function flowsOn(flows: SubnetFlows | null | undefined, win: FlowWindow): boolean {
  if (!flows || !flows.flowOk || !flows.flowOk[win]) return false;
  return win === "d1" ? !!flows.from : !!flows.week;
}

/** The netuids a window left out by the pool check (ascending; none for an entry without the list). */
export function leftOutOf(flows: SubnetFlows | null | undefined, win: FlowWindow): number[] {
  const list = flows && flows.leftOut ? flows.leftOut[win] : undefined;
  return Array.isArray(list) ? list : [];
}

/** The netuids a window counted although their pool missed (ascending; none for an entry without the list). */
export function offOf(flows: SubnetFlows | null | undefined, win: FlowWindow): number[] {
  const list = flows && flows.off ? flows.off[win] : undefined;
  return Array.isArray(list) ? list : [];
}

/** The netuids with a Lending position on the books at a window's start or end (none for an entry without the list). */
export function lendingOf(flows: SubnetFlows | null | undefined, win: FlowWindow): number[] {
  const list = flows && flows.lending ? flows.lending[win] : undefined;
  return Array.isArray(list) ? list : [];
}

/**
 * The screener's cells for one subnet: Vol (24h) in TAO, Vol/Cap (that volume over the snapshot's market cap in TAO, a
 * fraction), Root Prop (a fraction) and the TAO flow over 1D and 7D. `registeredAt` is the snapshot's registration
 * block (null: unknown): a subnet registered after the archive head reads n/a everywhere (the netuid's flows belong to
 * the subnet before it), one registered after the 1D anchor has no 24h volume and its flows read "new" (from the 7-day
 * start, its 7D flow), and one the window's pool check left out reads "out" there (an empty cell). Never a guess:
 * anything missing is null (n/a).
 */
export function flowCells(
  flows: SubnetFlows | null | undefined,
  netuid: number,
  marketCapTao: number | null | undefined,
  registeredAt: number | null | undefined,
): FlowCells {
  if (!flows) return NONE;
  if (typeof registeredAt === "number" && registeredAt > flows.head) return NONE;
  let lo = 0;
  let hi = flows.rows.length - 1;
  let row: SubnetFlows["rows"][number] | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const n = flows.rows[mid][0];
    if (n === netuid) {
      row = flows.rows[mid];
      break;
    }
    if (n < netuid) lo = mid + 1;
    else hi = mid - 1;
  }
  if (!row) return NONE;
  const newSince = typeof registeredAt === "number" && (!flows.from || registeredAt > flows.from.block);
  const vol = newSince ? null : row[1];
  const cap = typeof marketCapTao === "number" && Number.isFinite(marketCapTao) && marketCapTao > 0 ? marketCapTao : null;
  const flow = (win: FlowWindow, value: number | null | undefined, start: { block: number } | null): FlowValue => {
    if (!flowsOn(flows, win) || !start) return null;
    if (typeof registeredAt === "number" && registeredAt > start.block) return "new";
    if (leftOutOf(flows, win).includes(netuid)) return "out";
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  return {
    vol24hTao: vol,
    volCap: vol !== null && cap !== null ? vol / cap : null,
    rootProp: row[2],
    flow1d: flow("d1", row[3], flows.from),
    flow7d: flow("w1", row[4], flows.week),
  };
}
