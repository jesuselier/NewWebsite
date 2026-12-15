// Staking and registration on the Bittensor chain (Dec 14, 2026; the Staking panel and the Deregistration watch's
// registration cost, PLAN 3.5, 3.6 and 3.8): what each role earns from the subnets' alpha emission, root's share of it
// and the yield that gives root stakers, the root gate (whether root is paid now), how concentrated root stake is, and
// the cost to register a subnet. The formulas follow subtensor's own code (run_coinbase.rs, emission_weights.rs,
// subnet_emissions.rs, root.rs get_network_lock_cost), checked against the chain's own answers at block 9,722,076
// (tests/hub-bt-staking.test.mjs: root_share from get_subnet_emission_weights_v2, the runtime registration cost).
// Pure: its only run-time import is the pure emit-to rule (the tests load it with Node's type stripping).
import { emitsTo } from "./subnetFlows.ts";
import type { BtGate, BtRegistration, BtRoles, BtRoot, BtStaking } from "./types";

export const BLOCKS_PER_DAY = 7200;
/** A subnet registered within this many blocks of the snapshot (30 days of 12 s blocks) counts as new. */
export const NEW_WINDOW_BLOCKS = 216_000;
/** u64::MAX as a float (2^64 in float64): SubnetEmissionWeights and SubnetGammaEmission are parts of it. */
const U64 = 2 ** 64;
/** The chain's default subnet owner cut, 11,796 of 65,535 (18%). */
export const OWNER_CUT_DEFAULT = 11_796 / 65_535;
/** The validators' default slot, half of what the owner cut leaves (emission_weights.rs): root's share is capped by it. */
export const V0 = (1 - OWNER_CUT_DEFAULT) / 2;
/** How far a subnet's weights and gamma may sum from 1 before its split is not trusted (they sum to 1 exactly on chain). */
const SPLIT_SLACK = 1e-6;

/** A share of u64::MAX (a bigint from the codecs, or a safe integer) as a fraction, or null. */
export function u64Share(x: unknown): number | null {
  if (typeof x === "bigint") return Number(x) / U64;
  if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) return x / U64;
  return null;
}

/**
 * SubnetEmissionWeights as five fractions [burn, recycle, owner, validators, miners], or null when it is not a list of
 * five parts of u64::MAX.
 */
export function splitOf(weights: unknown): number[] | null {
  if (!Array.isArray(weights) || weights.length !== 5) return null;
  const w = weights.map(u64Share);
  return w.every((x): x is number => x !== null) ? w : null;
}

/** SubnetGammaEmission's shares added up (the part of a subnet's alpha it sends to other subnets), or null. */
export function gammaOf(gamma: unknown): number | null {
  if (!Array.isArray(gamma)) return null;
  let sum = 0;
  for (const pair of gamma) {
    const s = Array.isArray(pair) && pair.length === 2 ? u64Share(pair[1]) : null;
    if (s === null) return null;
    sum += s;
  }
  return sum;
}

/**
 * Root's share of a subnet's alpha emission (emission_weights.rs): x = root TAO x TaoWeight, A = the subnet's alpha
 * (in the pool, outside it, and held back in the reservoir); the baseline V0 x x / (x + A), never more than the
 * subnet's validator slot V.
 */
export function rootShare(V: number, x: number, A: number): number {
  const baseline = x + A > 0 ? (V0 * x) / (x + A) : 0;
  return Math.min(V, baseline);
}

/** One subnet's inputs for the roles, from the snapshot (alpha in whole units, prices in TAO per alpha). */
export type RoleSubnet = {
  netuid: number;
  /** alpha_out_emission: alpha the subnet emits to its roles each block (null when it could not be read). */
  alphaOutEmission: number | null;
  /** Spot price, TAO per alpha (null when the chain gives none). */
  priceTao: number | null;
  /** The chain's moving (EMA) price, TAO per alpha. */
  emaTao: number;
  alphaIn: number;
  alphaOut: number;
  /** Swap.BalancerAlphaReservoir (null when it could not be read). */
  reservoir: number | null;
  /** splitOf(SubnetEmissionWeights) and gammaOf(SubnetGammaEmission). */
  split: number[] | null;
  gamma: number | null;
  /** The raw maps the emit-to rule reads (subnetFlows.ts emitsTo); null for a map that could not be read. */
  firstEmission: unknown;
  subtokenEnabled: unknown;
  registrationAllowed: unknown;
};

/** The chain emits to this subnet (get_subnets_to_emit_to), or null when a map it needs could not be read. */
export function emitsNow(s: RoleSubnet): boolean | null {
  if (s.subtokenEnabled === null || s.registrationAllowed === null || s.subtokenEnabled === undefined || s.registrationAllowed === undefined) return null;
  return emitsTo(s.firstEmission, s.subtokenEnabled, s.registrationAllowed);
}

/**
 * The root gate (run_coinbase.rs get_network_root_sell_flag): open while the moving prices of the subnets the chain
 * emits to add up to more than 1. While it is closed root is paid nothing (its alpha is recycled). null when the
 * emit-to set is unknown.
 */
export function gateOf(subnets: RoleSubnet[]): BtGate | null {
  let sum = 0;
  let n = 0;
  for (const s of subnets) {
    const e = emitsNow(s);
    if (e === null) return null;
    if (!e) continue;
    sum += s.emaTao;
    n++;
  }
  return { sum, subnets: n, open: sum > 1 };
}

/**
 * TAO a day each role is paid, alpha valued at spot: over the subnets the chain emits to, each subnet's alpha emission
 * a day (alpha_out_emission x 7,200) times its spot price, split by its emission weights: owners w2, miners w4, the
 * subnet's own stakers V - r, root r, burned w0, recycled w1, and gamma (sent to other subnets). With the gate closed,
 * root's part is recycled. All or nothing: null when the gate or any emit-to subnet's split, gamma, reservoir or price
 * is unknown, or a split does not add up to 1 (a layout we no longer understand is never guessed).
 */
export function rolesOf(subnets: RoleSubnet[], rootTao: number, taoWeight: number | null, gate: BtGate | null): BtRoles | null {
  if (!gate || taoWeight === null || !(rootTao > 0)) return null;
  const x = rootTao * taoWeight;
  const t: BtRoles = { miners: 0, subnetStakers: 0, owners: 0, root: 0, gamma: 0, burned: 0, recycled: 0, total: 0, subnets: 0 };
  for (const s of subnets) {
    if (!emitsNow(s)) continue;
    const w = s.split;
    if (!w || s.gamma === null || s.reservoir === null || s.priceTao === null || s.alphaOutEmission === null) return null;
    if (Math.abs(w[0] + w[1] + w[2] + w[3] + w[4] + s.gamma - 1) > SPLIT_SLACK) return null;
    const day = s.alphaOutEmission * BLOCKS_PER_DAY * s.priceTao;
    const r = rootShare(w[3], x, s.alphaIn + s.alphaOut + s.reservoir);
    t.total += day;
    t.owners += w[2] * day;
    t.miners += w[4] * day;
    t.subnetStakers += (w[3] - r) * day;
    if (gate.open) t.root += r * day;
    else t.recycled += r * day;
    t.burned += w[0] * day;
    t.recycled += w[1] * day;
    t.gamma += s.gamma * day;
    t.subnets++;
  }
  return t;
}

/** The yearly numbers the Staking tiles show, from a snapshot's totals (fractions; null when an input is unknown). */
export type RootYield = {
  /** Root τ a day x 365 over root TAO: what root stake earns before the validator's take (0 while the gate is closed). */
  gross: number | null;
  /** After the largest take a validator may charge (MaxDelegateTake). */
  net: number | null;
  /** TAO minted a year over TAO issued. */
  inflation: number;
  /** (1 + gross) / (1 + inflation) - 1: the gross yield against dilution. */
  afterInflation: number | null;
};

export function rootYield(st: BtStaking, blockEmissionTao: number): RootYield {
  const gross = st.roles && st.rootTao > 0 ? (st.roles.root * 365) / st.rootTao : null;
  const inflation = (blockEmissionTao * BLOCKS_PER_DAY * 365) / st.issuedTao;
  return {
    gross,
    net: gross === null || st.maxTake === null ? null : gross * (1 - st.maxTake),
    inflation,
    afterInflation: gross === null ? null : (1 + gross) / (1 + inflation) - 1,
  };
}

/** Subnets registered within 30 days of the snapshot block (`registeredAt`: network_registered_at). */
export function newSubnets(subnets: { registeredAt: number }[], block: number): number {
  return subnets.filter((s) => block - s.registeredAt <= NEW_WINDOW_BLOCKS).length;
}

/**
 * The cost to register a subnet now (root.rs get_network_lock_cost), in rao: the last lock cost doubled (once a subnet
 * has registered) and lowered by last / interval each block since, never under the floor (NetworkMinLockCost). The
 * interval is NetworkLockReductionInterval scaled by the block emission (x emission / 1 TAO). `floorBlocks`: blocks
 * until the cost reaches the floor if no subnet registers meanwhile (0 at the floor, null when it never falls).
 */
export function lockCost(i: { last: bigint; min: bigint; lastReg: bigint; lockInterval: bigint; blockEmission: bigint; block: bigint }): {
  cost: bigint;
  perBlock: bigint;
  interval: bigint;
  floorBlocks: number | null;
} {
  const interval = (i.lockInterval * i.blockEmission) / BigInt(1_000_000_000);
  const mult = i.lastReg === BigInt(0) ? BigInt(1) : BigInt(2);
  const perBlock = interval > BigInt(0) ? i.last / interval : BigInt(0);
  let cost = i.last * mult - perBlock * (i.block - i.lastReg);
  if (cost < BigInt(0)) cost = BigInt(0);
  if (cost < i.min) cost = i.min;
  const floorBlocks = cost <= i.min ? 0 : perBlock > BigInt(0) ? Number((cost - i.min + perBlock - BigInt(1)) / perBlock) : null;
  return { cost, perBlock, interval, floorBlocks };
}

/** Blocks until the next subnet may register (NetworkRateLimit after the last registration), 0 when it may now. */
export function windowBlocks(r: BtRegistration, block: number): number | null {
  return r.nextWindowBlock === null ? null : Math.max(0, r.nextWindowBlock - block);
}

/**
 * Root concentration from the root metagraph's tao_stake (rao, every root UID): the shares of the largest 1, 5 and 10
 * over the UIDs' total, and the fewest UIDs whose stake adds up to more than half of it. Counts and shares only.
 */
export function rootConcentration(taoStake: bigint[]): Pick<BtRoot, "uids" | "withStake" | "sumTao" | "top1" | "top5" | "top10" | "half"> {
  const stakes = taoStake.map((x) => Number(x) / 1e9).sort((a, b) => b - a);
  const total = stakes.reduce((s, x) => s + x, 0);
  let acc = 0;
  let half = 0;
  for (const x of stakes) {
    acc += x;
    half++;
    if (acc > total / 2) break;
  }
  const top = (k: number) => (total > 0 ? stakes.slice(0, k).reduce((s, x) => s + x, 0) / total : 0);
  return { uids: stakes.length, withStake: stakes.filter((x) => x > 0).length, sumTao: total, top1: top(1), top5: top(5), top10: top(10), half };
}
