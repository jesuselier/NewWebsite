// A team that went silent on X (Jesus, Dec 28, 2026: "if a project hasn't posted on their x in a while thats a red flag /
// inactivity should be colored in red and factored into score"): the date in a post's number, who is asked about and
// when, and that nobody is called quiet on a missing or an old reading.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { daysQuiet, dueOf, facesDue, newerPosts, pointWords, postShare, postTime, postTone, postWords, readPosts } from "../lib/hub/xPosts.ts";
import { scoreOf, SCORE_PARTS } from "../lib/hub/holdScore.ts";
import { aheadOf, compareRows } from "../lib/hub/subnetCompare.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28, 21);
const S = (ms) => Math.floor(ms / 1000);
/** A post's number at a time, as X makes them. */
const idAt = (ms) => String(BigInt(ms - 1_288_834_974_657) << 22n);

test("a post's number holds its time", () => {
  // two real posts, with the times X gives for them
  assert.equal(S(postTime("2132790882604876028", NOW)), S(Date.parse("2026-12-15T10:52:26Z")));
  assert.equal(S(postTime("2137162065911451816", NOW)), S(Date.parse("2026-12-27T12:21:57Z")));
  for (const bad of [undefined, null, 2132790882604876028, "", "abc", "123", "-2132790882604876028", idAt(NOW + 2 * DAY)]) assert.equal(postTime(bad, NOW), null, String(bad));
});

test("X's answer: the newest post of each account that has one, and nothing made up for the rest", () => {
  const book = readPosts({ data: [{ id: "1", username: "Lium_io", most_recent_tweet_id: idAt(NOW - 13 * DAY) }, { id: "2", username: "never_posted" }, { id: "3", username: "newer", most_recent_post_id: idAt(NOW - DAY) }], errors: [{ value: "gone", title: "Not Found Error" }] }, NOW);
  assert.deepEqual(book, { lium_io: [S(NOW - 13 * DAY), S(NOW)], newer: [S(NOW - DAY), S(NOW)] });
  assert.deepEqual(readPosts({ errors: [{ value: "gone" }] }, NOW), {});
  for (const bad of [null, {}, { title: "Unauthorized" }, "x"]) assert.throws(() => readPosts(bad, NOW), /not a list/);
});

test("green for two weeks, orange to a month, then red; the words and the points say the same", () => {
  assert.deepEqual([0, 13, 14, 29, 30, 400].map(postTone), ["good", "good", "mid", "mid", "risk", "risk"]);
  assert.deepEqual([0, 13, 14, 47, 60, 400].map((d) => postWords(d)), ["Active on X", "Active on X", "Quiet for 14 days", "Quiet for 47 days", "Quiet for 2 months", "Quiet for 13 months"]);
  assert.deepEqual([0, 13, 14, 29, 30, 59, 60, 400].map(pointWords), ["+10", "+10", "0", "0", "-10", "-10", "-20", "-20"]);
  assert.deepEqual([0, 14, 22, 30, 90].map(postShare), [1, 1, 0.5, 0, 0]);
});

test("nobody is called quiet on a missing or an old reading", () => {
  const seen = (post, asked) => [S(NOW - post * DAY), S(NOW - asked * DAY)];
  assert.equal(daysQuiet(undefined, NOW), null);
  assert.equal(daysQuiet([0, S(NOW)], NOW), null, "X named no post: not known, not silent since 1970");
  assert.equal(daysQuiet(seen(47, 1), NOW), 47);
  assert.equal(daysQuiet(seen(47, 8), NOW), null, "asked too long ago to say so");
  assert.equal(daysQuiet(seen(12, 11), NOW), 12, "a post 12 days ago is recent whenever it was read");
  const row = { netuid: 1, started: true, priceTao: 0.1, marketCapTao: 100_000, poolTao: 50_000, alphaInTao: 500_000, feeRate: 33, registeredAt: 5, protectedDaysLeft: null, deregRank: 100, thinPool: false };
  const of = (quiet) => scoreOf({ row, raw: { n: 1, reg: 5, perDay: 2_000, team: [1_000, 1_000, 0], whale: 10, emitted: 100, tax: 0.0005, gamma: 0, used: 0 }, money: null, change: 0, flow7d: 0, quiet, line: 120, taoUsd: 200 });
  const i = SCORE_PARTS.findIndex((p) => p.key === "posts");
  assert.deepEqual([of(null).parts[i].got, of(null).parts[i].tone, of(null).parts[i].w], [null, undefined, ["Not known"]]);
  assert.deepEqual([of(3).score - of(null).score, of(47).score - of(null).score, of(77).score - of(null).score], [SCORE_PARTS[i].max, -10, SCORE_PARTS[i].off], "on top of the rest, or off it");
  assert.equal(of(47).parts[i].tone, "risk");
});

test("only accounts whose answer could have changed are asked about: each one costs", () => {
  const at = (post, asked) => [S(NOW - post * DAY), S(NOW - asked * DAY)];
  const book = { fresh: at(2, 2), turned: at(15, 13), quiet: at(40, 1), quietagain: at(40, 4), none: [0, S(NOW - DAY)], noneagain: [0, S(NOW - 4 * DAY)] };
  assert.deepEqual(dueOf(["Fresh", "turned", "quiet", "quietAgain", "none", "noneAgain", "NewOne", "newone"], book, NOW), ["turned", "quietagain", "noneagain", "newone"]);
});

test("a team the news saw posting is not asked about, and a name or a picture is read again after a month", () => {
  const book = { a: [S(NOW - 40 * DAY), S(NOW - 4 * DAY)], b: [S(NOW - DAY), S(NOW - DAY)] };
  const next = newerPosts(book, [{ by: "a", at: NOW - 60_000 }, { by: "b", at: NOW - 3 * DAY }, { by: "unknown", at: NOW }], NOW);
  assert.deepEqual(next, { a: [S(NOW - 60_000), S(NOW)], b: book.b });
  assert.deepEqual([dueOf(["a", "b"], book, NOW), dueOf(["a", "b"], next, NOW)], [["a"], []]);
  assert.equal(newerPosts(next, [{ by: "a", at: NOW - 60_000 }], NOW), next, "nothing newer: the same book, not written again");
  const face = (days) => ["1", "A", "a", "", S(NOW - days * DAY)];
  assert.deepEqual(facesDue(["A", "b", "c", "d"], { a: face(2), b: face(31) }, { d: [0, S(NOW - DAY)] }, NOW), ["b", "c"]);
});

test("on the comparison the one that posted recently is ahead", () => {
  const side = (size) => ({ tiles: [], facts: [{ key: "posts", label: "Social score", tone: postTone(size), value: [pointWords(size)], size, note: [] }], score: null });
  const row = compareRows(side(3), side(47)).know[0];
  assert.deepEqual([row.label, row.more, row.a.w, row.b.w, row.b.tone, row.b.level], ["Social score", -1, ["+10"], ["-10"], "risk", 1]);
  const say = (w) => w.join("");
  assert.deepEqual([aheadOf(row, say), aheadOf(compareRows(side(33), side(47)).know[0], say), aheadOf(compareRows(side(3), side(9)).know[0], say)], ["a", null, null], "of two silent ones neither is ahead, nor of two recent ones");
});

test("silence is red in words, not only in its bar (his words: \"inactivity should be colored in red\")", () => {
  const css = read("app/(swarm)/swarm/subnets/_components/subnets.css");
  assert.match(css, /\.sb-c b\[data-hot\], \.sn \.vs-g td b\[data-hot\], \.sn \.sf-list strong\[data-hot\] \{ color: var\(--dn\); \}/);
  for (const f of ["ScoreBoard", "Compare", "SubnetFacts"]) assert.match(read(`app/(swarm)/swarm/subnets/_components/${f}.tsx`), /data-hot=\{/, f);
  assert.match(read("app/(swarm)/swarm/subnets/_components/Glance.tsx"), /<b data-tone=\{postTone\(s\.post\)\}>\{pointWords\(s\.post\)\}/);
});

process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.X_API_TOKEN = "k";
register("./hub-node-hooks.mjs", import.meta.url);

test("the tick asks X once, keeps what it knew, and a second call or a failure costs nothing more", async () => {
  const kept = new Map();
  const asked = [];
  let answer = 200;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.x.com/")) return Response.json(JSON.parse(init.body).map(([c, k, v, nx]) => ({ result: c === "GET" ? (kept.get(k) ?? null) : c === "MGET" ? [kept.get(k) ?? null] : nx === "NX" && kept.has(k) ? null : (kept.set(k, v), "OK") })));
    asked.push(String(url));
    assert.equal(init.headers.Authorization, "Bearer k");
    assert.equal(init.redirect, "error");
    const names = new URL(url).searchParams.get("usernames").split(",");
    return answer === 200 ? Response.json({ data: names.map((username) => ({ id: `1${username.slice(5)}`, name: `The ${username}`, username, profile_image_url: "https://pbs.twimg.com/profile_images/12/a-B_c_normal.jpg", most_recent_tweet_id: idAt(Date.now() - 40 * DAY) })) }) : Response.json({ title: "no" }, { status: answer });
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const { postTick } = await import("../lib/hub/sources-posts.ts");
    const { takeReady } = await import("../lib/hub/ready.ts");
    const names = Array.from({ length: 116 }, (_, i) => `Team_${i}`);
    assert.equal(await postTick(names, Date.now() + 9_000), 116);
    assert.equal(asked.length, 2, "a hundred accounts a request");
    assert.ok(asked.every((u) => new URL(u).searchParams.get("usernames").split(",").length <= 100 && u.endsWith("user.fields=most_recent_tweet_id,profile_image_url")));
    const [ready] = await takeReady(["posts"]);
    assert.equal(Object.keys(JSON.parse(ready.body)).length, 116);
    // the same answer says how each account shows itself, for the news
    const faces = JSON.parse((await takeReady(["faces"]))[0].body);
    assert.deepEqual([Object.keys(faces).length, faces.team_7.slice(0, 4)], [116, ["17", "The team_7", "team_7", "12/a-B_c_normal.jpg"]]);
    assert.equal(await postTick(names, Date.now() + 9_000), 0, "nothing is due");
    // one that was just added is asked about at once, and alone
    assert.equal(await postTick([...names, "another"], Date.now() + 9_000), 1);
    assert.equal(asked.length, 3);
    assert.equal(new URL(asked[2]).searchParams.get("usernames"), "another");
    // another one, and X refuses: what was known stays
    answer = 402;
    assert.equal(await postTick([...names, "another", "last"], Date.now() + 9_000), 0);
    assert.equal(await postTick([...names, "another", "last"], Date.now() + 9_000), 0);
    assert.equal(asked.length, 4, "refused once, not asked again until the next turn");
    assert.equal(Object.keys(JSON.parse((await takeReady(["posts"]))[0].body)).length, 117);
    delete process.env.X_API_TOKEN;
    kept.clear();
    assert.equal(await postTick(names, Date.now() + 9_000), 0, "without a key nobody is asked");
    assert.equal(asked.length, 4);
  } finally {
    console.warn = warn;
  }
});

test("before the first reading nothing of it is on a page: no column, row or rule that only says Not known", () => {
  const dir = "app/(swarm)/swarm/subnets/";
  assert.match(read(`${dir}_components/ScoreBoard.tsx`), /const cols = useMemo\(\(\) => COLS\.filter\(\(c\) => !ON_TOP\.includes\(c\.key\) \|\| rows\.some\(\(r\) => r\.cells\[c\.i\]\.x !== null\)\), \[rows\]\);/);
  assert.doesNotMatch(read(`${dir}_components/ScoreBoard.tsx`), /\{COLS\.map/);
  assert.match(read(`${dir}_components/SubnetFacts.tsx`), /filter\(\(p\) => !ON_TOP\.includes\(p\.key\) \|\| p\.x !== null\)/);
  assert.match(read(`${dir}_views/Scores.tsx`), /filter\(\(p, i\) => !ON_TOP\.includes\(p\.key\) \|\| rows\.some/);
  assert.match(read(`${dir}_components/Glance.tsx`), /s\?\.post == null \? null : <div>/);
});

test("members only: the free pages and what the visitor's browser gets know nothing of it", () => {
  const src = read("lib/hub/sources-subnet-pages.ts");
  const free = src.slice(src.search(/export const getSubnetOverview/), src.indexOf("export async function getMemberOverview"));
  const page = src.slice(src.indexOf("export const getSubnetPage"), src.indexOf("export const getMemberSubnetPage"));
  for (const s of [free, page]) assert.doesNotMatch(s, /getPosts|daysQuiet|post:/);
  assert.doesNotMatch(src, /postTick/, "a page never asks X");
  assert.equal([...read("lib/hub/sources-posts.ts").matchAll(/await fetch\(/g)].length, 1);
});
