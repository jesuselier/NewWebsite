// Subnet shorts (Dec 16, 2026, Jesus: "see if it can find shorting on Bittensor & the current active trades for
// shorting"): every open short on the chain's Lending pallet (shorting went live on mainnet on Dec 15, 2026, runtime
// 506), read at the public node's finalized head, and the panel's numbers built from it.
//
// What is a short on chain (subtensor v507, pallets/lending): one Lending.Positions entry per (netuid, coldkey), removed
// by every way a short ends (the holder's close, the end window, a default, a dissolution), so the open shorts are the
// map's keys. No runtime call lists them all; LendingRuntimeApi gives each one's view (`position`: value, rate, end
// blocks), its close quote (`quote_close_short`) and each subnet's market (`market_v2`: spot, pool, cap room, base rate).
// Every limit the panel shows is read from storage at the same block (ShortParamsStore, LendingParamsStore), never
// taken from the launch announcement, whose minimum and rate were already not what the chain did on Dec 16, 2026.
//
// The read, head state only (readShortsRaw), every call pinned to one finalized hash:
//   POST A  chain_getFinalizedHead + state_getRuntimeVersion; then the spec's codecs (lib/hub/chain.ts builderFor:
//           shared with the snapshot, so a warm instance asks nothing more)
//   POST B  chain_getHeader, one state_queryStorageAt for Timestamp.Now and the four plain Lending items, and
//           state_getKeysPaged over Lending.Positions (1,000 keys a page; another page only when one comes back full)
//   POST C  state_queryStorageAt for every Positions value and each shorted subnet's three cap counters, market_v2 per
//           shorted subnet and, while there are VIEW_MAX shorts or fewer, position and quote_close_short per short
//   (POST D only above VIEW_MAX shorts: position and quote for the SHORTS_ROWS largest by value, the table's)
// 6 + S + 2N calls (S subnets, N shorts; 35 at block 9,732,052). No POST carries more than MAX_CALLS calls: both public
// nodes refuse a bigger batch outright, so C (1 + S + 2N calls) goes as 2 POSTs above 50 calls (19 shorts on 12
// subnets), 3 above 100. Any JSON-RPC error throws (the cached entry keeps its last good read); a close
// quote the runtime refuses (its Result is an Err) is kept as such, not thrown.
//
// Pure: run-time imports from pure hub modules only (by .ts path), so the tests load it with Node's type stripping.
import type { getDynamicBuilder } from "@polkadot-api/metadata-builders";
import { bytesToHex, type ReaderRpc } from "./bittensorReader.ts";
import { blockTime } from "./blockTime.ts";

type Builder = ReturnType<typeof getDynamicBuilder>;

/** Rows the panel's table shows at most (the largest by value). */
export const SHORTS_ROWS = 25;
/** Up to this many shorts every one's position view and close quote are read; above it those of the SHORTS_ROWS largest by
 * value, the ones the table shows (Dec 31, 2026: 139 shorts, and a page waits 8 s for all of it). The tiles count every short. */
export const VIEW_MAX = 50;
/** A block's time, the chain's target: block numbers to UTC estimates (Opened, Ends). */
export const BLOCK_MS = 12_000;
/**
 * Calls in one POST at most. Both public nodes (entrypoint-finney and lite) answer a JSON-RPC batch of 51 calls or
 * more with one error object instead of a list (-32010 "The batch request was too large", "Exceeded max limit of 50",
 * probed Dec 16, 2026), the archive's limit too (chain.ts ARCHIVE_BATCH_MAX).
 */
export const MAX_CALLS = 50;
/**
 * Shorter wallets (Dec 16, 2026, Jesus: "click on the wallet that's shorting (the big ones) & have a breakdown of their
 * PNL the past 30 days, what they're currently holding"): the owners of the SHORTERS_TOP largest open short values open
 * a breakdown; the breakdown's route reads SHORTERS_READ, so a wallet the page offered is almost always in its answer
 * when the ranks near the cut change between the two reads (lib/hub/shorters.ts).
 */
export const SHORTERS_TOP = 10;
export const SHORTERS_READ = 12;
const PAGE = 1000;
const Q64 = BigInt(2) ** BigInt(64);
const RAO = 1e9;

class ReadError extends Error {
  constructor(message: string) {
    super(`bittensor shorts: ${message}`);
    this.name = "ChainError";
  }
}

class BadData extends Error {
  constructor(message: string) {
    super(`bittensor shorts: ${message}`);
    this.name = "BadData";
  }
}

const HASH = /^0x[0-9a-f]{64}$/i;

// ---------- the raw read

export type RawPosition = {
  q: bigint;
  proceeds: bigint;
  collateral: bigint;
  openedAt: number;
  overdue: boolean;
  kind: "Lift" | "Mint";
  lifted: bigint;
  /** The frozen interest base; null when the chain uses the proceeds. */
  interestBase: bigint | null;
};
export type RawMarket = { poolTao: bigint; spotBits: bigint; capRoom: bigint; baseRateBps: number };
export type RawView = { notional: bigint; rateBps: number; endsFrom: number; endsBy: number };
/** A close quote: the runtime's answer, or its refusal (`ok: false`). */
export type RawQuote = { ok: true; interest: bigint; cost: bigint; refund: bigint } | { ok: false };
export type RawShorts = {
  block: number;
  /** The finalized hash every call was pinned to (the shorter wallets' head read is pinned to it too). */
  hash: string;
  spec: number;
  /** Timestamp.Now at the block, ms. */
  ts: number;
  enabled: boolean;
  funding: "Lift" | "Mint";
  short: { coverBps: number; shareBps: number; durationBlocks: number };
  lending: { minNotional: bigint; aprBps: number; rateCapBps: number; chargeBlocks: number };
  positions: { netuid: number; owner: string; p: RawPosition }[];
  /** Per shorted netuid: ShortCapPrincipalTotal, ShortLiftTotal, ShortClosedCountedThisBlock. */
  books: Record<number, { principal: bigint; lift: bigint; closed: bigint }>;
  /** Per shorted netuid: market_v2, null when the chain has no market for it. */
  markets: Record<number, RawMarket | null>;
  /** By position index: the view and the quote, undefined for a short not asked (beyond VIEW_MAX). */
  views: (RawView | undefined)[];
  quotes: (RawQuote | undefined)[];
};

function big(x: unknown, what: string): bigint {
  if (typeof x === "bigint") return x;
  if (typeof x === "number" && Number.isSafeInteger(x)) return BigInt(x);
  throw new BadData(`${what} is not an amount`);
}

function int(x: unknown, what: string): number {
  const n = typeof x === "bigint" ? Number(x) : x;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new BadData(`${what} is not a count`);
  return n;
}

function kindOf(x: unknown, what: string): "Lift" | "Mint" {
  const t = x && typeof x === "object" ? (x as { type?: unknown }).type : undefined;
  if (t === "Lift" || t === "Mint") return t;
  throw new BadData(`${what} is neither Lift nor Mint`);
}

function toPosition(v: unknown, what: string): RawPosition {
  if (!v || typeof v !== "object") throw new BadData(`${what} did not decode`);
  const p = v as Record<string, unknown>;
  return {
    q: big(p.q, `${what} q`),
    proceeds: big(p.proceeds, `${what} proceeds`),
    collateral: big(p.collateral, `${what} collateral`),
    openedAt: int(p.opened_at, `${what} opened_at`),
    overdue: p.overdue === true,
    kind: kindOf(p.kind, `${what} kind`),
    lifted: big(p.lifted_tao, `${what} lifted_tao`),
    interestBase: p.interest_base === undefined || p.interest_base === null ? null : big(p.interest_base, `${what} interest_base`),
  };
}

function toMarket(v: unknown, what: string): RawMarket | null {
  if (v === undefined || v === null) return null;
  const m = v as Record<string, unknown>;
  return { poolTao: big(m.pool_tao, `${what} pool_tao`), spotBits: big(m.spot_price, `${what} spot_price`), capRoom: big(m.cap_room, `${what} cap_room`), baseRateBps: int(m.base_rate_bps, `${what} base_rate_bps`) };
}

function toView(v: unknown, what: string): RawView {
  if (!v || typeof v !== "object") throw new ReadError(`${what}: the chain has no position view for a stored short`);
  const x = v as Record<string, unknown>;
  return { notional: big(x.notional, `${what} notional`), rateBps: int(x.rate_bps, `${what} rate_bps`), endsFrom: int(x.ends_from, `${what} ends_from`), endsBy: int(x.ends_by, `${what} ends_by`) };
}

function toQuote(v: unknown, what: string): RawQuote {
  const r = v as { success?: unknown; value?: Record<string, unknown> } | null;
  if (!r || typeof r !== "object" || typeof r.success !== "boolean") throw new BadData(`${what} did not decode`);
  if (!r.success || !r.value) return { ok: false };
  return { ok: true, interest: big(r.value.interest, `${what} interest`), cost: big(r.value.cost, `${what} cost`), refund: big(r.value.refund, `${what} refund`) };
}

/** The changes of one state_queryStorageAt answer, by lower-case key (a key the node leaves out is absent). */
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

/** Splits calls into POSTs of MAX_CALLS at most, sent one after another; the answers in call order. */
async function send(rpc: ReaderRpc, calls: [string, unknown[]][]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < calls.length; i += MAX_CALLS) out.push(...(await rpc.batch(calls.slice(i, i + MAX_CALLS))));
  return out;
}

/** Value now in rao: floor(q x spot), spot as U64F64 bits (PositionView.notional's own formula). */
export function valueRao(q: bigint, spotBits: bigint): bigint {
  return (q * spotBits) / Q64;
}

/** The order of the table and of the pick above VIEW_MAX: value now, largest first; then netuid, then owner. */
function byValue(a: { value: bigint; netuid: number; owner: string }, b: { value: bigint; netuid: number; owner: string }): number {
  if (a.value !== b.value) return a.value > b.value ? -1 : 1;
  if (a.netuid !== b.netuid) return a.netuid - b.netuid;
  return a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0;
}

/**
 * Every open short at the public node's finalized head, with its subnet's market and cap counters, and its position view
 * and close quote (above VIEW_MAX shorts, the SHORTS_ROWS largest by value only). Throws on any failed call, a spec
 * without the Lending pallet, or an answer that does not decode, so nothing partial is cached.
 */
export async function readShortsRaw(rpc: ReaderRpc, builderFor: (specVersion: number, hash: string) => Promise<Builder>): Promise<RawShorts> {
  const [hash, version] = (await rpc.batch([
    ["chain_getFinalizedHead", []],
    ["state_getRuntimeVersion", []],
  ])) as [unknown, { specVersion?: unknown } | null];
  if (typeof hash !== "string" || !HASH.test(hash)) throw new ReadError("bad finalized head");
  const spec = Number(version?.specVersion);
  if (!Number.isInteger(spec)) throw new ReadError("no runtime spec version");
  const b = await builderFor(spec, hash);
  // each codec on its own, so a runtime that drops or renames one item says which ("spec 508 has no
  // LendingRuntimeApi.market_v2"); a spec without the pallet names its first item
  const build = <T>(name: string, f: () => T): T => {
    try {
      return f();
    } catch {
      throw new ReadError(`spec ${spec} has no ${name}`);
    }
  };
  const S = (pallet: string, item: string) => build(`${pallet}.${item}`, () => b.buildStorage(pallet, item));
  const R = (method: string) => build(`LendingRuntimeApi.${method}`, () => b.buildRuntimeCall("LendingRuntimeApi", method));
  const c = {
    now: S("Timestamp", "Now"),
    enabled: S("Lending", "IsShortingEnabled"),
    funding: S("Lending", "ShortFunding"),
    shortParams: S("Lending", "ShortParamsStore"),
    lendingParams: S("Lending", "LendingParamsStore"),
    positions: S("Lending", "Positions"),
    principal: S("Lending", "ShortCapPrincipalTotal"),
    lift: S("Lending", "ShortLiftTotal"),
    closed: S("Lending", "ShortClosedCountedThisBlock"),
    market: R("market_v2"),
    view: R("position"),
    quote: R("quote_close_short"),
  };
  const plain = [c.now, c.enabled, c.funding, c.shortParams, c.lendingParams];
  const plainKeys = plain.map((s) => s.keys.enc() as string);
  const prefix = c.positions.keys.enc() as string;
  const [header, plainAnswer, firstPage] = (await rpc.batch([
    ["chain_getHeader", [hash]],
    ["state_queryStorageAt", [plainKeys, hash]],
    ["state_getKeysPaged", [prefix, PAGE, null, hash]],
  ])) as [{ number?: unknown } | null, unknown, unknown];
  const block = header && typeof header.number === "string" ? parseInt(header.number, 16) : NaN;
  if (!Number.isInteger(block) || block <= 0) throw new ReadError("bad header");
  const keyList = (page: unknown): string[] => {
    if (!Array.isArray(page) || page.some((k) => typeof k !== "string")) throw new ReadError("state_getKeysPaged did not answer a list");
    return page as string[];
  };
  const keys = keyList(firstPage);
  for (let page = keys; page.length === PAGE; ) {
    const [next] = await rpc.batch([["state_getKeysPaged", [prefix, PAGE, page[page.length - 1], hash]]]);
    page = keyList(next);
    keys.push(...page);
  }
  const pv = changesOf(plainAnswer, "plain items");
  // an absent item holds its metadata default, as the runtime reads it
  const value = (s: (typeof plain)[number], k: string): unknown => {
    const raw = pv.get(k.toLowerCase());
    return raw == null ? s.fallback : s.value.dec(raw);
  };
  let ts: number, enabled: boolean, funding: "Lift" | "Mint", sp: Record<string, unknown>, lp: Record<string, unknown>;
  try {
    ts = Number(value(c.now, plainKeys[0]));
    enabled = value(c.enabled, plainKeys[1]) === true;
    funding = kindOf(value(c.funding, plainKeys[2]), "ShortFunding");
    sp = value(c.shortParams, plainKeys[3]) as Record<string, unknown>;
    lp = value(c.lendingParams, plainKeys[4]) as Record<string, unknown>;
  } catch (e) {
    if (e instanceof BadData) throw e;
    throw new BadData(`block ${block}: a plain Lending item did not decode`);
  }
  const short = { coverBps: int(sp.cover_bps, "cover_bps"), shareBps: int(sp.max_short_share_bps, "max_short_share_bps"), durationBlocks: int(sp.max_short_duration_blocks, "max_short_duration_blocks") };
  const lending = { minNotional: big(lp.min_notional, "min_notional"), aprBps: int(lp.apr_bps, "apr_bps"), rateCapBps: int(lp.rate_cap_bps, "rate_cap_bps"), chargeBlocks: int(lp.charge_interval_blocks, "charge_interval_blocks") };
  const base = { block, hash, spec, ts, enabled, funding, short, lending };
  if (!keys.length) return { ...base, positions: [], books: {}, markets: {}, views: [], quotes: [] };

  const owners = keys.map((k) => {
    const [netuid, owner] = c.positions.keys.dec(k) as [unknown, unknown];
    if (typeof netuid !== "number" || !Number.isInteger(netuid) || typeof owner !== "string") throw new BadData("a Positions key did not decode");
    return { netuid, owner };
  });
  const netuids = [...new Set(owners.map((o) => o.netuid))].sort((x, y) => x - y);
  const bookKeys = netuids.flatMap((n) => [c.principal, c.lift, c.closed].map((s) => s.keys.enc(n) as string));
  const viewAll = keys.length <= VIEW_MAX;
  const pair = (o: { netuid: number; owner: string }, call: typeof c.view, method: string): [string, unknown[]] => [
    "state_call",
    [`LendingRuntimeApi_${method}`, bytesToHex(call.args.enc([o.owner, o.netuid])), hash],
  ];
  const callsC: [string, unknown[]][] = [
    ["state_queryStorageAt", [[...keys, ...bookKeys], hash]],
    ...netuids.map((n): [string, unknown[]] => ["state_call", ["LendingRuntimeApi_market_v2", bytesToHex(c.market.args.enc([n])), hash]]),
    ...(viewAll ? owners.map((o) => pair(o, c.view, "position")) : []),
    ...(viewAll ? owners.map((o) => pair(o, c.quote, "quote_close_short")) : []),
  ];
  const got = await send(rpc, callsC);
  const store = changesOf(got[0], "positions");
  const positions = owners.map((o, i) => {
    const raw = store.get(keys[i].toLowerCase());
    if (raw == null) throw new ReadError(`block ${block}: a Positions key has no value`);
    try {
      return { ...o, p: toPosition(c.positions.value.dec(raw), `SN${o.netuid} short`) };
    } catch (e) {
      if (e instanceof BadData) throw e;
      throw new BadData(`block ${block}: a Positions value did not decode`);
    }
  });
  const books: RawShorts["books"] = {};
  const markets: RawShorts["markets"] = {};
  const dec = <T>(f: () => T, what: string): T => {
    try {
      return f();
    } catch (e) {
      if (e instanceof BadData || e instanceof ReadError) throw e;
      throw new BadData(`block ${block}: ${what} did not decode`);
    }
  };
  netuids.forEach((n, i) => {
    const book = [c.principal, c.lift, c.closed].map((s, j) => {
      const raw = store.get(bookKeys[i * 3 + j].toLowerCase());
      return big(raw == null ? s.fallback : dec(() => s.value.dec(raw), `SN${n} cap counter`), `SN${n} cap counter`);
    });
    books[n] = { principal: book[0], lift: book[1], closed: book[2] };
    const answer = got[1 + i];
    if (typeof answer !== "string") throw new ReadError(`SN${n} market_v2 gave no bytes`);
    markets[n] = dec(() => toMarket(c.market.value.dec(answer), `SN${n} market`), `SN${n} market_v2`);
  });
  const views: (RawView | undefined)[] = positions.map(() => undefined);
  const quotes: (RawQuote | undefined)[] = positions.map(() => undefined);
  const fill = (idx: number[], answers: unknown[]) => {
    idx.forEach((i, k) => {
      const o = positions[i];
      const v = answers[k];
      const q = answers[idx.length + k];
      if (typeof v !== "string" || typeof q !== "string") throw new ReadError(`SN${o.netuid} position or quote gave no bytes`);
      views[i] = toView(dec(() => c.view.value.dec(v), `SN${o.netuid} position`), `SN${o.netuid} position`);
      quotes[i] = dec(() => toQuote(c.quote.value.dec(q), `SN${o.netuid} quote`), `SN${o.netuid} quote_close_short`);
    });
  };
  if (viewAll) {
    fill(positions.map((_, i) => i), got.slice(1 + netuids.length));
  } else {
    // the ones the table shows, the largest by value now (a subnet without a market counts 0, so it is asked last)
    const ranked = positions
      .map((x, i) => ({ i, netuid: x.netuid, owner: x.owner, value: markets[x.netuid] ? valueRao(x.p.q, markets[x.netuid]!.spotBits) : BigInt(0) }))
      .sort(byValue)
      .slice(0, SHORTS_ROWS)
      .map((x) => x.i);
    const answers = await send(rpc, [...ranked.map((i) => pair(positions[i], c.view, "position")), ...ranked.map((i) => pair(positions[i], c.quote, "quote_close_short"))]);
    fill(ranked, answers);
  }
  return { ...base, positions, books, markets, views, quotes };
}

// ---------- what the cache stores (JSON-safe numbers only; bigint math is done here)

export type BtShort = {
  netuid: number;
  owner: string;
  kind: "Lift" | "Mint";
  overdue: boolean;
  /** Alpha shorted (q), in alpha. */
  alpha: number;
  /** Value now: floor(q x spot) at the block, equal to PositionView.notional, in TAO. */
  valueTao: number;
  proceedsTao: number;
  collateralTao: number;
  liftedTao: number;
  openedAt: number;
  /** From the position view: null for a short not viewed (beyond VIEW_MAX). */
  rateBps: number | null;
  endsFrom: number | null;
  endsBy: number | null;
  /** The close quote's refund less the collateral, in TAO; null when not quoted or the runtime refused the quote. */
  pnlTao: number | null;
  /** Whether the runtime refused this short's close quote (the table says "No quote"). */
  quoteErr: boolean;
};

export type BtShortSubnet = {
  netuid: number;
  /** market_v2's spot, TAO per alpha. */
  price: number;
  poolTao: number;
  /** What the cap counts: protected principal, lifted TAO and shorts closed earlier in the block. */
  countedTao: number;
  /** The cap: max_short_share_bps of the pool's TAO. */
  capTao: number;
  /** market_v2's cap_room: the TAO of new short that still fits. */
  roomTao: number;
  baseRateBps: number;
  shorts: number;
  alpha: number;
  valueTao: number;
};

export type BtShorts = {
  block: number;
  /** The finalized hash of the read (key hub-bt-shorts-v2 since it was added). */
  hash: string;
  ts: number;
  spec: number;
  enabled: boolean;
  funding: "Lift" | "Mint";
  params: { coverBps: number; shareBps: number; durationBlocks: number; minNotionalTao: number; aprBps: number; rateCapBps: number; chargeBlocks: number };
  /** Positions entries at the block: every open short. */
  total: number;
  /** Every short was quoted (VIEW_MAX or fewer) and every quote answered. */
  quotedAll: boolean;
  /** All of them, largest value first. */
  shorts: BtShort[];
  /** Each shorted subnet the chain has a market for. */
  subnets: BtShortSubnet[];
};

const tao = (x: bigint) => Number(x) / RAO;

/** The cached entry from one read: every amount in TAO or alpha, the shorts by value now, the subnets by netuid. */
export function buildShorts(raw: RawShorts): BtShorts {
  if (!(raw.block > 0)) throw new BadData("no block");
  if (typeof raw.hash !== "string" || !HASH.test(raw.hash)) throw new BadData(`block ${raw.block} has no hash`);
  if (!(raw.ts > 1.6e12 && raw.ts < 4.1e12)) throw new BadData(`block ${raw.block} has no block time`);
  const { short, lending } = raw;
  if (!(short.durationBlocks > 0) || !(short.shareBps > 0) || !(lending.chargeBlocks > 0)) throw new BadData(`block ${raw.block}: the short parameters are not usable`);
  const rows = raw.positions.map((x, i) => {
    const m = raw.markets[x.netuid] ?? null;
    const v = raw.views[i];
    const q = raw.quotes[i];
    const value = m ? valueRao(x.p.q, m.spotBits) : v ? v.notional : BigInt(0);
    const s: BtShort = {
      netuid: x.netuid,
      owner: x.owner,
      kind: x.p.kind,
      overdue: x.p.overdue,
      alpha: tao(x.p.q),
      valueTao: tao(value),
      proceedsTao: tao(x.p.proceeds),
      collateralTao: tao(x.p.collateral),
      liftedTao: tao(x.p.lifted),
      openedAt: x.p.openedAt,
      rateBps: v ? v.rateBps : null,
      endsFrom: v ? v.endsFrom : null,
      endsBy: v ? v.endsBy : null,
      pnlTao: q && q.ok ? tao(q.refund - x.p.collateral) : null,
      quoteErr: q !== undefined && !q.ok,
    };
    return { s, value };
  });
  rows.sort((a, b) => byValue({ value: a.value, netuid: a.s.netuid, owner: a.s.owner }, { value: b.value, netuid: b.s.netuid, owner: b.s.owner }));
  const netuids = [...new Set(raw.positions.map((x) => x.netuid))].sort((a, b) => a - b);
  const subnets: BtShortSubnet[] = [];
  for (const n of netuids) {
    const m = raw.markets[n];
    const book = raw.books[n];
    if (!m || !book) continue;
    const mine = rows.filter((r) => r.s.netuid === n);
    const poolTao = tao(m.poolTao);
    subnets.push({
      netuid: n,
      price: Number(m.spotBits) / Number(Q64),
      poolTao,
      countedTao: tao(book.principal + book.lift + book.closed),
      capTao: (short.shareBps * poolTao) / 10_000,
      roomTao: tao(m.capRoom),
      baseRateBps: m.baseRateBps,
      shorts: mine.length,
      alpha: tao(mine.reduce((a, r) => a + raw.positions.find((p) => p.netuid === n && p.owner === r.s.owner)!.p.q, BigInt(0))),
      valueTao: tao(mine.reduce((a, r) => a + r.value, BigInt(0))),
    });
  }
  return {
    block: raw.block,
    hash: raw.hash,
    ts: raw.ts,
    spec: raw.spec,
    enabled: raw.enabled,
    funding: raw.funding,
    params: {
      coverBps: short.coverBps,
      shareBps: short.shareBps,
      durationBlocks: short.durationBlocks,
      minNotionalTao: tao(lending.minNotional),
      aprBps: lending.aprBps,
      rateCapBps: lending.rateCapBps,
      chargeBlocks: lending.chargeBlocks,
    },
    total: raw.positions.length,
    quotedAll: raw.positions.length <= VIEW_MAX && raw.quotes.every((q) => q !== undefined && q.ok),
    shorts: rows.map((r) => r.s),
    subnets,
  };
}

/**
 * The `n` coldkeys with the most open short value at the read, largest first: each owner's shorts' value now summed
 * (every short, not only the table's rows), ties by address. The panel's owner buttons and the shorters route.
 */
export function topShorters(data: Pick<BtShorts, "shorts">, n: number): { owner: string; valueTao: number; shorts: number }[] {
  const by = new Map<string, { owner: string; valueTao: number; shorts: number }>();
  for (const s of data.shorts) {
    const o = by.get(s.owner) ?? { owner: s.owner, valueTao: 0, shorts: 0 };
    o.valueTao += s.valueTao;
    o.shorts += 1;
    by.set(s.owner, o);
  }
  return [...by.values()].sort((a, b) => b.valueTao - a.valueTao || (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0)).slice(0, Math.max(0, n));
}

/** An owner as the panel shows it: the SS58's first and last 5 characters ("5CrWP…fXjYg"). */
export function shortOwner(ss58: string): string {
  return ss58.length > 11 ? `${ss58.slice(0, 5)}…${ss58.slice(-5)}` : ss58;
}

/** A block's time, estimated from the read's block and time (ms). */
export const estUtc = (block: number, head: number, ts: number): number => blockTime(block, head, ts);
