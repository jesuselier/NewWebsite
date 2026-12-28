// The burns page's view model (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns
// page"): the shapes the server stores and hands the page, and every number the page shows from them, the same on the
// server (the HTML) and in the browser (live, lib/hub/burnsLive.ts). The rate window, the rates, the shares, the next
// milestone and its ETA, the UTC day bars, the subnets' pool tax, the alpha burned by day and the formatting.
//
// Rules the page keeps: real chain numbers only (no estimate is shown as a reading), and nothing reads "n/a": a value
// that is not known is null here, and the page leaves its tile out.
//
// Pure: run-time imports only from the hub's pure modules, by .ts path.
import { KEY, MAP, alphaBurnedKey, intLE, nextBlockTax, removalMode, spanTax, subnetKey, taxFractionQ64, uintLE, type LivePool, type StorageSet } from "./burnsLive.ts";
import { num } from "./format.ts";
import { POOL_TAX_RATES, scheduleTax, type PoolTaxRate } from "./subnetFlows.ts";

export const BLOCK_MS = 12_000;
export const BLOCKS_AN_HOUR = 300;
export const BLOCKS_A_DAY = 7_200;
export const BLOCKS_A_YEAR = 2_628_000;
const DAY_MS = 86_400_000;
const RAO = BigInt(1_000_000_000);
const ZERO = BigInt(0);

/**
 * Runtime 508's first block, where SubtensorModule.TotalTaoBurned starts (Dec 16, 20:41:00 UTC), with the counters
 * before it: nothing burned on the counter yet (it did not exist at 9,737,440), and TotalIssuance at 9,737,440. The
 * counter's own first value, 91 rao at the end of 9,737,441, is that block's burn, so it counts.
 */
export const COUNTER_START = { block: 9_737_441, ts: 1_797_453_660_000, burned: "0", issued: "11837650058664507" } as const;

/**
 * One UTC day's row: the day's first block b (its time at or after 00:00 UTC, the block before it earlier), its time,
 * and the counters as the day starts, read at b - 1 (so a day's burn, the next row's less this one's, holds every block
 * from b to the next day's first block less one, b's own burn included), rao as decimal strings. The first row,
 * 2026-12-16, is the counter's start (20:41, not midnight: TotalTaoBurned did not exist before runtime 508), so that
 * day's bar reads "from 20:41".
 */
export type DayRow = readonly [date: string, block: number, ts: number, burnedRao: string, issuedRao: string];
/** One subnet's AlphaAssets.AlphaBurned at a UTC day's first block, with its registration block (null: not known). */
export type AlphaRow = readonly [netuid: number, regAt: number | null, alphaBurnedRao: string];
/** GET /swarm/api/burns/days, and what the page embeds: every UTC day row, and the alpha rows of the newest 2 dates. */
export type BurnsDays = { v: 1; rows: DayRow[]; alpha: Record<string, AlphaRow[]> };

/** One subnet at the head: [netuid, NetworkRegisteredAt, SubnetTAO, SubnetAlphaIn, AlphaBurned, name, logo version]. */
export type HeadSubnet = readonly [netuid: number, regAt: number | null, taoRao: string, alphaInRao: string, alphaBurnedRao: string, name: string, logoV: string];

/**
 * The head entry (hub-burns-head-v2), compact: the finalized block, its time, the burn counters, the issuances and every
 * subnet. Rao as decimal strings (u64 and i128 do not fit a JSON number).
 */
export type BurnsHead = {
  block: number;
  ts: number;
  burned: string;
  thisBlock: string;
  recycled: string;
  mode: "Burn" | "Recycle";
  bps: number;
  issued: string;
  balances: string;
  gap: string;
  subnets: HeadSubnet[];
  /** What emissions put in each pool a block, [netuid, rao] (burnsLive.ts emissionKeys); none in the committed seed. */
  emitted?: [netuid: number, rao: string][];
};

/** Where the page's head came from: this render's entry, this instance's last good entry, or the committed seed. */
export type HeadFrom = "entry" | "last" | "seed";

/** The pool tax by subnet since the tax started (getPoolTaxBySubnet), modelled from pools the hub already reads. */
export type PoolTaxBySubnet = {
  from: { block: number; ts: number };
  to: { block: number; ts: number };
  /** Day blocks the path passed through (lib/hub/poolBurn.ts burnSince). */
  dayBlocks: number;
  /** Rao, the sum of `by`. */
  total: string;
  /** [netuid, rao], largest first. */
  by: [netuid: number, rao: string][];
};

/** Rao (bigint or a decimal string) to TAO. */
export function taoOf(x: bigint | string | number): number {
  const v = typeof x === "bigint" ? x : BigInt(x);
  const neg = v < ZERO;
  const a = neg ? -v : v;
  const t = Number(a / RAO) + Number(a % RAO) / 1e9;
  return neg ? -t : t;
}

/** "2026-12-17" for a time (UTC). */
export function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
/** A UTC date's midnight, ms. */
export function midnightOf(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}
/** The UTC date after `date`. */
export function nextDate(date: string): string {
  return utcDate(midnightOf(date) + DAY_MS);
}
/** Every UTC date from `from` to `to`, both included, oldest first. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = midnightOf(from), end = midnightOf(to); t <= end; t += DAY_MS) out.push(utcDate(t));
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 17" (UTC). */
export function dayLabel(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
/** "20:41" (UTC). */
export function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
/** "21:03:48" (UTC). */
export function clockSec(ms: number): string {
  return `${clock(ms)}:${String(new Date(ms).getUTCSeconds()).padStart(2, "0")}`;
}
/** "Dec 17, 21:03 UTC". */
export function stamp(ms: number): string {
  return `${dayLabel(ms)}, ${clock(ms)} UTC`;
}

// ---------- the UTC day's first block (the server's search, lib/hub/sources-burns-days.ts; the seed script's)

/**
 * The first guess for the first block at or after `midnight`, from a known block: 12 s a block (a skipped slot only
 * makes the guess late, and the steps below walk back).
 */
export function midnightGuess(midnight: number, known: { block: number; ts: number }): number {
  return known.ts < midnight ? known.block + Math.ceil((midnight - known.ts) / BLOCK_MS) : known.block - Math.floor((known.ts - midnight) / BLOCK_MS);
}

/**
 * One step of the search, from the times of `block - 1` and `block` (one archive read of both): found when the block
 * before is earlier than midnight and `block` is not; else the next block to read, corrected by the slots between.
 */
export function midnightStep(midnight: number, block: number, tsBefore: number, ts: number): { found: true } | { found: false; next: number } {
  if (tsBefore < midnight && midnight <= ts) return { found: true };
  if (ts < midnight) return { found: false, next: block + Math.max(1, Math.ceil((midnight - ts) / BLOCK_MS)) };
  return { found: false, next: block - 1 - Math.floor((tsBefore - midnight) / BLOCK_MS) };
}

/**
 * A guess past the chain's head (asked a minute after midnight, a guess made late by the slots skipped since the known
 * day can be a block not made yet): the next block to read is the head, from `chain_getHeader` read in the same turn,
 * when it is under the guess; null otherwise (the read fails as before).
 */
export function pastHeadStep(block: number, header: unknown): number | null {
  const n = header && typeof header === "object" ? (header as { number?: unknown }).number : undefined;
  const h = typeof n === "string" && /^0x[0-9a-f]{1,12}$/i.test(n) ? parseInt(n, 16) : Number.NaN;
  return Number.isSafeInteger(h) && h >= 1 && h < block ? h : null;
}

/**
 * One UTC day's entry (hub-burns-day-v1, and the committed seed, lib/hub/burnsDaySeed.ts): the day's first block, its
 * time and hash, the counters there and at the block before it (burned and thisBlock null before runtime 508, the
 * 2026-12-16 entry, kept for its AlphaBurned), and every subnet's AlphaBurned at the first block with its registration
 * block. Rao as decimal strings.
 */
export type BurnsDayEntry = {
  date: string;
  block: number;
  ts: number;
  hash: string;
  burned: string | null;
  thisBlock: string | null;
  issued: string;
  balances: string;
  /** Timestamp.Now, TotalTaoBurned and TotalIssuance at block - 1: the day's starting counters (DayRow). */
  tsBefore: number;
  burnedBefore: string | null;
  issuedBefore: string;
  alpha: AlphaRow[];
};

/** The keys of a day's read at the block before its first: the time (for the search) and the starting counters. */
export const DAY_BEFORE_KEYS: readonly string[] = [KEY.now, KEY.burned, KEY.issued];

/** The keys of a day's read at its first block: the counters, then AlphaBurned and NetworkRegisteredAt by netuid. */
export function dayKeys(netuids: readonly number[]): string[] {
  const k: string[] = [KEY.number, KEY.now, KEY.burned, KEY.thisBlock, KEY.issued, KEY.balances];
  for (const n of netuids) k.push(alphaBurnedKey(n), subnetKey(MAP.registeredAt, n));
  return k;
}

/**
 * A day's entry from its two reads (state_queryStorageAt at the first block's hash with dayKeys, and at the block
 * before it with DAY_BEFORE_KEYS): throws when the block number, either time or any issuance is missing, or
 * (`needBurned`) TotalTaoBurned is at either block, so nothing partial is ever kept. A netuid with neither value is
 * left out (no subnet there); AlphaBurned absent reads 0 (a ValueQuery).
 */
export function dayEntryOf(date: string, set: StorageSet, before: StorageSet, netuids: readonly number[], needBurned: boolean): BurnsDayEntry {
  const got = new Map<string, string | null>();
  for (const [k, v] of set.changes) got.set(String(k).toLowerCase(), v);
  const val = (k: string): bigint | null => uintLE(got.get(k.toLowerCase()) ?? null);
  const prev = new Map<string, string | null>();
  for (const [k, v] of before?.changes ?? []) prev.set(String(k).toLowerCase(), v);
  const was = (k: string): bigint | null => uintLE(prev.get(k.toLowerCase()) ?? null);
  const block = val(KEY.number);
  const ts = val(KEY.now);
  const issued = val(KEY.issued);
  const balances = val(KEY.balances);
  const burned = val(KEY.burned);
  if (block === null || ts === null || issued === null || balances === null) throw new Error(`burns day ${date}: a counter is missing at ${set.block}`);
  if (needBurned && burned === null) throw new Error(`burns day ${date}: TotalTaoBurned is missing at block ${block}`);
  const tsBefore = was(KEY.now);
  const issuedBefore = was(KEY.issued);
  const burnedBefore = was(KEY.burned);
  if (tsBefore === null || issuedBefore === null) throw new Error(`burns day ${date}: a counter is missing at ${before?.block}`);
  if (needBurned && burnedBefore === null) throw new Error(`burns day ${date}: TotalTaoBurned is missing before block ${block}`);
  const alpha: AlphaRow[] = [];
  for (const n of netuids) {
    const reg = val(subnetKey(MAP.registeredAt, n));
    const ab = val(alphaBurnedKey(n));
    if (reg === null && ab === null) continue;
    alpha.push([n, reg === null ? null : Number(reg), String(ab ?? ZERO)]);
  }
  const thisBlock = burned === null ? null : String(val(KEY.thisBlock) ?? ZERO);
  return {
    date,
    block: Number(block),
    ts: Number(ts),
    hash: set.block,
    burned: burned === null ? null : String(burned),
    thisBlock,
    issued: String(issued),
    balances: String(balances),
    tsBefore: Number(tsBefore),
    burnedBefore: burnedBefore === null ? null : String(burnedBefore),
    issuedBefore: String(issuedBefore),
    alpha,
  };
}

/** A day entry as the chart's row: the first block, its time, the counters before it (null before the counter existed). */
export function rowOfEntry(e: BurnsDayEntry): DayRow | null {
  return e.burnedBefore === null ? null : [e.date, e.block, e.ts, e.burnedBefore, e.issuedBefore];
}

/** The keys of the head read: the counters, then SubnetTAO, SubnetAlphaIn, AlphaBurned and NetworkRegisteredAt by netuid. */
export function headKeys(netuids: readonly number[]): string[] {
  const k: string[] = [KEY.number, KEY.now, KEY.burned, KEY.thisBlock, KEY.recycled, KEY.mode, KEY.bps, KEY.gap, KEY.issued, KEY.balances];
  for (const n of netuids) k.push(subnetKey(MAP.subnetTao, n), subnetKey(MAP.alphaIn, n), alphaBurnedKey(n), subnetKey(MAP.registeredAt, n));
  return k;
}

/**
 * The head entry from its read, with each netuid's name and logo version (`names`): throws when the block number, its
 * time, TotalTaoBurned or either issuance is missing (nothing is cached). Values with a default read it when absent:
 * TaoBurnedThisBlock, TotalTaoRecycled, PoolLiquidityTaxBps and IssuanceAccountingGap 0, RemovalMode Burn.
 */
export function headOf(set: StorageSet, netuids: readonly number[], names: (netuid: number) => { name: string; logoV: string }): BurnsHead {
  const got = new Map<string, string | null>();
  for (const [k, v] of set.changes) got.set(String(k).toLowerCase(), v);
  const raw = (k: string): string | null => got.get(k.toLowerCase()) ?? null;
  const val = (k: string): bigint | null => uintLE(raw(k));
  const block = val(KEY.number);
  const ts = val(KEY.now);
  const burned = val(KEY.burned);
  const issued = val(KEY.issued);
  const balances = val(KEY.balances);
  if (block === null || ts === null || burned === null || issued === null || balances === null) throw new Error(`burns head: a counter is missing at ${set.block}`);
  const mode = raw(KEY.mode) === null ? "Burn" : removalMode(raw(KEY.mode));
  if (mode === null) throw new Error(`burns head: RemovalMode reads ${raw(KEY.mode)}`);
  const subnets: HeadSubnet[] = [];
  for (const n of [...netuids].sort((a, b) => a - b)) {
    const reg = val(subnetKey(MAP.registeredAt, n));
    const id = names(n);
    subnets.push([n, reg === null ? null : Number(reg), String(val(subnetKey(MAP.subnetTao, n)) ?? ZERO), String(val(subnetKey(MAP.alphaIn, n)) ?? ZERO), String(val(alphaBurnedKey(n)) ?? ZERO), id.name, id.logoV]);
  }
  return {
    block: Number(block),
    ts: Number(ts),
    burned: String(burned),
    thisBlock: String(val(KEY.thisBlock) ?? ZERO),
    recycled: String(val(KEY.recycled) ?? ZERO),
    mode,
    bps: Number(val(KEY.bps) ?? ZERO),
    issued: String(issued),
    balances: String(balances),
    gap: String(intLE(raw(KEY.gap)) ?? ZERO),
    subnets,
  };
}

/** TotalIssuance less Balances.TotalIssuance less IssuanceAccountingGap, against TotalTaoBurned: 0 when the books agree. */
export function issuanceCheck(h: Pick<BurnsHead, "issued" | "balances" | "burned" | "gap">): bigint {
  return BigInt(h.issued) - BigInt(h.balances) - BigInt(h.gap) - BigInt(h.burned);
}

/** The most archive reads one day's search takes before it gives up (that day is left out, and asked again later). */
export const MIDNIGHT_TURNS = 4;

// ---------- the rate window and the rates

/** The chain's counters at a block (the head, or the browser's newest). */
export type CounterAt = { block: number; ts: number; burned: bigint; issued: bigint };

export type Rates = {
  /** The window's start row (a UTC day row or the counter start) and its blocks to `to`. */
  from: { date: string; block: number; ts: number };
  to: { block: number; ts: number };
  blocks: number;
  /** TAO over the window. */
  burned: number;
  minted: number;
  perBlock: number;
  anHour: number;
  aDay: number;
  aYear: number;
  /** The share of the TAO minted over the window that was burned (0 to 1); null with nothing minted. */
  ofMinted: number | null;
  mintedADay: number;
  /** Minted less burned, a day. */
  netNewADay: number;
};

/** A row's block, time and starting counters (the counters before its block). */
function rowAt(r: DayRow): { block: number; ts: number; burned: bigint; issued: bigint } {
  return { block: r[1], ts: r[2], burned: BigInt(r[3]), issued: BigInt(r[4]) };
}

/** Rows sorted by block, the counter start first when it is missing. */
export function withStart(rows: readonly DayRow[]): DayRow[] {
  const out = [...rows].sort((a, b) => a[1] - b[1]);
  if (!out.length || out[0][1] > COUNTER_START.block) out.unshift([utcDate(COUNTER_START.ts), COUNTER_START.block, COUNTER_START.ts, COUNTER_START.burned, COUNTER_START.issued]);
  return out;
}

/**
 * The burn rate: from the newest stored row (UTC day rows, or the counter start) whose block is at least a day of
 * blocks below `now`, or the counter start when none is, to `now` (the row's block and `now` both counted: a row holds
 * the counters before its block, `now` the counters after its). Null when `now` is not after the window's start.
 */
export function rateWindow(rows: readonly DayRow[], now: CounterAt): Rates | null {
  const all = withStart(rows).filter((r) => r[1] < now.block);
  if (!all.length) return null;
  const anchor = [...all].reverse().find((r) => r[1] <= now.block - BLOCKS_A_DAY) ?? all[0];
  const a = rowAt(anchor);
  const blocks = now.block - a.block + 1;
  if (blocks <= 1) return null;
  const burned = taoOf(now.burned - a.burned);
  const minted = taoOf(now.issued - a.issued);
  const perBlock = burned / blocks;
  const mintedADay = (minted / blocks) * BLOCKS_A_DAY;
  return {
    from: { date: anchor[0], block: a.block, ts: a.ts },
    to: { block: now.block, ts: now.ts },
    blocks,
    burned,
    minted,
    perBlock,
    anHour: perBlock * BLOCKS_AN_HOUR,
    aDay: perBlock * BLOCKS_A_DAY,
    aYear: perBlock * BLOCKS_A_YEAR,
    ofMinted: minted > 0 ? burned / minted : null,
    mintedADay,
    netNewADay: mintedADay - perBlock * BLOCKS_A_DAY,
  };
}

/** The window as the panel's meta states it: "Last 9,812 blocks". */
export function windowLabel(r: Rates): string {
  return `Last ${num(r.blocks)} blocks`;
}

/**
 * Burned today (a UTC day): the counter now less today's row. Without today's row (not read yet), from the newest row before `now`,
 * labelled with that row's real start ("Since Dec 17, 00:00 UTC"). Not `live` (the server's HTML, which readers
 * without JavaScript and crawlers may see the next day, and the browser before its first block): the date instead of
 * "today" ("Burned Dec 17"), which stays true.
 */
export function today(rows: readonly DayRow[], now: CounterAt, live = true): { tao: number; minted: number; ofMinted: number | null; label: string; from: { date: string; block: number; ts: number } } | null {
  const all = withStart(rows).filter((r) => r[1] <= now.block);
  if (!all.length) return null;
  const date = utcDate(now.ts);
  const own = all.find((r) => r[0] === date);
  const row = own ?? all[all.length - 1];
  const a = rowAt(row);
  const tao = taoOf(now.burned - a.burned);
  const minted = taoOf(now.issued - a.issued);
  return {
    tao,
    minted,
    ofMinted: minted > 0 ? tao / minted : null,
    label: own && a.ts - midnightOf(date) < 60_000 ? (live ? "Burned today" : `Burned ${dayLabel(a.ts)}`) : `Since ${dayLabel(a.ts)}, ${clock(a.ts)} UTC`,
    from: { date: row[0], block: a.block, ts: a.ts },
  };
}

/** The TAO burned and minted from the counter start to `now`, both blocks counted, and the share burned. */
export function sinceStart(now: CounterAt): { tao: number; minted: number; ofMinted: number | null } {
  const tao = taoOf(now.burned - BigInt(COUNTER_START.burned));
  const minted = taoOf(now.issued - BigInt(COUNTER_START.issued));
  return { tao, minted, ofMinted: minted > 0 ? tao / minted : null };
}

// ---------- the hero

/**
 * The total as the hero shows it: the integer with separators, the decimals (2 under 10,000 τ, 1 under 100,000, else
 * none), and the length of the two together (`len`: the number's size, burns.css --n), so "9,999.99" and "12,345.6",
 * both 8 characters, show at one size.
 */
export function heroParts(t: number): { int: string; frac: string; len: number } {
  const d = t < 1e4 ? 2 : t < 1e5 ? 1 : 0;
  const s = num(t, d);
  const i = s.indexOf(".");
  const int = i < 0 ? s : s.slice(0, i);
  return { int, frac: i < 0 ? "" : s.slice(i), len: s.length };
}

/** The next milestone above `t` (TAO) of 1, 2 and 5 times a power of ten, and how much of it is burned, counted from 0. */
export function milestone(t: number): { next: number; progress: number } {
  const x = Math.max(t, 0);
  const series = (k: number) => [1 * 10 ** k, 2 * 10 ** k, 5 * 10 ** k];
  for (let k = Math.floor(Math.log10(Math.max(x, 1))); ; k++) {
    const [a, b, c] = series(k);
    const next = a > x ? a : b > x ? b : c > x ? c : 0;
    if (next > 0) return { next, progress: Math.min(1, x / next) };
  }
}

/** The time to `next` at `perBlock` TAO a block, as text ("about 40 min", "about 20 h", "about 3 days"); null at no rate. */
export function etaText(remaining: number, perBlock: number): string | null {
  if (!(perBlock > 0) || !(remaining > 0)) return null;
  const secs = (remaining / perBlock) * (BLOCK_MS / 1000);
  if (secs < 5400) return `about ${Math.max(1, Math.round(secs / 60))} min`;
  if (secs < 172_800) return `about ${Math.round(secs / 3600)} h`;
  return `about ${Math.round(secs / 86_400)} days`;
}

// ---------- the UTC day bars

export type DayBar = {
  date: string;
  /** "Dec 16". */
  label: string;
  /** TAO burned over the day (to `now` for today). */
  tao: number;
  /** TAO minted over the same blocks. */
  minted: number;
  blocks: number;
  /** "20:41" when the day starts after midnight (the counter's first day), else null. */
  fromClock: string | null;
  /** "00:03": yesterday measured to `now`, in the hour after midnight before today's row is in (see dayBars); else null. */
  toClock: string | null;
  /** True for today (still burning, measured to `now`), and for yesterday while it is measured to `now`. */
  open: boolean;
};

/** How long after a UTC midnight yesterday may be shown to `now` while today's first block is not read yet. */
export const DAY_LATE_MS = 3_600_000;

/**
 * One bar per UTC day that has its row and the next day's row (or, for today, `now`): a day whose row or whose next
 * row is not in yet (the archive held it back) is left out rather than shown with two days in it. Oldest first. In
 * the hour after midnight, before today's row is read (the server reads a day's first block a minute or two after it),
 * yesterday is not dropped: it is measured to `now` and says so ("to 00:03"), a few minutes of today in it at most.
 */
export function dayBars(rows: readonly DayRow[], now: CounterAt): DayBar[] {
  const all = withStart(rows).filter((r) => r[1] <= now.block);
  const byDate = new Map(all.map((r) => [r[0], r]));
  const todayDate = utcDate(now.ts);
  const newest = all.length ? all[all.length - 1][0] : "";
  const out: DayBar[] = [];
  for (const r of all) {
    const date = r[0];
    const next = date === todayDate ? null : byDate.get(nextDate(date));
    const late = !next && date !== todayDate && date === newest && nextDate(date) === todayDate && now.ts - midnightOf(todayDate) < DAY_LATE_MS;
    const open = date === todayDate || late;
    if (!open && !next) continue;
    const a = rowAt(r);
    // the next row holds the counters before its block; `now` the counters after its own, so it counts
    const e = next ? rowAt(next) : { block: now.block + 1, burned: now.burned, issued: now.issued };
    if (e.block <= a.block) continue;
    out.push({
      date,
      label: dayLabel(midnightOf(date)),
      tao: taoOf(e.burned - a.burned),
      minted: taoOf(e.issued - a.issued),
      blocks: e.block - a.block,
      fromClock: a.ts - midnightOf(date) >= 60_000 ? clock(a.ts) : null,
      toClock: late ? clock(now.ts) : null,
      open,
    });
  }
  return out;
}

// ---------- the subnets

/** A head subnet's pool for the tax: SubnetTAO and SubnetAlphaIn as read. */
export function headPools(head: Pick<BurnsHead, "subnets">): LivePool[] {
  return head.subnets
    .filter((s) => s[0] !== 0)
    .map((s) => ({ netuid: s[0], tao: BigInt(s[2]), alpha: BigInt(s[3]), taoIn: ZERO, alphaIn: ZERO, excess: ZERO }));
}

/** The tax of the block after the head, from the head's pools (rao, total and by netuid). */
export function headTax(head: Pick<BurnsHead, "subnets" | "bps">): { total: bigint; by: Map<number, bigint> } {
  const t = nextBlockTax({ bps: head.bps, pools: headPools(head) }, false);
  return { total: t.total, by: new Map(t.by) };
}

export type SubnetRow = {
  rank: number;
  netuid: number;
  name: string;
  logoV: string;
  /** TAO the tax burned from this pool since it started (the server's path, to the head). */
  since: number;
  /** TAO a day at the pool now (the next block's tax times a day of blocks). */
  aDayNow: number;
  /** The pool, TAO. */
  pool: number;
};

/** Every non-root subnet with its pool tax since the start and now, largest since first (ties by netuid). */
export function subnetRows(head: BurnsHead, tax: PoolTaxBySubnet): SubnetRow[] {
  const since = new Map(tax.by.map(([n, r]) => [n, BigInt(r)]));
  const now = headTax(head).by;
  return head.subnets
    .filter((s) => s[0] !== 0)
    .map((s) => ({ netuid: s[0], name: s[5], logoV: s[6], since: taoOf(since.get(s[0]) ?? ZERO), aDayNow: taoOf((now.get(s[0]) ?? ZERO) * BigInt(BLOCKS_A_DAY)), pool: taoOf(s[2]) }))
    .sort((a, b) => b.since - a.since || a.netuid - b.netuid)
    .map((r, i) => ({ rank: i + 1, ...r }));
}

/**
 * A subnet's since-start tax carried to a newer block in the browser: the server's figure (to the head) plus the span
 * from the head to block `n`, by the trapezoid between the head's pool and the pool read now (spanTax).
 */
export function liveSince(serverRao: bigint, headPool: bigint, livePool: bigint, bps: number, blocks: number): bigint {
  return serverRao + spanTax(headPool, livePool, taxFractionQ64(bps), blocks);
}

/** The blocks from the counter start to `block`, both counted. */
export function blocksSinceStart(block: number): number {
  return Math.max(0, block - COUNTER_START.block + 1);
}

/**
 * Pool tax and other burns from the counter start to block `nowBlock` (TAO and shares); other is the counter less the
 * tax, at least 0, and a block's other is over blocksSinceStart.
 */
export function sources(burnedNow: bigint, poolTaxRao: bigint, nowBlock: number): { total: number; tax: number; other: number; taxShare: number | null; otherShare: number | null; otherPerBlock: number | null } {
  const total = burnedNow - BigInt(COUNTER_START.burned);
  const other = total - poolTaxRao > ZERO ? total - poolTaxRao : ZERO;
  const t = taoOf(total);
  const blocks = blocksSinceStart(nowBlock);
  return {
    total: t,
    tax: taoOf(poolTaxRao),
    other: taoOf(other),
    taxShare: t > 0 ? taoOf(poolTaxRao) / t : null,
    otherShare: t > 0 ? taoOf(other) / t : null,
    otherPerBlock: blocks > 0 ? taoOf(other) / blocks : null,
  };
}

/**
 * The pool tax's first taxed block and its time (Timestamp.Now), read on the archive (Dec 18, 2026: block 9,737,501,
 * hash 0x29663b1f3b592a67fd7f11d3cd52522c81f15d4230b3eb78523077f79d5dcdc3, Dec 16, 2026 at 20:53:00 UTC; the start pools' block
 * 9,737,500, lib/hub/poolTaxStart.ts, is 12 s before it).
 */
export const POOL_TAX_FIRST = { block: 9_737_501, ts: 1_797_454_380_000 } as const;

/** The Pool tax panel: the rate (bps a year), the pools it takes from, their TAO, its first taxed block. */
export function poolTaxFacts(head: Pick<BurnsHead, "subnets" | "bps" | "block">, rates: readonly PoolTaxRate[] = POOL_TAX_RATES): { bps: number; pools: number; poolTao: number; firstBlock: number | null; setAt: number | null } {
  let pools = 0;
  let sum = ZERO;
  for (const s of head.subnets) {
    if (s[0] === 0) continue;
    const t = BigInt(s[2]);
    sum += t;
    if (t > BigInt(1_000_000)) pools++;
  }
  const first = rates.length ? scheduleTax(rates[0].setAt - 1, head.block, rates).from : null;
  return { bps: head.bps, pools, poolTao: taoOf(sum), firstBlock: first, setAt: rates.length ? rates[0].setAt : null };
}

// ---------- alpha burned

export type AlphaDayRow = { netuid: number; name: string; logoV: string; alpha: number; tao: number | null };

/** The newest UTC date whose alpha rows and the next date's are both in: the newest full day. */
export function newestAlphaDay(alpha: Readonly<Record<string, readonly AlphaRow[]>>): string | null {
  const dates = Object.keys(alpha).sort();
  for (let i = dates.length - 1; i >= 0; i--) if (alpha[nextDate(dates[i])]) return dates[i];
  return null;
}

/**
 * Each subnet's AlphaBurned growth between two reads (rao): a netuid missing at the start, or registered again in
 * between (a new subnet under an old netuid: its counter starts over), is left out, and so is a fall or no change.
 * The day reads are at each UTC day's first block, so a day's alpha runs from the end of its first block to the end of
 * the next day's: one block later than the TAO rows, which hold the counters before the first block.
 */
export function alphaDeltas(start: readonly AlphaRow[], end: readonly AlphaRow[]): Map<number, bigint> {
  const before = new Map(start.map((r) => [r[0], r]));
  const out = new Map<number, bigint>();
  for (const [n, reg, v] of end) {
    const b = before.get(n);
    if (!b || b[1] !== reg) continue;
    const d = BigInt(v) - BigInt(b[2]);
    if (d > ZERO) out.set(n, d);
  }
  return out;
}

/** An alpha amount in TAO at a pool's price now (SubnetTAO / SubnetAlphaIn); null without a pool. */
export function alphaInTao(alphaRao: bigint, taoRao: bigint, alphaInRao: bigint): number | null {
  if (alphaInRao <= ZERO || taoRao <= ZERO) return null;
  return taoOf((alphaRao * taoRao) / alphaInRao);
}

/** The Alpha panel: the newest full UTC day's alpha burned by subnet, valued at the head's prices, largest TAO first. */
export function alphaDay(days: Pick<BurnsDays, "alpha">, head: Pick<BurnsHead, "subnets">): { date: string; rows: AlphaDayRow[]; subnets: number; tao: number } | null {
  const date = newestAlphaDay(days.alpha);
  if (!date) return null;
  const d = alphaDeltas(days.alpha[date], days.alpha[nextDate(date)]);
  const sn = new Map(head.subnets.map((s) => [s[0], s]));
  const rows: AlphaDayRow[] = [];
  let tao = 0;
  for (const [n, rao] of d) {
    const s = sn.get(n);
    const v = s ? alphaInTao(rao, BigInt(s[2]), BigInt(s[3])) : null;
    if (v !== null) tao += v;
    rows.push({ netuid: n, name: s ? s[5] : `SN${n}`, logoV: s ? s[6] : "", alpha: taoOf(rao), tao: v });
  }
  rows.sort((a, b) => (b.tao ?? -1) - (a.tao ?? -1) || b.alpha - a.alpha || a.netuid - b.netuid);
  return { date, rows, subnets: rows.length, tao };
}

/**
 * Today so far, in TAO at the head's prices: each subnet's AlphaBurned at the head (or the browser's newest read) less
 * today's row, by the same rules as alphaDeltas. Null without today's row.
 */
export function alphaToday(days: Pick<BurnsDays, "alpha">, todayDate: string, now: readonly AlphaRow[], head: Pick<BurnsHead, "subnets">): { tao: number; subnets: number } | null {
  const start = days.alpha[todayDate];
  if (!start) return null;
  const d = alphaDeltas(start, now);
  const sn = new Map(head.subnets.map((s) => [s[0], s]));
  let tao = 0;
  for (const [n, rao] of d) {
    const s = sn.get(n);
    const v = s ? alphaInTao(rao, BigInt(s[2]), BigInt(s[3])) : null;
    if (v !== null) tao += v;
  }
  return { tao, subnets: d.size };
}

/** The head's own AlphaBurned rows (what alphaToday compares with today's row on the server). */
export function headAlphaRows(head: Pick<BurnsHead, "subnets">): AlphaRow[] {
  return head.subnets.map((s) => [s[0], s[1], s[4]] as const);
}

// ---------- formatting (never "n/a": callers leave a null out)

/** TAO with fixed decimals: 1090.0217 -> "1,090.02" (2). */
export function tau(x: number, decimals = 2): string {
  return Number.isFinite(x) ? num(x, decimals) : "";
}
/** TAO with 4 decimals, the ledger's: 0.144632693 -> "0.1446". */
export function tau4(x: number): string {
  return tau(x, 4);
}
/** A share: 0.2983 -> "29.8%". */
export function pct(x: number, decimals = 1): string {
  return Number.isFinite(x) ? `${(x * 100).toFixed(decimals)}%` : "";
}
/** Dollars, whole: 180047.2 -> "$180,047"; under $100, two decimals. */
export function usd(x: number): string {
  if (!Number.isFinite(x)) return "";
  return `$${Math.abs(x) < 100 ? num(x, 2) : num(x, 0)}`;
}
/** A block number: 9744748 -> "9,744,748". */
export function blockText(n: number): string {
  return num(n, 0);
}
/** The pool tax's rate: 1800 bps -> "18% a year". */
export function rateText(bps: number): string {
  return `${num(bps / 100, bps % 100 ? 2 : 0)}% a year`;
}
