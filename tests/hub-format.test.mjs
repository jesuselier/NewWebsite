import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import {
  NA, ageText, compact, compactAmount, compactUsd, direction, num, price, protectionDays, share,
  sig, signedCompactUsd, signedPct, typed, usdPrice, etClock, etDay, etTime, utcDay,
  utcDate,
  utcMonth,
} from "../lib/hub/format.ts";

const DASHES = /[–—]/;

test("num groups thousands and keeps a minus only when the rounded value is not zero", () => {
  assert.equal(num(59479.4), "59,479");
  assert.equal(num(1667.2, 2), "1,667.20");
  assert.equal(num(-184281.2), "-184,281");
  assert.equal(num(-0.004, 2), "0.00");
  assert.equal(num(0), "0");
  assert.equal(num(1234567890), "1,234,567,890");
});

test("typed: an amount with a comma is what the person meant, not ten or a hundred times that", () => {
  for (const [text, x] of [["0,5", 0.5], ["1,25", 1.25], ["1.25", 1.25], ["0,125", 0.125], [",5", 0.5], ["1,000", 1000], ["12,345.67", 12345.67], ["1.234,5", 1234.5], ["1,234,567", 1234567], ["1 000", 1000], ["1,", 1], ["", 0], [".", 0], ["-3", 0], ["1.2.3", 0], ["abc", 0]]) assert.equal(typed(text), x, text);
  // what this site writes into a field itself comes back as it was
  for (const [x, d] of [[0.00012, 5], [17.8795, 4], [1250, 0], [9999.5, 2], [1234567, 0]]) assert.equal(typed(num(x, d)), Number(x.toFixed(d)));
});

test("usdPrice: no decimals from $1,000, two from $1, four significant digits under $1", () => {
  assert.equal(usdPrice(59479), "$59,479");
  assert.equal(usdPrice(59479.6), "$59,480");
  assert.equal(usdPrice(1667.2), "$1,667");
  assert.equal(usdPrice(183.49), "$183.49");
  assert.equal(usdPrice(72.1), "$72.10");
  assert.equal(usdPrice(1), "$1.00");
  assert.equal(usdPrice(999.996), "$1,000");
  assert.equal(usdPrice(0.08626886), "$0.08627");
  assert.equal(usdPrice(0.001392), "$0.001392");
  assert.equal(price(0.11101834), "0.1110");
  assert.equal(price(62168.3), "62,168");
});

test("sig never uses exponent notation", () => {
  assert.equal(sig(0.0013921), "0.001392");
  assert.equal(sig(0.000001234), "0.000001234");
  assert.equal(sig(0), "0");
});

test("compact: three significant digits with a unit, rolling over to the next unit", () => {
  assert.equal(compact(2130465586), "2.13B");
  assert.equal(compact(18342454), "18.3M");
  assert.equal(compact(412e6), "412M");
  assert.equal(compact(999.6e6), "1.00B");
  assert.equal(compact(999_499), "999K");
  assert.equal(compact(999_700), "1.00M");
  assert.equal(compact(6208324906), "6.21B");
  assert.equal(compact(950), "950");
  assert.equal(compact(12.34), "12.3");
  assert.equal(compact(0), "0.00");
  assert.equal(compactUsd(2130465586), "$2.13B");
  assert.equal(compactUsd(-184281), "-$184K");
});

test("compactAmount: a positive amount that would round to 0.00 reads <0.01; zero, n/a and the rest as compact", () => {
  assert.equal(compactAmount(0.003749127), "<0.01");
  assert.equal(compactAmount(0.005), "0.01");
  assert.equal(compactAmount(0), "0.00");
  assert.equal(compactAmount(8619.428093679), "8.62K");
  assert.equal(compactAmount(551.2), "551");
  assert.equal(compactAmount(null), NA);
});

test("signed money and percentages carry an explicit sign; zero has none", () => {
  assert.equal(signedCompactUsd(2414278), "+$2.41M");
  assert.equal(signedCompactUsd(-184281), "-$184K");
  assert.equal(signedCompactUsd(0), "$0");
  assert.equal(signedPct(0.0214), "+2.14%");
  assert.equal(signedPct(-0.0261), "-2.61%");
  assert.equal(signedPct(0), "0.00%");
  assert.equal(signedPct(-0.00001), "0.00%");
  assert.equal(signedPct(2344.4301), "+234,443%");
  assert.equal(signedPct(-12.5), "-1,250%");
  assert.equal(signedPct(9.99949), "+999.95%");
  assert.equal(direction(-0.0261), "down");
  assert.equal(direction(0.0214), "up");
  assert.equal(direction(0.00001), "flat");
  assert.equal(direction(null), "flat");
  assert.equal(share(0.58), "58%");
});

test("a change is rounded once, where it is printed (the review's SN3 case: -22.2477% reads -22.2%)", () => {
  assert.equal(signedPct(-0.222477, 1), "-22.2%");
  assert.equal(signedPct(-0.295545, 1), "-29.6%");
  assert.equal(signedPct(0.109509, 1), "+11.0%");
});

test("protection days: one decimal on every view, never 0", () => {
  assert.equal(protectionDays(26.07), "26.1");
  assert.equal(protectionDays(11.749), "11.7");
  assert.equal(protectionDays(0.04), "0.1");
  assert.equal(protectionDays(null), NA);
});

test("missing values read n/a everywhere", () => {
  for (const f of [num, sig, usdPrice, price, compact, compactUsd, signedCompactUsd, signedPct, share, protectionDays]) {
    for (const bad of [null, undefined, NaN, Infinity]) assert.equal(f(bad), NA, `${f.name}(${bad})`);
  }
});

test("a time of day is New York's, on the server and in every browser alike; ages are relative", () => {
  const t = Date.UTC(2026, 11, 2, 15, 2, 5);
  assert.equal(etTime(t), "Dec 2, 10:02 AM ET");
  assert.equal(etTime(Date.UTC(2026, 0, 9, 4, 7)), "Jan 8, 11:07 PM ET");
  assert.equal(utcDay(t), "Dec 2");
  assert.equal(etClock(t), "10:02 AM ET");
  assert.equal(etClock(t, true), "10:02:05 AM ET");
  assert.deepEqual([etClock(Date.UTC(2026, 11, 2, 5)), etClock(Date.UTC(2026, 11, 2, 17)), etDay(Date.UTC(2026, 11, 2, 4, 59))], ["12:00 AM ET", "12:00 PM ET", "Dec 1"]);
  // the summer time's turns are worked out, not asked of the browser: the same as its own, to the second, for ten years
  const own = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  for (let y = 2023; y < 2033; y++) {
    for (const [month, day, hour] of [[2, 7, 7], [10, 1, 6]]) {
      for (let d = 0; d < 7; d++) for (const s of [-1, 0]) {
        const at = Date.UTC(y, month, day + d, hour, 0, s);
        assert.equal(etTime(at), `${own.format(at).replace(/\s/g, " ")} ET`);
      }
    }
  }
  const utc = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  for (let at = Date.UTC(2024, 1, 27); at < Date.UTC(2028, 2, 2); at += 40_000_000) {
    assert.equal(utcDate(at), utc.format(at));
    assert.equal(utcMonth(at), utc.format(at).replace(/ \d+,/, ""));
  }
  assert.equal(ageText(t, t + 59_999), "under 1 min ago");
  assert.equal(ageText(t, t + 60_000), "1 min ago");
  assert.equal(ageText(t, t + 59 * 60_000), "59 min ago");
  assert.equal(ageText(t, t + 2 * 3600_000), "2 h ago");
  assert.equal(ageText(t, t + 49 * 3600_000), "2 days ago");
  assert.equal(ageText(t, t - 5000), "under 1 min ago");
});

test("no formatter output contains an en or em dash", () => {
  const outs = [num(-5), usdPrice(-3), compactUsd(-5e6), signedCompactUsd(-5e6), signedPct(-0.1), etTime(0), etClock(0), etDay(0), ageText(0, 1e9)];
  for (const o of outs) assert.ok(!DASHES.test(o), o);
});

test("a members' page writes no date and no number with toLocaleString: it builds a new writer at every call", () => {
  // on a slow phone a chart opened 100 ms later for a handful of dates, and the Terminal for one holder count (Dec 31, 2026).
  // Still.tsx's line is written once, and only while the chain stands still
  const root = new URL("../app/(swarm)/swarm/", import.meta.url);
  for (const d of ["_member", "terminal/_components", "portfolio/_components", "whales/_components", "trending/_components", "crypto/_components", "subnets/_components"]) {
    for (const f of readdirSync(new URL(`${d}/`, root)).filter((x) => /\.tsx?$/.test(x) && x !== "Still.tsx")) assert.doesNotMatch(readFileSync(new URL(`${d}/${f}`, root), "utf8"), /toLocale(Date|Time)?String\(/, f);
  }
  // and the free pages (Jan 1, 2027): a comma in one price took 44 ms of a slow phone's first second
  for (const d of ["price/_components", "gamma/_components", "venice/_components", "burns/_components"]) {
    for (const f of readdirSync(new URL(`${d}/`, root)).filter((x) => /\.tsx?$/.test(x))) assert.doesNotMatch(readFileSync(new URL(`${d}/${f}`, root), "utf8"), /toLocale(Date|Time)?String\(|new Intl\./, f);
  }
  for (const f of ["pastChart", "subnetView", "format", "holdScore", "taoPrice", "venice", "gamma", "burns"]) assert.doesNotMatch(readFileSync(new URL(`../lib/hub/${f}.ts`, import.meta.url), "utf8"), /\.toLocale(Date|Time)?String\(|new Intl\./, f);
});
