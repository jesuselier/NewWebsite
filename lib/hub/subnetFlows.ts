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
// within 0.00003 TAO. Each read checks it again for every subnet older than the window (FLOW_CHECK_RAO), subnet by
// subnet (Dec 16, 2026): a subnet whose pool misses is left out of that window on its own (listed in `leftOut`, named in
// Stake flow's and the screener's How to read this, its cells empty), and every other subnet's flow stands. Until Dec
// 16 one miss hid the window for every subnet; since shorting went live (block 9,729,691, runtime 506 and 507) every
// subnet with a short opened, closed or expired in the window misses, because the Lending pallet swaps through the pool
// and books neither counter (subtensor v507 staking/lending.rs and pallets/lending: no record_* call), so 1D and 7D read
// n/a everywhere (14 subnets on Dec 16, 2026, SN28 by 64.83 TAO). Shorts are not stake (the lift is a loan of pool
// liquidity), so they are never added to a flow; and no storage item holds their pool effect exactly (author fees,
// squeeze burns and round trips inside a window leave no trace in Lending's books), so a shorted subnet is left out,
// never adjusted. A counter the runtime starts to reset (get_ema_flow calls reset_tao_outflow every block; unused today)
// makes every subnet miss, so no flow is ever wrong. Root is left out (its pool grows by root claims booked on neither
// counter). Not an emission input: the chain pays emission by EMA price, not by flow.

/** The three counters behind the flows and their check, read at the head and at the start of each window. */
const TAO_FLOW_ITEMS = ["SubnetTaoFlow", "SubnetProtocolFlow", "SubnetTAO"] as const;

/** The per-subnet storage items read at the archive head (one state_queryStorageAt with the 1H, 4H and 1D price calls). */
export const FLOW_HEAD_ITEMS = [
  "SubnetVolume",
  "RootProp",
  "FirstEmissionBlockNumber",
  "SubtokenEnabled",
  "NetworkRegistrationAllowed",
  "NetworkRegisteredAt",
  ...TAO_FLOW_ITEMS,
] as const;
/** The items read at the 1D anchor. */
export const FLOW_ANCHOR_ITEMS = ["SubnetVolume", ...TAO_FLOW_ITEMS] as const;
/** The items read at the 7-day window's start (the detail's Flow 7D; no price is read there). */
export const FLOW_WEEK_ITEMS = TAO_FLOW_ITEMS;

export type FlowHeadItem = (typeof FLOW_HEAD_ITEMS)[number];

/** Decoded storage per item and netuid, as the reader returns it (an absent key holds the item's default). */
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
 * when its pool missed its counters by more than FLOW_CHECK_RAO over the window (left out of that window: an empty
 * cell, never n/a); null when there is no reading.
 */
export type FlowValue = number | "new" | "out" | null;

/**
 * What the 10-minute cache entry holds (SubnetRecent.flows, hub-bt-recent-v5): the block the values are read at (the
 * archive head, the same as the 1H, 4H and 1D prices), the 24-hour window's start (the 1D anchor; null when it did not
 * load or its time is off), the 7-day window's start (the same rules), whether each window has flows to show (at least
 * one subnet read at both ends passed the pool check; false: that window's flows are all null and the screener hides
 * them), and per subnet (netuid ascending, root left out) the TAO swapped in 24 hours, the root proportion, and the TAO
 * flow over 1D and 7D, each null for n/a or a subnet left out, (v4, Dec 14, 2026) each window's chain flow and root
 * change (sums) and (v5, Dec 16, 2026) each window's subnets left out by the pool check. About 8 KB.
 */
export type SubnetFlows = {
  head: number;
  from: { block: number; ts: number } | null;
  week: { block: number; ts: number } | null;
  flowOk: Record<FlowWindow, boolean>;
  rows: [netuid: number, vol24hTao: number | null, rootProp: number | null, flow1d: number | null, flow7d: number | null][];
  /** Per window that was checked (Stake flow): chain flow over the subnets that passed and root's pool change. */
  sums?: Record<FlowWindow, WindowSums | null>;
  /**
   * Per window (v5): the netuids whose pool missed their counters by more than FLOW_CHECK_RAO, ascending. Each is left
   * out of that window on its own (its flow null, out of every sum); empty when every subnet passed or the window was
   * not checked.
   */
  leftOut: Record<FlowWindow, number[]>;
};

/**
 * A window's two network sums for Stake flow (Dec 14, 2026, PLAN 3.7), from the counters the read already has (no new
 * POST): the chain's own flow, SubnetProtocolFlow's change summed over the same subnets as the window's flows, and
 * root's pool, SubnetTAO[0] at the head minus at the window's start (null when either reading is missing). TAO.
 */
export type WindowSums = { protoTao: number; rootDeltaTao: number | null };

/** One subnet's cells: TAO, a fraction, a fraction, and the two flows; null reads n/a. */
export type FlowCells = { vol24hTao: number | null; volCap: number | null; rootProp: number | null; flow1d: FlowValue; flow7d: FlowValue };

const RAO = 1e9;
const FRAC_32 = 2 ** 32;
const NONE: FlowCells = { vol24hTao: null, volCap: null, rootProp: null, flow1d: null, flow7d: null };
/** The pool check's tolerance: 0.05 TAO (rounding moves a subnet by at most 0.011 TAO over 30 days). */
export const FLOW_CHECK_RAO = BigInt(50_000_000);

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
 * i64; SubnetTAO, u64; rao). `miss` is the pool's change minus the two counters' changes, in rao, absolute (0 when the
 * books balance). Null when a reading is missing.
 */
export function flowBetween(then: { flow: unknown; proto: unknown; tao: unknown }, now: { flow: unknown; proto: unknown; tao: unknown }): { tao: number; miss: bigint } | null {
  const f0 = signedBig(then.flow);
  const f1 = signedBig(now.flow);
  const p0 = signedBig(then.proto);
  const p1 = signedBig(now.proto);
  const t0 = big(then.tao);
  const t1 = big(now.tao);
  if (f0 === null || f1 === null || p0 === null || p1 === null || t0 === null || t1 === null) return null;
  const flow = f1 - f0;
  const gap = t1 - t0 - (flow + (p1 - p0));
  return { tao: Number(flow) / RAO, miss: gap < BigInt(0) ? -gap : gap };
}

/** One window after the pool check: the flows of the subnets that passed, by netuid, and the netuids left out. */
export type WindowCheck = { flows: Map<number, number>; leftOut: number[] };

/**
 * One window's pool check, subnet by subnet, or null when the window cannot be checked at all (no start block, or a
 * map missing at either end). Every subnet registered at or before the window's start (by the head's
 * NetworkRegisteredAt) and read at both ends is checked: its pool must agree with its two counters within
 * FLOW_CHECK_RAO. One that does is in `flows`; one that does not is left out on its own (`leftOut`, logged with its
 * miss), and the others stand. A subnet registered after the start, or with a missing reading, is in neither (the
 * screener shows "new" or n/a).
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
  const flows = new Map<number, number>();
  const leftOut: number[] = [];
  const missed: string[] = [];
  for (const n of [...netuids].sort((a, b) => a - b)) {
    if (n === 0) continue;
    const r = big(reg.get(n));
    if (r === null || r > BigInt(headBlock) || r > BigInt(start.block)) continue;
    if (![f0, p0, t0, f1, p1, t1].every((m) => m.has(n))) continue;
    const got = flowBetween({ flow: f0.get(n), proto: p0.get(n), tao: t0.get(n) }, { flow: f1.get(n), proto: p1.get(n), tao: t1.get(n) });
    if (!got) continue;
    if (got.miss > FLOW_CHECK_RAO) {
      leftOut.push(n);
      missed.push(`SN${n} ${Number(got.miss) / RAO}`);
      continue;
    }
    flows.set(n, got.tao);
  }
  if (missed.length) console.warn(`[hub] bt flows: ${missed.length} of ${missed.length + flows.size} subnets missed their pools by more than 0.05 TAO over ${label}, each left out of that window: ${missed.join(", ")} TAO`);
  return { flows, leftOut };
}

/** A window's chain flow over the subnets that have a flow in it, and root's pool change (WindowSums). */
export function windowSums(head: RawMaps, then: RawMaps | null | undefined, flows: Map<number, number>): WindowSums {
  const [p1, t1] = ["SubnetProtocolFlow", "SubnetTAO"].map((item) => byNetuid(head, item));
  const [p0, t0] = ["SubnetProtocolFlow", "SubnetTAO"].map((item) => byNetuid(then, item));
  let proto = BigInt(0);
  for (const n of flows.keys()) {
    const a = p0 ? signedBig(p0.get(n)) : null;
    const b = p1 ? signedBig(p1.get(n)) : null;
    if (a !== null && b !== null) proto += b - a;
  }
  const r0 = t0 ? big(t0.get(0)) : null;
  const r1 = t1 ? big(t1.get(0)) : null;
  return { protoTao: Number(proto) / RAO, rootDeltaTao: r0 !== null && r1 !== null ? Number(r1 - r0) / RAO : null };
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
  const rows: SubnetFlows["rows"] = [];
  for (const n of raw.netuids) {
    if (n === 0) continue;
    const r = big(reg.get(n));
    const registeredAt = r !== null && r <= BigInt(head) ? Number(r) : null;
    const v24 = then && from && then.has(n) ? volumeBetween(then.get(n), vol.get(n), registeredAt, from.block) : null;
    const rp = registeredAt !== null && emitsTo(first.get(n), subtoken.get(n), allowed.get(n)) ? rootPropOf(prop.get(n)) : null;
    rows.push([n, v24, rp, d1 ? (d1.flows.get(n) ?? null) : null, w1 ? (w1.flows.get(n) ?? null) : null]);
  }
  if (!rows.length) throw new BadData("no subnets");
  rows.sort((a, b) => a[0] - b[0]);
  // a window with flows to show: at least one subnet passed (the others are left out one by one); Root TAO and the
  // chain flow come with every window that was checked
  const sums = { d1: d1 ? windowSums(raw.head, raw.anchor, d1.flows) : null, w1: w1 ? windowSums(raw.head, raw.week, w1.flows) : null };
  return {
    head,
    from,
    week: w1 ? week : null,
    flowOk: { d1: !!d1 && d1.flows.size > 0, w1: !!w1 && w1.flows.size > 0 },
    rows,
    sums,
    leftOut: { d1: d1 ? d1.leftOut : [], w1: w1 ? w1.leftOut : [] },
  };
}

/** Whether a window's flows can be shown: read, at least one subnet's pool check passed, with a start block. */
export function flowsOn(flows: SubnetFlows | null | undefined, win: FlowWindow): boolean {
  if (!flows || !flows.flowOk || !flows.flowOk[win]) return false;
  return win === "d1" ? !!flows.from : !!flows.week;
}

/** The netuids a window left out by the pool check (ascending; none for an entry without the list). */
export function leftOutOf(flows: SubnetFlows | null | undefined, win: FlowWindow): number[] {
  const list = flows && flows.leftOut ? flows.leftOut[win] : undefined;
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
