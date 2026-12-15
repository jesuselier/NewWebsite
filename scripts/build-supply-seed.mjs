// Builds lib/hub/supplySeed.ts: the Supply and halving line's points that never change, read once from the Bittensor
// archive node and committed, so the line is whole from the first render after any deploy or cache eviction (Jesus,
// Dec 15, 2026: "supply and halving is cut off, I'd like it to be a full steady line").
//
// Source: archive.chain.opentensor.ai (lib/hub/chain.ts BT_ARCHIVE, already one of the hub's DATA_HOSTS: nothing new is
// read at run time). Per block, two JSON-RPC POSTs: chain_getBlockHash, then one state_queryStorageAt of three keys at
// that hash: Timestamp.Now (u64 ms), SubtensorModule.TotalIssuance (u64 rao) and System.LastRuntimeUpgrade (its
// spec_version, compact u32). The block hash is kept for provenance.
//
// Blocks: block 1 (Finney genesis, Mar 20, 2023: block 0 has no Timestamp.Now, and block 0 is read only to check that
// its TotalIssuance equals block 1's), every multiple of 216,000 from 216,000 to 9,720,000 (the hub's monthly points:
// lib/hub/supply.ts MONTH_BLOCKS), and the three single-block steps in TotalIssuance that are not emission, each as the
// last block of the old runtime and the first of the new (design-lab/landing/HUB-NOTES.md, Dec 15, 2026):
//   2,848,978 / 2,848,979  Apr 29, 2024, runtime 145 to 146: migration5_total_issuance reset the counter (a recount)
//   5,947,548 / 5,947,549  Jul 7, 2025, runtime 277 to 290: migrate_init_total_issuance (a recount)
//   9,075,798 / 9,075,799  Sep 15, 2026, runtime 458 to 459: migrate_fix_root_pot_shortfall minted TAO into root's pool
// A finalized block never changes, so these values hold for good.
//
// Pacing: the archive's historical-work budget is per client IP and shared by everything in this container (about 21
// blocks in a burst is refused with -32004; about 6 a minute is safe). This script reads one block every 12 s (5 a
// minute) and stops at the first error, never retrying in a burst. 53 blocks take about 11 minutes.
//
// Checks before writing (the script writes nothing when one fails): every block answers all three keys; block times
// increase with the block; each step pair's second block is later by at most 10 minutes, with a runtime change across
// it (block 2,848,979 came 108 s after 2,848,978: the runtime 146 upgrade block was slow, the others took 12 and 24 s);
// block 0's TotalIssuance equals block 1's; and, with --compare <dir> (a Next fetch-cache directory, repeatable), every
// hub-bt-net-day-v1 entry found there for a seeded block has the same time, TotalIssuance and runtime.
//
// Usage: node scripts/build-supply-seed.mjs                       read, check, write lib/hub/supplySeed.ts
//        node scripts/build-supply-seed.mjs --compare .next/cache/fetch-cache   also compare with the hub's cached entries
//        node scripts/build-supply-seed.mjs --journal <file>       keep each block read in <file> (one JSON line each) and
//                                                                 take blocks already there from it, so a failed check
//                                                                 never spends the archive's budget twice
//        node scripts/build-supply-seed.mjs --check [--sample N]  re-read every entry (or N spread over the seed) and
//                                                                 compare with the committed module; write nothing
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ARCHIVE = "https://archive.chain.opentensor.ai:443";
const KEYS = {
  now: "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb",
  issued: "0x658faa385070e074c85bf6b568cf055557c875e4cff74148e4628f264b974c80",
  spec: "0x26aa394eea5630e07c48ae0c9558cef7f9cce9c888469bb1a0dceaa129672ef8",
};
const MONTH_BLOCKS = 216_000;
const LAST_MONTHLY = 9_720_000;
const STEP_PAIRS = [
  [2_848_978, 2_848_979],
  [5_947_548, 5_947_549],
  [9_075_798, 9_075_799],
];
const GAP_MS = 12_000;
const OUT = fileURLToPath(new URL("../lib/hub/supplySeed.ts", import.meta.url));
const args = process.argv.slice(2);
const CHECK_ONLY = args.includes("--check");
const sampleAt = args.indexOf("--sample");
const SAMPLE = sampleAt >= 0 ? Number(args[sampleAt + 1]) : 0;
const COMPARE = args.flatMap((a, i) => (a === "--compare" ? [args[i + 1]] : []));
const journalAt = args.indexOf("--journal");
const JOURNAL = journalAt >= 0 ? args[journalAt + 1] : null;
/** Blocks already read into the journal (archive values, with their hash). */
const journaled = new Map(
  JOURNAL && existsSync(JOURNAL)
    ? readFileSync(JOURNAL, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .map((r) => [r.block, r])
    : [],
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (ms) => new Date(ms).toISOString();

/** The seeded blocks, ascending: block 1, the monthly blocks, the step pairs. */
export function seedBlocks() {
  const out = [1];
  for (let b = MONTH_BLOCKS; b <= LAST_MONTHLY; b += MONTH_BLOCKS) out.push(b);
  for (const p of STEP_PAIRS) out.push(...p);
  return out.sort((a, b) => a - b);
}

let id = 0;
async function rpc(method, params) {
  const res = await fetch(ARCHIVE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}${j.error.code === -32004 ? " (the archive's historical-work budget: wait 15 minutes)" : ""}`);
  return j.result;
}

/** A little-endian unsigned integer from SCALE hex. */
function le(hex) {
  const b = Buffer.from(hex.slice(2), "hex");
  let v = BigInt(0);
  for (let i = b.length - 1; i >= 0; i--) v = (v << BigInt(8)) | BigInt(b[i]);
  return v;
}

/** System.LastRuntimeUpgrade's spec_version: the first field, a compact u32. */
function specVersion(hex) {
  const b = Buffer.from(hex.slice(2), "hex");
  const mode = b[0] & 3;
  if (mode === 0) return b[0] >> 2;
  if (mode === 1) return (b[0] | (b[1] << 8)) >> 2;
  if (mode === 2) return b.readUInt32LE(0) >>> 2;
  throw new Error("spec_version: a big-integer compact");
}

let lastRead = 0;
/** One block: its hash, then the three keys at that hash, one read every GAP_MS. */
async function readBlock(block, { fresh = false } = {}) {
  if (!fresh && journaled.has(block)) return journaled.get(block);
  const wait = lastRead + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRead = Date.now();
  const hash = await rpc("chain_getBlockHash", [block]);
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/.test(hash)) throw new Error(`block ${block}: no hash`);
  const q = await rpc("state_queryStorageAt", [[KEYS.now, KEYS.issued, KEYS.spec], hash]);
  const got = new Map(((q && q[0] && q[0].changes) || []).map(([k, v]) => [k.toLowerCase(), v]));
  const now = got.get(KEYS.now);
  const issued = got.get(KEYS.issued);
  const spec = got.get(KEYS.spec);
  if (!issued || !spec) throw new Error(`block ${block}: TotalIssuance or LastRuntimeUpgrade has no value`);
  const ts = now ? Number(le(now)) : null;
  const out = { block, ts, issued: le(issued).toString(), spec: specVersion(spec), hash };
  console.log(`${new Date().toISOString()} block ${block}: ${out.ts === null ? "no time" : iso(out.ts)}, ${out.issued} rao, runtime ${out.spec}`);
  if (JOURNAL && !fresh) appendFileSync(JOURNAL, `${JSON.stringify(out)}\n`);
  return out;
}

/** Every hub-bt-net-day-v1 entry in a Next fetch-cache directory, by block. */
function cachedEntries(dir) {
  const by = new Map();
  for (const f of readdirSync(dir)) {
    let body;
    try {
      body = JSON.parse(readFileSync(join(dir, f), "utf8"))?.data?.body;
    } catch {
      continue;
    }
    if (typeof body !== "string" || !body.includes('"issued"')) continue;
    let d;
    try {
      d = JSON.parse(body);
    } catch {
      continue;
    }
    if (typeof d.block === "number" && typeof d.issued === "string") by.set(d.block, d);
  }
  return by;
}

function check(rows, genesis0) {
  const fail = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    if (!(a.ts > 1.6e12 && b.ts > a.ts)) fail.push(`times do not increase at ${a.block} to ${b.block}`);
  }
  for (const [x, y] of STEP_PAIRS) {
    const a = rows.find((r) => r.block === x);
    const b = rows.find((r) => r.block === y);
    if (!a || !b) {
      fail.push(`step ${x} / ${y} not read`);
      continue;
    }
    if (!(b.ts - a.ts > 0 && b.ts - a.ts <= 600_000)) fail.push(`step ${x} / ${y}: ${(b.ts - a.ts) / 1000} s apart`);
    if (a.spec === b.spec) fail.push(`step ${x} / ${y}: no runtime change (${a.spec})`);
  }
  if (genesis0 && genesis0.issued !== rows[0].issued) fail.push(`block 0's TotalIssuance ${genesis0.issued} is not block 1's ${rows[0].issued}`);
  for (const dir of COMPARE) {
    const cache = cachedEntries(dir);
    let same = 0;
    for (const r of rows) {
      const c = cache.get(r.block);
      if (!c) continue;
      if (c.ts !== r.ts || c.issued !== r.issued || c.spec !== r.spec) fail.push(`block ${r.block}: the cache in ${dir} has ${c.ts} ${c.issued} ${c.spec}`);
      else same++;
    }
    console.log(`${dir}: ${same} cached entries equal the archive's`);
  }
  return fail;
}

function moduleText(rows) {
  const fetched = new Date().toISOString().slice(0, 10);
  const lines = rows.map((r) => `  [${r.block}, ${r.ts}, "${r.issued}", ${r.spec}, "${r.hash}"],`);
  return `// GENERATED by scripts/build-supply-seed.mjs on ${fetched} from the Bittensor archive node (archive.chain.opentensor.ai);
// do not edit by hand (run the script again). The Supply and halving line's points that never change (finalized
// blocks): block 1 (Finney genesis, Mar 20, 2023), every multiple of 216,000 from 216,000 to ${LAST_MONTHLY.toLocaleString("en-US")}, and the three
// single-block steps in TotalIssuance that are not emission, each as the last block of the old runtime and the first
// of the new. Provenance and checks: the script's header and design-lab/landing/HUB-NOTES.md (Dec 15, 2026).
// Pure data: no import, nothing read at run time.

/** Where the values come from. */
export const SEED_SOURCE = "Bittensor archive node: Timestamp.Now, SubtensorModule.TotalIssuance and System.LastRuntimeUpgrade at each block";
/** The UTC date the values were read. */
export const SEED_FETCHED = "${fetched}";
/** The newest monthly block in the seed; the hub reads the ones after it from the archive. */
export const SEED_LAST_MONTHLY = ${LAST_MONTHLY};

/** [block, block time (ms, Timestamp.Now), TotalIssuance (rao, decimal string), runtime spec_version, block hash]. */
export type SeedEntry = readonly [block: number, ts: number, issued: string, spec: number, hash: string];

/** ${rows.length} entries, block ascending. */
export const SUPPLY_SEED: readonly SeedEntry[] = [
${lines.join("\n")}
];
`;
}

/** The committed module's entries (for --check). */
function committed() {
  const src = readFileSync(OUT, "utf8");
  return [...src.matchAll(/^ {2}\[(\d+), (\d+), "(\d+)", (\d+), "(0x[0-9a-f]{64})"\],$/gm)].map((m) => ({ block: Number(m[1]), ts: Number(m[2]), issued: m[3], spec: Number(m[4]), hash: m[5] }));
}

async function main() {
  if (CHECK_ONLY) {
    const have = committed();
    const pick = SAMPLE > 0 ? have.filter((_, i) => i % Math.max(1, Math.floor(have.length / SAMPLE)) === 0).slice(0, SAMPLE) : have;
    const bad = [];
    for (const r of pick) {
      const got = await readBlock(r.block, { fresh: true });
      if (got.ts !== r.ts || got.issued !== r.issued || got.spec !== r.spec || got.hash !== r.hash) bad.push(`block ${r.block}: the archive has ${got.ts} ${got.issued} ${got.spec} ${got.hash}`);
    }
    const fail = [...bad, ...check(have, null)];
    if (fail.length) {
      console.error(`FAILED:\n${fail.join("\n")}`);
      process.exit(1);
    }
    console.log(`OK: ${pick.length} of ${have.length} entries re-read, all equal the archive's`);
    return;
  }
  const genesis0 = await readBlock(0);
  const rows = [];
  for (const b of seedBlocks()) rows.push(await readBlock(b));
  const fail = check(rows, genesis0);
  if (fail.length) {
    console.error(`FAILED, nothing written:\n${fail.join("\n")}`);
    process.exit(1);
  }
  writeFileSync(OUT, moduleText(rows));
  console.log(`wrote ${OUT}: ${rows.length} entries`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
