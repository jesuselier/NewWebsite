// Bittensor hub transforms: from the chain's decoded values (lib/hub/chain.ts) to the small, JSON-safe numbers the hub
// shows. Units, prices, emission shares, protection, the deregistration line and the halving projection are all defined
// here, once, after DATA.md section 5 (read on chain, spec 497, Dec 2, 2026). Anything that does not look like the
// layout we know throws BadData, so the panel says "Unavailable" instead of showing a guess.
// Pure: type-only imports (the tests load it with Node's type stripping).
import type { BittensorData, BittensorNetIssuance, BittensorNetwork, SubnetRow } from "./types";

/** 1 TAO = 1e9 rao; alpha amounts use the same 1e9 base unit. */
export const RAO = 1e9;
export const BLOCK_SECONDS = 12;
export const BLOCKS_PER_DAY = 7200;
/** Our threshold for the "Thin pool" flag (footnoted on the page). */
export const THIN_POOL_TAO = 1000;
export const SUPPLY_CAP = 21_000_000;
/** How many subnets the deregistration watch lists, and how many carry the "Dereg line" flag. */
export const DEREG_WATCH = 5;
export const NAME_MAX = 40;
/** The chain's TAO/USD oracle is only used (as a fallback) when it was fed within the last hour. */
export const ORACLE_MAX_AGE_BLOCKS = 300;

/** Decoded per-subnet storage, keyed by netuid (absent keys hold the storage item's default from the metadata). */
export type RawSubnetMaps = Map<number, { excessTao: unknown; firstEmissionBlock: unknown; emissionEnabled: unknown }>;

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
  registrationQueue: unknown;
  taoUsd: unknown;
  perSubnet: RawSubnetMaps;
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

/** u64 storage value (little endian hex) to a bigint: "0x00e1f50500000000" -> 100000000. */
export function u64le(hex: unknown, what: string): bigint {
  if (typeof hex !== "string" || !/^0x[0-9a-f]{16}$/i.test(hex)) throw new BadData(`${what} is not a u64`);
  let be = "";
  for (let i = 16; i > 0; i -= 2) be += hex.slice(i, i + 2);
  return BigInt(`0x${be}`);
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

/**
 * The next halving: emission halves each time TAO issued crosses 21M x (1 - 2^-(k+1)): 10.5M (passed Dec 2025), then
 * 15.75M, 18.375M and so on.
 */
export function nextHalving(issued: number): { threshold: number; toGo: number } {
  let k = 0;
  while (k < 64 && SUPPLY_CAP * (1 - 2 ** -(k + 1)) <= issued) k++;
  const threshold = SUPPLY_CAP * (1 - 2 ** -(k + 1));
  return { threshold, toGo: threshold - issued };
}

/** When TAO issued would reach the threshold at a steady daily rate: a projection, not a date set by the chain. */
export function halvingProjection(toGo: number, perDay: number | null | undefined, fromMs: number): number | null {
  if (!(typeof perDay === "number" && perDay > 0) || !(toGo >= 0) || !Number.isFinite(fromMs)) return null;
  return fromMs + (toGo / perDay) * 86_400_000;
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
  const taoIssued = fromRao(raw.totalIssuance, "TotalIssuance");
  const blockEmissionTao = fromRao(raw.blockEmission, "get_block_emission");
  if (!(immunityBlocks > 0) || !(subnetLimit > 0)) throw new BadData("immunity period or subnet limit is zero");
  if (!(taoIssued > 0 && taoIssued < SUPPLY_CAP)) throw new BadData("TAO issued is out of range");
  if (!(blockEmissionTao > 0 && blockEmissionTao <= 1)) throw new BadData("block emission is out of range");

  let root: { tao_in?: unknown } | null = null;
  const rows: Working[] = [];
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
    const identity = d.subnet_identity as { subnet_name?: unknown } | undefined | null;
    const name = cleanName(chainText(identity?.subnet_name) || chainText(d.subnet_name)) || `SN${n}`;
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
      emissionOn: maps ? maps.emissionEnabled !== false : true,
      deregRank: null,
      thinPool: poolTao < THIN_POOL_TAO,
      emaBits,
    });
  }
  if (!root) throw new BadData("root (netuid 0) is missing");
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
  const registrationQueue = listLength(raw.registrationQueue);
  const { threshold, toGo } = nextHalving(taoIssued);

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
    taoIssued,
    blockEmissionTao,
    emissionPerDayTao: blockEmissionTao * BLOCKS_PER_DAY,
    nextHalvingAt: threshold,
    taoToNextHalving: toGo,
    rootStakeTao: fromRao(root.tao_in, "root tao_in"),
    subnetPoolsTao: rows.reduce((s, r) => s + r.poolTao, 0),
    paidToSubnetsPerBlockTao: paid,
    subnetsUsed: rows.length,
    subnetLimit,
    cleanupQueue,
    registrationQueue,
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
  return { data: { network, subnets }, asOf };
}

/** Net issuance over 7,200 blocks from two TotalIssuance reads (archive node): TAO a day after recycling. */
export function buildNetIssuance(raw: { block: number; issuedRao: unknown; earlierBlock: number; earlierIssuedRao: unknown }): BittensorNetIssuance {
  const now = u64le(raw.issuedRao, "TotalIssuance now");
  const then = u64le(raw.earlierIssuedRao, "TotalIssuance a day ago");
  const blocks = raw.block - raw.earlierBlock;
  if (!(blocks > 0)) throw new BadData("bad block window");
  const perDay = (Number(now - then) / RAO) * (BLOCKS_PER_DAY / blocks);
  // At most 1 TAO a block can ever be issued, so more than 7,200 a day (or a negative day) is not a real reading.
  if (!(perDay > 0 && perDay <= BLOCKS_PER_DAY)) throw new BadData("net issuance is out of range");
  return { netPerDayTao: perDay, block: raw.block };
}

/** The TAO/USD price for every USD figure in the section: Hyperliquid's TAO mark (the same price the Market pulse
 * shows; page.tsx passes it only while the pulse is fresh), or otherwise the chain's own oracle, labelled as such. */
export function taoUsdFor(hlTaoMark: number | null, oracle: BittensorNetwork["oracleTaoUsd"]): { usd: number; source: "hyperliquid" | "oracle" } | null {
  if (typeof hlTaoMark === "number" && hlTaoMark > 0) return { usd: hlTaoMark, source: "hyperliquid" };
  if (oracle && oracle.usd > 0) return { usd: oracle.usd, source: "oracle" };
  return null;
}
