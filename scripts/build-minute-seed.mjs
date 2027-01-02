// Builds data/minutes/<netuid>.json: every subnet's minutes of the day before a release, for the Terminal's 1m chart
// (lib/hub/minutes.ts). From then on the site's own clock reads them (lib/hub/sources-minutes.ts), so the files are only
// needed for the first two days after the release that brings them, and for the next one after a longer pause of the clock.
//
//   follow   the minutes as they pass, from the light node: lets the gap between a build and a release be none
//   back     the minutes before the oldest one there is, from the archive node, which lends about 95 calls a minute:
//            six calls a minute of chart, the newest first
//   write    the files out of what was read
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings --experimental-strip-types scripts/build-minute-seed.mjs follow|back|write DIR [hours]
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEY, subnetKey, uintLE } from "../lib/hub/burnsLive.ts";
import { VOLUME } from "../lib/hub/fineCandles.ts";
import { PRICES_CALL } from "../lib/hub/live.ts";
import { joinHours, pricesOf, putIn, readMinutes } from "../lib/hub/minutes.ts";

const [, , what, DIR, hours = "24"] = process.argv;
if (!DIR) throw new Error("follow|back|write DIR [hours]");
mkdirSync(DIR, { recursive: true });
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ARCHIVE = "https://archive.chain.opentensor.ai:443";
const LITE = "https://lite.chain.opentensor.ai:443";
const MINUTE = 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = () => new Date().toISOString().slice(11, 19);

async function post(url, calls) {
  const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(40_000), headers: { "content-type": "application/json" }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  const all = (await r.json()).sort((a, b) => a.id - b.id);
  const no = all.find((x) => x.error)?.error;
  if (no) throw Object.assign(new Error(JSON.stringify(no).slice(0, 200)), { wait: Number(no.data?.retry_after_ms ?? no.data?.retryAfterMs ?? 0) });
  return all.map((x) => x.result);
}
async function patient(url, calls) {
  for (let i = 0; ; i++) {
    try {
      return await post(url, calls);
    } catch (e) {
      if (i > 40) throw e;
      await sleep(Math.max(2_500, Math.min(60_000, e.wait ?? 0)));
    }
  }
}
/** One line a minute: { m, p, c, was } , `was` the counters before it where the minute before is not there. */
const BOOK = join(DIR, "minutes.jsonl");
const book = () => new Map(existsSync(BOOK) ? readFileSync(BOOK, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)).map((x) => [x.m, x]) : []);
const keep = (reads) => reads.length && appendFileSync(BOOK, `${reads.map((x) => JSON.stringify(x)).join("\n")}\n`);

async function follow() {
  const until = Date.now() + Number(hours) * 3_600_000;
  const AT = join(DIR, "mark.json");
  let mark = existsSync(AT) ? JSON.parse(readFileSync(AT, "utf8")) : null;
  while (Date.now() < until) {
    try {
      const [h] = await post(LITE, [["chain_getHeader", []]]);
      const got = await readMinutes((calls) => patient(LITE, calls), mark, Number(h.number) - 1, 225);
      if (got) {
        if (got.reads.length) keep([{ ...got.reads[0], was: got.before }, ...got.reads.slice(1)]);
        mark = got.mark;
        writeFileSync(AT, JSON.stringify(mark));
        console.log(clock(), "followed", got.reads.length, "minutes to block", mark.b);
      }
    } catch (e) {
      console.log(clock(), "again:", e.message);
    }
    await sleep(6 * MINUTE);
  }
}

async function back() {
  const has = book();
  const [h, t] = await post(LITE, [["chain_getHeader", []], ["state_getStorage", [KEY.now]]]);
  const nets = pricesOf((await post(LITE, [["state_call", [PRICES_CALL, "0x"]]]))[0]).map((x) => x[0]);
  const keys = [KEY.now, ...nets.map((n) => subnetKey(VOLUME, n))];
  const oldest = Math.floor(Date.now() / MINUTE) - Number(hours) * 60;
  // a block whose time is known, and from there back at twelve seconds each; each minute's last block says its own time
  let near = { b: Number(h.number), t: Number(uintLE(t)) };
  const before = (at) => near.b - Math.floor((near.t - at) / 12_000) - 1;
  const t0 = Date.now();
  let calls = 0;
  let m = Math.max(...has.keys(), 0) || Math.floor(near.t / MINUTE) - 1;
  while (has.has(m)) m--;
  for (; m >= oldest; ) {
    // six whole minutes at once: their ends and the one before them, then the blocks in between
    const want = [];
    for (let k = m; k >= oldest && want.length < 6 && !has.has(k); k--) want.push(k);
    if (!want.length) { m--; continue; }
    const edges = [...want.map((k) => (k + 1) * MINUTE), want.at(-1) * MINUTE];
    const ends = [];
    let guess = edges.map(before);
    for (let round = 0; round < 4; round++) {
      const [names] = await patient(LITE, [["chain_getBlockHash", [guess]]]);
      const got = await patient(ARCHIVE, names.map((x) => ["state_queryStorageAt", [keys, x]]));
      calls += names.length;
      got.forEach((x, i) => { const set = new Map(x[0].changes); ends[i] = { b: guess[i], name: names[i], t: Number(uintLE(set.get(KEY.now))), c: nets.map((n) => [n, Number(uintLE(set.get(subnetKey(VOLUME, n))) ?? 0) / 1e9]) }; });
      const off = ends.map((x, i) => Math.floor((edges[i] - 1 - x.t) / 12_000));
      near = ends.at(-1);
      if (off.every((x) => x === 0)) break;
      guess = guess.map((b, i) => b + off[i]);
      console.log(clock(), "moved by", off.join(" "));
    }
    const first = ends.at(-1).b + 1;
    const all = Array.from({ length: ends[0].b - first + 1 }, (_, i) => first + i);
    const odd = all.length !== want.length * 5;
    const [names] = await patient(LITE, [["chain_getBlockHash", [all]]]);
    const got = await patient(ARCHIVE, names.flatMap((x) => [["state_call", [PRICES_CALL, "0x", x]], ...(odd ? [["state_getStorage", [KEY.now, x]]] : [])]));
    calls += got.length;
    const at = all.map((b, i) => (odd ? { t: Number(uintLE(got[2 * i + 1])), p: got[2 * i] } : { t: ends.at(-1).t + (i + 1) * 12_000, p: got[i] }));
    const reads = want.map((k, i) => {
      const p = [null, null, null, null, null];
      for (const x of at) if (Math.floor(x.t / MINUTE) === k) p[Math.floor((x.t % MINUTE) / 12_000)] = pricesOf(x.p);
      return { m: k, p, c: ends[i].c, was: ends[i + 1].c };
    });
    for (const x of reads) has.set(x.m, x);
    keep(reads);
    if ((want[0] % 60) < 6) console.log(clock(), "back to", new Date(want.at(-1) * MINUTE).toISOString().slice(0, 16), "calls", calls, "a minute", Math.round(calls / ((Date.now() - t0) / 60_000)));
    m = want.at(-1) - 1;
  }
  console.log("back: done", has.size);
}

function write() {
  const all = [...book().values()].sort((a, b) => a.m - b.m);
  const OUT = join(ROOT, "data/minutes");
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const rows = new Map();
  for (const [i, x] of all.entries()) {
    const was = x.was ?? (all[i - 1]?.m === x.m - 1 ? all[i - 1].c : []);
    for (const [name, row] of putIn((name) => rows.get(name), [x], was)) rows.set(name, row);
  }
  const [h0, h1] = [Math.floor(all[0].m / 60), Math.floor(all.at(-1).m / 60)];
  let bytes = 0;
  const nets = [...new Set([...rows.keys()].map((x) => Number(x.split(":")[0])))].sort((a, b) => a - b);
  for (const n of nets) {
    const own = Array.from({ length: h1 - h0 + 1 }, (_, i) => rows.get(`${n}:${h0 + i}`) ?? "");
    if (!joinHours(h0, own)) continue;
    const text = JSON.stringify({ hour: h0, rows: own });
    bytes += text.length;
    writeFileSync(join(OUT, `${n}.json`), text);
  }
  const gaps = all.filter((x, i) => i && x.m !== all[i - 1].m + 1).length;
  console.log(nets.length, "subnets,", all.length, "minutes from", new Date(all[0].m * MINUTE).toISOString(), "to", new Date((all.at(-1).m + 1) * MINUTE).toISOString(), "holes", gaps, Math.round(bytes / 1024), "KB");
}
await { follow, back, write }[what]();
