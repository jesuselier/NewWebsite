import "server-only";
import { cached } from "./cached";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, daySample, getBittensor, histPost, historicalBudgetAt, sized, type Builder } from "./sources";
import { getShorts } from "./sources-subnets";
import { NET_PAUSE_MS } from "./supply";
import type { BtShorts } from "./shorts";
import {
  CodecMismatch,
  SHORTERS_MAX_CALLS,
  SHORTERS_WAIT_MS,
  decodeNow,
  decodeThen,
  nowCalls,
  readShorters,
  thenCalls,
  thenShortCalls,
  thenShortKeys,
  type NowRead,
  type ShortersAnswer,
  type ShortersCall,
  type ShortersResult,
  type ThenEntry,
} from "./shorters";

// Shorter wallets (Dec 16, 2026): the reads behind GET /swarm/api/hub/shorters (lib/hub/shorters.ts has the numbers).
// The page render reads none of this: the route is fetched by the browser when a wallet is first opened, and the CDN
// keeps its answer (the route's headers), so these reads run on a CDN miss only.
//
//   key                      what                                                       kept     size
//   hub-bt-blockhash-v1      the day block's hash (one chain_getBlockHash on the        never    under 0.1 KB
//                            archive per day block)
//   hub-bt-shorter-30d-v1    one wallet at the day block, by (day block, coldkey, its     never    0.3 to 1 KB each
//                            hash): free and reserved TAO, the chain's TAO price, alpha
//                            per subnet (and from the launch block on, its shorts then)
//
// Now: one POST to the public node (lite fallback) pinned to the panel's own read (BtShorts.hash), 3 + 2Q calls
// (shorters.ts nowCalls), memoized on this instance by that hash: a CDN miss with the same read asks nothing. The node
// keeps about 300 blocks (an hour) and the panel's read is at most a few regenerations old; when the block is gone the
// route serves this instance's last answer, else 503 (the browser asks again).
// 30D: the day block's prices are the hub's day sample (hub-bt-day-v1, already read for the 30 day history); the
// holdings of the wallets whose entries are missing are read in one group (2 calls in one archive POST, 12 wallets or
// fewer; from the launch block on a second POST for their shorts then), through the hub's archive limiter (histPost),
// none while this instance is backing off after a -32004 (NET_PAUSE_MS) and at most one group every GROUP_GAP_MS. The
// entries are looked up from the route itself, never inside another cached function (the nested unstable_cache bypass,
// sources.ts), and a held back or failed group throws inside its cached function, so nothing partial is cached.

const HASH_RE = /^0x[0-9a-f]{64}$/i;
const HEAD_BUDGET_MS = 15_000;
const ARCHIVE_BUDGET_MS = 25_000;
/** One archive group at most this often on an instance. */
export const GROUP_GAP_MS = 2 * 60_000;
/** How long a group waits for more misses before it is read (the 12 entries' cache lookups end within a few ms). */
const COLLECT_MS = 100;

class Deferred extends Error {
  constructor(what: string) {
    super(`bittensor shorters: ${what} waits for a later ask (archive budget)`);
    this.name = "Deferred";
  }
}

const backingOff = () => {
  const at = historicalBudgetAt();
  return at > 0 && Date.now() - at < NET_PAUSE_MS;
};

function archiveRpc() {
  return createRpc({ urls: [BT_ARCHIVE], post: histPost, gapMs: 0, deadline: Date.now() + ARCHIVE_BUDGET_MS, callTimeoutMs: ARCHIVE_BUDGET_MS });
}

/** Calls in POSTs of SHORTERS_MAX_CALLS at most, one after another; the answers in call order. */
async function sendAll(rpc: ReturnType<typeof createRpc>, calls: ShortersCall[]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < calls.length; i += SHORTERS_MAX_CALLS) out.push(...(await rpc.batch(calls.slice(i, i + SHORTERS_MAX_CALLS))));
  return out;
}

// ---------- now, memoized by the shorts read's hash (and its wallets)

let nowMemo: { key: string; p: Promise<{ read: NowRead; b: Builder }> } | null = null;

function readNow(data: BtShorts, coldkeys: string[]): Promise<{ read: NowRead; b: Builder }> {
  const key = `${data.hash} ${coldkeys.join(",")}`;
  if (nowMemo && nowMemo.key === key) return nowMemo.p;
  const p = (async () => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + HEAD_BUDGET_MS });
    const b = await builderFor(rpc, data.spec, data.hash);
    const answers = await sendAll(rpc, nowCalls(b, data, coldkeys));
    return { read: decodeNow(b, data, coldkeys, answers), b };
  })();
  nowMemo = { key, p };
  p.catch(() => {
    if (nowMemo && nowMemo.p === p) nowMemo = null;
  });
  return p;
}

// the codecs the archive's answers are tried with first: the head's (the now read's)
let headBuilder: Builder | null = null;

// ---------- 30D

const blockHashCached = cached(
  async (block: number): Promise<string> => {
    if (backingOff()) throw new Deferred(`the hash of block ${block}`);
    const [hash] = await archiveRpc().batch([["chain_getBlockHash", [block]]]);
    if (typeof hash !== "string" || !HASH_RE.test(hash)) throw Object.assign(new Error(`bittensor shorters: the archive has no hash for block ${block}`), { name: "BadData" });
    return hash;
  },
  ["hub-bt-blockhash-v1"],
  { revalidate: false, tags: ["hub-bt-shorters"] },
);

/** The group read: every missing wallet of a day block in one archive POST (two from the launch block on). */
async function readGroup(dayBlock: number, hash: string, coldkeys: string[]): Promise<Map<string, ThenEntry>> {
  const rpc = archiveRpc();
  const first = headBuilder;
  if (!first) throw new Deferred(`day block ${dayBlock}`);
  const tryWith = async (b: Builder, answers: unknown[]) => {
    const keys = thenShortKeys(b, dayBlock, coldkeys, answers);
    const second = keys.length ? await sendAll(rpc, thenShortCalls(b, hash, keys)) : [];
    return decodeThen(b, dayBlock, coldkeys, answers, keys, second);
  };
  const answers = await rpc.batch(thenCalls(first, hash, dayBlock, coldkeys));
  try {
    return await tryWith(first, answers);
  } catch (e) {
    if (!(e instanceof CodecMismatch)) throw e;
    // the bytes are another runtime's layout: read that block's own runtime and decode with it
    const [version] = (await rpc.batch([["state_getRuntimeVersion", [hash]]])) as [{ specVersion?: unknown } | null];
    const spec = Number(version?.specVersion);
    if (!Number.isInteger(spec)) throw new Error(`bittensor shorters: no runtime version at day block ${dayBlock}`);
    const own = await builderFor(rpc, spec, hash);
    console.warn(`[hub] shorters: day block ${dayBlock} read with spec ${spec}'s own codecs (${(e as Error).message})`);
    return tryWith(own, answers);
  }
}

// Misses waiting for their group, by day block; reads in flight by (day block, coldkey), so a second ask of the same
// wallet (a request while the first one's reads go on in after()) waits for the same read instead of a new group.
const waiting = new Map<number, { hash: string; items: { k: string; ok: (e: ThenEntry) => void; fail: (e: unknown) => void }[] }>();
const inFlight = new Map<string, Promise<ThenEntry>>();
let lastGroupAt = 0;

function flush(dayBlock: number): void {
  const g = waiting.get(dayBlock);
  waiting.delete(dayBlock);
  if (!g) return;
  const keys = [...new Set(g.items.map((x) => x.k))];
  const run = (async () => {
    if (backingOff()) throw new Deferred(`day block ${dayBlock}`);
    if (Date.now() - lastGroupAt < GROUP_GAP_MS) throw new Deferred(`day block ${dayBlock}, ${keys.length} wallets`);
    lastGroupAt = Date.now();
    const started = Date.now();
    const got = await readGroup(dayBlock, g.hash, keys);
    console.warn(`[hub] shorters: day block ${dayBlock}, ${keys.length} wallets read in ${Date.now() - started} ms`);
    return got;
  })();
  run.then(
    (got) => {
      for (const x of g.items) {
        const e = got.get(x.k);
        if (e) x.ok(e);
        else x.fail(new Error("bittensor shorters: a wallet asked is not in its group's answer"));
      }
    },
    (error) => {
      for (const x of g.items) x.fail(error);
    },
  );
}

function loadEntry(dayBlock: number, coldkey: string, hash: string): Promise<ThenEntry> {
  const id = `${dayBlock} ${coldkey}`;
  const hit = inFlight.get(id);
  if (hit) return hit;
  const p = new Promise<ThenEntry>((ok, fail) => {
    let g = waiting.get(dayBlock);
    if (!g) {
      g = { hash, items: [] };
      waiting.set(dayBlock, g);
      setTimeout(() => flush(dayBlock), COLLECT_MS);
    }
    g.items.push({ k: coldkey, ok, fail });
  }).finally(() => inFlight.delete(id));
  inFlight.set(id, p);
  return p;
}

const shorter30Cached = cached(
  async (dayBlock: number, coldkey: string, hash: string): Promise<ThenEntry> => sized("btshorter30d", await loadEntry(dayBlock, coldkey, hash)),
  ["hub-bt-shorter-30d-v1"],
  { revalidate: false, tags: ["hub-bt-shorters"] },
);

// ---------- the route's read

/** This instance's last answer: served when the panel's block is gone from the node or the read fails. */
let last: ShortersAnswer | null = null;

export async function getShortersAnswer(): Promise<ShortersResult> {
  const r = await readShorters(
    {
      shorts: async () => {
        const s = await getShorts();
        return s.ok ? s.data : null;
      },
      now: async (data, coldkeys) => {
        const { read, b } = await readNow(data, coldkeys);
        headBuilder = b;
        return read;
      },
      snapshot: async () => {
        const snap = await getBittensor();
        if (!snap.ok) return null;
        return {
          names: new Map(snap.data.subnets.map((s) => [s.netuid, s.name] as const)),
          registeredAt: new Map(snap.data.subnets.map((s) => [s.netuid, s.registeredAt] as const)),
        };
      },
      daySample: (block) => daySample(block),
      blockHash: (block) => blockHashCached(block),
      entry: (dayBlock, coldkey, hash) => shorter30Cached(dayBlock, coldkey, hash),
      wait: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
      clock: Date.now,
    },
    { waitMs: SHORTERS_WAIT_MS, last },
  );
  if (r.kind === "ok" && !r.fallback && (!last || r.answer.complete || !last.complete || r.answer.now.block > last.now.block)) last = r.answer;
  return r;
}
