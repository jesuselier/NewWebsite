// Bittensor hub transforms: from the chain's decoded values (lib/hub/chain.ts) to the small, JSON-safe numbers the hub
// shows. Units, prices, emission shares, protection and the deregistration line are all defined here, once, after DATA.md section 5 (read on chain, spec 497, Dec 2, 2026). Anything that does not look like the
// layout we know throws BadData, so the panel says "Unavailable" instead of showing a guess.
// Since hub-bittensor-v3 (Dec 14, 2026) it also builds the Staking panel's totals and the registration cost
// (lib/hub/staking.ts): those come from the snapshot's soft items, so an unread one makes its own numbers null and
// never fails the snapshot.
// Pure: its only run-time import is the pure staking module (the tests load it with Node's type stripping).
import { gammaOf, gateOf, lockCost, rolesOf, splitOf, type RoleSubnet } from "./staking.ts";
import { spelled } from "./subnetPages.ts";
import type { BittensorData, BittensorNetwork, BtRegistration, BtStaking, SubnetRow } from "./types";

/** 1 TAO = 1e9 rao; alpha amounts use the same 1e9 base unit. */
export const RAO = 1e9;
export const BLOCK_SECONDS = 12;
export const BLOCKS_PER_DAY = 7200;
/** Our threshold for the "Thin pool" flag (footnoted on the page). */
export const THIN_POOL_TAO = 1000;
export const SUPPLY_CAP = 21_000_000;
/** How many subnets the deregistration watch lists, and how many carry the "Dereg line" flag. */
export const DEREG_WATCH = 10;
/**
 * The first halving (TAO issued crossed 10,500,000), found once by binary search on SubtensorModule.TotalIssuance on the
 * archive node: 10,499,999.69 TAO at block 7,103,974 and 10,500,000.69 at 7,103,975, whose Timestamp.Now is
 * 1765805484000 (Dec 15, 2025, 13:31 UTC). A fact of the past, never refetched; the TAO price chart draws it at 1Y
 * and ALL.
 */
export const FIRST_HALVING = { block: 7_103_975, ts: 1765805484000 } as const;
export const NAME_MAX = 40;
/** The chain's TAO/USD oracle is only used (as a fallback) when it was fed within the last hour. */
export const ORACLE_MAX_AGE_BLOCKS = 300;

/**
 * One subnet's decoded per-subnet storage (absent keys hold the storage item's default from the metadata). The fields
 * after emissionEnabled came with hub-bittensor-v3 (Dec 14, 2026) and are soft: null when the metadata lacks the map or
 * the value would not decode, undefined in a snapshot made before them.
 */
export type RawSubnetRow = {
  excessTao: unknown;
  firstEmissionBlock: unknown;
  emissionEnabled: unknown;
  /** SubtensorModule.SubnetEmissionWeights: [burn, recycle, owner, validators, miners] as parts of u64::MAX. */
  emissionWeights?: unknown;
  /** Swap.BalancerAlphaReservoir: alpha held back from the pool (base units). */
  alphaReservoir?: unknown;
  /** SubtensorModule.SubnetGammaEmission: [netuid, share as parts of u64::MAX] pairs this subnet sends elsewhere. */
  gamma?: unknown;
  subtokenEnabled?: unknown;
  registrationAllowed?: unknown;
  /** Swap.FeeRate: the pool's swap fee in parts of 65,535 (33 = 0.05%). */
  feeRate?: unknown;
};

/** Decoded per-subnet storage, keyed by netuid. */
export type RawSubnetMaps = Map<number, RawSubnetRow>;

/** Everything lib/hub/chain.ts reads for one snapshot, as decoded (bigints, byte arrays, options as undefined). */
export type RawChainSnapshot = {
  block: number;
  specVersion: number;
  /** Timestamp.Now at the block: ms since the epoch. */
  timestamp: unknown;
  /** SubnetInfoRuntimeApi.get_all_dynamic_info: Vec<Option<DynamicInfo>>, root (netuid 0) included. */
  dynamicInfo: unknown;
  /** SwapRuntimeApi.current_alpha_price_all: Vec<{ netuid, price }>, price in rao per 1 alpha. */
  prices: unknown;
  /** SubnetInfoRuntimeApi.get_subnet_to_prune: the chain's own answer for the deregistration line. */
  toPrune: unknown;
  /** SubnetInfoRuntimeApi.get_block_emission, rao per block. */
  blockEmission: unknown;
  totalIssuance: unknown;
  immunityPeriod: unknown;
  subnetLimit: unknown;
  cleanupQueue: unknown;
  taoUsd: unknown;
  // Soft items (hub-bittensor-v3, Dec 14, 2026): null when they could not be read this time, undefined before them.
  /** SubtensorModule.TotalStake, rao. */
  totalStake?: unknown;
  /** SubtensorModule.TaoWeight: root TAO's weight against alpha, as parts of 2^64 (0.18 on Dec 14, 2026). */
  taoWeight?: unknown;
  /** SubtensorModule.MaxDelegateTake and MinDelegateTake: a validator's take bounds, parts of 65,535. */
  maxTake?: unknown;
  minTake?: unknown;
  /** SubtensorModule.BetaIndexSnapshot: { bag_level, stake_level (U64F64), block }. */
  betaIndex?: unknown;
  /** SubnetRegistrationRuntimeApi.get_network_registration_cost, rao. */
  regCost?: unknown;
  /** NetworkLastLockCost, NetworkMinLockCost (rao), NetworkLockReductionInterval and NetworkRateLimit (blocks). */
  lastLock?: unknown;
  minLock?: unknown;
  lockInterval?: unknown;
  rateLimit?: unknown;
  /** LastRateLimitedBlock(NetworkLastRegistered): the block of the last subnet registration. */
  lastReg?: unknown;
  perSubnet: RawSubnetMaps;
  /** The soft items and maps that read null this time (the hub logs them; nothing else depends on the list). */
  soft?: string[];
};

/** The root metagraph, reduced (chain.ts readRootMetagraph): no key of any kind. */
export type RawRootMetagraph = {
  block: number;
  specVersion: number;
  /** Timestamp.Now at the block. */
  timestamp: unknown;
  /** Every root UID's tao_stake, rao, in UID order. */
  taoStake: unknown[];
  /** How many root UIDs hold a validator permit, or null when the answer has no permit list. */
  permits: number | null;
};

class BadData extends Error {
  constructor(message: string) {
    super(`bittensor: ${message}`);
    this.name = "BadData";
  }
}

/** An unsigned chain integer (bigint from the codecs, or a safe integer) as a bigint; anything else is bad data. */
export function toBig(x: unknown, what: string): bigint {
  if (typeof x === "bigint") return x;
  if (typeof x === "number" && Number.isSafeInteger(x)) return BigInt(x);
  throw new BadData(`${what} is not an integer`);
}

/** rao (or alpha base units) to whole units. */
export function fromRao(x: unknown, what: string): number {
  return Number(toBig(x, what)) / RAO;
}

/** A fixed-point number's raw bits to a number: I96F32 (moving_price) has 32 fraction bits, U64F64 has 64. */
export function fromFixed(bits: unknown, fractionBits: number, what: string): number {
  return Number(toBig(bits, what)) / 2 ** fractionBits;
}

/**
 * Text set by subnet owners on chain: DynamicInfo names are UTF-8 bytes in a list of numbers; identity fields are byte
 * arrays. Undecodable bytes become U+FFFD; anything else is empty.
 */
export function chainText(v: unknown): string {
  if (v == null) return "";
  let bytes: Uint8Array | null = null;
  if (v instanceof Uint8Array) bytes = v;
  else if (Array.isArray(v) && v.every((x) => typeof x === "number" && x >= 0 && x <= 255)) bytes = Uint8Array.from(v as number[]);
  else if (typeof v === "object" && typeof (v as { asText?: unknown }).asText === "function") return String((v as { asText: () => unknown }).asText());
  if (!bytes) return "";
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

/**
 * A subnet name made safe to show: control, zero-width and bidi characters removed, en and em dashes mapped to "-"
 * (the house rule is no dashes in visible copy; SN17 calls itself "404", an em dash, "GEN"), spaces collapsed, at most 40
 * characters. Rendered as text, never HTML.
 */
export function cleanName(s: string): string {
  const out = s
    .replace(/[\u2013\u2014\u2012\u2015\u2212]/g, "-")
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(out);
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX - 1).join("").trimEnd()}…` : out;
}

/** Days of protection left for a subnet registered at registeredAt, or null when it is no longer protected. */
export function protectionDaysLeft(block: number, registeredAt: number, immunityBlocks: number): number | null {
  const until = registeredAt + immunityBlocks;
  return block < until ? ((until - block) * BLOCK_SECONDS) / 86_400 : null;
}

type Working = SubnetRow & { emaBits: bigint; taoPerBlock: number };

/**
 * The deregistration line, as the chain computes it (get_network_to_prune in pallets/subtensor/src/coinbase/root.rs):
 * among subnets that are no longer protected, the lowest moving (EMA) price goes first; on a tie the earliest
 * registered. Compared on the raw fixed-point bits, so the order is exact. Returns netuids, first in line first.
 */
export function deregOrder(rows: { netuid: number; protectedDaysLeft: number | null; registeredAt: number; emaBits: bigint }[]): number[] {
  return rows
    .filter((r) => r.netuid !== 0 && r.protectedDaysLeft === null)
    .sort((a, b) => (a.emaBits < b.emaBits ? -1 : a.emaBits > b.emaBits ? 1 : a.registeredAt - b.registeredAt || a.netuid - b.netuid))
    .map((r) => r.netuid);
}

/** A soft item's unsigned integer as a bigint, or null (unread, or not an integer): never throws. */
export function softBig(x: unknown): bigint | null {
  if (typeof x === "bigint") return x >= BigInt(0) ? x : null;
  if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) return BigInt(x);
  return null;
}

/** A soft rao amount in TAO, or null. */
function softTao(x: unknown): number | null {
  const b = softBig(x);
  return b === null ? null : Number(b) / RAO;
}

/** A soft boolean map value: true, false, or null when unread (undefined before hub-bittensor-v3). */
function softBool(x: unknown): boolean | null {
  return typeof x === "boolean" ? x : null;
}

/**
 * The registration cost (the chain's own answer) and, from its inputs, root.rs's formula for it: when the two agree to
 * the rao the floor time, the decay a block and its interval are shown; when they do not, the chain's cost is still
 * shown and those three are not.
 */
export function buildRegistration(raw: RawChainSnapshot, block: number): BtRegistration | null {
  const cost = softBig(raw.regCost);
  if (cost === null) return null;
  const last = softBig(raw.lastLock);
  const min = softBig(raw.minLock);
  const interval = softBig(raw.lockInterval);
  const lastReg = softBig(raw.lastReg);
  const rate = softBig(raw.rateLimit);
  const emission = softBig(raw.blockEmission);
  const known = last !== null && min !== null && interval !== null && lastReg !== null && emission !== null;
  const f = known ? lockCost({ last, min, lastReg, lockInterval: interval, blockEmission: emission, block: BigInt(block) }) : null;
  const matches = f !== null && f.cost === cost;
  return {
    costTao: Number(cost) / RAO,
    formulaMatches: matches,
    minTao: min === null ? null : Number(min) / RAO,
    lastLockTao: last === null ? null : Number(last) / RAO,
    // the decay and its interval are root.rs's numbers: shown only when that formula gives the chain's own cost
    decayPerBlockTao: f && matches ? Number(f.perBlock) / RAO : null,
    decayIntervalBlocks: f && matches ? Number(f.interval) : null,
    floorBlocks: f && matches ? f.floorBlocks : null,
    lastRegBlock: lastReg === null ? null : Number(lastReg),
    rateLimitBlocks: rate === null ? null : Number(rate),
    nextWindowBlock: lastReg === null || rate === null ? null : Number(lastReg + rate),
  };
}

/** Network staking totals, the root gate and what each role is paid (lib/hub/staking.ts), from one snapshot. */
export function buildStaking(raw: RawChainSnapshot, block: number, rootTao: number, issuedTao: number, subnets: RoleSubnet[]): BtStaking {
  const tw = softBig(raw.taoWeight);
  const taoWeight = tw === null ? null : Number(tw) / 2 ** 64;
  const take = (x: unknown) => {
    const b = softBig(x);
    return b === null || b > BigInt(65_535) ? null : Number(b) / 65_535;
  };
  const beta = raw.betaIndex as { stake_level?: unknown; block?: unknown } | null | undefined;
  const level = beta ? softBig(beta.stake_level) : null;
  const betaBlock = beta ? softBig(beta.block) : null;
  const gate = gateOf(subnets);
  return {
    issuedTao,
    stakeTao: softTao(raw.totalStake),
    rootTao,
    taoWeight,
    maxTake: take(raw.maxTake),
    minTake: take(raw.minTake),
    betaIndex: level !== null && betaBlock !== null ? { level: Number(level) / 2 ** 64, block: Number(betaBlock) } : null,
    gate,
    roles: rolesOf(subnets, rootTao, taoWeight, gate),
    registration: buildRegistration(raw, block),
  };
}

function optNumber(x: unknown): number | null {
  if (x === undefined || x === null) return null;
  if (typeof x === "number" && Number.isInteger(x)) return x;
  if (typeof x === "bigint") return Number(x);
  throw new BadData("an optional netuid is not a number");
}

function listLength(x: unknown): number {
  if (x === undefined || x === null) return 0;
  if (Array.isArray(x)) return x.length;
  throw new BadData("a queue is not a list");
}

/** Checks and converts one chain snapshot into what the hub shows. */
export function buildBittensor(raw: RawChainSnapshot): { data: BittensorData; asOf: number } {
  const block = raw.block;
  if (!Number.isInteger(block) || block <= 0) throw new BadData("no block number");
  if (!Array.isArray(raw.dynamicInfo)) throw new BadData("get_all_dynamic_info is not a list");
  if (!Array.isArray(raw.prices)) throw new BadData("current_alpha_price_all is not a list");

  const priceOf = new Map<number, number>();
  for (const p of raw.prices as { netuid?: unknown; price?: unknown }[]) {
    if (!p || typeof p.netuid !== "number") throw new BadData("a price has no netuid");
    priceOf.set(p.netuid, fromRao(p.price, `price of SN${p.netuid}`));
  }

  const immunityBlocks = Number(toBig(raw.immunityPeriod, "NetworkImmunityPeriod"));
  const subnetLimit = Number(toBig(raw.subnetLimit, "SubnetLimit"));
  // TAO issued is not shown since the network panel went (v2); it stays a check that the snapshot decoded sensibly
  const taoIssued = fromRao(raw.totalIssuance, "TotalIssuance");
  const blockEmissionTao = fromRao(raw.blockEmission, "get_block_emission");
  if (!(immunityBlocks > 0) || !(subnetLimit > 0)) throw new BadData("immunity period or subnet limit is zero");
  if (!(taoIssued > 0 && taoIssued < SUPPLY_CAP)) throw new BadData("TAO issued is out of range");
  if (!(blockEmissionTao > 0 && blockEmissionTao <= 1)) throw new BadData("block emission is out of range");

  let root: { tao_in?: unknown } | null = null;
  const rows: Working[] = [];
  const roleInputs: RoleSubnet[] = [];
  const seen = new Set<number>();
  for (const entry of raw.dynamicInfo as unknown[]) {
    if (entry === undefined || entry === null) continue; // Option::None: a netuid with no subnet
    const d = entry as Record<string, unknown>;
    const n = d.netuid;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw new BadData("a subnet has no netuid");
    if (seen.has(n)) throw new BadData(`SN${n} is listed twice`);
    seen.add(n);
    if (n === 0) {
      root = d;
      continue;
    }
    const poolTao = fromRao(d.tao_in, `tao_in of SN${n}`);
    const alphaIn = fromRao(d.alpha_in, `alpha_in of SN${n}`);
    const alphaOut = fromRao(d.alpha_out, `alpha_out of SN${n}`);
    const emaBits = toBig(d.moving_price, `moving_price of SN${n}`);
    if (emaBits < BigInt(0)) throw new BadData(`moving_price of SN${n} is negative`);
    const emaTao = fromFixed(emaBits, 32, `moving_price of SN${n}`);
    const registeredAt = Number(toBig(d.network_registered_at, `network_registered_at of SN${n}`));
    const priceTao = priceOf.has(n) ? priceOf.get(n)! : null;
    const maps = raw.perSubnet.get(n);
    const excess = maps && maps.excessTao !== undefined && maps.excessTao !== null ? toBig(maps.excessTao, `SubnetExcessTao[${n}]`) : BigInt(0);
    const taoPerBlock = (Number(toBig(d.tao_in_emission, `tao_in_emission of SN${n}`)) + Number(excess)) / RAO;
    const first = maps ? maps.firstEmissionBlock : undefined;
    const started = first !== undefined && first !== null && first !== 0 && !(typeof first === "bigint" && first === BigInt(0));
    // the Staking panel's inputs (soft: an unread value is null, and only the staking numbers it feeds go n/a)
    const aOut = softBig(d.alpha_out_emission);
    const reservoir = maps ? softBig(maps.alphaReservoir) : null;
    roleInputs.push({
      netuid: n,
      alphaOutEmission: aOut === null ? null : Number(aOut) / RAO,
      priceTao: priceOf.has(n) ? priceOf.get(n)! : null,
      emaTao,
      alphaIn,
      alphaOut,
      reservoir: reservoir === null ? null : Number(reservoir) / RAO,
      split: maps ? splitOf(maps.emissionWeights) : null,
      gamma: maps ? gammaOf(maps.gamma) : null,
      firstEmission: maps ? maps.firstEmissionBlock : undefined,
      subtokenEnabled: maps ? softBool(maps.subtokenEnabled) : null,
      registrationAllowed: maps ? softBool(maps.registrationAllowed) : null,
    });
    const fee = maps ? softBig(maps.feeRate) : null;
    const identity = d.subnet_identity as { subnet_name?: unknown } | undefined | null;
    const name = spelled(n, cleanName(chainText(identity?.subnet_name) || chainText(d.subnet_name))) || `SN${n}`;
    rows.push({
      netuid: n,
      name,
      priceTao,
      emaTao,
      priceVsEma: priceTao !== null && emaTao > 0 ? priceTao / emaTao - 1 : null,
      marketCapTao: priceTao !== null ? priceTao * (alphaIn + alphaOut) : null,
      poolTao,
      taoPerBlock,
      emissionShare: null,
      registeredAt,
      protectedDaysLeft: protectionDaysLeft(block, registeredAt, immunityBlocks),
      started,
      startBlock: started ? Number(first) : null,
      emissionOn: maps ? maps.emissionEnabled !== false : true,
      deregRank: null,
      thinPool: poolTao < THIN_POOL_TAO,
      alphaInTao: alphaIn,
      feeRate: fee === null ? null : Number(fee),
      emaBits,
    });
  }
  if (!root) throw new BadData("root (netuid 0) is missing");
  const rootTao = fromRao((root as { tao_in?: unknown }).tao_in, "tao_in of root");
  if (!rows.length) throw new BadData("no subnets");
  if (rows.some((r) => r.priceTao !== null && !(r.priceTao >= 0))) throw new BadData("a negative price");
  if (rows.some((r) => !(r.poolTao >= 0) || !(r.taoPerBlock >= 0))) throw new BadData("a negative pool or emission");

  // Emission share: what each subnet received in the latest block (TAO added to its pool plus TAO the chain spent on
  // buybacks for it), over the total paid to all subnets.
  const paid = rows.reduce((s, r) => s + r.taoPerBlock, 0);
  for (const r of rows) r.emissionShare = paid > 0 ? r.taoPerBlock / paid : null;

  // The deregistration line, cross-checked against the chain's own answer. If they ever disagree, our copy of the rule
  // is out of date, so no rank is shown at all (never a guess).
  const order = deregOrder(rows);
  const chainToPrune = optNumber(raw.toPrune);
  const ours = order.length ? order[0] : null;
  const deregCheck: BittensorNetwork["deregCheck"] = chainToPrune === ours ? "match" : "mismatch";
  if (deregCheck === "match") {
    const byNetuid = new Map(rows.map((r) => [r.netuid, r]));
    order.forEach((n, i) => {
      byNetuid.get(n)!.deregRank = i + 1;
    });
  }

  const cleanupQueue = listLength(raw.cleanupQueue);

  let oracle: BittensorNetwork["oracleTaoUsd"] = null;
  const o = raw.taoUsd as { feed?: unknown; fed_at?: unknown } | undefined | null;
  if (o && o.feed !== undefined && o.fed_at !== undefined) {
    const usd = fromRao(o.feed, "TaoUsdPrice.feed");
    const fedAt = Number(toBig(o.fed_at, "TaoUsdPrice.fed_at"));
    if (usd > 0 && block - fedAt <= ORACLE_MAX_AGE_BLOCKS) oracle = { usd, fedAtBlock: fedAt };
  }

  let asOf: number;
  try {
    asOf = Number(toBig(raw.timestamp, "Timestamp.Now"));
  } catch {
    throw new BadData("no block timestamp");
  }
  if (!(asOf > 1.6e12 && asOf < 4.1e12)) throw new BadData("block timestamp is out of range");

  const network: BittensorNetwork = {
    block,
    specVersion: raw.specVersion,
    blockEmissionTao,
    paidToSubnetsPerBlockTao: paid,
    subnetsUsed: rows.length,
    subnetLimit,
    cleanupQueue,
    pruneRequiredNow: rows.length + cleanupQueue >= subnetLimit,
    immunityBlocks,
    chainToPrune,
    deregCheck,
    oracleTaoUsd: oracle,
  };
  const subnets: SubnetRow[] = rows.map((r) => {
    const { emaBits, taoPerBlock, ...row } = r;
    void emaBits;
    void taoPerBlock;
    return row;
  });
  return { data: { network, subnets, staking: buildStaking(raw, block, rootTao, taoIssued, roleInputs) }, asOf };
}

/** The TAO/USD price for every USD figure in the section: Hyperliquid's TAO mark (hub-marks-v5, the TAO price chart's
 * "Now"; page.tsx passes it only while the marks are fresh), or otherwise the chain's own oracle, labelled as such. */
export function taoUsdFor(hlTaoMark: number | null, oracle: BittensorNetwork["oracleTaoUsd"]): { usd: number; source: "hyperliquid" | "oracle" } | null {
  if (typeof hlTaoMark === "number" && hlTaoMark > 0) return { usd: hlTaoMark, source: "hyperliquid" };
  if (oracle && oracle.usd > 0) return { usd: oracle.usd, source: "oracle" };
  return null;
}
