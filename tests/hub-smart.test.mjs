// The quiz (joinswarm.ai/smart, Dec 21, 2026): the questions' shape and words, a round, the score, the coin search.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as Q from "../lib/hub/smart.ts";
import { SMART_QUESTIONS } from "../lib/hub/smartQuestions.ts";
import { coinMark } from "../lib/hub/charts/bubbles.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const PAGE = "app/(swarm)/swarm/smart/";
/** A repeatable random (mulberry32). */
const rng = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test("four topics, three rounds or more each; every question has four different short answers and a reason", () => {
  assert.deepEqual(Object.keys(SMART_QUESTIONS), Q.SMART_TOPICS.map((t) => t.id));
  const asked = new Set();
  for (const [topic, rows] of Object.entries(SMART_QUESTIONS)) {
    assert.ok(rows.length >= 3 * Q.SMART_ROUND, `${topic}: ${rows.length}`);
    for (const row of rows) {
      assert.equal(row.length, 6, row[0]);
      const [q, ...rest] = row;
      const answers = rest.slice(0, 4);
      assert.ok(q.endsWith("?") && q.length <= 80, q);
      assert.ok(!asked.has(q), `asked twice: ${q}`);
      asked.add(q);
      assert.equal(new Set(answers.map((a) => a.toLowerCase())).size, 4, q);
      for (const a of answers) assert.ok(a.length > 0 && a.length <= 40, `${q}: ${a}`);
      assert.ok(rest[4].endsWith(".") && rest[4].length <= 90, rest[4]);
      for (const t of row) {
        assert.doesNotMatch(t, /[\u2013\u2014]/, `a dash: ${t}`);
        assert.doesNotMatch(t, /\bcurrently\b|\btoday\b|right now|#1|\bbest performing\b|guarantee|should (?:buy|sell)/i, t);
      }
    }
  }
});

test("a round: five of the topic, the unseen first, the right answer where the shuffle put it", () => {
  const bank = new Map(SMART_QUESTIONS.bitcoin.map((r) => [r[0], r]));
  const places = [0, 0, 0, 0];
  for (let s = 0; s < 200; s++) {
    const round = Q.smartRound("bitcoin", new Set(), rng(s));
    assert.equal(new Set(round.map((a) => a.id)).size, Q.SMART_ROUND);
    for (const a of round) {
      const row = bank.get(a.q);
      assert.equal(a.answers[a.right], row[1]);
      assert.deepEqual([...a.answers].sort(), row.slice(1, 5).sort());
      places[a.right]++;
    }
  }
  for (const n of places) assert.ok(n > 190 && n < 310, `the right answer's place: ${places}`);
  const seen = new Set(SMART_QUESTIONS.bitcoin.map((_, i) => `bitcoin-${i}`).slice(0, 13));
  assert.ok(Q.smartRound("bitcoin", seen, rng(1)).every((a) => !seen.has(a.id)), "13 of 18 seen: the other five");
  const most = new Set(SMART_QUESTIONS.bitcoin.map((_, i) => `bitcoin-${i}`).slice(0, 16));
  assert.equal(Q.smartRound("bitcoin", most, rng(1)).filter((a) => !most.has(a.id)).length, 2);
});

test("the score: right answers, speed, time run out; a perfect round is 1,000", () => {
  const round = Q.smartRound("trading", new Set(), rng(3));
  const all = (ms) => Q.smartScore(round, round.map((a) => ({ pick: a.right, ms })));
  assert.deepEqual(all(0), { right: 5, points: 1000, seconds: 0, grade: "Perfect round" });
  assert.equal(all(7500).points, 750);
  assert.equal(all(15_000).points, 500);
  const none = Q.smartScore(round, round.map(() => ({ pick: null, ms: 15_000 })));
  assert.deepEqual(none, { right: 0, points: 0, seconds: 75, grade: "Rough round" });
  const wrong = Q.smartScore(round, round.map((a) => ({ pick: (a.right + 1) % 4, ms: 0 })));
  assert.equal(wrong.points, 0);
  assert.equal(Q.smartTally({ points: 1000, seconds: 1 }), "1,000 points in 1 second");
  const text = Q.smartShareText({ id: "bittensor", sym: "TAO", name: "Bittensor" }, "crypto", all(7500));
  assert.equal(text, "I hold TAO and got 5 of 5 right on General crypto (750 points). Can your bag beat mine?");
  assert.ok(text.length < 250);
});

test("the coins: eight tiles with our own logo files; the search's answer is read safely", () => {
  assert.equal(Q.SMART_COINS.length, 8);
  for (const c of Q.SMART_COINS) assert.match(coinMark(`cg:${c.id}`, c.sym).src ?? "", /^\/swarm\/coins\//, c.sym);
  const got = Q.parseCoinSearch({ coins: [{ id: "pepe", symbol: "pepe", name: "Pepe", thumb: "https://x/y.png" }, { id: "pepe", symbol: "PEPE", name: "again" }, { symbol: "NOID", name: "x" }, { id: "a", symbol: "", name: "x" }, { id: "z", symbol: "\u200bzz", name: "" }] });
  assert.deepEqual(got, [{ id: "pepe", sym: "PEPE", name: "Pepe" }, { id: "z", sym: "ZZ", name: "ZZ" }]);
  assert.equal(Q.parseCoinSearch({ coins: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, symbol: `C${i}`, name: "c" })) }).length, 8);
  assert.deepEqual(Q.parseCoinSearch({ coins: [] }), []);
  for (const bad of [null, {}, [], { error: "x" }]) assert.throws(() => Q.parseCoinSearch(bad));
});

test("the page: no dash, nothing sent but the coin search, its words short enough for a result page", () => {
  const files = [`${PAGE}page.tsx`, ...readdirSync(new URL(`${PAGE}_components/`, root)).map((f) => `${PAGE}_components/${f}`)];
  for (const f of files) assert.doesNotMatch(read(f), /[\u2013\u2014]|taostats|martinezaccess|coming soon|lifetime/i, f);
  const asks = files.filter((f) => /\bfetch\(|sendBeacon|XMLHttpRequest/.test(read(f)));
  assert.deepEqual(asks, [`${PAGE}_components/CoinPick.tsx`]);
  assert.match(read(asks[0]), /fetch\(CG_SEARCH_URL \+ encodeURIComponent\(q\), \{ signal: ctl\.signal, credentials: "omit", referrerPolicy: "no-referrer" \}\)/);
  const page = read(`${PAGE}page.tsx`);
  const constant = (name) => new RegExp(`const ${name} =\\s*"([^"]*)";`).exec(page)[1];
  assert.ok(constant("TITLE").length <= 60 && constant("DESCRIPTION").length <= 155);
  const png = readFileSync(new URL("public/brand/swarm/social/swarm-smart-og-1200x630.png", root));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.doesNotMatch(read(`${PAGE}_components/smart.css`).replace(/\/\*[\s\S]*?\*\//g, ""), /--swarm-gold|#F5C542/i);
});
