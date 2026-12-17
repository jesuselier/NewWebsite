// Builds lib/hub/netDaySeed.ts: Stake flow's and Supply's day blocks (lib/hub/supply.ts netPlan), read once from the
// Bittensor archive node and committed, so the build's own prerender (which never sees the Data Cache: Vercel's docs,
// "not updated at build time") has every day block, and 30D and 90D stand from the first page a deploy serves (Jesus,
// Dec 16, 2026: "Stake flow is broken. No data"; design-lab/landing/HUB-NOTES.md, "Dec 16, 2026: Stake flow 30D and 90D
// after deploys").
//
// Source: archive.chain.opentensor.ai (lib/hub/chain.ts BT_ARCHIVE, already one of the hub's data hosts: nothing new is
// read at run time). Per block, exactly what the hub's own read does (lib/hub/sources-net.ts btNetDayCached): the block's
// hash (chain_getBlockHash), then one state_queryStorageAt built by lib/hub/bittensorReader.ts readNetAt (the same key
// builder and codecs), checked and kept by lib/hub/supply.ts netDayOf, so each entry is the one the Data Cache would
// hold. From SHORTS_FROM_BLOCK on the read carries the Lending books (hub-bt-net-day-v2). The codecs are the runtime's at
// the finalized head of entrypoint-finney.opentensor.ai (its metadata, read once), as the hub decodes every day block.
// Each entry keeps its block hash and read time; the module's header keeps the head, its hash and runtime, and the
// archive host.
//
// Blocks: netPlan(H).order for the finalized head H (or --head): the 30D anchor's first day block, Stake flow's 30 and
// 90 day pairs, the day block before the 90 (92 blocks on Dec 16, 2026, 9,079,200 to 9,734,400), and any monthly block
// after the supply seed. Entries already in the committed module for a block still in the plan are kept (they never
// change: finalized blocks) when they pass checkNetDay; the rest are read. A refresh therefore reads one block per new
// day (about 20 s each). Run it before a deploy, then npm test (the tests derive the seed's checks from its own head,
// and fail when it is more than NET_PASS_BLOCKS day blocks behind today, tests/hub-bt-netday-seed.test.mjs): the build
// reads at most 6 day blocks a pass, so an older seed leaves the newest days to the first regeneration (the hub logs
// "the day-block seed ... behind the plan" and shows the newest whole windows up to NET_FALLBACK_DAYS earlier).
//
// Pacing: the archive's historical-work budget is per client IP and shared by everything in this container (about 21
// blocks in a burst is refused with -32004; about 6 a minute is safe, shared with any hub server running here). Every
// POST to the archive waits until GAP_MS after the one before (a block's hash and its storage are two POSTs, 20 s
// apart, so at most 3 a minute); the first error stops the run, never retried in a burst. A cold run (92 blocks) takes
// about an hour; with --cache every answer is kept and a rerun reads only what is missing.
//
// Checks before writing (nothing is written when one fails): every plan block is in; each entry passes checkNetDay
// (Lending books present exactly from SHORTS_FROM_BLOCK on); block times increase; every adjacent day pair is ok
// (lib/hub/supply.ts dayPair), and every pair before shorting stands and balances every subnet within FLOW_CHECK_RAO;
// a pair from shorting on that is a gap (the guard on the counters fails, as the hub's own read would find) is printed,
// not refused: the seed holds what the archive holds; and the output holds no quote, backslash, en or em dash. Before
// any of that, the pool tax's canary (poolTaxCanary, Dec 17, 2026): the rate read at the head (one head read on the head
// node) must be lib/hub/subnetFlows.ts POOL_TAX_RATES' (else nothing is read or written: add the row first), and a head
// runtime newer than POOL_TAX_SPEC is printed as a note; and (the pool tax burn, same day) RemovalMode read at the head
// must be lib/hub/poolBurn.ts POOL_TAX_REMOVAL_MODE, which Supply and halving's How states.
//
// Usage: node scripts/build-netday-seed.mjs [--head N] [--cache DIR]   read, check, write lib/hub/netDaySeed.ts (with
//                                                                        --head, the plan at block N; its hash is
//                                                                        read from the head node)
//        node scripts/build-netday-seed.mjs --fetch-only --cache DIR     read into DIR only, write nothing
//        node scripts/build-netday-seed.mjs --check [--sample N]         re-read N entries (default 2) from the archive
//                                                                        and compare them with the committed module
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BT_ARCHIVE, BT_RPC, readMetadata } from "../lib/hub/chain.ts";
import { readNetAt } from "../lib/hub/bittensorReader.ts";
import { FLOW_FROM_BLOCK, NET_NETUIDS, checkNetDay, dayPair, netDayOf, netPlan } from "../lib/hub/supply.ts";
import { FLOW_CHECK_RAO, POOL_TAX_ITEM, POOL_TAX_SPEC, SHORTS_FROM_BLOCK, poolTaxRateAt } from "../lib/hub/subnetFlows.ts";
import { POOL_TAX_REMOVAL_MODE } from "../lib/hub/poolBurn.ts";

const OUT = fileURLToPath(new URL("../lib/hub/netDaySeed.ts", import.meta.url));
const GAP_MS = 20_000;
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const CHECK_ONLY = args.includes("--check");
const FETCH_ONLY = args.includes("--fetch-only");
const SAMPLE = Number(opt("--sample") ?? 2);
const HEAD = opt("--head") ? Number(opt("--head")) : null;
const CACHE = opt("--cache");
if (CACHE) mkdirSync(CACHE, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const host = (url) => new URL(url).hostname;

let id = 0;
/** One JSON-RPC POST (a batch when several calls); any error stops the run (-32004: wait 15 minutes). */
async function post(url, calls) {
  const body = calls.map(([method, params]) => ({ jsonrpc: "2.0", id: ++id, method, params }));
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body.length === 1 ? body[0] : body),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`${host(url)} ${calls.map((c) => c[0]).join(",")}: HTTP ${res.status}`);
  const j = await res.json();
  const arr = Array.isArray(j) ? j : [j];
  return arr.map((x) => {
    if (x.error) throw new Error(`${host(url)}: ${JSON.stringify(x.error)}${x.error.code === -32004 ? " (the archive's historical-work budget: wait 15 minutes)" : ""}`);
    return x.result;
  });
}

let lastArchive = 0;
/** One POST to the archive, GAP_MS after the one before it (the hash and the storage alike): 3 a minute at most. */
async function archivePost(calls) {
  const wait = lastArchive + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastArchive = Date.now();
  return post(BT_ARCHIVE, calls);
}

/** A finalized block's hash from the head node (it keeps every block's hash; no historical work for the archive). */
async function hashOf(block) {
  const [hashes] = await post(BT_RPC, [["chain_getBlockHash", [[block]]]]);
  const h = Array.isArray(hashes) ? hashes[0] : null;
  if (!/^0x[0-9a-f]{64}$/.test(h ?? "")) throw new Error(`block ${block}: the head node gave no hash`);
  return h;
}

/** The finalized head of the public node: number, hash, runtime spec version. */
async function readHeadNow() {
  const [hash, version] = await post(BT_RPC, [
    ["chain_getFinalizedHead", []],
    ["state_getRuntimeVersion", []],
  ]);
  const [header] = await post(BT_RPC, [["chain_getHeader", [hash]]]);
  return { number: parseInt(header.number, 16), hash, spec: Number(version.specVersion) };
}

/** The runtime's codecs at the head (its metadata, cached in --cache by spec version). */
async function codecs(head) {
  const file = CACHE ? join(CACHE, `metadata-${head.spec}.hex`) : null;
  let hex = file && existsSync(file) ? readFileSync(file, "utf8").trim() : null;
  if (!hex) {
    [hex] = await post(BT_RPC, [["state_call", ["Metadata_metadata_at_version", "0x0f000000", head.hash]]]);
    if (file) writeFileSync(file, hex);
  }
  const { builder, specVersion } = readMetadata(hex);
  if (specVersion !== head.spec) throw new Error(`the metadata is runtime ${specVersion}, the head runs ${head.spec}`);
  return builder;
}

/**
 * The pool tax's canary (runtime 508, design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Stake flow after runtime 508"):
 * the rate read at the head (`bps`; null when the runtime has no such item) against lib/hub/subnetFlows.ts POOL_TAX_RATES,
 * and the head's runtime against POOL_TAX_SPEC, the runtime the tax model was checked on. A rate the rows do not have
 * fails the run (nothing is written): 30D and 90D model every day after a change at the old rate, so each would be a
 * gap; add the row first. A newer runtime is a note: diff its pool tax and its counters' call sites. `mode` (the pool
 * tax burn, Dec 17, 2026): RemovalMode read at the head (null: no such item), when read; one other than
 * POOL_TAX_REMOVAL_MODE fails the run, since Supply and halving's How says which supply number the burn lowers.
 */
export function poolTaxCanary(bps, head, mode) {
  const fail = [];
  const notes = [];
  if (mode !== undefined && mode !== POOL_TAX_REMOVAL_MODE) {
    fail.push(`the removal mode reads ${mode ?? "nothing"} at the head (${head.number}), lib/hub/poolBurn.ts POOL_TAX_REMOVAL_MODE says ${POOL_TAX_REMOVAL_MODE}: Supply and halving's How says what the pool tax burn lowers (lib/hub/charts/supply.ts burnHow); change both, then run this again`);
  }
  const want = poolTaxRateAt(head.number);
  if (bps === null) {
    if (want !== 0) fail.push(`runtime ${head.spec} has no ${POOL_TAX_ITEM}, POOL_TAX_RATES says ${want} bps at ${head.number}`);
  } else if (bps !== want) {
    fail.push(`the pool tax rate reads ${bps} bps at the head (${head.number}), POOL_TAX_RATES says ${want}: add a row with the PoolLiquidityTaxBpsSet event's block (lib/hub/subnetFlows.ts), then run this again`);
  }
  if (head.spec > POOL_TAX_SPEC) {
    notes.push(
      `the head runs runtime ${head.spec}, newer than ${POOL_TAX_SPEC}, the one the pool tax model was checked on (POOL_TAX_SPEC): diff coinbase/pool_liquidity_tax.rs, block_step and every record_tao_* and record_protocol_* call site, then raise POOL_TAX_SPEC`,
    );
  }
  return { fail, notes };
}

/** The pool tax's rate at the head (one storage read at the head's hash, on the head node), or null without the item. */
async function headTaxRate(b, head) {
  const dot = POOL_TAX_ITEM.indexOf(".");
  let c;
  try {
    c = b.buildStorage(POOL_TAX_ITEM.slice(0, dot), POOL_TAX_ITEM.slice(dot + 1));
  } catch {
    return null;
  }
  const [raw] = await post(BT_RPC, [["state_getStorage", [c.keys.enc(), head.hash]]]);
  return Number(raw == null ? c.fallback : c.value.dec(raw));
}

/** SubtensorModule.RemovalMode at the head (one storage read on the head node): the variant's name, or null without it. */
async function headRemovalMode(b, head) {
  let c;
  try {
    c = b.buildStorage("SubtensorModule", "RemovalMode");
  } catch {
    return null;
  }
  const [raw] = await post(BT_RPC, [["state_getStorage", [c.keys.enc(), head.hash]]]);
  const v = raw == null ? c.fallback : c.value.dec(raw);
  return typeof v === "string" ? v : v && typeof v === "object" && typeof v.type === "string" ? v.type : null;
}

/**
 * readNetAt's RPC for one block, on the archive: answers come from --cache when there, else from one paced read (the
 * block's hash, then its storage), each kept in --cache with its host and read time.
 */
function archiveRpc(block, fresh) {
  const file = CACHE ? join(CACHE, `net-${block}.json`) : null;
  const kept = !fresh && file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { block, host: host(BT_ARCHIVE) };
  const save = () => file && !fresh && writeFileSync(file, JSON.stringify(kept));
  const batch = async (calls) => {
    if (calls.length !== 1) throw new Error("one call a POST");
    const [[method, params]] = calls;
    if (method === "chain_getBlockHash") {
      if (kept.hash) return [[kept.hash]];
      const [hashes] = await archivePost(calls);
      kept.hash = hashes[0];
      save();
      return [hashes];
    }
    if (method === "state_queryStorageAt") {
      if (params[1] !== kept.hash) throw new Error(`block ${block}: storage asked at another hash`);
      if (kept.storage && kept.keys === params[0].length) return [kept.storage];
      const [answer] = await archivePost(calls);
      kept.storage = answer;
      kept.keys = params[0].length;
      kept.read = new Date().toISOString();
      save();
      return [answer];
    }
    throw new Error(`unexpected call ${method}`);
  };
  return { rpc: { batch, batchSettled: async () => { throw new Error("not used"); } }, kept };
}

/** One block as the hub reads it: readNetAt, then netDayOf; with its hash and read time. */
async function readEntry(b, block, fresh = false) {
  const { rpc, kept } = archiveRpc(block, fresh);
  const raw = await readNetAt(rpc, b, block, block >= FLOW_FROM_BLOCK ? NET_NETUIDS : null, { lending: block >= SHORTS_FROM_BLOCK });
  const day = netDayOf(raw);
  return { day, hash: kept.hash, read: kept.read ?? new Date().toISOString() };
}

/** The entry's line in the module: the NetDay's own fields, then its hash and read time (dropped at parse). */
const lineOf = (e) => JSON.stringify({ ...e.day, hash: e.hash, read: e.read });

/** The committed module's entries (none when it does not exist yet). */
async function committed() {
  if (!existsSync(OUT)) return { meta: null, entries: [] };
  const m = await import(`${OUT}?t=${Date.now()}`);
  return {
    meta: m.NET_DAY_SEED_META,
    entries: m.NET_DAY_SEED.map((s) => {
      const { hash, read, ...day } = JSON.parse(s);
      return { day, hash, read };
    }),
  };
}

function check(entries, plan, notes = []) {
  const fail = [];
  const by = new Map(entries.map((e) => [e.day.block, e]));
  for (const b of plan.order) if (!by.has(b)) fail.push(`block ${b} is not in`);
  for (const e of entries) {
    if (!checkNetDay(e.day)) fail.push(`block ${e.day.block}: checkNetDay refused it`);
    if (!/^0x[0-9a-f]{64}$/.test(e.hash ?? "")) fail.push(`block ${e.day.block}: no hash`);
    if ((e.day.block >= SHORTS_FROM_BLOCK) !== Array.isArray(e.day.lending)) fail.push(`block ${e.day.block}: Lending books ${e.day.lending ? "before" : "missing after"} shorting`);
  }
  const asc = [...entries].sort((a, b) => a.day.block - b.day.block);
  for (let i = 1; i < asc.length; i++) {
    const a = asc[i - 1].day;
    const b = asc[i].day;
    if (!(b.ts > a.ts)) fail.push(`times do not increase at ${a.block} to ${b.block}`);
    if (b.block - a.block !== 7200) continue;
    const p = dayPair(a, b);
    if (!p) {
      if (b.block >= SHORTS_FROM_BLOCK) fail.push(`pair ${a.block} to ${b.block} cannot be paired`);
      continue;
    }
    if (b.block < SHORTS_FROM_BLOCK) {
      if (!p.ok) fail.push(`pair ${a.block} to ${b.block} is a gap before shorting`);
      if (p.maxMiss > FLOW_CHECK_RAO) fail.push(`pair ${a.block} to ${b.block}: a subnet misses by ${p.maxMiss} rao before shorting`);
    } else if (!p.ok) notes.push(`pair ${a.block} to ${b.block} is a gap (the guard on the counters fails): the hub shows that day as one`);
    else if (p.failed.length) notes.push(`pair ${a.block} to ${b.block}: SN${p.failed.join(", SN")} left out of the day (pool off over 1 TAO and 1% of the flow, no position open at either block)`);
  }
  return fail;
}

function moduleText(entries, meta) {
  const lines = entries.map((e) => `  '${lineOf(e)}',`);
  const text = `// GENERATED by scripts/build-netday-seed.mjs from the Bittensor archive node (archive.chain.opentensor.ai); do not
// edit by hand (run the script again). Stake flow's and Supply's day blocks (lib/hub/supply.ts netPlan) at head block
// ${meta.head}: each the entry the hub's own read keeps (hub-bt-net-day-v1, from SHORTS_FROM_BLOCK on v2 with the Lending
// books), plus its block hash and read time. lib/hub/sources-net.ts reads it before the Data Cache, so the build's
// prerender and every cold instance have every day block (design-lab/landing/HUB-NOTES.md, Dec 16, 2026). Server only:
// only lib/hub/sources-net.ts imports it (tests/hub-guards.test.mjs). Pure data: no import, nothing read at run time.

/** Where and when the entries were read. */
export const NET_DAY_SEED_META = {
  source: "${meta.source}",
  script: "scripts/build-netday-seed.mjs",
  head: ${meta.head},
  headHash: "${meta.headHash}",
  codecRuntime: ${meta.codecRuntime},
  firstRead: "${meta.firstRead}",
  lastRead: "${meta.lastRead}",
  blocks: ${entries.length},
} as const;

/** One JSON entry a line, block ascending: a NetDay (lib/hub/supply.ts) with "hash" and "read" for provenance. */
export const NET_DAY_SEED: readonly string[] = [
${lines.join("\n")}
];
`;
  const bad = /['\\\u2013\u2014]/.test(lines.map((l) => l.slice(3, -2)).join(""));
  if (bad) throw new Error("an entry holds a quote, a backslash or a dash");
  return text;
}

async function main() {
  const head = await readHeadNow();
  const b = await codecs(head);
  const { meta, entries: had } = await committed();
  // the pool tax's rows first, before any historical read
  const bps = await headTaxRate(b, head);
  console.log(`head ${head.number}, runtime ${head.spec}: pool tax ${bps === null ? "not in the runtime" : `${bps} bps`}, POOL_TAX_RATES ${poolTaxRateAt(head.number)} bps`);
  const mode = await headRemovalMode(b, head);
  console.log(`removal mode ${mode ?? "not in the runtime"}, POOL_TAX_REMOVAL_MODE ${POOL_TAX_REMOVAL_MODE}`);
  const canary = poolTaxCanary(bps, head, mode);
  for (const n of canary.notes) console.log(`note: ${n}`);
  if (canary.fail.length) {
    console.error(`FAILED, nothing read or written:\n${canary.fail.join("\n")}`);
    process.exit(1);
  }
  if (CHECK_ONLY) {
    const pick = had.filter((_, i) => i % Math.max(1, Math.floor(had.length / SAMPLE)) === 0).slice(0, SAMPLE);
    const bad = [];
    for (const e of pick) {
      const got = await readEntry(b, e.day.block, true);
      if (got.hash !== e.hash || JSON.stringify(got.day) !== JSON.stringify(e.day)) bad.push(`block ${e.day.block}: the archive's entry differs`);
      else console.log(`block ${e.day.block}: equal`);
    }
    const fail = [...bad, ...check(had, netPlan(meta.head))];
    if (fail.length) {
      console.error(`FAILED:\n${fail.join("\n")}`);
      process.exit(1);
    }
    console.log(`OK: ${pick.length} of ${had.length} entries re-read, equal to the archive's`);
    return;
  }
  const at = HEAD ?? head.number;
  const plan = netPlan(at);
  const keep = new Map(had.filter((e) => plan.order.includes(e.day.block) && checkNetDay(e.day)).map((e) => [e.day.block, e]));
  console.log(`head ${head.number} (runtime ${head.spec}), plan at ${at}: ${plan.order.length} blocks, ${keep.size} kept from the committed seed`);
  const entries = [];
  for (const block of plan.order) {
    const e = keep.get(block) ?? (await readEntry(b, block));
    if (!keep.has(block)) console.log(`${new Date().toISOString()} block ${block}: ${new Date(e.day.ts).toISOString()} ${e.hash} runtime ${e.day.spec}${e.day.lending ? `, ${e.day.lending.length} subnets with books` : ""}`);
    entries.push(e);
  }
  entries.sort((x, y) => x.day.block - y.day.block);
  if (FETCH_ONLY) {
    console.log(`fetched ${entries.length} blocks; nothing written (--fetch-only)`);
    return;
  }
  const notes = [];
  const fail = check(entries, plan, notes);
  for (const n of notes) console.log(`note: ${n}`);
  if (fail.length) {
    console.error(`FAILED, nothing written:\n${fail.join("\n")}`);
    process.exit(1);
  }
  const reads = entries.map((e) => e.read).sort();
  const headHash = at === head.number ? head.hash : await hashOf(at);
  const text = moduleText(entries, { source: host(BT_ARCHIVE), head: at, headHash, codecRuntime: head.spec, firstRead: reads[0], lastRead: reads.at(-1) });
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT}: ${entries.length} entries, ${text.length} bytes`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
