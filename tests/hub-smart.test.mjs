// The quiz (joinswarm.ai/smart, Dec 21, 2026): the questions' shape and words, a round, a whole match between two players
// over a small stand-in for the store, the search for an opponent, what a player may never see, the coin search.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as Q from "../lib/hub/smart.ts";
import * as M from "../lib/hub/smartMatch.ts";
import * as B from "../lib/hub/smartBoard.ts";
import { SMART_QUESTIONS } from "../lib/hub/smartQuestions.ts";
import { coinMark } from "../lib/hub/charts/bubbles.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const PAGE = "app/(swarm)/swarm/smart/";

/** The commands the quiz uses, as Redis answers them, on a clock the test moves. */
function store() {
  const s = { t: 1_800_000_000_000, db: new Map(), n: 0 };
  const live = (k) => {
    const e = s.db.get(k);
    if (e && e.until <= s.t) s.db.delete(k);
    return s.db.get(k);
  };
  const one = ([c, k, ...a]) => {
    s.n++;
    const e = live(k);
    if (c === "HGETALL") return e ? Object.entries(e.v).flat() : [];
    if (c === "MGET") return [k, ...a].map((x) => live(x)?.v ?? null);
    if (c === "DEL") return Number(s.db.delete(k));
    if (c === "EXPIRE") return e ? ((e.until = s.t + a[0] * 1000), 1) : 0;
    if (c === "SET") return s.db.set(k, { v: String(a[0]), until: a[1] === "EX" ? s.t + a[2] * 1000 : Infinity }), "OK";
    if (c === "HSET" || c === "HSETNX") {
      const h = e ?? { v: {}, until: Infinity };
      s.db.set(k, h);
      if (c === "HSETNX") return a[0] in h.v ? 0 : ((h.v[a[0]] = String(a[1])), 1);
      for (let i = 0; i < a.length; i += 2) h.v[a[i]] = String(a[i + 1]);
      return a.length / 2;
    }
    if (c === "HINCRBY") {
      const h = e ?? { v: {}, until: Infinity };
      s.db.set(k, h);
      return Number((h.v[a[0]] = String(Number(h.v[a[0]] ?? 0) + a[1])));
    }
    throw new Error(c);
  };
  s.board = () => ({ ...live(B.SMART_BOARD)?.v });
  const random = M.seeded(7);
  s.play = (p) => M.smartPlay({ run: async (cs) => cs.map(one), now: () => s.t, random }, M.parseSmartPost(p));
  s.rightOf = (id) => {
    const [topic, i] = id.split("-");
    return SMART_QUESTIONS[topic][i][1];
  };
  return s;
}
/** Two players at the first question. */
async function meet(s, topic = "bitcoin") {
  const a = await s.play({ do: "new", topic, coin: "bittensor", seen: [] });
  const b = await s.play({ do: "join", code: a.code, coin: "ethereum" });
  const at = s.t;
  await s.play({ do: "go", code: a.code, token: a.token });
  return { a, b, at };
}
const see = (s, p) => s.play({ do: "see", code: p.code, token: p.token }).then((r) => r.view);
const answer = (s, p, v, ok) => s.play({ do: "answer", code: p.code, token: p.token, n: v.cur.n, pick: ok ? v.cur.answers.indexOf(s.rightOf(v.cur.id)) : (v.cur.answers.indexOf(s.rightOf(v.cur.id)) + 1) % 4 }).then((r) => r.view);

test("four topics, 40 questions or more each; every question has four different short answers, a reason and a level", () => {
  assert.deepEqual(Object.keys(SMART_QUESTIONS), Q.SMART_TOPICS.map((t) => t.id));
  const asked = new Set();
  for (const [topic, rows] of Object.entries(SMART_QUESTIONS)) {
    // easy and hard ones both (Jesus, Dec 22, 2026: "make sure there's variety in the questions, some harder some easier")
    const of = [1, 2, 3].map((n) => rows.filter((r) => r[6] === n).length);
    assert.ok(rows.length >= 40 && of[0] >= 10 && of[1] >= 14 && of[2] >= 14, `${topic}: ${of}`);
    // the longest answer is no hint
    const longest = rows.filter((r) => r.slice(2, 5).every((a) => a.length < r[1].length)).length;
    assert.ok(longest / rows.length < 0.36, `${topic}: the right answer is the longest in ${longest} of ${rows.length}`);
    for (const row of rows) {
      assert.ok(row.length === 7 && [1, 2, 3].includes(row[6]), row[0]);
      const [q, ...rest] = row.slice(0, 6);
      const answers = rest.slice(0, 4);
      assert.ok(q.endsWith("?") && q.length <= 80, q);
      assert.ok(!asked.has(q), `asked twice: ${q}`);
      asked.add(q);
      assert.equal(new Set(answers.map((a) => a.toLowerCase())).size, 4, q);
      for (const a of answers) assert.ok(a.length > 0 && a.length <= 40, `${q}: ${a}`);
      assert.ok(rest[4].endsWith(".") && rest[4].length <= 90, rest[4]);
      for (const t of row.slice(0, 6)) {
        assert.doesNotMatch(t, /[\u2013\u2014]/, `a dash: ${t}`);
        assert.doesNotMatch(t, /\bcurrently\b|\btoday\b|right now|#1|\bbest performing\b|guarantee|should (?:buy|sell)/i, t);
      }
    }
  }
});

test("a round: five of the topic, easy to hard, the unseen first, the right answer where the shuffle put it", () => {
  const bank = new Map(SMART_QUESTIONS.bitcoin.map((r) => [r[0], r]));
  const places = [0, 0, 0, 0];
  for (let s = 0; s < 200; s++) {
    const round = M.smartRound("bitcoin", new Set(), M.seeded(s));
    assert.equal(new Set(round.map((a) => a.id)).size, Q.SMART_ROUND);
    assert.deepEqual(round.map((a) => bank.get(a.q)[6]), [1, 2, 2, 3, 3]);
    for (const a of round) {
      const row = bank.get(a.q);
      assert.equal(a.answers[a.right], row[1]);
      assert.deepEqual([...a.answers].sort(), row.slice(1, 5).sort());
      places[a.right]++;
    }
  }
  for (const n of places) assert.ok(n > 190 && n < 310, `the right answer's place: ${places}`);
  // seven games without a question twice, in every topic; then those asked longest ago
  for (const topic of Object.keys(SMART_QUESTIONS)) {
    const seen = [];
    for (let g = 0; g < 7; g++) seen.push(...M.smartRound(topic, new Set(seen), M.seeded(g)).map((a) => a.id));
    assert.equal(new Set(seen).size, 35, topic);
    const all = SMART_QUESTIONS[topic].map((_, i) => `${topic}-${i}`);
    const easy = all.filter((id, i) => SMART_QUESTIONS[topic][i][6] === 1);
    assert.equal(M.smartRound(topic, new Set(all), M.seeded(3))[0].id, easy[0], topic);
  }
});

test("a match: nothing happens alone; both get the same questions, and it moves on when both have answered", async () => {
  const s = store();
  const a = await s.play({ do: "new", topic: "bitcoin", coin: "bittensor", seen: [] });
  assert.match(a.code, Q.SMART_CODE);
  assert.deepEqual([a.view.state, a.view.them, a.view.cur], ["wait", null, null]);
  s.t += 20 * 60_000;
  assert.equal((await see(s, a)).state, "wait", "alone, it waits");
  assert.equal((await s.play({ do: "go", code: a.code, token: a.token })).view.state, "wait", "and cannot be started");
  // the friend's look at the link: whose challenge it is, and nothing else
  const link = (await s.play({ do: "see", code: a.code })).view;
  assert.deepEqual([link.state, link.them, link.topic, link.you], ["wait", "bittensor", "bitcoin", null]);
  const b = await s.play({ do: "join", code: a.code, coin: "ethereum" });
  assert.deepEqual([b.view.state, b.view.you, b.view.them, b.view.host], ["meet", "ethereum", "bittensor", false]);
  await assert.rejects(s.play({ do: "join", code: a.code, coin: "solana" }), M.SmartNo, "two seats only");
  await assert.rejects(s.play({ do: "go", code: b.code, token: b.token }), M.SmartNo, "it starts when the first player is back");
  s.t += 3000;
  const go = (await s.play({ do: "go", code: a.code, token: a.token })).view;
  const start = s.t;
  assert.deepEqual([go.state, go.cur.n, go.cur.open], ["play", 0, start + M.COUNTDOWN_MS]);
  let va = await see(s, a);
  let vb = await see(s, b);
  const score = { a: 0, b: 0 };
  for (let n = 0; n < Q.SMART_ROUND; n++) {
    assert.deepEqual([va.cur.n, va.cur.q, va.cur.answers, va.cur.open], [vb.cur.n, vb.cur.q, vb.cur.answers, vb.cur.open], "the same question at the same moment");
    assert.deepEqual([va.cur.right, va.cur.why, va.cur.them], [null, null, false]);
    s.t = va.cur.open + 3000;
    va = await answer(s, a, va, true);
    assert.equal(va.cur.right, va.cur.you, "right, and told so");
    vb = await see(s, b);
    assert.deepEqual([vb.cur.them, vb.cur.right], [true, null], "b sees that a has answered, not what");
    assert.ok(!JSON.stringify(vb.cur).includes(`"you":${va.cur.you}`));
    s.t += 3000;
    const both = s.t;
    vb = await answer(s, b, vb, n < 2);
    va = await see(s, a);
    score.a += 180;
    score.b += n < 2 ? 160 : 0;
    assert.deepEqual([va.last.n, va.last.you.ok, va.last.them.ok, va.last.them.pick, va.last.you.ms], [n, true, n < 2, vb.last.you.pick, 3000]);
    if (n < 4) assert.equal(va.cur.open, both + M.REVEAL_MS);
  }
  assert.deepEqual([va.state, vb.state, va.cur, va.left, va.rows.length], ["done", "done", null, null, 5]);
  assert.deepEqual([Q.smartSum(va.rows.map((r) => r.you)), Q.smartSum(va.rows.map((r) => r.them))], [{ right: 5, points: score.a }, { right: 2, points: score.b }]);
  assert.deepEqual([Q.smartWon(va), Q.smartWon(vb)], ["win", "loss"]);
  // neither player is ever sent a token but their own
  for (const [v, t] of [[va, b.token], [vb, a.token], [link, a.token]]) assert.ok(!JSON.stringify(v).includes(t));
});

test("the clock is the server's: early, late, second and stolen answers change nothing", async () => {
  const s = store();
  const { a, b } = await meet(s);
  let v = await see(s, a);
  await answer(s, a, v, true);
  assert.equal((await see(s, a)).cur.you, null, "before it opens");
  s.t = v.cur.open + 1000;
  v = await answer(s, a, v, false);
  const first = v.cur.you;
  v = await answer(s, a, v, true);
  assert.equal(v.cur.you, first, "the first answer stays");
  await assert.rejects(s.play({ do: "answer", code: a.code, token: "0".repeat(32), n: 0, pick: 1 }), M.SmartNo);
  await assert.rejects(s.play({ do: "see", code: a.code, token: "0".repeat(32) }), M.SmartNo);
  s.t = v.cur.close + M.GRACE_MS;
  const vb = await see(s, b);
  assert.deepEqual([vb.last.n, vb.last.you.pick, vb.last.you.points, vb.last.you.ms], [0, null, 0, 15_000], "time ran out");
  await s.play({ do: "answer", code: b.code, token: b.token, n: 0, pick: 0 });
  assert.equal((await see(s, b)).last.you.pick, null, "too late");
  assert.equal(vb.cur.open, s.t + M.REVEAL_MS);
});

test("a player who leaves: two questions without an answer end it for the one who stayed", async () => {
  const s = store();
  const { a, b } = await meet(s);
  let v = await see(s, a);
  for (let n = 0; n < 2; n++) {
    s.t = v.cur.open + 100;
    v = await answer(s, a, v, false);
    s.t = v.cur.close + M.GRACE_MS;
    v = await see(s, a);
  }
  assert.deepEqual([v.state, v.left, Q.smartWon(v), v.rows.length], ["done", "them", "win", 2]);
  assert.deepEqual([(await see(s, b)).left, Q.smartWon(await see(s, b))], ["you", "loss"]);
  const two = await meet(store());
  assert.equal(two.a.view.state, "wait");
  const e = store();
  const both = await meet(e);
  e.t += 10 * 60_000;
  const done = await see(e, both.a);
  assert.deepEqual([done.state, done.left, Q.smartWon(done)], ["done", "both", "tie"]);
});

test("the search: strangers meet on the same topic, never in two matches, never in one that was left", async () => {
  const s = store();
  const find = (topic, coin, me) => s.play({ do: "find", topic, coin, seen: [], ...(me && { code: me.code, token: me.token }) });
  const a = await find("trading", "bitcoin");
  assert.equal(a.view.state, "wait");
  s.t += 2000;
  assert.deepEqual([(await find("trading", "bitcoin", a)).code, s.db.size], [a.code, 2], "still waiting, in its own match");
  const b = await find("trading", "solana");
  assert.deepEqual([b.code, b.view.state, b.view.topic, b.view.them], [a.code, "meet", "trading", "bitcoin"]);
  assert.equal((await find("trading", "bitcoin", a)).view.state, "meet");
  assert.equal((await find("trading", "dogecoin")).view.state, "wait", "a match is taken once");
  // two at the same moment, each with a match of its own: the later goes to the earlier, whose match it is
  const t = store();
  const c = await t.play({ do: "find", topic: "bitcoin", coin: "a", seen: [] });
  t.db.delete("q:bitcoin");
  t.t += 5;
  const d = await t.play({ do: "find", topic: "bitcoin", coin: "b", seen: [] });
  assert.notEqual(c.code, d.code);
  t.db.set("q:bitcoin", { v: `${c.code}|${c.view.now}`, until: t.t + 7000 });
  assert.equal((await t.play({ do: "find", topic: "bitcoin", coin: "a", seen: [], code: c.code, token: c.token })).code, c.code, "the earlier stays");
  assert.equal(t.db.get("q:bitcoin").v.split("|")[0], c.code);
  const moved = await t.play({ do: "find", topic: "bitcoin", coin: "b", seen: [], code: d.code, token: d.token });
  assert.deepEqual([moved.code, moved.view.state], [c.code, "meet"]);
  assert.equal(t.db.get(`m:${d.code}`).v.b, "x", "and has closed its own");
  await assert.rejects(t.play({ do: "join", code: d.code, coin: "z" }), M.SmartNo);
  // a search that stopped asking is out of the queue in seconds
  const u = store();
  await u.play({ do: "find", topic: "bitcoin", coin: "a", seen: [] });
  u.t += (M.QUEUE_S + 1) * 1000;
  assert.equal((await u.play({ do: "find", topic: "bitcoin", coin: "b", seen: [] })).view.state, "wait");
});

test("someone searching on another topic: named, not joined; the player who goes there meets them at once", async () => {
  const s = store();
  const find = (topic, coin, me) => s.play({ do: "find", topic, coin, seen: [], ...(me && { code: me.code, token: me.token }) });
  const a = await find("bitcoin", "bitcoin");
  assert.deepEqual([a.view.state, a.view.near], ["wait", null]);
  s.t += 1000;
  const b = await find("trading", "solana");
  assert.deepEqual([b.view.state, b.view.topic, b.view.near], ["wait", "trading", "bitcoin"]);
  assert.equal((await find("bitcoin", "bitcoin", a)).view.near, "trading", "each hears of the other");
  s.t += 1000;
  await find("crypto", "dogecoin");
  assert.equal((await find("trading", "solana", b)).view.near, "bitcoin", "the one waiting longest");
  // the earlier player goes to the later one
  const went = await find("trading", "bitcoin", a);
  assert.deepEqual([went.code, went.view.state, went.view.topic, went.view.them], [b.code, "meet", "trading", "solana"]);
  assert.equal(s.db.get(`m:${a.code}`).v.b, "x", "its own place is closed");
  assert.ok(!s.db.has("q:bitcoin") && !s.db.has("q:trading"), "and neither is offered to anybody else");
  assert.equal((await find("trading", "solana", b)).view.state, "meet");
  // the one waiting there has gone by then: a place of its own on that topic
  const c = await find("bitcoin", "ripple");
  const alone = await find("trading", "ripple", c);
  assert.deepEqual([alone.code !== c.code, alone.view.state, alone.view.topic, alone.view.near], [true, "wait", "trading", "crypto"]);
  // someone sat down at its own place first: that game it is
  const d = await find("bitcoin", "a");
  await find("bitcoin", "b");
  const kept = await find("trading", "a", d);
  assert.deepEqual([kept.code, kept.view.state, kept.view.topic], [d.code, "meet", "bitcoin"]);
  // both go to the other at once: whoever is second finds the first at its own place
  const t = store();
  const go = (topic, me) => t.play({ do: "find", topic, coin: "", seen: [], ...(me && { code: me.code, token: me.token }) });
  const [x, y] = [await go("bitcoin"), await go("trading")];
  const [x2, y2] = [await go("trading", x), await go("bitcoin", y)];
  assert.deepEqual([x2.code, x2.view.state, y2.code, y2.view.state], [y.code, "meet", y.code, "meet"]);
});

test("a rematch nobody takes: the one who asked can leave, and the other cannot sit down to an empty seat", async () => {
  const s = store();
  const pair = await meet(s);
  await playOut(s, pair, 5);
  const next = await s.play({ do: "again", code: pair.a.code, token: pair.a.token });
  assert.equal(next.view.state, "wait");
  assert.equal((await see(s, pair.b)).again, true);
  assert.equal((await s.play({ do: "quit", code: next.code, token: next.token })).view.state, "gone");
  await assert.rejects(s.play({ do: "again", code: pair.b.code, token: pair.b.token }), /gone/);
  // a stranger, or the second player, cannot close a game; nor can the first one a game that has its two
  const two = await meet(s);
  for (const token of ["ab".repeat(16), two.b.token]) await assert.rejects(s.play({ do: "quit", code: two.a.code, token }), /gone/);
  assert.equal((await s.play({ do: "quit", code: two.a.code, token: two.a.token })).view.state, "play");
  // a search that was left is offered to nobody
  const gone = await s.play({ do: "find", topic: "bitcoin", coin: "bittensor", seen: [] });
  await s.play({ do: "quit", code: gone.code, token: gone.token });
  const alone = await s.play({ do: "find", topic: "bitcoin", coin: "ethereum", seen: [] });
  assert.equal(alone.view.state, "wait");
});

test("another game: the same two, new questions, whoever asks first", async () => {
  const s = store();
  const { a, b } = await meet(s);
  const ids = new Set();
  const finish = async (x, y) => {
    let v = await see(s, x);
    while (v.state === "play") {
      ids.add(v.cur.id);
      s.t = v.cur.open + 500;
      await answer(s, x, v, true);
      await answer(s, y, v, true);
      v = await see(s, x);
    }
    return v;
  };
  await assert.rejects(s.play({ do: "again", code: a.code, token: a.token }), M.SmartNo, "not while it is on");
  assert.deepEqual([(await finish(a, b)).again, ids.size], [false, 5]);
  const b2 = await s.play({ do: "again", code: b.code, token: b.token });
  assert.deepEqual([(await see(s, a)).again, (await see(s, b)).again], [true, false]);
  const a2 = await s.play({ do: "again", code: a.code, token: a.token });
  assert.deepEqual([a2.code, a2.view.state, a2.view.you, a2.view.them, b2.view.host], [b2.code, "meet", "bittensor", "ethereum", true]);
  await s.play({ do: "go", code: b2.code, token: b2.token });
  await finish(a2, b2);
  assert.equal(ids.size, 10, "no question twice");
  // a match is gone half an hour after it was opened
  s.t += M.KEEP_S * 1000;
  await assert.rejects(see(s, a2), M.SmartNo);
});

test("a game costs the store about 100 commands", async () => {
  const s = store();
  const { a, b } = await meet(s);
  let v = await see(s, a);
  while (v.state === "play") {
    // each player asks every 2.5 s while thinking and every second while waiting
    for (const [p, at] of [[a, 4000], [b, 8000]]) for (let t = 2500; t < at; t += 2500) await see(s, p);
    s.t = v.cur.open + 4000;
    await answer(s, a, v, true);
    for (let i = 0; i < 4; i++) await see(s, a);
    s.t = v.cur.open + 8000;
    await answer(s, b, v, true);
    v = await see(s, a);
  }
  assert.ok(s.n < 110, `${s.n}`);
});

/** The whole of a match: a right on `good` of the questions, b on none. */
async function playOut(s, { a, b }, good) {
  let v = await see(s, a);
  while (v.state === "play") {
    s.t = v.cur.open + 3000;
    await answer(s, a, v, v.cur.n < good);
    await answer(s, b, v, false);
    v = await see(s, a);
  }
  return v;
}

test("the leaderboard: a finished game counts once for each coin, one that was left for none", async () => {
  const s = store();
  const pair = await meet(s);
  assert.deepEqual(s.board(), {});
  const v = await playOut(s, pair, 5);
  assert.deepEqual([v.state, v.rows.map((r) => r.you.ok)], ["done", Array(5).fill(true)]);
  const iq = Q.smartIq(Q.smartSum(v.rows.map((r) => r.you)).points, 5);
  const want = { "bittensor|n": "1", "bittensor|q": String(iq), "ethereum|n": "1", "ethereum|q": "55" };
  assert.deepEqual(s.board(), want);
  // however often either of them asks again
  for (const p of [pair.a, pair.b, pair.b, pair.a]) await see(s, p);
  assert.deepEqual(s.board(), want);
  // one player leaves: over, and not counted
  const t = store();
  const left = await meet(t);
  t.t += 10 * 60_000;
  const over = await see(t, left.a);
  assert.ok(over.state === "done" && over.left, JSON.stringify(over).slice(0, 200));
  assert.deepEqual(t.board(), {});
  // a coin typed by hand has no id, and no row
  assert.deepEqual(B.boardAdd("", []), []);
  assert.deepEqual(B.boardAdd(null, []), []);
});

test("the leaderboard's rows: from the third game, named by us, the highest average first", () => {
  const names = { a: { sym: "A", name: "Aa" }, b: { sym: "B", name: "Bb" }, c: { sym: "C", name: "Cc" }, d: { sym: "D", name: "Dd" } };
  const named = (id) => names[id] ?? null;
  const raw = ["a|n", "3", "a|q", "301", "b|n", "9", "b|q", "1080", "c|n", "2", "c|q", "290", "d|n", "6", "d|q", "602", "spam|n", "50", "spam|q", "7250"];
  const rows = B.boardRows(raw, named);
  assert.deepEqual(rows, [{ id: "b", sym: "B", name: "Bb", iq: 120, games: 9 }, { id: "d", sym: "D", name: "Dd", iq: 100.3, games: 6 }, { id: "a", sym: "A", name: "Aa", iq: 100.3, games: 3 }]);
  // Upstash may answer with an object; nothing yet is no rows
  assert.deepEqual(B.boardRows({ "a|n": "3", "a|q": "301" }, named), [rows[2]]);
  for (const none of [[], null, {}, ["a|n", "3"], ["a|n", "x", "a|q", "1"]]) assert.deepEqual(B.boardRows(none, named), []);
  const many = Array.from({ length: 30 }, (_, i) => [`c${i}|n`, "3", `c${i}|q`, String(300 + i)]).flat();
  assert.equal(B.boardRows(many, (id) => ({ sym: id, name: id })).length, B.BOARD_ROWS);
});

test("only well-formed posts are read", () => {
  const code = "K7X2MQ";
  const token = "ab".repeat(16);
  const ok = (p) => assert.ok(M.parseSmartPost(p), JSON.stringify(p));
  const no = (p) => assert.equal(M.parseSmartPost(p), null, JSON.stringify(p));
  ok({ do: "new", topic: "crypto", coin: "", seen: [] });
  ok({ do: "join", code, coin: "0x-protocol" });
  ok({ do: "answer", code, token, n: 4, pick: 3 });
  assert.deepEqual(M.parseSmartPost({ do: "new", topic: "crypto", coin: "x", seen: ["crypto-1", "crypto-1", "crypto-99", "bitcoin-1", 7] }).seen, ["crypto-1"]);
  for (const p of [null, [], "x", { do: "nope" }, { do: "new", topic: "sports", coin: "x" }, { do: "new", topic: "crypto", coin: "Nice <b>words</b>" }, { do: "new", topic: "crypto", coin: "a|b" }, { do: "join", code: "k7x2mq", coin: "x" }, { do: "join", code: "K7X2MQ:9", coin: "x" }, { do: "go", code }, { do: "answer", code, token, n: 5, pick: 0 }, { do: "answer", code, token, n: 0, pick: 4 }, { do: "answer", code, token, n: 0, pick: "1" }, { do: "see", code: { $gt: "" } }]) no(p);
});

test("the score and its words", () => {
  assert.deepEqual([Q.smartPoints(true, 0), Q.smartPoints(true, 7500), Q.smartPoints(true, 15_000), Q.smartPoints(false, 0)], [200, 150, 100, 0]);
  // the crypto IQ: all wrong is the scale's one end, all right at once its other, half the points its middle
  assert.deepEqual([Q.smartIq(0), Q.smartIq(500), Q.smartIq(1000)], [Q.SMART_IQ[0], 100, Q.SMART_IQ.at(-1)]);
  // and it starts at 100, before the first question
  assert.equal(Q.smartIq(0, 0), 100);
  // a shared score is laid out in lines, the squares first so that the two rows stand under each other
  const [tao, eth] = [Q.SMART_COINS[4], Q.SMART_COINS[1]];
  const given = (points) => ({ pick: points === null ? null : 0, ok: points > 0, ms: 0, points: points ?? 0 });
  const say = (a, b, them = eth, left = null) => Q.smartShareText(tao, them, { rows: a.map((p, i) => ({ you: given(p), them: given(b[i]) })), left }, "https://www.joinswarm.ai/smart");
  const [good, bad] = [[200, 200, 0, 180, 200], [150, 0, 0, 0, null]];
  assert.equal(
    say(good, bad),
    `My crypto IQ: 125 🧠

TAO beat ETH
🟩🟩🟥🟩🟩 TAO 125
🟩🟥🟥🟥⬛ ETH 69

How smart is your bag?
https://www.joinswarm.ai/smart`,
  );
  const lines = (...a) => say(...a).split("\n");
  assert.deepEqual([lines(bad, good)[0], lines(bad, good)[2]], ["My crypto IQ: 69 🧠", "TAO lost to ETH"]);
  assert.equal(lines(good, good, tao)[2], "TAO tied TAO");
  assert.deepEqual(lines(bad, good, Q.MYSTERY).slice(2, 5), ["TAO lost to Mystery", "🟩🟥🟥🟥⬛ TAO 69", "🟩🟩🟥🟩🟩 Mystery 125"]);
  // whoever stayed won; nobody answered anything
  assert.deepEqual(lines([], [], eth, "them").slice(2, 5), ["TAO beat ETH", "TAO 100", "ETH 100"]);
});

test("the coins: eight tiles with our own logo files; CoinGecko's answers are read safely", () => {
  assert.equal(Q.SMART_COINS.length, 8);
  for (const c of Q.SMART_COINS) assert.match(coinMark(`cg:${c.id}`, c.sym).src ?? "", /^\/swarm\/coins\//, c.sym);
  const got = Q.parseCoinSearch({ coins: [{ id: "pepe", symbol: "pepe", name: "Pepe", thumb: "https://x/y.png" }, { id: "pepe", symbol: "PEPE", name: "again" }, { symbol: "NOID", name: "x" }, { id: "a", symbol: "", name: "x" }, { id: "z", symbol: "\u200bzz", name: "" }] });
  assert.deepEqual(got, [{ id: "pepe", sym: "PEPE", name: "Pepe" }, { id: "z", sym: "ZZ", name: "ZZ" }]);
  assert.equal(Q.parseCoinSearch({ coins: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, symbol: `C${i}`, name: "c" })) }).length, 8);
  assert.deepEqual(Q.parseCoinSearch({ coins: [] }), []);
  for (const bad of [null, {}, [], { error: "x" }]) assert.throws(() => Q.parseCoinSearch(bad));
  // the other player's coin gets its name from CoinGecko, by exactly the id they sent, or none
  assert.deepEqual(Q.parseCoinRow([{ id: "pepe", symbol: "pepe", name: "Pepe" }], "pepe"), { id: "pepe", sym: "PEPE", name: "Pepe" });
  for (const raw of [[], null, { error: 1 }, [{ id: "other", symbol: "x", name: "y" }]]) assert.equal(Q.parseCoinRow(raw, "pepe"), Q.MYSTERY);
});

test("the page: two players only, no filler line, no dash, posts to our own endpoint, the questions kept from the browser", () => {
  const files = [`${PAGE}page.tsx`, ...readdirSync(new URL(`${PAGE}_components/`, root)).map((f) => `${PAGE}_components/${f}`)];
  for (const f of files) assert.doesNotMatch(read(f), /[\u2013\u2014]|taostats|martinezaccess|coming soon|lifetime/i, f);
  const asks = files.filter((f) => /\bfetch\(|sendBeacon|XMLHttpRequest|WebSocket|EventSource/.test(read(f))).map((f) => f.split("/").at(-1));
  assert.deepEqual(asks.sort(), ["CoinPick.tsx", "SmartBoard.tsx", "useCoin.ts", "useMatch.ts"]);
  for (const [f, what] of [["CoinPick.tsx", /fetch\(CG_SEARCH_URL \+ encodeURIComponent\(q\), \{ signal: ctl\.signal, credentials: "omit", referrerPolicy: "no-referrer" \}\)/], ["useCoin.ts", /fetch\(CG_COIN_URL \+ encodeURIComponent\(id!\), \{ signal: ctl\.signal, credentials: "omit", referrerPolicy: "no-referrer" \}\)/], ["useMatch.ts", /fetch\(SMART_API, \{ method: "POST"/], ["SmartBoard.tsx", /fetch\(after \? `\$\{SMART_API\}\?after=\$\{after\}` : SMART_API, \{ signal/]]) {
    const text = read(`${PAGE}_components/${f}`);
    assert.match(text, what, f);
    assert.equal((text.match(/\bfetch\(/g) || []).length, 1, f);
  }
  // the answers never ship with the page: the browser's files take only types from the server's
  for (const f of [...files.slice(1), "lib/hub/smart.ts"]) assert.doesNotMatch(read(f), /import (?!type)[^;]*(?:smartQuestions|smartMatch|smartStore)/, f);
  assert.ok(read("lib/hub/smartStore.ts").startsWith('import "server-only";'));
  // without the store: closed, and in no search result
  assert.match(read("app/(swarm)/swarm/sitemap.xml/route.ts"), /smartOpen \? \[\{ path: "\/smart" \}\]/);
  assert.match(read(`${PAGE}page.tsx`), /smartOpen \? \{\} : \{ robots: \{ index: false \} \}/);
  const page = read(`${PAGE}page.tsx`);
  // Jesus, Dec 22, 2026, on "Two holders. Five questions." under the headline: "really unnecessary slop"
  assert.doesNotMatch(files.map(read).join("\n"), /Two holders|start at 100/);
  const constant = (name) => new RegExp(`const ${name} =\\s*"([^"]*)";`).exec(page)[1];
  assert.ok(constant("TITLE").length <= 60 && constant("DESCRIPTION").length <= 155, `${constant("DESCRIPTION").length}`);
  const png = readFileSync(new URL("public/brand/swarm/social/swarm-smart-og-1200x630.png", root));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.doesNotMatch(read(`${PAGE}_components/smart.css`).replace(/\/\*[\s\S]*?\*\//g, ""), /--swarm-gold|#F5C542/i);
});
