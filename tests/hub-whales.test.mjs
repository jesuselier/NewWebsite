// Whale watch (Dec 28, 2026; Jesus: "Top whale wallets that are moving or I might want to track", "I'd say at least 100k",
// "I say discord"): what counts as a move, who is a team, what Discord is told, and that the numbers stay with members.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addressFrom, rawFrom } from "../lib/hub/ss58.ts";
import { addressStart, bytesOfHex, mergeTrades, rawOfAddress, tapeFlow, actOf, tradesOf } from "../lib/hub/tape.ts";
import { topRows, walletRows } from "../lib/hub/subnetWallets.ts";
import { groupSizes, linksOf, oneOf } from "../lib/hub/walletLinks.ts";
import { EXCHANGE_WALLETS, KNOWN, LIKELY_TEAM } from "../lib/hub/whaleNames.ts";
import * as W3 from "../lib/hub/walletBook.ts";
import * as B from "../lib/hub/whaleBooks.ts";
import * as W from "../lib/hub/whales.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const fixture = (f) => JSON.parse(gunzipSync(readFileSync(new URL(`fixtures/hub/${f}`, import.meta.url))));
const wallet = (c) => c.repeat(32);
const stakes = (o) => new Map(Object.entries(o).map(([w, m]) => [wallet(w), new Map(Object.entries(m).map(([n, x]) => [Number(n), x]))]));
const price = new Map([[0, 1], [5, 0.1], [7, 0.02]]);

// ---------- reading the chain

const compact = (x) => {
  const v = BigInt(x);
  if (v < 64n) return [Number(v) << 2];
  if (v < 16384n) return [((Number(v) << 2) | 1) & 255, Number(v) >> 6];
  if (v < 1n << 30n) return [0, 1, 2, 3].map((i) => Number((((v << 2n) | 2n) >> BigInt(8 * i)) & 255n));
  const b = [];
  for (let y = v; y > 0n; y >>= 8n) b.push(Number(y & 255n));
  while (b.length < 4) b.push(0);
  return [((b.length - 4) << 2) | 3, ...b];
};
const bytes = (c) => Array(32).fill(c.charCodeAt(0));
const delegates = (list) => Uint8Array.from([
  ...compact(list.length),
  ...list.flatMap((stakers) => [
    ...bytes("v"), ...compact(11_796),
    ...compact(stakers.length), ...stakers.flatMap(([w, held]) => [...bytes(w), ...compact(held.length), ...held.flatMap(([n, rao]) => [...compact(n), ...compact(rao)])]),
    ...bytes("o"), ...compact(2), ...compact(5), ...compact(300), ...compact(1), ...compact(7), ...compact(0), ...compact(123_456_789),
  ]),
]);

test("the stakes are folded wallet by wallet, whatever validator they are with, in every size of number the chain writes", () => {
  const blob = delegates([[["a", [[0, 5_000_000_000], [5, 63]]], ["b", [[300, 12_345_678_901_234_567n]]]], [["a", [[5, 1_000_000_000], [7, 16_383]]]]]);
  const by = W.foldStakes(blob);
  assert.deepEqual([...by.keys()], [wallet("a"), wallet("b")]);
  assert.deepEqual([...by.get(wallet("a"))], [[0, 5], [5, 1.000000063], [7, 0.000016383]]);
  assert.ok(Math.abs(by.get(wallet("b")).get(300) - 12_345_678.901234567) < 1e-6);
  // one byte more or less is another layout, and never half an answer
  assert.throws(() => W.foldStakes(blob.subarray(0, blob.length - 1)));
  assert.throws(() => W.foldStakes(Uint8Array.from([...blob, 0])));
});

test("an address and its bytes, both ways, the same as the tape's own", () => {
  for (const a of [...EXCHANGE_WALLETS.slice(0, 12), ...Object.keys(KNOWN), ...Object.keys(LIKELY_TEAM)]) {
    const raw = rawFrom(a);
    assert.equal(raw.length, 32);
    assert.equal(addressFrom(raw), a, a);
    const hex = Buffer.from(raw, "latin1").toString("hex");
    assert.equal(rawOfAddress(a), hex);
    assert.equal(addressStart(hex), a.slice(0, 6));
  }
});

test("the live tape: four real blocks' trades, found without the metadata", () => {
  const { codes, fx, moved: still } = fixture("whale-tape-2026-12-29.json.gz");
  for (const { block, raw, want } of fx) {
    const got = tradesOf(bytesOfHex(raw), codes, block, 1);
    assert.deepEqual(got.map((t) => [t.n, t.buy]), want.map((w) => [w[0], w[1]]), `block ${block}`);
    for (const t of got) assert.ok(t.tao > 0 && t.tao < 21e6 && /^[0-9a-f]{64}$/.test(t.w) && t.block === block);
    assert.equal(new Set(got.map((t) => t.id)).size, got.length, "every trade its own id");
  }
  // three more in which tokens only went to another wallet or validator: until Dec 29, 2026 they were six "trades"
  for (const { block, raw } of still) assert.deepEqual(tradesOf(bytesOfHex(raw), codes, block, 1), [], `block ${block}`);
  assert.deepEqual(tradesOf(Uint8Array.from([0]), codes, 1, 1), []);
  // a swap is a sale and a purchase, each once: the chain's third event says the same again and was counted until Dec 29, 2026
  const [w, v] = ["11".repeat(32), "22".repeat(32)];
  const le = (x, n) => Array.from({ length: n }, (_, i) => Math.floor(x / 256 ** i) % 256).map((b) => b.toString(16).padStart(2, "0")).join("");
  const phase = "000c000000";
  // the fee is taken on the sale's side alone
  const stake = (kind, n, fee = 0) => `${phase}07${kind}${w}${v}${le(5e9, 8)}${le(9e10, 8)}${le(n, 2)}${le(fee, 8)}00`;
  const both = `0x${stake("03", 66, 45e6)}${stake("02", 11)}${phase}075d${w}${v}${le(66, 2)}${le(11, 2)}${le(5e9, 8)}00${phase}0000`;
  assert.deepEqual(tradesOf(bytesOfHex(both), codes, 7, 1).map((t) => [t.n, t.buy, t.tao, t.w]), [[66, false, 5, w], [11, true, 5, w]]);
  // tokens that only went to another validator, or to another wallet, stand in the same two records without a fee: nobody
  // traded, and one in six of the "trades" were these until Dec 29, 2026
  const moved = `0x${stake("03", 66)}${stake("02", 66)}${phase}0000`;
  assert.deepEqual(tradesOf(bytesOfHex(moved), codes, 7, 1), []);
  // to the wallet itself it is nothing either: what went out came in
  assert.deepEqual(actOf(bytesOfHex(moved), codes, w, 0), []);
  // and a swap is what it says, the sale's fee with the tokens that went
  assert.deepEqual(actOf(bytesOfHex(both), codes, w, 0).map(([n, x, t]) => [n, Number(x.toFixed(3)), t]).sort((a, b) => a[0] - b[0]), [[11, 90, 5], [66, -90.045, 5]]);
});

test("the tape keeps the newest first, and a block heard twice once", () => {
  const t = (block, id, buy = true, tao = 1, ts = block) => ({ id, block, ts, w: "", n: 5, buy, tao });
  const kept = mergeTrades([t(2, "2-1"), t(1, "1-1")], [t(2, "2-9"), t(3, "3-1")], 2, 3);
  assert.deepEqual(kept.map((x) => x.id), ["3-1", "2-9", "1-1"]);
  const flow = tapeFlow([t(9, "a", true, 4), t(8, "b", false, 1), t(1, "c", true, 100)], 5);
  assert.deepEqual([flow.bought, flow.sold, flow.by.get(5)], [4, 1, 3]);
});

// ---------- what a move is

test("a move: subnet tokens added or sold; TAO is none, and tokens that only changed wallets are left out", () => {
  // Jesus, Dec 28, 2026: "A whale sending Tao isn't useful for whale tracker" / "Only subnets"
  const now = stakes({ a: { 5: 3000, 0: 9e6 }, b: { 5: 10_100, 7: 1 }, c: { 5: 0 }, d: { 5: 990 }, e: { 7: 1000 } });
  const then = stakes({ a: { 5: 1000 }, b: { 5: 5000 }, c: { 5: 5050 }, d: { 5: 1000 }, e: { 7: 9000 } });
  const moves = W.movesOf(now, then, price, 100);
  // c's 5,050 arrived at b: neither side; e sold 8,000 of subnet 7; a's staked TAO is no move
  assert.deepEqual(moves.map(([w, n, by]) => [w[0], n, by]), [["a", 5, 2000], ["e", 7, -8000]]);
  assert.deepEqual(moves.map(W.actOf), ["added", "sold"]);
  // the chain's own accounts are nobody's wallet
  const pool = `modl${"x".repeat(28)}`;
  assert.deepEqual(W.movesOf(new Map([[pool, new Map([[5, 1e6]])]]), new Map(), price, 100), []);
});

test("a move says how much of the bag went, and what one wallet sold is one line", () => {
  const held = { a: [[5, 0.4], [7, 0]], b: [[5, 28], [9, 50]], c: [[7, 1000]], d: [[5, 0.5], [9, 4000]] };
  const of = (w) => (held[w] ? { w, holds: held[w].map(([n, t]) => [n, t]) } : undefined);
  const moves = [["a", 5, -1000], ["a", 7, -500], ["b", 5, -72], ["c", 7, 1000], ["d", 5, -200], ["x", 5, -300]];
  const rows = W.moveRows(moves, of, () => 1);
  // a left two subnets and has nothing else: one line, everything; c had none of it before
  assert.deepEqual(rows.map((r) => [r.w, r.nets, Math.round(r.tao), r.up ? (r.fresh ? "new" : "added") : W.soldWords(r)]), [
    ["a", [5, 7], 1500, "Sold everything"],
    ["c", [7], 1000, "new"],
    ["x", [5], 300, "Sold"],
    ["d", [5], 200, "Sold all"],
    ["b", [5], 72, "Sold 72%"],
  ]);
  assert.equal(W.soldWords({ part: 0.004, out: false }), "Sold under 1%");
});

test("the whales are the wallets with the most in subnet tokens, an exchange or a bridge none of them", () => {
  const now = stakes({ a: { 0: 1e9 }, b: { 5: 100 }, c: { 5: 50, 7: 5000 }, x: { 5: 1e6 } });
  assert.deepEqual(W.topWhales(now, price, 2, (w) => w === wallet("x")).map((w) => w[0]), ["c", "b"]);
  const src = read("lib/hub/sources-whales.ts");
  assert.match(src, /EXCHANGE_WALLETS/);
  assert.ok(!/Account\b.*free|taoMoves|whaleSeed/.test(src), "no wallet's free TAO is read");
  // nor shown anywhere: whale watch, the terminal's tiles and Discord know two words
  assert.deepEqual(Object.values(W.ACT_WORDS), ["Added", "Sold"]);
  for (const f of ["WhaleWatch", "Moves", "WhaleList", "WhalePort", "Sheet", "bits"]) assert.ok(!/["'> ](?:Sent|Received|Staked TAO|Not staked)\b/.test(read(`app/(swarm)/swarm/whales/_components/${f}.tsx`)), f);
});

test("a group's change, a team's own tokens, and a day that is not known stays not known", () => {
  const now = stakes({ a: { 5: 900, 0: 5000 }, b: { 5: 2000 } });
  const then = stakes({ a: { 5: 1900 }, b: { 5: 1000 } });
  assert.deepEqual(W.groupOf([wallet("a"), wallet("b")], now, then, price), [290, 0]);
  assert.deepEqual(W.groupOf([wallet("a")], now, null, price), [90, null]);
  // tokens sent between a team's own wallets cancel out
  assert.deepEqual(W.teamMoves(new Map([[5, [wallet("a"), wallet("b")]], [7, [wallet("a")]]]), now, [then, null, stakes({})]), [[5, 2900, 0, null, null]]);
  const row = W.whaleRows([wallet("b")], now, [then, null, null], price, 1)[0];
  assert.deepEqual(row.holds, [[5, 2000, 1000, null, null, 1]]);
  const whale = { w: "", ...row };
  assert.equal(W.flowOf(whale, "1d", (n) => price.get(n)), 100);
  assert.equal(W.flowOf(whale, "7d", (n) => price.get(n)), null);
  assert.equal(W.totalOf(whale, (n) => price.get(n)), 200);
});

// ---------- the wallets a member starred

test("what a starred wallet has more or less of, from $1,000, in words that say how much of it", () => {
  const px = (n) => ({ 5: 0.1, 7: 0.02 })[n] ?? 0;
  const x = { w: "x", holds: [[5, 1000, 1000, 100, null, 1], [7, 0, -9000, 0, null, 0], [9, 50, 50, 50, 50, 0]] };
  const y = { w: "y", holds: [[5, 700, -300, -300, null, 2], [7, 30_000, 20_000, 3000, null, 1]] };
  const say = (span, min = 1) => W.shiftsOf([x, y], span, px, min).map((s) => [s.w, s.n, Math.round(s.tao), W.shiftWords(s)]);
  assert.deepEqual(say("1d"), [["y", 7, 400, "3x as much"], ["x", 7, -180, "Nothing left"], ["x", 5, 100, "New in this wallet"], ["y", 5, -30, "30% less"]]);
  assert.deepEqual(say("7d"), [["y", 7, 60, "11% more"], ["y", 5, -30, "30% less"], ["x", 5, 10, "11% more"]]);
  assert.deepEqual(say("1d", 150).length, 2, "not every crumb");
  assert.deepEqual(say("30d"), [], "a day that was not read is no change");
  assert.deepEqual([0.004, -0.004, 0.999, 30].map((part) => W.shiftWords({ tao: part, part, out: false })), ["Under 1% more", "Under 1% less", "100% more", "31x as much"]);
});

test("a wallet the list doesn't know the whole past of is read from the chain, by the member's browser, and only there", () => {
  const px = () => 1;
  const of = (now, ...by) => ({ w: "", holds: [[5, now, ...by, 1]] });
  assert.ok(W.pastKnown(of(9000, 10, 500, -4000), px));
  assert.ok(W.pastKnown(of(0, -9000, -9000, -9000), px), "sold everything");
  assert.ok(!W.pastKnown(of(9000, 10, 500, 8000), px), "too small a month ago: only its big holdings were kept");
  assert.ok(!W.pastKnown(of(9000, 10, null, 10), px));
  assert.match(read("lib/hub/sources-whales.ts"), /bigRows\(by, prices, KEEP_ROW, KEPT_WHOLE\)/);
  const w = "app/(swarm)/swarm/whales/_components/";
  const starred = read(`${w}starred.ts`);
  assert.match(starred, /useWallets\(ws\.filter\(\(w\) => !known\.has\(w\)\)\)/);
  assert.match(read(`${w}useLook.ts`), /await readOne\(w\);/, "one after the other");
  assert.ok(!/fetch\(|api\//.test(starred + read(`${w}StarredShifts.tsx`) + read("app/(swarm)/swarm/terminal/_components/WatchWallets.tsx")));
});

test("stars (Jesus, Dec 29, 2026): on every row of whale watch, a view of their own there, and the other side of the Terminal's watchlist", () => {
  const w = "app/(swarm)/swarm/whales/_components/", t = "app/(swarm)/swarm/terminal/_components/";
  assert.match(read(`${w}Moves.tsx`), /<Star w=\{r\.w\}/);
  assert.match(read(`${w}WhaleList.tsx`), /<Star w=\{w\}/);
  assert.match(read(`${w}WhaleWatch.tsx`), /\{ key: "worth", label: "Biggest" \},\n {2}\{ key: "added", label: "Adding" \},\n {2}\{ key: "sold", label: "Selling" \},\n {2}\{ key: "moves", label: "Moves" \},\n {2}\{ key: "locks", label: "Locks" \},\n {2}\{ key: "mine", label: "Starred" \},/);
  assert.match(read(`${t}Tiles.tsx`), /\{ key: "nets", label: "Subnets" \},\n {2}\{ key: "wallets", label: "Wallets" \},/);
  assert.match(read(`${t}WatchWallets.tsx`), /<Star w=\{w\}/);
  for (const f of ["Moves", "WhaleList", "WhaleWatch", "bits"]) assert.ok(!/Following|Follow \$/.test(read(`${w}${f}.tsx`)), f);
});

// ---------- the alerts

test("Discord hears of a move once from $100,000, and again only when it has doubled", () => {
  assert.equal(W.MOVE_USD, 100_000);
  const usd = 200;
  const m = (w, n, by) => [wallet(w), n, by];
  const first = [m("a", 5, 6000), m("b", 5, -4900), m("e", 0, 5000), m("f", 7, 25_500), m("g", 5, -5000)];
  const one = W.newAlerts(first, price, usd, {}, 1000, 10);
  assert.deepEqual(one.alerts.map((a) => [a.move[0][0], W.actOf(a.move), a.usd]), [["a", "added", 120_000], ["f", "added", 102_000], ["g", "sold", 100_000]]);
  assert.deepEqual(W.newAlerts(first, price, usd, one.told, 2000, 10).alerts, []);
  const grown = [m("a", 5, 11_900), m("g", 5, -10_000)];
  assert.deepEqual(W.newAlerts(grown, price, usd, one.told, 2000, 10).alerts.map((a) => a.move[0][0]), ["g"]);
  // sold after it added is news of its own
  assert.equal(W.newAlerts([m("a", 5, -6000)], price, usd, one.told, 2000, 10).alerts.length, 1);
  // nobody could look for seven hours: the same moves are no news after them (Dec 31, 2026: all of them were told again)
  const H = 3_600_000;
  assert.equal(W.newAlerts(first, price, usd, one.told, 1000 + 7 * H, 10).alerts.length, 0);
  assert.equal(W.newAlerts(first, price, usd, one.told, 1000 + 24 * H, 10).alerts.length, 3);
  // gone from the day's list for six hours of looking, it is forgotten
  const without = W.newAlerts([], price, usd, one.told, 1000 + 6 * H, 10);
  assert.equal(W.newAlerts(first, price, usd, without.told, 1000 + 6.2 * H, 10).alerts.length, 3);
  assert.equal(W.newAlerts(first, price, usd, {}, 1000, 2).alerts.length, 2, "never a flood");
  // Jesus, Jan 2, 2027: "set the limit higher for whale buys and sells on something like a lium, like 1000 TAO before giving noti's"
  assert.deepEqual([186_683, 181_879, 125_905, 97_404, 38_427, 20_661, 5_000, 0, undefined].map(W.whaleBar), [1000, 1000, 700, 500, 200, 100, 30, 0, 0]);
  assert.equal(W.whaleBar(2_000_000), 1000, "never more");
});

test("an alert's words: who, what, how much, a link; it can't ping anyone", () => {
  const a = (by, n = 5) => ({ key: "", usd: 1_234_000, move: ["5Hd2zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA6pg4N", n, by] });
  const url = "https://www.joinswarm.ai/whales";
  const team = { kind: "team", name: "Chutes", of: 64 };
  const say = (...x) => JSON.stringify(W.alertBody(...x));
  const sold = say(a(-10), undefined, "Lium", url);
  assert.ok(sold.includes("5Hd2z…6pg4N") && sold.includes("$1.23M") && sold.includes("Lium") && sold.includes(url));
  assert.match(sold, /sold/i);
  assert.ok(say(a(10), team, "Lium", url).includes("Chutes added $1.23M of Lium"));
  assert.match(sold, /"allowed_mentions":\{"parse":\[\]\}/);
  assert.ok(!/[–—]/.test(sold));
});

test("money is short, and a wallet reads as its two ends", () => {
  assert.deepEqual([940, 999.6, 357_400, 999_499, 999_500, 1_234_567, 12_345_678, 1.5e9].map(W.money), ["$940", "$1K", "$357K", "$999K", "$1.00M", "$1.23M", "$12.3M", "$1.50B"]);
  assert.equal(W.shortWallet("5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ"), "5GaTC…Dy3iJ");
});

// ---------- the names and the gate

test("names: every wallet once and its checksum right, an exchange never by name, a guess called one", () => {
  const all = [...EXCHANGE_WALLETS, ...Object.keys(KNOWN), ...Object.keys(LIKELY_TEAM)];
  assert.equal(new Set(all).size, all.length);
  for (const a of all) assert.equal(addressFrom(rawFrom(a)), a);
  assert.deepEqual([W.KIND_TAG.exchange, W.KIND_TAG.likely], ["Exchange", "Likely team"]);
  assert.ok(!/kraken|binance|coinbase|kucoin|mexc|gate\.io|bybit|bitget/i.test(read("lib/hub/whaleNames.ts")), "no exchange is named");
});

test("the biggest wallets' past comes with the site: out of the file as it went in, whole for everybody, for members only", () => {
  const book = {
    looks: [[9_000_000, 3, 1.123456789], [9_000_001, 4, 0.5]],
    fulls: [{ b: 4_920_360, t: 1_739_483_076_000, x: 0, f: 0, h: [] }, { b: 9_100_000, t: 1_789_000_008_000, x: 4, f: 0.5, h: [[0, 12.5], [64, 515_260.12], [120, 0.00012345]] }],
    acts: [{ b: 9_000_001, t: 1_788_000_000_000, m: [[64, 100.5, 0.623456], [0, -2, 0]] }, { b: 9_000_500, m: [] }],
  };
  const [a, b] = ["00ff10203040506070".slice(0, 16), "fe00000000000001"];
  const file = B.packBooks([[a, W3.NO_BOOK], [b, book]]);
  const near = (x, y) => assert.ok(Math.abs(x - y) <= Math.abs(y) * 1e-7, `${x} ${y}`);
  const got = B.bookOf(file, b);
  assert.deepEqual([got.looks, got.fulls.map((r) => [r.b, r.t, r.x, r.f, r.h.map((h) => h[0])]), got.acts.map((x) => [x.b, x.t, x.m.map((l) => l[0])])], [book.looks, book.fulls.map((r) => [r.b, r.t, r.x, r.f, r.h.map((h) => h[0])]), book.acts.map((x) => [x.b, x.t, x.m.map((l) => l[0])])]);
  got.fulls[1].h.forEach((h, i) => near(h[1], book.fulls[1].h[i][1]));
  got.acts[0].m.flat().forEach((x, i) => near(x, book.acts[0].m.flat()[i]));
  assert.deepEqual(B.bookOf(file, a), W3.NO_BOOK);
  assert.equal(B.bookOf(file, "00ff102030405061"), null);
  assert.throws(() => B.bookOf(file.slice(0, -1), b));
  // a file of another make, or none at all, is nobody's book: the wallet is read as ever
  assert.equal(B.bookOf(new Uint8Array(400).fill(7), b), null);
  assert.equal(B.bookOf(new Uint8Array(0), b), null);
  // the file that ships: every book in it can be read and told, and none is there twice
  const ships = new Uint8Array(gunzipSync(readFileSync(new URL("data/books/whales.bin.gz", root))));
  assert.ok(ships.length < 2_300_000, `${ships.length}`);
  const keys = new Set();
  for (let i = 0; i < new DataView(ships.buffer, ships.byteOffset, ships.length).getUint32(4); i++) {
    const key = Buffer.from(ships.slice(8 + i * 28, 16 + i * 28)).toString("hex");
    assert.ok(!keys.has(key));
    keys.add(key);
    const k = B.bookOf(ships, key);
    assert.ok(k.fulls.length && k.fulls.every((r, i) => r.b >= 4_920_360 && (!i || r.b > k.fulls[i - 1].b)), key);
    assert.equal(typeof W3.wholeStory(k, () => 0.01), "boolean");
  }
  assert.ok(keys.size >= 150);
  assert.ok(readFileSync(new URL("data/books/whales.bin.gz", root)).length < 5_500 * keys.size, "what a phone fetches: like stands with like in it");
  // which wallet somebody opens is not said: the file is asked for by one address, whole
  const ask = read("app/(swarm)/swarm/_member/whaleBooks.ts");
  assert.deepEqual([...ask.matchAll(/fetch\(([^,]*),/g)].map((m) => m[1]), ["FILE"]);
  assert.match(ask, /^const FILE = "\/swarm\/api\/hub\/whales\/books\?v=2";$/m, "a week in the browser: a new file has a new number");
  // a slow line: the wallet stops waiting, the file goes on coming
  assert.match(ask, /Promise\.race\(\[whaleBooks\(\), new Promise<null>\(\(r\) => setTimeout\(r, WAIT_MS, null\)\)\]\)/);
  const route = read("app/(swarm)/swarm/api/hub/whales/books/route.ts");
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, /);
  assert.ok(!/searchParams|public|s-maxage/.test(route.replace(/\/\/[^\n]*/g, "")));
  // it goes out packed and Next takes a Content-Encoding off: the browser opens it itself
  assert.doesNotMatch(route, /Content-Encoding/);
  assert.match(read("app/(swarm)/swarm/_member/opened.ts"), /b\[0\] === 0x1f && b\[1\] === 0x8b \? new Uint8Array\(await new Response\(new Blob\(\[b\]\)\.stream\(\)\.pipeThrough\(new DecompressionStream\("gzip"\)\)\)\.arrayBuffer\(\)\) : b;/);
  // a member's own wallets are read as ever: the books are for somebody else's
  assert.match(read("app/(swarm)/swarm/portfolio/_components/past.ts"), /if \(!want\.shallow && !booked\.has\(w\) && !myWallets\(\)\.includes\(w\)\) \{/);
});

test("members only: the desk's numbers and the wallets ask who is there first, are never stored, and are not for search engines", () => {
  for (const f of ["desk/[page]", "whales/[n]", "whales/names"]) {
    const src = read(`app/(swarm)/swarm/api/hub/${f}/route.ts`);
    assert.match(src, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/, f);
    assert.ok(src.indexOf("isMember(request)") < src.search(/await (?:params|get\w+\()/), `${f}: before anything is read`);
    assert.match(src, /"Cache-Control": "private, no-store"/);
    assert.match(src, /"X-Robots-Tag": "noindex"/);
  }
  // the alert route says nothing but how it went, and the webhook's address is only read on the server
  const tick = read("app/(swarm)/swarm/api/hub/whales/tick/route.ts");
  assert.ok(!/DISCORD_WHALE_WEBHOOK/.test(tick));
  assert.match(read("lib/hub/whaleAlerts.ts"), /process\.env\.DISCORD_WHALE_WEBHOOK/);
  // should Vercel's clock stop, whoever has the site open asks for the turn: once, on the live site, by the light file
  const clock = read("lib/hub/clock.ts");
  assert.match(clock, /if \(process\.env\.VERCEL_ENV !== "production" \|\| !storeOpen \|\| Date\.now\(\) < next\) return;/);
  assert.match(clock, /\["SET", key, Date\.now\(\), "NX", "EX", due\]/);
  assert.ok(!/sources|whaleAlerts|bagAlerts/.test(clock.replace(/\/\/[^\n]*/g, "")), "the prices' route stays light");
  assert.match(read("app/(swarm)/swarm/api/hub/live/route.ts"), /GET\(\): Promise<Response> \{\n  keepTime\(\);/);
  assert.match(read("app/(swarm)/swarm/api/hub/whales/tick/route.ts"), /const last = await windClock\("whales\/tick"\);\n    const desk = await deskTick\(\);/);
});

test("engy's biggest whale by name, as someone who works with the subnet and not as its team", () => {
  const w = "5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs";
  assert.deepEqual(KNOWN[w], { kind: "whale", name: "Algod (Striker)", of: null, works: 53 });
  const pool = { alphaIn: 1_250_000, taoIn: 41_000, price: 0.0326, fee: 0.0005 }, nameOf = (n) => (n === 53 ? "engy" : null);
  const [row] = topRows([{ w, kind: "whale", of: null, name: null, total: 1_263_683, locked: 1_214_988 }], 4_403_800, pool, nameOf, "engy");
  assert.deepEqual([row.who, row.note, row.kind], ["Algod (Striker)", "Works with engy", "whale"]);
  const [big, other] = walletRows([{ ws: [w], kind: "whale", of: null, total: 1_263_683, locked: 1_214_988, fades: 0, place: 1 }, { ws: ["5other"], kind: "whale", of: null, total: 378_012, locked: 0, fades: 0, place: 2 }], 4_403_800, pool, nameOf);
  assert.deepEqual([big.who, big.words, big.kind], ["Algod (Striker)", "Works with engy. Owns 29% of all tokens, 96% locked", "whale"]);
  assert.equal(other.who, "Whale");
});

test("a member's own label comes first wherever a wallet is named, and what is known about it stays under it", () => {
  const w = "5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ", x = "5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs";
  assert.deepEqual(W.calledAs(w, undefined, undefined), { name: "5GaTC…Dy3iJ", sub: null });
  assert.deepEqual(W.calledAs(w, undefined, "Early buyer"), { name: "Early buyer", sub: "5GaTC…Dy3iJ" });
  assert.deepEqual(W.calledAs(w, { kind: "exchange", name: null, of: null }, undefined), { name: "Exchange", sub: "5GaTC…Dy3iJ" });
  assert.deepEqual(W.calledAs(w, { kind: "team", name: "Lium team", of: 51 }, "Mine"), { name: "Mine", sub: "Lium team · 5GaTC…Dy3iJ" });
  const algod = { ...KNOWN[x], note: "Works with engy" };
  assert.deepEqual(W.calledAs(x, algod, undefined), { name: "Algod (Striker)", sub: "Works with engy · 5GZJz…KSsBs" });
  // kept tidy, one a wallet, an empty one takes it off, and nothing else that may be in there gets through
  const one = W.withLabel({}, w, "  Early \n buyer  ");
  assert.deepEqual(one, { [w]: "Early buyer" });
  assert.deepEqual(W.withLabel(W.withLabel(one, x, "y".repeat(60)), w, " "), { [x]: "y".repeat(W.LABEL_MAX) });
  assert.deepEqual(W.withLabel({}, "5other", "A name"), {});
  assert.deepEqual([W.labelsIn(JSON.stringify({ [w]: "A", [x]: 5, bad: "B" })), W.labelsIn("[1]"), W.labelsIn("not json"), W.labelsIn(null)], [{ [w]: "A" }, {}, {}, {}]);
  // they stay in the member's browser
  const store = read("app/(swarm)/swarm/_member/labels.ts") + read("app/(swarm)/swarm/_member/LabelForm.tsx");
  assert.ok(!/fetch\(|sendBeacon|XMLHttpRequest/.test(store) && store.includes("localStorage.setItem"));
});

test("a move's row: the wallet opens its holdings, the subnet opens the subnet, and both are in the page's answer already", () => {
  const w = "app/(swarm)/swarm/whales/_components/";
  const moves = read(`${w}Moves.tsx`);
  assert.match(moves, /className="wh-mw" onClick=\{\(\) => onWallet\(r\.w\)\}/);
  assert.match(moves, /className="wh-mn" data-peek=\{n\} onPointerDown=\{\(\) => warmNet\(n\)\} onClick=\{\(\) => onNet\(n\)\}/);
  // every wallet of a move that is not among the biggest is kept with what it holds
  const source = read("lib/hub/sources-whales.ts");
  assert.match(source, /const movers = whaleRows\(\[\.\.\.new Set\(moved\.flatMap/);
  assert.match(source, /\.filter\(\(w\) => !big\.has\(w\)\)/);
  assert.match(read(`${w}useWhale.ts`), /full\.whales\.find\(\(x\) => x\.w === w\) \?\? full\.movers\.find/);
  assert.match(read("lib/hub/sources-desk.ts"), /return \{ whales, rows: view\?\.rows\.map\(netRow\) \?\? \[\] \};/);
  // a label stays in the member's browser
  assert.ok(!/fetch\(|sendBeacon/.test(read("app/(swarm)/swarm/_member/labels.ts") + read("app/(swarm)/swarm/_member/LabelForm.tsx")));
});

// ---------- a whale, like a portfolio (Jesus, Dec 30, 2026: "easier to get to what the whales are holding" / "pull it up like their portfolio")

test("a whale opens as a portfolio, on whale watch beside the list and everywhere else in the window", () => {
  const w = "app/(swarm)/swarm/whales/_components/";
  assert.match(read(`${w}Sheet.tsx`), /<WhalePort key=\{wallet\} w=\{wallet\} page=\{page\}/);
  assert.match(read(`${w}WhaleWatch.tsx`), /const on = narrow \? null : picked;[\s\S]*<WhalePort key=\{on\} w=\{on\} page=\{view\}/, "one of them at a time, so its past is read once");
  const port = read(`${w}WhalePort.tsx`);
  for (const x of ["useTheirBags(bags, codes, p.x.w, range, setRange)", "<WorthNow b={b} about={about} />", "<Trades b={b}", "<Faces on={face}"]) assert.ok(port.includes(x), x);
  assert.doesNotMatch(port, /\byour\b/i, "it is theirs");
  // all it holds is in the page's answer: a list cut at 40 made the biggest one $800K smaller than it is
  assert.doesNotMatch(read("lib/hub/sources-whales.ts"), /holds\.slice\(/);
});

test("somebody else's wallet leaves nothing in the browser, and what is kept of the member's own stays", () => {
  const past = read("app/(swarm)/swarm/portfolio/_components/past.ts");
  assert.equal(past.match(/\bkeep\(/g).length - (past.match(/(?:function|const) keep\b/g)?.length ?? 0), 2, "two places write");
  assert.match(past, /const mine = myWallets\(\);\n\s*if \(mine\.includes\(w\)\) keep\(NOW_KEY, Object\.fromEntries\(mine\.flatMap/);
  assert.match(past, /const mine = myWallets\(\);\n\s*if \(\[\.\.\.wants\.values\(\)\]\.some\(\(x\) => x\.wallets\.some\(\(w\) => mine\.includes\(w\)\)\)\) keep\(BOOK_KEY, Object\.fromEntries\(\[\.\.\.reading\]\.filter\(\(\[w\]\) => mine\.includes\(w\)\)/);
  // its range is its own, and its amounts are never the ones the member hid
  const bags = read("app/(swarm)/swarm/portfolio/_components/useBags.ts");
  assert.match(bags, /return useWorth\(view, codes, \{ wallets, own: NO_OWN, hide: false, range, onRange, theirs: true, shallow \}\);/);
});

// ---------- what connects the big wallets (Dec 31, 2026)

const LINKS = JSON.parse(read("lib/hub/walletLinksSeed.json"));

test("linked wallets: each other wallet once, what binds them most first, and nothing for one that has none", () => {
  const book = { wallets: ["a", "b", "c", "d", "e"], groups: [[0, 1]], first: [[1, 0, 20_000], [2, 0, 20_001], [0, 3, 19_000]], sent: [[2, 0, 51, 900, 20_100], [0, 4, 8, 50, 20_200]] };
  assert.deepEqual(linksOf(book, "a"), [
    { w: "b", how: [{ is: "one" }, { is: "to", day: 20_000 }] },
    { w: "c", how: [{ is: "got", n: 51, tokens: 900, day: 20_100 }, { is: "to", day: 20_001 }] },
    { w: "e", how: [{ is: "gave", n: 8, tokens: 50, day: 20_200 }] },
    { w: "d", how: [{ is: "from", day: 19_000 }] },
  ]);
  assert.deepEqual(linksOf(book, "d"), [{ w: "a", how: [{ is: "to", day: 19_000 }] }]);
  assert.deepEqual(linksOf(book, "x"), []);
  assert.deepEqual([...groupSizes(book)], [["a", 2], ["b", 2]]);
  assert.equal(oneOf(8), "1 of 8 linked wallets");
});

test("linked wallets: the readings hold real addresses once each, nobody's exchange, and no wallet in two groups", () => {
  assert.equal(new Set(LINKS.wallets).size, LINKS.wallets.length);
  for (const w of LINKS.wallets) assert.equal(addressFrom(rawFrom(w)), w);
  const shut = new Set(EXCHANGE_WALLETS);
  assert.deepEqual(LINKS.wallets.filter((w) => shut.has(w)), [], "everybody's TAO comes from an exchange: that links nobody");
  const all = LINKS.groups.flat();
  assert.equal(new Set(all).size, all.length);
  for (const g of LINKS.groups) assert.ok(g.length >= 2);
  const real = (i) => Number.isInteger(i) && i >= 0 && i < LINKS.wallets.length;
  assert.ok(all.every(real) && LINKS.first.every(([to, from]) => real(to) && real(from) && to !== from) && LINKS.sent.every(([from, to]) => real(from) && real(to) && from !== to));
  assert.equal(new Set(LINKS.first.map((f) => f[0])).size, LINKS.first.length, "a wallet has one first TAO");
});

test("linked wallets: for members only, the whole list at once so nobody learns which wallet was opened, and no word on who owns them", () => {
  const route = read("app/(swarm)/swarm/api/hub/whales/links/route.ts");
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.match(route, /"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"/);
  const part = read("app/(swarm)/swarm/whales/_components/Links.tsx");
  assert.deepEqual([...part.matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1]), ['"/swarm/api/hub/whales/links"']);
  assert.ok(!/walletLinksSeed/.test(part), "the list is no part of the page's script");
  assert.match(part, /It doesn&rsquo;t say who owns them\./);
  // a wallet nobody has named says how many trade as one with it; a named one keeps its name
  assert.deepEqual(W.calledAs("5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ", { kind: "whale", name: null, of: null, note: oneOf(8) }, undefined), { name: "5GaTC…Dy3iJ", sub: "1 of 8 linked wallets" });
  const pool = { alphaIn: 1_250_000, taoIn: 41_000, price: 0.0326, fee: 0.0005 };
  const rows = topRows([{ w: "5a", kind: "whale", of: null, name: null, total: 10, locked: 0 }, { w: "5b", kind: "team", of: null, name: null, total: 9, locked: 0 }], 100, pool, () => null, "engy", () => oneOf(8));
  assert.deepEqual(rows.map((r) => [r.who, r.note]), [["Whale", "1 of 8 linked wallets"], ["engy team", undefined]]);
});
