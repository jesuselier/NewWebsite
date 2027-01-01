import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { REGULAR_COPY, SALE_COPY, SALE_END_ISO, SALE_END_MS, clockScript, saleState } from "../lib/hub/sale.ts";
import { hubLinks } from "../lib/hub/links.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// Swarm's pages on Whop.
const EARLY_BIRD_URL = "https://whop.com/swarmai/earlybirdvip/";
const MONTHLY_URL = "https://whop.com/swarmai/swarm-monthly/";
// where a Join leads once the sale is over: not to Swarm Monthly's page before that has a button (Dec 31, 2026)
const { MONTHLY_OPEN, WHOP_PAGE } = await import("../lib/hub/joinWhop.ts");
const AFTER_URL = MONTHLY_OPEN ? MONTHLY_URL : EARLY_BIRD_URL;

// The edges: launch day starts Fri Dec 4, 12:00 AM ET. The early bird was to end with Dec 31, and goes on since: Jesus,
// Jan 1, 2027: "And it's still $49 to catch some stragglers". 2100 stands for "no end is set"; once there is one, it is
// put in lib/hub/sale.ts, and `last` and `end` here.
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
  assert.deepEqual({ ...SALE_COPY }, { pill: "30% off", was: "$99.99/mo", now: "$69.99/mo", note: "30% off", button: "Join Swarm" });
  // Jesus, Jan 1, 2027: "its not 50% off base price is $99 so its more like 30%": what is struck is the price it goes back to, and the percent is theirs
  const dollars = (s) => Number(/\$([\d.]+)/.exec(s)[1]);
  assert.equal(SALE_COPY.was, REGULAR_COPY.price);
  assert.equal(SALE_COPY.pill, `${Math.round((1 - dollars(SALE_COPY.now) / dollars(SALE_COPY.was)) * 100)}% off`);
  assert.deepEqual({ ...REGULAR_COPY }, { price: "$99.99/mo", button: "Join Swarm" });
  for (const s of [...Object.values(SALE_COPY), ...Object.values(REGULAR_COPY)]) assert.ok(!/[–—]/.test(s));
  // no page names a day that is over, or one he never gave
  const pages = [...["sale.ts"].map((f) => `lib/hub/${f}`), "app/(swarm)/swarm/hub/_components/SaleCta.tsx", "app/(swarm)/swarm/front/page.tsx"].map(read);
  const legal = ["terms", "refunds"].map((f) => read(`public/swarm-site/${f}.html`).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, ""));
  for (const s of legal) assert.doesNotMatch(s, /through Dec(?:ember|&nbsp;| )\s*(?:31|&nbsp;31)|from Jan(?:uary|&nbsp;| )/i);
  for (const s of pages) assert.doesNotMatch(s, /SALE_COPY\.note\.replace|Price from Jan/);
});

test("the terms and the refund page say what Whop sells, and that everybody keeps the price they joined at", () => {
  for (const f of ["terms", "refunds"]) {
    const text = read(`public/swarm-site/${f}.html`);
    for (const x of [SALE_COPY.now.replace("/mo", " a month"), "$670", "1 Year (Crypto)", "$49.99 a month"]) assert.ok(text.includes(x), `${f}: ${x}`);
    assert.ok(!/\$99\b|\$850/.test(text), f);
  }
  const terms = read("public/swarm-site/terms.html");
  assert.match(terms, /pay \$49\.99 a month for as long as their membership stays active/);
  // and so does who joins now, as Whop's page says: "Join at today's price and keep it as long as you stay subscribed"
  assert.match(terms, /If you join at \$69\.99 a month, you keep that price for as long as your membership stays active\./);
});

test("a year that has started is not refunded, as Whop's page says (Jesus, Jan 1, 2027: \"Drop the 7 days\")", () => {
  const text = read("public/swarm-site/refunds.html");
  assert.doesNotMatch(text, /\b7 days|seven days/i);
  assert.match(text, /We don't refund a month or a year that has already started, except in the cases below\./);
  assert.match(text, /We don't give refunds or partial refunds for a year that has already started\./);
  // what stays: charged by mistake, and what the law gives
  assert.match(text, /within 14 days of the charge/);
  assert.match(text, /We always give any refund the law requires\./);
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
});
