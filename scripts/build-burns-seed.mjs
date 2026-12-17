// Builds lib/hub/burnsDaySeed.ts and lib/hub/burnsSeed.ts, the burns page's committed rows (joinswarm.ai/burns, Dec 17,
// 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns page").
//
// burnsDaySeed.ts: each UTC day's first block from 2026-12-16 through today's UTC date (or --dates), found on the
// archive by the page's own search (lib/hub/burns.ts midnightGuess and midnightStep: the block whose time is at or
// after 00:00 UTC while the block before it is earlier), and read there by the page's own keys and decoder
// (dayKeys, dayEntryOf): Number, Timestamp.Now, TotalTaoBurned, TaoBurnedThisBlock, both TotalIssuances, and
// AlphaBurned with NetworkRegisteredAt for netuids 0 to 160, and at the block before it (DAY_BEFORE_KEYS) Timestamp.Now,
// TotalTaoBurned and TotalIssuance, the day's starting counters (the chart's rows). 2026-12-16's first block is before runtime 508 (no
// TotalTaoBurned): it is kept for its AlphaBurned only, and the chart's first row is the counter's start
// (COUNTER_START, block 9,737,441). The server (lib/hub/sources-burns-days.ts) reads only the days after the seed.
//
// burnsSeed.ts (--head N, 9,744,748 for the committed seed): the head entry at block N, read on the archive by the
// page's own keys and decoder (headKeys, headOf), with each subnet's name and logo version from SubnetIdentitiesV3 at
// the current head (lib/hub/bittensorReader.ts readIdentitiesRaw, the hub's decoder): the page's fallback when the head
// read fails and this instance has no copy.
//
// Pacing: every archive POST waits until at least 20 s after the last one of any script in this container, through a
// shared timestamp file (--pace-file, default os.tmpdir()/burns-archive-last); block hashes come from the head node
// (it keeps every block's hash: no historical work). The first error stops the run (a -32004 means wait 15 minutes).
// About 4 archive reads for 2 days and the head.
//
// The canary (before any archive read, on the head node): RemovalMode must read Burn, and TotalIssuance less
// Balances.TotalIssuance must equal TotalTaoBurned plus IssuanceAccountingGap; else nothing is read or written.
//
// Usage: node scripts/build-burns-seed.mjs [--dates 2026-12-16,2026-12-17] [--head 9744748] [--pace-file F] [--cache DIR]
//        [--probes FILE] (writes every search step, for the tests' fixture)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BT_ARCHIVE, BT_RPC, builderFor, createRpc } from "../lib/hub/chain.ts";
import { readIdentitiesRaw } from "../lib/hub/bittensorReader.ts";
import { buildIdentities } from "../lib/hub/bittensorIdentity.ts";
import { logoVersion } from "../lib/hub/bittensorScreener.ts";
import { chainText, cleanName } from "../lib/hub/bittensor.ts";
import { KEY, MAP, netuidOf, removalMode, intLE, uintLE } from "../lib/hub/burnsLive.ts";
import { COUNTER_START, DAY_BEFORE_KEYS, MIDNIGHT_TURNS, dayEntryOf, dayKeys, datesBetween, headKeys, headOf, issuanceCheck, midnightGuess, midnightOf, midnightStep, utcDate } from "../lib/hub/burns.ts";
import { NET_NETUIDS } from "../lib/hub/supply.ts";

const DAY_OUT = fileURLToPath(new URL("../lib/hub/burnsDaySeed.ts", import.meta.url));
const HEAD_OUT = fileURLToPath(new URL("../lib/hub/burnsSeed.ts", import.meta.url));
const GAP_MS = 20_000;
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const PACE = opt("--pace-file") ?? join(tmpdir(), "burns-archive-last");
const CACHE = opt("--cache");
const PROBES = opt("--probes");
const HEAD_BLOCK = opt("--head") ? Number(opt("--head")) : null;
if (CACHE) mkdirSync(CACHE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const host = (url) => new URL(url).hostname;

let id = 0;
/** One JSON-RPC POST (a batch when several calls); any error stops the run. */
async function post(url, calls) {
  const body = calls.map(([method, params]) => ({ jsonrpc: "2.0", id: ++id, method, params }));
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`${host(url)} ${calls.map((c) => c[0]).join(",")}: HTTP ${res.status}`);
  const arr = await res.json();
  const byId = new Map((Array.isArray(arr) ? arr : [arr]).map((x) => [x.id, x]));
  return body.map((b) => {
    const x = byId.get(b.id);
    if (!x) throw new Error(`${host(url)} ${b.method}: no answer`);
    if (x.error) throw new Error(`${host(url)} ${b.method}: ${JSON.stringify(x.error)}${x.error.code === -32004 ? " (the archive's historical-work budget: wait 15 minutes)" : ""}`);
    return x.result;
  });
}

let archiveReads = 0;
/** One POST to the archive, at least GAP_MS after the last archive POST of any script here (the shared pace file). */
async function archivePost(calls) {
  for (;;) {
    const last = existsSync(PACE) ? Number(readFileSync(PACE, "utf8")) || 0 : 0;
    const wait = last + GAP_MS - Date.now();
    if (wait <= 0) break;
    await sleep(wait);
  }
  writeFileSync(PACE, String(Date.now()));
  archiveReads++;
  const out = await post(BT_ARCHIVE, calls);
  writeFileSync(PACE, String(Date.now()));
  return out;
}

/** A cached answer (--cache) or a paced archive read. */
async function archiveCached(name, calls) {
  const file = CACHE ? join(CACHE, `${name}.json`) : null;
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const out = await archivePost(calls);
  if (file) writeFileSync(file, JSON.stringify(out));
  return out;
}

/** Block hashes from the head node. */
async function hashesOf(blocks) {
  const [hashes] = await post(BT_RPC, [["chain_getBlockHash", [blocks]]]);
  if (!Array.isArray(hashes) || hashes.some((h) => !/^0x[0-9a-f]{64}$/.test(h ?? ""))) throw new Error(`blocks ${blocks}: the head node gave no hash`);
  return hashes;
}

// ---- the canary, at the finalized head (head node)
const headHash = (await post(BT_RPC, [["chain_getFinalizedHead", []]]))[0];
const [[canarySet]] = await post(BT_RPC, [["state_queryStorageAt", [[KEY.number, KEY.now, KEY.mode, KEY.burned, KEY.issued, KEY.balances, KEY.gap], headHash]]]);
const cv = new Map(canarySet.changes.map(([k, v]) => [k.toLowerCase(), v]));
const head = { number: Number(uintLE(cv.get(KEY.number))), ts: Number(uintLE(cv.get(KEY.now))) };
const mode = cv.get(KEY.mode) == null ? "Burn" : removalMode(cv.get(KEY.mode));
const canary = issuanceCheck({ issued: String(uintLE(cv.get(KEY.issued))), balances: String(uintLE(cv.get(KEY.balances))), burned: String(uintLE(cv.get(KEY.burned))), gap: String(intLE(cv.get(KEY.gap)) ?? 0n) });
console.log(`head ${head.number} ${new Date(head.ts).toISOString()} mode ${mode}, TotalIssuance - Balances - gap - TotalTaoBurned = ${canary} rao`);
if (mode !== "Burn" || canary !== 0n) {
  console.error("canary: RemovalMode must read Burn and TotalIssuance less Balances.TotalIssuance must equal TotalTaoBurned plus IssuanceAccountingGap; nothing read or written");
  process.exit(1);
}

// ---- the days
const dates = opt("--dates") ? opt("--dates").split(",") : datesBetween(utcDate(COUNTER_START.ts), utcDate(head.ts));
const probes = [];
const entries = [];
for (const date of dates) {
  const midnight = midnightOf(date);
  if (midnight > head.ts) throw new Error(`${date}: after the head`);
  // the newest known point before midnight: a day found before, the counter start, else the head
  const known = [...entries.map((e) => ({ block: e.block, ts: e.ts })), COUNTER_START].filter((p) => p.ts < midnight).sort((a, b) => b.block - a.block)[0] ?? { block: head.number, ts: head.ts };
  let b = midnightGuess(midnight, known);
  let found = null;
  for (let turn = 1; turn <= MIDNIGHT_TURNS && !found; turn++) {
    const [h0, h1] = await hashesOf([b - 1, b]);
    const [before, at] = await archiveCached(`day2-${date}-${b}`, [
      ["state_queryStorageAt", [DAY_BEFORE_KEYS, h0]],
      ["state_queryStorageAt", [dayKeys(NET_NETUIDS), h1]],
    ]);
    const entry = dayEntryOf(date, at[0], before[0], NET_NETUIDS, midnight > COUNTER_START.ts);
    probes.push({ date, turn, block: b, tsBefore: entry.tsBefore, ts: entry.ts, from: known });
    const step = midnightStep(midnight, b, entry.tsBefore, entry.ts);
    console.log(`${date} turn ${turn}: block ${b} ${new Date(entry.tsBefore).toISOString()} | ${new Date(entry.ts).toISOString()} ${step.found ? "found" : `next ${step.next}`}`);
    if (step.found) found = entry;
    else b = step.next;
  }
  if (!found) throw new Error(`${date}: not found in ${MIDNIGHT_TURNS} turns`);
  entries.push(found);
}

// checks against the research's own reads (start-reads.json, Dec 17, 2026)
const d17 = entries.find((e) => e.date === "2026-12-17");
if (d17) {
  const want = { block: 9738436, ts: 1797465600000, burned: "139548383477", thisBlock: "141019719", issued: "11838148058664507", balances: "11838008510281030", burnedBefore: "139407363758" };
  for (const [k, v] of Object.entries(want)) if (d17[k] !== v) throw new Error(`2026-12-17 ${k}: ${d17[k]}, the research read ${v}`);
}
for (const e of entries) {
  if (e.burned !== null && BigInt(e.issued) - BigInt(e.balances) !== BigInt(e.burned)) console.warn(`${e.date}: TotalIssuance less Balances is not TotalTaoBurned (a gap)`);
  if (e.alpha.length < 100) throw new Error(`${e.date}: only ${e.alpha.length} subnets`);
  if (e.burned !== null && e.burnedBefore !== null && BigInt(e.burned) - BigInt(e.burnedBefore) !== BigInt(e.thisBlock)) throw new Error(`${e.date}: TotalTaoBurned grew by other than TaoBurnedThisBlock at ${e.block}`);
  if (!(e.tsBefore < midnightOf(e.date) && e.ts >= midnightOf(e.date))) throw new Error(`${e.date}: ${e.block} is not the first block`);
}

const json = (x) => JSON.stringify(x);
const clean = (s) => {
  if (/[\u2013\u2014\\]/.test(s)) throw new Error("the output holds an en or em dash or a backslash");
  return s;
};
const dayFile = `// GENERATED by scripts/build-burns-seed.mjs from the Bittensor archive node (${host(BT_ARCHIVE)}); do not edit by hand
// (run the script again). The burns page's UTC days (joinswarm.ai/burns, Dec 17, 2026): each day's first block, found
// by lib/hub/burns.ts midnightStep, the counters and AlphaBurned there (dayKeys, dayEntryOf), and the counters at the
// block before it (DAY_BEFORE_KEYS: the day's starting counters, the chart's rows). 2026-12-16's first
// block is before runtime 508 (no TotalTaoBurned): kept for its AlphaBurned. The server reads the days after these
// (lib/hub/sources-burns-days.ts, hub-burns-day-v1). Pure data.
import type { BurnsDayEntry } from "./burns.ts";

export const BURNS_DAY_SEED_META = ${json({ source: host(BT_ARCHIVE), script: "scripts/build-burns-seed.mjs", head: head.number, read: new Date().toISOString() })} as const;

export const BURNS_DAY_SEED: readonly BurnsDayEntry[] = [
${entries.map((e) => `  ${json(e)},`).join("\n")}
];
`;
writeFileSync(DAY_OUT, clean(dayFile));
console.log(`wrote ${DAY_OUT}: ${entries.map((e) => `${e.date} ${e.block}`).join(", ")}`);

// ---- the head seed
if (HEAD_BLOCK) {
  const [hash] = await hashesOf([HEAD_BLOCK]);
  const [keys] = await archiveCached(`head-keys-${HEAD_BLOCK}`, [["state_getKeysPaged", [MAP.networksAdded, 1000, null, hash]]]);
  const netuids = keys.map(netuidOf).sort((a, b) => a - b);
  const [sets] = await archiveCached(`head-${HEAD_BLOCK}`, [["state_queryStorageAt", [headKeys(netuids), hash]]]);
  // names and logo versions: the current head's identities (the hub's reader and decoder)
  const rpc = createRpc({ urls: [BT_RPC], deadline: Date.now() + 120_000, callTimeoutMs: 60_000 });
  const raw = await readIdentitiesRaw(rpc, (spec, h) => builderFor(rpc, spec, h));
  const ids = buildIdentities(raw);
  const names = new Map(raw.map((r) => [r.netuid, cleanName(chainText(r.fields.subnet_name))]));
  const h = headOf(sets[0], netuids, (n) => ({ name: names.get(n) || `SN${n}`, logoV: (() => { const id = ids[String(n)]; const s = id ? id.logo || id.web : ""; return s ? logoVersion(s) : ""; })() }));
  if (h.block !== HEAD_BLOCK) throw new Error(`head ${h.block}, asked ${HEAD_BLOCK}`);
  const gap = issuanceCheck(h);
  if (gap !== 0n) throw new Error(`head ${HEAD_BLOCK}: TotalIssuance less Balances less gap is ${gap} rao off TotalTaoBurned`);
  const headFile = `// GENERATED by scripts/build-burns-seed.mjs from the Bittensor archive node (${host(BT_ARCHIVE)}); do not edit by hand
// (run the script again with --head). The burns page's head entry at block ${HEAD_BLOCK} (lib/hub/burns.ts headKeys and headOf),
// with each subnet's name and logo version from SubnetIdentitiesV3 at the head of ${new Date().toISOString().slice(0, 10)}: the page's
// fallback when the head read fails and the instance has no copy (lib/hub/sources-burns.ts). Pure data.
import type { BurnsHead } from "./burns.ts";

export const BURNS_SEED_META = ${json({ source: host(BT_ARCHIVE), script: "scripts/build-burns-seed.mjs", block: HEAD_BLOCK, hash, read: new Date().toISOString() })} as const;

export const BURNS_SEED: BurnsHead = ${json(h)};
`;
  writeFileSync(HEAD_OUT, clean(headFile));
  console.log(`wrote ${HEAD_OUT}: block ${h.block}, ${h.subnets.length} subnets, burned ${h.burned}`);
}
if (PROBES) writeFileSync(PROBES, JSON.stringify(probes, null, 1));
console.log(`archive reads: ${archiveReads}`);
