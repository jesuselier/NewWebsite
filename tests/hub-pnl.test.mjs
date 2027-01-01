// The PnL cards (Jesus, Jan 1, 2027: "can you add pnl cards for trades that we make entry and exits").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { artSrc, costs, heightAt, heldFor, lineOf, lookOf, LOOKS, marksFor, pctWords, stakingPart } from "../lib/hub/pnl.ts";
import { qrOf } from "../lib/hub/qr.ts";
import { lotsOf } from "../lib/hub/walletBook.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const DIR = "app/(swarm)/swarm/portfolio/_components/";
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const HOUR = 3_600_000;

test("a sale knows what its tokens had cost and when the first of them was bought, in both currencies", () => {
  const T = (b) => b * 12_000;
  const deed = (b, buy, tokens, tao) => ({ b, t: T(b), n: 64, buy, tokens, tao });
  const held = { 100: 0, 110: 100, 160: 200, 161: 100, 170: 100, 171: 0, 180: 0 };
  const deeds = [deed(180, true, 10, 1), deed(170, false, 100, 15), deed(160, false, 100, 30), deed(110, true, 100, 20), deed(100, true, 100, 10)];
  const l = lotsOf({ deeds, flows: [], since: 0, sinceBlock: 0 }, new Map(), (_, b) => held[b], (t) => (t < T(150) ? 100 : 200), () => 0.1);
  assert.deepEqual(l.closed.map((c) => [c.b, c.from]).sort(), [[160, T(100)], [170, T(100)]]);
  for (const c of l.closed) {
    near(c.inTao, 0.15);
    near(c.inUsd, 15);
    // the card's own two prices give the row's percent, when no reward came
    const exit = { 160: 0.3, 170: 0.15 }[c.b];
    near(exit / c.inTao - 1, c.byTao);
    near((exit * 200) / c.inUsd - 1, c.byUsd);
  }
  // all of it was sold and some bought again: that one is held since then, not since the first buy ever
  assert.equal(l.since.get(64), T(180));
});

test("the card's words", () => {
  assert.deepEqual([20_000, 42 * 60_000, HOUR, 5 * HOUR, 47 * HOUR, 48 * HOUR, 16 * 24 * HOUR].map(heldFor), ["1 min", "42 min", "1 hour", "5 hours", "47 hours", "2 days", "16 days"]);
  assert.deepEqual([0.046, -0.273, 0, 1.5, 12].map(pctWords), ["+4.6%", "-27.3%", "0.0%", "+150%", "+1,200%"]);
  assert.deepEqual([costs(1.77, "usd"), costs(0.012, "tao"), costs(0.00123, "tao"), costs(0.0000123, "tao"), costs(0, "tao")], ["$1.77", "0.0120 TAO", "0.00123 TAO", "0.0000123 TAO", "0.0000 TAO"]);
  // the price made 10%, the row says 13%: rewards are the rest, and nothing is said of crumbs or of less than nothing
  near(stakingPart({ by: 0.13, entry: 1, exit: 1.1 }), 0.03);
  assert.equal(stakingPart({ by: 0.102, entry: 1, exit: 1.1 }), null);
  assert.equal(stakingPart({ by: 0.05, entry: 1, exit: 1.1 }), null);
});

test("the line goes through every trade and ends on the exit, and a moment nobody knows is left out", () => {
  const marks = [{ t: 0, p: 1, buy: true }, { t: 50, p: 3, buy: true }, { t: 100, p: 2, buy: false }];
  const line = lineOf({ from: 0, to: 100, marks, exit: 2 }, (t) => (t > 80 ? null : 1.5));
  assert.deepEqual([line[0], line.at(-1)], [[0, 1], [100, 2]]);
  assert.ok(line.some(([t, p]) => t === 50 && p === 3));
  assert.ok(line.every((s, i) => !i || s[0] >= line[i - 1][0]), "in order");
  assert.ok(!line.some(([t]) => t > 80 && t < 100));
  // bought and sold in one block
  assert.deepEqual(lineOf({ from: 5, to: 5, marks: [{ t: 5, p: 1, buy: true }], exit: 1.2 }, () => 1), [[5, 1.2]]);
  near(heightAt([[0, 1], [10, 3]], 5), 2);
  assert.deepEqual([heightAt([[0, 1], [10, 3]], -1), heightAt([[0, 1], [10, 3]], 11)], [1, 3]);
});

test("the first buy and the last trade always have their circle, and none stands on another", () => {
  const at = (t, buy = true) => ({ t, p: 1, buy });
  const kept = marksFor([at(0), at(2), at(40), at(98), at(100, false)], (t) => t, 10);
  assert.deepEqual(kept.map((m) => m.t), [0, 40, 100]);
  assert.equal(kept.at(-1).buy, false);
  assert.deepEqual(marksFor([at(3)], (t) => t, 10).length, 1);
  assert.deepEqual(marksFor([], (t) => t, 10), []);
});

test("a card is the member's own: no amount until it is asked for, no address on it, and nothing of it leaves the browser", () => {
  const card = read(`${DIR}PnlCard.tsx`);
  const art = read(`${DIR}pnlArt.ts`);
  assert.match(card, /const \[withAmount, setWithAmount\] = useState\(false\);/);
  assert.match(card, /const amount = withAmount \? wordsOf\(d\.unit, false\)\.signed\(d\.gain\) : null;/);
  for (const s of [card, art]) assert.doesNotMatch(s, /fetch\(|\/api\/|wallets|ss58|https?:\/\//);
  // a whale's trades have none
  assert.match(read(`${DIR}Trades.tsx`), /\{onCard && t\.was && t\.by !== null \? <PnlKey /);
  assert.doesNotMatch(read("app/(swarm)/swarm/whales/_components/WhalePort.tsx"), /onCard|PnlCard/);
});

test("each trade has a picture of its own until the member picks one, small enough to open fast, and a loss has no bull", () => {
  for (const { key } of LOOKS) {
    if (key !== "hive") assert.ok(statSync(new URL(`../public${artSrc(key)}`, import.meta.url)).size < 200_000, key);
    assert.ok(statSync(new URL(`../public${artSrc(key, true)}`, import.meta.url)).size < 5_000, key);
  }
  const seen = new Set(Array.from({ length: 60 }, (_, i) => lookOf({ n: i % 7, to: i * 60_000, open: false, by: i % 2 ? 0.1 : -0.1 })));
  assert.deepEqual([...seen].sort(), ["bee", "bull", "coin", "mind", "monolith"]);
  for (let i = 0; i < 60; i++) assert.notEqual(lookOf({ n: 1, to: i * 60_000, open: false, by: -0.01 }), "bull");
});

/** Reads a code back: its mask, its letters in their order, its words. */
function readQr(rows) {
  const n = rows.length;
  const size = (n - 21) / 4;
  let said = 0;
  for (let i = 0; i < 15; i++) said |= Number(rows[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i]) << i;
  const mask = ((said ^ 0x5412) >> 10) & 7;
  assert.equal((said ^ 0x5412) >> 13, 0, "level M");
  const flips = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2, (y, x) => ((y * x) % 2) + ((y * x) % 3), (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2][mask];
  const own = (y, x) => y === 6 || x === 6 || (y < 9 && x < 9) || (y < 9 && x >= n - 8) || (y >= n - 8 && x < 9) || (size > 0 && Math.abs(y - (n - 7)) < 3 && Math.abs(x - (n - 7)) < 3);
  const bits = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const x of [right, right - 1]) if (!own(up ? n - 1 - i : i, x)) bits.push(Number(rows[up ? n - 1 - i : i][x] !== (flips(up ? n - 1 - i : i, x) === 0)));
  }
  const all = Array.from({ length: bits.length >> 3 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  const [each, blocks] = [[16, 1], [28, 1], [44, 1], [32, 2], [43, 2], [27, 4]][size];
  const data = Array.from({ length: blocks }, (_, b) => Array.from({ length: each }, (_, i) => all[i * blocks + b])).flat();
  const half = data.flatMap((v) => [v >> 4, v & 15]);
  assert.equal(half[0], 4, "bytes");
  return Buffer.from(Array.from({ length: half[1] * 16 + half[2] }, (_, i) => half[3 + 2 * i] * 16 + half[4 + 2 * i])).toString();
}

test("the QR code says the member's own link, for every name Whop allows, and the site's address when there is none", () => {
  // read once by a reader of its own (jsQR), and the same squares as another maker's
  const plain = [33298559, 17067841, 24474461, 24501341, 24482141, 17113665, 33379711, 74752, 24911740, 15796514, 19260315, 23746193, 6619863, 24697130, 25153339, 18422257, 24582132, 82200, 33321303, 17114393, 24470519, 24452575, 24481293, 17095097, 33412159];
  assert.deepEqual(qrOf("https://joinswarm.ai").map((row) => parseInt(row.map(Number).join(""), 2)), plain);
  for (let long = 0; long <= 64; long++) {
    const link = `https://joinswarm.ai/?a=${"aZ9_.-kQ".repeat(8).slice(0, long)}`;
    assert.equal(readQr(qrOf(link)), link);
  }
  assert.equal(qrOf("x".repeat(106)).length, 41);
  assert.equal(qrOf("x".repeat(107)), null);
  const art = read(`${DIR}pnlArt.ts`);
  assert.match(art, /const HOME = SWARM_ORIGIN\.replace\("www\.", ""\);/);
  assert.match(art, /qrOf\(from \? referLink\(`\$\{HOME\}\/`, from\) : HOME\)/);
  // the address stands right under it, and nobody can share the card before the code is theirs
  assert.match(art, /c\.fillText\("joinswarm\.ai", qx \+ CODE \/ 2, H - PAD\);/);
  assert.match(read(`${DIR}PnlCard.tsx`), /const ready = drawn === key && \(whop !== undefined \|\| name !== null\);/);
});
