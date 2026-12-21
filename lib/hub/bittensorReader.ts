// Archive and chain reads for the subnet screener (lib/hub/sources-subnets.ts is the only caller): the short-range
// anchors (1H, 4H, 1D) with the 24h volume and root proportion (lib/hub/subnetFlows.ts), one fixed block's prices for
// the subnet chart, and the subnets' on-chain identities (logo and links). The RPC client and the metadata codecs are
// handed in (lib/hub/sources.ts re-exports the chain reader's), so this module imports only pure modules and the tests
// can drive it with recorded answers.
import type { getDynamicBuilder } from "@polkadot-api/metadata-builders";
import { RECENT_SPANS, WEEK_SPAN, anchorGuess, anchorRefine, closestAnchor, type RawRecent, type RecentKey } from "./bittensorRecent.ts";
import { FLOW_ANCHOR_ITEMS, FLOW_HEAD_ITEMS, FLOW_WEEK_ITEMS, VALUE_NETUID, type RawFlows, type RawMaps } from "./subnetFlows.ts";

type Builder = ReturnType<typeof getDynamicBuilder>;
type Settled = { ok: true; result: unknown } | { ok: false; error: string };
/** The parts of lib/hub/chain.ts's Rpc used here. */
export type ReaderRpc = {
  batch: (calls: [string, unknown[]][]) => Promise<unknown[]>;
  batchSettled: (calls: [string, unknown[]][]) => Promise<Settled[]>;
};

class ReadError extends Error {
  constructor(message: string) {
    super(`bittensor reader: ${message}`);
    this.name = "ChainError";
  }
}

const HASH = /^0x[0-9a-f]{64}$/i;

export function bytesToHex(u8: Uint8Array): string {
  let s = "0x";
  for (const b of u8) s += b.toString(16).padStart(2, "0");
  return s;
}

/** The finalized head's hash, number and runtime spec version. */
export async function readHead(rpc: ReaderRpc): Promise<{ hash: string; number: number; specVersion: number }> {
  const [hash, version] = (await rpc.batch([
    ["chain_getFinalizedHead", []],
    ["state_getRuntimeVersion", []],
  ])) as [unknown, { specVersion?: unknown } | null];
  if (typeof hash !== "string" || !HASH.test(hash)) throw new ReadError("bad finalized head");
  const specVersion = Number(version?.specVersion);
  if (!Number.isInteger(specVersion)) throw new ReadError("no runtime spec version");
  const [header] = (await rpc.batch([["chain_getHeader", [hash]]])) as [{ number?: unknown } | null];
  const number = typeof header?.number === "string" ? parseInt(header.number, 16) : NaN;
  if (!Number.isInteger(number) || number <= 0) throw new ReadError("bad header");
  return { hash, number, specVersion };
}

/** Block hashes for a list of block numbers (one call); a block the node does not know is null. */
export async function blockHashes(rpc: ReaderRpc, blocks: number[]): Promise<(string | null)[]> {
  if (!blocks.length) return [];
  const [hashes] = (await rpc.batch([["chain_getBlockHash", [blocks]]])) as [unknown];
  if (!Array.isArray(hashes) || hashes.length !== blocks.length) throw new ReadError("chain_getBlockHash did not answer the list");
  return hashes.map((h) => (typeof h === "string" && HASH.test(h) ? h : null));
}

/** Timestamp.Now at each hash (one batch; a failed or missing one is null). */
export async function blockTimes(rpc: ReaderRpc, b: Builder, hashes: (string | null)[]): Promise<(number | null)[]> {
  const now = b.buildStorage("Timestamp", "Now");
  const idx = hashes.map((h, i) => (h ? i : -1)).filter((i) => i >= 0);
  const out: (number | null)[] = hashes.map(() => null);
  if (!idx.length) return out;
  const got = await rpc.batchSettled(idx.map((i) => ["state_getStorage", [now.keys.enc(), hashes[i]]]));
  idx.forEach((i, k) => {
    const g = got[k];
    if (!g.ok || typeof g.result !== "string") return;
    try {
      const v = now.value.dec(g.result);
      const n = typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : NaN;
      out[i] = Number.isFinite(n) ? n : null;
    } catch {
      out[i] = null;
    }
  });
  return out;
}

/**
 * SwapRuntimeApi.current_alpha_price_all at one hash, decoded with the current runtime's codecs (as the 30-day history
 * does); null when the call fails or does not decode. One block per POST: the archive answers concurrent POSTs in
 * parallel but works through a batch one call at a time (Dec 3, 2026: five cold blocks took 47 s in one batch and
 * 11 s as five POSTs), so the caller runs several of these at once.
 */
export async function pricesAtHash(rpc: ReaderRpc, b: Builder, hash: string): Promise<unknown> {
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  let answer: Settled | undefined;
  try {
    [answer] = await rpc.batchSettled([["state_call", ["SwapRuntimeApi_current_alpha_price_all", bytesToHex(call.args.enc([])), hash]]]);
  } catch {
    return null; // a timeout or a busy node: this block is a gap (the head's gap fails the read in buildRecent)
  }
  if (!answer || !answer.ok || typeof answer.result !== "string") return null;
  try {
    return call.value.dec(answer.result);
  } catch {
    return null;
  }
}

/** Runs a read once more when it fails (the archive's address spreads POSTs over nodes; one may not know the block yet). */
async function twice<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    return read();
  }
}

/** The netuids of every registered subnet at `hash`, root included: the keys of SubtensorModule.NetworksAdded. One POST. */
export async function subnetNetuids(rpc: ReaderRpc, b: Builder, hash: string): Promise<number[]> {
  const s = b.buildStorage("SubtensorModule", "NetworksAdded");
  const [keys] = (await rpc.batch([["state_getKeysPaged", [s.keys.enc(), 1000, null, hash]]])) as [unknown];
  if (!Array.isArray(keys) || keys.some((k) => typeof k !== "string")) throw new ReadError("NetworksAdded: state_getKeysPaged did not answer a list");
  const out = (keys as string[]).map((k) => (s.keys.dec(k) as unknown[])[0]);
  if (!out.length || out.some((n) => typeof n !== "number" || !Number.isInteger(n))) throw new ReadError("NetworksAdded: a key is not a netuid");
  return (out as number[]).sort((a, c) => a - c);
}

/**
 * A per-subnet storage item's codecs: "Item" is SubtensorModule's, "Pallet.Item" another pallet's (the Lending books,
 * lib/hub/subnetFlows.ts LENDING_ITEMS). Null for another pallet's item the runtime's metadata does not have, so a
 * runtime without it reads the rest as before; SubtensorModule's own items must exist (an error, as always).
 */
function subnetStorage(b: Builder, item: string): ReturnType<Builder["buildStorage"]> | null {
  const dot = item.indexOf(".");
  if (dot < 0) return b.buildStorage("SubtensorModule", item);
  try {
    return b.buildStorage(item.slice(0, dot), item.slice(dot + 1));
  } catch {
    return null;
  }
}

/**
 * Per-subnet maps at one or more hashes, one POST: one state_queryStorageAt per hash (a JSON-RPC batch when there are
 * several), each item's decoded value per netuid. A key the node answers with no value holds the item's default (as
 * the runtime reads it; a Lending item at a block before the pallet existed reads its default, 0); a key it leaves out
 * of its answer is left out here too (never filled in, so a missing reading cannot pass for a zero). Each hash's
 * answer stands alone: one that fails or does not decode is null. An item the metadata lacks (subnetStorage) is absent.
 * A StorageValue (no key arguments: the pool tax rate, lib/hub/subnetFlows.ts POOL_TAX_ITEM) is one key, its value kept
 * under VALUE_NETUID; one whose bytes do not decode is left out of its item alone (the rest of that hash still stands).
 */
export async function readSubnetMapsAt(
  rpc: ReaderRpc,
  b: Builder,
  reads: { hash: string; items: readonly string[] }[],
  netuids: number[],
): Promise<(RawMaps | null)[]> {
  const plans = reads.map(({ hash, items: wanted }) => {
    const built = wanted.map((item) => [item, subnetStorage(b, item)] as const).filter((x) => x[1] !== null);
    const items = built.map((x) => x[0]);
    const codecs = built.map((x) => x[1] as NonNullable<(typeof x)[1]>);
    const keys: string[] = [];
    const keyTo = new Map<string, [number, number]>();
    codecs.forEach((c, i) => {
      if (c.len === 0) {
        const k = c.keys.enc();
        keys.push(k);
        keyTo.set(k.toLowerCase(), [i, VALUE_NETUID]);
        return;
      }
      netuids.forEach((n) => {
        const k = c.keys.enc(n);
        keys.push(k);
        keyTo.set(k.toLowerCase(), [i, n]);
      });
    });
    return { hash, items, codecs, keys, keyTo };
  });
  const answers = await rpc.batchSettled(plans.map((p) => ["state_queryStorageAt", [p.keys, p.hash]]));
  return plans.map((p, at) => {
    const got = answers[at];
    const sets = got && got.ok ? (got.result as { changes?: [string, string | null][] }[]) : null;
    const changes = Array.isArray(sets) && sets[0] && Array.isArray(sets[0].changes) ? sets[0].changes : null;
    if (!changes) return null;
    const out: RawMaps = {};
    for (const item of p.items) out[item] = [];
    for (const [k, raw] of changes) {
      const hit = p.keyTo.get(String(k).toLowerCase());
      if (!hit) continue;
      const [i, n] = hit;
      let value: unknown;
      try {
        value = raw == null ? p.codecs[i].fallback : p.codecs[i].value.dec(raw);
      } catch {
        // a StorageValue that does not decode (the pool tax rate in another layout) is left out alone: the flows use the
        // rate's schedule (lib/hub/subnetFlows.ts windowTax); any other value we cannot decode: this hash's maps are not used
        if (n === VALUE_NETUID) {
          console.warn(`[hub] bt flows: ${p.items[i]} did not decode at ${p.hash}; left out`);
          continue;
        }
        return null;
      }
      out[p.items[i]].push([n, value]);
    }
    return out;
  });
}

/** The same maps at one hash (one POST); throws when the node does not answer them. */
export async function readSubnetMaps(rpc: ReaderRpc, b: Builder, hash: string, items: readonly string[], netuids: number[]): Promise<RawMaps> {
  const [maps] = await readSubnetMapsAt(rpc, b, [{ hash, items }], netuids);
  if (!maps) throw new ReadError(`state_queryStorageAt gave no usable answer for ${items.join(", ")}`);
  return maps;
}

/** How long the flows (lib/hub/subnetFlows.ts) may still run once the prices are in; later, they are left out (n/a). */
export const FLOWS_GRACE_MS = 4_000;

/**
 * The flows' storage: the netuid list (already asked for), then the head's maps (one POST) and, in one more POST, the
 * 1D anchor's and the 7-day block's (two state_queryStorageAt in one batch), the two POSTs at once, each tried twice.
 * Never throws: a part that does not load is null.
 */
async function readFlows(
  rpc: ReaderRpc,
  b: Builder,
  headHash: string,
  anchorHash: string | null,
  weekHash: string | null,
  netuidsP: Promise<number[] | null>,
): Promise<RawFlows> {
  const netuids = await netuidsP;
  if (!netuids) return { netuids: null, head: null, anchor: null, week: null };
  const past = [
    ...(anchorHash ? [{ hash: anchorHash, items: FLOW_ANCHOR_ITEMS }] : []),
    ...(weekHash ? [{ hash: weekHash, items: FLOW_WEEK_ITEMS }] : []),
  ];
  // the 1D and 7D maps in one POST; a hash whose answer failed is asked once more on its own (one more POST)
  const readPast = async (): Promise<(RawMaps | null)[]> => {
    if (!past.length) return [];
    const none = (n: number) => Array.from({ length: n }, (): RawMaps | null => null);
    const got = await readSubnetMapsAt(rpc, b, past, netuids).catch(() => none(past.length));
    const missing = got.flatMap((m, i) => (m === null ? [i] : []));
    if (missing.length) {
      const again = await readSubnetMapsAt(rpc, b, missing.map((i) => past[i]), netuids).catch(() => none(missing.length));
      missing.forEach((i, k) => (got[i] = again[k]));
    }
    return got;
  };
  const [head, back] = await Promise.all([
    twice(() => readSubnetMaps(rpc, b, headHash, FLOW_HEAD_ITEMS, netuids)).catch(() => null),
    readPast(),
  ]);
  return { netuids, head, anchor: anchorHash ? back[0] : null, week: weekHash ? back[anchorHash ? 1 : 0] : null };
}

/**
 * The head (RECENT_MARGIN blocks behind the finalized tip) and the three anchors: guesses at 12 s a block, their
 * times, one correction by the measured block time, then the closest of the two in time. Then the prices at the head
 * and the anchors, all at once (`parallel` runs the four price calls concurrently). POSTs: head and version, header,
 * the hashes and times of the guesses (2), of the corrections (2), and four price calls. A failed anchor is a null.
 *
 * E1 (Dec 14, 2026): a price call that failed (a cold block past its time, a node that does not know the block yet) is
 * made once more on its own, with its hash and time read again when they were missing too (readBlockRaw), while the
 * read's budget lasts. Only then is the anchor a null (keepAnchors and the screener take it from there).
 *
 * The flows (24h volume, root proportion, the 1D and 7D TAO flow) add three POSTs and no round trip: the netuid list
 * goes alongside the guesses' times, the head's maps and the 1D anchor's and 7-day block's maps (one POST) alongside the
 * price calls. The 7-day block is found with the anchors: its guess rides in the guesses' hash and time POSTs, its
 * correction in the anchors' correction POSTs only when those are made anyway (else the guess stands, a few blocks
 * off 7 days); no price is read there. They may finish at most `graceMs` after the prices; a part that is late or
 * fails is null (those columns read n/a, or hide), never a failed read.
 */
export async function readRecentRaw(
  rpc: ReaderRpc,
  builderFor: (specVersion: number, hash: string) => Promise<Builder>,
  parallel: <T>(jobs: (() => Promise<T>)[]) => Promise<T[]>,
  margin: number,
  graceMs: number = FLOWS_GRACE_MS,
): Promise<RawRecent> {
  const tip = await readHead(rpc);
  const b = await builderFor(tip.specVersion, tip.hash);
  // The node that answers the next POST can be further behind than `margin` (seen Dec 3, 2026): step back further.
  let head = tip.number - margin;
  for (const extra of [0, 1, 3, 7]) {
    head = tip.number - margin * (1 + extra);
    const [h] = await blockHashes(rpc, [head]);
    if (h) break;
    if (extra === 7) throw new ReadError(`no hash for block ${head}`);
  }
  // the three price anchors, then the flows' 7-day block (found the same way, in the same POSTs)
  const spans: { key: RecentKey | typeof WEEK_SPAN.key; ms: number }[] = [...RECENT_SPANS, WEEK_SPAN];
  const guesses = spans.map((s) => anchorGuess(head, s.ms));
  const h1 = await blockHashes(rpc, [head, ...guesses]);
  const headHash = h1[0];
  if (!headHash) throw new ReadError(`no hash for block ${head}`);
  const netuidsP = twice(() => subnetNetuids(rpc, b, headHash)).catch(() => null);
  const t1 = await blockTimes(rpc, b, h1);
  const headTs = t1[0];
  if (headTs === null) throw new ReadError(`no time for block ${head}`);
  const refined = spans.map((s, i) => {
    const gt = t1[i + 1];
    return gt === null ? guesses[i] : anchorRefine(head, headTs, guesses[i], gt, s.ms);
  });
  // the price anchors' corrections; the 7-day block's rides along only when they need that POST anyway, else its guess
  // stands (a few blocks off 7 days, its own time read): the flows never add a POST to the read
  const fix = refined.map((r, i) => r !== guesses[i]);
  const anchorsFix = fix.slice(0, RECENT_SPANS.length).some(Boolean);
  const again = refined.filter((_, i) => fix[i] && (i < RECENT_SPANS.length || anchorsFix));
  const h2 = await blockHashes(rpc, again);
  const t2 = await blockTimes(rpc, b, h2);
  const known = new Map<number, { hash: string | null; ts: number | null }>();
  [head, ...guesses].forEach((n, i) => known.set(n, { hash: h1[i], ts: t1[i] }));
  again.forEach((n, i) => known.set(n, { hash: h2[i], ts: t2[i] }));
  const found = spans.map((s, i) => {
    const cands = [guesses[i], refined[i]]
      .map((n) => ({ block: n, ts: known.get(n)?.ts ?? NaN, hash: known.get(n)?.hash ?? null }))
      .filter((c) => c.hash !== null);
    const best = closestAnchor(cands, headTs - s.ms);
    const hit = best ? cands.find((c) => c.block === best.block)! : null;
    return { block: hit ? hit.block : guesses[i], ts: hit ? hit.ts : null, hash: hit ? hit.hash : null };
  });
  const picks = RECENT_SPANS.map((s, i) => ({ key: s.key as RecentKey, ...found[i] }));
  const week = found[RECENT_SPANS.length];
  const hashes = [headHash, ...picks.map((p) => p.hash)];
  const d1 = picks.find((p) => p.key === "d1");
  const flowsP = readFlows(rpc, b, headHash, d1 ? d1.hash : null, week.hash, netuidsP);
  const prices = await parallel(hashes.map((h) => () => (h ? pricesAtHash(rpc, b, h) : Promise.resolve(null))));
  // E1 step 1: each read that failed, once more on its own (the head's price call alone; an anchor's with its hash and
  // time again when either was missing)
  const retry = prices.map((p, i) => (p === null ? i : -1)).filter((i) => i >= 0);
  if (retry.length) {
    const redo = await parallel(
      retry.map((i) => async (): Promise<{ prices: unknown; ts?: unknown } | null> => {
        if (i === 0) return { prices: await pricesAtHash(rpc, b, headHash) };
        const p = picks[i - 1];
        if (p.hash) return { prices: await pricesAtHash(rpc, b, p.hash) };
        // no hash or time for the block either: its hash, then its time and prices (readBlockRaw, two POSTs)
        return readBlockRaw(rpc, b, p.block).catch(() => null);
      }),
    );
    retry.forEach((i, k) => {
      const r = redo[k];
      if (!r || r.prices === null || r.prices === undefined) return;
      prices[i] = r.prices;
      if (i > 0 && r.ts !== undefined) {
        const t = typeof r.ts === "bigint" ? Number(r.ts) : typeof r.ts === "number" ? r.ts : null;
        picks[i - 1] = { ...picks[i - 1], ts: t };
      }
    });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), graceMs);
  });
  const flows = await Promise.race([flowsP, late]);
  clearTimeout(timer);
  return {
    head,
    specVersion: tip.specVersion,
    headTs,
    headPrices: prices[0],
    anchors: picks.map((p, i) => ({ key: p.key, block: p.block, ts: p.ts, prices: prices[i + 1] })),
    week: week.hash ? { block: week.block, ts: week.ts } : null,
    flows,
  };
}

/**
 * One fixed block: its hash (one POST), then its time and prices (one POST: the time is a fast storage read, the
 * price call the slow part). Throws when any part is missing, so nothing partial is cached. `known`: the block's hash,
 * when the caller has read it already (Trending asks for all of its blocks' hashes in one POST).
 */
export async function readBlockRaw(rpc: ReaderRpc, b: Builder, block: number, known?: string | null): Promise<{ ts: unknown; prices: unknown }> {
  const hash = known ?? (await blockHashes(rpc, [block]))[0];
  if (!hash) throw new ReadError(`no hash for block ${block}`);
  const now = b.buildStorage("Timestamp", "Now");
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const [t, p] = await rpc.batchSettled([
    ["state_getStorage", [now.keys.enc(), hash]],
    ["state_call", ["SwapRuntimeApi_current_alpha_price_all", bytesToHex(call.args.enc([])), hash]],
  ]);
  if (!t || !t.ok || typeof t.result !== "string" || !p || !p.ok || typeof p.result !== "string") throw new ReadError(`block ${block} did not answer`);
  try {
    return { ts: now.value.dec(t.result), prices: call.value.dec(p.result) };
  } catch {
    throw new ReadError(`block ${block} did not decode`);
  }
}

// ---------- chain track, B3 and B6 (Dec 14, 2026): one day block's network and per-subnet values (lib/hub/supply.ts)

/** The per-subnet items a day block reads for each netuid (Stake flow's 30D and 90D, lib/hub/supply.ts dayPairs). */
export const NET_SUBNET_ITEMS = ["SubnetTaoFlow", "SubnetProtocolFlow", "SubnetTAO", "NetworkRegisteredAt"] as const;
/**
 * A day block's Lending books per netuid (Dec 16, 2026: from SHORTS_FROM_BLOCK on, lib/hub/supply.ts hub-bt-net-day-v2),
 * in the same state_queryStorageAt (no new POST, still one historical block): SyntheticOutstanding and LongLiftTotal,
 * positions open on the subnet (lib/hub/subnetFlows.ts LENDING_ITEMS), and ShortLiftTotal and ShortProceedsTotal, the
 * open shorts' lift and sale proceeds (what moved the pool on neither counter). Each a u64 ValueQuery map (rao): no value
 * reads its default, 0.
 */
export const NET_LENDING_ITEMS = ["Lending.SyntheticOutstanding", "Lending.LongLiftTotal", "Lending.ShortLiftTotal", "Lending.ShortProceedsTotal"] as const;

/**
 * One day block as the node answered it, decoded: Timestamp.Now and TotalIssuance (required), TotalStake, SubnetTAO[0]
 * (root's pool), BetaIndexSnapshot and System.LastRuntimeUpgrade (null when the item has no value at the block, or its bytes do not decode with
 * the current runtime's codecs), and per netuid asked [netuid, NetworkRegisteredAt (null: no value), SubnetTaoFlow,
 * SubnetProtocolFlow, SubnetTAO] (an absent counter is its default, 0, as readSubnetMapsAt reads it). `subnets` is null
 * when no netuid was asked (a monthly block older than the flows).
 */
export type RawNetAt = {
  block: number;
  ts: unknown;
  issued: unknown;
  stake: unknown;
  root: unknown;
  beta: unknown;
  /** System.LastRuntimeUpgrade (spec_version and spec_name), null when it does not decode. */
  spec: unknown;
  subnets: [netuid: number, registeredAt: unknown, taoFlow: unknown, protocolFlow: unknown, subnetTao: unknown][] | null;
  /** With `lending` asked: per netuid [netuid, SyntheticOutstanding, LongLiftTotal, ShortLiftTotal, ShortProceedsTotal]. */
  lending?: [netuid: number, synthetic: unknown, longLift: unknown, shortLift: unknown, proceeds: unknown][] | null;
};

/**
 * One block's network keys and, for `netuids`, its per-subnet keys: the block's hash (one POST), then every key in one
 * state_queryStorageAt (one POST, one historical block for the archive's budget however many keys: probe P3, 649 keys,
 * about 60 KB; with `lending`, NET_LENDING_ITEMS for the same netuids too, 1,293 keys at 161 netuids, about 150 KB).
 * Throws when the hash, the time or TotalIssuance is missing, when the node leaves a key out of its answer, when a
 * required, per-subnet or Lending value does not decode, or when `lending` is asked and the runtime's metadata has no
 * Lending item, so nothing partial is ever cached; a -32004 refusal throws lib/hub/chain.ts's HistoricalBudget
 * (rpc.batch).
 */
export async function readNetAt(rpc: ReaderRpc, b: Builder, block: number, netuids: readonly number[] | null, opts: { lending?: boolean } = {}): Promise<RawNetAt> {
  const [hash] = await blockHashes(rpc, [block]);
  if (!hash) throw new ReadError(`no hash for block ${block}`);
  const now = b.buildStorage("Timestamp", "Now");
  const issued = b.buildStorage("SubtensorModule", "TotalIssuance");
  const stake = b.buildStorage("SubtensorModule", "TotalStake");
  const tao = b.buildStorage("SubtensorModule", "SubnetTAO");
  const beta = b.buildStorage("SubtensorModule", "BetaIndexSnapshot");
  const upgrade = b.buildStorage("System", "LastRuntimeUpgrade");
  const net = [now.keys.enc(), issued.keys.enc(), stake.keys.enc(), tao.keys.enc(0), beta.keys.enc(), upgrade.keys.enc()];
  const per = netuids ? NET_SUBNET_ITEMS.map((item) => b.buildStorage("SubtensorModule", item)) : [];
  const perKeys = (netuids ?? []).map((n) => per.map((c) => c.keys.enc(n)));
  const books = opts.lending && netuids ? NET_LENDING_ITEMS.map((item) => subnetStorage(b, item)) : [];
  if (books.some((c) => c === null)) throw new ReadError(`block ${block}: the runtime's metadata has no Lending books`);
  const lend = books as NonNullable<(typeof books)[number]>[];
  const lendKeys = opts.lending && netuids ? netuids.map((n) => lend.map((c) => c.keys.enc(n))) : [];
  const keys = [...new Set([...net, ...perKeys.flat(), ...lendKeys.flat()].map((k) => k.toLowerCase()))];
  const [sets] = (await rpc.batch([["state_queryStorageAt", [keys, hash]]])) as [{ changes?: [string, string | null][] }[] | null];
  const changes = Array.isArray(sets) && sets[0] && Array.isArray(sets[0].changes) ? sets[0].changes : null;
  if (!changes) throw new ReadError(`block ${block}: state_queryStorageAt gave no changes`);
  const got = new Map<string, string | null>();
  for (const [k, v] of changes) got.set(String(k).toLowerCase(), typeof v === "string" ? v : null);
  for (const k of keys) if (!got.has(k)) throw new ReadError(`block ${block}: the node left a key out of its answer`);
  const raw = (k: string) => got.get(k.toLowerCase()) ?? null;
  // required: a missing or undecodable time or issuance throws
  const need = (c: typeof now, k: string, what: string): unknown => {
    const v = raw(k);
    if (v === null) throw new ReadError(`block ${block}: no ${what}`);
    try {
      return c.value.dec(v);
    } catch {
      throw new ReadError(`block ${block}: ${what} did not decode`);
    }
  };
  // optional: no value, or bytes the current codecs cannot read (a layout from another runtime), is null
  const soft = (c: typeof now, k: string): unknown => {
    const v = raw(k);
    if (v === null) return null;
    try {
      return c.value.dec(v);
    } catch {
      return null;
    }
  };
  let subnets: RawNetAt["subnets"] = null;
  if (netuids) {
    subnets = netuids.map((n, i) => {
      const [flow, proto, pool, reg] = perKeys[i].map((k, j) => {
        const v = raw(k);
        // NetworkRegisteredAt with no value means no subnet at that netuid; an absent counter holds its default (0)
        if (v === null) return j === 3 ? null : per[j].fallback;
        try {
          return per[j].value.dec(v);
        } catch {
          throw new ReadError(`block ${block}: ${NET_SUBNET_ITEMS[j]}[${n}] did not decode`);
        }
      });
      return [n, reg, flow, proto, pool];
    });
  }
  let lending: RawNetAt["lending"] = null;
  if (opts.lending && netuids) {
    lending = netuids.map((n, i) => {
      const [synthetic, longLift, shortLift, proceeds] = lendKeys[i].map((k, j) => {
        const v = raw(k);
        if (v === null) return lend[j].fallback;
        try {
          return lend[j].value.dec(v);
        } catch {
          throw new ReadError(`block ${block}: ${NET_LENDING_ITEMS[j]}[${n}] did not decode`);
        }
      });
      return [n, synthetic, longLift, shortLift, proceeds];
    });
  }
  return {
    block,
    ts: need(now, net[0], "Timestamp.Now"),
    issued: need(issued, net[1], "TotalIssuance"),
    stake: soft(stake, net[2]),
    root: soft(tao, net[3]),
    beta: soft(beta, net[4]),
    spec: soft(upgrade, net[5]),
    subnets,
    ...(opts.lending && netuids ? { lending } : {}),
  };
}

/**
 * The live endpoint's chain read (app/(swarm)/swarm/api/hub/live, through lib/hub/sources-live.ts): the finalized
 * head's number, time and every subnet's alpha price, from the public node. Two POSTs once the head's codecs are
 * built (the head and runtime version, then the header, the price call and Timestamp.Now pinned to that head's hash),
 * three on an instance's first read (the metadata). Throws when any part is missing, so nothing partial is cached.
 */
export async function readLiveHead(
  rpc: ReaderRpc,
  builderFor: (specVersion: number, hash: string) => Promise<Builder>,
): Promise<{ block: number; ts: unknown; prices: unknown }> {
  const [hash, version] = (await rpc.batch([
    ["chain_getFinalizedHead", []],
    ["state_getRuntimeVersion", []],
  ])) as [unknown, { specVersion?: unknown } | null];
  if (typeof hash !== "string" || !HASH.test(hash)) throw new ReadError("bad finalized head");
  const specVersion = Number(version?.specVersion);
  if (!Number.isInteger(specVersion)) throw new ReadError("no runtime spec version");
  const b = await builderFor(specVersion, hash);
  const now = b.buildStorage("Timestamp", "Now");
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const [header, t, p] = (await rpc.batch([
    ["chain_getHeader", [hash]],
    ["state_getStorage", [now.keys.enc(), hash]],
    ["state_call", ["SwapRuntimeApi_current_alpha_price_all", bytesToHex(call.args.enc([])), hash]],
  ])) as [{ number?: unknown } | null, unknown, unknown];
  const block = header && typeof header.number === "string" ? parseInt(header.number, 16) : NaN;
  if (!Number.isInteger(block) || block <= 0) throw new ReadError("bad header");
  if (typeof t !== "string" || typeof p !== "string") throw new ReadError(`block ${block} did not answer`);
  try {
    return { block, ts: now.value.dec(t), prices: call.value.dec(p) };
  } catch {
    throw new ReadError(`block ${block} did not decode`);
  }
}

/** A subnet's identity as the chain holds it (SubtensorModule.SubnetIdentitiesV3): byte fields, decoded later. */
export type RawIdentity = { netuid: number; fields: Record<string, unknown> };

/**
 * Every SubnetIdentitiesV3 entry at the finalized head: the map's keys (state_getKeysPaged on the map's prefix, one page
 * of up to 1,000) and their values (state_queryStorageAt), decoded with the head's codecs. Two POSTs.
 */
export async function readIdentitiesRaw(
  rpc: ReaderRpc,
  builderFor: (specVersion: number, hash: string) => Promise<Builder>,
): Promise<RawIdentity[]> {
  const tip = await readHead(rpc);
  const b = await builderFor(tip.specVersion, tip.hash);
  const s = b.buildStorage("SubtensorModule", "SubnetIdentitiesV3");
  const prefix = s.keys.enc();
  const [keys] = (await rpc.batch([["state_getKeysPaged", [prefix, 1000, null, tip.hash]]])) as [unknown];
  if (!Array.isArray(keys) || keys.some((k) => typeof k !== "string")) throw new ReadError("state_getKeysPaged did not answer a list");
  if (!keys.length) return [];
  const [sets] = (await rpc.batch([["state_queryStorageAt", [keys, tip.hash]]])) as [{ changes?: [string, string | null][] }[]];
  const changes = Array.isArray(sets) && sets[0] && Array.isArray(sets[0].changes) ? sets[0].changes : null;
  if (!changes) throw new ReadError("state_queryStorageAt gave no changes");
  const out: RawIdentity[] = [];
  for (const [k, raw] of changes) {
    if (raw == null) continue;
    let netuid: unknown;
    let fields: unknown;
    try {
      netuid = (s.keys.dec(k) as unknown[])[0];
      fields = s.value.dec(raw);
    } catch {
      continue; // one entry we cannot decode is left out (that subnet gets the monogram and no links)
    }
    if (typeof netuid === "number" && Number.isInteger(netuid) && fields && typeof fields === "object") {
      out.push({ netuid, fields: fields as Record<string, unknown> });
    }
  }
  return out.sort((a, c) => a.netuid - c.netuid);
}
