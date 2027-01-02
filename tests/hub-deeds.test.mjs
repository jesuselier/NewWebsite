// Where to look for what a wallet did (lib/hub/deeds.ts, Dec 31, 2026): the notes our server takes while it reads the
// blocks, and what the member's browser makes of them. Run: npm test (Node 22.18+ strips types natively).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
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

const plain = (m) => [...m].map(([k, d]) => [k, Number(d.f.toFixed(6)), d.x, d.m]);

test("a block's events say of every wallet what it traded, how often it paid, and what its TAO did", () => {
  const everyone = () => true;
  assert.deepEqual(plain(D.deedsIn(block(added(0x51)), codes, everyone)), [[key(0x51), 0, 0, [[64, 100, 5]]]]);
  assert.deepEqual(plain(D.deedsIn(block(paid(0x52)), codes, everyone)), [[key(0x52), -0.001, 1, []]]);
  assert.deepEqual(plain(D.deedsIn(block(sent(0x53, 0x54, 2)), codes, everyone)), [[key(0x53), -2, 0, []], [key(0x54), 2, 0, []]]);
  // a purchase as the chain writes it: TAO to the pool, the stake, the fee
  assert.deepEqual(plain(D.deedsIn(block(sent(0x51, 0xaa, 5, 3), added(0x51, 3), paid(0x51, 3)), codes, (k) => k !== key(0xaa))), [[key(0x51), -5.001, 1, [[64, 100, 5]]]]);
  // dust is no deed, nor are the thousands of wallets that hold nothing; a trade counts whoever made it
  assert.equal(D.deedsIn(block(sent(0x53, 0x54, 0.0005)), codes, everyone).size, 0);
  assert.deepEqual(plain(D.deedsIn(block(added(0x51), sent(0x53, 0x54, 2)), codes, (k) => k === key(0x54))).map((x) => x[0]), [key(0x51), key(0x54)]);
  // whale watch as it was made before Dec 31, 2026 has no numbers for the last two: the trades are found all the same
  assert.deepEqual(plain(D.deedsIn(block(added(0x51), paid(0x52)), { pallet: 7, added: 2, removed: 3 }, everyone)), [[key(0x51), 0, 0, [[64, 100, 5]]]]);
});

const part = (deeds, times = []) => Object.assign(D.newPart(), { deeds: new Map(deeds), times: Array.from({ length: 12 }, (_, i) => times[i] ?? 0) });
test("notes are packed and read back the same, a trade in twelve bytes; a machine's are left out, and half a file says so", () => {
  const buy = { f: -5.0002, x: 1, m: [[64, 100, 5]] };
  const all = part([[0xf0000001, new Map([[1_199, buy], [0, { f: 12.5, x: 0, m: [] }]])], [5, new Map([[200, { f: -3, x: 2, m: [[0, 3, 0], [4, 1, 0], [8, 2, 0.5], [9, -2, 0.25]] }]])]], [1_798_700_000]);
  const packed = D.packPart(all);
  const back = D.unpackPart(packed);
  assert.deepEqual(back.times, all.times);
  assert.deepEqual([...back.deeds].map(([k, m]) => [k, [...m]]), [[5, [[200, { f: -3, x: 2, m: [[0, 3, 0], [4, 1, 0], [8, 2, 0.5], [9, -2, 0.25]] }]]], [0xf0000001, [[0, { f: 12.5, x: 0, m: [] }], [1_199, { ...buy, f: -5 }]]]]);
  assert.equal(D.packPart(part([[7, new Map([[1, buy], [2, buy]])]])).length - D.packPart(part([[7, new Map([[1, buy]])]])).length, 12);
  // one wallet out of it
  assert.deepEqual([...D.unpackPart(packed, 5).deeds.keys()], [5]);
  assert.throws(() => D.unpackPart(packed.slice(0, -1)));
  const many = (n) => new Map(Array.from({ length: n }, (_, i) => [i, buy]));
  assert.equal(D.unpackPart(D.packPart(part([[9, many(61)], [10, many(60)]]))).deeds.get(9), null);
  assert.equal(D.unpackPart(D.packPart(part([[9, many(61)], [10, many(60)]]))).deeds.get(10).size, 60);
  // one that was a machine when the first half was read stays one
  const half = D.unpackPart(D.packPart(part([[9, many(61)]])));
  D.addDeed(half, 9, 700, buy);
  assert.equal(half.deeds.get(9), null);
  assert.equal(D.DEED_DAY % D.DEED_PART, 0);
});

test("a day's notes say the same of everybody on the way to the browser, in two thirds of the bytes; a list too", () => {
  const buy = { f: -5.0002, x: 1, m: [[64, 100, 5]] };
  const many = Array.from({ length: 300 }, (_, i) => [i % 129, 1 + i, 0.25]);
  const machine = new Map(Array.from({ length: 61 }, (_, i) => [i, buy]));
  const one = part([[5, new Map([[200, { f: -3, x: 2, m: [[0, 3, 0], [4, 1, 0], [8, 2, 0.5], [9, -2, 0.25]] }]])], [9, machine], [0xf0000001, new Map([[0, { f: 12.5, x: 0, m: [] }], [1_199, buy]])]], [1_798_700_000, 1_798_701_200]);
  const two = part([[5, new Map([[3, { f: 1, x: 3, m: many.slice(0, 14) }], [4, { f: 7, x: 0, m: many.slice(0, 15) }], [5, { f: 7, x: 0, m: many }]])], [9, new Map([[7, buy]])], [77, new Map([[1, buy]])]], [0, 1_798_760_000]);
  // the second part of the day is missing, and so are some blocks of the third
  const day = D.packDay([[140 * 7200 + 2400, 140 * 7200 + 3000], [140 * 7200, 140 * 7200 + 1199]], [[840, D.packPart(one)], [842, D.packPart(two)]]);
  const wire = D.wireDay(day);
  for (const k of [5, 9, 77, 0xf0000001, 1, 78, 0xffffffff]) assert.deepStrictEqual(D.ownOf(wire, k), D.ownOf(day, k), String(k));
  assert.deepEqual([D.ownOf(wire, 5).deeds.size, D.ownOf(wire, 5).deeds.get(140 * 7200 + 2405).m.length, D.ownOf(wire, 9).told], [4, 255, [[140 * 7200 + 2400, 140 * 7200 + 3000]]]);
  assert.throws(() => D.ownOf(wire.slice(0, -1), 5));
  assert.deepStrictEqual(D.ownOf(D.wireDay(D.packDay([], [])), 5), D.NO_NOTES);
  // a real one, of everybody in it
  const real = new Uint8Array(readFileSync(new URL("data/deeds/1350.bin", root)));
  const packed = D.wireDay(real);
  const keys = [...new Set(D.partsOf(real).parts.flatMap(([, b]) => [...D.unpackPart(b).deeds.keys()]))];
  for (const k of keys.filter((_, i) => i % 40 === 0)) assert.deepStrictEqual(D.ownOf(packed, k), D.ownOf(real, k));
  assert.ok(gzipSync(packed, { level: 9 }).length < 0.68 * real.length);
  const list = D.packList([[1, 5, 70_000, 0xffffff], null, [5], ...Array.from({ length: 29 }, (_, i) => [5, i * 997])]);
  assert.deepStrictEqual(D.unwireList(D.wireList(list)), list);
  assert.deepStrictEqual(D.unwireList(D.wireList(D.packList([]))), D.packList([]));
  assert.throws(() => D.unwireList(D.wireList(list).slice(0, -1)));
});

test("four hours of notes never outgrow what is planned for them: when everybody trades, the busiest are left to the chain", () => {
  const deed = { f: -5, x: 1, m: [[64, 100, 5]] };
  const often = (n) => new Map(Array.from({ length: n }, (_, j) => [j, deed]));
  const busy = part(Array.from({ length: 6_000 }, (_, i) => [i, often(i % 40 === 0 ? 20 + (i % 30) : 1)]));
  const b = D.packPart(busy);
  assert.ok(D.packPart(busy, Infinity).length > 150_000 && b.length <= 150_000 && b.length > 140_000);
  const back = D.unpackPart(b).deeds;
  assert.equal(back.get(1).size, 1);
  const left = [...back].filter(([, m]) => m === null).map(([k]) => busy.deeds.get(k).size);
  const told = [...back].filter(([, m]) => m).map(([k]) => busy.deeds.get(k).size);
  assert.ok(left.length > 0 && Math.min(...left) >= Math.max(...told), "the busiest");
  // ninety days of them, as the store keeps them
  assert.ok((D.DEED_DAYS * D.DAY_PARTS * 150_000 * 4) / 3 < 110e6);
});

test("a day is handed out whole or in pieces, and says which blocks it knows of", () => {
  const buy = { f: -5, x: 1, m: [[64, 100, 5]] };
  const p1 = D.packPart(part([[5, new Map([[250, buy]])]], [1_000, 2_200, 3_400, 4_600]));
  const p2 = D.packPart(part([[5, new Map([[1, buy]])], [6, new Map(Array.from({ length: 61 }, (_, i) => [i, buy]))]]));
  const day = D.packDay([[7_200, 9_599]], [[6, p1], [7, p2]]);
  const own = D.ownOf(day, 5);
  assert.deepEqual([...own.deeds.keys()], [7_450, 8_401]);
  assert.equal(own.deeds.get(7_450).t, (3_400 + 50 * 12) * 1_000, "between the two times around it");
  assert.equal(own.deeds.get(8_401).t, 0, "nobody knows");
  assert.deepEqual(own.told, [[7_200, 9_599]]);
  // a machine's four hours are not told
  assert.deepEqual(D.ownOf(day, 6).told, [[7_200, 8_399]]);
  assert.deepEqual(D.ownOf(day, 77), { deeds: new Map(), told: [[7_200, 9_599]] });
  assert.deepEqual(D.joinOwn([own, D.ownOf(D.packDay([[9_600, 14_399]], []), 5), D.NO_NOTES]).told, [[7_200, 14_399]]);
});

test("where the notes lead from one known block to the next, both sides of each deed are known without asking", () => {
  const buy = { f: -5, x: 1, m: [[64, 100, 5]] };
  const got = { f: 0, x: 0, m: [[8, 7, 0]] };
  const notes = new Map([[2_000, buy], [5_000, got], [8_000, { f: 2, x: 0, m: [] }]]);
  const line = [[1_000, 5, 10], [9_000, 6, 6.9998]];
  const told = W.toldLooks(line, 1_000, notes);
  assert.deepEqual(told.map(([b, x, f]) => [b, x, Number(f.toFixed(3))]), [[1_999, 5, 10], [2_000, 6, 5], [4_999, 6, 5], [5_000, 6, 5], [7_999, 6, 5], [8_000, 6, 7]]);
  // nothing is left to ask
  const k = W.withRead({ looks: line, fulls: [], acts: [] }, told, [], [...notes].map(([b, d]) => ({ b, m: d.m })));
  assert.deepEqual([W.nextLooks(W.lineOf(k), 1_000), W.nextActs(k, 1_000), W.openDays(W.lineOf(k), 1_000, 7_200)], [[], [], []]);
  // one more signature, or half a TAO, that the notes don't have: the stretch is looked into as ever
  assert.deepEqual(W.toldLooks([[1_000, 5, 10], [9_000, 7, 7]], 1_000, notes), []);
  assert.deepEqual(W.toldLooks([[1_000, 5, 10], [9_000, 6, 7.5]], 1_000, notes), []);
  assert.ok(W.nextLooks([[1_000, 5, 10], [9_000, 7, 7]], 1_000).length > 0);
  // and once a block on the way is known, the half that is whole is done
  assert.deepEqual(W.toldLooks([[1_000, 5, 10], [6_000, 6, 5], [9_000, 7, 7]], 1_000, notes).map((l) => l[0]), [1_999, 2_000, 4_999, 5_000]);
  // more than three in one block are counted by what is missing, if it is one block's
  assert.deepEqual(W.toldLooks([[1, 5, 10], [100, 12, 10]], 0, new Map([[50, { f: 0, x: 3, m: [] }]])), [[49, 5, 10], [50, 12, 10]]);
  assert.deepEqual(W.toldLooks([[1, 5, 10], [100, 13, 10]], 0, new Map([[50, { f: 0, x: 3, m: [] }], [60, { f: 0, x: 3, m: [] }]])), []);
  // two in a row share the block between them
  assert.deepEqual(W.toldLooks([[1, 5, 10], [100, 7, 10]], 0, new Map([[50, { f: 0, x: 1, m: [] }], [51, { f: 0, x: 1, m: [] }]])), [[49, 5, 10], [50, 6, 10], [51, 7, 10]]);
  // the days whose notes are of use: those with something in them that is not known to its block
  assert.deepEqual(W.openDays([[1_000, 5, 10], [8_000, 6, 7]], 1_000, 7_200), [1, 0]);
  assert.deepEqual(W.openDays([[1_000, 5, 1], [30_000, 5, 1], [30_100, 6, 1]], 1_000, 7_200), [4]);
  // a longer stretch says nothing about which day: a look at the end of each of its days does, or of each of its weeks first
  const far = [[7_199, 5, 1], [35_999, 6, 1], [40_000, 6, 1]];
  assert.deepEqual(W.openDays(far, 0, 7_200), []);
  assert.deepEqual(W.daysIn(far, 0, 0, 7_200), [14_399, 21_599, 28_799]);
  assert.deepEqual(W.daysIn(far, 0, 14_400, 7_200), [21_599, 28_799], "not before the notes begin");
  assert.deepEqual(W.daysIn([[7_199, 5, 1], [14_399, 6, 1], [35_999, 6, 1]], 0, 0, 7_200), [], "a day long, or nothing happened in it");
  assert.deepEqual(W.daysIn([[7_199, 5, 1], [7_199 + 60 * 7_200, 6, 1]], 0, 0, 7_200).length, 8);
  // from the end of one day to the end of the next is one day's notes, not two
  assert.deepEqual(W.openDays([[7_199, 5, 1], [14_399, 6, 1]], 0, 7_200), [1]);
  // a stretch somebody may still say something of is left alone
  assert.deepEqual(W.nextLooks(line, 1_000, true, new Set(), () => true), []);
  // a range starts at its own block, at every day since the notes begin, and before those as ever
  assert.deepEqual(W.gridOf([[30_000, 5, 1]], 5_000, 10_000, 7_200), [5_000, 8_192, 9_999, 14_399, 21_599, 28_799]);
  assert.deepEqual(W.gridOf([[30_000, 5, 1]], 15_000, 10_000, 7_200), [15_000, 21_599, 28_799]);
});

test("a list says on which of 32 days a wallet did something, and which of them were read to their end", () => {
  const day = (keys) => D.packDay([[7_200, 14_399]], [[6, D.packPart(part(keys.map((k) => [k, new Map([[1, { f: -5, x: 1, m: [[64, 100, 5]] }]])])))]]);
  const [a, b] = [0x51112233, 0xfe000001];
  assert.deepEqual(D.listOfDay(day([a, b])).sort((x, y) => x - y), [0x511122, 0xfe0000]);
  const list = D.packList([null, D.listOfDay(day([a, b])), D.listOfDay(day([b])), ...Array(28).fill([]), D.listOfDay(day([b]))]);
  assert.equal(list.length, 4 + 2 * 7);
  const whole = Array.from({ length: 31 }, (_, i) => i + 1);
  assert.deepEqual(D.listedIn(list, a), { did: [1], whole });
  assert.deepEqual(D.listedIn(list, b), { did: [1, 2, 31], whole });
  assert.deepEqual(D.listedIn(list, 0x00000000), { did: [], whole });
  assert.throws(() => D.listedIn(list.slice(0, -1), a));
  // thousands of them, each found
  const many = Array.from({ length: 5_000 }, (_, i) => (i * 857_993 + 11) >>> 0);
  const all = D.packList([many.map((k) => k >>> 8)]);
  assert.ok(many.every((k) => D.listedIn(all, k).did.length === 1));
});

test("with the lists nothing is asked for but the days a wallet did something on, and the end of each day only where the notes don't lead over", () => {
  const per = 7_200;
  const days = (from, n) => new Set(Array.from({ length: n }, (_, i) => from + i));
  const know = { whole: days(100, 30), did: new Set([105, 112, 129]), asked: new Set(), deeds: new Map(), recent: 7, pending: false, listing: false };
  const [from, newest] = [100 * per + 64, 130 * per + 500];
  const line = [[newest, 9, 1]];
  const plan = (l, more = {}) => W.daysToRead(l, from, 100, 130, per, { ...know, ...more });
  assert.ok(W.longIn(line, from, 100 * per, per));
  // while the lists are on their way: the start of the range
  assert.deepEqual(plan(line, { listing: true }), { notes: [], looks: [from] });
  // and with them: today, which nobody has read to its end, and the days it is in
  assert.deepEqual(plan(line), { notes: [130, 129, 112, 105], looks: [from] });
  // no lists: the past days, and the end of each day before them, as ever
  const none = plan(line, { whole: new Set(), did: new Set() });
  assert.deepEqual(none.notes, [130, 129, 128, 127, 126, 125, 124]);
  assert.deepEqual([none.looks[0], none.looks.at(-1), none.looks.length], [from, 124 * per - 1, 25]);
  // the start is known and nothing happened since: nothing to ask
  assert.deepEqual(plan([[from, 9, 1], ...line]), { notes: [], looks: [] });
  // something did: once all notes are in and it is still not known when, every day is looked at
  const began = [[from, 5, 1], ...line];
  assert.deepEqual(plan(began, { asked: new Set([129]) }), { notes: [130, 112, 105], looks: [] });
  assert.deepEqual(plan(began, { asked: new Set([130, 129, 112, 105]), pending: true }), { notes: [], looks: [] });
  assert.equal(plan(began, { asked: new Set([130, 129, 112, 105]) }).looks.length, 4, "of a month, each week first");
  // only where it is not known: what came before the last visit is
  assert.deepEqual(plan([[from, 9, 1], [128 * per, 9, 1], [newest, 10, 1]]).notes, [130, 129]);
  // one that did more than is ever shown is not read to its beginning
  assert.deepEqual(plan(line, { deeds: new Map(Array.from({ length: W.MOST_DEEDS }, (_, i) => [i, {}])) }).notes, []);
  // a day no list knows, with a change on it that is no longer than a day: its notes as ever
  assert.deepEqual(plan([[from, 5, 1], [110 * per - 1, 5, 1], [111 * per - 1, 6, 1], [newest, 6, 1]], { whole: new Set(), did: new Set() }).notes, [110]);
});

test("no address is ever sent for the notes, nor a part of one: a day is all that is asked", () => {
  const src = read("app/(swarm)/swarm/_member/deedNotes.ts");
  assert.deepEqual([...src.matchAll(/fetch\(`([^`]+)`/g)].map((m) => m[1]), ["/swarm/api/hub/deeds/${Z}${day}"]);
  assert.match(src, /const Z = typeof DecompressionStream === "undefined" \? "" : "z";/);
  assert.match(src, /if \(!Number\.isInteger\(day\)\) return Promise\.resolve\(null\);/);
  const past = read("app/(swarm)/swarm/portfolio/_components/past.ts");
  assert.deepEqual([...past.matchAll(/day(?:Notes|List)\(([^)]*)\)/g)].map((m) => m[1]), ["d, newest", "n", "today, b", "n"]);
  assert.match(src, /if \(!Number\.isInteger\(n\)\) return Promise\.resolve\(null\);/);
  assert.match(src, /const got = ask\(`w\$\{n\}`\)\.then\(/);
  const route = read("app/(swarm)/swarm/api/hub/deeds/[day]/route.ts");
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.doesNotMatch(route, /searchParams|public|s-maxage/);
  assert.ok(read("lib/hub/sources-deeds.ts").startsWith('import "server-only";'));
  // an answer says how far back there are any: a first visit asked for 75 days that weren't noted yet (Dec 31, 2026)
  assert.match(route, /const since = notedSince\(\);\s*const head = since === null \? HEAD : \{ \.\.\.HEAD, "X-Since": String\(since\) \};/);
  // the first visit's example needs its week and nothing before it: it used up the visitor's own allowance at the archive
  assert.match(past, /for \(const days of !deep \? \[want\.days\] : want\.shallow \? \[\] : \[want\.days, /);
  assert.match(past, /const some = daysToRead\(line, from, first, today, DEED_DAY, about\);\s*const marks = \[\.\.\.some\.looks, /);
  assert.match(src, /const got = day > today - NEAR \? ask\(day\) : dayNotes\(today, newest\)\.then\(\(\) => \(since < Infinity && day < since \? null : ask\(day\)\)\);/);
});

test("the notes are taken from the blocks the trades are read from, and those before them only with time to spare", () => {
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
