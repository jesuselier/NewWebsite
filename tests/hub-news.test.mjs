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
  assert.equal(N.queryOf(["a", "b"]), "(from:a OR from:b) -is:reply -is:retweet");
  const names = Array.from({ length: 116 }, (_, i) => `team_number_${i}`);
  const asks = N.asksOf([...names, "team_number_3"], {}, NOW);
  assert.deepEqual(asks.flatMap((a) => a.handles).sort(), [...names].sort(), "each account once");
  assert.ok(asks.every((a) => N.queryOf(a.handles).length <= 512 && a.from === S(NOW - 6 * DAY)));
  assert.ok(asks.length <= 8, `${asks.length} questions`);
  // one that was read up to another time is asked about on its own; the rest is not paid for again
  const was = Object.fromEntries(names.map((n, i) => [n, S(NOW) - (i ? 200 : 9_000)]));
  const next = N.asksOf([...names, "new"], was, NOW);
  assert.deepEqual([...new Set(next.map((a) => S(NOW) - a.from))].sort((a, b) => a - b), [320, 9_120, 6 * 86_400]);
  assert.deepEqual(next.filter((a) => S(NOW) - a.from === 9_120).map((a) => a.handles), [["team_number_0"]]);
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
  const faces = N.readFaces({ data: [{ id: "7", username: "Chutes_AI", name: "Chutes &amp; co", profile_image_url: "https://pbs.twimg.com/profile_images/19/aB-9_normal.jpg" }, { id: "8", username: "odd", name: " ", profile_image_url: "https://evil.test/profile_images/../x.svg" }, { username: "no_id" }] }, NOW);
  assert.deepEqual(faces, { chutes_ai: ["7", "Chutes & co", "Chutes_AI", "19/aB-9_normal.jpg", S(NOW)], odd: ["8", "odd", "odd", "", S(NOW)] });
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

test("a browser looks again when X can be asked again, then twice soon for what that brought, and does not hurry when X is silent", () => {
  assert.deepEqual(N.nextNews(0, 0), { wait: N.NEWS_MS, tries: 0 });
  assert.deepEqual(N.nextNews(100_000, 1), { wait: 81_000, tries: 0 });
  assert.deepEqual(N.nextNews(179_900, 0), { wait: 15_000, tries: 0 });
  assert.deepEqual(N.nextNews(-600_000, 0), { wait: N.NEWS_MS, tries: 0 }, "a clock that is off");
  assert.deepEqual([0, 1, 2].map((t) => N.nextNews(181_000, t)), [{ wait: 15_000, tries: 1 }, { wait: 15_000, tries: 2 }, { wait: N.NEWS_MS, tries: 0 }]);
});

// ---------- asking X

process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.X_API_TOKEN = "k";
register("./hub-node-hooks.mjs", import.meta.url);

test("X is asked once in three minutes, only for what is new, and never past the month's limit; without a key not at all", async () => {
  const kept = new Map();
  const asked = [];
  const looked = [];
  const began = Date.now();
  let answer = () => ({ data: [{ id: idAt(began - 60_000), author_id: "1", text: "New" }], meta: { result_count: 1 } });
  let looks = () => 200;
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.host === "publish.x.com") return looked.push(u.searchParams.get("url")), new Response("{}", { status: looks(u.searchParams.get("url")) });
    if (u.host !== "api.x.com") {
      return Response.json(JSON.parse(init.body).map(([c, k, v, nx]) => {
        if (c === "GET") return { result: kept.get(k) ?? null };
        if (c === "INCRBY") return kept.set(k, String(Number(kept.get(k) ?? 0) + v)), { result: Number(kept.get(k)) };
        if (c === "EXPIRE") return { result: 1 };
        return { result: nx === "NX" && kept.has(k) ? null : (kept.set(k, v), "OK") };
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
  const spentKey = `smart:local:news:spent:${new Date().toISOString().slice(0, 7)}`;
  try {
    const { newsTick, getNews, newsOn, MONTH_MOST } = await import("../lib/hub/sources-news.ts");
    const { putReady, takeReady } = await import("../lib/hub/ready.ts");
    const book = async () => JSON.parse((await takeReady(["news"]))[0].body);
    const teams = [[64, "Chutes_ai"], [51, "lium_io"], [4, "nobody"]];
    const go = (all = teams) => newsTick(all, Date.now() + 9_000);
    assert.equal(newsOn(), true);
    assert.equal(await go(), 0, "whose a post is is not known yet");
    assert.equal(asked.length, 0);
    const face = (id, h) => [id, h, h, "", S(Date.now())];
    await putReady([{ name: "faces", at: 1, body: JSON.stringify({ chutes_ai: face("1", "Chutes_ai"), lium_io: face("2", "lium_io") }) }]);
    turn();
    assert.equal(await go(), 1);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].get("query"), "(from:chutes_ai OR from:lium_io) -is:reply -is:retweet", "an account X does not know is left out");
    assert.deepEqual([asked[0].has("expansions"), asked[0].get("tweet.fields"), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(asked[0].get("start_time"))], [false, "author_id,entities,note_tweet", true], "expansions cost extra");
    assert.equal(await go(), 0, "the turn is taken");
    assert.equal(asked.length, 1);
    const view = await getNews();
    assert.deepEqual([view.posts.length, view.who.chutes_ai[3]], [1, [64]]);
    assert.equal(kept.get(spentKey), "1");
    // the same post again is not counted again; the question begins where the last one ended
    turn();
    assert.equal(await go(), 0);
    assert.ok(Date.now() - Date.parse(asked[1].get("start_time")) < 130_000);
    assert.equal(kept.get(spentKey), "1");
    // X says no: what is there stays, and the time is asked about again
    answer = () => 402;
    turn();
    const before = await book();
    assert.equal(await go(), 0);
    assert.deepEqual([(await book()).read, (await book()).posts.length, (await book()).at], [before.read, 1, before.at]);
    assert.match(said.at(-1), /X answered 402/);
    // one bad name: the others are still read
    answer = (q) => (q.get("query").includes("lium_io") ? 400 : { data: [{ id: idAt(began - 30_000), author_id: "1", text: "Two" }, { id: idAt(began - 31_000), author_id: "77", text: "not ours" }], meta: { result_count: 2 } });
    turn();
    assert.equal(await go(), 1);
    assert.equal(kept.get(spentKey), "3", "one that is not ours to show was paid for too");
    // a second page that does not come: the first is kept, and that time asked about again
    const held = (await book()).read;
    answer = (q) => (q.has("next_token") ? 503 : { data: [{ id: idAt(began - 20_000), author_id: "2", text: "Three" }], meta: { result_count: 1, next_token: "p2" } });
    turn();
    assert.equal(await go(), 1);
    assert.deepEqual([(await book()).posts.length, (await book()).read], [3, held]);
    // a post X no longer has
    answer = () => ({ meta: { result_count: 0 } });
    const aged = await book();
    await putReady([{ name: "news", at: 1, body: JSON.stringify({ ...aged, posts: aged.posts.map((p, i) => (i === 2 ? { ...p, ok: p.ok - 50_000 } : p)) }) }]);
    looks = (u) => (u.endsWith(aged.posts[2].id) ? 404 : 200);
    turn();
    await go();
    assert.deepEqual((await book()).posts.map((p) => p.text), ["Three", "Two"]);
    assert.equal(looked.length, 3);
    // a team that left takes its posts with it
    turn();
    await go([[51, "lium_io"]]);
    assert.deepEqual((await book()).posts.map((p) => p.text), ["Three"]);
    // the month's limit
    kept.set(spentKey, String(MONTH_MOST));
    turn();
    const n = asked.length;
    assert.equal(await go(), 0);
    assert.equal(asked.length, n);
    assert.match(said.at(-1), /used up/);
    assert.ok(MONTH_MOST * 0.005 <= 25);
    delete process.env.X_API_TOKEN;
    turn();
    assert.equal(newsOn(), false);
    assert.equal(await go(), 0);
    assert.equal(asked.length, n);
  } finally {
    console.warn = warn;
    process.env.X_API_TOKEN = "k";
  }
});

test("members only, and not from their browsers: the route's door, the server's key, the pictures through our own address", () => {
  const route = read(`${W}api/hub/news/route.ts`);
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);\s*const view = await getNews\(\);/);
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
  for (const f of ["_member/useDesk.ts", "terminal/_components/news.ts"]) {
    const src = read(`${W}${f}`);
    assert.match(src, /const same = text === shown;\s*shown = text;\s*if \((?:on|here)\) setState\(\(was\) => \(same && /, f);
    assert.equal([...src.matchAll(/shown/g)].length, src.match(/`shown`/g).length + 3, f);
  }
});

// ---------- the screens

test("the Trader's start has the news whether X is asked or not, the Radar's once it is; still one screen without a hole", () => {
  const packed = ({ tiles }) => {
    const taken = new Set();
    let rows = 0;
    for (const t of tiles) {
      const free = (x, y) => Array.from({ length: t.w * t.h }, (_, i) => `${x + (i % t.w)},${y + Math.floor(i / t.w)}`).every((c) => !taken.has(c));
      let [x, y] = [0, 0];
      while (!free(x, y)) if (++x + t.w > T.COLUMNS) [x, y] = [0, y + 1];
      for (let i = 0; i < t.w * t.h; i++) taken.add(`${x + (i % t.w)},${y + Math.floor(i / t.w)}`);
      rows = Math.max(rows, y + t.h);
    }
    return { rows, empty: rows * T.COLUMNS - taken.size };
  };
  const has = (l) => l.tiles.some((t) => t.kind === "news");
  for (const { key } of T.SCREENS) {
    const l = T.startOf(key, true);
    assert.deepEqual(packed(l), { rows: T.FIT, empty: 0 }, key);
    assert.deepEqual(T.parseLayout(JSON.parse(JSON.stringify(l))), l, key);
    assert.equal(has(l), key === "trader" || key === "radar", key);
    for (const t of l.tiles) assert.ok(t.w >= T.TILES[t.kind].minW && t.h >= T.TILES[t.kind].minH, `${key} ${t.kind}`);
    assert.equal(T.startOf(key, false), T.STARTS[key]);
    assert.equal(has(T.STARTS[key]), key === "trader", key);
  }
  assert.equal(T.layoutOf(T.FRESH, "trader", true), T.startOf("trader", true));
  const own = T.addTile(T.STARTS.holder, "news");
  const saved = { v: 1, on: "holder", screens: { holder: own } };
  for (const x of [true, false]) assert.equal(T.layoutOf(saved, "holder", x), own, "it has something to say without X too");
});

test("a kept screen nobody arranged gets the news once, with what was chosen in it; an arranged one, and one it was taken off, never", () => {
  const radar = T.STARTS.radar;
  const mine = { ...radar, tiles: radar.tiles.map((t) => (t.kind === "feed" ? { ...t, min: "1000" } : t)) };
  const saved = T.parseSaved(JSON.stringify({ v: 1, on: "radar", screens: { radar: mine } }));
  const next = T.withNews(saved);
  const l = next.screens.radar;
  assert.deepEqual(l.tiles.map((t) => `${t.kind}${t.w}x${t.h}`), T.startOf("radar", true).tiles.map((t) => `${t.kind}${t.w}x${t.h}`));
  const of = (k) => l.tiles.filter((t) => t.kind === k);
  assert.equal(new Set(l.tiles.map((t) => t.id)).size, l.tiles.length);
  assert.deepEqual(T.parseSaved(JSON.stringify(next)), next, "kept, and read back the same");
  const off = { ...next, screens: { radar: T.dropTile(l, of("news")[0].id) } };
  assert.equal(T.withNews(off), off);
  const own = { v: 1, on: "radar", screens: { radar: { ...radar, tiles: radar.tiles.map((t) => (t.kind === "feed" ? { ...t, w: 5 } : t)) }, trader: T.dropTile(T.STARTS.trader, T.STARTS.trader.tiles[0].id) } };
  assert.deepEqual(T.withNews(own).screens, own.screens, "nor a Trader it was taken off");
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
  assert.match(src, /\["HMGET", BOOK, \.\.\.ns, BIG\]/);
});

test("the news has announcements and trades whether there is a key for X or not, and one that fails leaves the rest", () => {
  const route = read(`${W}api/hub/news/route.ts`);
  assert.match(route, /getTalks\(\)\.catch\(\(\) => \[\]\)/);
  assert.match(route, /bigTrades\(\)\.catch\(/);
  assert.match(route, /if \(newsOn\(\) && began - view\.at >= NEWS_MS\) after\(/, "without a key X is never asked");
  // nothing from X to wait for: no hurried second look
  assert.match(read(`${W}terminal/_components/news.ts`), /data\.off \? \{ wait: SLOW_MS, tries: 0 \} : nextNews\(/);
  const tile = read(`${W}terminal/_components/News.tsx`);
  assert.match(tile, /View on Discord/);
  assert.match(tile, /o\.tao >= min \|\| \(o\.tao >= BIG_TAO && known\.has\(o\.w\)\)/);
});
