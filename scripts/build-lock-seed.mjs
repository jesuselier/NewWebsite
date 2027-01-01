// The stake locks of the past 90 days, for lib/hub/lockSeed.json (Jesus, Jan 1, 2027: "something that tracks major
// conviction locks for subnets"). The site notes a new lock as it reads the blocks for the trades (lib/hub/sources-locks.ts);
// this is what came before it. What the file has is kept, so right before a release one more day fills the gap. Run:
//   NODE_USE_ENV_PROXY=1 node --experimental-strip-types scripts/build-lock-seed.mjs <work folder> [days]
//
// The chain keeps every lock that stands (some 530), not when it was made: a lock's "last update" also moves when its
// wallet sells something else. So each one's amount is read once a week back, and where it grew, the week is halved until
// the block is found; the block's own event says how much it was. A team's cut that locks itself has no person behind it
// (its event is in the block's start, not in anybody's transaction) and is left out.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BT_ARCHIVE, BT_RPC_FALLBACK, readMetadata } from "../lib/hub/chain.ts";
import { LOCK_TAO as MIN_TAO, mergeLocks } from "../lib/hub/locks.ts";

const [, , work, daysText = "90"] = process.argv;
if (!work) throw new Error("usage: build-lock-seed.mjs <work folder> [days]");
const DAY = 7_200;
const STEP = 7 * DAY;
const FILE = new URL("../lib/hub/lockSeed.json", import.meta.url);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const keep = (name, made) => { const file = join(work, name); if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")); return made().then((x) => (writeFileSync(file, JSON.stringify(x)), x)); };

const hexOf = (b) => `0x${Buffer.from(b).toString("hex")}`;

let asked = 0;
/** Up to 50 questions at once; one the node has no budget for is asked again after a rest. */
async function ask(calls, url = BT_ARCHIVE) {
  const out = new Array(calls.length).fill(undefined);
  let open = calls.map((_, i) => i);
  for (let round = 0; open.length; round++) {
    if (round > 40) throw new Error(`no answer to ${open.length} questions`);
    for (let i = 0; i < open.length; i += 50) {
      const part = open.slice(i, i + 50);
      const began = Date.now();
      const got = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(part.map((id) => ({ jsonrpc: "2.0", id, method: calls[id][0], params: calls[id][1] }))), signal: AbortSignal.timeout(40_000) }).then((r) => r.json()).catch(() => null);
      asked += part.length;
      if (Array.isArray(got)) for (const a of got) if (!a.error) out[a.id] = a.result ?? null;
      await pause(Math.max(0, part.length * 55 - (Date.now() - began)));
    }
    open = open.filter((i) => out[i] === undefined);
    if (open.length) await pause(Math.min(30_000, 4_000 * (round + 1)));
  }
  return out;
}

const [meta, header] = await ask([["state_call", ["Metadata_metadata_at_version", "0x0f000000"]], ["chain_getHeader", []]], BT_RPC_FALLBACK);
const { builder } = readMetadata(meta);
const item = (name, pallet = "SubtensorModule") => builder.buildStorage(pallet, name);
const LOCK = item("Lock"), EVENTS = item("Events", "System"), TIME = item("Now", "Timestamp");
const price = builder.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price");
const massOf = (raw) => (raw ? Number(LOCK.value.dec(raw).locked_mass) / 1e9 : 0);
const head = parseInt(header.number, 16) - 20;
const days = Number(daysText);
const stops = Array.from({ length: Math.ceil((days * DAY) / STEP) + 1 }, (_, i) => Math.max(head - days * DAY, head - i * STEP)).reverse();
const marks = await keep("stops.json", async () => stops);
const hashes = new Map();
async function hashOf(blocks) {
  const want = [...new Set(blocks)].filter((b) => !hashes.has(b));
  for (let i = 0; i < want.length; i += 200) { const part = want.slice(i, i + 200); const [got] = await ask([["chain_getBlockHash", [part]]]); part.forEach((b, j) => hashes.set(b, got[j])); }
}
await hashOf(marks);
const began = Date.now();
const say = (text) => console.log(`${((Date.now() - began) / 1000).toFixed(0)} s, ${asked} asked: ${text}`);

// every lock that stood at one of the stops, and how much it held at each
const keys = await keep("keys.json", async () => { const all = new Set(); for (const b of marks) { let from = null; for (;;) { const [page] = await ask([["state_getKeysPaged", [LOCK.keys.enc(), 1000, from, hashes.get(b)]]]); page.forEach((k) => all.add(k)); if (page.length < 1000) break; from = page.at(-1); } } return [...all]; });
say(`${keys.length} locks, ${marks.length} stops`);
const held = await keep("held.json", async () => { const out = []; for (const b of marks) { out.push((await ask(keys.map((k) => ["state_getStorage", [k, hashes.get(b)]]))).map(massOf)); say(`block ${b}`); } return out; });
const named = keys.map((k) => { const [w, n] = LOCK.keys.dec(k); return { w, n }; });
const nets = [...new Set(named.map((x) => x.n))];
const pxNow = new Map((await ask(nets.map((n) => ["state_call", ["SwapRuntimeApi_current_alpha_price", hexOf(price.args.enc([n]))]]), BT_RPC_FALLBACK)).map((raw, i) => [nets[i], Number(price.value.dec(raw)) / 1e9]));
const floor = (n) => MIN_TAO / 2 / (pxNow.get(n) || 1);

// where one grew, its weeks are halved until each growth has its block
let open = keys.flatMap((k, i) => marks.slice(1).flatMap((b, j) => (held[j + 1][i] - held[j][i] >= floor(named[i].n) ? [{ i, a: marks[j], b, ma: held[j][i], mb: held[j + 1][i] }] : [])));
say(`${open.length} growths`);
const found = [];
while (open.length) {
  const mids = open.map((x) => (x.a + x.b) >> 1);
  await hashOf(mids);
  const got = (await ask(open.map((x, j) => ["state_getStorage", [keys[x.i], hashes.get(mids[j])]]))).map(massOf);
  const next = [];
  open.forEach((x, j) => { for (const half of [{ ...x, b: mids[j], mb: got[j] }, { ...x, a: mids[j], ma: got[j] }]) if (half.mb - half.ma >= floor(named[x.i].n)) (half.b - half.a <= 1 ? found : next).push(half); });
  open = next;
  say(`${open.length} open, ${found.length} found`);
}
const blocks = [...new Set(found.map((x) => x.b))];
await hashOf(blocks);
const raws = new Map();
for (let i = 0; i < blocks.length; i += 20) (await ask(blocks.slice(i, i + 20).flatMap((b) => [["state_getStorage", [EVENTS.keys.enc(), hashes.get(b)]], ["state_getStorage", [TIME.keys.enc(), hashes.get(b)]]]))).forEach((raw, j) => { const b = blocks[i + (j >> 1)]; raws.set(b, [...(raws.get(b) ?? []), raw]); });
const rows = [];
let unread = 0;
for (const b of blocks) {
  let events;
  try { events = EVENTS.value.dec(raws.get(b)[0]); } catch { unread++; continue; }
  const at = Math.round(Number(TIME.value.dec(raws.get(b)[1])) / 1_000);
  for (const e of events) if (e.phase.type === "ApplyExtrinsic" && e.event.type === "SubtensorModule" && e.event.value.type === "StakeLocked") { const v = e.event.value.value; rows.push({ b, at, n: v.netuid, w: v.coldkey, tokens: Number(v.amount) / 1e9, x: e.phase.value }); }
}
say(`${blocks.length} blocks, ${unread} of another runtime, ${rows.length} locks`);
const priced = (await ask(rows.map((r) => ["state_call", ["SwapRuntimeApi_current_alpha_price", hexOf(price.args.enc([r.n])), hashes.get(r.b)]]))).map((raw) => Number(price.value.dec(raw)) / 1e9);
const out = rows.map((r, i) => [r.b, r.at, r.n, r.w, Math.round(r.tokens), Math.round(r.tokens * priced[i])]).filter((r) => r[5] >= MIN_TAO);
const all = mergeLocks(existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : [], out, Date.now());
writeFileSync(FILE, `[\n${all.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
say(`${out.length} locks of ${MIN_TAO} TAO or more found, ${all.length} in the file`);
