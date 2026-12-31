import { createContext, useContext, useSyncExternalStore } from "react";
import {
  BLOCKS_A_DAY,
  headPools,
  headTax,
  taoOf,
  utcDate,
  type BurnsDays,
  type BurnsHead,
  type CounterAt,
  type HeadFrom,
  type PoolTaxBySubnet,
} from "@/lib/hub/burns";
import {
  BURNS_HTTP,
  QUIET_MS,
  alphaKeys,
  emissionKeys,
  readEmissions,
  liveKeys,
  liveNode,
  mergeStorage,
  nextBlockTax,
  nextShown,
  readAlpha,
  readLive,
  rpcBody,
  spanTax,
  storageOfMessage,
  subscribeBody,
  taxFractionQ64,
  type LivePool,
  type LiveRead,
  type LiveShown,
} from "@/lib/hub/burnsLive";
import { PRICE_EVERY_MS, PRICE_PATH, taoPriceOf } from "@/lib/hub/burnsPrice";
import { flareBlock } from "./FireField";

// The burns page's one store (joinswarm.ai/burns, Dec 17, 2026; SPEC section 4): the server's numbers first (the head
// entry, the UTC day rows, the pool tax by subnet), then the chain's own, read by the browser at no server cost:
// - a socket subscription to the 8 live keys (System.Number, Timestamp.Now, TotalTaoBurned, TaoBurnedThisBlock,
//   PoolLiquidityTaxBps, SubtensorModule.TotalIssuance, TotalTaoRecycled, RemovalMode) on the public node;
// - the pools (SubnetTAO of each non-root subnet) over HTTP at load, then after 25 blocks while the tab is visible: the
//   tax of the next block (nextBlockTax, pools only, within 44 rao of the chain) and each subnet's span since the head;
// - the alpha read (SubnetAlphaIn and AlphaBurned) when the alpha list is chosen and within a viewport, and after 25
//   blocks while it stays there;
// - what emissions put in each pool, in the same way, while Pools gaining or losing is within a viewport;
// - the ledger's older blocks (the 8 live keys at each) once its panel is within a viewport, so it opens filled: one
//   call for their hashes and one each, asked once a block;
// - when the socket does not open within 5 s or closes: the same 8 keys over HTTP, 12 s apart, and the socket tried
//   again after 5, 15 and 60 s (internal only, never stated on the page);
// - a hidden tab closes the socket and stops every read; visible again, the socket reopens and the pools and price are
//   read at once;
// - TAO's price from our own endpoint (lib/hub/burnsPrice.ts), at load and then 120 s apart while visible;
// - the UTC day rows from /swarm/api/burns/days only when the newest one is older than today's UTC date (once a load,
//   once more when a UTC midnight passes with the page open), from 90 s after midnight by the chain's clock (the server
//   reads a new day's first block a minute after it at the soonest), with ?d= and that date: each date is its own CDN
//   entry, so an answer kept from before midnight is never the one that comes back.
// The counter shown never runs backwards (nextShown: the larger of the shown and the read). A new block is staged as
// FireField's flareBlock orders it: the flare in frame 0, the hero (`hero`) in frame 1, the ledger, the fuse and today's
// coal (`mid`, `ledger`) in frame 2, the other tiles (`rest`) when the browser is idle.

/** What the server hands the browser, once (page.tsx: the head entry, the day rows, the pool tax by subnet). */
export type BurnsInit = {
  head: BurnsHead;
  from: HeadFrom;
  days: BurnsDays;
  poolTax: PoolTaxBySubnet | null;
};

/** One block as the page shows it: its counters and its burn, split into the pool tax (modelled) and the rest. */
export type Blk = {
  block: number;
  ts: number;
  burned: bigint;
  issued: bigint;
  /** TaoBurnedThisBlock (rao). */
  thisBlock: bigint;
  /** The pool tax of this block (rao), from the newest pools. */
  tax: bigint;
};

/** The newest pools: each non-root subnet's SubnetTAO (rao), the rate, and the next block's tax from them. */
export type PoolsNow = {
  block: number;
  bps: number;
  tao: ReadonlyMap<number, bigint>;
  tax: bigint;
  by: ReadonlyMap<number, bigint>;
};

/**
 * The pool tax's spans since the head: the head's own (its block, rate and pools), then one more from each block where
 * the browser saw a new rate (PoolLiquidityTaxBps), with the pools of that moment.
 */
export type TaxSeg = { from: number; bps: number; tao: ReadonlyMap<number, bigint> };

/** The alpha read: each netuid's SubnetAlphaIn and AlphaBurned (rao) at about block `block` (its time `ts`). */
export type AlphaNow = { block: number; ts: number; rows: ReadonlyMap<number, { alphaIn: bigint; burned: bigint }> };

export type BurnsState = {
  init: BurnsInit;
  /** True once a block came from the chain in this browser (the pill's word, the chip, the time to the next round number). */
  on: boolean;
  /** The block each part shows (staged: see above). */
  hero: Blk;
  mid: Blk;
  rest: Blk;
  /** The ledger's blocks, newest first, at most 6. */
  ledger: readonly Blk[];
  /** Blocks flared so far (the chip's replay). */
  flare: number;
  pools: PoolsNow;
  segs: readonly TaxSeg[];
  recycled: bigint;
  mode: "Burn" | "Recycle";
  /** TAO in USD (Hyperliquid's mid), null until read. */
  price: number | null;
  days: BurnsDays;
  alpha: AlphaNow | null;
  /** What emissions put in each pool a block (rao): the head's, then the browser's own read; null when neither has it. */
  emitted: ReadonlyMap<number, bigint> | null;
};

const ZERO = BigInt(0);

/** The counters of a block for lib/hub/burns.ts. */
export function atOf(b: Blk): CounterAt {
  return { block: b.block, ts: b.ts, burned: b.burned, issued: b.issued };
}

function poolsOf(block: number, bps: number, pools: readonly LivePool[]): PoolsNow {
  const t = nextBlockTax({ bps, pools }, false);
  return { block, bps, tao: new Map(pools.map((p) => [p.netuid, p.tao])), tax: t.total, by: new Map(t.by) };
}

function asPools(tao: ReadonlyMap<number, bigint>): LivePool[] {
  return [...tao].map(([netuid, t]) => ({ netuid, tao: t, alpha: null, taoIn: ZERO, alphaIn: ZERO, excess: ZERO }));
}

export function initialState(init: BurnsInit): BurnsState {
  const h = init.head;
  const pools = poolsOf(h.block, h.bps, headPools(h));
  const blk: Blk = { block: h.block, ts: h.ts, burned: BigInt(h.burned), issued: BigInt(h.issued), thisBlock: BigInt(h.thisBlock), tax: headTax(h).total };
  return {
    init,
    on: false,
    hero: blk,
    mid: blk,
    rest: blk,
    ledger: [blk],
    flare: 0,
    pools,
    segs: [{ from: h.block, bps: h.bps, tao: pools.tao }],
    recycled: BigInt(h.recycled),
    mode: h.mode,
    price: null,
    days: init.days,
    alpha: null,
    emitted: h.emitted?.length ? new Map(h.emitted.map(([n, r]) => [n, BigInt(r)])) : null,
  };
}

/**
 * Each subnet's pool tax from the start to block `block` (rao): the server's figure to the head, plus each span since
 * (spanTax: the trapezoid between the span's first pools and the newest), and the total.
 */
export function taxSince(init: BurnsInit, segs: readonly TaxSeg[], pools: PoolsNow, block: number): { by: Map<number, bigint>; total: bigint } {
  const by = new Map<number, bigint>();
  let total = ZERO;
  if (!init.poolTax) return { by, total };
  for (const [n, r] of init.poolTax.by) by.set(n, BigInt(r));
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const end = i + 1 < segs.length ? segs[i + 1] : null;
    const to = end ? end.from : block;
    const blocks = to - s.from;
    if (blocks <= 0) continue;
    const f = taxFractionQ64(s.bps);
    const endTao = end ? end.tao : pools.tao;
    for (const [n, t0] of s.tao) {
      const t1 = endTao.get(n) ?? t0;
      by.set(n, (by.get(n) ?? ZERO) + spanTax(t0, t1, f, blocks));
    }
  }
  for (const v of by.values()) total += v;
  return { by, total };
}

/** A day's tax at the newest pools (rao), by netuid. */
export function aDayNow(pools: PoolsNow, netuid: number): bigint {
  return (pools.by.get(netuid) ?? ZERO) * BigInt(BLOCKS_A_DAY);
}

export class BurnsStore {
  private s: BurnsState;
  private subs = new Set<() => void>();
  constructor(init: BurnsInit) {
    this.s = initialState(init);
  }
  get = (): BurnsState => this.s;
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => {
      this.subs.delete(f);
    };
  };
  set(patch: Partial<BurnsState>): void {
    this.s = { ...this.s, ...patch };
    for (const f of this.subs) f();
  }
}

export const BurnsCtx = createContext<BurnsStore | null>(null);

/** A part of the state (a field, so the same object until it changes: a panel redraws only for its own parts). */
export function useBurns<T>(pick: (s: BurnsState) => T): T {
  const store = useContext(BurnsCtx);
  if (!store) throw new Error("burns: no store");
  const read = () => pick(store.get());
  return useSyncExternalStore(store.subscribe, read, read);
}

// ---------- the connection

const POOLS_AFTER = 25;
const ALPHA_AFTER = 25;
const OPEN_WAIT_MS = 5_000;
const POLL_MS = 12_000;
const RETRY_MS = [5_000, 15_000, 60_000] as const;
const ASK_TIMEOUT_MS = 10_000;
/** A day-rows ask that failed, or came back without today, is asked again after this long at the soonest. */
const DAYS_AGAIN_MS = 120_000;
const DAYS_PATH = "/swarm/api/burns/days";
/** A new UTC date's rows are asked this long after its midnight at the soonest (the route reads from a minute after). */
const DAYS_AFTER_MS = 90_000;
const LEDGER_ROWS = 6;
/** A hole in the ledger (a hidden tab slept through blocks) is filled again after this long at the soonest. */
const LEDGER_AGAIN_MS = 60_000;

type Rpc = { result?: unknown; error?: unknown };

/** The day rows' newest UTC date ("" without rows). */
function newestDate(days: BurnsDays): string {
  let d = "";
  for (const r of days.rows) if (r[0] > d) d = r[0];
  return d;
}

/** The days route's JSON checked: rows of [date, block, ts, burned, issued] and alpha rows by date; null otherwise. */
function daysOf(raw: unknown): BurnsDays | null {
  const o = raw as { v?: unknown; rows?: unknown; alpha?: unknown } | null;
  if (!o || o.v !== 1 || !Array.isArray(o.rows) || typeof o.alpha !== "object" || o.alpha === null) return null;
  const okRow = (r: unknown) =>
    Array.isArray(r) && r.length === 5 && /^\d{4}-\d{2}-\d{2}$/.test(String(r[0])) && Number.isSafeInteger(r[1]) && Number.isFinite(r[2]) && /^\d+$/.test(String(r[3])) && /^\d+$/.test(String(r[4]));
  if (!o.rows.every(okRow)) return null;
  for (const v of Object.values(o.alpha as Record<string, unknown>)) {
    if (!Array.isArray(v) || !v.every((a) => Array.isArray(a) && a.length === 3 && Number.isInteger(a[0]) && /^\d+$/.test(String(a[2])))) return null;
  }
  return raw as BurnsDays;
}

/**
 * Starts the chain reads for a store (BurnsClient, after hydration). Returns the stop function and the switches of the
 * alpha list, the pools' gains and the ledger (true while each is within a viewport).
 */
export function startChain(store: BurnsStore): { stop: () => void; alphaNear: (near: boolean) => void; ledgerNear: (near: boolean) => void; gainNear: (near: boolean) => void } {
  const init = store.get().init;
  const netuids = init.head.subnets.map((s) => s[0]).filter((n) => n !== 0);
  const allNetuids = init.head.subnets.map((s) => s[0]);
  let alive = true;
  let ws: WebSocket | null = null;
  let merged: Map<string, string | null> | null = null;
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let priceTimer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;
  let retries = 0;
  let shown: LiveShown | null = null;
  let hadBlock = false;
  let poolsAt = -Infinity;
  let poolsBusy = false;
  let near = false;
  let alphaAt = -Infinity;
  let alphaBusy = false;
  let gainNear = false;
  let gainAt = -Infinity;
  let gainBusy = false;
  let ledgerNear = false;
  let ledgerAt = -Infinity;
  let id = 1;
  const asked = new Set<string>();
  const ctls = new Set<AbortController>();
  const visible = () => document.visibilityState === "visible";

  const ask = async (url: string, opts: RequestInit): Promise<unknown> => {
    const ctl = new AbortController();
    ctls.add(ctl);
    const t = setTimeout(() => ctl.abort(), ASK_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...opts, signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error(`burns: HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(t);
      ctls.delete(ctl);
    }
  };
  const rpc = async (method: string, params: unknown[]): Promise<unknown> => {
    const j = (await ask(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: rpcBody(id++, method, params) })) as Rpc;
    if (!j || j.error !== undefined || j.result === undefined) throw new Error("burns: no result");
    return j.result;
  };

  // ---- a block from the chain (the socket's best block, or the HTTP fallback's)
  const onRead = (read: LiveRead | null) => {
    if (!read || !alive) return;
    const st = store.get();
    const patch: Partial<BurnsState> = {};
    if (read.recycled !== null && read.recycled !== st.recycled) patch.recycled = read.recycled;
    if (read.mode !== null && read.mode !== st.mode) patch.mode = read.mode;
    // a new rate: a new span from this block, with the newest pools, and the next block's tax at it
    if (read.bps > 0 && read.bps !== st.pools.bps && read.number >= st.pools.block) {
      const pools = poolsOf(read.number, read.bps, asPools(st.pools.tao));
      patch.pools = pools;
      patch.segs = [...st.segs, { from: read.number, bps: read.bps, tao: pools.tao }];
    }
    if (Object.keys(patch).length) store.set(patch);
    const r = nextShown(shown, read);
    shown = r.shown;
    if (!r.newBlock) return;
    const s = r.shown;
    const now = store.get();
    const blk: Blk = { block: s.number, ts: s.ts, burned: s.burned, issued: s.issued ?? now.rest.issued, thisBlock: read.thisBlock, tax: now.pools.tax };
    const fresh = !hadBlock;
    hadBlock = true;
    flareBlock(blk.block, taoOf(blk.thisBlock), (stage) => {
      const c = store.get();
      if (stage === 1) {
        if (blk.block > c.hero.block || !c.on) store.set({ on: true, hero: blk, flare: c.flare + 1 });
      } else if (stage === 2) {
        if (blk.block > c.mid.block || fresh) {
          const ledger = fresh ? [blk] : [blk, ...c.ledger.filter((b) => b.block < blk.block)].slice(0, LEDGER_ROWS);
          store.set({ mid: blk, ledger });
          void fillLedger();
        }
      } else if (blk.block > c.rest.block || fresh) store.set({ rest: blk });
    });
    if (visible() && blk.block - poolsAt >= POOLS_AFTER) void readPools();
    if (near && visible() && blk.block - alphaAt >= ALPHA_AFTER) void readAlphaNow();
    if (gainNear && visible() && blk.block - gainAt >= ALPHA_AFTER) void readGainNow();
    checkDays(utcDate(blk.ts - DAYS_AFTER_MS));
  };

  // ---- the pools: the next block's tax and each subnet's span
  const readPools = async () => {
    if (poolsBusy || !alive) return;
    poolsBusy = true;
    poolsAt = shown ? shown.number : init.head.block;
    try {
      const read = readLive(await rpc("state_queryStorageAt", [liveKeys(netuids, "pools")]), netuids);
      if (alive && read && read.pools.length && read.number >= store.get().pools.block) {
        poolsAt = read.number;
        const st = store.get();
        const pools = poolsOf(read.number, read.bps, read.pools);
        const patch: Partial<BurnsState> = { pools };
        if (read.bps !== st.segs[st.segs.length - 1].bps) patch.segs = [...st.segs, { from: read.number, bps: read.bps, tao: pools.tao }];
        store.set(patch);
      }
    } catch {
      // kept: the last pools stay on screen, asked again after the next 25 blocks
    } finally {
      poolsBusy = false;
    }
  };

  // ---- the Alpha panel's read
  const readAlphaNow = async () => {
    if (alphaBusy || !alive) return;
    alphaBusy = true;
    const at = shown ? shown.number : init.head.block;
    const ts = shown ? shown.ts : init.head.ts;
    alphaAt = at;
    try {
      const rows = readAlpha(await rpc("state_queryStorageAt", [alphaKeys(allNetuids)]), allNetuids);
      if (alive && rows) store.set({ alpha: { block: at, ts, rows: new Map(rows.map(([n, a, b]) => [n, { alphaIn: a, burned: b }])) } });
    } catch {
      // kept: the server's numbers stay
    } finally {
      alphaBusy = false;
    }
  };

  // ---- Pools gaining or losing: what emissions put in each pool
  const readGainNow = async () => {
    if (gainBusy || !alive) return;
    gainBusy = true;
    gainAt = shown ? shown.number : init.head.block;
    try {
      const rows = readEmissions(await rpc("state_queryStorageAt", [emissionKeys(netuids)]), netuids);
      if (alive && rows?.some(([, rao]) => rao > ZERO)) store.set({ emitted: new Map(rows) });
    } catch {
      // kept: the server's numbers stay
    } finally {
      gainBusy = false;
    }
  };

  // ---- the ledger's older blocks: the ones missing under the newest, each from its own state
  const fillLedger = async () => {
    const st = store.get();
    if (!st.on || !ledgerNear || !alive || !visible() || Date.now() - ledgerAt < LEDGER_AGAIN_MS) return;
    const newest = st.mid.block;
    const have = new Set(st.ledger.map((b) => b.block));
    const missing = Array.from({ length: LEDGER_ROWS - 1 }, (_, i) => newest - 1 - i).filter((n) => !have.has(n));
    if (!missing.length) return;
    ledgerAt = Date.now();
    try {
      const hashes = await rpc("chain_getBlockHash", [missing]);
      if (!Array.isArray(hashes)) return;
      const reads = await Promise.all(hashes.map((h) => (typeof h === "string" ? rpc("state_queryStorageAt", [liveKeys([], "head"), h]).then((r) => readLive(r), () => null) : null)));
      if (!alive) return;
      const c = store.get();
      const by = new Map(c.ledger.map((b) => [b.block, b]));
      for (const r of reads) {
        if (r && r.number < c.mid.block && !by.has(r.number)) by.set(r.number, { block: r.number, ts: r.ts, burned: r.burned, issued: r.issued ?? c.rest.issued, thisBlock: r.thisBlock, tax: c.pools.tax });
      }
      store.set({ ledger: [...by.values()].sort((a, b) => b.block - a.block).slice(0, LEDGER_ROWS) });
    } catch {
      // kept: the rows fill as blocks come
    }
  };

  // ---- the day rows, only when the newest is older than today: asked once, and again a while later when the answer
  // failed or did not hold today yet (the server reads a new day's first block after midnight)
  const checkDays = (today: string) => {
    if (asked.has(today) || newestDate(store.get().days) >= today) return;
    asked.add(today);
    const later = () => setTimeout(() => asked.delete(today), DAYS_AGAIN_MS);
    ask(`${DAYS_PATH}?d=${today}`, { headers: { accept: "application/json" } })
      .then((raw) => {
        const days = daysOf(raw);
        if (alive && days && newestDate(days) > newestDate(store.get().days)) store.set({ days });
        if (newestDate(store.get().days) < today) later();
      })
      .catch(later);
  };

  // ---- the price
  const readPrice = async () => {
    clearTimeout(priceTimer);
    priceTimer = undefined;
    if (!alive || !visible()) return;
    try {
      const p = taoPriceOf(await ask(PRICE_PATH, { cache: "reload", headers: { accept: "application/json" } }));
      if (alive && p && p.px !== store.get().price) store.set({ price: p.px });
    } catch {
      // kept: the $ figures wait for the next read
    } finally {
      if (alive && visible()) priceTimer = setTimeout(readPrice, PRICE_EVERY_MS);
    }
  };

  // ---- the HTTP fallback
  const pollOnce = async () => {
    try {
      onRead(readLive(await rpc("state_queryStorageAt", [liveKeys([], "head")])));
    } catch {
      // the next poll asks again
    }
  };
  const startPoll = () => {
    if (polling || !alive) return;
    polling = true;
    const tick = () => {
      if (!polling) return;
      pollTimer = setTimeout(tick, POLL_MS);
      if (visible()) void pollOnce();
    };
    tick();
  };
  const stopPoll = () => {
    polling = false;
    clearTimeout(pollTimer);
    pollTimer = undefined;
  };

  // ---- the socket
  const scheduleRetry = () => {
    clearTimeout(retryTimer);
    if (!alive || !visible()) return;
    retryTimer = setTimeout(openSocket, RETRY_MS[Math.min(retries, RETRY_MS.length - 1)]);
    retries++;
  };
  /** The socket failed, or says nothing any more: ask over HTTP until another one brings blocks. */
  const lostSocket = () => {
    dropSocket();
    startPoll();
    scheduleRetry();
  };
  const hear = () => {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(lostSocket, QUIET_MS);
  };
  const dropSocket = () => {
    clearTimeout(openTimer);
    clearTimeout(quietTimer);
    const s = ws;
    ws = null;
    merged = null;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      try {
        s.close();
      } catch {}
    }
  };
  function openSocket() {
    clearTimeout(retryTimer);
    if (!alive || !visible() || ws) return;
    let sock: WebSocket;
    try {
      sock = new WebSocket(liveNode(retries));
    } catch {
      startPoll();
      scheduleRetry();
      return;
    }
    ws = sock;
    merged = null;
    let opened = false;
    openTimer = setTimeout(() => {
      if (!opened && ws === sock) lostSocket();
    }, OPEN_WAIT_MS);
    sock.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      stopPoll();
      hear();
      sock.send(subscribeBody(1));
    };
    sock.onmessage = (e: MessageEvent) => {
      let msg: unknown;
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      const set = storageOfMessage(msg);
      if (!set) return;
      retries = 0;
      hear();
      merged = mergeStorage(merged, set);
      onRead(readLive(set, [], merged));
    };
    sock.onclose = () => {
      if (ws === sock) lostSocket();
    };
    sock.onerror = () => {
      // a close follows
    };
  }

  // ---- the tab: hidden closes everything, visible reopens and reads at once
  const stopAll = () => {
    dropSocket();
    stopPoll();
    clearTimeout(retryTimer);
    clearTimeout(priceTimer);
    retryTimer = priceTimer = undefined;
    for (const c of ctls) c.abort();
  };
  const startAll = () => {
    retries = 0;
    openSocket();
    void readPools();
    void readPrice();
    if (near) void readAlphaNow();
    if (gainNear) void readGainNow();
    checkDays(utcDate(Date.now() - DAYS_AFTER_MS));
  };
  const onVis = () => {
    if (!alive) return;
    if (visible()) startAll();
    else stopAll();
  };
  document.addEventListener("visibilitychange", onVis);
  if (visible()) startAll();

  return {
    stop: () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      stopAll();
    },
    alphaNear: (v: boolean) => {
      near = v;
      const at = shown ? shown.number : init.head.block;
      if (v && alive && visible() && at - alphaAt >= ALPHA_AFTER) void readAlphaNow();
    },
    gainNear: (v: boolean) => {
      gainNear = v;
      const at = shown ? shown.number : init.head.block;
      if (v && alive && visible() && at - gainAt >= ALPHA_AFTER) void readGainNow();
    },
    ledgerNear: (v: boolean) => {
      ledgerNear = v;
      if (v) void fillLedger();
    },
  };
}
