import "server-only";
import { cached, patiently } from "./cached";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, daySample, dayReadHooks, getBittensor, histPost, historicalBudgetAt, sized, type Builder } from "./sources";
import { getShorts, lastShorts } from "./sources-subnets";
import { NET_PAUSE_MS } from "./supply";
import type { BtShorts } from "./shorts";
import {
  CodecMismatch,
  SHORTERS_MAX_CALLS,
  SHORTERS_WAIT_MS,
  ShortersDeferred,
  THEN_SHORT_CALLS_PER_POST,
  batchLoader,
  decodeNow,
  decodeThen,
  gatedRead,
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
// fewer; from the launch block on 1 + S more calls for their S shorts then, in POSTs of THEN_SHORT_CALLS_PER_POST),
// through the hub's archive limiter (histPost), none while this instance is backing off after a -32004 (NET_PAUSE_MS)
// and at most one group every GROUP_GAP_MS (a group whose misses arrive while another is read goes right after it:
// shorters.ts batchLoader). The entries are looked up from the route itself, never inside another cached function (the
// nested unstable_cache bypass, sources.ts), and a held back or failed group throws inside its cached function, so
// nothing partial is cached. The day sample and the day block's hash are behind gates (shorters.ts gatedRead, review,
// Dec 16, 2026): a miss reads the archive only while this instance is not backing off (checked inside the cached
// function, so a hit is served even then), a read in flight is shared (the page's own day reads too), and a block
// whose read failed is not asked again for 5 minutes (the page's DAY_RETRY_MS).

const HASH_RE = /^0x[0-9a-f]{64}$/i;
const HEAD_BUDGET_MS = 15_000;
/** The public nodes answer about blocks this old at least (they keep about an hour of them). */
const NODE_KEEPS_MS = 45 * 60_000;
const ARCHIVE_BUDGET_MS = 25_000;
/** One archive group at most this often on an instance (a group whose misses arrive while another is read goes right after it). */
export const GROUP_GAP_MS = 2 * 60_000;
/** How long a group waits for more misses before it is read (the 12 entries' cache lookups end within a few ms). */
const COLLECT_MS = 100;

const backingOff = () => {
  const at = historicalBudgetAt();
  return at > 0 && Date.now() - at < NET_PAUSE_MS;
};

function archiveRpc() {
  return createRpc({ urls: [BT_ARCHIVE], post: histPost, gapMs: 0, deadline: Date.now() + ARCHIVE_BUDGET_MS, callTimeoutMs: ARCHIVE_BUDGET_MS });
}

/** Calls in POSTs of `per` at most (SHORTERS_MAX_CALLS by default), one after another; the answers in call order. */
async function sendAll(rpc: ReturnType<typeof createRpc>, calls: ShortersCall[], per = SHORTERS_MAX_CALLS): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < calls.length; i += per) out.push(...(await rpc.batch(calls.slice(i, i + per))));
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
    if (backingOff()) throw new ShortersDeferred(`the hash of block ${block}`);
    const [hash] = await archiveRpc().batch([["chain_getBlockHash", [block]]]);
    if (typeof hash !== "string" || !HASH_RE.test(hash)) throw Object.assign(new Error(`bittensor shorters: the archive has no hash for block ${block}`), { name: "BadData" });
    return hash;
  },
  ["hub-bt-blockhash-v1"],
  { revalidate: false, tags: ["hub-bt-shorters"] },
);

/** The group read: every missing wallet of a day block in one archive POST (from the launch block on, 1 + S more calls). */
async function readGroup(dayBlock: number, hash: string, coldkeys: string[]): Promise<Map<string, ThenEntry>> {
  const rpc = archiveRpc();
  const first = headBuilder;
  if (!first) throw new ShortersDeferred(`day block ${dayBlock}`);
  const tryWith = async (b: Builder, answers: unknown[]) => {
    const keys = thenShortKeys(b, dayBlock, coldkeys, answers);
    const second = keys.length ? await sendAll(rpc, thenShortCalls(b, hash, keys), THEN_SHORT_CALLS_PER_POST) : [];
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

// The batch loader (shorters.ts batchLoader): misses of a day block within COLLECT_MS are one group; a second ask of
// the same wallet (a request while the first one's reads go on in after()) waits for the same read.
const loadEntry = batchLoader<ThenEntry>({
  read: async (dayBlock, hash, keys) => {
    const started = Date.now();
    const got = await readGroup(dayBlock, hash, keys);
    console.warn(`[hub] shorters: day block ${dayBlock}, ${keys.length} wallets read in ${Date.now() - started} ms`);
    return got;
  },
  backingOff,
  clock: Date.now,
  collectMs: COLLECT_MS,
  gapMs: GROUP_GAP_MS,
});

const shorter30Cached = cached(
  async (dayBlock: number, coldkey: string, hash: string): Promise<ThenEntry> => sized("btshorter30d", await loadEntry(dayBlock, coldkey, hash)),
  ["hub-bt-shorter-30d-v1"],
  { revalidate: false, tags: ["hub-bt-shorters"] },
);

// ---------- the gates in front of the day block's prices and hash (shorters.ts gatedRead)

const daySampleGated = gatedRead({
  read: (block) => daySample(block),
  clock: Date.now,
  retryMs: dayReadHooks.retryMs,
  inFlight: dayReadHooks.inFlight,
  retryAt: dayReadHooks.retryAt,
  failed: dayReadHooks.failed,
});

const blockHashGated = gatedRead({ read: (block) => blockHashCached(block), clock: Date.now, retryMs: dayReadHooks.retryMs });

// ---------- the route's read

/** This instance's last answer: served when the panel's block is gone from the node or the read fails. */
let last: ShortersAnswer | null = null;

export async function getShortersAnswer(): Promise<ShortersResult> {
  const r = await readShorters(
    {
      shorts: async () => {
        // a reading from the last visit, hours ago, is of a block the nodes no longer have: then the new one is waited for
        const was = await lastShorts();
        const s = await (was && Date.now() - was.asOf > NODE_KEEPS_MS ? patiently(getShorts) : getShorts());
        return s.ok ? s.data : null;
      },
      now: async (data, coldkeys) => {
        const { read, b } = await readNow(data, coldkeys).catch((e: unknown) => {
          console.warn(`[hub] shorters: now at block ${data.block}: ${(e as Error)?.message}`);
          throw e;
        });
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
      daySample: (block) => daySampleGated(block),
      blockHash: (block) => blockHashGated(block),
      entry: (dayBlock, coldkey, hash) => shorter30Cached(dayBlock, coldkey, hash),
      wait: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
      clock: Date.now,
    },
    { waitMs: SHORTERS_WAIT_MS, last },
  );
  if (r.kind === "ok" && !r.fallback && (!last || r.answer.complete || !last.complete || r.answer.now.block > last.now.block)) last = r.answer;
  return r;
}
