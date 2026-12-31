// The Portfolio's notifications (Dec 28, 2026): the message sealed as the standard's own example, signed, sent only to the
// browsers' push services, told once. node --test tests/hub-push.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import * as P from "../lib/hub/webPush.ts";
import * as B from "../lib/hub/bags.ts";
import * as A from "../lib/hub/alerts.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const b = (s) => Buffer.from(s, "base64url");
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc:def";
// RFC 8291, section 5 and appendix A
const RFC = {
  text: "When I grow up, I want to be a watermelon",
  sub: { e: ENDPOINT, p: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", a: "BTBZMqHH6r4Tts7J_aSIgg" },
  theirs: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  own: { salt: b("DGv6ra1nlYgDCS1FRnbzlw"), key: b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw") },
  out: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
/** What a browser does with it. */
function opened(body, priv, auth) {
  const [salt, ours, data] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(b(priv));
  const hk = (k, s, i, n) => Buffer.from(hkdfSync("sha256", k, s, i, n));
  const ikm = hk(ecdh.computeSecret(ours), b(auth), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), ours]), 32);
  const d = createDecipheriv("aes-128-gcm", hk(ikm, salt, "Content-Encoding: aes128gcm\0", 16), hk(ikm, salt, "Content-Encoding: nonce\0", 12));
  d.setAuthTag(data.subarray(-16));
  const out = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
  assert.equal(out.at(-1), 2);
  return out.subarray(0, -1).toString();
}

test("a message is sealed as RFC 8291's example, and only its own browser can open it", () => {
  assert.equal(P.sealed(RFC.text, RFC.sub, RFC.own).toString("base64url"), RFC.out);
  const words = JSON.stringify({ title: "engy up 7.2% in an hour", body: "\u{1F41D} \u00e9" });
  const one = P.sealed(words, RFC.sub);
  assert.equal(opened(one, RFC.theirs, RFC.sub.a), words);
  assert.notDeepEqual(one, P.sealed(words, RFC.sub), "a new key and salt every time");
});

test("it is signed with the site's own key, for that push service alone", () => {
  const k = P.newPushKeys();
  const [, t, pub] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(P.signedBy(k, ENDPOINT, "https://site.example", 1_000));
  assert.equal(pub, P.publicKeyOf(k));
  assert.equal(b(pub).length, 65);
  const [head, body, sig] = t.split(".");
  assert.deepEqual(JSON.parse(b(head)), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(b(body)), { aud: "https://fcm.googleapis.com", exp: 44_200, sub: "https://site.example" });
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: { kty: "EC", crv: "P-256", x: k.x, y: k.y }, format: "jwk" }), dsaEncoding: "ieee-p1363" }, b(sig)));
});

test("the site only ever sends to the browsers' own push services", () => {
  const keys = { p256dh: RFC.sub.p, auth: RFC.sub.a };
  for (const ok of [ENDPOINT, "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/QAbc", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(P.subIn({ endpoint: ok, keys })?.e, ok);
  for (const no of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com.evil.example/x", "https://evil.example/fcm.googleapis.com", "https://u:p@fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/latest", "https://a.b.notify.windows.com/x", "file:///etc/passwd", "", null, 5, `https://fcm.googleapis.com/${"x".repeat(1_000)}`]) assert.equal(P.subIn({ endpoint: no, keys }), null, String(no));
  for (const bad of [null, {}, { endpoint: ENDPOINT }, { endpoint: ENDPOINT, keys: { p256dh: "AAAA", auth: RFC.sub.a } }, { endpoint: ENDPOINT, keys: { p256dh: RFC.sub.p, auth: "AAAA" } }]) assert.equal(P.subIn(bad), null);
});

test("sending: what a browser would get, and a device that is gone is known", async () => {
  const k = P.newPushKeys();
  let got;
  const ask = (status) => async (url, init) => {
    got = { url, init };
    return new Response(null, { status });
  };
  assert.equal(await P.sendPush(RFC.sub, "hello", k, "https://site.example", ask(201)), "sent");
  assert.equal(got.url, ENDPOINT);
  assert.equal(got.init.headers["Content-Encoding"], "aes128gcm");
  assert.equal(got.init.redirect, "error");
  assert.equal(opened(Buffer.from(got.init.body), RFC.theirs, RFC.sub.a), "hello");
  for (const [status, how] of [[410, "gone"], [404, "gone"], [500, "failed"], [403, "failed"]]) assert.equal(await P.sendPush(RFC.sub, "x", k, "https://site.example", ask(status)), how);
  assert.equal(await P.sendPush(RFC.sub, "x", k, "https://site.example", async () => { throw new Error("down"); }), "failed");
});

const H = 3_600_000;
const NOW = 100 * 24 * H + 23.8 * H;
const day = (n, by, now = NOW) => ({ is: "day", key: `d${n}:${Math.floor(now / 864e5)}:${by > 0 ? "u" : "d"}`, n, by });
test("each thing is told once: not again half an hour later, nor because midnight passed, but again when it has doubled", () => {
  const one = B.freshNews([day(64, -0.11)], {}, NOW);
  assert.equal(one.fresh.length, 1);
  const two = B.freshNews([day(64, -0.12, NOW + H)], one.told, NOW + H);
  assert.notEqual(day(64, -0.12, NOW + H).key, day(64, -0.11).key, "another day");
  assert.equal(two.fresh.length, 0);
  assert.equal(B.freshNews([day(64, -0.23, NOW + H)], two.told, NOW + 2 * H).fresh.length, 1, "twice as much");
  assert.equal(B.freshNews([day(64, 0.12, NOW + H)], two.told, NOW + 2 * H).fresh.length, 1, "the other way");
  assert.equal(B.freshNews([day(64, -0.12)], two.told, NOW + 20 * H).fresh.length, 1, "it had gone, and is back");
  // still going on, looked at all the time: never again
  let told = one.told;
  for (let i = 1; i < 60; i++) {
    const next = B.freshNews([day(64, -0.13)], told, NOW + i * H);
    assert.equal(next.fresh.length, 0);
    told = next.told;
  }
  // a jump from this morning is noted, not told
  const old = { is: "hour", key: "h64:1", n: 64, at: NOW - 5 * H, by: 0.07, on: false };
  const late = B.freshNews([old], {}, NOW);
  assert.equal(late.fresh.length, 0);
  assert.ok(late.told["h64:1"]);
  assert.equal(B.freshNews([{ ...old, at: NOW - H }], {}, NOW).fresh.length, 1);
});

test("one notification about all of it, in plain words", () => {
  const name = (n) => ({ 0: "TAO", 64: "Chutes", 51: "Lium", 4: "Targon" })[n];
  const money = (x) => `$${Math.round(x / 1e3)}K`;
  const hour = { is: "hour", key: "h64:9", n: 64, at: NOW, by: 0.072, on: true };
  const whale = (n, usd, team = false) => ({ is: "whale", key: `wabc${n}:1`, n, usd, w: "5", team });
  assert.equal(B.noteOf([], name, money), null);
  assert.deepEqual(B.noteOf([hour, day(64, 0.15)], name, money), { title: "Chutes up 7.2% in an hour", body: "You hold it. Tap to see your Portfolio.", tag: "h64:9", url: "/portfolio" });
  assert.equal(B.noteOf([day(0, -0.061)], name, money).title, "TAO down 6.1% in 24 hours");
  assert.equal(B.noteOf([day(4, 0.234)], name, money).title, "Targon up 23% in 24 hours");
  assert.equal(B.noteOf([whale(51, -351_000)], name, money).title, "A whale sold $351K of Lium");
  assert.equal(B.noteOf([whale(51, -351_000, true)], name, money).title, "Lium team moved out $351K");
  assert.equal(B.noteOf([{ is: "risk", key: "r4", n: 4 }], name, money).title, "Targon could be removed from Bittensor");
  const many = B.noteOf([hour, day(0, 0.06), day(4, 0.2), whale(51, 2e5), whale(4, 3e5), { is: "risk", key: "r4", n: 4 }], name, money);
  assert.equal(many.title, "6 alerts on what you hold");
  assert.deepEqual(many.body.split("\n"), ["Chutes up 7.2% in an hour", "TAO up 6.0% in 24 hours", "Targon up 20% in 24 hours", "A whale bought $200K of Lium", "and 2 more"]);
  // starred, not held (Dec 30, 2026): it says so, and opens that subnet
  const page = (n) => (n === 64 ? null : `/subnets/${n}`);
  assert.deepEqual(B.noteOf([day(4, 0.2)], name, money, page), { title: "Targon up 20% in 24 hours", body: "It is on your watchlist.", tag: "d4u", url: "/subnets/4" });
  assert.equal(B.noteOf([hour], name, money, page).url, "/portfolio");
  const both = B.noteOf([hour, day(4, 0.2)], name, money, page);
  assert.deepEqual([both.title, both.url], ["2 alerts on your coins", "/terminal"]);
});

test("a price a member set: told when it is reached, from the side it was set on, in their own number", () => {
  const price = (n) => ({ 0: 231.4, 64: 8.61 })[n] ?? null;
  const money = (x) => `$${x.toFixed(2)}`;
  const name = (n) => (n ? "Chutes" : "TAO");
  const page = (n) => (n ? "/subnets/64-chutes" : "/bittensor");
  assert.deepEqual([[64, 8.61, 1, 1], [64, 8.7, 1, 2], [64, 8.5, 0, 3], [64, 9, 0, 4], [51, 1, 1, 5]].map((l) => A.reached(l, price)), [true, false, false, true, false], "one with no price is not reached");
  assert.equal(A.levelWords([64, 9999.5, 1, 1]), "above $9,999.50");
  assert.equal(A.levelWords([64, 0.001234, 0, 1]), "below $0.001234");
  assert.deepEqual(A.levelNote([[64, 8.5, 1, 7]], name, money, price, page), { title: "Chutes is above $8.50", body: "$8.61 now. You set this alert.", tag: "l7", url: "/subnets/64-chutes" });
  const two = A.levelNote([[64, 8.5, 1, 7], [0, 240, 0, 8]], name, money, price, page);
  assert.deepEqual([two.title, two.body, two.url], ["2 price alerts", "Chutes is above $8.50\nTAO is below $240.00", "/terminal"]);
  assert.equal(A.levelNote([], name, money, price, page), null);
});

test("a new signal: his words, cut short; a picture alone says so", () => {
  const by = "Jesus Martinez";
  assert.deepEqual(A.signalNote([{ id: "9", by, text: "Watching\n Chutes " }]), { title: "New signal from Jesus Martinez", body: "Watching Chutes", tag: "s9", url: "/terminal" });
  assert.equal(A.signalNote([{ id: "9", by, text: "" }]).body, "Tap to see the picture.");
  const long = A.signalNote([{ id: "9", by, text: "a".repeat(900) }, { id: "8", by, text: "b" }]);
  assert.equal(long.title, "2 new signals");
  assert.equal(long.body.length, 240);
  assert.equal(A.signalNote([{ id: "9", by, text: "Up" }, { id: "8", by: "Second", text: "Down" }, { id: "7", by, text: "" }]).body, "Jesus Martinez: Up\nSecond: Down", "two traders: who said what");
  assert.equal(A.signalNote([]), null);
});

test("of what a browser sends, only coins, prices and yes or no are kept", () => {
  assert.deepEqual(A.wantsIn(null), { ns: [], st: [], sg: 0, lv: [] });
  assert.deepEqual(A.wantsIn({ ns: [64, 64, "5abc", -1, 1.5, 0], st: "x", sg: "yes", lv: [[64, 9, 1, 5], [64, -9, 1, 5], [64, 9, 2, 5], ["64", 9, 1, 5], [64, 9, 1], [64, 9, 1, 5, 1]], address: "5abc" }), { ns: [64, 0], st: [], sg: 0, lv: [[64, 9, 1, 5]] });
  assert.equal(A.wantsIn({ lv: Array.from({ length: 50 }, (_, i) => [1, 1, 1, i + 1]) }).lv.length, A.MOST_LEVELS);
});

test("what the site keeps for a device: where to send and which coins, for members, forgotten in time", () => {
  const src = read("lib/hub/bagAlerts.ts");
  assert.match(src, /type Device = PushSub & \{ ns: number\[\]; st\?: number\[\]; sg\?: 0 \| 1; at: number \};/);
  assert.match(src, /JSON\.stringify\(\{ \.\.\.sub, ns, st, sg, at: Date\.now\(\) \} satisfies Device\)/);
  // the signals are what members pay for: they stop sooner, and each is told by one server, once
  assert.match(src, /const SIGNALS_KEEP_MS = 14 \* 86_400_000;/);
  assert.match(src, /d\.sg && now - d\.at < SIGNALS_KEEP_MS/);
  assert.match(src, /\["SET", signalKey\(s\.id\), TELLING, "NX", "EX", TELLING_S\]/);
  assert.match(src, /const KEEP_MS = 30 \* 86_400_000;/);
  const route = read("app/(swarm)/swarm/api/hub/alerts/route.ts");
  for (const m of ["GET", "POST"]) assert.match(route, new RegExp(`export async function ${m}\\(request: NextRequest\\): Promise<Response> \\{\\s*if \\(!isMember\\(request\\)\\) return say\\(\\{ error: "members only" \\}, 403\\);`));
  const push = read("app/(swarm)/swarm/_member/push.ts");
  assert.deepEqual([...push.matchAll(/send\("(\w+)", (\{.*?\})\)(?:;|\.catch)/g)].map((m) => [m[1], m[2]]), [["DELETE", "{ e: sub.endpoint }"]]);
  assert.match(push, /send\("POST", \{ sub: sub\.toJSON\(\), \.\.\.want \}\)/);
  assert.match(push, /function wanted\(\): Wants \{/);
  // the minute's clock tells the phones whatever X and Discord do
  const tick = read("app/(swarm)/swarm/api/hub/news/tick/route.ts");
  assert.ok(tick.indexOf("phoneTick(getSubnetNames)") > 0 && tick.indexOf("phoneTick(getSubnetNames)") < tick.indexOf("if (!newsOn() && !talkOn())"));
  // the worker answers no request, so it can never show an old page, and opens only our own pages
  const sw = read("public/brand/swarm/app/sw.js");
  assert.ok(!/addEventListener\("fetch"|caches/.test(sw));
  assert.match(sw, /\/\^\\\/\[a-z\]\/\.test\(asked\)/);
  const app = JSON.parse(read("public/brand/swarm/app/manifest.webmanifest"));
  assert.deepEqual([app.start_url, app.scope, app.display], ["/portfolio", "/", "standalone"]);
  assert.match(read("app/(swarm)/layout.tsx"), /manifest: "\/brand\/swarm\/app\/manifest\.webmanifest"/);
});
