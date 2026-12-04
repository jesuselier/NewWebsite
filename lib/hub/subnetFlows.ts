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

/** The per-subnet storage items read at the archive head (one state_queryStorageAt with the 1H, 4H and 1D price calls). */
export const FLOW_HEAD_ITEMS = [
  "SubnetVolume",
  "RootProp",
  "FirstEmissionBlockNumber",
  "SubtokenEnabled",
  "NetworkRegistrationAllowed",
  "NetworkRegisteredAt",
] as const;
/** The item read at the 1D anchor. */
export const FLOW_ANCHOR_ITEMS = ["SubnetVolume"] as const;

export type FlowHeadItem = (typeof FLOW_HEAD_ITEMS)[number];

/** Decoded storage per item and netuid, as the reader returns it (an absent key holds the item's default). */
export type RawMaps = Record<string, [netuid: number, value: unknown][]>;

/**
 * What the reader hands back for these columns: the registered netuids at the head (SubtensorModule.NetworksAdded) and
 * the decoded storage at the head and at the 1D anchor; a part that did not load is null.
 */
export type RawFlows = { netuids: number[] | null; head: RawMaps | null; anchor: RawMaps | null };

/**
 * What the 5-minute cache entry holds (SubnetRecent.flows, hub-bt-recent-v2): the block the values are read at (the
 * archive head, the same as the 1H, 4H and 1D prices), the 24-hour window's start (the 1D anchor; null when it did not
 * load or its time is off), and per subnet (netuid ascending, root left out) the TAO swapped in that window and the
 * root proportion, each null for n/a. About 5 KB.
 */
export type SubnetFlows = {
  head: number;
  from: { block: number; ts: number } | null;
  rows: [netuid: number, vol24hTao: number | null, rootProp: number | null][];
};

/** One subnet's three cells: TAO, a fraction, a fraction; null reads n/a. */
export type FlowCells = { vol24hTao: number | null; volCap: number | null; rootProp: number | null };

const RAO = 1e9;
const FRAC_32 = 2 ** 32;
const NONE: FlowCells = { vol24hTao: null, volCap: null, rootProp: null };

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

function byNetuid(maps: RawMaps | null, item: string): Map<number, unknown> | null {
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
 * Checks the reader's answer and keeps what the screener shows. `head` is the archive head the maps were read at;
 * `from` the 1D anchor when buildRecent accepted its time (else null, and every volume reads n/a). Null when the head's
 * maps did not load; BadData when they do not look like the layout above.
 */
export function buildFlows(raw: RawFlows | null | undefined, head: number, from: { block: number; ts: number } | null): SubnetFlows | null {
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
  const rows: SubnetFlows["rows"] = [];
  for (const n of raw.netuids) {
    if (!Number.isInteger(n) || n < 0 || n > 65535) throw new BadData("a netuid is not a u16");
    if (seen.has(n)) throw new BadData(`SN${n} is listed twice`);
    seen.add(n);
    if (n === 0) continue;
    const r = big(reg.get(n));
    const registeredAt = r !== null && r <= BigInt(head) ? Number(r) : null;
    const v24 = then && from && then.has(n) ? volumeBetween(then.get(n), vol.get(n), registeredAt, from.block) : null;
    const rp = registeredAt !== null && emitsTo(first.get(n), subtoken.get(n), allowed.get(n)) ? rootPropOf(prop.get(n)) : null;
    rows.push([n, v24, rp]);
  }
  if (!rows.length) throw new BadData("no subnets");
  rows.sort((a, b) => a[0] - b[0]);
  return { head, from, rows };
}

/**
 * The screener's three cells for one subnet: Vol (24h) in TAO, Vol/Cap (that volume over the snapshot's market cap in
 * TAO, a fraction) and Root Prop (a fraction). `registeredAt` is the snapshot's registration block (null: unknown): a
 * subnet registered after the archive head reads n/a everywhere (the netuid's flows belong to the subnet before it),
 * one registered after the 1D anchor has no 24h volume. Never a guess: anything missing is null (n/a).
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
  return { vol24hTao: vol, volCap: vol !== null && cap !== null ? vol / cap : null, rootProp: row[2] };
}
