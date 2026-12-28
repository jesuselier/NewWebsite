// Whale watch (Dec 28, 2026; Jesus: "Top whale wallets that are moving or I might want to track", "I'd say at least 100k",
// "I say discord"): what counts as a move, who is a team, what Discord is told, and that the numbers stay with members.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addressFrom, rawFrom } from "../lib/hub/ss58.ts";
import { addressStart, bytesOfHex, mergeTrades, rawOfAddress, tapeFlow, tradesOf } from "../lib/hub/tape.ts";
import { EXCHANGE_WALLETS, KNOWN, LIKELY_TEAM } from "../lib/hub/whaleNames.ts";
import * as W from "../lib/hub/whales.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const fixture = (f) => JSON.parse(gunzipSync(readFileSync(new URL(`fixtures/hub/${f}`, import.meta.url))));
const wallet = (c) => c.repeat(32);
const stakes = (o) => new Map(Object.entries(o).map(([w, m]) => [wallet(w), new Map(Object.entries(m).map(([n, x]) => [Number(n), x]))]));
const free = (o) => new Map(Object.entries(o).map(([w, x]) => [wallet(w), x]));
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

test("the live tape: three real blocks' trades, found without the metadata", () => {
  const { codes, fx } = fixture("whale-tape-2026-12-28.json.gz");
  for (const { block, raw, want } of fx) {
    const got = tradesOf(bytesOfHex(raw), codes, block, 1);
    assert.deepEqual(got.map((t) => [t.n, t.buy]), want.map((w) => [w[0], w[1]]), `block ${block}`);
    for (const t of got) assert.ok(t.tao > 0 && t.tao < 21e6 && /^[0-9a-f]{64}$/.test(t.w) && t.block === block);
    assert.equal(new Set(got.map((t) => t.id)).size, got.length, "every trade its own id");
  }
  assert.deepEqual(tradesOf(Uint8Array.from([0]), codes, 1, 1), []);
});

test("the tape keeps the newest first, and a block heard twice once", () => {
  const t = (block, id, buy = true, tao = 1, ts = block) => ({ id, block, ts, w: "", n: 5, buy, tao });
  const kept = mergeTrades([t(2, "2-1"), t(1, "1-1")], [t(2, "2-9"), t(3, "3-1")], 2, 3);
  assert.deepEqual(kept.map((x) => x.id), ["3-1", "2-9", "1-1"]);
  const flow = tapeFlow([t(9, "a", true, 4), t(8, "b", false, 1), t(1, "c", true, 100)], 5);
  assert.deepEqual([flow.bought, flow.sold, flow.by.get(5)], [4, 1, 3]);
});

// ---------- what a move is

test("a move: added, sold, or sent when another wallet got the same tokens", () => {
  const now = stakes({ a: { 5: 3000 }, b: { 5: 10_100, 7: 1 }, c: { 5: 0 }, d: { 5: 990 } });
  const then = stakes({ a: { 5: 1000 }, b: { 5: 5000 }, c: { 5: 5050 }, d: { 5: 1000 } });
  const moves = W.movesOf(now, then, price, 100);
  assert.deepEqual(moves.map(([w, n, by, other]) => [w[0], n, by, other?.[0] ?? null]), [["b", 5, 5100, "c"], ["c", 5, -5050, "b"], ["a", 5, 2000, null]]);
  assert.deepEqual(moves.map(W.actOf), ["received", "sent", "added"]);
  assert.equal(W.actOf([wallet("a"), 5, -10, null]), "sold");
  assert.deepEqual([W.actOf(["", 0, 5, null]), W.actOf(["", 0, -5, null])], ["staked", "unstaked"], "staking TAO is not a purchase");
  // green adds, red sells, and nothing that only changed hands has a color
  assert.deepEqual(["added", "sold", "sent", "received", "staked", "unstaked"].map(W.actTone), ["up", "dn", null, null, null, null]);
  // the chain's own accounts are nobody's wallet
  const pool = `modl${"x".repeat(28)}`;
  assert.deepEqual(W.movesOf(new Map([[pool, new Map([[5, 1e6]])]]), new Map(), price, 100), []);
});

test("TAO in and out: buying with it is no transfer, and staking what just came in is one move", () => {
  // a bought 10,000 tokens with 1,000 TAO; b sent 2,000 TAO to c
  const now = stakes({ a: { 5: 10_000 }, b: {}, c: { 0: 2000 } });
  const then = stakes({ a: {}, b: {}, c: {} });
  const moves = W.taoMoves(now, then, free({ a: 0, b: 1000, c: 0 }), free({ a: 1000, b: 3000, c: 0 }), price, 100);
  assert.deepEqual(moves.map(([w, n, by, other]) => [w[0], n, by, other?.[0]]), [["b", W.TAO, -2000, "c"], ["c", W.TAO, 2000, "b"]]);
  const both = W.onceEach([...moves, [wallet("c"), 0, 2000, null], [wallet("a"), 0, 500, null]]);
  assert.deepEqual(both.map(([w, n]) => [w[0], n]), [["b", -1], ["c", -1], ["a", 0]]);
});

test("a group's change, a team's own tokens, and a day that is not known stays not known", () => {
  const now = stakes({ a: { 5: 900 }, b: { 5: 2000 } });
  const then = stakes({ a: { 5: 1900 }, b: { 5: 1000 } });
  assert.deepEqual(W.groupOf([wallet("a"), wallet("b")], now, then, free({ a: 10 }), free({ a: 0 }), price), [300, 10]);
  assert.deepEqual(W.groupOf([wallet("a")], now, null, free({ a: 10 }), null, price), [100, null]);
  // tokens sent between a team's own wallets cancel out
  assert.deepEqual(W.teamMoves(new Map([[5, [wallet("a"), wallet("b")]], [7, [wallet("a")]]]), now, [then, null, stakes({})]), [[5, 2900, 0, null, null]]);
  const row = W.whaleRows([wallet("b")], now, [then, null, null], price, free({ b: 4 }), [free({ b: 5 }), null, null], 1)[0];
  assert.deepEqual([row.free, row.was, row.holds], [4, [-1, null, null], [[5, 2000, 1000, null, null, 1]]]);
  const whale = { w: "", ...row };
  assert.equal(W.flowOf(whale, "1d", (n) => price.get(n)), 99);
  assert.equal(W.flowOf(whale, "7d", (n) => price.get(n)), null);
});

// ---------- the alerts

test("Discord hears of a move once from $100,000, again only when it has doubled, and never of a transfer twice", () => {
  assert.equal(W.MOVE_USD, 100_000);
  const usd = 200;
  const m = (w, n, by, other = null) => [wallet(w), n, by, other && wallet(other)];
  const first = [m("a", 5, 6000), m("b", 5, -4900), m("c", W.TAO, -900, "d"), m("d", W.TAO, 900, "c"), m("e", 0, 5000), m("f", 7, 25_500)];
  const one = W.newAlerts(first, price, usd, {}, 1000, 10);
  assert.deepEqual(one.alerts.map((a) => [a.move[0][0], W.actOf(a.move), a.usd]), [["a", "added", 120_000], ["c", "sent", 180_000], ["f", "added", 102_000]]);
  assert.deepEqual(W.newAlerts(first, price, usd, one.told, 2000, 10).alerts, []);
  const grown = [m("a", 5, 11_900), m("c", W.TAO, -1900, "d")];
  assert.deepEqual(W.newAlerts(grown, price, usd, one.told, 2000, 10).alerts.map((a) => a.move[0][0]), ["c"]);
  // sold after it added is news of its own; gone from the day's list for six hours, it is forgotten
  assert.equal(W.newAlerts([m("a", 5, -6000)], price, usd, one.told, 2000, 10).alerts.length, 1);
  assert.equal(W.newAlerts(first, price, usd, one.told, 1000 + 6 * 3_600_000, 10).alerts.length, 3);
  assert.equal(W.newAlerts(first, price, usd, {}, 1000, 2).alerts.length, 2, "never a flood");
});

test("an alert's words: who, what, how much, a link; it can't ping anyone, and says sold only for a sale", () => {
  const a = (by, n = 5, other = null) => ({ key: "", usd: 1_234_000, move: ["5Hd2zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA6pg4N", n, by, other] });
  const url = "https://www.joinswarm.ai/whales";
  const team = { kind: "team", name: "Chutes", of: 64 };
  const say = (...x) => JSON.stringify(W.alertBody(...x));
  const sold = say(a(-10), undefined, undefined, "Lium", url);
  assert.ok(sold.includes("5Hd2z…6pg4N") && sold.includes("$1.23M") && sold.includes("Lium") && sold.includes(url));
  assert.match(sold, /sold/i);
  assert.ok(say(a(-10, 5, "x"), team, undefined, "Lium", url).includes("Chutes"));
  assert.ok(!/sold/i.test(say(a(-10, 5, "x"), team, undefined, "Lium", url)));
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

test("members only: the desk's numbers and the wallets ask who is there first, are never stored, and are not for search engines", () => {
  for (const f of ["desk/[page]", "whales/[n]"]) {
    const src = read(`app/(swarm)/swarm/api/hub/${f}/route.ts`);
    assert.match(src, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/, f);
    assert.ok(src.indexOf("isMember(request)") < src.indexOf("await params"), `${f}: before anything is read`);
    assert.match(src, /"Cache-Control": "private, no-store"/);
    assert.match(src, /"X-Robots-Tag": "noindex"/);
  }
  // the alert route says nothing but how it went, and the webhook's address is only read on the server
  const tick = read("app/(swarm)/swarm/api/hub/whales/tick/route.ts");
  assert.ok(!/DISCORD_WHALE_WEBHOOK/.test(tick));
  assert.match(read("lib/hub/whaleAlerts.ts"), /process\.env\.DISCORD_WHALE_WEBHOOK/);
  assert.ok(!/secret|token|webhook/i.test(read(".github/workflows/whale-alerts.yml").replace(/^\s*#.*$/gm, "")), "the workflow holds no secret");
});
