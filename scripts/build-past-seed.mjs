// Builds public/swarm/past/<version>/ (times.json, <netuid>.json, tao.json) and lib/hub/pastIndex.json: every subnet's
// price from the day it could first be traded and TAO's in dollars, for the Terminal's charts when a member drags them
// back in time (lib/hub/pastChart.ts; design-lab/landing/HUB-NOTES.md "Dec 29, 2026: the chart goes back to a subnet's
// first day"). The version is the newest block in them and how many readings there are: a file never changes under its
// folder, so it is cached for good.
//
// Read per block, in one POST to the Bittensor archive node:
//   the last 91 days    SwapRuntimeApi.current_alpha_price_all and SubnetVolume, as scripts/build-candle-seed.mjs reads
//                       them, into the same cache folder (a block is never read twice)
//   older than that     storage only, because older runtimes have no such call: Swap.AlphaSqrtPrice squared where the
//                       chain traded by it (SwapV3Initialized), else SubnetTAO over SubnetAlphaIn. Checked against the
//                       chain's own price call at 60, 130, 200, 260, 350 and 500 days back: the same to 7 digits
// Subnet tokens began trading on Feb 13, 2025 (block 4,920,351): nothing is read before that.
//
// Passes, the most useful first: a day apart to the start (the 3 day and the weekly candles), 12 hours apart to the start
// (the daily ones), an hour apart for 30 days, 6 hours apart to the start, an hour apart for 91 days. Each can be stopped and started again.
//
// Pacing: the archive's budget is per client (lib/hub/chain.ts): one block every --gap ms (10,500 when not said), two
// minutes' rest after a refusal, and then never faster than 10,500.
//
// Writing keeps a reading an hour for the last 91 days and one every 6 hours before that, with what one TAO cost then
// (Hyperliquid's hourly candles, its 4 hour ones where those end, about 208 days back; MEXC's days before Feb 19, 2024
// for TAO itself, lib/hub/taoEarly.ts). A subnet's file begins where it was registered or opened for trading, whichever
// is later: what stood in its slot before is another project's.
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-past-seed.mjs --cache DIR [--gap MS] [--minutes N]   read
//        NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-past-seed.mjs --cache DIR --write                    write
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Twox128, Twox64Concat, u16 } from "@polkadot-api/substrate-bindings";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc } from "../lib/hub/chain.ts";
import { bytesToHex, readHead } from "../lib/hub/bittensorReader.ts";
import { withEarlyCandles } from "../lib/hub/candles.ts";
import { packBars, packTimes, packUsd } from "../lib/hub/pastChart.ts";
import { packPrice, packVol } from "../lib/hub/subnetCandles.ts";
import * as EARLY from "../lib/hub/taoEarly.ts";

const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const DIR = opt("--cache");
if (!DIR) throw new Error("--cache DIR");
mkdirSync(DIR, { recursive: true });
const START = 4_920_351;
/** Here the chain began to keep when a subnet opened and wrote this block for every one it had: those had traded since their start. */
const STAMPED = 5_228_683;
const SLOW = 10_500;
const HOUR = 300, DAY = 7_200, SEED = 91 * DAY;
const NETS = Array.from({ length: 160 }, (_, i) => i + 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (b) => join(DIR, `${b}.json`);
const has = (x) => existsSync(file(x)) && readFileSync(file(x), "utf8").includes('"v":');
const grid = (from, to, step) => {
  const o = [];
  for (let x = Math.floor(to / step) * step; x >= from; x -= step) o.push(x);
  return o;
};
const le = (h) => BigInt(`0x${h.slice(2).match(/../g).reverse().join("") || "0"}`);
const enc = new TextEncoder();
const mapOf = (pallet, item) => bytesToHex(Twox128(enc.encode(pallet))).slice(0, 34) + bytesToHex(Twox128(enc.encode(item))).slice(2);

async function post(url, calls) {
  const r = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(40_000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
  });
  if (!r.ok) throw new Error(`http ${r.status}`);
  const j = await r.json();
  return (Array.isArray(j) ? j : [j]).sort((a, b) => a.id - b.id);
}

async function chain() {
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 60_000 });
  const head = await readHead(rpc);
  return { rpc, head: head.number, b: await builderFor(rpc, head.specVersion, head.hash) };
}

async function read() {
  const until = Date.now() + Number(opt("--minutes") ?? 100) * 60_000;
  let gap = Number(opt("--gap") ?? SLOW);
  const { head: H, b } = await chain();
  const now = b.buildStorage("Timestamp", "Now").keys.enc();
  const stamp = b.buildStorage("Timestamp", "Now").value;
  const vol = b.buildStorage("SubtensorModule", "SubnetVolume");
  const tao = b.buildStorage("SubtensorModule", "SubnetTAO");
  const alpha = b.buildStorage("SubtensorModule", "SubnetAlphaIn");
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const all = bytesToHex(call.args.enc([]));
  // gone from today's runtime, so its keys are made by hand: Twox64Concat of the netuid
  const sqrt = mapOf("Swap", "AlphaSqrtPrice");
  const v3 = mapOf("Swap", "SwapV3Initialized");
  const by = (pre, n) => pre + bytesToHex(Twox64Concat(u16.enc(n))).slice(2);
  const keys = new Map(NETS.flatMap((n) => [[vol.keys.enc(n), ["v", n]], [tao.keys.enc(n), ["t", n]], [alpha.keys.enc(n), ["a", n]], [by(sqrt, n), ["s", n]], [by(v3, n), ["3", n]]]));
  const volKeys = NETS.map((n) => vol.keys.enc(n));
  const old = H - SEED;
  const want = [...new Set([
    ...grid(H - 3 * DAY, H - 20, HOUR),
    ...grid(START, old, DAY),
    ...grid(START, old, DAY / 2),
    ...grid(H - 30 * DAY, H - 20, HOUR),
    ...grid(START, old, DAY / 4),
    ...grid(old, H - 20, HOUR),
  ])].filter((x) => !has(x));
  console.log("head", H, "to read", want.length, "gap", gap);
  const hash = new Map();
  let bad = 0;
  let done = 0;
  for (let i = 0; i < want.length && Date.now() < until && bad < 25; i++) {
    const x = want[i];
    const t0 = Date.now();
    try {
      if (!hash.has(x)) {
        const part = want.slice(i, i + 50);
        (await post(BT_RPC, part.map((n) => ["chain_getBlockHash", [n]]))).forEach((r, k) => r.result && hash.set(part[k], r.result));
      }
      const h = hash.get(x);
      const recent = x > old;
      const got = await post(BT_ARCHIVE, [["state_getStorage", [now, h]], ["state_queryStorageAt", [recent ? volKeys : [...keys.keys()], h]], ...(recent ? [["state_call", ["SwapRuntimeApi_current_alpha_price_all", all, h]]] : [])]);
      const err = got.find((r) => r.error)?.error;
      if (err) {
        console.log(x, JSON.stringify(err).slice(0, 160));
        bad++;
        i--;
        if (err.code === -32004) gap = SLOW;
        await sleep(err.code === -32004 ? 120_000 : 5_000);
        continue;
      }
      const at = { v: new Map(), t: new Map(), a: new Map(), s: new Map(), 3: new Map() };
      for (const [k, val] of got[1].result[0].changes) if (val && keys.has(k)) at[keys.get(k)[0]].set(keys.get(k)[1], le(val));
      const p = recent
        ? call.value.dec(got[2].result).map((r) => [r.netuid, Number(r.price)])
        : NETS.flatMap((n) => {
            const s = at[3].get(n) ? at.s.get(n) : undefined;
            const px = s ? (Number(s) / 2 ** 64) ** 2 : at.t.get(n) && at.a.get(n) ? Number(at.t.get(n)) / Number(at.a.get(n)) : 0;
            return px > 0 ? [[n, Number((px * 1e9).toPrecision(8))]] : [];
          });
      writeFileSync(file(x), JSON.stringify({ b: x, t: Number(stamp.dec(got[0].result)), h, p, v: [...at.v].map(([n, a]) => [n, String(a)]) }));
      bad = 0;
      if (++done % 25 === 0) console.log(new Date().toISOString().slice(11, 19), "read", done, "of", want.length, "at", x);
    } catch (e) {
      console.log(x, e.message);
      bad++;
      i--;
      await sleep(3_000);
    }
    await sleep(Math.max(0, gap - (Date.now() - t0)));
  }
  console.log("read", done, "left", want.filter((x) => !has(x)).length);
}

// ---------- the files

const OUT = fileURLToPath(new URL("../public/swarm/past/", import.meta.url));
const INDEX = fileURLToPath(new URL("../lib/hub/pastIndex.json", import.meta.url));

/** Hyperliquid's own TAO candles: [start, open, high, low, close]. */
async function taoBars(interval, from) {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    signal: AbortSignal.timeout(40_000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "candleSnapshot", req: { coin: "TAO", interval, startTime: from, endTime: Date.now() } }),
  });
  if (!r.ok) throw new Error(`hyperliquid ${r.status}`);
  const bars = (await r.json()).map((c) => [c.t, Number(c.o), Number(c.h), Number(c.l), Number(c.c)]);
  if (bars.length < 100 || !bars.every((b) => b.every((x) => x > 0) && b[2] >= Math.max(b[1], b[4]) && b[3] <= Math.min(b[1], b[4]))) throw new Error(`hyperliquid ${interval}: ${bars.length} candles`);
  return bars;
}
/** What one TAO cost at a time: between a candle's open and close, by the clock. */
function within(bars, step) {
  let i = 0;
  return (t) => {
    if (bars[i][0] > t) i = 0;
    while (i < bars.length - 1 && bars[i + 1][0] <= t) i++;
    const [t0, o, , , c] = bars[i];
    return t < t0 || t > t0 + step ? null : o + ((c - o) * (t - t0)) / step;
  };
}

/** The time a block's Timestamp.set carries (scripts/build-candle-seed.mjs). */
function stampOf(extrinsics) {
  for (const x of extrinsics) {
    const u = Buffer.from(x.slice(2), "hex");
    for (let i = 0; i + 7 <= u.length && i < 12; i++) {
      if (u[i] !== 0x0b) continue;
      const v = u.readUIntLE(i + 1, 6);
      if (v > 1.6e12 && v < 4.1e12) return v;
    }
  }
  throw new Error("a block without a timestamp");
}

async function write() {
  const { rpc, head, b } = await chain();
  const old = head - SEED;
  const list = readdirSync(DIR)
    .flatMap((f) => (/^\d+\.json$/.test(f) ? [Number(f.slice(0, -5))] : []))
    .filter((x) => x >= START && x % (x > old ? HOUR : DAY / 4) === 0)
    .map((x) => JSON.parse(readFileSync(file(x), "utf8")))
    .filter((r) => r.v)
    .sort((a, z) => a.b - z.b);
  list.forEach((r, i) => { if (i && !(r.t > list[i - 1].t)) throw new Error(`block ${r.b} is not later than the one before`); });
  const last = list.at(-1);
  const now = Date.now();
  // the hour and the day still running are the server's to say
  const done = (bars, step) => bars.filter((x) => x[0] + step <= last.t);
  const [h, q, d] = await Promise.all([taoBars("1h", now - 208 * 86_400_000), taoBars("4h", now - 830 * 86_400_000), taoBars("1d", 0)]);
  const [byHour, byFour] = [within(h, 3_600_000), within(q, 4 * 3_600_000)];
  const rate = list.map((r) => byHour(r.t) ?? byFour(r.t));
  const blind = rate.findIndex((r) => r === null);
  if (blind >= 0) throw new Error(`no TAO price at ${new Date(list[blind].t).toISOString()}`);

  const nets = [...new Set(last.p.map(([n]) => n))].filter((n) => n > 0).sort((x, y) => x - y);
  const reg = b.buildStorage("SubtensorModule", "NetworkRegisteredAt");
  const emit = b.buildStorage("SubtensorModule", "FirstEmissionBlockNumber");
  const [[regs], [opens]] = await rpc.batch([["state_queryStorageAt", [nets.map((n) => reg.keys.enc(n))]], ["state_queryStorageAt", [nets.map((n) => emit.keys.enc(n))]]]);
  const val = (rows, codec, key) => { const v = rows.changes.find(([k]) => k === key)?.[1]; return v ? Number(codec.value.dec(v)) : null; };
  const from = nets.flatMap((n) => {
    const [r, o] = [val(regs, reg, reg.keys.enc(n)), val(opens, emit, emit.keys.enc(n))];
    // not open yet: nothing of it was ever traded
    return r === null || o === null ? [] : [{ n, reg: r, at: o === STAMPED ? r : Math.max(r, o) }];
  });
  const late = from.filter((x) => x.at > list[0].b);
  const when = new Map();
  for (let i = 0; i < late.length; i += 25) {
    const part = late.slice(i, i + 25);
    const hashes = await rpc.batch(part.map((x) => ["chain_getBlockHash", [x.at]]));
    (await rpc.batch(hashes.map((x) => ["chain_getBlock", [x]]))).forEach((x, k) => when.set(part[k].n, stampOf(x.block.extrinsics)));
    await sleep(800);
  }

  // more readings of the same time are other files
  const v = `${last.b}-${list.length}`;
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, v), { recursive: true });
  let size = 0;
  const put = (name, body) => {
    const text = JSON.stringify(body);
    size += text.length;
    writeFileSync(join(OUT, v, `${name}.json`), text);
  };
  put("times", { ...packTimes(list.map((r) => r.t)), r: rate.map(packUsd).join("") });
  const early = withEarlyCandles(done(d, 86_400_000).map((x) => [...x, 0]), { d0: EARLY.EARLY_D0, o: EARLY.EARLY_TAO_OPEN, h: EARLY.EARLY_TAO_HIGH, l: EARLY.EARLY_TAO_LOW, c: EARLY.EARLY_TAO, v: EARLY.EARLY_TAO_VOL }).candles;
  put("tao", { h: packBars(done(h, 3_600_000), 3_600_000), q: packBars(done(q, 4 * 3_600_000), 4 * 3_600_000), d: packBars(early.map((x) => x.slice(0, 5)), 86_400_000) });
  const maps = list.map((r) => ({ p: new Map(r.p), v: new Map(r.v) }));
  const index = { v, end: last.t, tao: early[0][0], nets: {} };
  for (const { n, reg: r, at } of from) {
    const i = maps.findIndex((m, k) => list[k].b >= at && m.p.get(n) > 0);
    if (i < 0) continue;
    let was = null;
    put(n, {
      from: i,
      p: maps.slice(i).map((m) => packPrice(m.p.get(n) > 0 ? m.p.get(n) / 1e9 : null)).join(""),
      v: maps.slice(i).map((m) => {
        const c = m.v.get(n);
        if (c === undefined) return packVol(null);
        const x = BigInt(c);
        const rise = was === null || x < was ? null : Number(x - was) / 1e9;
        was = x;
        return packVol(rise);
      }).join(""),
    });
    index.nets[n] = [r, when.get(n) ?? list[0].t];
  }
  writeFileSync(INDEX, JSON.stringify(index) + "\n");
  console.log(`wrote ${list.length} readings of ${Object.keys(index.nets).length} subnets from ${new Date(list[0].t).toISOString().slice(0, 10)}, ${(size / 1e6).toFixed(1)} MB, version ${v}`);
}

if (args.includes("--write")) await write();
else await read();
