// Where to look for what a wallet did (lib/hub/deeds.ts, Dec 31, 2026): the notes our server takes while it reads the
// blocks, and what the member's browser makes of them. Run: npm test (Node 22.18+ strips types natively).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as D from "../lib/hub/deeds.ts";
import * as W from "../lib/hub/walletBook.ts";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const codes = { pallet: 7, added: 2, removed: 3, paid: [6, 0], sent: [5, 2] };
const raw = (k) => [k, 0x11, 0x22, 0x33, ...Array(28).fill(k)];
const key = (k) => D.deedKey(raw(k).map((x) => x.toString(16).padStart(2, "0")).join(""));
const u = (x, n) => Array.from({ length: n }, (_, i) => Math.floor(x / 256 ** i) % 256);
const at = (i) => [0, ...u(i, 4)];
const TOPICS = [0];
const added = (w, i = 1) => [...at(i), 7, 2, ...raw(w), ...raw(0xee), ...u(5e9, 8), ...u(100e9, 8), ...u(64, 2), ...u(1e6, 8), ...TOPICS];
const paid = (w, i = 1) => [...at(i), 6, 0, ...raw(w), ...u(1e6, 8), ...u(0, 8), ...TOPICS];
const sent = (a, b, tao, i = 1) => [...at(i), 5, 2, ...raw(a), ...raw(b), ...u(tao * 1e9, 8), ...TOPICS];
const block = (...events) => new Uint8Array([events.length * 4, ...events.flat()]);

test("a block's events name every wallet that did something: who traded, and of the others those that hold something", () => {
  const everyone = () => true;
  assert.deepEqual([...D.deedsIn(block(added(0x51)), codes, everyone)], [[key(0x51), true]]);
  assert.deepEqual([...D.deedsIn(block(paid(0x52)), codes, everyone)], [[key(0x52), false]]);
  assert.deepEqual([...D.deedsIn(block(sent(0x53, 0x54, 2)), codes, everyone)], [[key(0x53), false], [key(0x54), false]]);
  // who trades pays for it in the same block: one deed, and it is the trade
  assert.deepEqual([...D.deedsIn(block(added(0x51, 3), paid(0x51, 3)), codes, everyone)], [[key(0x51), true]]);
  // dust is no deed, nor are the thousands of wallets that hold nothing; a trade counts whoever made it
  assert.equal(D.deedsIn(block(sent(0x53, 0x54, 0.0005)), codes, everyone).size, 0);
  assert.deepEqual([...D.deedsIn(block(added(0x51), sent(0x53, 0x54, 2)), codes, (k) => k === key(0x54))], [[key(0x51), true], [key(0x54), false]]);
  // whale watch as it was made before Dec 31, 2026 has no numbers for the last two: the trades are found all the same
  assert.deepEqual([...D.deedsIn(block(added(0x51), paid(0x52)), { pallet: 7, added: 2, removed: 3 }, everyone)], [[key(0x51), true]]);
});

test("a day's notes are packed and read back the same; a machine's are left out, and half a file says so", () => {
  const all = new Map([[0xf0000001, new Map([[7_199, true], [0, false]])], [5, new Map([[1_200, true]])]]);
  const packed = D.packDeeds(all);
  assert.equal(packed.length, 6 + 4 + 6 + 2);
  assert.deepEqual([...D.unpackDeeds(packed)].sort((a, b) => a[0] - b[0]).map(([k, m]) => [k, [...m]]), [[5, [[1_200, true]]], [0xf0000001, [[0, false], [7_199, true]]]]);
  // one wallet out of it, with its blocks' own numbers
  const mine = D.unpackDeeds(packed, 1_366 * D.DEED_DAY, new Set([5]));
  assert.deepEqual([...mine].map(([k, m]) => [k, [...m]]), [[5, [[1_366 * 7_200 + 1_200, true]]]]);
  assert.throws(() => D.unpackDeeds(packed.slice(0, -1)));
  const machine = new Map([[9, new Map(Array.from({ length: 61 }, (_, i) => [i, true]))]]);
  assert.equal(D.packDeeds(machine).length, 0);
  assert.ok(D.packDeeds(machine, Infinity).length > 0);
  // the parts of a day follow each other, and one block is one deed however often it was read
  const day = D.unpackDeeds(D.packDeeds(new Map([[5, new Map([[3, false]])]])), 1_200, undefined, D.unpackDeeds(D.packDeeds(new Map([[5, new Map([[3, false]])]]))));
  assert.deepEqual([...day.get(5)], [[3, false], [1_203, false]]);
  D.addDeeds(day, 5, 3, true);
  D.addDeeds(day, 5, 3, false);
  assert.equal(day.get(5).get(3), true);
  assert.equal(D.DEED_DAY % D.DEED_PART, 0);
  assert.ok(D.DEED_DAY <= 0x8000, "a place and its mark fit in two bytes");
});

test("a whale's deeds: the newest first, each once, and none older than the month", () => {
  const got = D.mergeActs([[100, [[4, 1, 2]]], [90, []]], [[110, []], [100, [[4, 1, 2]]], [20, []]], 50);
  assert.deepEqual(got.map((x) => x[0]), [110, 100, 90]);
  assert.equal(D.mergeActs([], Array.from({ length: 900 }, (_, i) => [i, []]), 0).length, D.WHALE_ACTS);
  assert.equal(D.WHALE_ACTS, W.MOST_DEEDS, "no more than are looked for");
  assert.deepEqual([D.lotOf("a1b2"), D.LOTS.length], ["a", 16]);
});

test("with notes a deed is asked for by its two sides, not closed in on; without them, or where they say nothing, as before", () => {
  const line = [[1_000, 5, 1], [9_000, 7, 1]];
  const hints = new Map([[2_000, true], [8_000, false], [12_000, true]]);
  assert.deepEqual(W.hintLooks(line, 1_000, hints), [8_000, 7_999, 2_000, 1_999], "not beyond what is known of the wallet's present");
  assert.deepEqual(W.hintLooks(line, 5_000, hints), [8_000, 7_999]);
  assert.deepEqual(W.hintLooks(line, 1_000, new Map()), []);
  // one trip later both are known to their block, and nothing is left to ask
  const known = [[1_000, 5, 1], [1_999, 5, 1], [2_000, 6, 1], [7_999, 6, 1], [8_000, 7, 1], [9_000, 7, 1]];
  assert.deepEqual([W.hintLooks(known, 1_000, hints), W.nextLooks(known, 1_000)], [[], []]);
  // a deed the notes don't have is looked for in what is left
  const more = W.nextLooks([...known.slice(0, 3), [7_999, 7, 1], [8_000, 8, 1], [9_000, 8, 1]], 1_000);
  assert.ok(more.length > 0 && more.every((b) => b > 2_000 && b < 7_999));
  // a trade's events are read before its sides are known, those of another deed after
  const book = { looks: line, fulls: [], acts: [] };
  assert.deepEqual(W.nextActs(book, 1_000, hints), [2_000]);
  assert.deepEqual(W.nextActs(book, 1_000), []);
  assert.deepEqual(W.nextActs({ ...book, acts: [{ b: 2_000, m: [] }] }, 1_000, hints), []);
  // a stretch somebody may still say something of is left alone
  assert.deepEqual(W.nextLooks(line, 1_000, true, new Set(), () => true), []);
  assert.ok(W.nextLooks(line, 1_000).length > 0);
  // the days whose notes are of use: those with something in them that is not known to its block
  assert.deepEqual(W.openDays(line, 1_000, 7_200), [1, 0]);
  assert.deepEqual(W.openDays(known, 1_000, 7_200), []);
  assert.deepEqual(W.openDays([[1_000, 5, 1], [30_000, 5, 1], [30_100, 6, 1]], 1_000, 7_200), [4]);
});

test("no address is ever sent for the notes: a day, or a sixteenth of the whales, is all that is asked", () => {
  const src = read("app/(swarm)/swarm/_member/deedNotes.ts");
  assert.deepEqual([...src.matchAll(/fetch\(`([^`]+)`/g)].map((m) => m[1]), ["/swarm/api/hub/deeds/${day}", "/swarm/api/hub/deeds/whales/${lot}"]);
  assert.match(src, /if \(!Number\.isInteger\(day\)\) return Promise\.resolve\(null\);/);
  assert.match(src, /if \(!LOTS\.includes\(lot\)\) return \{\};/);
  const past = read("app/(swarm)/swarm/portfolio/_components/past.ts");
  // the first letter of a wallet's bytes is asked only of those our server listed itself
  assert.equal((past.match(/lotNotes\(/g) ?? []).length, 1);
  assert.equal((past.match(/readLot\(w[,)]/g) ?? []).length, 2);
  for (const l of past.split("\n").filter((x) => /readLot\(w[,)]/.test(x))) assert.match(l, /want\.ours/);
  assert.match(read("app/(swarm)/swarm/portfolio/_components/useBags.ts"), /theirs && view\.ours\)/, "never of the member's own");
  assert.match(read("app/(swarm)/swarm/whales/_components/useWhale.ts"), /const ours = listed !== undefined \|\| full\.who\[w\] !== undefined;/);
  for (const f of ["deeds/[day]", "deeds/whales/[lot]"]) {
    const route = read(`app/(swarm)/swarm/api/hub/${f}/route.ts`);
    assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
    assert.doesNotMatch(route, /searchParams|public|s-maxage/);
  }
  assert.ok(read("lib/hub/sources-deeds.ts").startsWith('import "server-only";'));
});

test("the notes are taken from the blocks the trades are read from, and the month before them only with time to spare", () => {
  const src = read("lib/hub/sources-trades.ts");
  assert.match(src, /state = await readPart\(rpc, hole, state, codes, notes\?\.notes\(\) \?\? null, until, parts === Infinity \? RESTS_MS : ONCE\);/);
  assert.match(src, /parts === Infinity && until - Date\.now\(\) > OLD_MS \? notes\?\.hole\(head, OLD\) : null/);
  // a refusal costs a round only what was refused: what was read of it is written down (Dec 31, 2026: live, no round got to its end)
  assert.match(src, /if \(why\) \{\s*went\.why = why\.message;\s*break;\s*\}\s*least = from;/);
  assert.match(src, /if \(least > older\[1\]\) return;\s*await mine\.save\(least, older\[1\]\);/);
  // a failure of theirs costs the trades nothing
  assert.match(src, /await notes\?\.save\(from, to\)\.catch\(/);
  assert.match(src, /const taking = clerk\(codes\)\.catch\(/);
  // nor does somebody who waits for the trades wait for the list the notes need: on the Terminal that was up to 25 s
  assert.match(src, /parts === Infinity \? taking : within\(LIST_MS, taking, null\)/);
  assert.ok(Number(/const LIST_MS = ([\d_]+);/.exec(src)[1].replace("_", "")) <= 2_000);
});
