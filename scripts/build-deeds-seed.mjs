// The notes of the past month, for a server that starts with none (lib/hub/deeds.ts, sources-deeds.ts): the live site reads
// some six thousand old blocks an hour beside its other work, so a month took it a day and ninety of them three. Reads the
// blocks from Bittensor's archive node, the newest whole part first, one file a part into <work>, and goes on where it
// stopped; "pack" then writes data/deeds/<day>.bin and index.json, which sources-deeds.ts reads.
//
//   node scripts/build-deeds-seed.mjs read <work> <holders> [parts] [blocks a second]
//   node scripts/build-deeds-seed.mjs pack <work> [days]
//
// <holders>: who holds something, as sources-whales.ts holdersCached gives it (base64 of four bytes each).
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { DAY_PARTS, DEED_DAY, DEED_PART, TIME_EVERY, addDeed, deedsIn, newPart, packDay, packPart } from "../lib/hub/deeds.ts";
import { EVENTS_KEY, bytesOfHex } from "../lib/hub/tape.ts";

const ARCHIVE = "https://archive.chain.opentensor.ai:443";
const LIGHT = "https://lite.chain.opentensor.ai:443";
const NOW = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb";
// the runtime's own numbers of what is read (sources-tape.ts codesNow, Dec 31, 2026)
const CODES = { pallet: 7, added: 2, removed: 3, paid: [6, 0], sent: [5, 2] };
const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const [what, work, ...rest] = process.argv.slice(2);

async function post(url, calls) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))), signal: AbortSignal.timeout(60_000) });
  const all = await res.json();
  const out = Array(calls.length).fill(undefined);
  for (const a of Array.isArray(all) ? all : []) if (!a.error) out[a.id] = a.result;
  return out;
}

if (what === "read") {
  const [holders, parts = "180", pace = "17"] = rest;
  const raw = Buffer.from(readFileSync(holders, "utf8").trim(), "base64");
  const holds = new Set(new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
  mkdirSync(work, { recursive: true });
  const [header] = await post(LIGHT, [["chain_getHeader", []]]);
  const last = Math.floor((parseInt(header.number, 16) - 5) / DEED_PART) - 1;
  for (let part = last; part > last - Number(parts); part--) {
    const file = `${work}/${part}.json`;
    if (existsSync(file)) continue;
    const first = part * DEED_PART;
    const mine = newPart();
    const began = Date.now();
    let left = Array.from({ length: DEED_PART }, (_, i) => first + i);
    let refused = 0;
    for (let turn = 0; left.length; turn++) {
      const next = [];
      for (let i = 0; i < left.length; i += 100) {
        const due = Date.now() + (100 * 1000) / Number(pace);
        const some = left.slice(i, i + 100);
        const [names] = await post(LIGHT, [["chain_getBlockHash", [some]]]).catch(() => [null]);
        const got = !names ? [] : (await Promise.all([some.slice(0, 48), some.slice(48, 96), some.slice(96)].map((bs, j) => {
          const timed = bs.filter((b) => b % TIME_EVERY === 0);
          return bs.length ? post(ARCHIVE, [...bs.map((_, k) => ["state_getStorage", [EVENTS_KEY, names[j * 48 + k]]]), ...timed.map((b) => ["state_getStorage", [NOW, names[some.indexOf(b)]]])]).then((l) => bs.map((b, k) => [b, l[k], timed.includes(b) ? l[bs.length + timed.indexOf(b)] : null])).catch(() => []) : [];
        }))).flat();
        const done = new Set();
        for (const [b, events, now] of got) {
          if (!events || (b % TIME_EVERY === 0 && !now)) continue;
          done.add(b);
          for (const [key, d] of deedsIn(bytesOfHex(events), CODES, (k) => holds.has(k))) addDeed(mine, key, b - first, d);
          if (now) mine.times[(b - first) / TIME_EVERY] = Math.round(Number(Buffer.from(now.slice(2), "hex").readBigUInt64LE()) / 1_000);
        }
        const no = some.filter((b) => !done.has(b));
        next.push(...no);
        refused += no.length;
        await wait(due - Date.now() + (no.length ? 4_000 + no.length * 60 : 0));
      }
      left = next;
      if (turn > 12) throw new Error(`part ${part}: ${left.length} blocks never came`);
    }
    // everything that was found, so that it can be packed in another way without reading it again
    const all = [...mine.deeds].flatMap(([key, m]) => [...m].map(([place, d]) => [key, place, d.f, d.x, d.m]));
    writeFileSync(`${file}.new`, JSON.stringify({ times: mine.times, deeds: all }));
    renameSync(`${file}.new`, file);
    console.log(part, "deeds", all.length, "refused", refused, "s", Math.round((Date.now() - began) / 1000));
  }
} else if (what === "pack") {
  const has = (day) => Array.from({ length: DAY_PARTS }, (_, i) => day * DAY_PARTS + i).every((p) => existsSync(`${work}/${p}.json`));
  // whole days, from the newest back, without a hole
  let to = Math.floor(Math.max(...readdirSync(work).map((f) => parseInt(f, 10) || 0)) / DAY_PARTS);
  while (to > 0 && !has(to)) to--;
  let from = to;
  while (has(from - 1) && to - from + 1 < Number(rest[0] ?? 30)) from--;
  const out = new URL("../data/deeds/", import.meta.url);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let size = 0;
  for (let day = from; day <= to; day++) {
    const parts = Array.from({ length: DAY_PARTS }, (_, i) => {
      const id = day * DAY_PARTS + i;
      const { times, deeds } = JSON.parse(readFileSync(`${work}/${id}.json`, "utf8"));
      const p = { ...newPart(), times };
      for (const [key, place, f, x, m] of deeds) addDeed(p, key, place, { f, x, m });
      return [id, packPart(p)];
    });
    const body = packDay([[day * DEED_DAY, (day + 1) * DEED_DAY - 1]], parts);
    size += body.length;
    writeFileSync(new URL(`${day}.bin`, out), body);
  }
  writeFileSync(new URL("index.json", out), JSON.stringify({ from: from * DEED_DAY, to: (to + 1) * DEED_DAY - 1 }) + "\n");
  console.log("days", from, "to", to, "=", to - from + 1, "MB", (size / 1e6).toFixed(2));
} else console.error("read or pack");
