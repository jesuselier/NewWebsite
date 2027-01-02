// Builds public/swarm/half/<version>/<netuid>.json, lib/hub/halfIndex.json and lib/hub/sumHalves.json (all subnets added
// up, for the Hub's Sum of subnet prices): every subnet's half hours of the last 90 days, for the Terminal's 30m chart (lib/hub/halfHours.ts; Jesus, Jan 1, 2027: "a Zils chart only has the last day of
// info on the 30m and I'm expecting to be able to scroll past further back").
//
// Three readings a half hour: 10 and 20 minutes into it, and the last block before it ends, that one with the counter of
// all TAO traded in each pool so far. So a candle opens where the one before it closed, and what was traded is told to the
// block. Read from the Bittensor archive node, newest first, one batch after another; it can be stopped and started again.
// A block is twelve seconds, but now and then the chain missed one: the time of every last block is read along, and one
// that turns out to be another minute's is read again where it belongs.
//
// The archive's budget is per client (lib/hub/chain.ts): after a refusal it rests as long as it is told to.
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings --experimental-strip-types scripts/build-half-seed.mjs --cache DIR [--days 90] [--minutes N]   read
//        … --cache DIR --write                                                                                                    write
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STOOD } from "../lib/hub/blockTime.ts";
import { VOLUME } from "../lib/hub/fineCandles.ts";
import { HALF, packHalves } from "../lib/hub/halfHours.ts";
import { packVol } from "../lib/hub/subnetCandles.ts";

const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const DIR = opt("--cache");
if (!DIR) throw new Error("--cache DIR");
mkdirSync(DIR, { recursive: true });
const BOOK = join(DIR, "readings.jsonl");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ARCHIVE = "https://archive.chain.opentensor.ai:443";
const LITE = "https://lite.chain.opentensor.ai:443";
const NOW = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb";
const BLOCK = 12_000;
const TENTH = HALF / 3;
const BATCH = 45;
/** The last block before the chain stood still, and the first one after (lib/hub/blockTime.ts). */
const STILL = [Date.UTC(2026, 11, 30, 6, 22, 48), Date.UTC(2026, 11, 30, 9, 50, 36)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bytes = (h) => h.slice(2).match(/../g).map((x) => parseInt(x, 16));
const le = (h) => Number(BigInt(`0x${h.slice(2).match(/../g).reverse().join("")}`));
const keyOf = (n) => VOLUME + [n & 255, n >> 8].map((x) => x.toString(16).padStart(2, "0")).join("");

async function post(url, calls) {
  const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(40_000), headers: { "content-type": "application/json" }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  const j = await r.json();
  return (Array.isArray(j) ? j : [j]).sort((a, b) => a.id - b.id);
}
/** [netuid, billionths of a TAO] of every subnet: a count, then a number of two bytes and a price of eight for each. */
function prices(hex) {
  const b = bytes(hex);
  const skip = (b[0] & 3) === 0 ? 1 : (b[0] & 3) === 1 ? 2 : 4;
  const out = [];
  for (let i = skip; i + 10 <= b.length; i += 10) out.push([b[i] + 256 * b[i + 1], b.slice(i + 2, i + 10).reduce((s, x, k) => s + x * 256 ** k, 0)]);
  return out;
}

/** What is there: by `slot`, a third of a half hour since 1970; the last of each three is the one before the half hour ends. */
function book() {
  const has = new Map();
  if (existsSync(BOOK)) for (const line of readFileSync(BOOK, "utf8").split("\n")) if (line) { const x = JSON.parse(line); has.set(x.s, x); }
  return has;
}

async function read() {
  const until = Date.now() + Number(opt("--minutes") ?? 100) * 60_000;
  const has = book();
  const [h, t] = await post(LITE, [["chain_getHeader", []], ["state_getStorage", [NOW]]]);
  const head = { b: Number(h.result.number), t: le(t.result) };
  const nets = prices((await post(LITE, [["state_call", ["SwapRuntimeApi_current_alpha_price_all", "0x"]]]))[0].result).map((x) => x[0]).filter((n) => n > 0);
  const keys = nets.map(keyOf);
  const last = Math.floor((head.t - 60_000) / HALF) * HALF;
  const days = Number(opt("--days") ?? 90);
  // where the chain stood at times that are known: blocks between two of them are counted from the nearer
  const marks = [[head.b, head.t], [STOOD.block - 1, STILL[0]], [STOOD.block, STILL[1]], ...[...has.values()].filter((x) => x.t).map((x) => [x.b, x.t])].sort((a, b) => a[1] - b[1]);
  const blockAt = (at) => {
    if (at >= STILL[0] && at < STILL[1]) return STOOD.block - 1;
    let [lo, hi] = [0, marks.length - 1];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (marks[mid][1] <= at) lo = mid; else hi = mid; }
    const [b, t0] = Math.abs(marks[lo][1] - at) < Math.abs(marks[hi][1] - at) ? marks[lo] : marks[hi];
    return b + Math.floor((at - t0) / BLOCK);
  };
  const noted = (b, at) => { let i = marks.findIndex((m) => m[1] >= at); if (i < 0) i = marks.length; if (marks[i]?.[1] !== at) marks.splice(i, 0, [b, at]); };
  let calls = 0;
  let rest = 0;
  const t0 = Date.now();
  for (let day = 0; day < days && Date.now() < until; day++) {
    for (let pass = 0; pass < 3; pass++) {
      const want = [];
      for (let k = 0; k < 48; k++) {
        const end = last - (day * 48 + k) * HALF;
        for (const j of [3, 2, 1]) {
          const at = end - HALF + j * TENTH - (j === 3 ? 1 : 0);
          const s = Math.floor(end / HALF) * 3 - 3 + j - 1;
          const was = has.get(s);
          const b = blockAt(at);
          // read, and the last block of its half hour (or as near to it as the chain made one); the two before it within a
          // minute of where they belong: the first guess counts back over hours the chain may have stood still
          if (was && (j < 3 ? was.sure || Math.abs(was.b - b) <= 5 : was.b === b || (was.sure && was.t >= end - HALF && was.t < end))) continue;
          want.push({ s, j, b, again: !!was });
        }
      }
      if (!want.length) break;
      const hashes = [];
      for (let i = 0; i < want.length; i += 90) hashes.push(...(await post(LITE, [["chain_getBlockHash", [want.slice(i, i + 90).map((x) => x.b)]]]))[0].result);
      want.forEach((x, i) => (x.h = hashes[i]));
      const jobs = want.filter((x) => x.h);
      for (let i = 0; i < jobs.length; ) {
        const part = [];
        let n = 0;
        while (i + part.length < jobs.length && n + (jobs[i + part.length].j === 3 ? 3 : 1) <= BATCH) { const x = jobs[i + part.length]; part.push(x); n += x.j === 3 ? 3 : 1; }
        const ask = part.flatMap((x) => [["state_call", ["SwapRuntimeApi_current_alpha_price_all", "0x", x.h]], ...(x.j === 3 ? [["state_getStorage", [NOW, x.h]], ["state_queryStorageAt", [keys, x.h]]] : [])]);
        let got;
        try { got = await post(ARCHIVE, ask); } catch (e) { console.log("again", e.message); await sleep(5_000); continue; }
        const no = got.find((x) => x.error)?.error;
        if (no) { rest++; console.log(new Date().toISOString().slice(11, 19), "refused", JSON.stringify(no).slice(0, 400)); await sleep(Math.max(2_000, Number(no.data?.retry_after_ms ?? 0) || Number(no.data?.retryAfterMs ?? 0) || 15_000)); continue; }
        calls += n;
        let at = 0;
        const lines = part.map((x) => {
          const row = { s: x.s, b: x.b, p: prices(got[at++].result).filter((y) => y[0] > 0 && y[1] > 0) };
          if (x.j === 3) {
            row.t = le(got[at++].result);
            row.v = (got[at++].result?.[0]?.changes ?? []).flatMap(([k, v]) => (v ? [[parseInt(k.slice(-2) + k.slice(-4, -2), 16), le(v)]] : []));
            noted(x.b, row.t);
            if (x.again) row.sure = true;
          }
          has.set(x.s, row);
          return JSON.stringify(row);
        });
        appendFileSync(BOOK, `${lines.join("\n")}\n`);
        i += part.length;
      }
    }
    if (day % 3 === 0) console.log(new Date().toISOString().slice(11, 19), "day", day, "readings", has.size, "calls", calls, "a minute", Math.round(calls / ((Date.now() - t0) / 60_000)), "rests", rest);
  }
  console.log("read", has.size);
}

function write() {
  const has = book();
  const PAST = JSON.parse(readFileSync(join(ROOT, "lib/hub/pastIndex.json"), "utf8"));
  const slots = [...has.keys()].sort((a, b) => a - b);
  // whole half hours only, and none after a hole of a day: the row ends there
  const from = Math.ceil(slots[0] / 3) * 3;
  const to = Math.floor((slots[slots.length - 1] + 1) / 3) * 3;
  const astray = slots.filter((s, i) => i && has.get(s).b < has.get(slots[i - 1]).b - 5);
  if (astray.length) throw new Error(`${astray.length} readings are of an earlier block than the one before them: read again`);
  const v = `${Math.max(...[...has.values()].map((x) => x.b))}-${(to - from) / 3}`;
  const OUT = join(ROOT, "public/swarm/half");
  for (const d of existsSync(OUT) ? readdirSync(OUT) : []) rmSync(join(OUT, d), { recursive: true });
  mkdirSync(join(OUT, v), { recursive: true });
  const nets = {};
  // the last 28 hours' trade, for the chart's own answer (lib/hub/sources-half.ts)
  const sold = {};
  // a price belongs to its third of a half hour only if its block was made there: none while the chain stood still
  const there = (s) => { const [x, t0] = [has.get(s), s * TENTH]; return x && (x.t ? x.t >= t0 - 2 * TENTH && x.t < t0 + TENTH : !(t0 + TENTH > STILL[0] + BLOCK && t0 + TENTH < STILL[1])); };
  for (const [n, [reg, first]] of Object.entries(PAST.nets)) {
    const at = (s, k) => has.get(s)?.[k]?.find((y) => y[0] === +n)?.[1] ?? null;
    const rows = [];
    // what stood in its slot before is another project's
    for (let s = from; s < to; s += 3) {
      const mine = (s / 3) * HALF >= first;
      const [was, now] = [at(s - 1, "v"), at(s + 2, "v")];
      rows.push(mine ? { p: [0, 1, 2].map((k) => { const x = there(s + k) ? at(s + k, "p") : null; return x ? x / 1e9 : null; }), v: was !== null && now !== null && now >= was ? (now - was) / 1e9 : null } : { p: [], v: null });
    }
    const packed = packHalves(from / 3, rows);
    if (!packed) continue;
    nets[n] = [reg, packed.from * HALF];
    sold[n] = rows.slice(-56).map((r) => packVol(r.v)).join("");
    writeFileSync(join(OUT, v, `${n}.json`), JSON.stringify(packed));
  }
  // all of them added up, for the Hub's Sum of subnet prices (lib/hub/charts/sumPrices.ts)
  const all = (s) => (there(s) ? has.get(s).p.reduce((x, y) => x + y[1], 0) / 1e9 : null);
  const rises = (s) => { const was = has.get(s - 1)?.v && new Map(has.get(s - 1).v); const now = has.get(s + 2)?.v; return was && now ? now.reduce((x, [n, v]) => x + (was.has(n) && v >= was.get(n) ? v - was.get(n) : 0), 0) / 1e9 : null; };
  const sums = [];
  for (let s = from; s < to; s += 3) sums.push({ p: [0, 1, 2].map((k) => all(s + k)), v: rises(s) });
  writeFileSync(join(ROOT, "lib/hub/sumHalves.json"), JSON.stringify(packHalves(from / 3, sums)));
  writeFileSync(join(ROOT, "lib/hub/halfIndex.json"), JSON.stringify({ v, end: (to / 3) * HALF, nets, sold }));
  console.log(v, Object.keys(nets).length, "subnets", new Date((from / 3) * HALF).toISOString(), "to", new Date((to / 3) * HALF).toISOString());
}

await (args.includes("--write") ? write() : read());
