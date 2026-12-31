// What the subnets' teams write on Bittensor's Discord, through Ditto (lib/hub/teamTalk.ts, lib/hub/sources-talk.ts; Jesus,
// Dec 30, 2026: "add bittensor discord webhook to your site"). Every message here is made up for the test.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { gunzipSync } from "node:zlib";
import test from "node:test";
import * as T from "../lib/hub/teamTalk.ts";
import { pageNews } from "../lib/hub/news.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const W = "app/(swarm)/swarm/";
const NOW = Date.UTC(2026, 11, 30, 18);
const idAt = (ms, k = 0) => String((BigInt(ms - 1420070400000) << 22n) + BigInt(k));
const LONG = "Version two of the validator is out today, please update before the next epoch starts tonight";
const msg = (ago, content, more) => ({ id: idAt(NOW - ago), channel_id: "1111111111", content, author: { id: "5", username: "somebody" }, ...more });
const one = (content, more) => T.teamPostOf(msg(60_000, content, more), 64, "", NOW);

test("only what is news is kept, without anybody's name", () => {
  assert.deepEqual(one(LONG), { id: idAt(NOW - 60_000), n: 64, ch: "1111111111", at: NOW - 60_000, text: LONG });
  for (const chat of ["gm", "fixed, thanks!", "lol https://tenor.com/view/x-123", "see https://discord.com/channels/1/2/3 for that one", "https://x.com/a/status/123456789", "", "   "]) assert.equal(one(chat), null, chat);
  assert.equal(one("The new dashboard is up: https://example.com/stats")?.text, "The new dashboard is up: https://example.com/stats", "short, but there is somewhere to go");
  // replies and threads are a conversation ("leave replies out")
  for (const more of [{ reply_to: "123456" }, { reply_to_message: { id: "1" } }, { thread_id: "123456" }]) assert.equal(one(LONG, more), null);
  // who was called is left out, and whoever is named is nobody we name
  assert.equal(one(`@everyone ${LONG}`)?.text, LONG);
  assert.equal(one(`<@&123456789> ${LONG}`)?.text, LONG);
  assert.equal(one(`${LONG}, says <@123456789>`, { mentions: [{ id: "123456789", username: "bob" }] })?.text, `${LONG}, says @someone`);
  assert.ok(!JSON.stringify(one(LONG)).includes("somebody"));
  assert.equal(one(`**Big** ${LONG}`)?.text, `Big ${LONG}`, "words, not Discord's signs");
  // not a message at all, or one from tomorrow
  for (const m of [{}, { id: "x", content: LONG }, { id: 5, content: LONG }, { ...msg(0, LONG), id: idAt(NOW + 3_600_000) }, { ...msg(0, 5) }, { ...msg(0, LONG), channel_id: "../x" }]) assert.equal(T.teamPostOf(m, 64, "", NOW), null);
  assert.ok(one("word ".repeat(900)).text.length <= 2_001);
});

test("a call from Ditto: its messages, a try, a channel of no subnet, and what is none", () => {
  const call = (data) => ({ event: "bittensor.discord.message.batch", event_id: "e", timestamp: 1, webhook_id: "w", data });
  const got = T.readBatch(call({ channel_id: "1111111111", netuid: 64, messages: [msg(5_000, LONG), msg(4_000, "ok")], has_gap: true }), NOW);
  assert.deepEqual([got.n, got.gap, got.ids.length, got.posts.length], [64, true, 2, 1]);
  assert.equal(T.readBatch({ event: "bittensor.discord.test", data: { message: "hi" } }, NOW), null);
  for (const netuid of [null, undefined, 0, -1, 1.5, "64"]) assert.equal(T.readBatch(call({ channel_id: "1", netuid, messages: [] }), NOW), null);
  assert.equal(T.readBatch(call({ channel_id: "1", netuid: 3, messages: null }), NOW).posts.length, 0);
  for (const bad of [null, [], {}, { event: "other", data: {} }, call(null)]) assert.throws(() => T.readBatch(bad, NOW));
  assert.deepEqual(T.readNets({ channels: [{ id: "1", netuid: 64 }, { id: "2", netuid: 3 }, { id: "3", netuid: 64 }, { id: "4" }] }), [3, 64]);
  assert.throws(() => T.readNets({ error: "no" }));
});

test("what was deleted on Discord goes here too, but a page that says nothing deletes nothing", () => {
  const p = (ago, n = 64) => ({ id: idAt(NOW - ago), n, ch: "1111111111", at: NOW - ago, text: LONG });
  const kept = [p(1_000), p(2_000), p(3_000), p(9_000), p(2_500, 3)];
  const page = T.readPage({ channel_id: "1111111111", messages: [msg(1_000, LONG), msg(2_000, "changed"), msg(4_000, LONG)] }, 64, NOW);
  assert.deepEqual(T.goneFrom(kept, 64, page), [kept[1].id, kept[2].id], "changed into chat, and deleted; the one before the page and another subnet's stay");
  for (const messages of [[], null, undefined]) assert.deepEqual(T.goneFrom(kept, 64, T.readPage({ messages }, 64, NOW)), []);
  assert.throws(() => T.readPage({ messages: "no" }, 64, NOW));
});

test("a week is kept, and a quiet team's last three for a month", () => {
  const p = (days, n, k = 0) => ({ id: idAt(NOW - days * 86_400_000, k), n, ch: "1111111111", at: NOW - days * 86_400_000, text: `${LONG} ${days}` });
  const all = [p(1, 1), p(10, 1), p(11, 1), p(12, 1), p(40, 2), p(20, 2)];
  assert.deepEqual(T.keepTalk(all, NOW).map((x) => [x.n, Math.round((NOW - x.at) / 86_400_000)]), [[1, 1], [1, 10], [1, 11], [2, 20]]);
  assert.equal(T.keepTalk(Array.from({ length: 500 }, (_, i) => p(0.1, 1, i)), NOW).length, T.KEEP_MOST);
});

test("said on X too, it is in the news once", () => {
  const p = (k, text, more) => ({ id: idAt(NOW - k * 1000), n: 64, ch: "1111111111", at: NOW - k * 1000, text, ...more });
  const onX = [{ id: "777777", text: `${LONG}! https://t.co/abc` }];
  const other = "A second thing entirely, which nobody has said anywhere else and which is long enough";
  const talks = T.talksOf([p(1, LONG), p(2, `Read it: ${other}`, { x: ["777777"] }), p(3, other), p(4, other)], onX, NOW);
  assert.deepEqual(talks, [{ id: idAt(NOW - 3000), at: NOW - 3000, text: other, url: `https://discord.com/channels/799672011265015819/1111111111/${idAt(NOW - 3000)}`, n: 64 }]);
  assert.equal(T.netTalks(talks, 64).length, 1);
  assert.equal(T.netTalks(talks, 3).length, 0);
  // a subnet's page: both kinds in one list, the newest first
  const page = pageNews({ handle: "a", posts: [5, 3, 1].map((at) => ({ id: `${at}`, at, text: "x" })), talks: [{ id: "9", at: 4, text: "d", url: "u", n: 64 }, { id: "8", at: 2, text: "d", url: "u", n: 64 }] });
  assert.deepEqual(page.map((x) => x.at), [5, 4, 3, 2]);
  assert.deepEqual(pageNews({ handle: "", posts: [] }), []);
});

process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.DITTO_API_KEY = "k";
register("./hub-node-hooks.mjs", import.meta.url);

test("who wrote this week is counted once each, bots left out, and a full page says where to go on", () => {
  const by = (ago, id, more) => ({ id: idAt(NOW - ago, Number(id)), content: "x", author: { id: `1000000${id}`, ...more } });
  const H = 3_600_000;
  assert.deepEqual(T.readWriters({ messages: [by(H, "1"), by(2 * H, "1"), by(3 * H, "2"), by(4 * H, "3", { bot: true }), by(8 * 24 * H, "4"), { id: "x" }, by(5 * H, "5", { id: null })] }, NOW, 100), { ids: ["10000001", "10000002"], before: null });
  const full = Array.from({ length: 10 }, (_, i) => by((i + 1) * H, "7"));
  assert.deepEqual(T.readWriters({ messages: full }, NOW, 10), { ids: ["10000007"], before: full[9].id });
  assert.equal(T.readWriters({ messages: [...full, by(9 * 24 * H, "7")] }, NOW, 10).before, null, "the week ends on this page");
  assert.deepEqual(T.readWriters({ messages: null }, NOW, 100), { ids: [], before: null }, "an empty channel is one where nobody wrote");
  for (const bad of [null, {}.x, [], { messages: "no" }]) assert.throws(() => T.readWriters(bad, NOW, 100));
});

test("the live site asks Ditto to call it, once; only what is signed is taken; channels are read a few at a time", async () => {
  const hashes = new Map();
  const at = (k) => hashes.get(k) ?? hashes.set(k, new Map()).get(k);
  const P = "smart:production:";
  const ready = new Map();
  let turn = false;
  let commands = 0;
  const asked = [];
  let down = true;
  let hooks = [{ id: "old", url: "https://www.joinswarm.ai/swarm/api/hub/news/discord" }, { id: "theirs", url: "https://example.com" }];
  const pages = new Map();
  const real = { fetch: globalThis.fetch, now: Date.now, warn: console.warn };
  let clock = NOW;
  Date.now = () => clock;
  const said = [];
  console.warn = (x) => said.push(x);
  process.env.VERCEL_ENV = "production";
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.host === "store.test") {
      return Response.json(JSON.parse(init.body).map(([c, k, ...v]) => {
        commands++;
        const h = at(k);
        if (k.includes("ready:")) return c === "SET" ? (ready.set(k, v[0]), { result: "OK" }) : { result: [ready.get(k) ?? null] };
        if (c === "SET") return { result: turn ? null : ((turn = true), "OK") };
        if (c === "HGETALL") return { result: [...h].flat() };
        if (c === "HVALS") return { result: [...h.values()] };
        if (c === "HGET") return { result: h.get(v[0]) ?? null };
        if (c === "HDEL") return v.forEach((f) => h.delete(f)), { result: 1 };
        if (c === "HINCRBY") return h.set(v[0], String(Number(h.get(v[0]) ?? 0) + v[1])), { result: 1 };
        assert.equal(c, "HSET");
        for (let i = 0; i < v.length; i += 2) h.set(String(v[i]), String(v[i + 1]));
        return { result: 1 };
      }));
    }
    assert.deepEqual([u.host, init.headers.Authorization, init.redirect], ["router.heyditto.ai", "Bearer k", "error"]);
    const path = u.pathname.replace("/v1/bittensor/discord", "");
    asked.push(`${init.method} ${path}${u.search}`);
    if (down) return Response.json({ error: { code: "bittensor_discord_unconfigured", message: "x" } }, { status: 503 });
    if (path === "/channels") return Response.json({ channels: Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, netuid: i + 1 })) });
    if (path === "/messages") return Response.json({ channel_id: "1111111111", messages: pages.get(u.searchParams.get("netuid")) ?? [] });
    if (path === "/webhooks" && init.method === "GET") return Response.json({ webhooks: hooks });
    if (path === "/webhooks") {
      assert.deepEqual(JSON.parse(init.body), { url: "https://www.joinswarm.ai/swarm/api/hub/news/discord", label: "Swarm news", all_subnets: true, owners_only: true });
      hooks.push({ id: "new", url: JSON.parse(init.body).url, enabled: true });
      return Response.json({ id: "new", secret: "s3cret", enabled: true });
    }
    const id = path.split("/")[2];
    const w = hooks.find((x) => x.id === id);
    if (init.method === "DELETE") return (hooks = hooks.filter((x) => x !== w)), Response.json({ id, deleted: true });
    if (!w) return Response.json({ error: "not_found" }, { status: 404 });
    if (init.method === "PATCH") Object.assign(w, JSON.parse(init.body));
    return Response.json(w);
  };
  try {
    const { talkTick, talkState, hear, teamPosts, signedBy } = await import("../lib/hub/sources-talk.ts");
    const news = () => asked.filter((x) => x.includes("/messages") && x.includes("owners_only=true"));
    const go = () => ((turn = false), (clock += 600_000), talkTick(clock + 20_000));
    assert.equal(talkState(), "waiting");
    // Ditto's own reading is not switched on yet: nothing breaks, nothing is asked for, and the site says what it was told
    assert.equal(await go(), 0);
    assert.deepEqual([talkState(), asked.length], ["bittensor_discord_unconfigured", 1]);
    assert.equal(await talkTick(clock + 20_000), 0, "not again at once");
    assert.equal(asked.length, 1);
    // it comes on by itself
    down = false;
    pages.set("2", [{ ...msg(0, LONG), id: idAt(clock - 50_000) }, { ...msg(0, "gm"), id: idAt(clock - 60_000) }]);
    assert.equal(await go(), 1);
    assert.match(talkState(), /^on, \d+ counted$/);
    assert.deepEqual(hooks.map((w) => w.id), ["theirs", "new"], "one of ours without its secret makes way; no other is touched");
    assert.equal(news().length, 12, "a few at a time");
    await go();
    assert.equal(news().length, 14, "then the others");
    const [n, c] = [asked.length, commands];
    await go();
    assert.deepEqual([asked.length, commands - c], [n, 3], "nothing due: three commands, and Ditto is not asked");
    // a call
    const body = (ms, content, more) => JSON.stringify({ event: "bittensor.discord.message.batch", event_id: "e", timestamp: 1, webhook_id: "new", data: { channel_id: "1111111111", netuid: 7, messages: [{ ...msg(0, content), id: idAt(ms) }], ...more } });
    const head = (raw, secret = "s3cret", stamp = Math.floor(clock / 1000)) => new Headers({ "X-Ditto-Timestamp": String(stamp), "X-Ditto-Signature-256": `sha256=${createHmac("sha256", secret).update(`${stamp}.${raw}`).digest("hex")}` });
    const raw = body(clock - 9_000, `${LONG} seven`);
    assert.equal(await hear(head(raw), raw), "taken");
    const made = () => at(`${P}news:state`).get("talk");
    assert.deepEqual((await teamPosts(made())).map((p) => p.n).sort(), [2, 7]);
    const held = commands;
    await teamPosts(made());
    assert.equal(commands, held, "what was not written since is not read again");
    // the same words by somebody else, changed on the way, or late
    const size = at(`${P}talk:posts`).size;
    const fake = body(clock - 8_000, `${LONG} fake`);
    assert.equal(await hear(head(fake, "guess"), fake), "no");
    assert.equal(await hear(head(raw), fake), "no");
    assert.equal(await hear(head(fake, "s3cret", Math.floor(clock / 1000) - 400), fake), "no");
    assert.equal(await hear(new Headers(), fake), "no");
    for (const [stamp, sign] of [["1e9", "sha256=00"], ["", ""], [String(Math.floor(clock / 1000)), "sha256=zz"]]) assert.equal(signedBy("s3cret", stamp, sign, fake, clock), false);
    const spent = commands;
    for (let i = 0; i < 20; i++) await hear(head(fake, "guess"), fake);
    assert.equal(commands, spent, "a flood of wrong ones costs the store nothing");
    assert.equal(at(`${P}talk:posts`).size, size);
    // changed on Discord into something that is no news; and one that missed some has its channel read again
    const off = body(clock - 9_000, "never mind", { has_gap: true });
    assert.equal(await hear(head(off), off), "taken");
    assert.deepEqual((await teamPosts(made())).map((p) => p.n), [2]);
    await go();
    assert.equal(news().at(-1), "GET /messages?netuid=7&owners_only=true&limit=25");
    const test1 = JSON.stringify({ event: "bittensor.discord.test", data: { message: "hi" } });
    assert.equal(await hear(head(test1), test1), "taken");
    await assert.rejects(hear(head("{"), "{"), "no message: Ditto may send it again");
    // stopped over there: started again. Gone: asked for anew
    hooks.find((w) => w.id === "new").enabled = false;
    clock += 3_600_000;
    await go();
    assert.equal(hooks.find((w) => w.id === "new").enabled, true);
    hooks = [];
    clock += 3_600_000;
    await go();
    assert.equal(hooks.length, 1);
    // deleted on Discord: gone here with the day's reading
    pages.set("2", [{ ...msg(0, `${LONG} later`), id: idAt(clock) }, { ...msg(0, "gm"), id: idAt(NOW) }]);
    clock += 86_400_000;
    await go();
    assert.deepEqual([...at(`${P}talk:posts`).values()].map((x) => JSON.parse(x).text), [`${LONG} later`]);
    assert.ok(!said.some((x) => /s3cret|Bearer/.test(x)));
    // a preview has no address they can reach, and no key is no feed
    process.env.VERCEL_ENV = "preview";
    const before = asked.filter((x) => x.includes("/webhooks")).length;
    clock += 86_400_000;
    await go();
    assert.equal(asked.filter((x) => x.includes("/webhooks")).length, before);
    delete process.env.DITTO_API_KEY;
    const last = asked.length;
    assert.deepEqual([await go(), talkState(), await hear(head(raw), raw), asked.length], [0, "off", "no", last]);
  } finally {
    Object.assign(globalThis, { fetch: real.fetch });
    Date.now = real.now;
    console.warn = real.warn;
    delete process.env.VERCEL_ENV;
  }
});

test("each channel is counted once a day, further back only while it is not known to be busy, and only numbers are kept", async () => {
  process.env.DITTO_API_KEY = "k";
  const kept = new Map();
  let turn = false;
  const asked = [];
  const real = { fetch: globalThis.fetch, now: Date.now, warn: console.warn };
  let clock = NOW + 40 * 86_400_000;
  Date.now = () => clock;
  console.warn = () => {};
  const people = { 1: 30, 2: 3, 3: 0 };
  let refuse = null;
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.host === "store.test") return Response.json(JSON.parse(init.body).map(([c, k, ...v]) => {
      if (c === "MGET") return { result: [kept.get(k) ?? null] };
      if (c === "SET" && k.includes("ready:")) return kept.set(k, v[0]), { result: "OK" };
      if (c === "SET") return { result: turn ? null : ((turn = true), "OK") };
      if (c === "HGETALL") return { result: [...(kept.get(k) ?? new Map())].flat() };
      if (c === "HVALS") return { result: [] };
      if (c === "HSET") { const h = kept.get(k) ?? kept.set(k, new Map()).get(k); for (let i = 0; i < v.length; i += 2) h.set(String(v[i]), String(v[i + 1])); }
      return { result: 1 };
    }));
    if (u.pathname.endsWith("/channels")) return Response.json({ channels: [1, 2, 3, 4].map((n) => ({ id: `${n}`, netuid: n })) });
    if (u.searchParams.get("owners_only")) return Response.json({ messages: [] });
    const n = Number(u.searchParams.get("netuid"));
    asked.push([n, u.searchParams.get("before")]);
    if (n === 4) return Response.json({ error: "no_access" }, { status: 403 });
    if (refuse === n) return Response.json({ error: "rate_limited" }, { status: 429 });
    // channel 2 is three people who fill page after page
    const from = u.searchParams.get("before") ? Number((BigInt(u.searchParams.get("before")) >> 22n) + 1420070400000n) : clock;
    return Response.json({ messages: people[n] ? Array.from({ length: 100 }, (_, i) => ({ id: idAt(from - (i + 1) * 60_000), content: "secret words", author: { id: String(9_000_000 + (i % people[n])), username: "somebody" } })) : [] });
  };
  try {
    const { talkTick, talkState } = await import("../lib/hub/sources-talk.ts?counted");
    const go = () => ((turn = false), (clock += 600_000), talkTick(clock + 20_000));
    const book = () => JSON.parse(gunzipSync(Buffer.from([...kept].find(([k]) => k.endsWith("ready:writers"))[1].split(" ")[1], "base64")).toString());
    await go();
    assert.deepEqual(asked.map(([n]) => n), [1, 2, 2, 2, 3, 4], "one page tells a busy channel; three are the most");
    assert.ok(asked[2][1] && asked[3][1] && asked[2][1] !== asked[3][1]);
    assert.deepEqual(Object.values(book()).map(([p]) => p), [30, 3, 0, -1]);
    assert.equal(talkState(), "on, 3 counted");
    assert.doesNotMatch(JSON.stringify(book()), /secret|somebody|9000/);
    await go();
    assert.equal(asked.length, 6, "once a day");
    // refused half way: what was counted is kept, and the rest is for the next round
    clock += 86_400_000;
    refuse = 2;
    await go();
    assert.deepEqual([asked.slice(6).map(([n]) => n), talkState()], [[1, 2], "rate_limited"]);
    refuse = null;
    await go();
    assert.deepEqual(asked.slice(8).map(([n]) => n), [2, 2, 2, 3, 4]);
  } finally {
    Object.assign(globalThis, { fetch: real.fetch });
    Date.now = real.now;
    console.warn = real.warn;
  }
});

test("server to server: the key and Ditto's address in one server file, and no member's browser hears of either", () => {
  const src = read("lib/hub/sources-talk.ts");
  assert.ok(src.startsWith('import "server-only";'));
  assert.match(src, /timingSafeEqual\(/);
  const route = read(`${W}api/hub/news/discord/route.ts`);
  assert.doesNotMatch(route, /export async function GET|SECRET|KEY/);
  assert.match(route, /if \(!request\.headers\.has\("X-Ditto-Signature-256"\)\) return say\(401\);/);
  for (const f of ["terminal/_components/News.tsx", "subnets/_components/LatestNews.tsx"]) assert.doesNotMatch(read(`${W}${f}`), /sources-talk|teamTalk|heyditto/, f);
  assert.doesNotMatch(read("package.json"), /heyditto/, "their package is not needed");
  // the two members' routes that hand it out stay behind the door
  for (const f of ["api/hub/news/route.ts", "api/hub/news/[n]/route.ts"]) assert.match(read(`${W}${f}`), /if \(!isMember\(request\)\) return/);
});
