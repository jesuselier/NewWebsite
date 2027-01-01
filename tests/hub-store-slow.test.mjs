// What the server does when its small store stumbles (Dec 31, 2026): nothing that was to be told is lost, nothing good is
// written over, and nobody can use up its commands from outside.
import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { gunzipSync, gzipSync } from "node:zlib";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
Object.assign(process.env, { KV_REST_API_URL: "https://store.test", KV_REST_API_TOKEN: "t", DISCORD_BOT_TOKEN: "x", DITTO_API_KEY: "k", VERCEL_ENV: "production", DISCORD_WHALE_WEBHOOK: "https://discord.com/api/webhooks/123456/abcdefghijklmnopqrstuvwxyz" });
register("./hub-node-hooks.mjs", import.meta.url);

const real = Date.now;
let off = 0;
Date.now = () => real() + off;
const kv = new Map();
const ends = new Map();
const asked = [];
/** Before the store does it, and after: a thrown error is an answer that never came. */
let before = () => {};
let after = () => {};
let world = async () => { throw new Error("nobody there"); };
const alive = (k) => {
  if (ends.has(k) && ends.get(k) <= Date.now()) for (const m of [kv, ends]) m.delete(k);
  return kv.get(k) ?? null;
};
const bag = (k) => (kv.has(k) ? kv.get(k) : (kv.set(k, new Map()), kv.get(k)));
function run([c, k, ...v]) {
  if (c === "SET") {
    if (v.includes("NX") && alive(k) !== null) return null;
    kv.set(k, String(v[0]));
    ends.delete(k);
    if (v.includes("EX")) ends.set(k, Date.now() + v[v.indexOf("EX") + 1] * 1000);
    return "OK";
  }
  if (c === "GET") return alive(k);
  if (c === "MGET") return [k, ...v].map(alive);
  if (c === "MSET") return [k, ...v].forEach((x, i, all) => i % 2 && kv.set(all[i - 1], String(x))) ?? "OK";
  if (c === "DEL") return [k, ...v].forEach((x) => kv.delete(x)) ?? 1;
  if (c === "HSET") return v.forEach((x, i) => i % 2 && bag(k).set(String(v[i - 1]), String(x))) ?? 1;
  if (c === "HGET") return bag(k).get(String(v[0])) ?? null;
  if (c === "HMGET") return v.map((x) => bag(k).get(String(x)) ?? null);
  if (c === "HGETALL") return [...bag(k)].flat();
  if (c === "HVALS") return [...bag(k).values()];
  if (c === "HLEN") return bag(k).size;
  if (c === "HDEL") return v.forEach((x) => bag(k).delete(String(x))) ?? 1;
  if (c === "HINCRBY") return bag(k).set(String(v[0]), Number(bag(k).get(String(v[0])) ?? 0) + v[1]).size;
  throw new Error(c);
}
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://store.test")) return world(String(url), init);
  const all = JSON.parse(init.body).map(([c, ...v]) => [c, ...v.map((x) => (typeof x === "string" ? x.replace(/^smart:production:/, "") : x))]);
  before(all);
  asked.push(...all);
  const out = all.map((c) => ({ result: run(c) }));
  await after(all);
  return Response.json(out);
};
const NO = () => { throw new Error("The operation was aborted due to timeout"); };
const quiet = (t) => t.mock.method(console, "warn", () => {});

const phone = () => {
  const e = createECDH("prime256v1");
  return { e: "https://fcm.googleapis.com/fcm/send/abc", p: e.generateKeys().toString("base64url"), a: randomBytes(16).toString("base64url") };
};
const postId = (ms) => String(BigInt(ms - 1_420_070_400_000) << 22n);
let pushes = 0;
let signal = "";
let tao = "330";
const outside = async (url, init) => {
  if (url.startsWith("https://fcm")) return pushes++, new Response(null, { status: 201 });
  if (url.includes("/channels/1574455603969925120/")) return Response.json(signal ? [{ id: signal, type: 0, content: "Long TAO", author: { id: "1", username: "a" }, attachments: [], embeds: [], mentions: [] }] : []);
  if (url.includes("discord.com")) return Response.json([]);
  if (url.includes("hyperliquid")) return Response.json(JSON.parse(init.body).type === "allMids" ? { TAO: tao, BTC: "90000" } : []);
  throw new Error("nobody there");
};
const names = async () => [];
const reset = () => {
  before = after = () => {};
  world = outside;
  pushes = 0;
};

test("a signal reaches the phones although the store stumbles: the list of phones does not come, or its word that the signal is taken", async (t) => {
  quiet(t);
  const { keepDevice, phoneTick } = await import("../lib/hub/bagAlerts.ts");
  for (const [says, what] of [["HGETALL", "before"], ["SET", "after"]]) {
    reset();
    off += 7_200_000;
    signal = postId(Date.now() - 20_000);
    await keepDevice(phone(), { ns: [], st: [], sg: 1, lv: [] });
    let once = 1;
    const fails = (all) => all.some((c) => c[0] === says && /^push:s/.test(c[1])) && once-- > 0 && NO();
    if (what === "before") before = fails;
    else after = fails;
    assert.equal((await phoneTick(names)).signals, "failed", says);
    assert.equal(pushes, 0);
    off += 60_000;
    assert.equal((await phoneTick(names)).signals, 1, `${says}: the next minute tells it`);
    for (let i = 0; i < 3; i++) {
      off += 60_000;
      assert.equal((await phoneTick(names)).signals, 0, "and once is enough");
    }
    assert.equal(pushes, 1);
  }
  // another server, which has not seen it: it was told
  const other = await import("../lib/hub/bagAlerts.ts?other");
  assert.equal((await other.phoneTick(names)).signals, 0);
  assert.equal(pushes, 1);
});

test("a price a member set is told although the store does not say in time that it noted it, and once", async (t) => {
  quiet(t);
  reset();
  signal = "";
  off += 7_200_000;
  const { keepDevice, phoneTick } = await import("../lib/hub/bagAlerts.ts");
  await keepDevice(phone(), { ns: [], st: [], sg: 0, lv: [[0, 320, 1, 111]] });
  after = (all) => all.some((c) => c[0] === "HSET" && c[1] === "push:levels") && NO();
  assert.equal((await phoneTick(names)).levels, 1);
  after = () => {};
  for (let i = 0; i < 3; i++) {
    off += 60_000;
    assert.equal((await phoneTick(names)).levels, 0);
  }
  assert.equal(pushes, 1);
  // a subnet's price of a chain that stopped answering is no price of now
  assert.match(read("lib/hub/bagAlerts.ts"), /const nets = live\?\.bt && now - live\.bt\.t < OLD_MS \? live\.bt\.prices : null;/);
});

test("what is there is not written over by a round that could not read it", async (t) => {
  quiet(t);
  reset();
  const pack = (x) => `${Date.now()} ${gzipSync(JSON.stringify(x)).toString("base64")}`;
  const unpack = (k) => JSON.parse(gunzipSync(Buffer.from(kv.get(k).split(" ")[1], "base64")).toString());
  const nets = Array.from({ length: 100 }, (_, i) => i + 1);
  const hour = Math.floor(Date.now() / 1000) - 3600;
  kv.set("ready:writers", pack(Object.fromEntries(nets.map((n) => [n, [12, hour]]))));
  kv.set("talk:state", new Map([["nets", JSON.stringify({ at: Date.now(), all: nets })], ["hook", JSON.stringify({ id: "h", secret: "s3", at: Date.now() })], ...nets.map((n) => [`r${n}`, String(Date.now() - 3_600_000)])]));
  world = async () => Response.json({ channel_id: "1", messages: [], webhooks: [{ id: "h", enabled: true }] });
  before = (all) => all[0][0] === "MGET" && NO();
  const { talkTick } = await import("../lib/hub/sources-talk.ts");
  await talkTick(Date.now() + 25_000);
  assert.equal(Object.keys(unpack("ready:writers")).length, 100);
  kv.set("ready:code", pack({ "a/b": 5 }));
  const { codeTick } = await import("../lib/hub/sources-code.ts");
  world = async () => new Response("", { status: 500 });
  await assert.rejects(codeTick(["a/b"], Date.now() + 1000));
  assert.deepEqual(unpack("ready:code"), { "a/b": 5 });
  // X is paid for each account: "nothing is known" would ask about all of them
  assert.match(read("lib/hub/sources-posts.ts"), /const \[was, known, news\] = await sureReady\(\["posts", "faces", "news"\]\);/);
});

test("Ditto's calls: two at once on a server that just started, and one after the store did not answer, are taken", async (t) => {
  quiet(t);
  reset();
  bag("talk:state").set("hook", JSON.stringify({ id: "h", secret: "s3", at: Date.now() }));
  const call = () => {
    const raw = JSON.stringify({ event: "bittensor.discord.test", data: {} });
    const at = String(Math.floor(Date.now() / 1000));
    return [new Headers({ "X-Ditto-Timestamp": at, "X-Ditto-Signature-256": `sha256=${createHmac("sha256", "s3").update(`${at}.${raw}`).digest("hex")}` }), raw];
  };
  const one = await import("../lib/hub/sources-talk.ts?one");
  after = () => new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(await Promise.all([one.hear(...call()), one.hear(...call())]), ["taken", "taken"]);
  const two = await import("../lib/hub/sources-talk.ts?two");
  after = NO;
  await assert.rejects(two.hear(...call()));
  after = () => {};
  assert.equal(await two.hear(...call()), "taken");
  const [headers, raw] = call();
  headers.set("X-Ditto-Signature-256", `sha256=${"0".repeat(64)}`);
  assert.equal(await two.hear(headers, raw), "no");
});

test("a whale move Discord took is noted at the second try", async (t) => {
  quiet(t);
  reset();
  let posts = 0;
  world = async () => (posts++, new Response(null, { status: 204 }));
  const { whaleAlerts } = await import("../lib/hub/whaleAlerts.ts");
  kv.set("whale:told", "{}");
  const view = { moves: { "1d": [["5w", 64, 20_000]] }, taoUsd: 300, price: { 64: 0.1 }, who: {}, nets: { 64: { name: "Chutes" } } };
  let once = 1;
  before = (all) => all[0][0] === "SET" && all[0][1] === "whale:told" && once-- > 0 && NO();
  assert.equal(await whaleAlerts(view), "sent 1");
  off += 720_000;
  assert.equal(await whaleAlerts(view), "nothing new");
  assert.equal(posts, 1);
});

test("the store counts every command: many answers go in one, and a round is taken once in eight minutes", async (t) => {
  quiet(t);
  reset();
  const { putMany, takeReady } = await import("../lib/hub/ready.ts");
  asked.length = 0;
  await putMany([{ name: "a", at: 1, body: "one" }, { name: "b", at: 2, body: "two" }]);
  assert.deepEqual(asked.map((c) => [c[0], c[1], c[3]]), [["MSET", "ready:a", "ready:b"]]);
  assert.deepEqual(await takeReady(["a", "b", "c"]), [{ at: 1, body: "one" }, { at: 2, body: "two" }, null]);
  assert.match(read("lib/hub/sources-subnet-facts.ts"), /await putMany\(\[\.\.\.good\.map/);
  const { freeRound, takeRound } = await import("../lib/hub/clock.ts");
  assert.deepEqual([await takeRound(), await takeRound()], [true, false]);
  off += 481_000;
  assert.equal(await takeRound(), true);
  await freeRound();
  assert.equal(await takeRound(), true, "one that failed is anybody's again");
  before = NO;
  assert.equal(await takeRound(), true, "without the store it goes on as before");
  const route = read("app/(swarm)/swarm/api/hub/whales/tick/route.ts");
  assert.ok(route.indexOf("if (!(await takeRound())) return") < route.indexOf("await windClock"));
  assert.match(route, /await freeRound\(\);\n {4}return Response\.json\(\{ alerts: "failed" \}, \{ status: 503/);
});

test("a server that just woke up and can't reach the store never says that there is no news (Jesus, Jan 1, 2027: \"randomly showed me new subnets on news instead of the news\")", async (t) => {
  t.mock.method(console, "warn", () => {});
  before = () => {};
  const key = process.env.X_API_TOKEN;
  process.env.X_API_TOKEN = "k";
  try {
    const { putReady } = await import("../lib/hub/ready.ts");
    const at = Date.now();
    await putReady([
      { name: "faces", at, body: JSON.stringify({ chutes_ai: ["1", "Chutes", "chutes_ai", "", Math.floor(at / 1000)] }) },
      { name: "news", at, body: JSON.stringify({ at, posts: [{ id: "1", by: "chutes_ai", at, text: "New", ok: Math.floor(at / 1000) }], read: {}, nets: { chutes_ai: [64] } }) },
    ]);
    const news = await import("../lib/hub/sources-news.ts?woke");
    before = NO;
    assert.equal(await news.getNews(), null, "not known, which is not none");
    before = () => {};
    off += 11_000;
    assert.deepEqual((await news.getNews()).posts.map((p) => p.text), ["New"], "and the next one who asks gets it");
    before = NO;
    off += 11_000;
    assert.equal((await news.getNews()).posts.length, 1, "what is known stays");
    // the signals and the announcements: with neither the store nor Discord
    world = NO;
    const signals = await import("../lib/hub/sources-signals.ts?woke");
    assert.equal(await signals.getSignals(), null);
    await assert.rejects(signals.getAnnounced());
  } finally {
    before = () => {};
    world = async () => { throw new Error("nobody there"); };
    if (key === undefined) delete process.env.X_API_TOKEN;
    else process.env.X_API_TOKEN = key;
  }
  const route = read("app/(swarm)/swarm/api/hub/news/route.ts");
  assert.match(route, /if \(!view\) return Response\.json\(\{ error: "not now" \}, \{ status: 503, headers: HEAD \}\);/);
  assert.match(route, /if \(\(!talks \|\| !big\) && began - WOKE < YOUNG_MS && request\.headers\.has\(HAVE\)\) return new Response\(null, \{ status: 204, headers: HEAD \}\);/, "a list with a piece missing takes no whole one's place");
  assert.match(read("app/(swarm)/swarm/api/hub/signals/route.ts"), /if \(!signals\) return Response\.json\(\{ error: "not now" \}, \{ status: 503, headers: HEAD \}\);/);
  assert.match(read("app/(swarm)/swarm/terminal/_components/News.tsx"), /if \(!data && show !== "trades"\) items\.length = 0;/, "the new subnets alone are not the news");
  assert.match(read("app/(swarm)/swarm/terminal/_components/answer.ts"), /last === null && bad === 1 \? SOON_MS/, "nothing on the screen yet: asked again at once");
});
