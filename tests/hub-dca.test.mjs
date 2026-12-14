// TAO DCA (Jesus, Dec 14, 2026: "TAO DCA calculator, how much would you have if you had dca'd would be nice"): the
// method in lib/hub/dca.ts and the words and chart in lib/hub/charts/dca.ts, on the real Dec 2, 2026 TAO daily candles
// (tests/fixtures/hub) and on small made-up series where a case needs exact numbers. Each scenario is checked against
// an independent count over the candles.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DAY_MS } from "../lib/hub/candles.ts";
import {
  DCA_DEFAULT, DCA_EVERY, DCA_KEY, DCA_MAX, DCA_MIN, DCA_RANGES, addMonths, buyDays, choiceText, closeOn, dcaNow, dcaRangeOptions,
  dcaSeries, dcaWindow, parseAmount, parseChoice, pickRange, runDca, utcDayOf,
} from "../lib/hub/dca.ts";
import {
  DCA_SOURCE, amountText, dcaAnswer, dcaHow, dcaTable, dcaTiles, layoutDca, money, moneyUnit, profitRuns, roomOf, shownProfit, signedMoney,
  taoText, widest,
} from "../lib/hub/charts/dca.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const { candles, asOf, markPx } = taoDec2();
const series = dcaSeries(candles);
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const iso = (d) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const now = { px: markPx, at: asOf };
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/** A made-up series of daily closes from `from` (ISO day), one a day. */
function made(from, closes) {
  return { d0: day(from), c: closes };
}

test("series: the TAO candles as day numbers and closes (1,018 days from Feb 19, 2024), a gap as null", () => {
  assert.equal(series.c.length, 1018);
  assert.equal(iso(series.d0), "2024-02-19");
  for (let i = 0; i < candles.length; i++) assert.equal(series.c[i], candles[i][4]);
  assert.equal(closeOn(series, day("2026-12-02")), candles.at(-1)[4]);
  assert.equal(closeOn(series, day("2024-02-18")), null);
  assert.equal(closeOn(series, day("2026-12-03")), null);
  // a missing day reads null, never the day before's close
  const gappy = dcaSeries([candles[0], candles[2], candles[3]]);
  assert.deepEqual(gappy.c, [candles[0][4], null, candles[2][4], candles[3][4]]);
  assert.deepEqual(dcaSeries([]), { d0: 0, c: [] });
  // the compact series is about a sixth of the candles' JSON
  assert.ok(JSON.stringify(series).length < JSON.stringify(candles).length / 4);
});

test("now: the marks' mid when read at or after the candles, else the latest close at the candles' read", () => {
  const last = candles.at(-1)[4];
  assert.deepEqual(dcaNow({ px: 250, asOf: asOf + 1000 }, series, asOf), { px: 250, at: asOf + 1000 });
  assert.deepEqual(dcaNow({ px: 250, asOf: asOf - 60_000 }, series, asOf), { px: last, at: asOf });
  assert.deepEqual(dcaNow(null, series, asOf), { px: last, at: asOf });
  assert.deepEqual(dcaNow({ px: Number.NaN, asOf }, series, asOf), { px: last, at: asOf });
  assert.equal(dcaNow(null, { d0: 0, c: [] }, asOf), null);
});

test("amount: a plain positive decimal from 1 to 1,000,000, rounded half up to whole cents; empty or invalid is null", () => {
  assert.equal(parseAmount("100"), 100);
  assert.equal(parseAmount(" $1,250.5 "), 1250.5);
  assert.equal(parseAmount("$ 250"), 250);
  assert.equal(parseAmount("12.345"), 12.35);
  assert.equal(parseAmount("99.995"), 100);
  assert.equal(parseAmount("99.994"), 99.99);
  assert.equal(parseAmount("1.005"), 1.01, "decimal rounding, not binary (1.005 * 100 is 100.49999)");
  assert.equal(parseAmount("5."), 5);
  assert.equal(parseAmount(1), DCA_MIN);
  assert.equal(parseAmount("1,000,000"), DCA_MAX);
  assert.equal(parseAmount(12.5), 12.5);
  for (const bad of ["", " ", ".", "..", "abc", "0", "0.99", "0.994", "-5", "1e3", "1000000.01", "1,000,000.005", "12.5.1", "$", "NaN", "Infinity", "10 0", null, undefined, Number.NaN, Infinity, -1, {}]) {
    assert.equal(parseAmount(bad), null, String(bad));
  }
});

test("stored choice: JSON {a, e, r}, each bad part the default's; nothing stored reads the default object itself", () => {
  assert.equal(DCA_KEY, "swarm-hub-dca-v1");
  assert.deepEqual(DCA_DEFAULT, { amount: 100, every: "week", range: "1Y" });
  assert.equal(parseChoice(null), DCA_DEFAULT);
  assert.equal(parseChoice("not json"), DCA_DEFAULT);
  assert.equal(parseChoice("[1,2]"), DCA_DEFAULT);
  assert.equal(parseChoice(choiceText(DCA_DEFAULT)), DCA_DEFAULT);
  assert.deepEqual(parseChoice(choiceText({ amount: 25.5, every: "month", range: "ALL" })), { amount: 25.5, every: "month", range: "ALL" });
  assert.deepEqual(parseChoice('{"a":"lots","e":"hour","r":"5Y"}'), DCA_DEFAULT);
  assert.deepEqual(parseChoice('{"a":0,"e":"day","r":"3M"}'), { amount: 100, every: "day", range: "3M" });
});

test("months: the same day of the month, clamped to its last day (Jan 31, Feb 28 or 29, Mar 31)", () => {
  assert.equal(iso(addMonths(day("2025-01-31"), 1)), "2025-02-28");
  assert.equal(iso(addMonths(day("2024-01-31"), 1)), "2024-02-29");
  assert.equal(iso(addMonths(day("2025-01-31"), 2)), "2025-03-31");
  assert.equal(iso(addMonths(day("2026-05-31"), -3)), "2026-02-28");
  assert.equal(iso(addMonths(day("2026-12-14"), -24)), "2024-12-14");
  assert.deepEqual(buyDays(day("2025-01-31"), day("2025-05-31"), "month").map(iso), ["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30", "2025-05-31"]);
  // a window from May 31 less 3 months starts on Feb 28 and keeps buying on the 31st (or the month's last day)
  const w = dcaWindow(day("2026-05-31"), "3M", day("2024-02-19"));
  assert.deepEqual({ start: iso(w.start), dom: w.dom }, { start: "2026-02-28", dom: 31 });
  assert.deepEqual(buyDays(w.start, day("2026-05-31"), "month", w.dom).map(iso), ["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
});

test("schedules: weekly every 7 days and monthly on the window's day, from the window's first day to today", () => {
  const today = day("2026-12-02");
  const w = dcaWindow(today, "1Y", series.d0);
  assert.equal(iso(w.start), "2025-12-02");
  const weeks = buyDays(w.start, today, "week");
  assert.equal(weeks.length, 53);
  assert.equal(iso(weeks[0]), "2025-12-02");
  assert.equal(iso(weeks.at(-1)), "2026-12-01");
  for (let i = 1; i < weeks.length; i++) assert.equal(weeks[i] - weeks[i - 1], 7);
  const months = buyDays(w.start, today, "month", w.dom);
  assert.equal(months.length, 13);
  assert.deepEqual([iso(months[0]), iso(months[1]), iso(months.at(-1))], ["2025-12-02", "2026-01-02", "2026-12-02"]);
  assert.equal(buyDays(w.start, today, "day").length, 366);
  assert.deepEqual(buyDays(today, today - 1, "day"), []);
  // ALL starts on the first candle (Hyperliquid listed TAO on Feb 19, 2024) and buys on the 19th
  const all = dcaWindow(today, "ALL", series.d0);
  assert.deepEqual({ start: iso(all.start), dom: all.dom }, { start: "2024-02-19", dom: 19 });
});

test("ranges: one longer than the history is not offered; the choice falls back to 1Y, then the longest offered", () => {
  const today = day("2026-12-02");
  assert.deepEqual(DCA_RANGES, ["3M", "6M", "1Y", "2Y", "ALL"]);
  assert.ok(dcaRangeOptions(series, today).every((o) => !o.disabled), "Dec 2, 2026: 2Y starts Dec 2, 2024, after the listing");
  // a history of 400 days: 2Y is disabled, 1Y and ALL are not
  const short = made("2025-10-29", Array.from({ length: 400 }, (_, i) => 100 + i));
  const end = short.d0 + 399;
  const opts = dcaRangeOptions(short, end);
  assert.deepEqual(opts.filter((o) => o.disabled).map((o) => o.value), ["2Y"]);
  assert.equal(dcaWindow(end, "2Y", short.d0), null);
  assert.equal(runDca(short, { px: 500, at: end * DAY_MS + 3_600_000 }, { amount: 100, every: "week", range: "2Y" }), null);
  assert.equal(pickRange(opts, "2Y"), "1Y");
  assert.equal(pickRange(opts, "6M"), "6M");
  // 100 days of history: only 3M and ALL; a stored 2Y falls back to ALL (1Y is not offered either)
  const tiny = made("2026-08-25", Array.from({ length: 100 }, () => 10));
  const o2 = dcaRangeOptions(tiny, tiny.d0 + 99);
  assert.deepEqual(o2.filter((o) => !o.disabled).map((o) => o.value), ["3M", "ALL"]);
  assert.equal(pickRange(o2, "2Y"), "ALL");
  const r = runDca(tiny, { px: 10, at: (tiny.d0 + 99) * DAY_MS }, { amount: 10, every: "day", range: "ALL" });
  assert.equal(r.buys.length, 100);
  assert.equal(iso(r.start), "2026-08-25");
  assert.deepEqual(dcaRangeOptions({ d0: 0, c: [] }, today).map((o) => o.disabled), [true, true, true, true, true]);
});

test("the default scenario ($100 every week over 1Y) on the Dec 2 read, against an independent count", () => {
  const r = runDca(series, now, DCA_DEFAULT);
  // independent: every 7th candle from Dec 2, 2025, by its own date
  const from = Date.parse("2025-12-02T00:00:00Z");
  let tao = 0;
  let n = 0;
  for (const [t, , , , c] of candles) {
    if (t < from || (t - from) % (7 * DAY_MS) !== 0) continue;
    tao += 100 / c;
    n++;
  }
  assert.equal(n, 53);
  assert.equal(r.buys.length, 53);
  assert.equal(r.invested, 5300);
  assert.ok(Math.abs(r.tao - tao) < 1e-9, `${r.tao} vs ${tao}`);
  assert.ok(Math.abs(r.value - tao * markPx) < 1e-6);
  assert.ok(Math.abs(r.profit - (tao * markPx - 5300)) < 1e-6);
  assert.ok(Math.abs(r.profitPct - (tao * markPx) / 5300 + 1) < 1e-12);
  assert.ok(Math.abs(r.avgCost - 5300 / tao) < 1e-9);
  // the lump sum: $5,300 at the first buy's close (Dec 2, 2025)
  const first = candles.find((k) => k[0] === from)[4];
  assert.equal(r.lump.px, first);
  assert.ok(Math.abs(r.lump.value - (5300 / first) * markPx) < 1e-6);
  assert.equal(r.points.length, 366);
  assert.equal(r.points.at(-1).value, r.value);
  assert.equal(r.points.at(-1).invested, 5300);
  assert.equal(r.missed.length, 0);
  // no buy today on this schedule: the last buy is Dec 1's close
  assert.equal(r.buys.at(-1).live, false);
});

test("a buy that falls on today pays the current price (the live mid), not today's open candle", () => {
  const monthly = { amount: 100, every: "month", range: "1Y" };
  const a = runDca(series, now, monthly);
  assert.equal(a.buys.length, 13);
  const last = a.buys.at(-1);
  assert.equal(iso(last.day), "2026-12-02");
  assert.equal(last.live, true);
  assert.equal(last.px, markPx);
  assert.notEqual(markPx, candles.at(-1)[4], "the mark differs from the candle's last close");
  // a live mid 7% higher, read later the same day: today's buy and the value follow it, the earlier buys do not
  const live = { px: markPx * 1.07, at: asOf + 60_000 };
  const b = runDca(series, live, monthly);
  assert.equal(b.buys.at(-1).px, live.px);
  assert.deepEqual(b.buys.slice(0, -1), a.buys.slice(0, -1));
  const before = a.buys.slice(0, -1).reduce((s, x) => s + x.tao, 0);
  assert.ok(Math.abs(b.tao - (before + 100 / live.px)) < 1e-12);
  assert.ok(Math.abs(b.value - b.tao * live.px) < 1e-9);
  assert.equal(b.points.at(-1).px, live.px);
  // the mid read after midnight UTC starts a new day: the window moves with it (Dec 3 less 1Y), and that day's buy
  // pays the mid as well (there is no candle for it yet)
  const next = runDca(series, { px: 200, at: Date.parse("2026-12-03T00:00:05Z") }, monthly);
  assert.equal(iso(next.start), "2025-12-03");
  assert.equal(iso(next.buys.at(-1).day), "2026-12-03");
  assert.equal(next.buys.at(-1).px, 200);
});

test("a buy day without a candle is skipped (nothing paid, counted), never filled with another day's price", () => {
  const s = made("2026-01-01", [10, 10, null, 10, 10, 10, 10, 10, 10, null, 10, 10, 10, 10, 10]);
  const r = runDca(s, { px: 20, at: Date.parse("2026-01-15T12:00:00Z") }, { amount: 10, every: "day", range: "ALL" });
  assert.equal(r.buys.length, 13);
  assert.deepEqual(r.missed.map(iso), ["2026-01-03", "2026-01-10"]);
  assert.equal(r.invested, 130);
  assert.equal(r.points[2].value, null);
  assert.equal(r.points[2].invested, 20);
  // twelve buys at the $10 closes and today's at the $20 mid
  assert.ok(Math.abs(r.tao - 12.5) < 1e-12);
  assert.ok(Math.abs(r.value - 12.5 * 20) < 1e-9);
  assert.deepEqual(dcaHow(r).at(-1), { term: "No candle", text: "2 buys skipped" });
  // every buy missed: no result
  assert.equal(runDca(made("2026-01-01", [null, null, null]), { px: 5, at: Date.parse("2026-01-02T12:00:00Z") }, { amount: 10, every: "week", range: "ALL" }), null);
});

test("invalid inputs give no result: amount out of bounds, no price, no history", () => {
  for (const amount of [0, 0.5, DCA_MAX + 1, Number.NaN, -100]) assert.equal(runDca(series, now, { ...DCA_DEFAULT, amount }), null, String(amount));
  assert.equal(runDca(series, { px: 0, at: asOf }, DCA_DEFAULT), null);
  assert.equal(runDca(series, { px: Number.NaN, at: asOf }, DCA_DEFAULT), null);
  assert.equal(runDca({ d0: 0, c: [] }, now, DCA_DEFAULT), null);
  // every choice the controls offer gives a result on the real read
  for (const every of DCA_EVERY) for (const range of DCA_RANGES) assert.ok(runDca(series, now, { amount: 100, every, range }), `${every} ${range}`);
});

test("rounding: one precision per scenario by the amount invested; the shown profit is the shown value less the shown invested", () => {
  assert.deepEqual([999.99, 1000, 99_999, 100_000].map(moneyUnit), ["cents", "dollars", "dollars", "compact"]);
  assert.equal(money(662.5, "cents"), "$662.50");
  assert.equal(money(5300, "dollars"), "$5,300");
  assert.equal(money(4123.5, "dollars"), "$4,124");
  assert.equal(money(1_234_567, "compact"), "$1.23M");
  assert.equal(signedMoney(-1176.5, "dollars"), "-$1,176");
  assert.equal(signedMoney(0.004, "cents"), "$0.00");
  assert.equal(signedMoney(-0.4, "dollars"), "$0");
  assert.equal(signedMoney(12, "dollars"), "+$12");
  assert.equal(amountText(100), "$100");
  assert.equal(amountText(12.5), "$12.50");
  assert.deepEqual([0.674512, 35.789, 999.994, 999.996, 12_345].map(taoText), ["0.6745", "35.79", "999.99", "1.00K", "12.3K"]);
  // over many prices, the three tiles add up exactly at the shown precision
  const parse = (s) => Number(s.replace(/[$,+]/g, ""));
  for (const amount of [1, 12.34, 100, 1000]) {
    for (let k = 0; k < 200; k++) {
      const px = 50 + k * 1.37;
      const r = runDca(series, { px, at: asOf }, { amount, every: "week", range: "1Y" });
      const t = dcaTiles(r);
      if (moneyUnit(r.invested) === "compact") continue;
      assert.ok(Math.abs(parse(t.value) - parse(t.invested) - parse(t.profit)) < 1e-9, `${amount} at ${px}: ${t.value} - ${t.invested} != ${t.profit}`);
      assert.equal(t.profitTone, shownProfit(r.value, r.invested, moneyUnit(r.invested)) > 0 ? "up" : shownProfit(r.value, r.invested, moneyUnit(r.invested)) < 0 ? "down" : undefined);
    }
  }
  // the invested amount is whole cents times the buys, with no float noise
  const odd = runDca(series, now, { amount: 0.1 + 12.2, every: "day", range: "1Y" });
  assert.equal(odd.amount, 12.3);
  assert.equal(odd.invested, (1230 * 366) / 100);
  assert.equal(dcaTiles(odd).invested, "$4,502");
});

test("tiles: five, with the live figures' room (digits as 0s, a minus as a plus)", () => {
  const r = runDca(series, now, DCA_DEFAULT);
  const t = dcaTiles(r);
  assert.equal(t.invested, "$5,300");
  assert.equal(t.buys, "53 buys");
  assert.match(t.avg, /^Avg \$\d+\.\d\d$/);
  assert.match(t.lumpSub, /^All on Dec 2, 2025$/);
  assert.deepEqual(roomOf(["-$1,177", "+$1,234", "-$1,177"]), ["+$0,000"]);
  assert.equal(widest(["-9.9%", "+10.1%"]), "+00.0%");
  assert.equal(DCA_SOURCE.split(" ").length, 5);
  for (const s of Object.values(t)) if (typeof s === "string") assert.ok(!/NaN|undefined|Infinity/.test(s), s);
});

test("table: weekly and monthly one row a buy, daily one row a month, newest first", () => {
  const w = dcaTable(runDca(series, now, DCA_DEFAULT));
  assert.equal(w.rows.length, 53);
  assert.equal(w.rows[0][0], "Dec 1, 2026");
  assert.equal(w.rows.at(-1)[0], "Dec 2, 2025");
  assert.equal(w.rows[0][3], "$5,300");
  assert.equal(w.columns.length, w.rows[0].length);
  const m = dcaTable(runDca(series, now, { amount: 100, every: "month", range: "1Y" }));
  assert.equal(markPx, 184.31);
  assert.deepEqual(m.rows[0], ["Dec 2, 2026, today", "$184.31, live", "0.5426", "$1,300", "5.72", "$1,054"]);
  assert.equal(m.rows.length, 13);
  const d = dcaTable(runDca(series, now, { amount: 100, every: "day", range: "1Y" }));
  assert.equal(d.rows.length, 13, "Dec 2025 to Dec 2026");
  assert.equal(d.rows[0][0], "Dec 2026, to today");
  assert.equal(d.rows[0][1], "2");
  assert.equal(d.rows.at(-1)[1], "30", "Dec 2 to Dec 31, 2025");
  assert.equal(d.rows.reduce((s, row) => s + Number(row[1]), 0), 366);
  assert.match(d.caption, /one row per UTC month/);
  for (const t of [w, m, d]) for (const row of t.rows) for (const c of row) assert.ok(!/NaN|undefined/.test(c), c);
});

test("how to read this and the summary: short labels and numbers, no dashes", () => {
  const r = runDca(series, now, DCA_DEFAULT);
  const how = dcaHow(r);
  assert.deepEqual(how.map((h) => h.term), ["Schedule", "First buy", "Last buy", "Buy price", "Now", "Lump sum", "Fees"]);
  assert.equal(how[0].text, "$100 every week, 366 days");
  assert.match(how[1].text, /^Dec 2, 2025 at \$\d/);
  for (const h of how) assert.ok(h.text.split(" ").length <= 8 && !/[\u2013\u2014]/.test(h.text), h.text);
  assert.match(dcaAnswer(r), /^\$100 of TAO every week from Dec 2, 2025: 53 buys, \$5,300 in, /);
});

test("chart: value against invested, a step per buy, a wash split where they cross, no NaN, never gold", () => {
  const r = runDca(series, now, DCA_DEFAULT);
  for (const w of [240, 324, 760, 1000]) {
    const mdl = layoutDca(r, w);
    assert.equal(mdl.h, w < 480 ? 220 : 300);
    assert.equal(mdl.hits.length, 366);
    assert.equal(mdl.hitMode, "x");
    const json = JSON.stringify(mdl);
    assert.ok(!/NaN|null,"c"|Infinity/.test(json), `NaN at ${w}`);
    assert.ok(!/gold|dash/i.test(json));
    const step = mdl.nodes.find((n) => n.c === "dca-inv");
    assert.equal((step.d.match(/V/g) || []).length, 52, "a riser at each buy after the first");
    const value = mdl.nodes.find((n) => n.c === "viz-line s-price");
    assert.equal((value.d.match(/L/g) || []).length, 365);
    for (const n of mdl.nodes) if (n.t === "text") assert.ok(n.x >= 0 && n.x <= mdl.w, `${n.s} at ${n.x}`);
    // a live price moves the last point, never the figure's size
    assert.equal(layoutDca(runDca(series, { px: markPx * 3, at: asOf }, DCA_DEFAULT), w).h, mdl.h);
  }
  // date labels: at least two at every range and width, the first with its year, inside the plot, 8 px apart
  for (const range of DCA_RANGES) {
    for (const w of [254, 324, 662, 1000]) {
      const mdl = layoutDca(runDca(series, now, { amount: 100, every: "week", range }), w);
      const marks = mdl.nodes.filter((n) => n.t === "text" && n.a === "middle");
      assert.ok(marks.length >= 2 && marks.length <= 12, `${range} at ${w}: ${marks.map((n) => n.s)}`);
      assert.match(marks[0].s, /\b20\d\d$|^[A-Z][a-z]{2} \d{1,2}$/, `${range} at ${w}: ${marks[0].s}`);
      for (let i = 1; i < marks.length; i++) assert.ok(marks[i].x > marks[i - 1].x + 20, `${range} at ${w}: ${marks.map((n) => n.s)}`);
    }
  }
  // the wash: teal above, coral below, split at the crossing
  const runs = profitRuns([
    { day: 0, invested: 100, value: 120 },
    { day: 1, invested: 200, value: 180 },
    { day: 2, invested: 200, value: 220 },
  ]);
  assert.deepEqual(runs.map((x) => x.s), [1, -1, 1]);
  assert.deepEqual(runs[0].top.at(-1), [1, 180], "the first segment stays above its own level (100) until the next buy");
  assert.deepEqual(runs[1].top[0], [1, 180]);
  assert.deepEqual(runs[1].top.at(-1), [1.5, 200], "crosses the 200 level halfway");
  assert.deepEqual(profitRuns([{ day: 0, invested: 100, value: 100 }, { day: 1, invested: 100, value: 100 }]), []);
  assert.deepEqual(profitRuns([{ day: 0, invested: 100, value: null }, { day: 1, invested: 100, value: 150 }]), []);
});

test("panel wiring: after the TAO price panel, on its candles; live mids by the TAO price's basis; storage in try/catch", () => {
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.ok(bt.indexOf("<TaoPanel ") < bt.indexOf("<DcaPanel ") && bt.indexOf("<DcaPanel ") < bt.indexOf("<SumPanel "));
  assert.match(bt, /<DcaPanel tao=\{props\.tao\} marks=\{props\.marks\} renderedAt=\{renderedAt\} \/>/);
  assert.match(bt, /const series = tao\.ok \? dcaSeries\(tao\.data\.candles\) : null;/);
  assert.match(bt, /dcaNow\(coin && marks\.ok \? \{ px: shownPx\(coin\), asOf: marks\.asOf \} : null, series, tao\.asOf\)/);
  assert.match(bt, /id="dca"\s+title="TAO DCA"\s+source="tao"/);
  const dca = read("app/(swarm)/swarm/hub/_components/charts/TaoDca.tsx");
  assert.match(dca, /livePrice\("TAO", served, hl\)/);
  assert.match(dca, /inputMode="decimal"/);
  assert.match(dca, /<p className="c-src">Hyperliquid TAO perp daily closes<\/p>/);
  const items = dca.slice(dca.indexOf("const items: StatTile[] = ["), dca.indexOf("  ];\n", dca.indexOf("const items: StatTile[] = [")));
  assert.deepEqual([...items.matchAll(/label: "(Invested|TAO held|Value now|Profit|Lump sum)"/g)].map((m) => m[1]), ["Invested", "TAO held", "Value now", "Profit", "Lump sum"]);
  const store = read("app/(swarm)/swarm/hub/_components/dcaStore.ts");
  assert.match(store, /try \{\s*raw = window\.localStorage\.getItem\(DCA_KEY\);\s*\} catch \{/);
  assert.match(store, /try \{\s*window\.localStorage\.setItem\(DCA_KEY, choiceText\(next\)\);/);
  assert.match(store, /useSyncExternalStore\(subscribe, read, \(\) => DCA_DEFAULT\)/);
  // no new upstream read and no new cache key: the panel reads the TAO price panel's candles
  assert.ok(!/cached\(|hlInfo|fetch\(/.test(read("lib/hub/dca.ts") + read("lib/hub/charts/dca.ts") + dca));
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  assert.match(css, /html:not\(\[data-js\]\) \.dca-ctl \{ display: none; \}/);
  assert.match(css, /\.dca-amt \{ height: 52px;/);
});

test("day numbers: UTC midnight to midnight", () => {
  assert.equal(utcDayOf(Date.parse("2026-12-14T23:59:59Z")), day("2026-12-14"));
  assert.equal(utcDayOf(Date.parse("2026-12-15T00:00:00Z")), day("2026-12-15"));
});
