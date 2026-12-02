// The Bittensor chain reader for the hub's 03 section: JSON-RPC over HTTPS to a public Opentensor node, decoded with
// codecs built at run time from the chain's own metadata (v15), so a runtime upgrade that adds fields needs no code
// change, and a layout we cannot decode fails loudly instead of being guessed (DATA.md section 5).
//
// Server only in practice: lib/hub/sources.ts (import "server-only") is its only importer, and a guard test checks no
// client component imports it. It does not import "server-only" itself so the unit tests can load it with Node's type
// stripping; for the same reason its only run-time imports are the two pinned @polkadot-api packages (MIT).
//
// Requests per refresh (one consistent snapshot, every read pinned to one finalized block hash):
//   POST 1  chain_getFinalizedHead + state_getRuntimeVersion
//   (POST   Metadata_metadata_at_version, only when the runtime spec version changes; about 454 KB)
//   POST 2  header, runtime version at that block, 4 runtime API calls, 8 storage items (one JSON-RPC batch)
//   POST 3  one state_queryStorageAt for three per-subnet maps
// The public node allows roughly one request a second per IP, so POSTs are spaced at least gapMs apart.
import { decAnyMetadata, unifyMetadata } from "@polkadot-api/substrate-bindings";
import { getDynamicBuilder, getLookupFn } from "@polkadot-api/metadata-builders";
import type { RawChainSnapshot, RawSubnetMaps } from "./bittensor";

export const BT_RPC = "https://entrypoint-finney.opentensor.ai:443";
/** Same chain and runtime; used once when the entrypoint fails (429, 5xx, timeout). */
export const BT_RPC_FALLBACK = "https://lite.chain.opentensor.ai:443";
/** Keeps old state (the public nodes keep about 300 blocks); only for the 24 hour net issuance read. */
export const BT_ARCHIVE = "https://archive.chain.opentensor.ai:443";

/** twox128("SubtensorModule") ++ twox128("TotalIssuance"): a plain u64 (rao), read on the archive node without metadata. */
export const TOTAL_ISSUANCE_KEY = "0x658faa385070e074c85bf6b568cf055557c875e4cff74148e4628f264b974c80";

export type RpcCall = [method: string, params: unknown[]];
/** One HTTP POST: resolves with the status and body text, rejects on network errors and timeouts. */
export type Post = (url: string, body: string, timeoutMs: number) => Promise<{ status: number; text: string }>;
export type Builder = ReturnType<typeof getDynamicBuilder>;

/** A node answered, but not with a usable result (a JSON-RPC error, a missing item, a body that is not JSON). */
export class ChainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChainError";
  }
}

/** The node is busy or unreachable (429, 5xx, timeout, network): worth one try on the fallback node. */
export class ChainUnreachable extends Error {
  status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = "ChainUnreachable";
    this.status = status;
  }
}

export const fetchPost: Post = async (url, body, timeoutMs) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: res.status, text: await res.text() };
};

export type Rpc = {
  /** One JSON-RPC batch in one POST; results in call order. */
  batch: (calls: RpcCall[]) => Promise<unknown[]>;
  /** How many POSTs were sent, and to which node the last one went. */
  stats: () => { posts: number; url: string };
};

/**
 * A JSON-RPC client over plain fetch. Every POST waits until at least gapMs after the previous one (the public node's
 * limit is about one request a second), each POST times out after callTimeoutMs, and nothing is sent after deadline.
 * When a node is busy or unreachable the same POST is tried once on the next URL, which is then kept for the rest of
 * this client's reads (one snapshot reads one node). JSON-RPC errors are not retried.
 */
export function createRpc(opts: {
  urls: string[];
  post?: Post;
  gapMs?: number;
  callTimeoutMs?: number;
  /** ms since the epoch after which nothing more is sent. */
  deadline: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}): Rpc {
  const post = opts.post ?? fetchPost;
  const gap = opts.gapMs ?? 1000;
  const callTimeout = opts.callTimeoutMs ?? 15_000;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let node = 0;
  let lastPost = -Infinity;
  let posts = 0;
  let id = 0;

  async function once(url: string, body: string): Promise<string> {
    const wait = lastPost + gap - now();
    if (wait > 0) await sleep(wait);
    const timeout = Math.min(callTimeout, opts.deadline - now());
    if (timeout <= 0) throw new ChainUnreachable("bittensor: out of time for this refresh", null);
    lastPost = now();
    posts++;
    let res: { status: number; text: string };
    try {
      res = await post(url, body, timeout);
    } catch (error) {
      throw new ChainUnreachable(`bittensor ${url}: ${(error as Error)?.name || "network error"}`, null);
    } finally {
      lastPost = now();
    }
    if (res.status === 429 || res.status >= 500) throw new ChainUnreachable(`bittensor ${url}: HTTP ${res.status}`, res.status);
    if (res.status !== 200) throw new ChainError(`bittensor ${url}: HTTP ${res.status}`);
    return res.text;
  }

  async function batch(calls: RpcCall[]): Promise<unknown[]> {
    const body = calls.map(([method, params]) => ({ jsonrpc: "2.0", id: ++id, method, params }));
    const text = JSON.stringify(body);
    let answer: string | undefined;
    for (;;) {
      try {
        answer = await once(opts.urls[node], text);
        break;
      } catch (error) {
        if (error instanceof ChainUnreachable && error.message.indexOf("out of time") < 0 && node + 1 < opts.urls.length) {
          node++;
          continue;
        }
        throw error;
      }
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(answer);
    } catch {
      throw new ChainError("bittensor: the node's answer is not JSON");
    }
    if (!Array.isArray(parsed)) throw new ChainError("bittensor: the node did not answer the batch with a list");
    const byId = new Map<unknown, { result?: unknown; error?: unknown }>();
    for (const item of parsed) if (item && typeof item === "object") byId.set((item as { id?: unknown }).id, item);
    return body.map((b) => {
      const item = byId.get(b.id);
      if (!item) throw new ChainError(`bittensor ${b.method}: no answer`);
      if (item.error) throw new ChainError(`bittensor ${b.method}: ${JSON.stringify(item.error).slice(0, 200)}`);
      return item.result;
    });
  }

  return { batch, stats: () => ({ posts, url: opts.urls[node] }) };
}

/** Option<OpaqueMetadata> from Metadata_metadata_at_version: 0x01, a SCALE compact length, then the metadata bytes. */
export function metadataBytes(hex: string): Uint8Array {
  if (typeof hex !== "string" || !/^0x([0-9a-f]{2})+$/i.test(hex)) throw new ChainError("metadata: not a hex string");
  const u8 = hexToBytes(hex);
  if (u8[0] !== 1) throw new ChainError("metadata: the node has no v15 metadata (None)");
  const mode = u8[1] & 3;
  let len: number;
  let start: number;
  if (mode === 0) [len, start] = [u8[1] >>> 2, 2];
  else if (mode === 1) [len, start] = [(u8[1] | (u8[2] << 8)) >>> 2, 3];
  else if (mode === 2) [len, start] = [((u8[1] | (u8[2] << 8) | (u8[3] << 16)) >>> 2) + u8[4] * 2 ** 22, 5];
  else throw new ChainError("metadata: length too large");
  if (start + len !== u8.length) throw new ChainError("metadata: length does not match the envelope");
  return u8.subarray(start, start + len);
}

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

function bytesToHex(u8: Uint8Array): string {
  let s = "0x";
  for (const b of u8) s += b.toString(16).padStart(2, "0");
  return s;
}

/** Codecs for every storage item and runtime call, from the metadata the node returned. */
export function builderFromMetadata(hex: string): Builder {
  return getDynamicBuilder(getLookupFn(unifyMetadata(decAnyMetadata(metadataBytes(hex)))));
}

// One builder per runtime spec version, kept for the life of the server instance (runtime upgrades come every few
// days; only the latest spec is kept).
const builders = new Map<number, Builder>();

async function builderFor(rpc: Rpc, specVersion: number, head: string): Promise<Builder> {
  const hit = builders.get(specVersion);
  if (hit) return hit;
  const [hex] = await rpc.batch([["state_call", ["Metadata_metadata_at_version", "0x0f000000", head]]]);
  const builder = builderFromMetadata(hex as string);
  builders.clear();
  builders.set(specVersion, builder);
  return builder;
}

/** For tests: start with an empty metadata cache, or with a builder already made. */
export function resetBuilders(seed?: { specVersion: number; builder: Builder }) {
  builders.clear();
  if (seed) builders.set(seed.specVersion, seed.builder);
}

const PER_SUBNET_MAPS = ["SubnetExcessTao", "FirstEmissionBlockNumber", "SubnetEmissionEnabled"] as const;

/**
 * Reads one consistent snapshot of everything the hub shows, pinned to the latest finalized block. Returns the decoded
 * values as the chain gives them (bigints, byte arrays); lib/hub/bittensor.ts checks and converts them.
 */
export async function readSnapshot(rpc: Rpc): Promise<RawChainSnapshot> {
  const [head, version] = (await rpc.batch([
    ["chain_getFinalizedHead", []],
    ["state_getRuntimeVersion", []],
  ])) as [string, { specVersion?: number } | null];
  if (typeof head !== "string" || !/^0x[0-9a-f]{64}$/i.test(head)) throw new ChainError("bittensor: bad finalized head");
  const specGuess = Number(version?.specVersion);
  if (!Number.isInteger(specGuess)) throw new ChainError("bittensor: no runtime spec version");
  const b = await builderFor(rpc, specGuess, head);

  type Plan = [RpcCall, (raw: unknown) => unknown];
  const call = (api: string, method: string): Plan => {
    const c = b.buildRuntimeCall(api, method);
    return [["state_call", [`${api}_${method}`, bytesToHex(c.args.enc([])), head]], (raw) => c.value.dec(raw as string)];
  };
  const storage = (pallet: string, item: string): Plan => {
    const s = b.buildStorage(pallet, item);
    return [["state_getStorage", [s.keys.enc(), head]], (raw) => (raw == null ? s.fallback : s.value.dec(raw as string))];
  };
  const plan = {
    header: [["chain_getHeader", [head]], (raw: unknown) => raw] as Plan,
    version: [["state_getRuntimeVersion", [head]], (raw: unknown) => raw] as Plan,
    dynamicInfo: call("SubnetInfoRuntimeApi", "get_all_dynamic_info"),
    prices: call("SwapRuntimeApi", "current_alpha_price_all"),
    toPrune: call("SubnetInfoRuntimeApi", "get_subnet_to_prune"),
    blockEmission: call("SubnetInfoRuntimeApi", "get_block_emission"),
    timestamp: storage("Timestamp", "Now"),
    totalIssuance: storage("SubtensorModule", "TotalIssuance"),
    immunityPeriod: storage("SubtensorModule", "NetworkImmunityPeriod"),
    subnetLimit: storage("SubtensorModule", "SubnetLimit"),
    cleanupQueue: storage("SubtensorModule", "DissolveCleanupQueue"),
    registrationQueue: storage("SubtensorModule", "NetworkRegistrationQueue"),
    taoUsd: storage("SubtensorModule", "TaoUsdPrice"),
  };
  const names = Object.keys(plan) as (keyof typeof plan)[];
  const answers = await rpc.batch(names.map((n) => plan[n][0]));
  const v = {} as Record<keyof typeof plan, unknown>;
  names.forEach((n, i) => {
    try {
      v[n] = plan[n][1](answers[i]);
    } catch (error) {
      throw new ChainError(`bittensor: cannot decode ${n} (spec ${specGuess}): ${(error as Error)?.message}`);
    }
  });
  const spec = Number((v.version as { specVersion?: number } | null)?.specVersion);
  // The runtime was upgraded between the two reads: the codecs may not fit this block. The next refresh will.
  if (spec !== specGuess) throw new ChainError(`bittensor: runtime changed from spec ${specGuess} to ${spec} during the read`);
  const header = v.header as { number?: string } | null;
  const block = typeof header?.number === "string" ? parseInt(header.number, 16) : NaN;

  // Three per-subnet maps for every registered netuid, in one state_queryStorageAt call.
  const netuids = Array.isArray(v.dynamicInfo)
    ? (v.dynamicInfo as ({ netuid?: unknown } | undefined)[]).filter((d) => d && typeof d.netuid === "number").map((d) => d!.netuid as number)
    : [];
  const codecs = PER_SUBNET_MAPS.map((m) => b.buildStorage("SubtensorModule", m));
  const keys: string[] = [];
  const keyTo = new Map<string, [number, number]>();
  codecs.forEach((c, m) =>
    netuids.forEach((n) => {
      const k = c.keys.enc(n);
      keys.push(k);
      keyTo.set(k.toLowerCase(), [m, n]);
    }),
  );
  const maps: RawSubnetMaps = new Map(netuids.map((n) => [n, { excessTao: codecs[0].fallback, firstEmissionBlock: codecs[1].fallback, emissionEnabled: codecs[2].fallback }]));
  if (keys.length) {
    const [changeSets] = (await rpc.batch([["state_queryStorageAt", [keys, head]]])) as [{ changes?: [string, string | null][] }[]];
    const changes = Array.isArray(changeSets) && changeSets[0] && Array.isArray(changeSets[0].changes) ? changeSets[0].changes : null;
    if (!changes) throw new ChainError("bittensor: state_queryStorageAt gave no changes");
    for (const [k, raw] of changes) {
      const hit = keyTo.get(String(k).toLowerCase());
      if (!hit) continue;
      const [m, n] = hit;
      let value: unknown;
      try {
        value = raw == null ? codecs[m].fallback : codecs[m].value.dec(raw);
      } catch (error) {
        throw new ChainError(`bittensor: cannot decode ${PER_SUBNET_MAPS[m]}[${n}]: ${(error as Error)?.message}`);
      }
      const row = maps.get(n)!;
      if (m === 0) row.excessTao = value;
      else if (m === 1) row.firstEmissionBlock = value;
      else row.emissionEnabled = value;
    }
  }

  return {
    block,
    specVersion: spec,
    timestamp: v.timestamp,
    dynamicInfo: v.dynamicInfo,
    prices: v.prices,
    toPrune: v.toPrune,
    blockEmission: v.blockEmission,
    totalIssuance: v.totalIssuance,
    immunityPeriod: v.immunityPeriod,
    subnetLimit: v.subnetLimit,
    cleanupQueue: v.cleanupQueue,
    registrationQueue: v.registrationQueue,
    taoUsd: v.taoUsd,
    perSubnet: maps,
  };
}

/**
 * Net TAO issuance over the last 7,200 blocks (about 24 hours): TotalIssuance now minus TotalIssuance then, read on the
 * archive node (the public nodes keep only about 300 blocks of state). Four small POSTs, about once an hour.
 */
export async function readNetIssuance(rpc: Rpc): Promise<{ block: number; issuedRao: string; earlierBlock: number; earlierIssuedRao: string }> {
  const [head] = (await rpc.batch([["chain_getFinalizedHead", []]])) as [string];
  const [header, now] = (await rpc.batch([
    ["chain_getHeader", [head]],
    ["state_getStorage", [TOTAL_ISSUANCE_KEY, head]],
  ])) as [{ number?: string } | null, string | null];
  const block = typeof header?.number === "string" ? parseInt(header.number, 16) : NaN;
  if (!Number.isInteger(block) || block < 7200) throw new ChainError("bittensor archive: bad header");
  const earlierBlock = block - 7200;
  const [earlierHash] = (await rpc.batch([["chain_getBlockHash", [earlierBlock]]])) as [string | null];
  if (typeof earlierHash !== "string") throw new ChainError("bittensor archive: no hash for the earlier block");
  const [then] = (await rpc.batch([["state_getStorage", [TOTAL_ISSUANCE_KEY, earlierHash]]])) as [string | null];
  if (typeof now !== "string" || typeof then !== "string") throw new ChainError("bittensor archive: TotalIssuance missing");
  return { block, issuedRao: now, earlierBlock, earlierIssuedRao: then };
}
