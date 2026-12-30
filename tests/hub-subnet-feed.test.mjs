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

test("a post is told as whose it is and its link, the oldest first; one of this morning is no news any more", () => {
  const now = Date.now();
  assert.deepEqual(N.feedOf([post(3, "a", 1000), post(2, "a", H), post(1, "a", 4 * H)], now).map((p) => p.id), ["2", "3"]);
  assert.equal(N.feedText({ id: "12", by: "chutes_ai" }, "Chutes_ai", [[64, "Chutes"]]), "**Chutes** SN64\nhttps://x.com/Chutes_ai/status/12");
  assert.equal(N.feedText({ id: "12", by: "x" }, "x", [[4, "Targon"], [8, "Van*ta"]]), "**Targon** SN4, **Vanta** SN8\nhttps://x.com/x/status/12");
  assert.equal(N.feedText({ id: "12", by: "const_reborn" }, "const_reborn", [[0, "Bittensor"]]), "**Bittensor**\nhttps://x.com/const_reborn/status/12");
});

test("each post is told once, nobody is pinged, and what Discord refused is told the next time; a preview never posts", async () => {
  const keys = new Map();
  const sent = [];
  let answer = 200;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).startsWith("https://store.test")) return Response.json(body.map(([c, k]) => (c === "DEL" ? { result: Number(keys.delete(k)) } : { result: keys.has(k) ? null : (keys.set(k, 1), "OK") })));
    assert.equal(url, "https://discord.com/api/v10/channels/1569545587823747182/messages");
    assert.deepEqual([init.method, init.headers.authorization], ["POST", "Bot bot-secret"]);
    if (answer === 200) sent.push(body);
    return Response.json({}, { status: answer });
  };
  const warn = console.warn;
  const said = [];
  console.warn = (x) => said.push(x);
  const real = Date.now;
  try {
    const { feedTick, feedState } = await import("../lib/hub/sources-feed.ts");
    const faces = { chutes_ai: ["1", "Chutes", "Chutes_ai", "", 0] };
    const names = new Map([[64, "Chutes"]]);
    const book = (...posts) => ({ at: 1, posts, read: {}, nets: { chutes_ai: [64] } });
    assert.deepEqual([feedState(), await feedTick(book(post(1, "chutes_ai", 1000)), faces, names)], ["off", 0], "not the live site");
    process.env.VERCEL_ENV = "production";
    assert.equal(await feedTick(book(post(1, "chutes_ai", 1000)), faces, names), 1);
    assert.deepEqual(sent[0], { content: "**Chutes** SN64\nhttps://x.com/Chutes_ai/status/1", nonce: "1", enforce_nonce: true, allowed_mentions: { parse: [] } });
    assert.equal(await feedTick(book(post(1, "chutes_ai", 1000)), faces, names), 0);
    // another server told it first
    keys.set([...keys.keys()][0].replace(/1$/, "2"), 1);
    assert.equal(await feedTick(book(post(2, "chutes_ai", 900)), faces, names), 0);
    // no more at once than Discord takes
    const many = Array.from({ length: 7 }, (_, i) => post(19 - i, "chutes_ai", 100 + i));
    assert.equal(await feedTick(book(...many), faces, names), 5);
    assert.equal(await feedTick(book(...many), faces, names), 2);
    assert.deepEqual(sent.slice(1).map((m) => m.nonce), ["13", "14", "15", "16", "17", "18", "19"]);
    // too many: again the next time. No way in: left alone for a while, and said so
    answer = 429;
    assert.equal(await feedTick(book(post(30, "chutes_ai", 10)), faces, names), 0);
    assert.equal(feedState(), "on");
    answer = 403;
    assert.equal(await feedTick(book(post(30, "chutes_ai", 10)), faces, names), 0);
    assert.equal(feedState(), "refused");
    answer = 200;
    assert.equal(await feedTick(book(post(30, "chutes_ai", 10)), faces, names), 0);
    Date.now = () => real() + 11 * 60_000;
    assert.equal(await feedTick(book(post(30, "chutes_ai", 10)), faces, names), 1);
    assert.equal(feedState(), "on");
    assert.ok(said.length === 2 && !said.join().includes("bot-secret"));
  } finally {
    Date.now = real;
    console.warn = warn;
    delete process.env.VERCEL_ENV;
  }
});

test("the tick says only how it went, and its workflow holds no secret", () => {
  const route = read("app/(swarm)/swarm/api/hub/news/tick/route.ts");
  assert.match(route, /Response\.json\(\{ news, feed: feedState\(\) \}, \{ headers: HEAD \}\)/);
  assert.doesNotMatch(route, /request|getNews/);
  const flow = read(".github/workflows/subnet-feed.yml");
  assert.ok(!/secret|token|webhook/i.test(flow.replace(/^\s*#.*$/gm, "")));
  assert.match(flow, /permissions: \{\}/);
  assert.match(read("lib/hub/sources-feed.ts"), /^import "server-only";/);
});
