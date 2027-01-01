import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { REGULAR_COPY, SALE_COPY, SALE_END_ISO, SALE_END_MS, clockScript, saleState } from "../lib/hub/sale.ts";
import { hubLinks } from "../lib/hub/links.ts";
import { NEXT_PLAN, checkoutSandbox, headClock, withNextPlan } from "../scripts/swarm-checkout-sandbox.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// The pitch page's Whop links (the checkout's "Pay on Whop" fallback) and the plans its embedded checkout sells.
const EARLY_BIRD_URL = "https://whop.com/swarmai/earlybirdvip/";
const MONTHLY_URL = "https://whop.com/swarmai/swarm-monthly/";
// where a Join leads once the sale is over: not to Swarm Monthly's page before that has a button (Dec 31, 2026)
const { MONTHLY_OPEN, WHOP_PAGE } = await import("../lib/hub/joinWhop.ts");
const AFTER_URL = MONTHLY_OPEN ? MONTHLY_URL : EARLY_BIRD_URL;
// What Whop's page sells by the month since Jan 1, 2027 (Jesus: "i just increased whop pricing"), and the stand-in for
// whatever comes after it, which nobody knows yet (scripts/swarm-checkout-sandbox.mjs).
const PLAN = { now: "plan_tdbMr6iww3bwi", next: NEXT_PLAN };

// The edges: launch day starts Fri Dec 4, 12:00 AM ET. The early bird was to end with Dec 31, and goes on since: Jesus,
// Jan 1, 2027: "And it's still $49 to catch some stragglers". 2100 stands for "no end is set"; once there is one, it is
// put in lib/hub/sale.ts, the pitch's head script and scripts/build-swarm-site.mjs, and `last` and `end` here.
const ET = {
  dec3Last: "2026-12-04T04:59:59.999Z", // Thu Dec 3, 11:59:59.999 PM ET
  dec4: "2026-12-04T05:00:00.000Z", // Fri Dec 4, 12:00 AM ET (launch day)
  jan1: "2027-01-01T05:00:00.000Z", // Fri Jan 1, 2027, 12:00 AM ET
  last: "2100-01-01T04:59:59.999Z",
  end: "2100-01-01T05:00:00.000Z",
};

test("the sale goes on past Jan 1, 2027, with no day named for its end", () => {
  assert.equal(SALE_END_ISO, ET.end);
  assert.equal(SALE_END_MS, Date.parse(ET.end));
  assert.equal(saleState(Date.parse(ET.dec3Last)), "sale");
  assert.equal(saleState(Date.parse(ET.dec4)), "sale");
  assert.equal(saleState(Date.parse(ET.jan1)), "sale");
  assert.equal(saleState(Date.parse(ET.last)), "sale");
  assert.equal(saleState(Date.parse(ET.end)), "regular");
  assert.equal(saleState(Date.parse("2026-12-02T15:00:00Z")), "sale");
  assert.equal(saleState(Date.parse("2027-01-02T17:00:00Z")), "sale");
});

test("copy is exact", () => {
  assert.deepEqual({ ...SALE_COPY }, { pill: "50% off", was: "$139.98/mo", now: "$69.99/mo", note: "50% off", button: "Join Swarm" });
  assert.deepEqual({ ...REGULAR_COPY }, { price: "$69.99/mo", button: "Join Swarm" });
  for (const s of [...Object.values(SALE_COPY), ...Object.values(REGULAR_COPY)]) assert.ok(!/[–—]/.test(s));
  // no page names a day that is over, or one he never gave
  const pages = [...["sale.ts"].map((f) => `lib/hub/${f}`), "app/(swarm)/swarm/hub/_components/SaleCta.tsx", "app/(swarm)/swarm/front/page.tsx"].map(read);
  const pitch = ["index", "terms", "refunds"].map((f) => read(`public/swarm-site/${f}.html`).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, ""));
  for (const s of pitch) assert.doesNotMatch(s, /through Dec(?:ember|&nbsp;| )\s*(?:31|&nbsp;31)|from Jan(?:uary|&nbsp;| )/i);
  for (const s of pages) assert.doesNotMatch(s, /SALE_COPY\.note\.replace|Price from Jan/);
});

/** Runs the head script against a fake page and clock. */
function run(nowIso) {
  let now = Date.parse(nowIso);
  const listeners = {};
  const timers = [];
  const document = {
    documentElement: { dataset: {} },
    addEventListener: (type, fn) => ((listeners[type] ||= []).push(fn)),
  };
  const FakeDate = { now: () => now, UTC: Date.UTC };
  const sandbox = {
    document,
    Date: FakeDate,
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout: () => {},
    addEventListener: (type, fn) => ((listeners[type] ||= []).push(fn)),
  };
  vm.runInNewContext(clockScript(), sandbox);
  return { d: document.documentElement.dataset, timers, listeners, set: (iso) => (now = Date.parse(iso)) };
}

test("the head script sets html[data-bf] and data-js from the visitor's clock", () => {
  assert.equal(run("2026-12-02T15:00:00Z").d.bf, "sale");
  assert.equal(run(ET.dec3Last).d.bf, "sale");
  assert.equal(run(ET.dec4).d.bf, "sale");
  assert.equal(run(ET.jan1).d.bf, "sale");
  assert.equal(run("2027-01-02T17:00:00Z").d.bf, "sale");
  assert.equal(run(ET.last).d.bf, "sale");
  assert.equal(run(ET.end).d.bf, "regular");
  assert.equal(run("2026-12-02T15:00:00Z").d.js, "");
});

test("an open tab flips at the instant, and on return to the tab", () => {
  const r = run("2100-01-01T04:59:58Z");
  assert.equal(r.d.bf, "sale");
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, 2020);
  r.set("2100-01-01T05:00:00.020Z");
  r.timers[0].fn();
  assert.equal(r.d.bf, "regular");
  const back = run("2099-12-31T10:00:00Z");
  back.set("2100-01-01T06:00:00Z");
  back.listeners.visibilitychange[0]();
  assert.equal(back.d.bf, "regular");
  assert.equal(run("2100-01-02T00:00:00Z").timers.length, 0);
});

test("a tab opened more than setTimeout's cap before the instant sets no timer, and flips when it comes back", () => {
  // browsers wrap a delay over 2147483647 ms (about 24.8 days) and run it at once
  for (const at of ["2026-12-03T15:00:00Z", ET.dec4, "2026-12-07T08:00:00Z"]) {
    const r = run(at);
    assert.equal(r.d.bf, "sale");
    assert.equal(r.timers.length, 0, `a tab opened at ${at} sets a timer`);
    r.set("2100-01-01T05:00:01Z");
    r.listeners.pageshow[0]();
    assert.equal(r.d.bf, "regular");
  }
  // around the cap, a delay of END - now + 20 may not pass it (review, December 3: it once tested END - now only)
  for (const back of [1, 10, 20, 21, 40]) {
    const at = new Date(SALE_END_MS - 2147483647 + back).toISOString();
    for (const t of run(at).timers) assert.ok(t.ms >= 0 && t.ms <= 2147483647, `a hub tab opened at ${at} asks setTimeout for ${t.ms} ms`);
  }
  const late = run("2099-12-10T17:00:00Z");
  assert.equal(late.timers.length, 1);
  assert.ok(late.timers[0].ms > 0 && late.timers[0].ms <= 2147483647);
  assert.equal(Date.parse("2099-12-10T17:00:00Z") + late.timers[0].ms - 20, SALE_END_MS);
});

test("the script holds one instant and nothing else that sets a time", () => {
  const js = clockScript();
  assert.equal(js.split("Date.UTC(").length - 1, 1);
  assert.ok(js.includes("Date.UTC(2100,0,1,5)"));
  assert.ok(!/new Date\(|Date\.parse/.test(js));
});

test("every Join Swarm button goes straight to Whop, through one address of ours, and the hub names no Whop link", async () => {
  // Jesus, Dec 30, 2026: "the join swarm button should just take them straight to the whop"
  for (const env of ["production", "preview", undefined]) assert.equal(hubLinks(env).join, "/swarm/api/join", String(env));
  const { joinAt, joinKeep } = await import("../lib/hub/joinWhop.ts");
  assert.equal(joinAt(SALE_END_MS - 1, ""), EARLY_BIRD_URL);
  assert.equal(joinAt(SALE_END_MS, ""), AFTER_URL);
  assert.equal(joinAt(SALE_END_MS + 30 * 86_400_000, "?a=marcus_w"), `${AFTER_URL}?a=marcus_w`);
  assert.deepEqual(WHOP_PAGE, { sale: EARLY_BIRD_URL, regular: MONTHLY_URL });
  // whoever sent them comes along, and nothing else
  assert.equal(joinAt(0, "?a=marcus_w&utm_source=youtube&ref=x&next=https://evil.example"), `${EARLY_BIRD_URL}?a=marcus_w&utm_source=youtube`);
  for (const bad of ["?a=a b", "?a=%3Cb%3E", `?a=${"x".repeat(65)}`, "?utm_source=%3Cscript%3E", `?utm_source=${"y".repeat(201)}`, "?a="]) assert.equal(joinAt(0, bad), EARLY_BIRD_URL, bad);
  // the CDN never keeps the early bird's address past its end
  assert.equal(joinKeep(SALE_END_MS - 90_000), 90);
  assert.equal(joinKeep(SALE_END_MS - 500), 0);
  assert.equal(joinKeep(SALE_END_MS - 86_400_000), 3600);
  assert.equal(joinKeep(SALE_END_MS), 3600);
  const route = read("app/(swarm)/swarm/api/join/route.ts");
  assert.match(route, /status: 307,/);
  assert.match(route, /Location: joinAt\(now, new URL\(request\.url\)\.search\)/);
  const cta = read("app/(swarm)/swarm/hub/_components/SaleCta.tsx");
  const ctaLinks = [...cta.matchAll(/<a\b[^>]*>/g)].map(([tag]) => tag);
  // and, where a page is a member's, a plain Sign in link (Dec 28, 2026)
  const signIns = ctaLinks.filter((tag) => tag.includes("signInHref("));
  assert.equal(signIns.length, 1);
  assert.ok(!/data-join|cta-btn/.test(signIns[0]), signIns[0]);
  ctaLinks.splice(ctaLinks.indexOf(signIns[0]), 1);
  assert.equal(ctaLinks.length, 2, "the sale CTA has its sale and its regular button");
  for (const tag of ctaLinks) assert.ok(/\bhref=\{join\} data-join=""/.test(tag), tag);
  // the members' menu signs out, and the pages a visitor sees have the Join button
  assert.ok(!/data-join|links\.join/.test(read("app/(swarm)/swarm/_member/MemberNav.tsx")));
  assert.match(read("app/(swarm)/swarm/_member/MembersOnly.tsx"), /<SaleCta renderedAt=\{renderedAt\} join=\{links\.join\} signIn=/);
  for (const f of ["lib/hub/sale.ts", "lib/hub/links.ts", "app/(swarm)/swarm/hub/_components/SaleCta.tsx", "app/(swarm)/swarm/_member/MemberNav.tsx", "app/(swarm)/swarm/hub/HubPage.tsx", "app/(swarm)/swarm/hub/_components/HubClient.tsx"]) {
    const src = read(f);
    assert.ok(!/whop\.com|plan_[A-Za-z0-9]/.test(src), `${f} names a Whop link or plan`);
    assert.ok(!src.includes("#checkout\"") && !src.includes("CHECKOUT_HASH"), `${f} links the checkout directly`);
  }
  // the pitch's own Join Swarm buttons lead down to its checkout
  const pitch = read("design-lab/landing/a-core-glow/index.html");
  assert.ok(/<section class="checkout" id="checkout"/.test(pitch));
  assert.ok((pitch.match(/href="#checkout"/g) || []).length >= 5);
});

test("the hub and the pitch switch at the same instant, with the same Whop plans", async () => {
  const { readFile } = await import("node:fs/promises");
  const build = await readFile(new URL("../scripts/build-swarm-site.mjs", import.meta.url), "utf8");
  const pick = (re) => {
    const m = build.match(re);
    assert.ok(m, `not found in build-swarm-site.mjs: ${re}`);
    return m[1];
  };
  assert.equal(pick(/^const EARLY_BIRD_URL = "([^"]+)";$/m), EARLY_BIRD_URL);
  assert.equal(pick(/^const SWARM_MONTHLY_URL = "([^"]+)";$/m), MONTHLY_URL);
  assert.equal(pick(/^const MONTHLY_OPEN = (true|false);$/m), String(MONTHLY_OPEN), "both Joins open Swarm Monthly's page together");
  assert.equal(pick(/^const EARLY_BIRD = \{[^}]*\bEND: "([^"]+)"/m), SALE_END_ISO);
  assert.equal(pick(/^const EARLY_BIRD = \{[^}]*\bLAUNCH: "([^"]+)"/m), ET.dec4);
  assert.equal(pick(/^const CHECKOUT_PLANS = \{ sale: "([^"]+)"/m), PLAN.now);
  assert.equal(pick(/^const CHECKOUT_PLANS = \{[^}]*\bended: "([^"]+)"/m), PLAN.now, "no price after this one is known");
  const page = await readFile(new URL("../design-lab/landing/a-core-glow/index.html", import.meta.url), "utf8");
  assert.ok(page.includes("END=Date.UTC(2100,0,1,5)"), "the pitch head script ends the early bird at Date.UTC(2100,0,1,5)");
  // Both clocks, run side by side: the hub turns "regular" exactly when the pitch turns "ended", and at no other edge.
  const pitch = pitchClock(page);
  for (const iso of [ET.dec3Last, ET.dec4, ET.jan1, "2026-12-10T17:00:00Z", "2027-01-02T17:00:00Z", ET.last, ET.end]) {
    assert.equal(run(iso).d.bf === "regular", pitch(iso).state === "ended", `at ${iso} the hub says ${run(iso).d.bf}, the pitch ${pitch(iso).state}`);
  }
});

/** The pitch page's head clock (the first <script> in design-lab/landing/a-core-glow/index.html), run in node:vm. */
function pitchClock(page) {
  const js = page.slice(0, page.indexOf("</head>")).match(/<script\b[^>]*>([\s\S]*?)<\/script>/)[1];
  return (iso) => {
    let now = Date.parse(iso);
    const listeners = {};
    const timers = [];
    const links = [{ href: EARLY_BIRD_URL }, { href: "#join" }];
    const on = (type, fn) => (listeners[type] ||= []).push(fn);
    const document = {
      documentElement: { dataset: {} },
      addEventListener: on,
      querySelectorAll: (sel) => links.filter((a) => sel === `a[href="${a.href}"]`),
    };
    vm.runInNewContext(js, {
      document,
      addEventListener: on,
      Date: { now: () => now, UTC: Date.UTC },
      setTimeout: (fn, ms) => timers.push({ fn, ms }),
      clearTimeout: () => {},
    });
    (listeners.DOMContentLoaded || []).forEach((fn) => fn());
    return {
      get state() { return document.documentElement.dataset.eb; },
      links: () => links.map((a) => a.href),
      timers,
      listeners,
      set: (to) => (now = Date.parse(to)),
    };
  };
}

test("the pitch clock: open through Thu Dec 3 (ET), sale from launch day, ended from the end", async () => {
  const { readFile } = await import("node:fs/promises");
  const pitch = pitchClock(await readFile(new URL("../design-lab/landing/a-core-glow/index.html", import.meta.url), "utf8"));
  for (const [iso, state, link] of [
    ["2026-11-23T04:59:59.999Z", "waitlist", EARLY_BIRD_URL],
    ["2026-11-23T05:00:00.000Z", "open", EARLY_BIRD_URL],
    [ET.dec3Last, "open", EARLY_BIRD_URL],
    [ET.dec4, "sale", EARLY_BIRD_URL],
    ["2026-12-10T17:00:00Z", "sale", EARLY_BIRD_URL],
    [ET.jan1, "sale", EARLY_BIRD_URL],
    ["2027-01-02T17:00:00Z", "sale", EARLY_BIRD_URL],
    // around setTimeout's cap from the end: no delay over 2147483647 ms
    ...[1, 10, 20, 21, 40].map((back) => [new Date(SALE_END_MS - 2147483647 + back).toISOString(), "sale", EARLY_BIRD_URL]),
    [ET.last, "sale", EARLY_BIRD_URL],
    [ET.end, "ended", AFTER_URL],
  ]) {
    const p = pitch(iso);
    assert.equal(p.state, state, `pitch at ${iso}`);
    assert.deepEqual(p.links(), [link, "#join"], `pitch links at ${iso}`);
    for (const t of p.timers) assert.ok(t.ms >= 0 && t.ms <= 2147483647, `pitch at ${iso} asks setTimeout for ${t.ms} ms`);
  }
  // a tab open across launch day flips to "sale" by its timer, links unchanged
  const a = pitch("2026-12-04T04:59:58Z");
  assert.equal(a.state, "open");
  assert.equal(a.timers.at(-1).ms, 2020);
  a.set("2026-12-04T05:00:00.020Z");
  a.timers.at(-1).fn();
  assert.equal(a.state, "sale");
  assert.deepEqual(a.links(), [EARLY_BIRD_URL, "#join"]);
  // a tab opened 28 days from the end, past setTimeout's cap, re-checks at the cap (still "sale"), then aims at the end;
  // it also turns "ended" with Swarm Monthly on return to the tab
  const early = new Date(SALE_END_MS - 28 * 86_400_000).toISOString();
  const b = pitch(early);
  assert.ok(b.timers.length >= 1);
  for (const t of b.timers) assert.equal(t.ms, 2147483647);
  const capped = pitch(early);
  capped.set(new Date(Date.parse(early) + 2147483647).toISOString());
  capped.timers.at(-1).fn();
  assert.equal(capped.state, "sale");
  assert.equal(capped.timers.at(-1).ms, SALE_END_MS - (Date.parse(early) + 2147483647) + 20);
  b.set("2100-01-01T05:00:01Z");
  b.listeners.visibilitychange[0]();
  assert.equal(b.state, "ended");
  assert.deepEqual(b.links(), [AFTER_URL, "#join"]);
});

const pitchPage = () => read("design-lab/landing/a-core-glow/index.html");
const checkoutJs = () => withNextPlan(read("design-lab/landing/a-core-glow/checkout.js"));

/** A /join tab at `iso` whose checkout has loaded (the fake Whop script in scripts/swarm-checkout-sandbox.mjs). */
function joinTab(iso) {
  const c = checkoutSandbox({ head: headClock(pitchPage()), checkout: checkoutJs(), iso });
  c.boot();
  c.fire("DOMContentLoaded");
  c.near();
  c.load();
  return c;
}

test("the pitch's checkout moves to what comes next at the instant the hub's price flips, and at no other edge", () => {
  for (const iso of ["2026-11-23T05:00:00.000Z", ET.dec3Last, ET.dec4, "2026-12-10T17:00:00Z", ET.jan1, "2027-01-02T17:00:00Z", ET.last, ET.end]) {
    const hub = run(iso).d.bf;
    assert.deepEqual(joinTab(iso).plans(), [hub === "regular" ? PLAN.next : PLAN.now], `at ${iso} the hub says ${hub}`);
  }
  // a hub tab and a /join tab, both left open from 10 s before the end: each flips by its own timer, 20 ms after it
  const at = new Date(SALE_END_MS - 10000).toISOString();
  const hub = run(at);
  const join = joinTab(at);
  assert.equal(hub.d.bf, "sale");
  assert.deepEqual(join.plans(), [PLAN.now]);
  const hubDue = Date.parse(at) + hub.timers[0].ms;
  const joinDue = Math.min(...[...join.timers.values()].map((t) => t.at));
  assert.equal(hubDue, SALE_END_MS + 20);
  assert.equal(joinDue, hubDue, "the pitch's clock re-checks when the hub's does");
  join.wait(joinDue - 1);
  assert.deepEqual(join.plans(), [PLAN.now], "the checkout keeps the plan until the end");
  join.wait(joinDue);
  hub.set(new Date(hubDue).toISOString());
  hub.timers[0].fn();
  assert.equal(hub.d.bf, "regular");
  assert.deepEqual(join.plans(), [PLAN.next]);
  assert.equal(join.handles.length, 2);
  assert.ok(join.handles[0].destroyed, "the first checkout is destroyed");
});
