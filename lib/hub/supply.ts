// Supply and halving, and Stake flow's 30D and 90D (Dec 14, 2026, PLAN 3.4 and 3.7, addendum "From P2" and "From P3"):
// one archive entry per day block (hub-bt-net-day-v1, lib/hub/sources-net.ts), read once and kept for good, holding the
// network keys (Timestamp.Now, TotalIssuance, TotalStake, SubnetTAO[0], BetaIndexSnapshot, System.LastRuntimeUpgrade)
// and, from FLOW_FROM_BLOCK on, every netuid's SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO and NetworkRegisteredAt
// (netuids 0 to NET_NETUID_MAX). Which blocks: the hub's own day-block convention (lib/hub/btHistory.ts historyBlocks):
// the 30D anchor is exactly H - 216,000, with H the snapshot's block (hub-bittensor-v3), and the day blocks are the
// multiples of 7,200 strictly after the anchor (Net issued 30D, the Basket index 30D and root's share 30 days back count
// from the first); Stake flow's 30D and 90D are the 30 and 90 day pairs (31 and 91 day blocks) ending at the newest day
// block (fix round, Dec 14, 2026: the day blocks after the anchor are 29 or 30 pairs, so "30D" summed 29 days); plus
// the supply line's monthly blocks (every multiple of 216,000) that the committed seed does not hold.
//
// The supply line (Dec 15, 2026, Jesus: "supply and halving is cut off, I'd like it to be a full steady line"): its
// points that never change are a committed seed (lib/hub/supplySeed.ts, scripts/build-supply-seed.mjs): Finney
// genesis (block 1, Mar 20, 2023), every multiple of 216,000 to SEED_LAST_MONTHLY, and the three single-block steps in
// TotalIssuance that are not emission (SUPPLY_STEPS), so the line is whole from the first render after any deploy or
// cache eviction and a cold fill reads only the moving day blocks. A monthly block after the seed is read from the
// archive like a day block (one new a month); a runtime entry wins over the seed on the same block.
//
// The day pairs (two consecutive day blocks) give the daily stake flow: a netuid 1 to 160 counts in a pair only when
// NetworkRegisteredAt has a value at both blocks and it is the same value, and its pool is checked against the two
// counters (lib/hub/subnetFlows.ts flowBetween, FLOW_CHECK_RAO): a day where more netuids miss than agree is a gap (a
// runtime change, never shown as flow). In a day that stands, a netuid that misses still counts when its miss is at
// most FLOW_OFF_PCT of its flow that day (`off`, named in How; Dec 16, 2026: shorts move a pool on neither counter,
// subnetFlows.ts), else it is left out of that day (`failed`, named in How). Since the third fix round (Dec 16, 2026)
// the day blocks from SHORTS_FROM_BLOCK on hold the Lending books (hub-bt-net-day-v2; the blocks before keep v1, never
// read again), and a day pair applies 1D and 7D's own rule (subnetFlows.ts classifyMiss, flowGuard): a subnet with a
// position open at either day block counts whatever its miss (SN28's -800 τ day had been left out over a 64.8 τ miss
// that was its shorts' lift and sale), a subnet without one when its miss is at most 1 τ or 1% of its flow, and the
// day stands when the subnets with no position (and those whose miss the short books explain) mostly balance. Since
// runtime 508's pool tax (Dec 17, 2026, from block 9,737,501; subnetFlows.ts POOL_TAX_RATES) a day pair adds each pool's
// modelled tax back before that check, by the schedule (a day block holds no rate). Root (netuid
// 0) is apart: its pool also grows by root claims booked on neither counter, and a day where that unbooked growth
// passes ROOT_GAP_TAO (Sep 15 to 16, 2026: 172,163.8 TAO, a runtime reconciliation) is a gap on root's line, and the
// window's Root TAO leaves that day out by the same rule (integration fixes, Dec 15, 2026: the 90D tile had counted
// it, +363,102 TAO where the line and How left it out; +195,082 TAO without it). The flow counters were per-block counters reset every block until Jun 30, 2026: nothing before FLOWS_FROM_TS is ever
// charted.
//
// Pure: data in, plain values out (rao as decimal strings in the entries, bigint sums, TAO numbers at the end); run-time
// imports only from the hub's pure modules, by .ts path.
import { FIRST_HALVING, SUPPLY_CAP } from "./bittensor.ts";
import { BLOCKS_30D, BLOCKS_PER_DAY } from "./btHistory.ts";
import { SHORTS_FROM_BLOCK, classifyMiss, flowBetween, flowGuard, poolTaxRao, scheduleTax, shortsExplain, type WindowTaxSum } from "./subnetFlows.ts";
import { SEED_LAST_MONTHLY, SUPPLY_SEED } from "./supplySeed.ts";
import type { RawNetAt } from "./bittensorReader";

/** Stake flow's windows: this many day pairs, ending at the newest day block (31 and 91 day blocks). */
export const FLOW_PAIRS = { "30D": 30, "90D": 90 } as const;
/** The supply line's step: one point every 216,000 blocks (30 days at 12 s), from MONTHLY_FROM. */
export const MONTH_BLOCKS = BLOCKS_30D;
/** The first monthly block, Apr 19, 2023 (the line starts at Finney genesis, GENESIS_BLOCK, a month before). */
export const MONTHLY_FROM = MONTH_BLOCKS;
/** The line's first point: Finney's block 1, Mar 20, 2023 (block 0 has no block time; its TotalIssuance is block 1's). */
export const GENESIS_BLOCK = 1;
/**
 * The single-block steps in TotalIssuance that are not emission (design-lab/landing/HUB-NOTES.md, Dec 15, 2026), each
 * the last block of the old runtime and the first of the new, both in the seed: Apr 29, 2024, runtime 146 reset the
 * counter to balances plus stake plus subnet locks (migration5_total_issuance: before it, staking and unstaking moved
 * the counter); Jul 7, 2025, runtime 290 counted it again (migrate_init_total_issuance); Sep 15, 2026, runtime 459
 * minted TAO into root's pool (migrate_fix_root_pot_shortfall). Not the only steps (review, Dec 15, 2026): from mid 2024
 * into 2026 the runtime ran migrate_init_total_issuance at every upgrade (subtensor's runtime Migrations: "so every
 * runtime upgrade tiny rounding errors ... are cleaned up"), so each upgrade recounted TotalIssuance; the archive shows
 * about +27,700 τ at runtime 297 to 298 and +58,400 τ at 298 to 301 (Aug 2025). Those are not marked (How says so).
 */
export const SUPPLY_STEPS: readonly { before: number; after: number; kind: "recount" | "root mint" }[] = [
  { before: 2_848_978, after: 2_848_979, kind: "recount" },
  { before: 5_947_548, after: 5_947_549, kind: "recount" },
  { before: 9_075_798, after: 9_075_799, kind: "root mint" },
];
/** The newest block asked for is at least this far behind H (lib/hub/chain.ts HEAD_MARGIN: the archive may lag the tip). */
export const NET_MARGIN = 20;
/** The netuids whose per-subnet keys a day block reads (probe P3: 0 to 160, 649 keys in one call). */
export const NET_NETUID_MAX = 160;
export const NET_NETUIDS: readonly number[] = Array.from({ length: NET_NETUID_MAX + 1 }, (_, n) => n);
/**
 * Blocks from here on read the per-subnet keys too; older ones (monthly blocks only) read the network keys. Fixed, so
 * an entry is decided by its block alone and never read twice: the first block of the 90 day pairs at build (Sep 15,
 * 2026, block 9,072,000), well after the flow counters became cumulative (Jun 30, 2026).
 */
export const FLOW_FROM_BLOCK = 9_072_000;
/** SubnetTaoFlow and SubnetProtocolFlow were per-block counters reset every block before this day: never charted. */
export const FLOWS_FROM_TS = Date.UTC(2026, 5, 30);
/** Root's unbooked growth over a day pair above this (TAO) makes that day a gap on root's line (addendum, From P3). */
export const ROOT_GAP_TAO = 10_000;
export const BLOCK_MS = 12_000;
const DAY_MS = 86_400_000;

// Archive pacing for new day-block reads on one server instance (addendum, From P2: the archive's historical-work
// budget is per client, refused after about 21 blocks in a burst, about 6 a minute is safe): at most NET_PASS_BLOCKS
// new reads in any NET_PASS_MS, and none for NET_PAUSE_MS after this instance last saw a -32004 (PLAN 5.3).
export const NET_PASS_BLOCKS = 6;
export const NET_PASS_MS = 60_000;
export const NET_PAUSE_MS = 15 * 60_000;
/**
 * While the newest day blocks are not in (newer than the committed seed and not read yet: the build's prerender reads
 * NET_PASS_BLOCKS at most), 30D and 90D show the newest whole window up to this many day blocks earlier
 * (latestFlowWindow), never a window with a hole. Fix round, Dec 16, 2026: 14, not 7, so a seed up to 20 day blocks
 * behind still gives the first page after a deploy whole (older) windows; tests/hub-bt-netday-seed.test.mjs fails once
 * the committed seed is more than NET_PASS_BLOCKS behind today, so it is refreshed long before that.
 */
export const NET_FALLBACK_DAYS = 14;

/**
 * Whether a new day-block read may start at `now`, and if so takes its place in the pass: `starts` (when this instance
 * started its last reads, oldest first) is changed in place, keeping only the last NET_PASS_MS; `refusedAt` (when this
 * instance last saw a -32004, 0 for never) holds every new read back for NET_PAUSE_MS. A read held back takes no place.
 */
export function takeNetRead(starts: number[], now: number, refusedAt: number): boolean {
  if (refusedAt > 0 && now - refusedAt < NET_PAUSE_MS) return false;
  while (starts.length && now - starts[0] >= NET_PASS_MS) starts.shift();
  if (starts.length >= NET_PASS_BLOCKS) return false;
  starts.push(now);
  return true;
}

/**
 * Which cache entry holds a day block and what its read takes, decided by the block alone (lib/hub/sources-net.ts): the
 * per-subnet keys from FLOW_FROM_BLOCK on, and from SHORTS_FROM_BLOCK on the Lending books too, under
 * hub-bt-net-day-v2 (Dec 16, 2026); the blocks before keep hub-bt-net-day-v1, never read again.
 */
export function netReadOf(block: number): { key: "v1" | "v2"; subnets: boolean; lending: boolean } {
  const lending = block >= SHORTS_FROM_BLOCK;
  return { key: lending ? "v2" : "v1", subnets: block >= FLOW_FROM_BLOCK, lending };
}

/**
 * The plan's blocks in the order a render looks them up (lib/hub/sources-net.ts getBtNet), given the blocks the committed
 * seed holds (`seeded`): the plan's own order (netPlan: newest first), except that the blocks newer than the seed's
 * newest come first, oldest first, so a pass that cannot read them all (NET_PASS_BLOCKS, the build's prerender) leaves
 * only the newest out and the windows a few days earlier whole (latestFlowWindow). `behind`: how many of them there are
 * (0 with no seeded block in the plan: the plan's own order).
 */
export function netLookupOrder(order: readonly number[], seeded: { has(block: number): boolean }): { order: number[]; newest: number; behind: number } {
  const newest = Math.max(0, ...order.filter((b) => seeded.has(b)));
  if (!newest) return { order: [...order], newest: 0, behind: 0 };
  const after = order.filter((b) => b > newest).sort((a, b) => a - b);
  return { order: [...after, ...order.filter((b) => b <= newest)], newest, behind: after.length };
}

/**
 * The day blocks before the 90D window (`f90`) that a window up to NET_FALLBACK_DAYS day blocks earlier needs
 * (latestFlowWindow), only while the window's newest day block is not in `have`: f90[0] less 2 to NET_FALLBACK_DAYS day
 * blocks (f90[0] less one is in the plan), oldest first, leaving out those already in `have`. lib/hub/sources-net.ts adds
 * the ones this instance has (the seed's, or read before), never a lookup or a read for them.
 */
export function fallbackBlocks(f90: readonly number[], have: { has(block: number): boolean }): number[] {
  if (f90.length < 2 || have.has(f90[f90.length - 1])) return [];
  const out: number[] = [];
  for (let k = NET_FALLBACK_DAYS; k >= 2; k--) {
    const b = f90[0] - k * BLOCKS_PER_DAY;
    if (b > 0 && !have.has(b)) out.push(b);
  }
  return out;
}

/**
 * How many of the plan's day blocks are newer than the seed's newest (`newest`, its block and block time) at `now`
 * (ms): the plan at the head estimated at BLOCK_MS a block (blocks run a little slower than that, so the estimate errs
 * high, never low). A build at `now` reads at most NET_PASS_BLOCKS of them in its one pass; tests/hub-bt-netday-seed
 * fails beyond that, so the seed is refreshed (scripts/build-netday-seed.mjs) before a deploy can ship older windows.
 */
export function seedBehindAt(newest: { block: number; ts: number }, now: number): number {
  const head = newest.block + Math.max(0, Math.floor((now - newest.ts) / BLOCK_MS));
  return netPlan(head).order.filter((b) => b > newest.block).length;
}
const RAO = BigInt(1_000_000_000);
const B0 = BigInt(0);
const ROOT_GAP_RAO = BigInt(ROOT_GAP_TAO) * RAO;

/** One netuid at a day block: [netuid, NetworkRegisteredAt (null: no value), SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO], rao. */
export type NetSubnet = [netuid: number, registeredAt: number | null, taoFlow: string, protocolFlow: string, subnetTao: string];
/**
 * One netuid's Lending books at a day block (lib/hub/bittensorReader.ts NET_LENDING_ITEMS): [netuid,
 * SyntheticOutstanding, LongLiftTotal, ShortLiftTotal, ShortProceedsTotal], rao (u64). Only netuids with one above 0.
 */
export type NetLending = [netuid: number, synthetic: string, longLift: string, shortLift: string, proceeds: string];

/**
 * One cached day-block entry (hub-bt-net-day-v1; v2 with `lending`), rao as decimal strings (TotalIssuance is past
 * 2^53). stake, root, beta and spec are null when the chain had no value there (root before dTAO, the basket index
 * before Aug 28, 2026).
 * `subnets` (from FLOW_FROM_BLOCK on): root and every netuid with a NetworkRegisteredAt, netuid ascending.
 */
export type NetDay = {
  block: number;
  ts: number;
  issued: string;
  stake: string | null;
  root: string | null;
  /** BetaIndexSnapshot: stake_level's U64F64 bits and the block the snapshot was taken at. */
  beta: { bits: string; block: number } | null;
  /** System.LastRuntimeUpgrade's spec_version at the block. */
  spec: number | null;
  subnets?: NetSubnet[];
  /**
   * The Lending books (hub-bt-net-day-v2, Dec 16, 2026): present exactly on the blocks from SHORTS_FROM_BLOCK on (an
   * empty list when no subnet has any), netuid ascending; no block before shorting has any (none existed).
   */
  lending?: NetLending[];
};

/**
 * What getBtNet hands the page: the snapshot block the windows count back from, the plan's blocks (netPlan: the panels
 * say how many are in) and every entry filled so far (none on a cold cache: the panels then show what they can).
 */
export type BtNet = {
  head: number;
  /** The day blocks after the 30D anchor (H - 216,000): Net issued 30D, the Basket index 30D and root's share count from the first. */
  d30: number[];
  /** Stake flow's 30D and 90D: 31 and 91 day blocks, the 30 and 90 day pairs ending at the newest day block. */
  f30: number[];
  f90: number[];
  monthly: number[];
  /** The entries filled so far, oldest first. */
  days: NetDay[];
};

class BadData extends Error {
  constructor(message: string) {
    super(`bt net: ${message}`);
    this.name = "BadData";
  }
}

const isBig = (x: unknown): x is bigint => typeof x === "bigint";

/** An unsigned chain integer (bigint, or a safe integer) as a decimal string, or null. */
function uStr(x: unknown): string | null {
  if (isBig(x)) return x >= BigInt(0) ? x.toString() : null;
  if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) return String(x);
  return null;
}

/** A signed chain integer as a decimal string, or null. */
function iStr(x: unknown): string | null {
  if (isBig(x)) return x.toString();
  if (typeof x === "number" && Number.isSafeInteger(x)) return String(x);
  return null;
}

/**
 * Checks one reader answer (lib/hub/bittensorReader.ts readNetAt) and keeps it as an entry. Throws BadData when the time
 * or TotalIssuance is not a real value, or a per-subnet value is not an integer, so nothing wrong is ever cached.
 */
export function netDayOf(raw: RawNetAt): NetDay {
  const ts = isBig(raw.ts) ? Number(raw.ts) : typeof raw.ts === "number" ? raw.ts : NaN;
  if (!(ts > 1.5e12 && ts < 4.1e12)) throw new BadData(`block ${raw.block} has no block time`);
  const issued = uStr(raw.issued);
  if (issued === null || BigInt(issued) <= BigInt(0) || BigInt(issued) > BigInt(SUPPLY_CAP) * RAO) throw new BadData(`block ${raw.block}: TotalIssuance is out of range`);
  const b = raw.beta as { stake_level?: unknown; block?: unknown } | null;
  const bits = b ? uStr(b.stake_level) : null;
  const bBlock = b ? uStr(b.block) : null;
  const spec = raw.spec as { spec_version?: unknown } | null;
  const specVersion = spec && typeof spec.spec_version === "number" && Number.isInteger(spec.spec_version) ? spec.spec_version : null;
  const out: NetDay = {
    block: raw.block,
    ts,
    issued,
    stake: uStr(raw.stake),
    root: uStr(raw.root),
    beta: bits !== null && bBlock !== null ? { bits, block: Number(bBlock) } : null,
    spec: specVersion,
  };
  if (raw.subnets) {
    const rows: NetSubnet[] = [];
    for (const [n, reg, flow, proto, tao] of raw.subnets) {
      const r = reg === null || reg === undefined ? null : uStr(reg);
      if (reg !== null && reg !== undefined && r === null) throw new BadData(`block ${raw.block}: NetworkRegisteredAt[${n}] is not a block`);
      const f = iStr(flow);
      const p = iStr(proto);
      const t = uStr(tao);
      if (f === null || p === null || t === null) throw new BadData(`block ${raw.block}: SN${n}'s counters are not integers`);
      // root always (it has no NetworkRegisteredAt), every other netuid only while a subnet holds it
      if (n === 0 || r !== null) rows.push([n, r === null ? null : Number(r), f, p, t]);
    }
    out.subnets = rows.sort((a, c) => a[0] - c[0]);
  }
  if (raw.lending) {
    const rows: NetLending[] = [];
    for (const [n, ...v] of raw.lending) {
      const u = v.map(uStr);
      if (u.some((x) => x === null)) throw new BadData(`block ${raw.block}: SN${n}'s Lending books are not amounts`);
      const [syn, longLift, shortLift, proceeds] = u as string[];
      if (u.some((x) => BigInt(x as string) > B0)) rows.push([n, syn, longLift, shortLift, proceeds]);
    }
    out.lending = rows.sort((a, c) => a[0] - c[0]);
  }
  const problem = netDayProblem(out);
  if (problem) throw new BadData(`block ${raw.block}: ${problem}`);
  return out;
}

const DEC = /^(?:0|[1-9]\d*)$/;
const SIGNED = /^(?:0|-?[1-9]\d*)$/;
const isU = (x: unknown): x is string => typeof x === "string" && DEC.test(x) && x.length <= 39;
const isI = (x: unknown): x is string => typeof x === "string" && SIGNED.test(x) && x.length <= 40;
const isNetuid = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 65535;

/**
 * Whether `d` is a whole day-block entry, as netDayOf makes them (the committed seed's entries are checked with it before
 * use, lib/hub/sources-net.ts): a block and block time, TotalIssuance in range, the optional network values in their shape,
 * the per-subnet rows (from FLOW_FROM_BLOCK on only; root among them, netuid ascending), and with them the Lending books,
 * exactly from SHORTS_FROM_BLOCK on (Dec 16, 2026: a day pair after shorting is counted by them; one without would be
 * counted by the books-free rule, wrongly). Never throws.
 */
export function checkNetDay(d: unknown): d is NetDay {
  return netDayProblem(d) === null;
}

/** What is wrong with a day-block entry (checkNetDay), or null. */
export function netDayProblem(d: unknown): string | null {
  if (!d || typeof d !== "object") return "not an object";
  const x = d as Record<string, unknown>;
  const block = x.block;
  if (!Number.isSafeInteger(block) || (block as number) < 0) return "no block";
  const ts = x.ts;
  if (typeof ts !== "number" || !(ts > 1.5e12 && ts < 4.1e12)) return "no block time";
  if (!isU(x.issued) || BigInt(x.issued) <= B0 || BigInt(x.issued) > BigInt(SUPPLY_CAP) * RAO) return "TotalIssuance out of range";
  if ((x.stake !== null && !isU(x.stake)) || (x.root !== null && !isU(x.root))) return "TotalStake or root's pool not an amount";
  const beta = x.beta as { bits?: unknown; block?: unknown } | null;
  if (beta !== null && (typeof beta !== "object" || !isU(beta.bits) || !Number.isSafeInteger(beta.block))) return "BetaIndexSnapshot not in shape";
  if (x.spec !== null && !Number.isInteger(x.spec)) return "runtime not a number";
  const b = block as number;
  // the per-subnet rows: from FLOW_FROM_BLOCK on, when read (a read of the network keys alone has none)
  if (x.subnets !== undefined) {
    const rows = x.subnets;
    if (b < FLOW_FROM_BLOCK) return "per-subnet rows before FLOW_FROM_BLOCK";
    if (!Array.isArray(rows) || !rows.some((r) => Array.isArray(r) && r[0] === 0)) return "no per-subnet rows with root";
    let prev = -1;
    for (const r of rows) {
      if (!Array.isArray(r) || r.length !== 5 || !isNetuid(r[0]) || r[0] <= prev) return "a per-subnet row out of order";
      prev = r[0];
      if ((r[1] !== null && !Number.isSafeInteger(r[1])) || (r[0] !== 0 && r[1] === null)) return `SN${r[0]}: no registration`;
      if (!isI(r[2]) || !isI(r[3]) || !isU(r[4])) return `SN${r[0]}: a counter not an integer`;
    }
  }
  // the Lending books: exactly with the per-subnet rows from SHORTS_FROM_BLOCK on
  if (x.subnets !== undefined && b >= SHORTS_FROM_BLOCK) {
    const rows = x.lending;
    if (!Array.isArray(rows)) return "no Lending books after shorting";
    let prev = -1;
    for (const r of rows) {
      if (!Array.isArray(r) || r.length !== 5 || !isNetuid(r[0]) || r[0] <= prev) return "a Lending row out of order";
      prev = r[0];
      if (!r.slice(1).every(isU) || r.slice(1).every((v) => v === "0")) return `SN${r[0]}: Lending books not amounts`;
    }
  } else if (x.lending !== undefined) return "Lending books before shorting or without the per-subnet rows";
  return null;
}

/**
 * The committed seed's entries (lib/hub/netDaySeed.ts NET_DAY_SEED: one JSON NetDay a line with its block hash and read
 * time), each checked by checkNetDay; one that does not parse or check is dropped (and counted), never mended: the hub
 * reads that block from the archive instead.
 */
export function parseNetDaySeed(lines: readonly string[]): { days: NetDay[]; dropped: number } {
  const days: NetDay[] = [];
  let dropped = 0;
  for (const line of lines) {
    try {
      const { hash, read, ...day } = JSON.parse(line) as NetDay & { hash?: unknown; read?: unknown };
      // a seeded day block from FLOW_FROM_BLOCK on holds its per-subnet rows (Stake flow's), else it is no use
      const whole = day.block < FLOW_FROM_BLOCK || Array.isArray(day.subnets);
      if (typeof hash === "string" && /^0x[0-9a-f]{64}$/.test(hash) && typeof read === "string" && whole && checkNetDay(day)) days.push(day);
      else dropped++;
    } catch {
      dropped++;
    }
  }
  return { days: days.sort((a, b) => a.block - b.block), dropped };
}

/** An entry a day pair may use: per-subnet values after FLOWS_FROM_TS, and from SHORTS_FROM_BLOCK on, the Lending books. */
function pairable(d: NetDay | undefined): d is NetDay & { subnets: NetSubnet[] } {
  return !!d && !!d.subnets && d.ts >= FLOWS_FROM_TS && (d.block < SHORTS_FROM_BLOCK || Array.isArray(d.lending));
}

/** The multiples of 7,200 strictly after `anchor`, up to `top` (lib/hub/btHistory.ts historyBlocks' rule). */
export function dayBlocksAfter(anchor: number, top: number): number[] {
  const out: number[] = [];
  for (let b = (Math.floor(anchor / BLOCKS_PER_DAY) + 1) * BLOCKS_PER_DAY; b <= top; b += BLOCKS_PER_DAY) out.push(b);
  return out;
}

/** The `pairs` day pairs ending at the newest day block at least NET_MARGIN behind `head`: pairs + 1 day blocks, oldest first. */
export function flowBlocks(head: number, pairs: number): number[] {
  const last = Math.floor((head - NET_MARGIN) / BLOCKS_PER_DAY) * BLOCKS_PER_DAY;
  return Array.from({ length: pairs + 1 }, (_, i) => last - (pairs - i) * BLOCKS_PER_DAY).filter((b) => b > 0);
}

/** The same window one day block earlier (shown while the newest day block is not read yet). */
export function windowBefore(blocks: number[]): number[] {
  return blocks.length ? [blocks[0] - BLOCKS_PER_DAY, ...blocks.slice(0, -1)] : [];
}

/**
 * The blocks for snapshot block `head`: the 30D anchor's day blocks, Stake flow's 30D and 90D windows (oldest first),
 * the supply line's monthly blocks (every multiple of 216,000 from MONTHLY_FROM), and `order`, every block to read
 * once in the order a cold fill reads them: the first 30D day block first (Net issued 30D, the Basket index 30D and
 * root's share 30 days back count from it), then the 30D window newest first, the monthly blocks the seed does not hold
 * newest first (one new a month), the rest of the 90D window newest first, and last the day block before the 90D
 * window (its window one day earlier, kept while the newest day block waits for the archive; from FLOW_FROM_BLOCK on,
 * so it was read the day before). A seeded monthly block is never read again unless a day window needs it (its
 * per-subnet keys), as the 30D and 90D windows' multiples of 216,000 are (Dec 15, 2026: the 37 monthly blocks a cold
 * fill read before the 90D window held the line back for about 22 minutes after a deploy, and a -32004 pause left it
 * cut before Jul 2024).
 */
export function netPlan(head: number): { head: number; d30: number[]; f30: number[]; f90: number[]; monthly: number[]; order: number[] } {
  const top = head - NET_MARGIN;
  const d30 = dayBlocksAfter(head - BLOCKS_30D, top);
  const f30 = flowBlocks(head, FLOW_PAIRS["30D"]);
  const f90 = flowBlocks(head, FLOW_PAIRS["90D"]);
  const monthly: number[] = [];
  for (let b = MONTHLY_FROM; b <= top; b += MONTH_BLOCKS) monthly.push(b);
  const order: number[] = [];
  const seen = new Set<number>();
  const add = (b: number) => {
    if (b > 0 && !seen.has(b) && b <= top) {
      seen.add(b);
      order.push(b);
    }
  };
  if (d30.length) add(d30[0]);
  [...f30].reverse().forEach(add);
  [...monthly].reverse().filter((b) => b > SEED_LAST_MONTHLY).forEach(add);
  [...f90].reverse().forEach(add);
  const before = windowBefore(f90)[0];
  if (before >= FLOW_FROM_BLOCK) add(before);
  return { head, d30, f30, f90, monthly, order };
}

/** Rao (a decimal string or bigint) to TAO. */
export function tao(x: string | bigint): number {
  const v = typeof x === "bigint" ? x : BigInt(x);
  const neg = v < BigInt(0);
  const a = neg ? -v : v;
  const t = Number(a / RAO) + Number(a % RAO) / 1e9;
  return neg ? -t : t;
}

// ---------- Supply and halving

/** The next halving threshold for `issuedTao`: 21M x (1 - 2^-(k+1)), k the halvings so far (10.5M, 15.75M, 18.375M, ...). */
export function nextThreshold(issuedTao: number): { k: number; threshold: number } {
  for (let k = 0; k < 64; k++) {
    const threshold = SUPPLY_CAP * (1 - 2 ** -(k + 1));
    if (threshold > issuedTao) return { k, threshold };
  }
  return { k: 64, threshold: SUPPLY_CAP };
}

/** "Dec 7, 2029". */
export function fullDate(ms: number): string {
  const d = new Date(ms);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Whole UTC calendar days from one time's day to another's. */
export function daysBetween(from: number, to: number): number {
  const day = (ms: number) => Math.floor(ms / DAY_MS);
  return day(to) - day(from);
}

export type Halving = {
  threshold: number;
  toGoTao: number;
  /** Blocks to the threshold at the current block emission. */
  blocks: number;
  /** The date at 12 s a block from the snapshot's block time, and the whole days to it. */
  at: number;
  days: number;
};

/** The next halving from the snapshot: TAO issued, the runtime's block emission, the block's time. */
export function nextHalving(issuedTao: number, blockEmissionTao: number, ts: number): Halving | null {
  if (!(issuedTao > 0) || !(blockEmissionTao > 0) || !Number.isFinite(ts)) return null;
  const { threshold } = nextThreshold(issuedTao);
  const toGoTao = threshold - issuedTao;
  const blocks = Math.ceil(toGoTao / blockEmissionTao);
  const at = ts + blocks * BLOCK_MS;
  return { threshold, toGoTao, blocks, at, days: daysBetween(ts, at) };
}

/** A point of the halving schedule: where block emission halves (`halving`, its number: 2 at 15.75M), or the end. */
export type SchedulePoint = { block: number; ts: number; issuedTao: number; halving?: number; rateAfter: number };

/**
 * The schedule from the snapshot to `until` (ms): the runtime's block emission at 12 s a block, halving each time TAO
 * issued reaches 21M x (1 - 2^-n) (the same count as nextHalving, so its first point is the Next halving tile's date),
 * then the point at `until`. Emission only: what is recycled or burned is not in it.
 */
export function supplySchedule(now: SupplyNow, emissionTao: number, until: number): SchedulePoint[] {
  const out: SchedulePoint[] = [];
  if (!(now.issuedTao > 0) || !(emissionTao > 0) || !(until > now.ts)) return out;
  let { block, ts, issuedTao } = now;
  let rate = emissionTao;
  for (let i = 0; i < 64; i++) {
    const { k, threshold } = nextThreshold(issuedTao);
    const blocks = Math.ceil((threshold - issuedTao) / rate);
    const at = ts + blocks * BLOCK_MS;
    if (at > until || threshold >= SUPPLY_CAP) {
      const n = Math.max(0, Math.floor((until - ts) / BLOCK_MS));
      out.push({ block: block + n, ts: until, issuedTao: issuedTao + n * rate, rateAfter: rate });
      break;
    }
    block += blocks;
    ts = at;
    issuedTao = threshold;
    rate /= 2;
    out.push({ block, ts, issuedTao, halving: k + 1, rateAfter: rate });
  }
  return out;
}

/** The snapshot's point (hub-bittensor-v3): its block, block time and TotalIssuance in TAO. */
export type SupplyNow = { block: number; ts: number; issuedTao: number };

/** TAO issued over a window, from an entry to the snapshot, normalised to 30 days by the two block times. */
export type NetIssued = { from: { block: number; ts: number }; to: { block: number; ts: number }; deltaTao: number; spanDays: number; perDay: number; per30: number };

export function netIssued(from: NetDay | null | undefined, now: SupplyNow): NetIssued | null {
  if (!from || !(now.ts > from.ts) || now.block <= from.block) return null;
  const deltaTao = now.issuedTao - tao(from.issued);
  const spanDays = (now.ts - from.ts) / DAY_MS;
  const perDay = deltaTao / spanDays;
  return { from: { block: from.block, ts: from.ts }, to: { block: now.block, ts: now.ts }, deltaTao, spanDays, perDay, per30: perDay * 30 };
}

/** TAO minted between two blocks at 1 TAO a block before the first halving and 0.5 after it. */
export function mintedBetween(from: number, to: number): number {
  const h = FIRST_HALVING.block;
  if (to <= h) return to - from;
  if (from >= h) return (to - from) * 0.5;
  return h - from + (to - h) * 0.5;
}

/** A point of the supply line: genesis, a monthly block, a step's block, or the snapshot (`now`, last). */
export type SupplyPoint = { block: number; ts: number; issuedTao: number; spec: number | null; now?: true };

/** The seed's entries as points (lib/hub/supplySeed.ts), block ascending. */
export function seedPoints(): SupplyPoint[] {
  return SUPPLY_SEED.map(([block, ts, issued, spec]) => ({ block, ts, issuedTao: tao(issued), spec }));
}

/**
 * The blocks the line wants up to `top` (the newest block the plan reads, head - NET_MARGIN, as netPlan): genesis,
 * every multiple of 216,000 from MONTHLY_FROM, and every step's two (review, Dec 15, 2026: with "below the head" How
 * read "46 of 47" for the 20 blocks after each new month, a block the plan does not read yet).
 */
export function lineBlocks(top: number): { monthly: number[]; steps: number[] } {
  const monthly = [GENESIS_BLOCK];
  for (let b = MONTHLY_FROM; b <= top; b += MONTH_BLOCKS) monthly.push(b);
  const steps = SUPPLY_STEPS.flatMap((s) => [s.before, s.after]).filter((b) => b <= top);
  return { monthly, steps };
}

/**
 * The supply line, oldest first: genesis, every monthly block and every step's two blocks up to NET_MARGIN before the
 * snapshot, each from the archive's entries when this instance has it, else from the seed (the same block's values
 * either way), then the snapshot. A monthly block in neither (one after the seed not read yet) is left out and counted
 * in `want` only: the line runs from the point before it to the point after it, so it is never cut (Jesus, Dec 15,
 * 2026).
 */
export function supplyLine(days: NetDay[], now: SupplyNow | null): { points: SupplyPoint[]; have: number; want: number } {
  const by = new Map<number, SupplyPoint>();
  for (const p of seedPoints()) by.set(p.block, p);
  for (const d of days) by.set(d.block, { block: d.block, ts: d.ts, issuedTao: tao(d.issued), spec: d.spec });
  const { monthly, steps } = lineBlocks(now ? now.block - NET_MARGIN : SEED_LAST_MONTHLY);
  const points: SupplyPoint[] = [];
  let have = 0;
  for (const b of monthly) {
    const p = by.get(b);
    if (!p) continue;
    have++;
    points.push(p);
  }
  for (const b of steps) {
    const p = by.get(b);
    if (p) points.push(p);
  }
  points.sort((a, b) => a.block - b.block);
  if (now && (!points.length || now.block > points[points.length - 1].block)) points.push({ block: now.block, ts: now.ts, issuedTao: now.issuedTao, spec: null, now: true });
  return { points, have, want: monthly.length };
}

/** A step in TotalIssuance that is not emission, from its two blocks (the last of the old runtime, the first of the new). */
export type SupplyStepAt = {
  kind: "recount" | "root mint";
  before: SupplyPoint;
  after: SupplyPoint;
  /** TotalIssuance's change across the one block, TAO. */
  deltaTao: number;
};

/** The steps whose two blocks are on the line (all three with the seed). */
export function supplyStepsAt(points: SupplyPoint[]): SupplyStepAt[] {
  const by = new Map(points.map((p) => [p.block, p]));
  const out: SupplyStepAt[] = [];
  for (const s of SUPPLY_STEPS) {
    const before = by.get(s.before);
    const after = by.get(s.after);
    if (before && after) out.push({ kind: s.kind, before, after, deltaTao: after.issuedTao - before.issuedTao });
  }
  return out;
}

/** A How line: a step in TotalIssuance that is not emission. */
export type SupplyStep = { term: string; text: string };

/**
 * The steps as How lines, to the tenth of a TAO: "Apr 29, 2024": "-943,052.4 τ, block 2,848,979, runtime 146
 * recount" (they replace the month-span lines of Dec 14: "May 2024: -743,400.7 τ, runtime 144 to 150" spanned the two
 * monthly points around the reset, a month of emission included).
 */
export function supplySteps(points: SupplyPoint[]): SupplyStep[] {
  return supplyStepsAt(points).map((s) => ({
    term: fullDate(s.after.ts),
    text: `${s.deltaTao < 0 ? "-" : "+"}${fmt(Math.abs(s.deltaTao), 1)} τ, block ${fmt(s.after.block, 0)}, ${s.after.spec !== null ? `runtime ${s.after.spec} ` : ""}${s.kind}`,
  }));
}

/** 1,234,567.8 with `decimals` (no Intl: the server and the browser format alike). */
function fmt(x: number, decimals: number): string {
  const [i, f] = x.toFixed(decimals).split(".");
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f ? `${g}.${f}` : g;
}

/** The basket index's change since an entry: BetaIndexSnapshot stake_level now over then, minus 1 (null without both). */
export function basketChange(now: { level: number } | null | undefined, then: NetDay | null | undefined): number | null {
  if (!now || !then || !then.beta || !(now.level > 0)) return null;
  const was = Number(BigInt(then.beta.bits)) / 2 ** 64;
  return was > 0 ? now.level / was - 1 : null;
}

/** Root's pool and its share of all stake at an entry (null without both). */
export function rootShareAt(d: NetDay | null | undefined): number | null {
  if (!d || d.root === null || d.stake === null) return null;
  const s = tao(d.stake);
  return s > 0 ? tao(d.root) / s : null;
}

// ---------- Stake flow: day pairs and the 30D and 90D windows

/** One subnet's flow over a day pair: its netuid, its registration block, TAO in minus out, and its pool at the later block. */
export type PairFlow = { netuid: number; registeredAt: number; tao: number; rao: bigint; proto: bigint; pool: bigint; poolAfter: bigint };

/** Two consecutive day blocks compared (probe P3's pair, by the hub's own code). */
export type DayPair = {
  from: { block: number; ts: number };
  to: { block: number; ts: number };
  /** The guard on the counters holds (subnetFlows.ts flowGuard; false: the pair is a gap). */
  ok: boolean;
  /** The guard's own count: the subnets it counts as balanced (`in`) and as off (`out`). */
  votes: { in: number; out: number };
  /** The subnets whose flows count (within FLOW_CHECK_RAO, or `off`). */
  compared: number;
  /** The subnets within FLOW_CHECK_RAO. */
  within: number;
  /** The largest pool miss, rao. */
  maxMiss: bigint;
  /**
   * Netuids whose pool missed by more than FLOW_CHECK_RAO and counted: a Lending position open at either day block, or
   * a miss of at most 1 τ or FLOW_OFF_PCT of their flow (subnetFlows.ts classifyMiss).
   */
  off: number[];
  /** Netuids whose pool missed by more than that with no position open: left out of the day. */
  failed: number[];
  /** Compared netuids with a Lending position open at either day block (Dec 16, 2026, hub-bt-net-day-v2). */
  lending: number[];
  /** Netuids with a registration only at the later block, and netuids whose registration changed. */
  newSubnets: number[];
  reregistered: number[];
  flows: PairFlow[];
  net: bigint;
  inflow: bigint;
  outflow: bigint;
  proto: bigint;
  /** The counted subnets' pools: SubnetTAO's change summed (rao). */
  pools: bigint;
  /** Root: SubnetTAO[0]'s change (rao), and the part booked on neither counter. */
  rootDelta: bigint | null;
  rootUnbooked: bigint | null;
  /** Root's unbooked growth passed ROOT_GAP_TAO: a gap on root's line. */
  rootGap: boolean;
  /**
   * The pool tax (runtime 508, subnetFlows.ts POOL_TAX_RATES): the counted subnets' modelled tax over the day, rao (0
   * with no taxed block), and the day's first taxed block (null: none).
   */
  tax: bigint;
  taxFrom: number | null;
};

/** A netuid's Lending books at an entry, as numbers to compare (none before SHORTS_FROM_BLOCK: none existed). */
function booksAt(d: NetDay): Map<number, { open: boolean; long: boolean; short: bigint }> {
  const out = new Map<number, { open: boolean; long: boolean; short: bigint }>();
  for (const [n, syn, longLift, shortLift, proceeds] of d.lending ?? []) {
    out.set(n, { open: BigInt(syn) > B0 || BigInt(longLift) > B0, long: BigInt(longLift) > B0, short: BigInt(shortLift) + BigInt(proceeds) });
  }
  return out;
}

/**
 * One day pair: every netuid 1 to 160 with the same NetworkRegisteredAt at both blocks, its flow and pool check (since
 * runtime 508 with each pool's modelled tax added back first, by POOL_TAX_RATES: subnetFlows.ts scheduleTax, poolTaxRao;
 * a day block holds no rate, and is never read again), the sums, and root apart. The check is 1D and 7D's (subnetFlows.ts classifyMiss): a netuid within FLOW_CHECK_RAO counts;
 * one that misses counts when it has a Lending position open at either day block, or its miss is at most 1 τ or
 * FLOW_OFF_PCT of its flow (`off`), else it is left out of the day (`failed`). The pair is a gap (`ok` false) when the
 * guard on the counters does not hold (flowGuard: among the subnets with no position, and those with one whose miss the
 * short books explain, none balances or more miss than balance). Null when either entry cannot be paired (no
 * per-subnet values, before FLOWS_FROM_TS, or a block from SHORTS_FROM_BLOCK on without its Lending books).
 */
export function dayPair(a: NetDay, b: NetDay): DayPair | null {
  if (!pairable(a) || !pairable(b) || b.block <= a.block) return null;
  const then = new Map(a.subnets.map((r) => [r[0], r]));
  const books0 = booksAt(a);
  const books1 = booksAt(b);
  const flows: PairFlow[] = [];
  const off: number[] = [];
  const failed: number[] = [];
  const lending: number[] = [];
  let cleanIn = 0;
  let cleanOut = 0;
  let within = 0;
  const newSubnets: number[] = [];
  const reregistered: number[] = [];
  let maxMiss = B0;
  let net = B0;
  let inflow = B0;
  let outflow = B0;
  let proto = B0;
  let pools = B0;
  let taxSum = B0;
  const rate = scheduleTax(a.block, b.block);
  for (const r1 of b.subnets) {
    const n = r1[0];
    if (n === 0) continue;
    const r0 = then.get(n);
    if (r1[1] === null) continue;
    if (!r0 || r0[1] === null) {
      newSubnets.push(n);
      continue;
    }
    if (r0[1] !== r1[1]) {
      reregistered.push(n);
      continue;
    }
    const tx = poolTaxRao(BigInt(r0[4]), BigInt(r1[4]), rate.k);
    const got = flowBetween({ flow: BigInt(r0[2]), proto: BigInt(r0[3]), tao: BigInt(r0[4]) }, { flow: BigInt(r1[2]), proto: BigInt(r1[3]), tao: BigInt(r1[4]) }, tx.tax);
    if (!got) continue;
    if (got.miss > maxMiss) maxMiss = got.miss;
    const k0 = books0.get(n);
    const k1 = books1.get(n);
    const books = !!(k0?.open || k1?.open);
    if (books) lending.push(n);
    // the pool's unbooked change (signed, the pool tax added back) against the open shorts' own change, for the guard only
    const resid = BigInt(r1[4]) - BigInt(r0[4]) - got.rao - (BigInt(r1[3]) - BigInt(r0[3])) + tx.tax;
    const explained = books && shortsExplain(resid, (k1?.short ?? B0) - (k0?.short ?? B0), !!(k0?.long || k1?.long), tx.slack);
    const c = classifyMiss(got.miss, got.rao, books, explained, tx.slack);
    if (c.guard === "in") cleanIn++;
    else if (c.guard === "out") cleanOut++;
    if (c.within) within++;
    else if (c.counts) off.push(n);
    else {
      failed.push(n);
      continue;
    }
    const rao = BigInt(r1[2]) - BigInt(r0[2]);
    const p = BigInt(r1[3]) - BigInt(r0[3]);
    flows.push({ netuid: n, registeredAt: r1[1], tao: got.tao, rao, proto: p, pool: BigInt(r1[4]) - BigInt(r0[4]), poolAfter: BigInt(r1[4]) });
    net += rao;
    proto += p;
    pools += BigInt(r1[4]) - BigInt(r0[4]);
    taxSum += tx.tax;
    if (rao > B0) inflow += rao;
    else outflow += rao;
  }
  const root0 = then.get(0);
  const root1 = b.subnets.find((r) => r[0] === 0);
  let rootDelta: bigint | null = null;
  let rootUnbooked: bigint | null = null;
  if (root0 && root1) {
    rootDelta = BigInt(root1[4]) - BigInt(root0[4]);
    rootUnbooked = rootDelta - (BigInt(root1[2]) - BigInt(root0[2])) - (BigInt(root1[3]) - BigInt(root0[3]));
  }
  return {
    from: { block: a.block, ts: a.ts },
    to: { block: b.block, ts: b.ts },
    ok: flowGuard(cleanIn, cleanOut),
    votes: { in: cleanIn, out: cleanOut },
    compared: flows.length,
    within,
    maxMiss,
    off,
    failed,
    lending,
    newSubnets,
    reregistered,
    flows,
    net,
    inflow,
    outflow,
    proto,
    pools,
    rootDelta,
    rootUnbooked,
    rootGap: rootUnbooked !== null && rootUnbooked > ROOT_GAP_RAO,
    tax: taxSum,
    taxFrom: rate.from,
  };
}

/**
 * A day of the 30D or 90D chart: the pair's end, its net subnet flow and root's change (null: a gap, never filled in).
 * On a root gap day `root` is null and `rootGap` holds root's change that day (TAO), left off the line and out of the
 * window's Root TAO, so the tooltip names it rather than reading n/a (integration fixes, Dec 15, 2026).
 */
export type FlowDay = { from: number; to: number; fromTs: number; ts: number; net: number | null; inflow: number | null; outflow: number | null; root: number | null; rootGap?: number; compared: number };

/**
 * One subnet's flows over a window, by registration (a netuid replaced mid-window is two entries): its sums, the days
 * it was compared, and its pool at the last day block it was compared at (the window's end for a current subnet).
 */
export type WindowSubnet = { netuid: number; registeredAt: number; tao: number; proto: number; days: number; pool: number; current: boolean };

export type FlowWindowView = {
  /** The window's day blocks, oldest first, and how many of them are in. */
  blocks: number[];
  daysIn: number;
  /** Day pairs: all of them, and those present and not a gap. */
  pairs: number;
  pairsOk: number;
  /** Every day block in, no pair a gap: the totals below are whole (else they are null). */
  complete: boolean;
  /** Subnet days left out by the pool check (dayPair `failed`; their pairs still count). */
  leftOut: number;
  /** Those subnet days by netuid (ascending): each subnet left out on some day of the window and on how many. */
  leftOutBy: { netuid: number; days: number }[];
  /** Subnet days counted although their pool missed by more than FLOW_CHECK_RAO (dayPair `off`), by netuid. */
  offBy: { netuid: number; days: number }[];
  /** Those of them with a Lending position open at either day block of the day (Dec 16, 2026), by netuid. */
  openBy: { netuid: number; days: number }[];
  /**
   * The newest day block of the planned window, when it is not read yet and this is the newest whole window up to
   * NET_FALLBACK_DAYS day blocks earlier (else null); `behindDays` how many day blocks earlier (0 with none).
   */
  behind: number | null;
  behindDays: number;
  from: { block: number; ts: number } | null;
  to: { block: number; ts: number } | null;
  days: FlowDay[];
  net: number | null;
  inflow: number | null;
  outflow: number | null;
  inCount: number | null;
  outCount: number | null;
  proto: number | null;
  /** The counted subnets' pools over the window (SubnetTAO's change summed day by day; whole windows only). */
  pools: number | null;
  /**
   * Root's SubnetTAO change from the first to the last day block, less its change on each root gap day: the same days
   * root's line leaves out (integration fixes, Dec 15, 2026: it had counted them).
   */
  root: number | null;
  subnets: WindowSubnet[];
  /** Netuids that gained a subnet in the window, and netuids whose subnet was replaced (old and new counted apart). */
  newSubnets: number;
  replaced: number;
  rootGaps: number;
  /** Each root gap day: its end's block time and root's pool change that day (TAO, left off root's line and out of `root`). */
  rootGapDays: { ts: number; tao: number }[];
  /**
   * The pool tax over the window (runtime 508): the counted subnets' modelled tax summed over the day pairs that stand
   * (TAO), the rate at the window's end (bps a year, POOL_TAX_RATES) and the first taxed block; null with no taxed block.
   */
  tax: WindowTaxSum | null;
};

/**
 * A 30D or 90D window over the entries: each day pair's flows (a missing entry or a pair that is a gap is a gap on the
 * chart, never filled in), and, only when every day block is in and no pair is a gap, the totals (net, in and out with
 * their subnet counts, chain flow, root's change less its root gap days). Per-subnet sums are by registration, so a netuid replaced
 * mid-window counts from its new registration (its old subnet is its own entry, `current` false).
 */
export function flowWindow(blocks: number[], days: NetDay[]): FlowWindowView {
  const by = new Map(days.map((d) => [d.block, d]));
  const usable = blocks.filter((b) => pairable(by.get(b)));
  const out: FlowDay[] = [];
  const sums = new Map<string, WindowSubnet & { rao: bigint; protoRao: bigint; poolRao: bigint }>();
  let pairsOk = 0;
  let net = B0;
  let proto = B0;
  let pools = B0;
  let taxRao = B0;
  let taxFrom: number | null = null;
  let leftOut = 0;
  const leftDays = new Map<number, number>();
  const offDays = new Map<number, number>();
  const openDays = new Map<number, number>();
  const rootGapDays: { ts: number; tao: number }[] = [];
  // root's change on the gap days, taken out of the window's Root TAO (the line leaves those days out too)
  let rootGapRao = B0;
  const fresh = new Set<number>();
  const moved = new Set<number>();
  // a block not in yet is placed by its nearest entry's time at 12 s a block (only to place its gap on the chart)
  const known = days.filter((d) => blocks.includes(d.block));
  const timeOf = (block: number): number => {
    const d = by.get(block);
    if (d) return d.ts;
    let near: NetDay | null = null;
    for (const k of known) if (!near || Math.abs(k.block - block) < Math.abs(near.block - block)) near = k;
    return near ? near.ts + (block - near.block) * BLOCK_MS : NaN;
  };
  for (let i = 1; i < blocks.length; i++) {
    const a = by.get(blocks[i - 1]);
    const b = by.get(blocks[i]);
    const p = a && b ? dayPair(a, b) : null;
    if (!p || !p.ok) {
      const ts = timeOf(blocks[i]);
      if (Number.isFinite(ts)) out.push({ from: blocks[i - 1], to: blocks[i], fromTs: timeOf(blocks[i - 1]), ts, net: null, inflow: null, outflow: null, root: null, compared: 0 });
      continue;
    }
    pairsOk++;
    net += p.net;
    proto += p.proto;
    pools += p.pools;
    taxRao += p.tax;
    if (p.taxFrom !== null && (taxFrom === null || p.taxFrom < taxFrom)) taxFrom = p.taxFrom;
    leftOut += p.failed.length;
    for (const n of p.failed) leftDays.set(n, (leftDays.get(n) ?? 0) + 1);
    for (const n of p.off) offDays.set(n, (offDays.get(n) ?? 0) + 1);
    for (const n of p.off) if (p.lending.includes(n)) openDays.set(n, (openDays.get(n) ?? 0) + 1);
    if (p.rootGap && p.rootDelta !== null) {
      rootGapDays.push({ ts: p.to.ts, tao: tao(p.rootDelta) });
      rootGapRao += p.rootDelta;
    }
    for (const n of p.newSubnets) fresh.add(n);
    for (const n of p.reregistered) moved.add(n);
    for (const f of p.flows) {
      const key = `${f.netuid}:${f.registeredAt}`;
      const s = sums.get(key) ?? { netuid: f.netuid, registeredAt: f.registeredAt, tao: 0, proto: 0, days: 0, pool: 0, current: false, rao: B0, protoRao: B0, poolRao: B0 };
      s.rao += f.rao;
      s.protoRao += f.proto;
      s.poolRao = f.poolAfter;
      s.days++;
      sums.set(key, s);
    }
    out.push({
      from: p.from.block,
      to: p.to.block,
      fromTs: p.from.ts,
      ts: p.to.ts,
      net: tao(p.net),
      inflow: tao(p.inflow),
      outflow: tao(p.outflow),
      root: p.rootDelta !== null && !p.rootGap ? tao(p.rootDelta) : null,
      ...(p.rootGap && p.rootDelta !== null ? { rootGap: tao(p.rootDelta) } : {}),
      compared: p.compared,
    });
  }
  const last = blocks.length ? by.get(blocks[blocks.length - 1]) : undefined;
  const first = blocks.length ? by.get(blocks[0]) : undefined;
  const lastRows = new Map((last && last.subnets ? last.subnets : []).map((r) => [r[0], r]));
  const subnets: WindowSubnet[] = [...sums.values()]
    .map((s) => {
      const now = lastRows.get(s.netuid);
      const current = !!now && now[1] === s.registeredAt;
      return { netuid: s.netuid, registeredAt: s.registeredAt, tao: tao(s.rao), proto: tao(s.protoRao), days: s.days, pool: tao(s.poolRao), current };
    })
    .sort((a, b) => b.tao - a.tao || a.netuid - b.netuid);
  const pairs = Math.max(0, blocks.length - 1);
  const complete = blocks.length > 1 && usable.length === blocks.length && pairsOk === pairs;
  const inSubs = subnets.filter((s) => s.tao > 0);
  const outSubs = subnets.filter((s) => s.tao < 0);
  const r0 = first && first.root !== null ? BigInt(first.root) : null;
  const r1 = last && last.root !== null ? BigInt(last.root) : null;
  return {
    blocks,
    daysIn: usable.length,
    pairs,
    pairsOk,
    complete,
    leftOut,
    leftOutBy: [...leftDays].sort((a, b) => a[0] - b[0]).map(([netuid, days]) => ({ netuid, days })),
    offBy: [...offDays].sort((a, b) => a[0] - b[0]).map(([netuid, days]) => ({ netuid, days })),
    openBy: [...openDays].sort((a, b) => a[0] - b[0]).map(([netuid, days]) => ({ netuid, days })),
    behind: null,
    behindDays: 0,
    from: first ? { block: first.block, ts: first.ts } : null,
    to: last ? { block: last.block, ts: last.ts } : null,
    days: out,
    net: complete ? tao(net) : null,
    inflow: complete ? inSubs.reduce((s, x) => s + x.tao, 0) : null,
    outflow: complete ? outSubs.reduce((s, x) => s + x.tao, 0) : null,
    inCount: complete ? inSubs.length : null,
    outCount: complete ? outSubs.length : null,
    proto: complete ? tao(proto) : null,
    pools: complete ? tao(pools) : null,
    root: complete && r0 !== null && r1 !== null ? tao(r1 - r0 - rootGapRao) : null,
    subnets,
    newSubnets: fresh.size,
    replaced: moved.size,
    rootGaps: rootGapDays.length,
    rootGapDays,
    tax: taxFrom !== null && blocks.length ? { tao: tao(taxRao), bps: scheduleTax(blocks[0], blocks[blocks.length - 1]).bps, from: taxFrom } : null,
  };
}

/**
 * The window to show: `blocks` when it is whole; else, while its newest day block is not read yet (a new day block
 * waits for the archive's budget, or the build's prerender reads only NET_PASS_BLOCKS of the day blocks newer than the
 * seed), the newest whole window up to NET_FALLBACK_DAYS day blocks earlier, with `behind` naming the newest day block
 * and `behindDays` how far back it is (Dec 16, 2026: one day block until then). Never a window with a hole.
 */
export function latestFlowWindow(blocks: number[], days: NetDay[]): FlowWindowView {
  const w = flowWindow(blocks, days);
  if (w.complete || blocks.length < 2 || days.some((d) => d.block === blocks[blocks.length - 1])) return w;
  let earlier = blocks;
  for (let k = 1; k <= NET_FALLBACK_DAYS; k++) {
    earlier = windowBefore(earlier);
    const prev = flowWindow(earlier, days);
    if (prev.complete) return { ...prev, behind: blocks[blocks.length - 1], behindDays: k };
  }
  return w;
}
