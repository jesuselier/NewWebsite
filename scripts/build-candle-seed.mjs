// Builds lib/hub/subnetCandleSeed.json: every subnet's price and traded TAO at blocks a fixed distance apart, read once
// from the Bittensor archive node and committed, so the subnet pages' candlesticks stand from the first page a deploy
// serves (lib/hub/subnetCandles.ts; design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages").
//
// Read per block, in one POST: SwapRuntimeApi.current_alpha_price_all, Timestamp.Now and SubtensorModule.SubnetVolume of
// every subnet (hashes come from the public node, 50 a POST). Blocks: every 50 for the last 7,800 (about a day), every
// 300 for the last 50,400 (7 days), every 600 to 30 days back, every 900 to 91 days back. A block already in the cache
// folder is not read again, so a refresh reads only what is new. A registration's time is its block's own.
//
// Pacing: the archive's historical budget is per client IP (about 6 blocks a minute, lib/hub/chain.ts): one block every
// 10.5 s, and two minutes' rest after a refusal. A cold run (about 1,070 blocks) takes about three hours; run
// it with --minutes N as often as needed, then --write.
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-candle-seed.mjs --cache DIR [--minutes N]   read
//        node --no-warnings scripts/build-candle-seed.mjs --cache DIR --write [--live FILE]                 write the module
//        (--live: one JSON a line { b, t, p }, newer blocks read from the public node; those on the 50-block grid are used)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc } from "../lib/hub/chain.ts";
import { bytesToHex, readHead } from "../lib/hub/bittensorReader.ts";
import { packPrice, packVol } from "../lib/hub/subnetCandles.ts";

const OUT = fileURLToPath(new URL("../lib/hub/subnetCandleSeed.json", import.meta.url));
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const DIR = opt("--cache");
if (!DIR) throw new Error("--cache DIR");
mkdirSync(DIR, { recursive: true });
const GAP = 10_500;
const DAY1 = 7_800, DAY7 = 50_400, DAY30 = 216_000, DAY91 = 655_200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const grid = (from, to, step) => {
  const o = [];
  for (let x = Math.floor(to / step) * step; x >= from; x -= step) o.push(x);
  return o;
};
const file = (b) => join(DIR, `${b}.json`);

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
  return { head: head.number, b: await builderFor(rpc, head.specVersion, head.hash) };
}

async function read() {
  const until = Date.now() + Number(opt("--minutes") ?? 60) * 60_000;
  const { head: H, b } = await chain();
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const enc = bytesToHex(call.args.enc([]));
  const now = b.buildStorage("Timestamp", "Now");
  const vol = b.buildStorage("SubtensorModule", "SubnetVolume");
  const keys = new Map(Array.from({ length: 160 }, (_, i) => [vol.keys.enc(i + 1), i + 1]));
  const has = (x) => existsSync(file(x)) && readFileSync(file(x), "utf8").includes('"v":');
  const want = [...new Set([...grid(H - DAY7, H - 20, 300), ...grid(H - DAY1, H - 20, 50), ...grid(H - DAY30, H - DAY7, 600), ...grid(H - DAY91, H - DAY30, 900)])].filter((x) => !has(x));
  console.log("head", H, "to read", want.length);
  const hash = new Map();
  let bad = 0;
  for (let i = 0; i < want.length && Date.now() < until && bad < 25; i++) {
    const x = want[i];
    const t0 = Date.now();
    try {
      if (!hash.has(x)) {
        const part = want.slice(i, i + 50);
        (await post(BT_RPC, part.map((n) => ["chain_getBlockHash", [n]]))).forEach((r, k) => r.result && hash.set(part[k], r.result));
      }
      const h = hash.get(x);
      const [p, ts, st] = await post(BT_ARCHIVE, [["state_call", ["SwapRuntimeApi_current_alpha_price_all", enc, h]], ["state_getStorage", [now.keys.enc(), h]], ["state_queryStorageAt", [[...keys.keys()], h]]]);
      const err = p.error ?? ts.error ?? st.error;
      if (err) {
        console.log(x, JSON.stringify(err).slice(0, 160));
        bad++;
        i--;
        await sleep(err.code === -32004 ? 120_000 : 5_000);
        continue;
      }
      const v = st.result[0].changes.flatMap(([k, a]) => (keys.has(k) && a ? [[keys.get(k), String(vol.value.dec(a))]] : []));
      writeFileSync(file(x), JSON.stringify({ b: x, t: Number(now.value.dec(ts.result)), h, p: call.value.dec(p.result).map((r) => [r.netuid, Number(r.price)]), v }));
      bad = 0;
    } catch (e) {
      console.log(x, e.message);
      bad++;
      i--;
    }
    await sleep(Math.max(0, GAP - (Date.now() - t0)));
  }
}

async function write() {
  const rows = new Map();
  for (const f of readdirSync(DIR)) if (/^\d+\.json$/.test(f)) { const r = JSON.parse(readFileSync(join(DIR, f), "utf8")); rows.set(r.b, r); }
  const live = opt("--live");
  if (live) for (const l of readFileSync(live, "utf8").trim().split("\n")) { const r = JSON.parse(l); if (r.b % 50 === 0 && !rows.has(r.b)) rows.set(r.b, r); }
  const H = Math.max(...rows.keys());
  // only the grid each age is read on
  const list = [...rows.values()].filter((r) => r.b > H - DAY91 && r.b % (r.b > H - DAY1 ? 50 : r.b > H - DAY7 ? 300 : r.b > H - DAY30 ? 600 : 900) === 0).sort((a, b) => a.b - b.b);
  list.forEach((r, i) => { if (i && !(r.t > list[i - 1].t)) throw new Error(`block ${r.b} is not later than the one before`); });
  const { b } = await chain();
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 90_000 });
  const reg = b.buildStorage("SubtensorModule", "NetworkRegisteredAt");
  const nets = [...new Set(list[list.length - 1].p.map(([n]) => n))].filter((n) => n > 0).sort((x, y) => x - y);
  const at = await rpc.batch([["state_queryStorageAt", [nets.map((n) => reg.keys.enc(n))]]]);
  const by = new Map(at[0][0].changes.map(([k, v]) => [k, v]));
  const first = b.buildStorage("SubtensorModule", "FirstEmissionBlockNumber");
  const fi = await rpc.batch([["state_queryStorageAt", [nets.map((n) => first.keys.enc(n))]]]);
  const fby = new Map(fi[0][0].changes.map(([k, v]) => [k, v]));
  const regs = nets.map((n) => [n, Number(reg.value.dec(by.get(reg.keys.enc(n))))]);
  // each registration's time: the block's own timestamp, which its first extrinsic sets (Timestamp.set, a compact u64)
  const out = { head: H, t: list.map((r) => r.t), b: list.map((r) => r.b), p: {}, v: {}, c: {}, reg: {}, open: {} };
  for (let i = 0; i < regs.length; i += 25) {
    const part = regs.slice(i, i + 25);
    const hashes = await rpc.batch(part.map(([, x]) => ["chain_getBlockHash", [x]]));
    const blocks = await rpc.batch(hashes.map((h) => ["chain_getBlock", [h]]));
    part.forEach(([n, x], k) => { out.reg[n] = [x, stampOf(blocks[k].block.extrinsics)]; });
    await sleep(800);
  }
  // the block trading opened at, and its time, for the subnets where that is inside the 91 days
  const opened = nets.flatMap((n) => { const x = fby.get(first.keys.enc(n)); const at = x ? Number(first.value.dec(x)) : 0; return at > H - DAY91 ? [[n, at]] : []; });
  for (let i = 0; i < opened.length; i += 25) {
    const part = opened.slice(i, i + 25);
    const hashes = await rpc.batch(part.map(([, x]) => ["chain_getBlockHash", [x]]));
    const blocks = await rpc.batch(hashes.map((h) => ["chain_getBlock", [h]]));
    part.forEach(([n, x], k) => { out.open[n] = [x, stampOf(blocks[k].block.extrinsics)]; });
    await sleep(800);
  }
  const maps = list.map((r) => ({ p: new Map(r.p), v: r.v ? new Map(r.v) : null }));
  for (const n of nets) {
    let last = null;
    out.p[n] = maps.map((m) => packPrice(m.p.has(n) ? m.p.get(n) / 1e9 : null)).join("");
    out.v[n] = maps.map((m) => {
      const c = m.v?.get(n);
      if (c === undefined) return packVol(null);
      const now = BigInt(c);
      const d = last === null || now < last ? null : Number(now - last) / 1e9;
      last = now;
      return packVol(d);
    }).join("");
    if (last !== null) out.c[n] = Number(last / 1000000n) / 1e3;
  }
  const text = JSON.stringify(out);
  writeFileSync(OUT, text + "\n");
  console.log(`wrote ${list.length} readings of ${nets.length} subnets, ${(text.length / 1024).toFixed(0)} KB, head ${H}`);
}

/** The time a block's Timestamp.set extrinsic carries: the first compact u64 in range after the call's two bytes. */
function stampOf(extrinsics) {
  for (const x of extrinsics) {
    const u = Buffer.from(x.slice(2), "hex");
    for (let i = 0; i + 7 <= u.length && i < 12; i++) {
      // compact big-integer mode, 6 bytes: 0x0b, then the value, little-endian
      if (u[i] !== 0x0b) continue;
      const v = u.readUIntLE(i + 1, 6);
      if (v > 1.6e12 && v < 4.1e12) return v;
    }
  }
  throw new Error("a block without a timestamp");
}

if (args.includes("--write")) await write();
else await read();
