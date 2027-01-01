// Stake locks (Jesus, Jan 1, 2027: "can we have something that tracks major conviction locks for subnets as well, major
// ones"): which of a block's events are one, which are worth telling, and what is said of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as L from "../lib/hub/locks.ts";
import { locksIn } from "../lib/hub/tape.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const W = "app/(swarm)/swarm/";
const codes = { pallet: 7, added: 2, removed: 3, locked: 91 };
const le = (v, n) => Array.from({ length: n }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & BigInt(255)));
/** One record: in a transaction (`by`), or at the block's start (null). */
const lock = (by, wallet, n, tokens) => [...(by === null ? [2] : [0, ...le(by, 4)]), 7, 91, ...Array(32).fill(wallet), ...Array(32).fill(0xee), ...le(n, 2), ...le(Math.round(tokens * 1e9), 8), 0];
const block = (...all) => Uint8Array.from([all.length * 4, ...all.flat()]);

test("a lock somebody made is found by its own bytes; a team's cut that locks itself is not one", () => {
  const b = block(lock(null, 0x11, 51, 65), lock(34, 0x22, 60, 300_000), lock(2, 0x33, 8, 1.5));
  assert.deepEqual(locksIn(b, codes).map(({ w, n, tokens }) => [w.slice(0, 2), n, tokens]), [["22", 60, 300_000], ["33", 8, 1.5]]);
  assert.deepEqual(locksIn(b, { pallet: 7, added: 2, removed: 3 }), [], "numbers of a runtime from before");
  assert.deepEqual(locksIn(b.slice(0, 120), codes), [], "half a record is none");
});

const NOW = Date.UTC(2027, 0, 2);
const at = (daysAgo) => NOW / 1_000 - daysAgo * 86_400;
const row = (b, days, n, w, tokens, tao) => [b, at(days), n, w, tokens, tao];

test("lists from the file and from the store are one, each lock once, no older than 90 days", () => {
  const a = row(100, 3, 60, "a", 300_000, 850);
  const all = L.mergeLocks([a, row(90, 91, 1, "b", 5, 900)], [[...a], row(120, 1, 2, "c", 9, 400)], NOW);
  assert.deepEqual(all.map((x) => x[0]), [120, 100]);
});

test("major is $50,000; what one wallet locks in several goes within the hour is one lock", () => {
  const made = [row(103, 1, 60, "a", 100, 200), row(101, 1.01, 60, "a", 50, 180), row(99, 1.02, 8, "a", 10, 340), row(50, 5, 60, "a", 100, 200)];
  const major = L.majorOf(made, 144);
  assert.deepEqual(major.map((x) => [x[0], x[4], x[5]]), [[103, 150, 380]]);
  assert.equal(L.MAJOR_USD, 50_000);
  assert.ok(L.LOCK_TAO * 250 < L.MAJOR_USD, "written down well before it is major, whatever TAO costs");
});

test("the biggest stand by what they are worth, and a new one's lock is there whatever its size", () => {
  const stand = Array.from({ length: 40 }, (_, i) => [i + 1, `w${i}`, 1_000 - i, 0]);
  stand.push([60, "a", 1, 1]);
  const view = L.locksView([row(103, 1, 60, "a", 100, 400)], stand, new Map([[1, 10_000], [60, 2_000]]), (n) => (n === 40 ? 9 : 1), 144);
  assert.equal(view.top[0][0], 40);
  assert.equal(view.top.length, 31);
  assert.deepEqual(view.top.at(-1), [60, "a", 1, 1]);
  assert.equal(L.biggestOf(view).length, 30);
  assert.deepEqual(view.supply, { 1: 10_000, 60: 2_000 });
});

test("the words: a share of the subnet, and when it can be sold", () => {
  assert.equal(L.partWords(300_000, 6_440_000), "4.7% of all tokens");
  assert.equal(L.partWords(943_000, 6_440_000), "15% of all tokens");
  assert.equal(L.partWords(1, 6_440_000), "Under 0.1% of all tokens");
  assert.equal(L.partWords(5, undefined), null);
  assert.deepEqual([L.endWords([1, "a", 5, 0]), L.endWords([1, "a", 5, 1]), L.endWords(undefined)], ["No unlock date", "Half unlocks in 90 days", null]);
  const lines = L.pageLocks([row(103, 1, 60, "a", 300_000, 850), row(90, 31, 60, "a", 9, 900), row(80, 2, 8, "b", 9, 900)], 60, () => "Bitsec.ai team", 6_440_000, 144, NOW);
  assert.deepEqual(lines.map((x) => x.text), ["Bitsec.ai team locked 300K tokens worth $122K, 4.7% of all tokens."]);
});

test("the file of the past 90 days: real rows, the newest first", () => {
  const seed = JSON.parse(read("lib/hub/lockSeed.json"));
  assert.ok(seed.length >= 20, `${seed.length}`);
  for (const [b, when, n, w, tokens, tao] of seed) assert.ok(b > 9_000_000 && when > 1_780_000_000 && n > 0 && n < 200 && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(w) && tokens > 0 && tao >= L.LOCK_TAO);
  assert.deepEqual(seed.map((x) => x[0]), seed.map((x) => x[0]).sort((a, b) => b - a));
});

test("they are noted with the trades' blocks, shown to members only, and the free pages know nothing of them", () => {
  const trades = read("lib/hub/sources-trades.ts");
  assert.match(trades, /for \(const lock of locksIn\(events, codes\)\) seen\.push/, "no reading of their own");
  assert.match(trades, /if \(locks\.length\) fields\.push\(LOCKS, /, "written only when there is one");
  assert.match(read(`${W}whales/_components/tapeStore.ts`), /locksIn\(bytes, codes\)/, "and heard as its block comes");
  assert.ok(!existsSync(new URL(`../${W}api/hub/locks`, import.meta.url)), "they come with the page");
  assert.doesNotMatch(read(`${W}subnets/_views/SubnetOne.tsx`), /locks/i);
  assert.match(read(`${W}terminal/_components/News.tsx`), /if \(show === "all"\) for \(const x of locks\)/);
});
