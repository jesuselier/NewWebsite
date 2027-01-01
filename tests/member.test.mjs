// The Swarm members' gate (Dec 28, 2026; Jesus: "How can we get the website by our whop subscription? Gate", "for the
// analytics and hub it's gated"): who is signed in, what Whop is asked, and that no free page holds a member's numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { NO_HUB, builtHub } from "./built-hub.mjs";
import { backTo, memberPath } from "../lib/member/paths.ts";
import * as S from "../lib/member/session.ts";
import { askAgain, DISCORD_JS, DISCORD_KEY, readLinked } from "../lib/member/discordKept.ts";
import { authorizeUrl, discordLinked, discordReads, errorNumber, hasAccess, keyKind, keyWorks, memberNow, whoSignedIn } from "../lib/member/whop.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const ENV = { VERCEL_ENV: "production", WHOP_CLIENT_ID: "app_test", WHOP_CLIENT_SECRET: "not-a-real-one", WHOP_API_KEY: "test-key-a", WHOP_PRODUCT_IDS: "prod_one, prod_two" };
const NOW = 1_800_000_000;
const quiet = async (f) => {
  const was = console.error;
  console.error = () => {};
  try {
    return await f();
  } finally {
    console.error = was;
  }
};

test("the settings: the three there must be, or none; without them production has no members at all", () => {
  assert.deepEqual(S.whopSettings(ENV).products, ["prod_one", "prod_two", ...S.SWARM_PRODUCTS]);
  assert.equal(S.SWARM_PRODUCTS.length, 3);
  // named in the setting too, each is asked about once
  assert.deepEqual(S.whopSettings({ ...ENV, WHOP_PRODUCT_IDS: S.SWARM_PRODUCTS.slice(0, 2).join(",") }).products, [...S.SWARM_PRODUCTS]);
  for (const k of ["WHOP_CLIENT_ID", "WHOP_API_KEY", "WHOP_PRODUCT_IDS"]) {
    const env = { ...ENV, [k]: " " };
    assert.equal(S.whopSettings(env), null, k);
    assert.equal(S.memberKey(env), null, k);
    assert.equal(S.pagesPass(env), null, k);
    assert.equal(S.previewSwitch(env), false, `${k}: no open door in production`);
  }
  // a plan's or a page's id is not a product's
  assert.equal(S.whopSettings({ ...ENV, WHOP_PRODUCT_IDS: "plan_abc, earlybirdvip" }), null);
  // the preview's switch: only on a preview, and only until the settings are there
  assert.equal(S.previewSwitch({ VERCEL_ENV: "preview" }), true);
  assert.equal(S.previewSwitch({ ...ENV, VERCEL_ENV: "preview" }), false);
  for (const v of ["production", "development", undefined]) assert.equal(S.previewSwitch({ VERCEL_ENV: v }), false, String(v));
});

test("the cookie: only what this server signed, for this use, and not from the preview", () => {
  const key = S.memberKey(ENV);
  const s = { u: "user_abc123", c: NOW };
  const token = S.sealSession(key, s);
  assert.deepEqual(S.readSession(key, token, NOW + 10), s);
  const [body, sig] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ u: "user_other", c: NOW })).toString("base64url");
  for (const bad of [undefined, "", ".", token.slice(0, -1), `${forged}.${sig}`, `${body}.`, `${body}.${"A".repeat(sig.length)}`, "x".repeat(5000), `${body}.${sig}.x`]) {
    assert.equal(S.readSession(key, bad, NOW), null, String(bad).slice(0, 40));
  }
  // another key: a changed Whop key signs everyone out, and the preview's own signature opens nothing in production
  assert.equal(S.readSession(S.memberKey({ ...ENV, WHOP_API_KEY: "test-key-b" }), token, NOW), null);
  const preview = S.memberKey({ VERCEL_ENV: "preview" });
  assert.equal(S.readSession(key, S.sealSession(preview, { u: "preview", c: NOW }), NOW), null);
  assert.equal(S.readSession(null, token, NOW), null);
  // a sign-in on its way is not a session
  const flow = S.newFlow("/hub", NOW);
  assert.equal(S.readSession(key, S.sealFlow(key, flow), NOW), null);
  assert.deepEqual(S.readFlow(key, S.sealFlow(key, flow), NOW + 599), flow);
  assert.equal(S.readFlow(key, S.sealFlow(key, flow), NOW + 601), null);
  assert.equal(S.readFlow(key, token, NOW), null);
  // odd contents, though signed
  for (const bad of [{ u: "someone", c: NOW }, { u: "user_a" }, { u: "user_a", c: NOW + 9_999 }, { u: "user_a", c: NOW - S.STAY_S - 1 }, null, 7]) {
    assert.equal(S.readSession(key, S.sealSession(key, bad), NOW), null, JSON.stringify(bad));
  }
});

test("asked again every day; a cancelled member is out within a day, and Whop being down does not lock members out", () => {
  const s = { u: "user_a", c: NOW };
  assert.equal(S.recheckDue(s, NOW + S.DAY_S), false);
  assert.equal(S.recheckDue(s, NOW + S.DAY_S + 1), true);
  // after a try in vain: ten minutes' wait
  assert.equal(S.recheckDue({ ...s, r: NOW + S.DAY_S + 1 }, NOW + S.DAY_S + 500), false);
  assert.equal(S.recheckDue({ ...s, r: NOW + S.DAY_S + 1 }, NOW + S.DAY_S + 700), true);
  assert.equal(S.stillGood(s, NOW + S.GRACE_S), true);
  assert.equal(S.stillGood(s, NOW + S.GRACE_S + 1), false);
  const proxy = read("proxy.ts");
  // whoever has the cookie but no yes: Whop is asked through their own sign-in, and nothing of a member's page goes out before
  assert.match(proxy, /if \(answer === "no"\) return askAgain\(request\);/);
  assert.match(proxy, /if \(!stillGood\(now, nowS\)\) return askAgain\(request\);/);
  assert.match(proxy, /if \(!session\) return askAgain\(request\);/);
  assert.equal((proxy.match(/NextResponse\.rewrite\(url\)/g) ?? []).length, 1);
  assert.ok(proxy.indexOf("NextResponse.rewrite(url)") > proxy.indexOf("!stillGood(now, nowS)"));
});

test("the cookies: no script reads the real one, HTTPS and this host only", () => {
  const [real, shown] = S.memberCookies(S.memberKey(ENV), { u: "user_a", c: NOW });
  assert.equal(real.name, S.MEMBER_COOKIE);
  assert.ok(real.name.startsWith("__Host-") && real.httpOnly && real.secure && real.path === "/" && !("domain" in real) && real.sameSite === "lax");
  assert.deepEqual([shown.name, shown.value, shown.secure], ["swarm_in", "1", true]);
  const flow = S.flowCookie(S.memberKey(ENV), S.newFlow("/hub", NOW));
  assert.ok(flow.httpOnly && flow.secure && flow.maxAge === 600);
  for (const c of [...S.goneCookies(), S.goneFlow()]) assert.equal(c.maxAge, 0);
  // the cosmetic one opens nothing: nothing on the server reads it
  for (const f of ["proxy.ts", "lib/member/request.ts", "app/(swarm)/swarm/api/hub/shorters/route.ts"]) assert.doesNotMatch(read(f), /SHOWN_COOKIE|swarm_in/);
});

test("the pages' addresses: which have a member version, and a sign-in only comes back to our own pages", () => {
  for (const [p, to] of [["/hub", "hub"], ["/swarm/hub", "hub"], ["/hub/", "hub"], ["/subnets", "subnets"], ["/subnets/64-chutes", "subnets/64-chutes"], ["/subnets/51-vs-64", "subnets/51-vs-64"], ["/swarm/subnets/scores", "subnets/scores"], ["/whales", "whales"], ["/swarm/terminal", "terminal"], ["/trending", "trending"], ["/swarm/trending", "trending"], ["/portfolio", "portfolio"], ["/crypto", "crypto"], ["/swarm/crypto", "crypto"]]) {
    assert.equal(memberPath(p, "PASS"), `/swarm/m/PASS/${to}`, p);
  }
  for (const p of ["/", "/burns", "/gamma", "/venice", "/join", "/swarm/m/x/hub", "/subnets/../hub", "/subnets/0", "/subnets/64-Chutes", "/hubx", "/swarm/swarm/hub", "/subnets/scores/x"]) assert.equal(memberPath(p, "PASS"), null, p);
  for (const ok of ["/", "/hub", "/burns", "/venice", "/subnets/64-chutes", "/swarm/price"]) assert.equal(backTo(ok, "/hub"), ok);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/hub?x=1", "/hub#x", "javascript:alert(1)", "/join", "", null, undefined, `/subnets/${"1-a".repeat(100)}`]) assert.equal(backTo(bad, "/hub"), "/hub", String(bad));
});

test("proxy.ts: runs for a member's cookie on the member addresses only, and the secret address is nobody's to ask for", async () => {
  const src = read("proxy.ts");
  const sources = [...src.matchAll(/source: "([^"]+)", has: \[\{ type: "cookie", key: "([^"]+)" \}\]/g)];
  assert.deepEqual(sources.map((m) => m[1]).sort(), ["/", "/affiliate", "/crypto", "/hub", "/portfolio", "/subnets/:path*", "/swarm/affiliate", "/swarm/crypto", "/swarm/hub", "/swarm/portfolio", "/swarm/subnets/:path*", "/swarm/terminal", "/swarm/trending", "/swarm/whales", "/terminal", "/trending", "/whales"]);
  for (const [, , key] of sources) assert.equal(key, S.MEMBER_COOKIE);
  assert.match(src, /matcher: \[\s*"\/swarm\/m\/:path\*",/);
  assert.match(src, /if \(\/\^\\\/swarm\\\/m\(\?:\\\/\|\$\)\/i\.test\(decoded\(pathname\)\)\) return NextResponse\.rewrite\(new URL\("\/swarm\/page-not-found", request\.url\)\);/);
  assert.match(src, /out\.headers\.set\("Cache-Control", "private, no-cache, must-revalidate"\);/);
  // joinswarm.ai itself opens a member's Portfolio, from outside or from the logo: the front page is for people who are not in
  assert.match(src, /if \(pathname === "\/"\) \{\s*if \(!ours\(request\)\) return NextResponse\.next\(\);\s*\/\/ [^\n]*\n\s*const first = NextResponse\.redirect\(new URL\(request\.cookies\.get\("swarm_home"\)\?\.value === "terminal" \? "\/terminal" : "\/portfolio", request\.url\), 307\);\s*first\.headers\.set\("Cache-Control", "private, no-store"\);/);
  assert.match(src, /function ours\(request: NextRequest\): boolean \{\s*return \/\^\(\?:www\\\.\)\?joinswarm\\\.ai\$\/i\.test\([^\n]* && opened\(request\);/);
  assert.match(src, /function opened\(request: NextRequest\): boolean \{\s*return \(request\.headers\.get\("sec-fetch-dest"\) \?\? "document"\) === "document";/);
  // the app's other site has no member pages, whatever cookie comes with the request
  const host = new RegExp(/if \(!\/(.+)\/i\.test\(request\.headers\.get\("host"\) \?\? ""\)\) return NextResponse\.next\(\);/.exec(src)[1], "i");
  for (const ok of ["www.joinswarm.ai", "joinswarm.ai", "localhost:3114", "new-website-abc.vercel.app"]) assert.ok(host.test(ok), ok);
  for (const no of ["www.martinezaccess.com", "martinezaccess.com", "joinswarm.ai.evil.example", "xjoinswarm.ai", ""]) assert.ok(!host.test(no), no);
  // every member page asks for the secret itself, is out of search, and is built or kept only under it
  const M = "app/(swarm)/swarm/m/[pass]/";
  const pages = readdirSync(new URL(M, root), { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith("page.tsx"));
  assert.ok(pages.length >= 4);
  for (const f of pages) {
    const page = read(`${M}${f}`);
    assert.match(page, /pass !== pagesPass\(process\.env\)/, f);
    assert.match(page, /notFound\(\)/, f);
    assert.match(page, /index: false, follow: false/, f);
  }
  const pass = S.pagesPass({ ...ENV, VERCEL_GIT_COMMIT_SHA: "a" });
  assert.match(pass, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(pass, S.pagesPass({ ...ENV, VERCEL_GIT_COMMIT_SHA: "b" }), "a new one with every deployment");
});

test("signing in at Whop: its own page, state, nonce and PKCE; the id is all that is kept", async () => {
  const flow = S.newFlow("/hub", NOW);
  const u = new URL(authorizeUrl({ clientId: "app_test", redirectUri: "https://www.joinswarm.ai/swarm/api/member/back", state: flow.s, nonce: flow.n, challenge: S.challengeOf(flow.v) }));
  assert.equal(u.origin + u.pathname, "https://api.whop.com/oauth/authorize");
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    response_type: "code", client_id: "app_test", redirect_uri: "https://www.joinswarm.ai/swarm/api/member/back", scope: "openid",
    state: flow.s, nonce: flow.n, code_challenge: createHash("sha256").update(flow.v).digest("base64url"), code_challenge_method: "S256",
  });
  assert.ok(flow.v.length >= 43 && flow.v.length <= 128, "a PKCE verifier's length");
  const idToken = (nonce) => `x.${Buffer.from(JSON.stringify({ nonce })).toString("base64url")}.y`;
  const p = { clientId: "app_test", clientSecret: "s", redirectUri: "https://www.joinswarm.ai/swarm/api/member/back", code: "c", verifier: flow.v, nonce: flow.n };
  const whop = (nonce, sub, status = 200) => async (url, init) => {
    assert.equal(init.redirect, "error");
    if (url.endsWith("/oauth/token")) {
      const body = JSON.parse(init.body);
      assert.deepEqual([init.method, body.grant_type, body.code_verifier, body.redirect_uri], ["POST", "authorization_code", flow.v, p.redirectUri]);
      return Response.json(status === 200 ? { access_token: "t", id_token: idToken(nonce) } : { error: "invalid_grant" }, { status });
    }
    assert.equal(url, "https://api.whop.com/oauth/userinfo");
    assert.equal(init.headers.Authorization, "Bearer t");
    return Response.json({ sub });
  };
  assert.deepEqual(await whoSignedIn(p, whop(flow.n, "user_abc")), { user: "user_abc", token: "t" });
  await assert.rejects(whoSignedIn(p, whop("another", "user_abc")), /another sign-in/);
  await assert.rejects(whoSignedIn(p, whop(flow.n, "admin")), /no user id/);
  await assert.rejects(whoSignedIn(p, whop(flow.n, "user_abc", 400)), /400 invalid_grant/);
  // an app Whop holds as "Public" has no secret: none is sent, and the code still opens only with this browser's verifier
  const open = S.whopSettings({ ...ENV, WHOP_CLIENT_SECRET: " " });
  assert.equal(open.clientSecret, null);
  const sent = [];
  const look = async (url, init) => (url.endsWith("/oauth/token") && sent.push(Object.keys(JSON.parse(init.body))), whop(flow.n, "user_abc")(url, init));
  await whoSignedIn({ ...p, clientSecret: open.clientSecret }, look);
  await whoSignedIn(p, look);
  assert.deepEqual(sent.map((k) => k.includes("client_secret")), [false, true]);
  assert.ok(sent.every((k) => k.includes("code_verifier")));
});

test("is this person a member: yes with any product, no only when Whop says no to all, never by a guess", async () => {
  const whop = (by) => async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer k");
    const id = url.split("/").at(-1);
    assert.equal(url, `https://api.whop.com/api/v1/users/user_a/access/${id}`);
    const v = by[id];
    if (v instanceof Error) throw v;
    return typeof v === "number" ? new Response("{}", { status: v }) : Response.json({ has_access: v, access_level: v ? "customer" : "no_access" });
  };
  const ask = (by) => quiet(() => hasAccess("user_a", Object.keys(by), "k", whop(by)));
  assert.equal(await ask({ prod_a: false, prod_b: true }), "yes");
  assert.equal(await ask({ prod_a: false, prod_b: false }), "no");
  assert.equal(await ask({ prod_a: new Error("down"), prod_b: true }), "yes");
  assert.equal(await ask({ prod_a: 500, prod_b: false }), "down");
  // our key refused is our fault, not theirs: never a "no", and which of the two it was
  assert.equal(await ask({ prod_a: 401 }), "key");
  assert.equal(await ask({ prod_a: 403, prod_b: false }), "scope");
  assert.equal(await ask({ prod_a: 403, prod_b: true }), "yes");
  assert.equal(await ask({ prod_a: "yes" }), "down");
  assert.equal(await ask({}), "down");
});

test("a refused API key keeps no member out: Whop is asked with their own sign-in too, and nobody else gets in", async () => {
  // what Whop says to each of the two: the member's own token "t" and our key "k"
  const whop = (own, ours) => async (url, init) => {
    assert.match(url, /^https:\/\/api\.whop\.com\/api\/v1\/users\/user_a\/access\/prod_/);
    const v = init.headers.Authorization === "Bearer t" ? own : (assert.equal(init.headers.Authorization, "Bearer k"), ours);
    return typeof v === "number" ? new Response("{}", { status: v }) : Response.json({ has_access: v });
  };
  const ask = (own, ours) => quiet(() => memberNow({ user: "user_a", token: "t", products: ["prod_a", "prod_b"], apiKey: "k" }, whop(own, ours)));
  for (const [own, ours, want] of [[true, 401, "yes"], [false, true, "yes"], [401, true, "yes"], [false, false, "no"], [false, 401, "no"], [403, false, "no"], [401, 401, "key"], [403, 403, "scope"], [500, 401, "key"], [500, 500, "down"], [401, 500, "down"]]) {
    assert.equal(await ask(own, ours), want, `${own} ${ours}`);
  }
});

test("a member of any one of Swarm's own products gets in, with only the first of them in the setting", async () => {
  const { products } = S.whopSettings({ ...ENV, WHOP_PRODUCT_IDS: S.SWARM_PRODUCTS[0] });
  const has = (mine) => async (url) => Response.json({ has_access: url.endsWith(`/access/${mine}`) });
  const ask = (mine) => memberNow({ user: "user_a", token: "t", products, apiKey: "k" }, has(mine));
  for (const id of S.SWARM_PRODUCTS) {
    assert.equal(await ask(id), "yes", id);
    assert.equal(await hasAccess("user_a", products, "k", has(id)), "yes", `${id}, asked again a day later`);
  }
  assert.equal(await ask("prod_another"), "no");
});

test("the API key: found in whatever was pasted, and its check never tells any part of it", async () => {
  const k = "apik_madeUp_A1_xyz";
  for (const v of [k, ` ${k}\n`, `"${k}"`, `WHOP_API_KEY=${k}`, `WHOP_API_KEY="${k}"`, `Bearer ${k}`, `NEXT=app_x\nWHOP_API_KEY='${k}'\nWHOP_AGENT=user_x`]) assert.equal(S.whopKeyIn(v), k, v);
  for (const v of ["other-key", '"other-key"', "WHOP_API_KEY=other-key", "Bearer other-key"]) assert.equal(S.whopKeyIn(v), "other-key", v);
  assert.equal(S.whopKeyIn(undefined), "");
  const works = (status) => quiet(() => keyWorks("prod_a", "k", async () => new Response("{}", { status })));
  for (const [status, want] of [[200, "ok"], [404, "ok"], [401, "refused"], [403, "no permission"], [429, "no answer"], [503, "no answer"]]) assert.equal(await works(status), want, String(status));
  assert.equal(await keyWorks("prod_a", "k", async () => { throw new Error("down"); }), "no answer");
  assert.equal(await keyWorks("prod_a", "apik_\u2022\u2022"), "no answer", "a hidden key cannot even be sent");
  for (const [v, want] of [[k, "api key"], ["apik_\u2022\u2022", "hidden key"], ["apik_******", "hidden key"], ["app_x", "client id"], ["prod_x", "product id"], ["biz_x", "account id"], ["ws_x", "webhook secret"], ["zzz", "something else"]]) assert.equal(keyKind(v), want);
  const route = read("app/(swarm)/swarm/api/member/check/route.ts");
  assert.match(route, /Response\.json\(\{ key, \.\.\.\(set && key !== "ok" \? \{ looksLike: keyKind\(set\.apiKey\) \} : \{\}\), discord \}/);
  assert.match(route, /s-maxage=300/);
});

test("a member's Discord: a plain no from Whop is a no, anything less says nothing", async () => {
  const on = (platform) => ({ id: "mem_1", external_accounts: [{ external_id: "1", platform, username: "x" }] });
  const none = { id: "mem_2", external_accounts: [] };
  let asked;
  const whop = (data, status = 200) => async (url, init) => {
    asked = [String(url), init.headers.Authorization];
    return Response.json({ data }, { status });
  };
  for (const [data, want] of [[[on("discord")], true], [[none, on("discord")], true], [[none], false], [[on("telegram")], false], [[], null], [[{ external_accounts: null }], null], [[none, { external_accounts: null }], null], [undefined, null]]) assert.equal(await discordLinked("user_a", "k", whop(data)), want, JSON.stringify(data));
  assert.deepEqual(asked, ["https://api.whop.com/api/v1/memberships?user_id=user_a", "Bearer k"]);
  assert.equal(await quiet(() => discordLinked("user_a", "k", whop([], 403))), null, "a key that may not read it is no no");
  assert.equal(await quiet(() => discordLinked("user_a", "k", async () => { throw new Error("down"); })), null);
  assert.equal(await discordReads("k", whop([none])), "ok");
  assert.equal(await discordReads("k", whop([])), "no permission");
  assert.equal(await discordReads("k", whop([], 403)), "no permission");
  assert.equal(await discordReads("k", whop([], 500)), "no answer");
  const route = read("app/(swarm)/swarm/api/member/discord/route.ts");
  assert.match(route, /const user = memberId\(request\);\s*if \(!user\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.match(route, /"Cache-Control": "private, no-store"/);
  assert.doesNotMatch(route, /console|storeRun/, "kept and logged nowhere");
});

test("the line about it: there from the first paint or not at all, asked for seldom, gone for a month when closed", () => {
  const D = 86_400_000;
  const T = 1_798_655_193_004;
  assert.deepEqual(readLinked(`no ${T}`), { is: "no", at: T });
  for (const bad of [null, "", "no", "maybe 5", "no x"]) assert.equal(readLinked(bad), null, String(bad));
  for (const [kept, after, want] of [[null, 0, true], ["yes", 29 * D, false], ["yes", 31 * D, true], ["later", 29 * D, false], ["later", 31 * D, true], ["unknown", D / 2, false], ["unknown", 2 * D, true], ["no", 5_000, false], ["no", 60_000, true]]) assert.equal(askAgain(kept && `${kept} ${T}`, T + after), want, `${kept} ${after}`);
  const paint = (kept) => {
    const dataset = {};
    new Function("document", "localStorage", DISCORD_JS)({ documentElement: { dataset } }, { getItem: (k) => (k === DISCORD_KEY ? kept : null) });
    return "nodc" in dataset;
  };
  assert.deepEqual([`no ${T}`, `yes ${T}`, `later ${T}`, null].map(paint), [true, false, false, false]);
  assert.match(read("app/(swarm)/swarm/_member/still.css"), /\.dc-line \{ display: none;[\s\S]*html\[data-in\]\[data-nodc\] \.dc-line \{ display: flex; \}/);
});

test("the sign-in's routes: nothing cached, sign out by a form only, the reasons in plain words", () => {
  const R = "app/(swarm)/swarm/api/member/";
  assert.deepEqual(readdirSync(new URL(R, root)).sort(), ["back", "check", "discord", "in", "link", "out"]);
  for (const r of ["in", "back", "out"]) assert.match(read(`${R}${r}/route.ts`), /"Cache-Control", "no-store"/, r);
  assert.match(read(`${R}out/route.ts`), /export function POST\(/);
  assert.doesNotMatch(read(`${R}out/route.ts`), /export (?:async )?function GET/);
  assert.match(read(`${R}back/route.ts`), /!same\(state, flow\.s\)\) return no\("try-again"\);/);
  // two tabs at once (Jan 1, 2027): the older one's answer leaves the newer one's cookie alone; and a reason is only given where it can be read
  assert.match(read(`${R}back/route.ts`), /const older = !!flow && !!state && !same\(state, flow\.s\);/);
  assert.match(read(`${R}back/route.ts`), /\$\{flow && tells \? flow\.t : lockedPage\(\)\}#\$\{why\}`, !older\);/);
  assert.match(read(`${R}back/route.ts`), /if \(done\) res\.cookies\.set\(goneFlow\(\)\);/);
  assert.match(read("app/(swarm)/swarm/_member/MemberNav.tsx"), /<form action=\{SIGN_OUT\} method="post"><button type="submit">Sign out<\/button><\/form>/);
  const locked = read("app/(swarm)/swarm/_member/MembersPage.tsx");
  for (const id of ["no-swarm", "try-again", "error-1", "error-2", "error-3", "error-4", "error-5"]) assert.ok(locked.includes(`  "${id}": "`), id);
  // the pass check at the door takes only a plain no for a no
  assert.match(read("proxy.ts"), /if \(answer === "no"\) return askAgain\(/);
});

test("signed in once is signed in (Dec 30, 2026): no page asks a member again, and nobody goes round in circles", () => {
  const proxy = read("proxy.ts");
  // the way there and back: only pages proxy.ts watches, and each of them a sign-in may come back to
  assert.match(proxy, /`\/swarm\/api\/member\/in\?to=\$\{encodeURIComponent\(request\.nextUrl\.pathname\)\}&again=1`/);
  for (const p of ["hub", "whales", "terminal", "trending", "portfolio", "crypto", "affiliate", "subnets", "subnets/64-chutes", "subnets/scores", "subnets/51-vs-64"]) {
    for (const at of [`/${p}`, `/swarm/${p}`]) assert.deepEqual([memberPath(at, "PASS") !== null, backTo(at, "/x")], [true, at], at);
  }
  // an open page's own request is refused, not sent to another site, and so is one ahead of a click
  assert.match(proxy, /opened\(request\) && !request\.headers\.get\("sec-purpose"\)\?\.includes\("prefetch"\)\s*\? NextResponse\.redirect\(/);
  assert.match(proxy, /: new NextResponse\(null, \{ status: 401 \}\);\s*res\.headers\.set\("Cache-Control", "private, no-store"\);/);
  const s = { u: "user_a", c: NOW };
  assert.deepEqual([S.fresh(s, NOW + S.RECHECK_S), S.fresh(s, NOW + S.RECHECK_S + 1), S.fresh(null, NOW)], [true, false, false]);
  const key = S.memberKey(ENV);
  assert.equal(S.readFlow(key, S.sealFlow(key, S.newFlow("/terminal", NOW, true)), NOW).a, 1);
  assert.ok(!("a" in S.newFlow("/terminal", NOW)));
  // a sign-in without a yes takes an older cookie away, or the page would send them to Whop again; a plain no takes any
  const back = read("app/(swarm)/swarm/api/member/back/route.ts");
  assert.match(back, /const no = \(why: string, out = !keep\) => \{[\s\S]*?if \(out\) for \(const c of goneCookies\(\)\) res\.cookies\.set\(c\);/);
  assert.match(back, /if \(answer !== "yes"\) return no\([^\n]*, true\);/);
  assert.equal((back.match(/memberCookies\(key, \{/g) ?? []).length, 1);
  assert.ok(back.indexOf("memberCookies(key, {") > back.indexOf('if (answer !== "yes")'));
  // an old sign-in screen (another tab, the Back button) opens the page once this browser is signed in
  const seen = read("app/(swarm)/swarm/_member/SignedIn.tsx");
  assert.ok(seen.includes(`; )${S.SHOWN_COOKIE}=1/`) && seen.includes(`"${S.SHOWN_COOKIE}=; Max-Age=0; Path=/; Secure; SameSite=Lax"`));
  for (const f of ["_member/MembersPage.tsx", "subnets/_views/SubnetList.tsx", "subnets/_views/SubnetOne.tsx"]) assert.match(read(`app/(swarm)/swarm/${f}`), /<SignedIn \/>/, f);
  assert.match(read("app/(swarm)/swarm/front/page.tsx"), /<SignedIn to=\{links\.portfolio\} \/>/);
});

test("a sign-in Whop did not finish names its step by number, never in Whop's words", async () => {
  const refuse = (error, error_description, status = 401) => async () => Response.json({ error, error_description }, { status });
  const p = { clientId: "app_a", clientSecret: "s", redirectUri: "https://x.test/back", code: "c", verifier: "v", nonce: "n" };
  const number = async (get) => whoSignedIn(p, get).then(() => 0, errorNumber);
  assert.equal(await number(refuse("invalid_client", "client secret lacks oauth:token_exchange")), 1);
  assert.equal(await number(refuse("invalid_client", "client_secret is invalid")), 2);
  assert.equal(await number(refuse("invalid_grant", "Authorization code has expired", 400)), 5);
  assert.equal(await number(async () => { throw new Error("timeout"); }), 5);
  assert.deepEqual(["key", "scope", "down"].map(errorNumber), [3, 4, 5]);
});

test("a page for members is one screen to everyone else: its name and the sign-in, no list", () => {
  const page = read("app/(swarm)/swarm/_member/MembersPage.tsx");
  assert.doesNotMatch(page, /MembersOnly|SaleCta|<ul/);
  assert.match(page, /<a className="mp-go" href=\{signInHref\(back\)\} rel="nofollow">Sign in with Whop<\/a>/);
  assert.match(read("app/(swarm)/swarm/_member/member.css"), /\.mp-door \{[^}]*align-items: center;[^}]* min-height: calc\(100vh - var\(--ga-h\)\); min-height: calc\(100svh - var\(--ga-h\)\)/);
});

test("no free page or open route reads what is for members", () => {
  const A = "app/(swarm)/swarm/";
  const walk = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${d}${e.name}`] : []));
  // everything a visitor's page is made of: each page and route outside m/, and every file they import, as far as it goes
  const resolve = (from, spec) => {
    const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? new URL(spec, new URL(from, "file:///r/")).pathname.slice(3) : null;
    if (!base) return null;
    const b = decodeURIComponent(base);
    return [b, `${b}.ts`, `${b}.tsx`].find((f) => /\.tsx?$/.test(f) && existsSync(new URL(f.split("/").map(encodeURIComponent).join("/"), root))) ?? null;
  };
  const get = (f) => read(f.split("/").map(encodeURIComponent).join("/"));
  const starts = walk(A).filter((f) => /(?:page\.tsx|route\.tsx?)$/.test(f) && !f.includes("/m/[pass]/") && !/api\/hub\/(?:shorters|whales\/tick)\/route\.ts$/.test(f));
  assert.ok(starts.length > 15, starts.join("\n"));
  for (const start of starts) {
    const code = get(start).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(code, /getMember|getScores|getScoreboard|getSubnetPair|getSubnetFacts|getWhales|getShorters|HubPage/, start);
    // and no view of a member's is rendered there with a member's numbers
    assert.doesNotMatch(code, /_views\/(?:Scores|SubnetPair)|member=\{/, start);
    for (const m of code.matchAll(/from "([^"]+)"/g)) {
      const f = resolve(start, m[1]);
      assert.ok(!f || !/hub\/HubPage\.tsx$|sources-shorters|sources-subnet-facts/.test(f), `${start} imports ${f}`);
    }
  }
  // the tick makes the members' numbers ahead of time and says only how that went
  assert.match(read(`${A}api/hub/whales/tick/route.ts`), /return Response\.json\(\{ last, alerts: desk\.alerts, bags: desk\.bags, desks: desk\.desks, subnets: await factsTick\(until\), noted: await daysNoted\(\)\.catch\(\(\) => null\), trades: await growState\(\)\.catch\(\(\) => null\), code: await code, \.\.\.\(newsOn\(\) \? \{ posts: await posts, news: await news \} : \{ posts: "off", news: "off" \}\), feed: feedState\(\), signals: await signalsState\(\) \}/);
  assert.match(read("lib/hub/sources-trades.ts"), /export async function growState\(\): Promise<\[number, string\] \| null>/);
  assert.match(read("lib/hub/sources-deeds.ts"), /export async function daysNoted\(\): Promise<number \| null>/);
  assert.match(read("lib/hub/sources-subnet-facts.ts"), /export async function factsTick\(until: number\): Promise<number>/);
  assert.match(read(`${A}api/hub/shorters/route.ts`), /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403/);
});

test("the built free pages (when present) hold no member's numbers", (t) => {
  if (!builtHub()) {
    t.skip(NO_HUB);
    return;
  }
  const dir = new URL("../.next/server/app/swarm/", import.meta.url);
  const files = readdirSync(dir).filter((f) => /^(?:hub|price|burns|gamma|venice|tierlist|subnets)\.(?:html|rsc)$/.test(f)).concat(["subnets/scores.html", "subnets/scores.rsc"]);
  assert.ok(files.length >= 16, files.join(" "));
  const pass = builtHub().pathname.split("/").at(-2);
  for (const f of files) {
    const body = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!body.includes(pass), `${f} names the member pages' address`);
    assert.doesNotMatch(body, /\\?"(?:verdict|wallets|unlock|scoreRows)\\?":/, f);
  }
  // the locked door is small: what is inside in words, no data
  assert.ok(readFileSync(new URL("hub.html", dir)).length < 90_000);
});

test("the lock carries its own drawing wherever it stands (Dec 28, 2026: a gray square on the subnets page)", () => {
  const css = readFileSync(new URL("../app/(swarm)/swarm/_member/member.css", import.meta.url), "utf8");
  assert.match(css, /\.mo-lock \{ --mo-lock: url\("data:image\/svg/);
});
