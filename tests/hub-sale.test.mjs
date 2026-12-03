import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  EARLY_BIRD_URL, MONTHLY_URL, REGULAR_COPY, SALE_COPY, SALE_END_ISO, SALE_END_MS, clockScript, saleState,
} from "../lib/hub/sale.ts";

// The Year End Sale's edges in Eastern Time (EST, UTC-5 all December): launch day starts Fri Dec 4, 12:00 AM ET, and the
// sale ends at the end of Thu Dec 31, so Fri Jan 1, 2027, 12:00 AM ET is the first moment of the regular price.
const ET = {
  dec3Last: "2026-12-04T04:59:59.999Z", // Thu Dec 3, 11:59:59.999 PM ET
  dec4: "2026-12-04T05:00:00.000Z", // Fri Dec 4, 12:00 AM ET (launch day)
  dec31Last: "2027-01-01T04:59:59.999Z", // Thu Dec 31, 11:59:59.999 PM ET
  jan1: "2027-01-01T05:00:00.000Z", // Fri Jan 1, 2027, 12:00 AM ET
};

test("the switch is Fri Jan 1, 2027, 12:00 AM Eastern (05:00 UTC); launch day changes nothing on the hub", () => {
  assert.equal(SALE_END_ISO, ET.jan1);
  assert.equal(SALE_END_MS, Date.parse(ET.jan1));
  assert.equal(saleState(Date.parse(ET.dec3Last)), "sale");
  assert.equal(saleState(Date.parse(ET.dec4)), "sale");
  assert.equal(saleState(Date.parse(ET.dec31Last)), "sale");
  assert.equal(saleState(Date.parse(ET.jan1)), "regular");
  assert.equal(saleState(Date.parse("2026-12-02T15:00:00Z")), "sale");
  assert.equal(saleState(Date.parse("2026-12-10T17:00:00Z")), "sale");
  assert.equal(saleState(Date.parse("2027-01-02T17:00:00Z")), "regular");
});

test("Whop links and copy are exact", () => {
  assert.equal(EARLY_BIRD_URL, "https://whop.com/swarmai/earlybirdvip/");
  assert.equal(MONTHLY_URL, "https://whop.com/swarmai/swarm-monthly/");
  assert.deepEqual({ ...SALE_COPY }, { pill: "Year End Sale", was: "$99/mo", now: "$49.99/mo", note: "through Dec 31", button: "Join Swarm" });
  assert.deepEqual({ ...REGULAR_COPY }, { price: "$99/mo", button: "Join Swarm" });
  for (const s of [...Object.values(SALE_COPY), ...Object.values(REGULAR_COPY)]) assert.ok(!/[–—]/.test(s));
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
  assert.equal(run(ET.dec31Last).d.bf, "sale");
  assert.equal(run(ET.jan1).d.bf, "regular");
  assert.equal(run("2027-01-02T17:00:00Z").d.bf, "regular");
  assert.equal(run("2026-12-02T15:00:00Z").d.js, "");
});

test("an open tab flips at the instant, and on return to the tab", () => {
  const r = run("2027-01-01T04:59:58Z");
  assert.equal(r.d.bf, "sale");
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, 2020);
  r.set("2027-01-01T05:00:00.020Z");
  r.timers[0].fn();
  assert.equal(r.d.bf, "regular");
  const back = run("2026-12-31T10:00:00Z");
  back.set("2027-01-01T06:00:00Z");
  back.listeners.visibilitychange[0]();
  assert.equal(back.d.bf, "regular");
  assert.equal(run("2027-01-02T00:00:00Z").timers.length, 0);
});

test("a tab opened more than setTimeout's cap before the instant sets no timer, and flips when it comes back", () => {
  // Dec 4 to Jan 1 is 28 days; browsers wrap a delay over 2147483647 ms (about 24.8 days) and run it at once.
  for (const at of ["2026-12-03T15:00:00Z", ET.dec4, "2026-12-07T08:00:00Z"]) {
    const r = run(at);
    assert.equal(r.d.bf, "sale");
    assert.equal(r.timers.length, 0, `a tab opened at ${at} sets a timer`);
    r.set("2027-01-01T05:00:01Z");
    r.listeners.pageshow[0]();
    assert.equal(r.d.bf, "regular");
  }
  // around the cap, a delay of END - now + 20 may not pass it (review, December 3: it once tested END - now only)
  for (const back of [1, 10, 20, 21, 40]) {
    const at = new Date(SALE_END_MS - 2147483647 + back).toISOString();
    for (const t of run(at).timers) assert.ok(t.ms >= 0 && t.ms <= 2147483647, `a hub tab opened at ${at} asks setTimeout for ${t.ms} ms`);
  }
  const late = run("2026-12-10T17:00:00Z");
  assert.equal(late.timers.length, 1);
  assert.ok(late.timers[0].ms > 0 && late.timers[0].ms <= 2147483647);
  assert.equal(Date.parse("2026-12-10T17:00:00Z") + late.timers[0].ms - 20, SALE_END_MS);
});

test("the script holds one instant and nothing else that sets a time", () => {
  const js = clockScript();
  assert.equal(js.split("Date.UTC(").length - 1, 1);
  assert.ok(js.includes("Date.UTC(2027,0,1,5)"));
  assert.ok(!/new Date\(|Date\.parse/.test(js));
});

test("the hub and the pitch switch at the same instant and link the same Whop plans", async () => {
  const { readFile } = await import("node:fs/promises");
  const build = await readFile(new URL("../scripts/build-swarm-site.mjs", import.meta.url), "utf8");
  const pick = (re) => {
    const m = build.match(re);
    assert.ok(m, `not found in build-swarm-site.mjs: ${re}`);
    return m[1];
  };
  assert.equal(pick(/^const EARLY_BIRD_URL = "([^"]+)";$/m), EARLY_BIRD_URL);
  assert.equal(pick(/^const SWARM_MONTHLY_URL = "([^"]+)";$/m), MONTHLY_URL);
  assert.equal(pick(/^const EARLY_BIRD = \{[^}]*\bEND: "([^"]+)"/m), SALE_END_ISO);
  assert.equal(pick(/^const EARLY_BIRD = \{[^}]*\bLAUNCH: "([^"]+)"/m), ET.dec4);
  const page = await readFile(new URL("../design-lab/landing/a-core-glow/index.html", import.meta.url), "utf8");
  assert.ok(page.includes("END=Date.UTC(2027,0,1,5)"), "the pitch head script ends the sale at Date.UTC(2027,0,1,5)");
  // Both clocks, run side by side: the hub turns "regular" exactly when the pitch turns "ended", and at no other edge.
  const pitch = pitchClock(page);
  for (const iso of [ET.dec3Last, ET.dec4, ET.dec31Last, ET.jan1, "2026-12-10T17:00:00Z", "2027-01-02T17:00:00Z"]) {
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

test("the pitch clock: open through Thu Dec 3, sale from launch day through Thu Dec 31, ended from Fri Jan 1 (ET)", async () => {
  const { readFile } = await import("node:fs/promises");
  const pitch = pitchClock(await readFile(new URL("../design-lab/landing/a-core-glow/index.html", import.meta.url), "utf8"));
  for (const [iso, state, link] of [
    ["2026-11-23T04:59:59.999Z", "waitlist", EARLY_BIRD_URL],
    ["2026-11-23T05:00:00.000Z", "open", EARLY_BIRD_URL],
    [ET.dec3Last, "open", EARLY_BIRD_URL],
    [ET.dec4, "sale", EARLY_BIRD_URL],
    ["2026-12-10T17:00:00Z", "sale", EARLY_BIRD_URL],
    // around setTimeout's cap from the end (Mon Dec 7, about 3:28 AM ET): no delay over 2147483647 ms
    ...[1, 10, 20, 21, 40].map((back) => [new Date(SALE_END_MS - 2147483647 + back).toISOString(), "sale", EARLY_BIRD_URL]),
    [ET.dec31Last, "sale", EARLY_BIRD_URL],
    [ET.jan1, "ended", MONTHLY_URL],
    ["2027-01-02T17:00:00Z", "ended", MONTHLY_URL],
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
  // a tab opened on launch day is 28 days from the end: no timer, then "ended" with Swarm Monthly on return to the tab
  const b = pitch(ET.dec4);
  assert.equal(b.timers.length, 0);
  b.set("2027-01-01T05:00:01Z");
  b.listeners.visibilitychange[0]();
  assert.equal(b.state, "ended");
  assert.deepEqual(b.links(), [MONTHLY_URL, "#join"]);
});
