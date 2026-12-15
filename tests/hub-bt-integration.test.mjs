// Integration fixes on the merged round 2 of the TAO hub (Dec 15, 2026), each checked against raw chain and Hyperliquid
// reads at 00:00 UTC and each failing on the code before it:
// I1 Stake flow's 30D and 90D Root TAO counted root gap days (the 90D tile read +363,102 τ while root's line and How
//    left Sep 16 out); I2 the TAO perp 7D axis showed one date on a phone; I3 a complete day read "24 h so far";
// I4 Supply's Inflation sub wrapped on phones; I5 the footer's Bittensor definitions were not in the panels' order.
// The fix round on the review of those (same day): R1 the I5 test takes the subnets track's three lines at their
// panels, R2 Inflation's sub wrapped again from 440 to 460 px of body, R3 30D on phones fell to 2 dates on 52 days of
// 2026, R4 "so far" missed a day the 90 day read brought first, R5 no test held the wider step rule.
// Fixtures: bt-flow-90d-root-2026-12-14.json.gz (the 91 day blocks of the 90D window of Dec 14, as the hub read them
// from Opentensor's archive node, reduced to the network keys and the rows of root and netuids 1 to 3) and
// hl-tao-funding-2026-12-14.json.gz (TAO's hourly funding on Hyperliquid, 90 days to Dec 14, 21:13 UTC).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { flowWindow, tao } from "../lib/hub/supply.ts";
import { layoutFlowDays, stakeFlowTiles, windowView } from "../lib/hub/charts/stakeFlow.ts";
import { FUNDING_PHONE_TICKS, FUNDING_PHONE_W, fundingAnswer, fundingPoints, fundingSeries, fundingTable, fundingTicks, layoutFunding } from "../lib/hub/charts/funding.ts";
import { parseFunding } from "../lib/hub/hyperliquid.ts";
import { supplyTiles, supplyView } from "../lib/hub/charts/supply.ts";
import { bittensorDefinitions, FLOW_DEFINITIONS } from "../lib/hub/definitions.ts";
import { textWidth } from "../lib/hub/viz/marks.ts";
import { utcDay } from "../lib/hub/format.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const H = 3_600_000;
const D = 86_400_000;
const T = BigInt(1e9);

// ---------- I1: Stake flow's Root TAO leaves out the root gap days, as root's line does

const F90 = gz("bt-flow-90d-root-2026-12-14.json.gz");
const DAYS90 = F90.blocks;
const BLOCKS90 = DAYS90.map((d) => d.block);
const net90 = (days, f90) => ({ head: 9_722_045, d30: [], f30: [], f90, monthly: [], days });

test("I1 the 90D window of Dec 14 (block 9,072,000 to 9,720,000): Root TAO +195,082 τ, Sep 16's +168,020 τ left out", () => {
  // the raw archive reads: root's SubnetTAO at the first block, the day after the reconciliation and the last block
  const at = (b) => BigInt(DAYS90.find((d) => d.block === b).root);
  assert.equal(at(9_072_000), BigInt("5302686446089384"));
  assert.equal(at(9_079_200), BigInt("5470706458316996"));
  assert.equal(at(9_720_000), BigInt("5665788041019807"));
  assert.equal(BLOCKS90.length, 91);
  const w = flowWindow(BLOCKS90, DAYS90);
  assert.ok(w.complete);
  assert.equal(w.rootGaps, 1);
  const gapRao = at(9_079_200) - at(9_072_000);
  assert.equal(tao(gapRao).toFixed(2), "168020.01");
  assert.deepEqual(w.rootGapDays, [{ ts: DAYS90[1].ts, tao: tao(gapRao) }]);
  // first to last block was +363,101.59 τ; the gap day out, +195,081.58 τ, the sum of the line's 89 daily changes
  assert.equal(tao(at(9_720_000) - at(9_072_000)).toFixed(2), "363101.59");
  assert.equal(w.root.toFixed(2), "195081.58");
  assert.equal(w.root, tao(at(9_720_000) - at(9_079_200)));
  const line = w.days.filter((d) => d.root !== null);
  assert.equal(line.length, 89);
  assert.ok(Math.abs(line.reduce((s, d) => s + d.root, 0) - w.root) < 1e-6, "the tile is the line's days added up");
  // the panel: the tile, How naming the day left out with its τ
  const v = windowView("90D", net90(DAYS90, BLOCKS90), null, null);
  assert.equal(v.ok, true);
  const tile = stakeFlowTiles(v, 150, 0.75).find((t) => t.short === "Root TAO");
  assert.deepEqual([tile.label, tile.value, tile.unit, tile.tone], ["Root TAO 90D", "+195,082", "τ", "up"]);
  assert.equal(v.how.find((h) => h.term === "Root gaps").text, "1 day over 10,000 τ unbooked, left out: Sep 16 +168,020 τ");
  assert.equal(v.how.find((h) => h.term === "Window").text, "block 9,072,000 to 9,720,000, 90 days");
  assert.ok(!JSON.stringify(v).includes("n/a"));
});

test("I1 the 30D and 90D chart's tooltip on a root gap day names root's change as left out, never n/a", () => {
  const v = windowView("90D", net90(DAYS90, BLOCKS90), null, null);
  assert.equal(v.days[0].root, null, "root's line breaks on Sep 16");
  assert.equal(v.days[0].rootGap.toFixed(2), "168020.01");
  assert.ok(v.days.slice(1).every((d) => d.rootGap === undefined && d.root !== null));
  for (const w of [320, 390, 1000]) {
    const m = layoutFlowDays(v.days, w);
    assert.equal(m.hits.length, 90);
    for (const h of m.hits) assert.ok(!JSON.stringify(h.tip).includes("n/a"), `${w}: ${JSON.stringify(h.tip)}`);
    assert.deepEqual(m.hits[0].tip.rows[1], { a: "+168,020 τ", b: "Root gap, left out" }, "no key: no line there");
    assert.deepEqual(m.hits[1].tip.rows[1], { key: "cat1", a: `${v.days[1].root > 0 ? "+" : ""}${Math.round(v.days[1].root).toLocaleString("en-US")} τ`, b: "Root TAO" });
    assert.equal(m.hits[0].dots, undefined, "no dot where the line is not drawn");
  }
  // a day whose root pool was not read (no root row at either block) has no root row in its tooltip
  const noRoot = DAYS90.slice(0, 3).map((d, i) => (i === 2 ? { ...d, subnets: d.subnets.filter((r) => r[0] !== 0) } : d));
  const nv = flowWindow(noRoot.map((d) => d.block), noRoot);
  const nm = layoutFlowDays(nv.days, 1000);
  assert.equal(nm.hits[1].tip.rows.length, 1);
  assert.ok(!JSON.stringify(nm.hits).includes("n/a"));
});

test("I1 at the next day block (9,727,200) the window moves: Sep 16 leaves 90D, every day's change counts", () => {
  // the newest day block, read after Dec 15, 10:31 UTC: here the last block's values with root's pool 1,234.5 τ
  // higher, booked on neither counter (a day of root claims, under 10,000 τ: no gap)
  const last = DAYS90.at(-1);
  const next = {
    ...last,
    block: 9_727_200,
    ts: last.ts + 7_200 * 12_000,
    root: (BigInt(last.root) + BigInt(1_234_500_000_000)).toString(),
    subnets: last.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + BigInt(1_234_500_000_000)).toString()] : r)),
  };
  const days = [...DAYS90, next];
  const blocks = [...BLOCKS90.slice(1), 9_727_200];
  const v = windowView("90D", net90(days, blocks), null, null);
  assert.equal(v.ok, true);
  assert.equal(v.how.find((h) => h.term === "Window").text, "block 9,079,200 to 9,727,200, 90 days");
  assert.equal(v.how.find((h) => h.term === "Root gaps").text, "0 days over 10,000 τ unbooked");
  assert.equal(v.root, tao(BigInt(next.root) - BigInt(DAYS90[1].root)), "first to last block: no gap day in the window");
  assert.equal(v.root.toFixed(2), (195_081.58 + 1_234.5).toFixed(2));
  assert.ok(v.days.every((d) => d.root !== null && d.rootGap === undefined));
  // while 9,727,200 waits for the archive, the window a day earlier (Sep 16 in it, left out of the tile)
  const waiting = windowView("90D", net90(DAYS90, blocks), null, null);
  assert.equal(waiting.how.find((h) => h.term === "Newest day block").text, "9,727,200, not read yet");
  assert.equal(waiting.root.toFixed(2), "195081.58");
});

test("I1 two gap days are both left out and both named; a window that is not whole has no Root TAO", () => {
  // a second reconciliation: 20,000 τ onto root's pool at block 9,288,000 booked on neither counter
  const extra = BigInt(20_000) * T;
  const i0 = BLOCKS90.indexOf(9_288_000);
  const days = DAYS90.map((d, i) => (i < i0 ? d : { ...d, root: (BigInt(d.root) + extra).toString(), subnets: d.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + extra).toString()] : r)) }));
  const v = windowView("90D", net90(days, BLOCKS90), null, null);
  // that whole day is left out: its own change and the 20,000 τ
  const own = tao(BigInt(DAYS90[i0].root) - BigInt(DAYS90[i0 - 1].root));
  assert.ok(Math.abs(v.root - (195_081.582702811 - own)) < 1e-6, `${v.root}`);
  const pair = tao(BigInt(days[i0].root) - BigInt(days[i0 - 1].root));
  assert.ok(Math.abs(pair - (own + 20_000)) < 1e-6);
  assert.equal(
    v.how.find((h) => h.term === "Root gaps").text,
    `2 days over 10,000 τ unbooked, left out: Sep 16 +168,020 τ, ${utcDay(days[i0].ts)} +${Math.round(pair).toLocaleString("en-US")} τ`,
  );
  const holed = windowView("90D", net90(DAYS90.filter((d) => d.block !== 9_504_000), BLOCKS90), null, null);
  assert.equal(holed.root, null);
  assert.equal(stakeFlowTiles(holed, 150, 0.75).find((t) => t.short === "Root TAO").value, null);
});

test("I1 the footer's Root TAO line says the gap days are left out, in 244 characters at most", () => {
  const d = FLOW_DEFINITIONS.find((x) => x.term === "Root TAO");
  assert.ok(d.text.length <= 244, `${d.text.length}`);
  assert.match(d.text, /30D and 90D leave out a day whose unbooked growth passes 10,000 τ \(a root gap\)\.$/);
  assert.ok(!/[–—]/.test(d.text));
});

// ---------- I2 and I3: the TAO perp chart's date ticks on phones, and "so far" only for the read's own open day

const FUND = gz("hl-tao-funding-2026-12-14.json.gz");
const ROWS = parseFunding(FUND.pages);
/** The plot widths at 320, 360 and 390 px (a 390 px phone's plot is 324 px, ChartFigure DESIGN), and 430 px. */
const PHONES = [254, 294, 324, 364];

/** The date labels under a funding chart: the middle-anchored tick texts. */
const dateTicks = (m) => m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && n.a === "middle");

test("I2 TAO perp 7D on phones: at least 3 dates 2 days apart, none closer than 8 px, inside the plot, at every hour", () => {
  assert.equal(FUNDING_PHONE_TICKS, 5);
  // every hour of two days the newest row can fall on: every way the 7 days can sit against UTC midnight, on both
  // parities of timeTicks' 2 day step (ending at 00:00 on Dec 15, the 4th date sits at the plot's right edge)
  for (let h = 0; h < 48; h++) {
    const end = Date.UTC(2026, 11, 14, h);
    const rows = ROWS.slice(-168).map(([, rate], i) => [end - (167 - i) * H, rate]);
    const pts = fundingPoints(fundingSeries(rows, end + 13 * 60_000), "7D");
    for (const w of PHONES) {
      const m = layoutFunding(pts, w);
      const ticks = dateTicks(m);
      assert.ok(ticks.length >= 3, `${w} px, ending ${h}:00: ${ticks.map((t) => t.s).join(", ")}`);
      const days = ticks.map((t) => Date.parse(`${t.s}, 2026 00:00 UTC`) / D);
      for (let i = 1; i < ticks.length; i++) {
        assert.equal(days[i] - days[i - 1], 2, `an even run: ${ticks.map((t) => t.s).join(", ")}`);
        const gap = ticks[i].x - textWidth(ticks[i].s, 11) / 2 - (ticks[i - 1].x + textWidth(ticks[i - 1].s, 11) / 2);
        assert.ok(gap >= 8 - 0.1, `${w} px: ${gap} px between ${ticks[i - 1].s} and ${ticks[i].s}`);
      }
      const plotRight = Math.min(...m.nodes.filter((n) => n.t === "line" && n.c === "viz-ref").map((n) => n.x2));
      for (const t of ticks) assert.ok(t.x - textWidth(t.s, 11) / 2 >= 4 - 0.1 && t.x + textWidth(t.s, 11) / 2 <= plotRight + 0.1, `${t.s} inside the plot`);
    }
    // desktop as before: one date a day, the 7 midnights of any 168 hours
    for (const w of [760, 1000]) assert.equal(dateTicks(layoutFunding(pts, w)).length, 7, `${w} px, ending ${h}:00`);
  }
  // the Dec 14 read at 390 px (the server's phone render): Dec 9, 11 and 13; the same week ending at Dec 15, 00:00 UTC
  // (the orchestrator's read): four even days, where timeTicks with 3 fell to one tick a week, "Dec 10" alone
  const s = fundingSeries(ROWS, FUND.readAt);
  assert.deepEqual(dateTicks(layoutFunding(fundingPoints(s, "7D"), 324)).map((t) => t.s), ["Dec 9", "Dec 11", "Dec 13"]);
  const end15 = Date.UTC(2026, 11, 15);
  const at15 = ROWS.slice(-168).map(([, rate], i) => [end15 - (167 - i) * H, rate]);
  const p15 = fundingPoints(fundingSeries(at15, end15 + 2 * 60_000), "7D");
  assert.deepEqual(dateTicks(layoutFunding(p15, 324)).map((t) => t.s), ["Dec 9", "Dec 11", "Dec 13", "Dec 15"]);
  // a 320 px phone (254 px plot): Dec 15, pushed in from the right edge, would touch Dec 13; it is left out, the three
  // before it stay (the browser check of Dec 15 showed "Dec 10" alone here before)
  assert.deepEqual(dateTicks(layoutFunding(p15, 254)).map((t) => t.s), ["Dec 9", "Dec 11", "Dec 13"]);
  // and starting at 00:00 (ending at 23:00): Dec 9, pushed in from the left edge, is the one left out
  const end23 = Date.UTC(2026, 11, 15, 23);
  const p23 = fundingPoints(fundingSeries(ROWS.slice(-168).map(([, rate], i) => [end23 - (167 - i) * H, rate]), end23 + 2 * 60_000), "7D");
  assert.deepEqual(dateTicks(layoutFunding(p23, 254)).map((t) => t.s), ["Dec 11", "Dec 13", "Dec 15"]);
  assert.deepEqual(dateTicks(layoutFunding(p23, 324)).map((t) => t.s), ["Dec 9", "Dec 11", "Dec 13", "Dec 15"]);
  // desktop as before: one date a day
  assert.equal(dateTicks(layoutFunding(fundingPoints(s, "7D"), 1000)).length, 7);
  assert.equal(dateTicks(layoutFunding(fundingPoints(s, "7D"), 760)).length, 7);
});

/** The UTC day numbers of a daily chart's date ticks (each tick is one of its columns' days). */
const tickDays = (ticks, pts) => ticks.map((t) => pts.find((p) => utcDay(p.t) === t.s).t / D);

test("I2 and R3 TAO perp 30D on phones: 3 dates or more on every day of 2026, an even run, none closer than 8 px", () => {
  // fix round (R3): with 4 ticks at most, a 30 day axis holding 5 weekly days fell to two weeks a tick, 2 dates on 52
  // days of 2026 (the window ending Jan 8: "Dec 18, Jan 1"); with 5, weekly, 3 to 5 dates
  const last = ROWS.at(-1)[0];
  for (let d = 0; d < 365; d++) {
    const end = Date.UTC(2026, 0, 1 + d, 21);
    const s = fundingSeries(ROWS.map(([t, rate]) => [t - last + end, rate]), end + 13 * 60_000);
    const pts = fundingPoints(s, "30D");
    for (const w of PHONES) {
      const ticks = dateTicks(layoutFunding(pts, w));
      const at = `30D ${w} px, ending ${utcDay(end)}: ${ticks.map((t) => t.s).join(", ")}`;
      assert.ok(ticks.length >= 3, at);
      const days = tickDays(ticks, pts);
      for (let i = 1; i < ticks.length; i++) {
        assert.equal(days[i] - days[i - 1], days[1] - days[0], `an even run: ${at}`);
        const gap = ticks[i].x - textWidth(ticks[i].s, 11) / 2 - (ticks[i - 1].x + textWidth(ticks[i - 1].s, 11) / 2);
        assert.ok(gap >= 8 - 0.1, `${gap} px: ${at}`);
      }
    }
  }
  const end = Date.UTC(2026, 0, 8, 21);
  const jan8 = fundingPoints(fundingSeries(ROWS.map(([t, rate]) => [t - last + end, rate]), end + 13 * 60_000), "30D");
  assert.deepEqual(dateTicks(layoutFunding(jan8, 324)).map((t) => t.s), ["Dec 11", "Dec 18", "Dec 25", "Jan 1", "Jan 8"]);
  // 320 px: both end dates, pushed in from the plot's edges, are left out; the three weeks between stay
  assert.deepEqual(dateTicks(layoutFunding(jan8, 254)).map((t) => t.s), ["Dec 18", "Dec 25", "Jan 1"]);
});

test("I2 TAO perp 30D and 90D: phones 2 dates or more on 90D (its months), 4 or more from 600 px, none closer than 8 px", () => {
  for (let d = 0; d < 14; d++) {
    const end = Date.UTC(2026, 11, 14 - d, 21);
    const rows = ROWS.map(([t, rate]) => [t - d * D, rate]);
    const s = fundingSeries(rows, end + 13 * 60_000);
    for (const range of ["30D", "90D"]) {
      for (const w of [...PHONES, 760, 1000]) {
        const ticks = dateTicks(layoutFunding(fundingPoints(s, range), w));
        assert.ok(ticks.length >= (w < FUNDING_PHONE_W ? (range === "30D" ? 3 : 2) : 4), `${range} ${w} px: ${ticks.map((t) => t.s).join(", ")}`);
        for (let i = 1; i < ticks.length; i++) {
          const gap = ticks[i].x - textWidth(ticks[i].s, 11) / 2 - (ticks[i - 1].x + textWidth(ticks[i - 1].s, 11) / 2);
          assert.ok(gap >= 8 - 0.1, `${range} ${w} px: ${ticks[i - 1].s} ${ticks[i].s}`);
        }
      }
    }
  }
  // the read of Dec 14 on a 390 px phone: weekly 30D, 90D by month, as on the page
  const s = fundingSeries(ROWS, FUND.readAt);
  assert.deepEqual(dateTicks(layoutFunding(fundingPoints(s, "30D"), 324)).map((t) => t.s), ["Nov 19", "Nov 26", "Dec 3", "Dec 10"]);
  assert.deepEqual(dateTicks(layoutFunding(fundingPoints(s, "90D"), 324)).map((t) => t.s), ["Oct 2026", "Nov", "Dec"]);
});

test("R5 a middle date that does not fit takes a wider step for the whole axis, never a hole in the run", () => {
  // a 7 day axis on a 300 px plot whose Dec 13 sits 20 px right of Dec 11 (a made up x scale: the chart's is linear,
  // so only label widths and the plot's edges can make a middle date misfit there)
  const t0 = Date.UTC(2026, 11, 8, 13);
  const t1 = Date.UTC(2026, 11, 15, 12);
  const lin = (t) => 40 + ((t - t0) / (t1 - t0)) * 300;
  assert.deepEqual(fundingTicks(t0, t1, lin, 40, 340, 5).map((t) => t.s), ["Dec 9", "Dec 11", "Dec 13", "Dec 15"]);
  const squeezed = (t) => (t === Date.UTC(2026, 11, 13) ? lin(Date.UTC(2026, 11, 11)) + 20 : lin(t));
  // not "Dec 9, Dec 11, Dec 15": every 2 days has no room, so one tick a week (Thursdays, timeTicks)
  assert.deepEqual(fundingTicks(t0, t1, squeezed, 40, 340, 5).map((t) => t.s), ["Dec 10"]);
  // a 30 day axis whose Dec 3 sits 30 px right of Nov 26: every 2 weeks, not "Nov 19, Nov 26, Dec 10"
  const a0 = Date.UTC(2026, 10, 15);
  const a1 = Date.UTC(2026, 11, 14);
  const lin30 = (t) => 40 + ((t - a0) / (a1 - a0)) * 300;
  assert.deepEqual(fundingTicks(a0, a1, lin30, 40, 340, 5).map((t) => t.s), ["Nov 19", "Nov 26", "Dec 3", "Dec 10"]);
  const sq30 = (t) => (t === Date.UTC(2026, 11, 3) ? lin30(Date.UTC(2026, 10, 26)) + 30 : lin30(t));
  assert.deepEqual(fundingTicks(a0, a1, sq30, 40, 340, 5).map((t) => t.s), ["Nov 19", "Dec 3"]);
});

test("I3 a complete UTC day reads its plain date; only the read's own day with fewer than 24 hours paid reads so far", () => {
  const upTo = (iso) => ROWS.filter(([t]) => t <= Date.parse(iso));
  const name = (s, range) => layoutFunding(fundingPoints(s, range), 1000).hits.at(-1).tip.name;
  // read at 00:02 UTC on Dec 14 with all 24 of Dec 13's hours paid and none of Dec 14's yet (the Dec 15 00:02 case)
  const done = fundingSeries(upTo("2026-12-13T23:00:00Z"), Date.parse("2026-12-14T00:02:00Z"));
  assert.equal(done.hours.at(-1), 24);
  for (const range of ["30D", "90D"]) {
    const pts = fundingPoints(done, range);
    assert.ok(pts.every((p) => !p.today));
    assert.equal(name(done, range), "Dec 13");
    const table = fundingTable(pts, range);
    assert.equal(table.rows[0][0], "Dec 13");
    const all = JSON.stringify([table, fundingAnswer(pts, range), layoutFunding(pts, 1000).hits.map((h) => h.tip)]);
    assert.ok(!/so far|today/i.test(all), range);
  }
  // a day that is over but missed an hour (23 paid) still reads its plain date, its tooltip the hours it has
  const short = fundingSeries(upTo("2026-12-13T22:00:00Z"), Date.parse("2026-12-14T00:30:00Z"));
  assert.equal(name(short, "30D"), "Dec 13");
  assert.deepEqual(layoutFunding(fundingPoints(short, "30D"), 1000).hits.at(-1).tip.rows[1], { a: "Mean of 23 hours" });
  // the read's own day, open: "so far" with its hours (1 at 00:02, 22 on the fixture's read at 21:13)
  const open = fundingSeries(upTo("2026-12-14T00:00:00Z"), Date.parse("2026-12-14T00:02:00Z"));
  assert.equal(name(open, "30D"), "Dec 14, 1 h so far");
  assert.equal(fundingTable(fundingPoints(open, "90D"), "90D").rows[0][0], "Dec 14, 1 h so far");
  assert.equal(name(fundingSeries(ROWS, FUND.readAt), "90D"), "Dec 14, 22 h so far");
  // all 24 hours of the read's day paid (read at 23:30): over, the plain date
  const full = fundingSeries(upTo("2026-12-13T23:00:00Z"), Date.parse("2026-12-13T23:30:00Z"));
  assert.equal(name(full, "30D"), "Dec 13");
  // fix round (R4): the 90 day read, served apart, can be newer than the hourly one: rows to 00:00 UTC of Dec 14 with
  // the hourly read's time 23:40 of Dec 13; Dec 14 has 1 hour paid and is open ("so far"), Dec 13 (24 hours) is over
  const ahead = fundingSeries(upTo("2026-12-14T00:00:00Z"), Date.parse("2026-12-13T23:40:00Z"));
  for (const range of ["30D", "90D"]) {
    const pts = fundingPoints(ahead, range);
    assert.deepEqual([pts.at(-1).hours, pts.at(-1).today, pts.at(-2).hours, pts.at(-2).today], [1, true, 24, false], range);
    assert.equal(name(ahead, range), "Dec 14, 1 h so far");
    assert.deepEqual(fundingTable(pts, range).rows.slice(0, 2).map((r) => r[0]), ["Dec 14, 1 h so far", "Dec 13"]);
  }
  // ... and a newer row's day that is over (24 hours) still reads its plain date
  const aheadDone = fundingSeries(upTo("2026-12-13T23:00:00Z"), Date.parse("2026-12-12T23:40:00Z"));
  assert.equal(name(aheadDone, "30D"), "Dec 13");
  // the panel passes the hourly read's time
  assert.match(read("app/(swarm)/swarm/hub/_components/TaoPerpPanel.tsx"), /const series = perp\.funding\.ok \? fundingSeries\(rows, perp\.funding\.asOf\) : null;/);
});

// ---------- I4: Supply and halving's subs on one line on phones

test("I4 and R2 Supply: Inflation's sub has a phone form (3,600 τ a day under a 520 px body), the full one for screen readers", () => {
  const now = { block: 9_722_045, ts: Date.UTC(2026, 11, 14, 17, 20, 48), issuedTao: 11_830_008 };
  const tiles = supplyTiles(supplyView(null, now, 0.5));
  const infl = tiles.find((t) => t.label === "Yearly inflation");
  assert.equal(infl.sub, "3,600 τ minted a day");
  // fix round (R2): under 440 px of body it still wrapped from 440 to 460 (a three tile row's tile under 138 px wide,
  // windows 474 to 494 px wide); 520 leaves room, and four tiles in one row take it from 600 to 679 px of body
  assert.deepEqual(infl.subCompact, { text: "3,600 τ a day", under: 520 });
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const hide = "position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;";
  assert.ok(css.includes(`@container (max-width: 519px) {\n  .bt-supply .bt-v520 > .bt-vf { ${hide} }\n  .bt-supply .bt-v520 > .bt-vs { display: inline; }\n}`));
  assert.ok(css.includes(`@container (min-width: 600px) and (max-width: 679px) {\n  .bt-supply .tiles[data-n="4"] .bt-v520 > .bt-vf { ${hide} }\n  .bt-supply .tiles[data-n="4"] .bt-v520 > .bt-vs { display: inline; }\n}`));
  assert.match(css, /\.bt-supply \.tiles\[data-n="4"\] \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}\n@container \(max-width: 599px\)/, "four in one row from 600 px");
  assert.equal(supplyTiles(supplyView(null, now, 0)).find((t) => t.label === "Yearly inflation").subCompact, undefined);
  const live = read("app/(swarm)/swarm/hub/_components/charts/SupplyLive.tsx");
  assert.match(live, /sub: t\.sub === undefined \? undefined : phoneText\(t\.sub, t\.subCompact\)/);
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/StatTiles.tsx"), /sub\?: ReactNode;/);
});

// ---------- I5: the footer's Bittensor definitions in the panels' order

test("I5 the footer's Bittensor lines follow the panels top to bottom, each panel's lines together", () => {
  const sec = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  const tags = ["<TaoPanel ", "<DcaPanel ", "<TaoBtcPanel ", "<TaoPerpPanel ", "<SupplyPanel ", "<StakingPanel ", "<StakeFlowPanel ", "<SumPanel ", "<SubnetHeatmap ", 'id="screener"', "<EmissionPanel ", "<DeregPanel "];
  const at = tags.map((t) => sec.indexOf(t));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), "the page's panel order");
  // each panel's lines, in the page's order. Fix round (R1): the subnets track's three lines (B4, branch taohub-chain,
  // SUBNET_EXTRA_DEFINITIONS) are each listed at their own panel, taken when present: a merge that appends them after
  // Registration cost fails here, one that puts each after its panel's line passes with no change to this test
  const SUBNETS_TRACK = new Set(["Subnet vol 24h", "Subnet gainers, losers", "Cost 100 τ"]);
  const panels = [
    ["Source", "History", "Live"],
    ["TAO this month", "TAO record close", "50D and 200D avg"],
    ["TAO DCA", "DCA value", "Lump sum"],
    ["TAO/BTC", "Ratio change", "TAO/BTC 200D avg", "Correlation 30D", "Volatility 30D"],
    ["TAO perp source", "Funding", "Funding averages", "Resting rate", "TAO open interest", "Whales net"],
    ["TAO issued", "Next halving", "Yearly inflation", "Net issued 30D", "Market cap", "Supply line", "Recount", "Root mint", "Schedule", "Minted value"],
    ["Root yield", "After inflation", "Root gate", "Staked", "Hold half of root", "Emission by role"],
    ["Stake flow", "Chain flow", "Root TAO"],
    ["Sum of prices", "Subnet vol 24h"],
    ["Subnet heatmap", "Subnet gainers, losers"],
    ["Alpha price", "Liquidity", "Vol 24h", "Flow", "Vol/Cap", "τ or $", "Root Prop", "Cost 100 τ"],
    ["Emission share", "EMA"],
    ["Registration cost"],
  ];
  const terms = bittensorDefinitions().map((d) => d.term);
  assert.equal(new Set(terms).size, terms.length, "each term once");
  const panelOf = new Map(panels.flatMap((g, k) => g.map((t) => [t, k])));
  for (const t of terms) assert.ok(panelOf.has(t), `"${t}" is in no panel's group here: add it to its panel's lines, in the page's order`);
  const expected = panels.flat().filter((t) => !SUBNETS_TRACK.has(t) || terms.includes(t));
  for (let i = 0; i < terms.length; i++) {
    assert.equal(terms[i], expected[i], `line ${i + 1} is "${terms[i]}", "${expected[i]}" belongs there: each panel's lines after the panel's before it`);
  }
  assert.equal(terms.length, expected.length);
  // 47 lines, then Supply and halving's four (Dec 15, 2026: the steps, the schedule and the $ view)
  assert.equal(expected.length - [...SUBNETS_TRACK].filter((t) => terms.includes(t)).length, 51, "this branch's 51 lines");
  // was: TAO this month, TAO DCA, the screener's lines, Staking, Supply, Stake flow, TAO record close ..., TAO perp last
  assert.ok(terms.indexOf("TAO record close") < terms.indexOf("TAO DCA"));
  assert.ok(terms.indexOf("Whales net") < terms.indexOf("TAO issued"));
  assert.equal(terms.at(-1), "Registration cost");
});
