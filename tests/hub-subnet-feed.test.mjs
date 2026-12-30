// The teams' posts told in Discord's #subnet-feed (Dec 30, 2026): lib/hub/sources-feed.ts and what news.ts makes of a post.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import * as N from "../lib/hub/news.ts";

process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.DISCORD_BOT_TOKEN = "bot-secret";
register("./hub-node-hooks.mjs", import.meta.url);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const H = 3600_000;
const post = (id, by, ago) => ({ id: String(id), by, at: Date.now() - ago, text: "words", ok: 0 });

const face = ["1", "Chutes", "Chutes_ai", "2041904385530425344/fzMNWtZv_bigger.png", 0];

test("only what is new is told, the oldest first, so the newest stands at the bottom (Jesus, Dec 30, 2026: \"only put new ones\")", () => {
  const now = Date.now();
  // half a day: a night in which nobody had the site open and GitHub's clock came late loses nothing
  assert.deepEqual(N.feedOf([post(3, "a", 1000), post(2, "a", 11 * H), post(1, "a", 12 * H + 1000)], now).map((p) => p.id), ["2", "3"]);
});

test("a post is shown, not only linked (\"I don't actually see the post at glance though just the link\"): whose, its words, the way to it", () => {
  const p = { id: "12", by: "chutes_ai", at: Date.UTC(2026, 11, 30, 1, 2, 3), text: "New *model* is up\nhttps://t.co/abc https://t.co/pic1", links: { abc: "chutes.ai/new_model", pic1: "pic.x.com/xyz" } };
  const { embeds: [card], content } = N.feedText(p, face, [[64, "Chutes"]]);
  assert.equal(content, undefined, "a card alone: one the bot may not make is refused, not left out");
  assert.deepEqual(card, {
    author: { name: "Chutes SN64", url: "https://x.com/Chutes_ai/status/12", icon_url: "https://pbs.twimg.com/profile_images/2041904385530425344/fzMNWtZv_bigger.png" },
    description: "New \\*model\\* is up\n[chutes.ai/new\\_model](https://t.co/abc)\n\n[Open on X](https://x.com/Chutes_ai/status/12)",
    timestamp: "2026-12-30T01:02:03.000Z",
  });
  // where the bot may not make cards: the same in words, and its links unfold nothing
  assert.deepEqual(N.feedText(p, face, [[64, "Chu*tes"]], true), { content: "**Chu\\*tes** SN64 [Open on X](<https://x.com/Chutes_ai/status/12>)\n> New \\*model\\* is up\n> [chutes.ai/new\\_model](<https://t.co/abc>)" });
  // two subnets of one team, and Bittensor's own accounts
  assert.equal(N.feedText(p, undefined, [[4, "Targon"], [8, "Vanta"]]).embeds[0].author.name, "Targon SN4, Vanta SN8");
  assert.equal(N.feedText(p, undefined, [[0, "Bittensor"]]).embeds[0].author.name, "Bittensor");
  // nothing in a post is a heading, a mention that rings, or a link to elsewhere than it says; a long one is cut at a word
  const odd = N.feedText({ ...p, text: "# Big\n[x](https://bad.example) <@123> ||hush||", links: {} }, face, [[64, "C"]]).embeds[0].description;
  assert.equal(odd.split("\n\n")[0], "\\# Big\n\\[x\\](https://bad.example) \\<@123\\> \\|\\|hush\\|\\|");
  const long = N.feedText({ ...p, text: "word ".repeat(400) }, face, [[64, "C"]]).embeds[0].description;
  assert.match(long, /word…\n\n\[Open on X\]/);
  assert.ok(long.length < 800 && N.feedText({ ...p, text: "*".repeat(2_000) }, face, [[64, "C"]], true).content.length < 2_000, "under what Discord takes");
  // no half of an emoji at the cut: Discord refuses those
  for (const n of [639, 640, 641]) assert.ok(N.feedText({ ...p, text: "x".repeat(n) + "\u{1F680}".repeat(80), links: {} }, face, [[64, "C"]]).embeds[0].description.isWellFormed());
});

test("the day's most liked: from six in the evening in New York, one of each team, five at most and never a list of two", () => {
  assert.deepEqual(["2026-12-30T22:59:59Z", "2026-12-30T23:00:00Z", "2026-12-31T04:59:00Z", "2026-12-31T05:01:00Z", "2027-07-01T22:00:00Z"].map((t) => N.dayDue(Date.parse(t))?.day ?? null), [null, "2026-12-30", "2026-12-30", "2026-12-30", "2027-07-01"]);
  // nobody there in the evening: told the next morning, with the posts it would have had, and at noon the day is over
  assert.deepEqual(N.dayDue(Date.parse("2026-12-31T16:59:20Z")), { day: "2026-12-30", until: Date.parse("2026-12-30T23:00:20Z") });
  assert.equal(N.dayDue(Date.parse("2026-12-31T17:00:00Z")), null);
  // told late in the evening, the day still ends at six: no post is in two days' lists
  assert.equal(N.dayDue(Date.parse("2026-12-31T03:10:20Z")).until, Date.parse("2026-12-30T23:00:20Z"));
  const list = ["a", "a", "b", "c", "d", "e", "f"].map((by, i) => post(i + 1, by, i * 1000));
  const likes = N.readLikes({ data: list.map((p, i) => ({ id: p.id, public_metrics: { like_count: [5, 90, 40, 1200, 0, 7, 1][i] } })) });
  const top = N.dayTop(list, likes);
  assert.deepEqual(top.map((x) => [x.post.id, x.likes]), [["4", 1200], ["2", 90], ["3", 40], ["6", 7], ["7", 1]]);
  assert.deepEqual(N.dayTop(list.slice(0, 3), likes), [], "two teams are no list");
  assert.throws(() => N.readLikes({ errors: [] }), /not a list/);
  assert.equal(N.dayPosts([post(1, "a", 1000), post(2, "a", 25 * H)], Date.now()).length, 1);
  assert.deepEqual(N.dayPosts([post(1, "a", 1000), post(2, "a", 2 * H)], Date.now() - H).map((p) => p.id), ["2"]);
  const { embeds: [card] } = N.dayText(top.slice(0, 3), "2026-12-30", { c: face }, (by) => [[4, by.toUpperCase()]]);
  assert.equal(card.title, "Top subnet posts, Dec 30");
  assert.deepEqual(card.fields[0], { name: "1. C SN4", value: "words\n[1,200 likes on X](https://x.com/Chutes_ai/status/4)" });
  assert.match(N.dayText(top.slice(0, 3), "2026-12-30", { c: face }, () => [[4, "C"]], true).content, /^\*\*Top subnet posts, Dec 30\*\*\n\*\*1\. C SN4\*\* \[1,200 likes on X\]\(<https:\/\/x\.com\/Chutes_ai\/status\/4>\)\n> words\n/);
});

/** The store and Discord, as far as the feed uses them. `answer(body)`: what Discord says to a message. */
function fake(answer) {
  const keys = new Map();
  const ends = new Map();
  const [sent, gone] = [[], []];
  let id = 900_000;
  const at = (k) => {
    if (Date.now() >= (ends.get(k) ?? Infinity)) keys.delete(k);
    return keys.get(k) ?? null;
  };
  const run = ([c, k, v, ...more]) => {
    if (c === "GET") return at(k);
    if (c === "MGET") return [k, v, ...more].filter(Boolean).map(at);
    assert.equal(c, "SET", "a claim is never taken away: it ends by itself");
    if (more.includes("NX") && at(k) !== null) return null;
    keys.set(k, String(v));
    ends.set(k, Date.now() + more.at(-1) * 1000);
    return "OK";
  };
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://store.test")) return Response.json(JSON.parse(init.body).map((x) => ({ result: run(x) })));
    assert.equal(init.headers.authorization, "Bot bot-secret");
    const [, channel, message] = /^https:\/\/discord\.com\/api\/v10\/channels\/(\d+)\/messages(?:\/(\d+))?$/.exec(url);
    if (init.method === "DELETE") return gone.push(message), new Response(null, { status: 204 });
    assert.equal(init.method, "POST");
    const body = JSON.parse(init.body);
    const status = answer(body);
    if (status === 200 || status === "late") if (!sent.some((m) => m.channel === channel && m.nonce === body.nonce)) sent.push({ channel, ...body });
    if (typeof status !== "number") throw new Error("timeout");
    return Response.json({ id: String(++id) }, { status });
  };
  return { keys, sent, gone };
}
const names = new Map([[64, "Chutes"], [4, "Targon"], [8, "Vanta"]]);
const faces = { chutes_ai: face };
const book = (...posts) => ({ at: 1, posts, read: {}, nets: { chutes_ai: [64], b: [4], c: [8] } });

test("each post is told once, nobody is pinged, and what Discord refused is told the next time; a preview never posts", async () => {
  let answer = 200;
  const { keys, sent, gone } = fake((body) => (typeof answer === "function" ? answer(body) : answer));
  const warn = console.warn;
  const said = [];
  console.warn = (x) => said.push(x);
  const real = Date.now;
  try {
    const { feedTick, feedGone, feedState } = await import("../lib/hub/sources-feed.ts");
    assert.deepEqual([feedState(), await feedTick(book(post(1, "chutes_ai", 1000)), faces, names)], ["off", 0], "not the live site");
    process.env.VERCEL_ENV = "production";
    assert.equal(feedState(), "waiting", "nothing to tell yet is not the same as told");
    assert.equal(await feedTick(book(post(1, "chutes_ai", 1000)), faces, names), 1);
    const { channel, embeds, ...rest } = sent[0];
    assert.deepEqual([channel, embeds[0].author.name, rest], ["1569545587823747182", "Chutes SN64", { nonce: "1", enforce_nonce: true, allowed_mentions: { parse: [] } }]);
    assert.equal(await feedTick(book(post(1, "chutes_ai", 1000)), faces, names), 0);
    // another server told it first
    const claim = [...keys.keys()][0];
    keys.set(claim.replace(/1$/, "2"), "1");
    assert.equal(await feedTick(book(post(2, "chutes_ai", 900)), faces, names), 0);
    // one that X does not have any more comes down here too, and is not told again; one another server is just telling stays
    await feedGone(["1", "2", "77"]);
    assert.deepEqual([gone, keys.has(claim)], [["900001"], true]);
    // no more at once than Discord takes
    const many = Array.from({ length: 7 }, (_, i) => post(19 - i, "chutes_ai", 100 + i));
    assert.equal(await feedTick(book(...many), faces, names), 5);
    assert.equal(await feedTick(book(...many), faces, names), 2);
    assert.deepEqual(sent.slice(1).map((m) => m.nonce), ["13", "14", "15", "16", "17", "18", "19"]);
    // too many: again once the claim has ended, a minute later. No way in: left alone for a while, and said so
    answer = 429;
    const p30 = post(30, "chutes_ai", 10);
    assert.equal(await feedTick(book(p30), faces, names), 0);
    assert.equal(feedState(), "on");
    answer = 403;
    Date.now = () => real() + 61_000;
    assert.equal(await feedTick(book(p30), faces, names), 0);
    assert.equal(feedState(), "refused");
    answer = 200;
    assert.equal(await feedTick(book(p30), faces, names), 0);
    Date.now = () => real() + 12 * 60_000;
    // it was up, only the answer came too late: sent again with the same number, of which Discord makes no second one
    answer = () => (answer = 200, "late");
    const before = sent.length;
    assert.equal(await feedTick(book(p30), faces, names), 1);
    assert.deepEqual([feedState(), sent.length - before, /^9\d{5}$/.test(keys.get(claim.replace(/1$/, "30")))], ["on", 1, true]);
    // another server is just telling the older one: this round stops, so they stand in their order; if that server is gone, a minute later
    keys.set(claim.replace(/1$/, "31"), "telling");
    const two = book(post(32, "chutes_ai", 10), post(31, "chutes_ai", 20));
    assert.deepEqual([await feedTick(two, faces, names), sent.length - before], [0, 1]);
    keys.delete(claim.replace(/1$/, "31"));
    assert.deepEqual([await feedTick(two, faces, names), sent.slice(-2).map((m) => m.nonce)], [2, ["31", "32"]]);
    // one that is wrong for Discord holds up nothing behind it, and is not tried again
    answer = (body) => (body.nonce === "33" ? 400 : 200);
    const bad = book(post(34, "chutes_ai", 10), post(33, "chutes_ai", 20));
    assert.deepEqual([await feedTick(bad, faces, names), feedState(), await feedTick(bad, faces, names)], [1, "on", 0]);
    assert.ok(said.length === 3 && !said.join().includes("bot-secret"));
  } finally {
    Date.now = real;
    console.warn = warn;
    delete process.env.VERCEL_ENV;
  }
});

test("a channel where the bot may not make cards gets the same in words, and a card again once it may", async () => {
  let cards = false;
  const { sent } = fake((body) => (body.embeds && !cards ? 403 : 200));
  const real = Date.now;
  process.env.VERCEL_ENV = "production";
  // after the rest the test before this one left
  Date.now = () => real() + 30 * 60_000;
  try {
    const { feedTick, feedState } = await import("../lib/hub/sources-feed.ts");
    assert.equal(await feedTick(book(post(41, "chutes_ai", 20), post(40, "chutes_ai", 30)), faces, names), 2);
    assert.deepEqual([feedState(), sent.map((m) => m.content?.split("\n")[1])], ["words", ["> words", "> words"]]);
    cards = true;
    Date.now = () => real() + 41 * 60_000;
    assert.equal(await feedTick(book(post(42, "chutes_ai", 10)), faces, names), 1);
    assert.deepEqual([feedState(), Boolean(sent.at(-1).embeds)], ["on", true]);
  } finally {
    Date.now = real;
    delete process.env.VERCEL_ENV;
  }
});

test("the day's top posts are told once, in #bittensor-feed, and X is asked once for them", async () => {
  const { keys, sent } = fake(() => 200);
  const real = Date.now;
  process.env.VERCEL_ENV = "production";
  let asked = 0;
  const likesOf = async (posts) => (asked++, new Map(posts.map((p, i) => [p.id, 10 + i])));
  const at = (t) => (Date.now = () => Date.parse(t));
  try {
    const { dayTick, dayState } = await import("../lib/hub/sources-feed.ts");
    at("2026-12-30T22:00:00Z");
    const day = book(post(1, "chutes_ai", H), post(2, "b", 2 * H), post(3, "c", 3 * H));
    assert.deepEqual([await dayTick(day, faces, names, likesOf), asked, dayState()], [false, 0, "waiting"], "too early");
    at("2026-12-30T23:05:00Z");
    // X does not answer: not again for ten minutes, and nothing is lost
    const warn = console.warn;
    console.warn = () => {};
    assert.equal(await dayTick(day, faces, names, async () => { throw new Error("x"); }), false);
    console.warn = warn;
    assert.deepEqual([await dayTick(day, faces, names, likesOf), asked], [false, 0]);
    at("2026-12-30T23:16:00Z");
    assert.deepEqual([await dayTick(day, faces, names, likesOf), asked, dayState()], [true, 1, "on"]);
    assert.deepEqual([sent[0].channel, sent[0].embeds[0].title, sent[0].embeds[0].fields.map((f) => f.name)], ["1569545710943076452", "Top subnet posts, Dec 30", ["1. Vanta SN8", "2. Targon SN4", "3. Chutes SN64"]]);
    assert.deepEqual([await dayTick(day, faces, names, likesOf), asked, sent.length], [false, 1, 1]);
    // the next morning, for a server that knows nothing of it: the store does
    at("2026-12-31T13:00:00Z");
    assert.deepEqual([await dayTick(day, faces, names, likesOf), asked, sent.length], [false, 1, 1]);
  } finally {
    Date.now = real;
    delete process.env.VERCEL_ENV;
  }
});

test("the tick says only how it went, and its workflow holds no secret", () => {
  const route = read("app/(swarm)/swarm/api/hub/news/tick/route.ts");
  assert.match(route, /Response\.json\(\{ news, feed: feedState\(\), day: dayState\(\) \}, \{ headers: HEAD \}\)/);
  assert.doesNotMatch(route, /request|getNews/);
  const flow = read(".github/workflows/subnet-feed.yml");
  assert.ok(!/secret|token|webhook/i.test(flow.replace(/^\s*#.*$/gm, "")));
  assert.match(flow, /permissions: \{\}/);
  assert.match(read("lib/hub/sources-feed.ts"), /^import "server-only";/);
  // GitHub's clock comes hours late: whoever has the site open keeps it going (lib/hub/clock.ts)
  assert.match(read("lib/hub/clock.ts"), /\["news\/tick", "clock:news", 280\]/);
});
