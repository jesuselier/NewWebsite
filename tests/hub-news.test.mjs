// The teams' own posts on X in the Terminal (Jesus, Dec 29, 2026: "a consistent news feed of x news onto the terminal" /
// "leave replies out"): what X is asked and what that can cost, whose post is shown, and that nothing of it is there
// without the key or for a visitor.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import * as N from "../lib/hub/news.ts";
import * as T from "../lib/hub/terminal.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const W = "app/(swarm)/swarm/";
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 29, 21);
const S = (ms) => Math.floor(ms / 1000);
const idAt = (ms) => String(BigInt(ms - 1_288_834_974_657) << 22n);
const post = (by, ago, more = {}) => ({ id: idAt(NOW - ago), by, at: NOW - ago, text: "words", ok: S(NOW), ...more });

test("X is asked for the teams' own posts only: no replies, no reposts, in as few questions as its length allows", () => {
  assert.equal(N.queryOf(["7", "8"]), "(from:7 OR from:8) -is:reply -is:retweet");
  const names = Array.from({ length: 135 }, (_, i) => `team_${i}`);
  // by their numbers on X, the longest there are: a team that renames its account is still found (Dec 31, 2026: Leadpoet was not)
  const idOf = new Map([...names, "new"].map((n, i) => [n, String(2_000_000_000_000_000_000n + BigInt(i))]));
  const asks = N.asksOf([...names, "team_3"], {}, NOW, idOf);
  assert.deepEqual(asks.flatMap((a) => a.handles).sort(), [...names].sort(), "each account once");
  assert.ok(asks.every((a) => N.queryOf(a.handles.map((h) => idOf.get(h))).length <= 512 && a.from === S(NOW - 6 * DAY)));
  assert.ok(asks.length <= 8, `${asks.length} questions`);
  // one that was read up to another time is asked about on its own; the rest is not paid for again
  const was = Object.fromEntries(names.map((n, i) => [n, S(NOW) - (i ? 200 : 9_000)]));
  const next = N.asksOf([...names, "new"], was, NOW, idOf);
  assert.deepEqual([...new Set(next.map((a) => S(NOW) - a.from))].sort((a, b) => a - b), [320, 9_120, 6 * 86_400]);
  assert.deepEqual(next.filter((a) => S(NOW) - a.from === 9_120).map((a) => a.handles), [["team_0"]]);
  // and once an hour the whole UTC day, for a post X's search came to know late: X charges for each one once in that day
  const again = N.asksOf(names, was, NOW, idOf, true);
  assert.deepEqual([...new Set(again.map((a) => a.from))], [S(Date.UTC(2026, 11, 29))]);
  const midnight = Date.UTC(2026, 11, 29);
  assert.equal(N.asksOf(["team_1"], { team_1: S(midnight) - 30 }, midnight + 60_000, idOf, true)[0].from, S(midnight) - 150, "and never less than what is new");
});

test("an answer is read as X means it: the whole of a long post, what its links say, whose it is; anything else is not shown", () => {
  const got = N.readNews({
    data: [
      { id: idAt(NOW - 1000), author_id: "7", text: "Short one &amp; done https://t.co/abc1", entities: { urls: [{ url: "https://t.co/abc1", display_url: "chutes.ai/new" }, { url: "javascript:x", display_url: "no" }] }, edit_history_tweet_ids: ["5", idAt(NOW - 1000)] },
      { id: idAt(NOW - 2000), author_id: "7", text: "Beginning", note_tweet: { text: "Beginning and the rest &lt;b&gt;" } },
      { id: idAt(NOW - 3000), author_id: "99", text: "somebody else" },
      { id: "x", author_id: "7", text: "no number" },
      { id: idAt(NOW - 4000), author_id: "7", text: " " },
    ],
    meta: { result_count: 5, next_token: "n2" },
  }, new Map([["7", "chutes_ai"]]), NOW);
  assert.deepEqual(got.posts.map((p) => [p.by, p.text, p.links]), [["chutes_ai", "Short one & done https://t.co/abc1", { abc1: "chutes.ai/new" }], ["chutes_ai", "Beginning and the rest <b>", undefined]]);
  assert.deepEqual([got.old, got.count, got.next], [["5"], 5, "n2"]);
  assert.deepEqual(N.readNews({ meta: { result_count: 0 } }, new Map(), NOW), { posts: [], old: [], count: 0, next: null });
  for (const bad of [null, {}, { title: "Unauthorized" }, "x"]) assert.throws(() => N.readNews(bad, new Map(), NOW), /not a page/);
  const faces = N.readFaces({ data: [{ id: "7", username: "Chutes_AI", name: "Chutes &amp; co", profile_image_url: "https://pbs.twimg.com/profile_images/19/aB-9_normal.jpg" }, { id: "8", username: "odd", name: " ", profile_image_url: "https://evil.test/profile_images/../x.svg" }, { username: "no_id" }, { id: "9", username: "a_stranger", name: "x" }] }, NOW, new Map([["7", "chutes_ai"], ["8", "older"]]));
  assert.deepEqual(faces, { chutes_ai: ["7", "Chutes & co", "Chutes_AI", "19/aB-9_normal.jpg", S(NOW)], older: ["8", "odd", "odd", "", S(NOW)] });
  assert.deepEqual(N.renamedIn(faces), { older: "odd" }, "the ones with another name by now, and nobody else");
  assert.equal(N.faceUrl("19/aB-9_normal.jpg"), "https://pbs.twimg.com/profile_images/19/aB-9_bigger.jpg");
});

test("a week of posts is kept, and a quiet team's last three for a month; a deleted, edited or former team's one goes", () => {
  const posts = [post("a", 1000), post("a", 2 * DAY), ...[8, 9, 10, 11].map((d) => post("b", d * DAY)), post("b", 40 * DAY), post("gone", 1000 + 1), post("a", 3 * DAY)];
  const kept = N.keepNews(posts.slice(0, 4), posts.slice(3), new Set([posts[1].id]), new Set(["a", "b"]), NOW);
  assert.deepEqual(kept.map((p) => [p.by, Math.round((NOW - p.at) / DAY)]), [["a", 0], ["a", 3], ["b", 8], ["b", 9], ["b", 10]]);
  assert.equal(N.keepNews(Array.from({ length: 900 }, (_, i) => post("a", i * 1000)), [], new Set(), new Set(["a"]), NOW).length, N.KEEP_MOST);
});

test("a post deleted on X comes down here; when X's page finds nothing at all, nothing does", () => {
  const seen = (by, h) => post(by, h * 3_600_000, { ok: S(NOW) - h * 3_600 });
  const posts = [seen("a", 1), seen("b", 13), seen("c", 30), seen("d", 2), seen("e", 3)];
  assert.deepEqual(N.checksOf(posts, NOW, 9).map((p) => p.by), ["c", "b", "d", "a"], "the longest unseen first, and two just seen");
  assert.deepEqual(N.checksOf(posts, NOW, 1).map((p) => p.by), ["c", "d", "a"]);
  assert.deepEqual(N.checksOf([posts[0]], NOW, 9), []);
  const of = (x) => { const { gone, there } = N.goneOf(Object.entries(x).map(([id, status]) => ({ id, status }))); return [[...gone], [...there]]; };
  assert.deepEqual(of({ a: 404, b: 200, c: 0, d: 500, e: 403 }), [["a", "e"], ["b"]]);
  assert.deepEqual(of({ a: 404, b: 404 }), [[], []]);
});

test("the browser gets the posts of teams we can name, and none of our own notes", () => {
  const book = { at: 5, posts: [post("a", 1, { links: { x: "y" } }), post("b", 2), post("c", 3)], read: { a: 1 }, nets: { a: [64], c: [] } };
  const view = N.newsView(book, { a: ["7", "Chutes", "Chutes_ai", "1/p.jpg", 9], c: ["8", "C", "C", "", 9] });
  assert.deepEqual(view, { at: 5, posts: [{ id: book.posts[0].id, by: "a", at: NOW - 1, text: "words", links: { x: "y" } }], who: { a: ["Chutes", "Chutes_ai", "1/p.jpg", [64]] } });
});

test("a post's words stay as they are; links, names, tags and tickers go where X sends them", () => {
  const parts = (t, l) => N.partsOf(t, l);
  assert.deepEqual(parts("Hi @chutes_ai, $TAO is #1 in #AI: https://t.co/ab https://t.co/cd!", { ab: "x.com/a" }), [
    "Hi ", ["@chutes_ai", "https://x.com/chutes_ai"], ", ", ["$TAO", "https://x.com/search?q=%24TAO"], " is #1 in ", ["#AI", "https://x.com/hashtag/AI"], ": ", ["x.com/a", "https://t.co/ab"], " ", ["t.co/cd", "https://t.co/cd"], "!",
  ]);
  for (const t of ["mail me@site.com", "$1,000 and $5M", "a#b", "<script>alert(1)</script>", ""]) assert.deepEqual(parts(t), t ? [t] : []);
  // put back together it is the same text, whatever is in it
  const all = "One\n\ntwo @a_b $ABC #tag & https://t.co/zz end";
  assert.equal(parts(all).map((x) => (typeof x === "string" ? x : x[0].startsWith("t.co") ? x[1] : x[0])).join(""), all);
});

// ---------- asking X

process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.X_API_TOKEN = "k";
register("./hub-node-hooks.mjs", import.meta.url);

test("X is asked every NEWS_MS at most, only for what is new, and never past the month's limit; without a key not at all", async () => {
  const kept = new Map();
  const hash = new Map();
  const asked = [];
  const looked = [];
  const told = [];
  const began = Date.now();
  let answer = () => ({ data: [{ id: idAt(began - 60_000), author_id: "1", text: "New" }], meta: { result_count: 1 } });
  let looks = () => 200;
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.host === "publish.x.com") return looked.push(u.searchParams.get("url")), new Response("{}", { status: looks(u.searchParams.get("url")) });
    if (u.host !== "api.x.com") {
      return Response.json(JSON.parse(init.body).map(([c, k, ...v]) => {
        told.push([c, k, ...v.map((x) => String(x).slice(0, 20))].join(" "));
        if (c === "GET") return { result: kept.get(k) ?? null };
        if (c === "MGET") return { result: [k, ...v].map((x) => kept.get(x) ?? null) };
        if (c === "HGET") return { result: hash.get(v[0]) ?? null };
        if (c === "HMGET") return { result: v.map((f) => hash.get(f) ?? null) };
        if (c === "HSET") return hash.set(v[0], String(v[1])), { result: 1 };
        if (c === "HINCRBY") return hash.set(v[0], String(Number(hash.get(v[0]) ?? 0) + v[1])), { result: 1 };
        if (c === "EXPIRE") return { result: 1 };
        assert.equal(c, "SET");
        return { result: v[1] === "NX" && kept.has(k) ? null : (kept.set(k, v[0]), "OK") };
      }));
    }
    asked.push(u.searchParams);
    assert.deepEqual([init.headers.Authorization, init.redirect], ["Bearer k", "error"]);
    const got = answer(u.searchParams);
    return typeof got === "number" ? Response.json({ title: "no" }, { status: got }) : Response.json(got);
  };
  const warn = console.warn;
  const said = [];
  console.warn = (x) => said.push(x);
  const turn = () => kept.delete("smart:local:news:turn");
  const month = new Date().toISOString().slice(0, 7);
  const none = () => ({ meta: { result_count: 0 } });
  // another server: it wrote something, and says so
  const elsewhere = async (put, book) => (await put([{ name: "news", at: 1, body: JSON.stringify(book) }]), hash.set("made", `${Math.random()}`));
  try {
    const { newsTick, newsLooks, newsDue, getNews, newsOn, MONTH_MOST } = await import("../lib/hub/sources-news.ts");
    const { putReady, takeReady } = await import("../lib/hub/ready.ts");
    const book = async () => JSON.parse((await takeReady(["news"]))[0].body);
    const teams = [[64, "Chutes_ai", "1", "Chutes"], [51, "lium_io", "2", "Lium"], [4, "nobody", "3", "Nobody"]];
    const go = (all = teams) => newsTick(all, Date.now() + 9_000);
    assert.deepEqual([newsOn(), newsDue()], [true, true]);
    assert.equal(await go(), 0, "whose a post is is not known yet");
    assert.equal(asked.length, 0);
    assert.equal(newsDue(), false, "this server just asked");
    const face = (id, h) => [id, h, h, "", S(Date.now())];
    await putReady([{ name: "faces", at: 1, body: JSON.stringify({ chutes_ai: face("1", "Chutes_ai"), lium_io: face("2", "lium_io") }) }]);
    turn();
    assert.equal(await go(), 1);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].get("query"), "(from:1 OR from:2) -is:reply -is:retweet", "an account X does not know is left out");
    assert.equal(Date.parse(asked[0].get("start_time")) <= Math.floor(began / DAY) * DAY, true, "all of the day");
    assert.deepEqual([asked[0].has("expansions"), asked[0].get("tweet.fields"), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(asked[0].get("start_time"))], [false, "author_id,entities,note_tweet", true], "expansions cost extra");
    assert.equal(await go(), 0, "the turn is taken");
    assert.equal(asked.length, 1);
    const view = await getNews();
    assert.deepEqual([view.posts.length, view.who.chutes_ai[3]], [1, [64]]);
    assert.equal(hash.get(month), "1");
    // the same post again is not counted again; the question begins where the last one ended; and a round without a post is two commands
    turn();
    const [was, before] = [told.length, await book()];
    const from = told.length;
    assert.equal(await go(), 0);
    assert.deepEqual(told.slice(from).map((x) => x.split(" ")[0]), ["SET", "HMGET"], `${was}`);
    assert.ok(Date.now() - Date.parse(asked[1].get("start_time")) < 130_000);
    assert.equal(hash.get(month), "1");
    assert.deepEqual(await book(), before, "nothing is written when nothing is new");
    // what another server read is here with the next question, whoever's turn it is
    await elsewhere(putReady, { ...before, posts: [{ ...before.posts[0], id: idAt(began - 50_000), at: began - 50_000, text: "Theirs" }, ...before.posts] });
    assert.equal(await go(), 0);
    assert.deepEqual((await getNews()).posts.map((p) => p.text), ["Theirs", "New"]);
    await elsewhere(putReady, before);
    // X says no: what is there stays, the time is asked about again, and X is left alone for a while
    answer = () => 402;
    turn();
    assert.equal(await go(), 0);
    assert.deepEqual(await book(), before);
    assert.match(said.at(-1), /X answered 402/);
    assert.equal(told.at(-2), "EXPIRE smart:local:news:turn 900");
    // one bad name: the others are still read
    answer = (q) => (q.get("query").includes("from:2") ? 400 : { data: [{ id: idAt(began - 30_000), author_id: "1", text: "Two" }, { id: idAt(began - 31_000), author_id: "77", text: "not ours" }], meta: { result_count: 2 } });
    turn();
    assert.equal(await go(), 1);
    assert.equal(hash.get(month), "3", "one that is not ours to show was paid for too");
    // a second page that does not come: the first is kept, and that time asked about again
    const held = (await book()).read;
    answer = (q) => (q.has("next_token") ? 503 : { data: [{ id: idAt(began - 20_000), author_id: "2", text: "Three" }], meta: { result_count: 1, next_token: "p2" } });
    turn();
    assert.equal(await go(), 1);
    assert.deepEqual([(await book()).posts.length, (await book()).read], [3, held]);
    // a post X no longer has
    answer = none;
    const aged = await book();
    await elsewhere(putReady, { ...aged, posts: aged.posts.map((p, i) => (i !== 1 ? { ...p, ok: p.ok - 50_000 } : p)) });
    looks = (u) => (u.endsWith(aged.posts[1].id) ? 200 : 404);
    // X itself is asked before one is taken down: the first one is only not found because its team has a new name
    answer = () => ({ data: [{ id: aged.posts[0].id, author_id: "2" }], includes: { users: [{ id: "2", username: "Lium_Labs", name: "Lium Labs" }] }, errors: [{ resource_id: aged.posts[2].id }] });
    const byNumber = asked.length;
    assert.equal(await newsLooks(), 1);
    assert.deepEqual([asked.length - byNumber, asked.at(-1).get("ids").split(",").sort(), asked.at(-1).get("expansions")], [1, [aged.posts[0].id, aged.posts[2].id].sort(), "author_id"]);
    assert.deepEqual((await getNews()).who.lium_io.slice(0, 2), ["Lium Labs", "Lium_Labs"]);
    assert.equal(JSON.parse((await takeReady(["faces"]))[0].body).lium_io[2], "Lium_Labs");
    answer = none;
    assert.deepEqual((await book()).posts.map((p) => p.text), ["Three", "Two"]);
    assert.equal(looked.length, 3);
    assert.equal(await newsLooks(), 0, "a few, now and then");
    assert.equal(looked.length, 3);
    // a team that left takes its posts with it
    turn();
    await go([[51, "lium_io", "2", "Lium"]]);
    assert.deepEqual((await book()).posts.map((p) => p.text), ["Three"]);
    // the month's limit
    hash.set(month, String(MONTH_MOST));
    turn();
    const n = asked.length;
    assert.equal(await go(), 0);
    assert.equal(asked.length, n);
    assert.match(said.at(-1), /used up/);
    assert.ok(MONTH_MOST * 0.005 <= 25);
    // X takes 450 questions a quarter of an hour: every account's (eight, the first test), asked this often, are little more than half of them
    assert.ok((900_000 / N.NEWS_MS) * 8 <= 250);
    delete process.env.X_API_TOKEN;
    turn();
    assert.deepEqual([newsOn(), newsDue()], [false, false]);
    assert.equal(await go(), 0);
    assert.equal(asked.length, n);
  } finally {
    console.warn = warn;
    process.env.X_API_TOKEN = "k";
  }
});

test("an answer is said once: a browser that has it gets nothing but that it has", async () => {
  const { answerOnce } = await import("../lib/hub/sameAnswer.ts");
  const ask = (have) => new Request("https://x.test", have ? { headers: { "X-Have": have } } : {});
  const head = { "Cache-Control": "private, no-store" };
  const one = answerOnce(ask(), { a: 1 }, head);
  const mark = one.headers.get("X-Mark");
  assert.deepEqual([one.status, await one.json(), one.headers.get("Cache-Control"), one.headers.get("Content-Type")], [200, { a: 1 }, "private, no-store", "application/json"]);
  const same = answerOnce(ask(mark), { a: 1 }, head);
  assert.deepEqual([same.status, await same.text(), same.headers.get("X-Mark"), same.headers.get("Cache-Control")], [204, "", mark, "private, no-store"]);
  assert.equal(answerOnce(ask(mark), { a: 2 }, head).status, 200);
});

test("members only, and not from their browsers: the route's door, the server's key, the pictures through our own address", () => {
  const route = read(`${W}api/hub/news/route.ts`);
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);\s*if \(newsDue\(\)\)/);
  // the first question waits for nobody; one that comes again waits for X, but not long
  assert.match(route, /if \(request\.headers\.has\(HAVE\)\) await Promise\.race\(\[asked, new Promise/);
  assert.match(route, /"private, no-store", "X-Robots-Tag": "noindex"/);
  assert.ok(read("lib/hub/sources-news.ts").startsWith('import "server-only";'));
  const tile = read(`${W}terminal/_components/News.tsx`);
  assert.match(tile, /import Image from "next\/image";/);
  assert.doesNotMatch(tile + read(`${W}terminal/_components/news.ts`), /<img|<script|dangerously|twimg|api\.x\.com|widgets/);
  // X's own rules for showing a post: who it is from, linked, its words whole or on the way to it, and the way to it
  assert.match(tile, /href=\{accountUrl\(handle\)\}/);
  assert.match(tile, /href=\{postUrl\(handle, p\.id\)\}[\s\S]*View on X/);
});

test("a new answer is never taken for the one before it: whether it is the same is decided before the state is set", () => {
  // found Dec 29, 2026: inside setState's function it was asked after `shown` had become the new answer, whenever React ran it later
  for (const f of ["_member/useDesk.ts"]) {
    const src = read(`${W}${f}`);
    assert.match(src, /const same = text === shown;\s*shown = text;\s*if \((?:on|here)\) setState\(\(was\) => \(same && /, f);
    assert.equal([...src.matchAll(/shown/g)].length, src.match(/`shown`/g).length + 3, f);
  }
});

// ---------- the screen

test("the Terminal's start has the news, whether X is asked or not", () => {
  assert.equal(T.START.tiles.filter((t) => t.kind === "news").length, 1);
  assert.match(read(`${W}terminal/_components/news.ts`), /data\.off \? SLOW_MS : NEWS_MS/, "nothing from X to wait for: no hurried second look");
});

test("whose posts a tile shows is kept with it, and it follows the subnet on the chart when told to", () => {
  const l = { v: 1, tiles: [{ id: "a", kind: "news", w: 4, h: 6, stars: true }, { id: "b", kind: "news", w: 4, h: 6, go: true, n: 51 }, { id: "c", kind: "list", w: 4, h: 6, stars: true }] };
  const back = T.parseLayout(l);
  assert.deepEqual(back.tiles.map((t) => [t.stars, t.go, t.n]), [[true, undefined, undefined], [undefined, true, 51], [undefined, undefined, undefined]]);
  assert.deepEqual(T.lookAt(back, 64).tiles.slice(0, 2).map((t) => t.n), [undefined, 64]);
});

// ---------- what is news without X (Jesus, Dec 29, 2026: "I'd much rather a news flow than watchlist")

test("the day's big trades are kept once each, the newest first, and only so many", async () => {
  const B = await import("../lib/hub/tradeBook.ts");
  const t = (n, block, at, tao) => [n, block, at, at * 12, 1_798_000_000 + block * 12, "w", 1, tao];
  const a = [t(4, 10, 1, 60), t(64, 9, 3, 900)];
  const b = [t(4, 10, 1, 60), t(8, 11, 0, 55), t(4, 10, 2, 70)];
  assert.deepEqual(B.mergeBig(a, b).map((x) => [x[0], x[1], x[2]]), [[8, 11, 0], [4, 10, 2], [4, 10, 1], [64, 9, 3]]);
  const many = Array.from({ length: B.BIG_MOST + 40 }, (_, i) => t(4, i, 0, 60));
  const kept = B.mergeBig(many.slice(0, 200), many.slice(150));
  assert.deepEqual([kept.length, kept[0][1]], [B.BIG_MOST, B.BIG_MOST + 39]);
  assert.ok(B.BIG_TAO >= B.BOOK_MIN_TAO);
  // written with the subnets' own lists, in the same trip to the store
  const src = read("lib/hub/sources-trades.ts");
  assert.match(src, /if \(t\.tao >= BIG_TAO\) big\.push\(\[t\.n, \.\.\.slimOf\(t\)\]\);/);
  assert.match(src, /\["HMGET", BOOK, \.\.\.ns, BIG, SHIFTS, LOCKS\]/);
});

test("the news has announcements and trades whether there is a key for X or not, and one that fails leaves the rest", () => {
  const route = read(`${W}api/hub/news/route.ts`);
  assert.match(route, /getAnnounced\(\)\.then\(\(now\) => \(told = now\)\)\.catch\(\(\) => told\)/, "as new as the signals, and what was there when Discord does not answer");
  assert.match(route, /return within\(DISCORD_MS, asked, told\);/, "nobody waits long for Discord");
  assert.match(route, /bigTrades\(\)\.catch\(/);
  assert.match(read("lib/hub/sources-news.ts"), /newsDue = \(\): boolean => newsOn\(\) && /, "without a key X is never asked");
  const tile = read(`${W}terminal/_components/News.tsx`);
  assert.match(tile, /View on Discord/);
  // Jesus, Jan 1, 2027: "Bittensor announcement went onto signals tab" / "Should be on news"
  assert.match(tile, /for \(const t of data\?\.talks \?\? \[\]\) if \(t\.n \? mine\(t\.n\) && view\.rows\.some\(\(r\) => r\.n === t\.n\) : !n && !stars\) items\.push/, "whatever else is on the screen");
  assert.doesNotMatch(read(`${W}terminal/_components/Signals.tsx`), /talks|TalkRow/);
  // Jesus, Jan 2, 2027: "make discord messages not show up by default on news & have to be toggled on if you want them"
  assert.match(tile, /if \(discord\) for \(const t of data/);
  assert.match(tile, /\{show === "trades" \? null : <DiscordSwitch \/>\}/);
  const one = read(`${W}subnets/_components/LatestNews.tsx`);
  assert.match(one, /pageNews\(discord \? news : \{ \.\.\.news, talks: \[\] \}\)/, "the same switch on a subnet's page");
  const it = read(`${W}_member/DiscordNews.tsx`);
  assert.match(it, /keptList\("swarm-news-discord", \(x\): x is true => x === true, 1\)/);
  assert.match(it, /wanted\.use\(\)\?\.\[0\] \?\? false/, "off until it is turned on");
  // "set the limit higher for whale buys and sells on something like a lium, like 1000 TAO": only a starred wallet's are told below it
  assert.match(tile, /o\.tao >= min \|\| \(o\.tao >= BIG_TAO && \(teams\.has\(o\.w\) \|\| followed\.has\(o\.w\)\)\)/);
  assert.match(tile, /\.filter\(\(o\) => followed\.has\(o\.w\) \|\| o\.tao >= \(bar\.get\(o\.n\) \?\? 0\)\);/);
});

// ---------- one subnet's own news on its page (Jesus, Dec 30, 2026: "the latest news for each subnet should be on its subnet page")

test("a subnet's page has its own account's last three posts, and asks X for nothing", () => {
  const p = (id, by, more) => ({ id, by, at: Number(id), text: `post ${id}`, ok: 9, ...more });
  const book = { at: 9, posts: [p("9", "a"), p("8", "b"), p("7", "a", { links: [["x.y", "https://x.y"]] }), p("6", "a"), p("5", "a"), p("4", "gone")], read: {}, nets: { a: [64, 65], b: [3], gone: [7] } };
  const faces = { a: ["7", "Chutes", "Chutes_ai", "", 9], b: ["8", "B", "Bee", "", 9] };
  assert.deepEqual(N.netNews(book, faces, 64), { handle: "Chutes_ai", posts: [{ id: "9", at: 9, text: "post 9" }, { id: "7", at: 7, text: "post 7", links: [["x.y", "https://x.y"]] }, { id: "6", at: 6, text: "post 6" }] });
  assert.equal(N.netNews(book, faces, 65).posts.length, 3, "an account of two subnets shows on both");
  assert.deepEqual([N.netNews(book, faces, 7), N.netNews(book, faces, 1)], [{ handle: "", posts: [] }, { handle: "", posts: [] }]);
  const route = read(`${W}api/hub/news/[n]/route.ts`);
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.doesNotMatch(route, /newsTick|newsDue/);
  // a store that did not answer is not a team without posts: the page keeps the ones it came with
  assert.match(route, /if \(!news\) return Response\.json\(\{ error: "not now" \}, \{ status: 503, headers: HEAD \}\);/);
  assert.match(read("lib/hub/sources-news.ts"), /return now\?\.faces \? \{ \.\.\.netNews\(now\.book, now\.faces, n\), talks: [^\n]* \} : null;/);
  // X counts a post once a UTC day, and so does the month's budget, however often the day's list is tried again
  assert.match(read("lib/hub/sources-news.ts"), /\["SET", `news:likes:\$\{today\}`, 1, "NX", "EX", 90_000\]\]\);\s*if \(first === "OK"\) await storeRun\(\[\["HINCRBY", STATE, month\(\), again\]\]\);/);
  const pages = read("lib/hub/sources-subnet-pages.ts");
  assert.doesNotMatch(pages.slice(pages.indexOf("export const getSubnetPage"), pages.indexOf("export const getMemberSubnetPage")), /getNetNews/, "the free page holds none of it");
  assert.match(read(`${W}subnets/_views/SubnetDesk.tsx`), /<LatestNews n=\{view\.n\} first=\{view\.news\} locks=\{view\.locks\} \/>/);
  assert.doesNotMatch(read(`${W}subnets/_views/SubnetOne.tsx`), /LatestNews/, "the free page has none");
  assert.doesNotMatch(read(`${W}subnets/_components/LatestNews.tsx`), /<img|<script|dangerously|twimg|api\.x\.com|widgets/);
});

test("an older iPhone can read every file it gets, and a post's words come out as they went in", async () => {
  // before iOS 16.4 a pattern with a lookbehind is a syntax error: the whole file is thrown away, not only that line
  const { readdirSync } = await import("node:fs");
  const all = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).map((f) => `${dir}/${f}`).filter((f) => /\.tsx?$/.test(f));
  for (const f of [...all("app/(swarm)"), ...all("lib/hub")]) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /\(\?<[=!](?! in it)/, f);
  const { partsOf } = await import("../lib/hub/news.ts");
  const text = "gm @a/b me@site.com x@https://t.co/ab #TAO a#b $TAO US$TAO &#x @@c (@d)";
  const parts = partsOf(text);
  assert.deepEqual(parts.filter((x) => typeof x !== "string").map((x) => x[0]), ["@a", "t.co/ab", "#TAO", "$TAO", "@d"]);
  assert.equal(parts.map((x) => (typeof x === "string" ? x : x[0].startsWith("t.co/") ? `https://${x[0]}` : x[0])).join(""), text);
});

test("a subnet whose news is all on Discord keeps the switch that shows it", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/subnets/_components/LatestNews.tsx", import.meta.url), "utf8");
  assert.match(src, /const talks = !!news\?\.talks\?\.length;\s*useHas\("news", talks \|\| shown\.length > 0\);\s*if \(!talks && !shown\.length\) return null;/);
});
