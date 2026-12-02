import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  EARLY_BIRD_URL, MONTHLY_URL, REGULAR_COPY, SALE_COPY, SALE_END_ISO, SALE_END_MS, clockScript, saleState,
} from "../lib/hub/sale.ts";

test("the switch is Fri Dec 4, 2026, 12:00 AM Eastern (05:00 UTC)", () => {
  assert.equal(SALE_END_ISO, "2026-12-04T05:00:00.000Z");
  assert.equal(SALE_END_MS, Date.parse("2026-12-04T05:00:00.000Z"));
  assert.equal(saleState(Date.parse("2026-12-04T04:59:59.999Z")), "sale");
  assert.equal(saleState(Date.parse("2026-12-04T05:00:00.000Z")), "regular");
  assert.equal(saleState(Date.parse("2026-12-02T15:00:00Z")), "sale");
  assert.equal(saleState(Date.parse("2026-12-10T15:00:00Z")), "regular");
});

test("Whop links and copy are exact", () => {
  assert.equal(EARLY_BIRD_URL, "https://whop.com/swarmai/earlybirdvip/");
  assert.equal(MONTHLY_URL, "https://whop.com/swarmai/swarm-monthly/");
  assert.deepEqual({ ...SALE_COPY }, { pill: "Black Friday", was: "$99/mo", now: "$49.99/mo", note: "until launch day, Dec 4", button: "Join Swarm" });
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
    setTimeout: (fn, ms) => timers.push({ fn, ms }) && timers.length,
    clearTimeout: () => {},
    addEventListener: (type, fn) => ((listeners[type] ||= []).push(fn)),
  };
  vm.runInNewContext(clockScript(), sandbox);
  return { d: document.documentElement.dataset, timers, listeners, set: (iso) => (now = Date.parse(iso)) };
}

test("the head script sets html[data-bf] and data-js from the visitor's clock", () => {
  assert.equal(run("2026-12-02T15:00:00Z").d.bf, "sale");
  assert.equal(run("2026-12-04T04:59:00Z").d.bf, "sale");
  assert.equal(run("2026-12-04T05:00:00Z").d.bf, "regular");
  assert.equal(run("2026-12-10T15:00:00Z").d.bf, "regular");
  assert.equal(run("2026-12-02T15:00:00Z").d.js, "");
});

test("an open tab flips at the instant, and on return to the tab", () => {
  const r = run("2026-12-04T04:59:58Z");
  assert.equal(r.d.bf, "sale");
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, 2020);
  r.set("2026-12-04T05:00:00.020Z");
  r.timers[0].fn();
  assert.equal(r.d.bf, "regular");
  const back = run("2026-12-03T10:00:00Z");
  back.set("2026-12-04T06:00:00Z");
  back.listeners.visibilitychange[0]();
  assert.equal(back.d.bf, "regular");
  assert.equal(run("2026-12-05T00:00:00Z").timers.length, 0);
});

test("the script holds one instant and nothing else that sets a time", () => {
  const js = clockScript();
  assert.equal(js.split("Date.UTC(").length - 1, 1);
  assert.ok(js.includes("Date.UTC(2026,11,4,5)"));
  assert.ok(!/new Date\(|Date\.parse/.test(js));
});
