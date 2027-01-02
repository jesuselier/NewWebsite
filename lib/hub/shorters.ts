// Shorter wallets (Dec 16, 2026, Jesus: "for the shorting tab it would be nice if we could click on the wallet that's
// shorting (the big ones) & have a breakdown of their PNL the past 30 days, what they're currently holding"): the reads
// and the numbers behind GET /swarm/api/hub/shorters, the breakdown the panel's 10 largest shorters open.
//
// What a wallet holds, at a block, from the chain alone: free and reserved TAO (System.Account), alpha on every subnet
// summed over its hotkeys (StakeInfoRuntimeApi.get_stake_info_for_coldkeys; Root, SN0, priced at 1) at each pool's
// price (SwapRuntimeApi.current_alpha_price_all), and what its open shorts return if closed (the panel's read:
// collateral plus each short's P&L, the close quote's refund). Dollars at the chain's own TAO price
// (SubtensorModule.TaoUsdPrice, its feed) at each block.
//
// The two blocks: now, the panel's own read (BtShorts.hash: one head POST pinned to it, nowCalls), and the day block
// 29 to 30 days back (dayBlockFor: the hub's day block convention, Supply's Net issued 30D, supply.ts dayBlocksAfter),
// whose prices are the hub's day sample and whose holdings are read once per wallet from the archive (thenCalls). The
// change between them splits exactly into three (walletView):
//   Price move     alpha held then x (price now - price then), per subnet held then (not Root, not a subnet number
//                  that now belongs to a newer subnet: a deregistered one)
//   Shorts P&L     the open shorts' P&L if closed now (from the day block on that is past LENDING_LAUNCH_BLOCK: its
//                  change, the open shorts' P&L now less the P&L of those open then)
//   Amount change  the rest: alpha bought, sold or moved, rewards, TAO sent or received, collateral posted
// Two snapshots cannot tell trades from transfers or rewards: only the total change is exact.
//
// Decoding the archive's answers: with the current runtime's codecs only when they give back every byte (decoded and
// encoded again, the same bytes) and every stake row's coldkey is one asked for (spec 490 and 507 StakeInfo are the
// same shape); otherwise CodecMismatch, and the caller reads that block's runtime and decodes with it.
//
// Pure: run-time imports from pure hub modules only, by .ts path (the tests load it with Node's type stripping).
import type { getDynamicBuilder } from "@polkadot-api/metadata-builders";
import { bytesToHex } from "./bittensorReader.ts";
import { BLOCKS_30D, BLOCKS_PER_DAY } from "./btHistory.ts";
import { SHORTERS_READ, topShorters, type BtShort, type BtShorts } from "./shorts.ts";

type Builder = ReturnType<typeof getDynamicBuilder>;
export type ShortersCall = [method: string, params: unknown[]];

/** The block shorting started on mainnet (runtime 506, Dec 15, 2026): no short is open at an earlier block. */
export const LENDING_LAUNCH_BLOCK = 9_729_691;
/** Calls in one POST at most (both public nodes and the archive refuse a bigger batch; shorts.ts MAX_CALLS). */
export const SHORTERS_MAX_CALLS = 50;
const RAO = 1e9;
const HASH = /^0x[0-9a-f]{64}$/i;

class ReadError extends Error {
  constructor(message: string) {
    super(`bittensor shorters: ${message}`);
    this.name = "ChainError";
  }
}

export class ShortersBadData extends Error {
  constructor(message: string) {
    super(`bittensor shorters: ${message}`);
    this.name = "BadData";
  }
}

/** An answer the given codecs do not read exactly (bytes left over, or a coldkey not asked for): read the block's own runtime. */
export class CodecMismatch extends Error {
  constructor(message: string) {
    super(`bittensor shorters: ${message}`);
    this.name = "CodecMismatch";
  }
}

/** A read held back (the archive's back-off, a retry gap, the group gap): never cached, asked again by a later request. */
export class ShortersDeferred extends Error {
  constructor(what: string) {
    super(`bittensor shorters: ${what} waits for a later ask (archive budget)`);
    this.name = "Deferred";
  }
}

const isDeferred = (e: unknown) => e instanceof Error && e.name === "Deferred";

/**
 * A gate in front of a read whose Data Cache miss reads the archive (the day block's prices and hash; review, Dec 16,
 * 2026): the last value it gave is kept in memory, a read of the same block already running on this instance is shared
 * (`inFlight`: the page's own day reads too), and after a failed read the block is not asked again for `retryMs`
 * (`retryAt` and `failed` share that gap with the page's reads when given). A Deferred failure (the read was held back
 * inside its cached function while the archive backs off) starts no gap. A held back ask rejects with ShortersDeferred.
 */
export function gatedRead<T>(deps: {
  read: (block: number) => Promise<T>;
  clock: () => number;
  retryMs: number;
  inFlight?: (block: number) => Promise<T | null> | undefined;
  retryAt?: (block: number) => number | undefined;
  failed?: (block: number, until: number) => void;
}): (block: number) => Promise<T> {
  let last: { block: number; value: T } | null = null;
  const mine = new Map<number, Promise<T>>();
  const own = new Map<number, number>();
  const retryAt = deps.retryAt ?? ((b: number) => own.get(b));
  const failed = deps.failed ?? ((b: number, until: number) => void own.set(b, until));
  return async (block) => {
    if (last && last.block === block) return last.value;
    const running = mine.get(block) ?? deps.inFlight?.(block);
    if (running) {
      const v = await running;
      if (v === null) throw new ShortersDeferred(`block ${block} (its read failed)`);
      return v;
    }
    const at = retryAt(block);
    if (at !== undefined && deps.clock() < at) throw new ShortersDeferred(`block ${block} (a failed read, asked again later)`);
    const p = deps
      .read(block)
      .then(
        (v) => {
          last = { block, value: v };
          return v;
        },
        (e: unknown) => {
          if (!isDeferred(e)) failed(block, deps.clock() + deps.retryMs);
          throw e;
        },
      )
      .finally(() => mine.delete(block));
    mine.set(block, p);
    return p;
  };
}

/**
 * The 30D entries' batch loader (one per instance; sources-shorters.ts): the misses of a day block asked within
 * `collectMs` of the first one are read as one group (`read`, one archive POST). A new group runs at most once every
 * `gapMs` and never while `backingOff()`; a group whose misses arrive while another group is being read (one request's
 * Data Cache lookups ending more than `collectMs` apart) is read right after it instead of being held back for the gap
 * (review, Dec 16, 2026). A held back group rejects with ShortersDeferred; two asks of one wallet share its read.
 */
export function batchLoader<E>(deps: {
  read: (dayBlock: number, hash: string, coldkeys: string[]) => Promise<Map<string, E>>;
  backingOff: () => boolean;
  clock: () => number;
  collectMs: number;
  gapMs: number;
  later?: (fn: () => void, ms: number) => void;
}): (dayBlock: number, coldkey: string, hash: string) => Promise<E> {
  type Item = { k: string; ok: (e: E) => void; fail: (e: unknown) => void };
  const waiting = new Map<number, { hash: string; items: Item[] }>();
  const inFlight = new Map<string, Promise<E>>();
  const later = deps.later ?? ((fn: () => void, ms: number) => void setTimeout(fn, ms));
  let lastAt = Number.NEGATIVE_INFINITY;
  let running: Promise<unknown> | null = null;

  function flush(dayBlock: number): void {
    const g = waiting.get(dayBlock);
    waiting.delete(dayBlock);
    if (!g) return;
    const keys = [...new Set(g.items.map((x) => x.k))];
    const before = running;
    const run = (async () => {
      if (before) await before.catch(() => undefined);
      else if (deps.clock() - lastAt < deps.gapMs) throw new ShortersDeferred(`day block ${dayBlock}, ${keys.length} wallets`);
      if (deps.backingOff()) throw new ShortersDeferred(`day block ${dayBlock}`);
      lastAt = deps.clock();
      return deps.read(dayBlock, g.hash, keys);
    })();
    running = run;
    const clear = () => {
      if (running === run) running = null;
    };
    run.then(clear, clear);
    run.then(
      (got) => {
        for (const x of g.items) {
          const e = got.get(x.k);
          if (e) x.ok(e);
          else x.fail(new ShortersBadData("a wallet asked is not in its group's answer"));
        }
      },
      (error) => {
        for (const x of g.items) x.fail(error);
      },
    );
  }

  return (dayBlock, coldkey, hash) => {
    const id = `${dayBlock} ${coldkey}`;
    const hit = inFlight.get(id);
    if (hit) return hit;
    const p = new Promise<E>((ok, fail) => {
      let g = waiting.get(dayBlock);
      if (!g) {
        g = { hash, items: [] };
        waiting.set(dayBlock, g);
        later(() => flush(dayBlock), deps.collectMs);
      }
      g.items.push({ k: coldkey, ok, fail });
    }).finally(() => inFlight.delete(id));
    inFlight.set(id, p);
    return p;
  };
}

/**
 * The 30D block for a read at `block`: the first multiple of 7,200 after block - 216,000, so 29 to 30 days back (the
 * hub's day block, whose prices are already a day sample: hub-bt-day-v1). dayBlockFor(9,736,490) = 9,525,600.
 */
export function dayBlockFor(block: number): number {
  return (Math.floor((block - BLOCKS_30D) / BLOCKS_PER_DAY) + 1) * BLOCKS_PER_DAY;
}

// ---------- decoding helpers

type Codec = { dec: (x: string) => unknown; enc: (v: never) => Uint8Array };

/** A value decoded with `codec` only when encoding it again gives the same bytes; else CodecMismatch. */
function exact(codec: Codec, hex: string, what: string): unknown {
  let v: unknown;
  try {
    v = codec.dec(hex);
  } catch {
    throw new CodecMismatch(`${what} does not decode`);
  }
  let again: string;
  try {
    again = bytesToHex(codec.enc(v as never));
  } catch {
    throw new CodecMismatch(`${what} does not encode again`);
  }
  if (again.toLowerCase() !== hex.toLowerCase()) throw new CodecMismatch(`${what}: ${(hex.length - again.length) / 2} bytes are not read`);
  return v;
}

/**
 * What a short gives back when it is closed now; null when the chain refuses (a short that is under water can't be
 * closed). A refusal carries four bytes of reason of which the codec keeps one, so it is never the same encoded again:
 * one such short took the breakdown away for everybody (Jan 2, 2027).
 */
function refundOf(codec: Codec, hex: string, what: string): bigint | null {
  if (/^0x01/.test(hex)) return null;
  const r = exact(codec, hex, what) as { success?: boolean; value?: { refund?: unknown } };
  return r && r.success === true && r.value ? big(r.value.refund, "refund") : null;
}

function big(x: unknown, what: string): bigint {
  if (typeof x === "bigint") return x;
  if (typeof x === "number" && Number.isInteger(x) && x >= 0) return BigInt(x);
  throw new ShortersBadData(`${what} is not an amount`);
}

function changesOf(answer: unknown, what: string): Map<string, string | null> {
  const sets = answer as { changes?: [string, string | null][] }[] | null;
  if (!Array.isArray(sets)) throw new ReadError(`${what}: state_queryStorageAt did not answer a list`);
  const out = new Map<string, string | null>();
  for (const set of sets) {
    if (!set || !Array.isArray(set.changes)) throw new ReadError(`${what}: state_queryStorageAt gave no changes`);
    for (const [k, v] of set.changes) if (typeof k === "string") out.set(k.toLowerCase(), typeof v === "string" ? v : null);
  }
  return out;
}

const tao = (x: bigint) => Number(x) / RAO;

/** One wallet's balances at a block: free + reserved TAO, and alpha per netuid summed over hotkeys (rao). */
export type Holdings = { free: bigint; reserved: bigint; alpha: Map<number, bigint> };

/**
 * get_stake_info_for_coldkeys' answer for `asked`, alpha by netuid per coldkey. Every row's coldkey must be one asked
 * for and its outer account's own (else CodecMismatch: the bytes were read with another runtime's layout).
 */
function stakesOf(b: Builder, hex: unknown, asked: string[], what: string): Map<string, Map<number, bigint>> {
  if (typeof hex !== "string") throw new ReadError(`${what}: get_stake_info_for_coldkeys gave no bytes`);
  const call = b.buildRuntimeCall("StakeInfoRuntimeApi", "get_stake_info_for_coldkeys");
  const list = exact(call.value as Codec, hex, `${what} stake info`) as [string, { coldkey: string; netuid: number; stake: bigint }[]][];
  const want = new Set(asked);
  const out = new Map<string, Map<number, bigint>>();
  if (!Array.isArray(list)) throw new CodecMismatch(`${what}: stake info is not a list`);
  for (const [k, rows] of list) {
    if (!want.has(k)) throw new CodecMismatch(`${what}: stake info for a coldkey not asked`);
    const m = out.get(k) ?? new Map<number, bigint>();
    for (const r of rows) {
      if (r.coldkey !== k) throw new CodecMismatch(`${what}: a stake row of another coldkey`);
      if (!Number.isInteger(r.netuid) || r.netuid < 0) throw new CodecMismatch(`${what}: a stake row without a netuid`);
      m.set(r.netuid, (m.get(r.netuid) ?? BigInt(0)) + big(r.stake, `${what} stake`));
    }
    out.set(k, m);
  }
  return out;
}

/** System.Account per coldkey (an absent key holds nothing) and TaoUsdPrice's feed (null when the runtime has none or it is 0). */
function accountsOf(b: Builder, answer: unknown, coldkeys: string[], hasUsd: boolean, what: string) {
  const acc = b.buildStorage("System", "Account");
  const usd = hasUsd ? b.buildStorage("SubtensorModule", "TaoUsdPrice") : null;
  const ch = changesOf(answer, what);
  const accounts = coldkeys.map((k) => {
    const raw = ch.get((acc.keys.enc(k) as string).toLowerCase());
    if (raw == null) return { free: BigInt(0), reserved: BigInt(0) };
    const a = exact(acc.value as Codec, raw, `${what} System.Account`) as { data?: { free?: unknown; reserved?: unknown } };
    if (!a || !a.data) throw new CodecMismatch(`${what}: System.Account has no balances`);
    return { free: big(a.data.free, `${what} free`), reserved: big(a.data.reserved, `${what} reserved`) };
  });
  let usdPrice: number | null = null;
  if (usd) {
    const raw = ch.get((usd.keys.enc() as string).toLowerCase());
    if (raw != null) {
      const p = exact(usd.value as Codec, raw, `${what} TaoUsdPrice`) as { feed?: unknown };
      const feed = p && p.feed !== undefined ? Number(big(p.feed, `${what} TaoUsdPrice`)) / RAO : 0;
      usdPrice = feed > 0 ? feed : null;
    }
  }
  return { accounts, usd: usdPrice, ch };
}

function hasItem(b: Builder, pallet: string, item: string): boolean {
  try {
    b.buildStorage(pallet, item);
    return true;
  } catch {
    return false;
  }
}

function storageKeys(b: Builder, coldkeys: string[], withUsd: boolean): string[] {
  const acc = b.buildStorage("System", "Account");
  return [...coldkeys.map((k) => acc.keys.enc(k) as string), ...(withUsd ? [b.buildStorage("SubtensorModule", "TaoUsdPrice").keys.enc() as string] : [])];
}

// ---------- now: one head POST pinned to the shorts read's hash

/** The shorts of `coldkeys` that the panel's read did not view or quote (not among the largest). */
export function unquoted(data: BtShorts, coldkeys: string[]): BtShort[] {
  const set = new Set(coldkeys);
  return data.shorts.filter((s) => set.has(s.owner) && s.pnlTao === null && !s.quoteErr);
}

/**
 * The head POST for the shorter wallets, pinned to the shorts read's hash: System.Account x the wallets and TaoUsdPrice
 * (one state_queryStorageAt), get_stake_info_for_coldkeys (one call), current_alpha_price_all, and for each of their
 * shorts the panel did not view (not among the largest) position and quote_close_short: 3 + 2Q calls.
 */
export function nowCalls(b: Builder, data: BtShorts, coldkeys: string[]): ShortersCall[] {
  if (!HASH.test(data.hash)) throw new ReadError("the shorts read has no hash");
  const hash = data.hash;
  const info = b.buildRuntimeCall("StakeInfoRuntimeApi", "get_stake_info_for_coldkeys");
  const prices = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const view = b.buildRuntimeCall("LendingRuntimeApi", "position");
  const quote = b.buildRuntimeCall("LendingRuntimeApi", "quote_close_short");
  const extra = unquoted(data, coldkeys);
  return [
    ["state_queryStorageAt", [storageKeys(b, coldkeys, true), hash]],
    ["state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkeys", bytesToHex(info.args.enc([coldkeys])), hash]],
    ["state_call", ["SwapRuntimeApi_current_alpha_price_all", bytesToHex(prices.args.enc([])), hash]],
    ...extra.map((s): ShortersCall => ["state_call", ["LendingRuntimeApi_position", bytesToHex(view.args.enc([s.owner, s.netuid])), hash]]),
    ...extra.map((s): ShortersCall => ["state_call", ["LendingRuntimeApi_quote_close_short", bytesToHex(quote.args.enc([s.owner, s.netuid])), hash]]),
  ];
}

/** A short the panel did not view, filled in by the head POST: its rate and end window, its close quote. */
export type ShortFill = { rateBps: number; endsFrom: number; pnlTao: number | null; quoteErr: boolean };

export type NowRead = {
  block: number;
  hash: string;
  ts: number;
  usd: number | null;
  /** TAO per alpha, every subnet the chain prices (Root left out: it is 1). */
  prices: Map<number, number>;
  holdings: Map<string, Holdings>;
  /** By `${netuid}:${owner}`. */
  fills: Map<string, ShortFill>;
};

const fillKey = (netuid: number, owner: string) => `${netuid}:${owner}`;

/** The head POST's answers, read with the head's own codecs (any mismatch is bad data there, never cached). */
export function decodeNow(b: Builder, data: BtShorts, coldkeys: string[], answers: unknown[]): NowRead {
  const extra = unquoted(data, coldkeys);
  if (answers.length !== 3 + 2 * extra.length) throw new ReadError(`the head POST answered ${answers.length} calls`);
  try {
    const { accounts, usd } = accountsOf(b, answers[0], coldkeys, true, `block ${data.block}`);
    const stakes = stakesOf(b, answers[1], coldkeys, `block ${data.block}`);
    const pc = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
    if (typeof answers[2] !== "string") throw new ReadError("current_alpha_price_all gave no bytes");
    const list = exact(pc.value as Codec, answers[2], "alpha prices") as { netuid: number; price: unknown }[];
    const prices = new Map<number, number>();
    for (const p of list) if (p.netuid !== 0) prices.set(p.netuid, Number(big(p.price, `SN${p.netuid} price`)) / RAO);
    const holdings = new Map<string, Holdings>();
    coldkeys.forEach((k, i) => holdings.set(k, { free: accounts[i].free, reserved: accounts[i].reserved, alpha: stakes.get(k) ?? new Map() }));
    const view = b.buildRuntimeCall("LendingRuntimeApi", "position");
    const quote = b.buildRuntimeCall("LendingRuntimeApi", "quote_close_short");
    const fills = new Map<string, ShortFill>();
    extra.forEach((s, i) => {
      const v = answers[3 + i];
      const q = answers[3 + extra.length + i];
      if (typeof v !== "string" || typeof q !== "string") throw new ReadError(`SN${s.netuid} position or quote gave no bytes`);
      const pv = exact(view.value as Codec, v, `SN${s.netuid} position`) as { rate_bps?: unknown; ends_from?: unknown } | undefined;
      if (!pv) throw new ShortersBadData(`SN${s.netuid}: the chain has no position view for a stored short`);
      const refund = refundOf(quote.value as Codec, q, `SN${s.netuid} quote`);
      fills.set(fillKey(s.netuid, s.owner), {
        rateBps: Number(pv.rate_bps),
        endsFrom: Number(pv.ends_from),
        // refund less the stored collateral, as the panel's P&L column (shorts.ts buildShorts)
        pnlTao: refund === null ? null : tao(refund) - s.collateralTao,
        quoteErr: refund === null,
      });
    });
    return { block: data.block, hash: data.hash, ts: data.ts, usd, prices, holdings, fills };
  } catch (e) {
    // the head's own runtime: a mismatch here is not another runtime's layout, it is an answer that does not decode
    if (e instanceof CodecMismatch) throw new ShortersBadData(`block ${data.block}: ${e.message.replace(/^bittensor shorters: /, "")}`);
    throw e;
  }
}

// ---------- 30D: the archive at the day block, one group of wallets at a time

/** One wallet at the day block, as its cached entry keeps it (hub-bt-shorter-30d-v1): JSON numbers only. */
export type ThenEntry = {
  /** TAO, free and reserved. */
  free: number;
  reserved: number;
  /** The chain's TAO price at the block (the same for every wallet of a day block); null when it has none. */
  taoUsd: number | null;
  /** [netuid, alpha] summed over hotkeys, by netuid. */
  rows: [number, number][];
  /** From LENDING_LAUNCH_BLOCK on: its shorts open at the block, [netuid, alpha, collateral, refund if closed then]. */
  shorts?: [number, number, number, number][];
};

/** The first archive POST for a group: the balances and TaoUsdPrice (and, from the launch block, the holders' positions list), and the stake info. */
export function thenCalls(b: Builder, hash: string, dayBlock: number, coldkeys: string[]): ShortersCall[] {
  const info = b.buildRuntimeCall("StakeInfoRuntimeApi", "get_stake_info_for_coldkeys");
  const keys = storageKeys(b, coldkeys, hasItem(b, "SubtensorModule", "TaoUsdPrice"));
  if (dayBlock >= LENDING_LAUNCH_BLOCK) {
    const hp = b.buildStorage("Lending", "HolderPositions");
    keys.push(...coldkeys.map((k) => hp.keys.enc(k) as string));
  }
  return [
    ["state_queryStorageAt", [keys, hash]],
    ["state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkeys", bytesToHex(info.args.enc([coldkeys])), hash]],
  ];
}

/** The shorts open at the day block of a group, from Lending.HolderPositions (from the launch block on only). */
export function thenShortKeys(b: Builder, dayBlock: number, coldkeys: string[], first: unknown[]): { netuid: number; owner: string }[] {
  if (dayBlock < LENDING_LAUNCH_BLOCK) return [];
  const hp = b.buildStorage("Lending", "HolderPositions");
  const ch = changesOf(first[0], `day block ${dayBlock}`);
  const out: { netuid: number; owner: string }[] = [];
  for (const k of coldkeys) {
    const raw = ch.get((hp.keys.enc(k) as string).toLowerCase());
    if (raw == null) continue;
    const list = exact(hp.value as Codec, raw, `day block ${dayBlock} HolderPositions`) as unknown[];
    if (!Array.isArray(list)) throw new CodecMismatch(`day block ${dayBlock}: HolderPositions is not a list`);
    for (const x of list) {
      // (kind, netuid): only the shorts
      const [kind, netuid] = Array.isArray(x) ? x : [null, null];
      const type = kind && typeof kind === "object" ? (kind as { type?: unknown }).type : kind;
      if (type === "Short" && Number.isInteger(netuid)) out.push({ netuid: netuid as number, owner: k });
    }
  }
  return out;
}

/**
 * Calls in one archive POST of the second part (from the launch block on: one close quote per short open at the day
 * block, 1 + S calls in all): POSTs of this many at most, one after another through the hub's archive limiter, so a
 * group with dozens of shorts is never one large historical batch (review, Dec 16, 2026).
 */
export const THEN_SHORT_CALLS_PER_POST = 20;

/** The second archive POST, from the launch block on: each open short's stored position and its close quote at the day block. */
export function thenShortCalls(b: Builder, hash: string, keys: { netuid: number; owner: string }[]): ShortersCall[] {
  if (!keys.length) return [];
  const pos = b.buildStorage("Lending", "Positions");
  const quote = b.buildRuntimeCall("LendingRuntimeApi", "quote_close_short");
  return [
    ["state_queryStorageAt", [keys.map((x) => pos.keys.enc(x.netuid, x.owner) as string), hash]],
    ...keys.map((x): ShortersCall => ["state_call", ["LendingRuntimeApi_quote_close_short", bytesToHex(quote.args.enc([x.owner, x.netuid])), hash]]),
  ];
}

/**
 * A group's entries from its archive answers, read with `b` (CodecMismatch when they are another runtime's layout).
 * `first` answers thenCalls, `second` thenShortCalls (empty before the launch block).
 */
export function decodeThen(
  b: Builder,
  dayBlock: number,
  coldkeys: string[],
  first: unknown[],
  shortKeys: { netuid: number; owner: string }[],
  second: unknown[],
): Map<string, ThenEntry> {
  const what = `day block ${dayBlock}`;
  if (first.length !== 2) throw new ReadError(`${what}: the group POST answered ${first.length} calls`);
  const { accounts, usd } = accountsOf(b, first[0], coldkeys, hasItem(b, "SubtensorModule", "TaoUsdPrice"), what);
  const stakes = stakesOf(b, first[1], coldkeys, what);
  const shorts = new Map<string, [number, number, number, number][]>();
  if (shortKeys.length) {
    if (second.length !== 1 + shortKeys.length) throw new ReadError(`${what}: the positions POST answered ${second.length} calls`);
    const pos = b.buildStorage("Lending", "Positions");
    const quote = b.buildRuntimeCall("LendingRuntimeApi", "quote_close_short");
    const ch = changesOf(second[0], what);
    shortKeys.forEach((x, i) => {
      const raw = ch.get((pos.keys.enc(x.netuid, x.owner) as string).toLowerCase());
      if (raw == null) throw new ShortersBadData(`${what}: SN${x.netuid} is listed for a holder but has no position`);
      const p = exact(pos.value as Codec, raw, `${what} SN${x.netuid} position`) as { q?: unknown; collateral?: unknown };
      const q = second[1 + i];
      if (typeof q !== "string") throw new ReadError(`${what}: SN${x.netuid} quote gave no bytes`);
      const collateral = big(p.collateral, "collateral");
      // a quote the runtime refused: the short counts at its collateral (no P&L) on that day
      const refund = refundOf(quote.value as Codec, q, `${what} SN${x.netuid} quote`) ?? collateral;
      const list = shorts.get(x.owner) ?? [];
      list.push([x.netuid, tao(big(p.q, "q")), tao(collateral), tao(refund)]);
      shorts.set(x.owner, list);
    });
  }
  const out = new Map<string, ThenEntry>();
  coldkeys.forEach((k, i) => {
    const rows = [...(stakes.get(k) ?? new Map<number, bigint>()).entries()]
      .filter(([, a]) => a > BigInt(0))
      .sort((x, y) => x[0] - y[0])
      .map(([n, a]): [number, number] => [n, tao(a)]);
    const e: ThenEntry = { free: tao(accounts[i].free), reserved: tao(accounts[i].reserved), taoUsd: usd, rows };
    if (dayBlock >= LENDING_LAUNCH_BLOCK) e.shorts = shorts.get(k) ?? [];
    out.set(k, e);
  });
  return out;
}

// ---------- the route's answer (numbers only: the client formats it with lib/hub/charts/shorts.ts)

/** [netuid, alpha, value now, P&L if closed (null: no quote), collateral, rate bps (null: not viewed), opened at, ends from, overdue (1)?] */
export type AnswerShort = [number, number, number, number | null, number, number | null, number, number, 1?];
/** [netuid, alpha then, alpha now, deregistered (1)?]: a deregistered subnet's old alpha is its own row, alpha now 0. */
export type AnswerSubnet = [number, number, number, 1?];

export type AnswerWallet = {
  k: string;
  /** Held nothing at the day block (no TAO, no alpha, no short). */
  new?: true;
  /** TAO, free and reserved: [then (null when the 30D part is missing), now]. */
  free: [number | null, number];
  subnets: AnswerSubnet[];
  shorts: AnswerShort[];
  /** From the launch block on, with the 30D part: [netuid, alpha, collateral, refund] open at the day block. */
  shortsThen?: [number, number, number, number][];
};

export type ShortersAnswer = {
  v: 1;
  /** Every wallet has its 30D part. */
  complete: boolean;
  now: { block: number; ts: number; usd: number | null };
  /** The day block (present when any wallet has its 30D part). */
  then?: { block: number; ts: number; usd: number | null };
  names: Record<string, string>;
  /** TAO per alpha: [then, now], null where the chain has no price (Root left out: it is 1). */
  prices: Record<string, [number | null, number | null]>;
  wallets: AnswerWallet[];
};

export type SnapshotInfo = { names: ReadonlyMap<number, string>; registeredAt: ReadonlyMap<number, number> };

/**
 * The answer from the panel's read, the head POST, the day sample and the wallets' 30D entries (the ones the archive
 * gave so far). A subnet whose number now belongs to a newer one (registered after the day block, or gone from the
 * snapshot) is deregistered for the 30D part. Without the snapshot (its registrations) no wallet gets a 30D part.
 */
export function buildAnswer(input: {
  shorts: BtShorts;
  coldkeys: string[];
  now: NowRead;
  then: { block: number; ts: number; prices: ReadonlyMap<number, number> } | null;
  entries: ReadonlyMap<string, ThenEntry>;
  snapshot: SnapshotInfo | null;
}): ShortersAnswer {
  const { shorts: data, now, then, snapshot } = input;
  const dayBlock = then ? then.block : 0;
  const netuids = new Set<number>();
  let usdThen: number | null = null;
  let any30 = false;
  const wallets = input.coldkeys.map((k): AnswerWallet => {
    const h = now.holdings.get(k);
    if (!h) throw new ShortersBadData(`no holdings now for a wallet asked`);
    const e = then && snapshot ? input.entries.get(k) : undefined;
    if (e) {
      any30 = true;
      if (e.taoUsd !== null) usdThen = e.taoUsd;
    }
    const thenRows = new Map(e ? e.rows : []);
    const all = [...new Set([...thenRows.keys(), ...[...h.alpha.entries()].filter(([, a]) => a > BigInt(0)).map(([n]) => n)])].sort((a, b) => a - b);
    const subnets: AnswerSubnet[] = [];
    for (const n of all) {
      const aThen = thenRows.get(n) ?? 0;
      const aNow = tao(h.alpha.get(n) ?? BigInt(0));
      netuids.add(n);
      const reg = snapshot ? snapshot.registeredAt.get(n) : undefined;
      const dereg = n !== 0 && aThen > 0 && (reg === undefined || reg > dayBlock);
      if (dereg) {
        subnets.push([n, aThen, 0, 1]);
        if (aNow > 0) subnets.push([n, 0, aNow]);
      } else subnets.push([n, aThen, aNow]);
    }
    const mine = data.shorts.filter((s) => s.owner === k);
    const shorts = mine.map((s): AnswerShort => {
      const f = now.fills.get(fillKey(s.netuid, s.owner));
      const row: AnswerShort = [
        s.netuid,
        s.alpha,
        s.valueTao,
        f ? f.pnlTao : s.pnlTao,
        s.collateralTao,
        f ? f.rateBps : s.rateBps,
        s.openedAt,
        f ? f.endsFrom : (s.endsFrom ?? s.openedAt + data.params.durationBlocks),
      ];
      if (s.overdue) row.push(1);
      return row;
    });
    const w: AnswerWallet = { k, free: [e ? e.free + e.reserved : null, tao(h.free + h.reserved)], subnets, shorts };
    if (e && e.shorts) w.shortsThen = e.shorts;
    if (e && e.free + e.reserved === 0 && !e.rows.some(([, a]) => a > 0) && !(e.shorts && e.shorts.length)) w.new = true;
    return w;
  });
  const names: Record<string, string> = {};
  const prices: Record<string, [number | null, number | null]> = {};
  for (const n of [...netuids, ...data.shorts.filter((s) => input.coldkeys.includes(s.owner)).map((s) => s.netuid)].sort((a, b) => a - b)) {
    const name = snapshot ? snapshot.names.get(n) : undefined;
    if (name && name.trim() && name !== `SN${n}`) names[n] = name;
    if (n === 0 || !netuids.has(n)) continue;
    prices[n] = [then && any30 ? (then.prices.get(n) ?? null) : null, now.prices.get(n) ?? null];
  }
  const out: ShortersAnswer = {
    v: 1,
    complete: any30 && wallets.every((w) => w.free[0] !== null),
    now: { block: now.block, ts: now.ts, usd: now.usd },
    names,
    prices,
    wallets,
  };
  if (then && any30) out.then = { block: then.block, ts: then.ts, usd: usdThen };
  return out;
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const numOrNull = (n: unknown) => n === null || isNum(n);
const isBlock = (b: unknown) => !!b && typeof b === "object" && isNum((b as { block?: unknown }).block) && isNum((b as { ts?: unknown }).ts) && numOrNull((b as { usd?: unknown }).usd);

/** The route's answer as the browser reads it: its shape checked (numbers where numbers go), else null. */
export function parseShortersAnswer(x: unknown): ShortersAnswer | null {
  const a = x as ShortersAnswer;
  if (!a || typeof a !== "object" || a.v !== 1 || typeof a.complete !== "boolean" || !isBlock(a.now)) return null;
  if (a.then !== undefined && !isBlock(a.then)) return null;
  if (!a.names || typeof a.names !== "object" || !a.prices || typeof a.prices !== "object" || !Array.isArray(a.wallets)) return null;
  if (!Object.values(a.names).every((n) => typeof n === "string")) return null;
  if (!Object.values(a.prices).every((p) => Array.isArray(p) && p.length === 2 && p.every(numOrNull))) return null;
  for (const w of a.wallets as unknown[]) {
    const x = w as AnswerWallet;
    if (!x || typeof x.k !== "string" || !Array.isArray(x.free) || x.free.length !== 2 || !numOrNull(x.free[0]) || !isNum(x.free[1])) return null;
    if (!Array.isArray(x.subnets) || !x.subnets.every((s) => Array.isArray(s) && isNum(s[0]) && isNum(s[1]) && isNum(s[2]))) return null;
    const short = (s: unknown) => {
      const r = s as unknown[];
      return Array.isArray(r) && r.length >= 8 && [0, 1, 2, 4, 6, 7].every((i) => isNum(r[i])) && numOrNull(r[3]) && numOrNull(r[5]);
    };
    if (!Array.isArray(x.shorts) || !x.shorts.every(short)) return null;
    if (x.shortsThen !== undefined && !(Array.isArray(x.shortsThen) && x.shortsThen.every((s) => Array.isArray(s) && s.length === 4 && s.every(isNum)))) return null;
  }
  return a;
}

// ---------- one wallet's breakdown (what the detail shows; tests check the identity)

export type HoldingRow = {
  kind: "free" | "shorts" | "sn";
  netuid?: number;
  dereg?: boolean;
  aThen: number;
  aNow: number;
  /** TAO per alpha (Root 1); null where the chain has none. */
  pThen: number | null;
  pNow: number | null;
  /** Values, TAO. */
  then: number;
  now: number;
  /** alpha then x (price now - price then); null where it does not apply (not held then, Root, deregistered, TAO, shorts). */
  pm: number | null;
};

export type WalletShort = {
  netuid: number;
  alpha: number;
  value: number;
  pnl: number | null;
  collateral: number;
  rateBps: number | null;
  openedAt: number;
  endsFrom: number;
  overdue: boolean;
};

export type WalletView = {
  k: string;
  has30: boolean;
  isNew: boolean;
  now: { block: number; ts: number; usd: number | null };
  then: { block: number; ts: number; usd: number | null } | null;
  totalNow: number;
  totalThen: number | null;
  /** Value now less value then; null without the 30D part. */
  change: number | null;
  priceMove: number | null;
  amountChange: number | null;
  /** The open shorts' P&L if closed (from the launch block on, with the 30D part: its change since the day block). */
  shortsPnl: number;
  /** Shorts P&L is a change since the day block (shorts could be open then: the day block is past the launch block). */
  pnlSince: boolean;
  /** Shares of value now. */
  alphaNow: number;
  freeNow: number;
  shortsNow: number;
  rows: HoldingRow[];
  shorts: WalletShort[];
};

// ---------- which row of the table shows the open wallet (charts/ShortWallet.tsx; pure, so the tests run it)

/** The open wallet: its address and the netuid of the row it was opened from (a wallet has one short per subnet). */
export type OpenWallet = { k: string; n: number };

/**
 * The row that hosts the open wallet's breakdown, by address and netuid, never by a row's place (review, Dec 16, 2026:
 * the hub's refresh re-sorts the rows): the row it was opened from while the table still has it, else the wallet's
 * first row; null when the page copy does not list the wallet (or shows none of its rows). `rows[w]` holds the netuids
 * of wallet w's rows in table order.
 */
export function hostRow(open: OpenWallet | null, wallets: readonly string[], rows: readonly (readonly number[])[]): { w: number; n: number } | null {
  if (!open) return null;
  const w = wallets.indexOf(open.k);
  const ns = w < 0 ? undefined : rows[w];
  if (!ns || !ns.length) return null;
  return { w, n: ns.includes(open.n) ? open.n : ns[0] };
}

/** A wallet worth less than this at the day block (TAO, the dust row's limit) is New: no change or percent is shown. */
export const NEW_UNDER_TAO = 0.01;

/** A wallet of the answer as the detail shows it; null when it is not in the answer. */
export function walletView(a: ShortersAnswer, k: string): WalletView | null {
  const w = a.wallets.find((x) => x.k === k);
  if (!w) return null;
  const has30 = w.free[0] !== null && a.then !== undefined;
  const price = (n: number, at: 0 | 1): number | null => (n === 0 ? 1 : (a.prices[n]?.[at] ?? null));
  const shorts: WalletShort[] = w.shorts
    .map((s) => ({ netuid: s[0], alpha: s[1], value: s[2], pnl: s[3], collateral: s[4], rateBps: s[5], openedAt: s[6], endsFrom: s[7], overdue: s[8] === 1 }))
    .sort((x, y) => y.value - x.value || x.netuid - y.netuid);
  const claimNow = shorts.reduce((t, s) => t + s.collateral + (s.pnl ?? 0), 0);
  const pnlNow = shorts.reduce((t, s) => t + (s.pnl ?? 0), 0);
  const thenShorts = has30 && w.shortsThen ? w.shortsThen : [];
  const claimThen = thenShorts.reduce((t, s) => t + s[3], 0);
  const pnlThen = thenShorts.reduce((t, s) => t + (s[3] - s[2]), 0);
  const freeThen = has30 ? (w.free[0] as number) : 0;
  const freeNow = w.free[1];
  const rows: HoldingRow[] = [
    { kind: "free", aThen: 0, aNow: 0, pThen: null, pNow: null, then: freeThen, now: freeNow, pm: null },
    { kind: "shorts", aThen: 0, aNow: 0, pThen: null, pNow: null, then: claimThen, now: claimNow, pm: null },
  ];
  for (const [n, aThen0, aNow, dereg] of w.subnets) {
    const aThen = has30 ? aThen0 : 0;
    if (!(aThen > 0) && !(aNow > 0)) continue;
    const pThen = has30 ? price(n, 0) : null;
    const pNow = dereg ? null : price(n, 1);
    const vThen = aThen > 0 && pThen !== null ? aThen * pThen : 0;
    const vNow = aNow > 0 && pNow !== null ? aNow * pNow : 0;
    const pm = n !== 0 && !dereg && aThen > 0 && pThen !== null && pNow !== null ? aThen * (pNow - pThen) : null;
    rows.push({ kind: "sn", netuid: n, dereg: dereg === 1 || undefined, aThen, aNow, pThen, pNow, then: vThen, now: vNow, pm });
  }
  const totalNow = rows.reduce((t, r) => t + r.now, 0);
  const totalThen = has30 ? rows.reduce((t, r) => t + r.then, 0) : null;
  const alphaNow = rows.filter((r) => r.kind === "sn").reduce((t, r) => t + r.now, 0);
  const priceMove = has30 ? rows.reduce((t, r) => t + (r.pm ?? 0), 0) : null;
  const shortsPnl = has30 && w.shortsThen ? pnlNow - pnlThen : pnlNow;
  const change = totalThen === null ? null : totalNow - totalThen;
  const amountChange = change === null || priceMove === null ? null : change - priceMove - shortsPnl;
  return {
    k: w.k,
    has30,
    // nothing at the day block, or dust only (a percent of 500 rao would read in the millions: review, Dec 16, 2026)
    isNew: has30 && (w.new === true || (totalThen !== null && totalThen < NEW_UNDER_TAO)),
    now: a.now,
    then: has30 && a.then ? a.then : null,
    totalNow,
    totalThen,
    change,
    priceMove,
    amountChange,
    shortsPnl,
    pnlSince: has30 && w.shortsThen !== undefined,
    alphaNow,
    freeNow,
    shortsNow: claimNow,
    rows,
    shorts,
  };
}

// ---------- the route: what it reads, in what order, and how long it waits (the reads are injected: sources-shorters.ts)

/** The route waits this long for the 30D part, then answers with what it has (complete: false) and keeps reading. */
export const SHORTERS_WAIT_MS = 9_000;

export type ShortersDeps = {
  /** The panel's read (hub-bt-shorts-v2), or null when there is none. */
  shorts: () => Promise<BtShorts | null>;
  /** The head POST pinned to the read's hash (throws when the node no longer has that block). */
  now: (data: BtShorts, coldkeys: string[]) => Promise<NowRead>;
  /** Subnet names and registration blocks (the hub's snapshot), or null. */
  snapshot: () => Promise<SnapshotInfo | null>;
  /** The day block's prices (the hub's day sample). */
  daySample: (block: number) => Promise<{ block: number; ts: number; prices: [number, number][] }>;
  blockHash: (block: number) => Promise<string>;
  /** One wallet's 30D entry (cached; its misses read in groups). */
  entry: (dayBlock: number, coldkey: string, hash: string) => Promise<ThenEntry>;
  wait: (ms: number) => Promise<void>;
  clock: () => number;
};

export type ShortersResult =
  | { kind: "ok"; answer: ShortersAnswer; /** An earlier answer served because this read failed. */ fallback: boolean; rest: Promise<unknown> }
  | { kind: "down" };

/**
 * The route's answer: the panel's read and its SHORTERS_READ largest shorters, the head POST, then the 30D part for at
 * most `waitMs` (the day sample, the day block's hash, each wallet's entry); what is not in by then is left out
 * (complete: false) and `rest` settles when those reads end. No read, or a head read that fails (the node no longer
 * has the block): `last`, this instance's previous answer, else down.
 */
export async function readShorters(deps: ShortersDeps, opts: { waitMs: number; last: ShortersAnswer | null }): Promise<ShortersResult> {
  const fallback = (): ShortersResult => (opts.last ? { kind: "ok", answer: opts.last, fallback: true, rest: Promise.resolve() } : { kind: "down" });
  let data: BtShorts | null;
  try {
    data = await deps.shorts();
  } catch {
    data = null;
  }
  if (!data || !HASH.test(data.hash)) return fallback();
  const coldkeys = topShorters(data, SHORTERS_READ).map((t) => t.owner);
  let now: NowRead;
  try {
    now = await deps.now(data, coldkeys);
  } catch {
    return fallback();
  }
  let snapshot: SnapshotInfo | null = null;
  try {
    snapshot = await deps.snapshot();
  } catch {
    snapshot = null;
  }
  // the wait for the 30D part starts after the head read, so a slow cold head read does not use it up (review, Dec 16)
  const started = deps.clock();
  const dayBlock = dayBlockFor(data.block);
  const entries = new Map<string, ThenEntry>();
  let sample: { block: number; ts: number; prices: [number, number][] } | null = null;
  const rest: Promise<unknown> =
    snapshot && coldkeys.length
      ? (async () => {
          const s = await deps.daySample(dayBlock);
          if (s.block !== dayBlock) throw new ShortersBadData(`the day sample is for block ${s.block}`);
          const hash = await deps.blockHash(dayBlock);
          sample = s;
          await Promise.allSettled(coldkeys.map((k) => deps.entry(dayBlock, k, hash).then((e) => void entries.set(k, e))));
        })().catch(() => undefined)
      : Promise.resolve();
  const left = Math.max(0, opts.waitMs - (deps.clock() - started));
  await Promise.race([rest, deps.wait(left)]);
  const got = sample as { block: number; ts: number; prices: [number, number][] } | null;
  let answer: ShortersAnswer;
  try {
    answer = buildAnswer({
      shorts: data,
      coldkeys,
      now,
      then: got ? { block: got.block, ts: got.ts, prices: new Map(got.prices) } : null,
      entries: new Map(entries),
      snapshot,
    });
  } catch {
    // reads that do not fit together (bad data): the last answer, else down; never a 500 without the route's headers
    return fallback();
  }
  return { kind: "ok", answer, fallback: false, rest };
}

/** The answer is a member's (Dec 28, 2026): no cache on the way may keep it for the next visitor. The reads behind it are cached. */
const MEMBERS = "private, no-store";

/** The route's answer and headers. */
export function shortersResponse(r: ShortersResult): { status: number; body: string; headers: Record<string, string> } {
  const base = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  if (r.kind === "down") return { status: 503, body: JSON.stringify({ error: "unavailable" }), headers: { ...base, "Cache-Control": MEMBERS } };
  return {
    status: 200,
    body: JSON.stringify(r.answer),
    headers: { ...base, "Cache-Control": MEMBERS },
  };
}
