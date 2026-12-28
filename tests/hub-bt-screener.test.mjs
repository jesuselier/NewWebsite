// Subnet screener, hub v3 (BUILD-SPEC 7.9): the 1H, 4H and 1D changes from the archive (lib/hub/bittensorRecent.ts),
// the rows, sort and cells (lib/hub/bittensorScreener.ts). Fixture: the archive read of Dec 3, 2026 cut to 7 subnets,
// with the same blocks read again with plain JSON-RPC (one subnet per call, no app codecs) as `verified`.
import { KEPT_LOGOS } from "../lib/hub/subnetLogos.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathPoints, subpaths } from "./hub-path-points.mjs";
import {
  RANGE_MARGIN,
  RANGE_POINTS,
  RANGE_STEP,
  RECENT_SPANS,
  anchorGuess,
  anchorRefine,
  buildBlockPrices,
  buildRecent,
  closestAnchor,
  decodePrices,
  priceOf,
  rangeBlocks,
  rangeSeries,
  recentChanges,
} from "../lib/hub/bittensorRecent.ts";
import {
  SCR_COLUMNS,
  SPARK_H,
  SPARK_W,
  phoneColumn,
  SCR_DEFAULT_SORT,
  changeCell,
  firstSort,
  logoSrc,
  logoVersion,
  monogram,
  monogramSlot,
  monthPrices,
  nextSort,
  ranks,
  screenerItems,
  sortItems,
  weekSpark,
} from "../lib/hub/bittensorScreener.ts";

const fx = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-recent-2026-12-03.json", import.meta.url), "utf8"));
const recent = fx.recent;
const reg = new Map(fx.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
const pct = (x) => Math.round(x * 1e6) / 1e4; // percent at 4 decimals

test("recent: the anchors are 1 hour, 4 hours and 1 day before the archive head, to the second", () => {
  assert.deepEqual(recent.anchors.map((a) => a.key), ["h1", "h4", "d1"]);
  for (const s of RECENT_SPANS) {
    const a = recent.anchors.find((x) => x.key === s.key);
    assert.equal(recent.headTs - a.ts, s.ms, `${s.label} anchor block ${a.block}`);
  }
  // blocks are not exactly 12 s: 300 blocks for the hour, 1,200 for 4 hours, but 7,191 for the day (not 7,200)
  assert.deepEqual(recent.anchors.map((a) => recent.head - a.block), [300, 1200, 7191]);
});

test("recent: 1H and 1D match the plain JSON-RPC reads of the same blocks (SN51, SN53, SN64)", () => {
  const v = fx.verified;
  assert.equal(v.head.block, recent.head);
  assert.equal(v.head.ts, recent.headTs);
  assert.equal(v.h1.block, recent.anchors[0].block);
  assert.equal(v.d1.block, recent.anchors[2].block);
  for (const n of [51, 53, 64]) {
    assert.equal(priceOf(recent.prices, n), v.head.prices[n], `SN${n} head price`);
    const c = recentChanges(recent, n, reg.get(n));
    assert.equal(pct(c.h1), pct(v.head.prices[n] / v.h1.prices[n] - 1), `SN${n} 1H`);
    assert.equal(pct(c.d1), pct(v.head.prices[n] / v.d1.prices[n] - 1), `SN${n} 1D`);
  }
  // as printed: SN51 -0.0039% 1H and -1.61% 1D; SN53 +0.23% and -8.32%; SN64 -0.02% and -1.19%
  const c51 = recentChanges(recent, 51, reg.get(51));
  assert.equal(changeCell(c51.h1).text, "0.00%");
  assert.equal(changeCell(c51.h1).dir, "flat");
  assert.equal(changeCell(c51.d1).text, "-1.61%");
  assert.equal(changeCell(recentChanges(recent, 53, reg.get(53)).h1).text, "+0.23%");
  assert.equal(changeCell(recentChanges(recent, 53, reg.get(53)).d1).text, "-8.32%");
  assert.equal(changeCell(recentChanges(recent, 64, reg.get(64)).d1).text, "-1.19%");
});

test("recent: a subnet registered after an anchor reads new there; a failed anchor or a missing price reads n/a", () => {
  const h4 = recent.anchors.find((a) => a.key === "h4").block;
  const c = recentChanges(recent, 132, h4 + 1);
  assert.equal(c.d1, "new");
  assert.equal(c.h4, "new");
  assert.equal(typeof c.h1, "number");
  const noD1 = { ...recent, anchors: recent.anchors.map((a) => (a.key === "d1" ? { ...a, prices: null } : a)) };
  assert.equal(recentChanges(noD1, 51, reg.get(51)).d1, null);
  assert.equal(recentChanges(recent, 999, 0).h1, null, "a netuid the archive does not list");
  // registered after the head itself: no price now
  assert.equal(recentChanges(recent, 51, recent.head + 1).h1, "new");
});

test("recent: buildRecent keeps the head and drops an anchor whose time is far from its span", () => {
  const raw = {
    head: recent.head,
    specVersion: recent.specVersion,
    headTs: recent.headTs,
    headPrices: recent.prices.map(([netuid, p]) => ({ netuid, price: BigInt(Math.round(p * 1e9)) })),
    anchors: recent.anchors.map((a) => ({ key: a.key, block: a.block, ts: BigInt(a.ts), prices: a.prices.map(([netuid, p]) => ({ netuid, price: BigInt(Math.round(p * 1e9)) })) })),
  };
  const ok = buildRecent(raw);
  assert.equal(ok.asOf, recent.headTs);
  assert.deepEqual(ok.data.prices, recent.prices);
  assert.ok(ok.data.anchors.every((a) => a.prices !== null));
  // an anchor 3 hours before the head cannot stand for 1H
  const off = buildRecent({ ...raw, anchors: raw.anchors.map((a) => (a.key === "h1" ? { ...a, ts: recent.headTs - 3 * 3_600_000 } : a)) });
  assert.equal(off.data.anchors.find((a) => a.key === "h1").prices, null);
  assert.throws(() => buildRecent({ ...raw, headPrices: null }), /BadData|did not decode/);
  assert.throws(() => buildRecent({ ...raw, headTs: 0 }), /no head block or time/);
});

test("recent: prices decode from rao per alpha, root left out, a repeated or negative entry rejects the list", () => {
  assert.deepEqual(decodePrices([{ netuid: 0, price: 1_000_000_000n }, { netuid: 2, price: 5n }, { netuid: 1, price: 109_357_284n }]), [[1, 0.109357284], [2, 5e-9]]);
  assert.equal(decodePrices([{ netuid: 1, price: 1n }, { netuid: 1, price: 2n }]), null);
  assert.equal(decodePrices([{ netuid: 1, price: -1 }]), null);
  assert.equal(decodePrices([]), null);
  assert.equal(decodePrices("0x00"), null);
});

test("recent: anchor search, a 12 s guess then one correction by the measured block time", () => {
  // Dec 3, 2026: the last day took 7,191 blocks (12.015 s a block)
  const head = 9_644_316;
  const headTs = 1_796_335_968_000;
  const guess = anchorGuess(head, 86_400_000);
  assert.equal(guess, head - 7200);
  const guessTs = headTs - 7200 * 12_015;
  const better = anchorRefine(head, headTs, guess, guessTs, 86_400_000);
  assert.equal(better, head - 7191);
  assert.equal(anchorRefine(head, headTs, guess, headTs + 1, 86_400_000), guess, "an unusable time keeps the guess");
  const pick = closestAnchor([{ block: guess, ts: guessTs }, { block: better, ts: headTs - 86_400_000 }], headTs - 86_400_000);
  assert.equal(pick.block, better);
  assert.equal(closestAnchor([{ block: 1, ts: Number.NaN }], 0), null);
});

test("chart ranges: fixed blocks behind the head, the same for every request until the head crosses a step", () => {
  const head = 9_644_456;
  const d = rangeBlocks("1d", head);
  assert.equal(d.length, RANGE_POINTS["1d"]);
  assert.equal(d.at(-1), 9_644_100);
  assert.ok(head - d.at(-1) >= RANGE_MARGIN);
  assert.ok(d.every((b, i) => b % RANGE_STEP["1d"] === 0 && (i === 0 || b - d[i - 1] === 300)));
  assert.deepEqual(rangeBlocks("1d", head + 10), d);
  assert.equal(rangeBlocks("1d", head + 300).at(-1), 9_644_400);
  const w = rangeBlocks("1w", head);
  assert.equal(w.length, 29);
  assert.equal(w.at(-1) - w[0], 28 * 1800);
  assert.ok(w.every((b) => b % 1800 === 0));
  assert.deepEqual(rangeBlocks("1d", 100), []);
});

test("chart ranges: a series leaves out readings before the subnet's registration and blocks that did not load", () => {
  const at = (block, ts, list) => buildBlockPrices(block, BigInt(ts), list.map(([netuid, p]) => ({ netuid, price: BigInt(Math.round(p * 1e9)) })));
  const readings = [
    at(9_643_800, 1_796_329_776_000, [[64, 0.058401561]]),
    at(9_643_200, 1_796_322_576_001, [[64, 0.058396169]]),
    at(9_644_100, 1_796_333_376_000, [[64, 0.058402134], [51, 0.1094]]),
  ];
  const s = rangeSeries(readings, 64, 0);
  assert.deepEqual(s.blocks, [9_643_200, 9_643_800, 9_644_100]);
  assert.deepEqual(s.p, [0.058396169, 0.058401561, 0.058402134]);
  assert.deepEqual(rangeSeries(readings, 64, 9_643_500).blocks, [9_643_800, 9_644_100]);
  assert.deepEqual(rangeSeries(readings, 51, 0).p, [0.1094]);
  assert.throws(() => buildBlockPrices(1, 0n, []), /no time for block/);
});

const rows = fx.snapshot.subnets.map((s) => ({ ...s, emissionOn: true, started: true, ch7: 0.01, ch30: s.netuid === 132 ? "new" : -0.2 }));

test("screener rows: rank by market cap, the six changes, the identity's links, nothing invented", () => {
  const ids = { 51: { logo: "https://lium.io/web-app-manifest-512x512.png", web: "https://lium.io/", gh: "https://github.com/Datura-ai/lium-io" }, 4: { web: "https://targon.com/" } };
  const month = new Map([[51, [0.11, null, 0.1094]]]);
  const items = screenerItems({ rows, registeredAt: reg, recent, ids, month });
  const by = new Map(items.map((r) => [r.netuid, r]));
  assert.deepEqual(
    [...ranks(rows)].sort((a, b) => a[1] - b[1]).map(([n]) => n),
    [51, 64, 4, 8, 120, 53, 132],
  );
  const r51 = by.get(51);
  assert.equal(r51.rank, 1);
  assert.equal(r51.priceTao, 0.109367616, "the snapshot's price, exactly as read");
  // the logo is a version of its on-chain URL (the page's ?v=: a new logo on chain is a new image URL)
  assert.equal(r51.logo, logoVersion("https://lium.io/web-app-manifest-512x512.png"));
  assert.match(r51.logo, /^[0-9a-f]{8}$/);
  assert.equal(logoSrc(51, r51.logo), `/swarm/api/hub/logo/51?v=${r51.logo}`);
  assert.equal(r51.web, "https://lium.io/");
  assert.equal(r51.gh, "https://github.com/Datura-ai/lium-io");
  assert.deepEqual(r51.m, [110_000_000, null, 109_400_000], "rao per alpha, whole numbers");
  assert.deepEqual(monthPrices(r51.m), [0.11, null, 0.1094]);
  assert.equal(monthPrices([Math.round(0.058396169 * 1e9)])[0], 0.058396169, "exact round trip");
  // a change measures the row's own price (the snapshot's, the price the row shows) against the anchor's: the price
  // column and its changes never come from two different blocks
  assert.equal(pct(r51.d1), pct(0.109367616 / fx.verified.d1.prices[51] - 1));
  assert.notEqual(pct(r51.d1), pct(fx.verified.head.prices[51] / fx.verified.d1.prices[51] - 1), "not the archive head's price");
  assert.equal(r51.w1, 0.01);
  assert.equal(r51.m1, -0.2);
  // a website and no logo on chain: the route tries the website's icon (Dec 16, 2026), versioned by the website
  assert.equal(by.get(4).logo, logoVersion("https://targon.com/"));
  assert.notEqual(by.get(4).logo, r51.logo);
  assert.equal(by.get(4).gh, undefined);
  assert.equal(by.get(132).m1, "new");
  assert.equal(by.get(8).m, undefined);
  // Liquidity: the pool's TAO exactly as read (the chain's tao_in; SN51's on Dec 3), null when it is not a number
  const pool = (poolTao) => screenerItems({ rows: [{ ...rows[0], poolTao }], registeredAt: null, recent: null, ids: null, month: null })[0].poolTao;
  assert.equal(pool(185_211.100209164), 185_211.100209164);
  assert.equal(pool(Number.NaN), null);
  assert.equal(pool(undefined), null);
  // every source missing: changes n/a, no logo but our own copy, no links, the snapshot's own values stay
  const bare = screenerItems({ rows: fx.snapshot.subnets.map((s) => ({ ...s, emissionOn: true, started: true })), registeredAt: null, recent: null, ids: null, month: null });
  for (const r of bare) {
    assert.deepEqual([r.h1, r.h4, r.d1, r.w1, r.m1], [null, null, null, null, null]);
    assert.equal(r.logo, KEPT_LOGOS.has(r.netuid) ? logoVersion(`kept:${r.netuid}`) : null, "our own copy, or none");
    assert.equal(r.web, undefined);
  }
  assert.equal(bare.find((r) => r.netuid === 51).marketCapTao, 715799.8742884719);
});

test("screener sort: market cap high to low first; every column both ways; n/a and new last both ways", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  assert.deepEqual(SCR_DEFAULT_SORT, { key: "marketCapTao", dir: "desc" });
  assert.deepEqual(sortItems(items, "marketCapTao", "desc").map((r) => r.netuid), [51, 64, 4, 8, 120, 53, 132]);
  assert.deepEqual(sortItems(items, "rank", "asc").map((r) => r.netuid), [51, 64, 4, 8, 120, 53, 132]);
  for (const c of SCR_COLUMNS) {
    for (const dir of ["asc", "desc"]) {
      const out = sortItems(items, c.key, dir);
      assert.equal(out.length, items.length);
      const vals = out.map((r) => r[c.key]).filter((v) => typeof v === "number");
      const sorted = [...vals].sort((a, b) => (dir === "asc" ? a - b : b - a));
      assert.deepEqual(vals, sorted, `${c.key} ${dir}`);
    }
  }
  // 1M: SN132 is "new" and sorts last both ways
  assert.equal(sortItems(items, "m1", "asc").at(-1).netuid, 132);
  assert.equal(sortItems(items, "m1", "desc").at(-1).netuid, 132);
  // a column whose source is too old sorts as all missing: netuid order
  assert.deepEqual(sortItems(items, "h1", "desc", ["h1", "h4", "d1"]).map((r) => r.netuid), [4, 8, 51, 53, 64, 120, 132]);
  // 1D high to low on Dec 3, each from its row's own (snapshot) price: SN132 first ... SN53 last
  const d1 = sortItems(items, "d1", "desc").map((r) => r.netuid);
  assert.deepEqual(d1, [132, 4, 120, 8, 51, 64, 53]);
});

test("screener controls: a header press flips its own column, another column starts in its first direction", () => {
  assert.deepEqual(nextSort(SCR_DEFAULT_SORT, "marketCapTao"), { key: "marketCapTao", dir: "asc" });
  assert.deepEqual(nextSort(SCR_DEFAULT_SORT, "h1"), { key: "h1", dir: "desc" });
  assert.deepEqual(nextSort(SCR_DEFAULT_SORT, "rank"), { key: "rank", dir: "asc" });
  assert.deepEqual(firstSort("rank"), { key: "rank", dir: "asc" });
  assert.deepEqual(firstSort("emissionShare"), { key: "emissionShare", dir: "desc" });
  // short one-line headers, tau for TAO; the fifteen sort columns in the reference screener's order (Last 7 days
  // follows, unsorted): ... 1M, market cap, Vol (24h), Flow 1D (Dec 14, 2026), Vol/Cap, Liquidity, Root Prop
  assert.deepEqual(SCR_COLUMNS.map((c) => c.label), [
    "Cap #",
    "Subnet",
    "Emission",
    "Price τ",
    "1H",
    "4H",
    "1D",
    "1W",
    "1M",
    "MCap τ",
    "Vol 24h τ",
    "Flow 1D τ",
    "Vol/Cap",
    "Liquidity τ",
    "Root Prop",
  ]);
  assert.deepEqual(firstSort("poolTao"), { key: "poolTao", dir: "desc" });
  for (const k of ["vol24h", "flow1d", "volCap", "rootProp"]) assert.deepEqual(firstSort(k), { key: k, dir: "desc" });
  // a phone shows one number column after Price: the sorted one when it is a change, emission, volume, flow, Vol/Cap,
  // liquidity or Root Prop, else 1D (so the default market cap view shows a gain column, not market cap)
  assert.deepEqual(
    ["rank", "netuid", "priceTao", "marketCapTao", "h1", "m1", "emissionShare", "poolTao", "vol24h", "flow1d", "volCap", "rootProp"].map((k) => phoneColumn(k)),
    ["d1", "d1", "d1", "d1", "h1", "m1", "emissionShare", "poolTao", "vol24h", "flow1d", "volCap", "rootProp"],
  );
  assert.equal(phoneColumn(SCR_DEFAULT_SORT.key), "d1");
  // a hidden column is never the phone's one number (1D instead)
  assert.equal(phoneColumn("h1", ["h1"]), "d1");
  assert.equal(phoneColumn("flow1d", ["flow1d"]), "d1");
});

test("screener cells: sign and colour, 0.00% muted without a sign, new and n/a", () => {
  assert.deepEqual(changeCell(0.012249), { text: "+1.22%", dir: "up" });
  assert.deepEqual(changeCell(-0.0832), { text: "-8.32%", dir: "down" });
  assert.deepEqual(changeCell(-0.00004), { text: "0.00%", dir: "flat" });
  assert.deepEqual(changeCell(0), { text: "0.00%", dir: "flat" });
  assert.deepEqual(changeCell("new"), { text: "new", dir: "new" });
  assert.deepEqual(changeCell(null), { text: "n/a", dir: "na" });
  assert.deepEqual(changeCell(Number.NaN), { text: "n/a", dir: "na" });
  assert.equal(changeCell(12.3456).text, "+1,235%");
});

test("monogram: first letter or digit of the name, upper case, one of six colours by netuid", () => {
  assert.equal(monogram("lium.io"), "L");
  assert.equal(monogram("  0xmarkets"), "0");
  assert.equal(monogram("ταο"), "Τ");
  assert.equal(monogram(""), "S");
  assert.deepEqual([1, 6, 7, 12, 132].map(monogramSlot), [2, 1, 2, 1, 1]);
  assert.ok([...Array(200).keys()].every((n) => monogramSlot(n) >= 1 && monogramSlot(n) <= 6));
});

test("Last 7 days: from the 1W block to now on the 30-day frame, x by time, in the 1W cell's colour", () => {
  const DAY = 86_400_000;
  // a frame like the history's: daily samples, the 1W block (index 3, between two daily samples), the head, the live point
  const t = [0, DAY, 2 * DAY, 2.5 * DAY, 3 * DAY, 9 * DAY, 9.5 * DAY, 9.5 * DAY + 300_000];
  const up = [5, 5, 5, 100, 110, 90, 120, 130];
  const s = weekSpark(up, t, 3, 0.3);
  assert.equal(s.dir, "up", "130 vs 100 at the 1W block: 1W +30.00%");
  const pts = pathPoints(s.d);
  assert.equal(pts.length, 5, "the 1W block, two daily samples, the head and now: nothing before the window");
  assert.equal(pts[0][0], 0);
  assert.equal(pts.at(-1)[0], SPARK_W);
  // x by time: the 3 DAY sample sits 0.5 / 7.0 of the way across (not 1 / 4 by index)
  assert.equal(pts[1][0], Math.round(((0.5 * DAY) / (7 * DAY + 300_000)) * SPARK_W * 10) / 10);
  // y: the highest price at the top, the lowest at the bottom, 1.5 px clear of the edges
  assert.equal(Math.min(...pts.map((p) => p[1])), 1.5);
  assert.equal(Math.max(...pts.map((p) => p[1])), SPARK_H - 1.5);
  assert.equal(pts.at(-1)[1], 1.5, "now is the highest");
  assert.equal(pts[2][1], SPARK_H - 1.5, "90 is the lowest");
  // the 1W cell's direction at its precision: down, and flat under 0.005%
  assert.equal(weekSpark([1, 1, 1, 100, 1, 1, 1, 99], t, 3, -0.01).dir, "down");
  assert.equal(weekSpark([1, 1, 1, 100000, 1, 1, 1, 100004], t, 3, 0.00004).dir, "flat");
  // a missing reading breaks the line (never interpolated)
  assert.equal(subpaths(weekSpark([5, 5, 5, 100, null, 90, 120, 130], t, 3, 0.3).d), 2);
  // one equal price all week: a level line through the middle, muted
  const level = weekSpark([1, 1, 1, 7, 7, 7, 7, 7], t, 3, 0);
  assert.equal(level.dir, "flat");
  assert.ok(pathPoints(level.d).every((p) => p[1] === SPARK_H / 2));
  // no 1W block on the frame: the point closest to 7 days before now (index 3 here)
  assert.equal(weekSpark(up, t, null, 0.3).d, s.d);
  // nothing to draw: fewer than two readings in the window, no history, a frame that does not match
  assert.equal(weekSpark([5, 5, 5, null, null, null, null, 130], t, 3, 0.3), null);
  assert.equal(weekSpark(undefined, t, 3, 0.3), null);
  assert.equal(weekSpark(up, null, 3, 0.3), null);
  assert.equal(weekSpark(up.slice(1), t, 3, 0.3), null);
});

test("Last 7 days: only beside a 1W number; the 1W cell's \"new\" or n/a otherwise, never a line of other readings", () => {
  const DAY = 86_400_000;
  const t = [0, DAY, 2 * DAY, 2.5 * DAY, 3 * DAY, 9 * DAY, 9.5 * DAY, 9.5 * DAY + 300_000];
  // registered inside the week (1W "new"): the cell says "new" like 1W, even with readings to draw (a subnet registered
  // hours ago has two readings 48 minutes apart: a sliver at the cell's right edge)
  assert.equal(weekSpark([null, null, null, null, null, 90, 120, 130], t, 3, "new"), "new");
  assert.equal(weekSpark([null, null, null, null, null, null, 120, 130], t, 3, "new"), "new");
  assert.equal(weekSpark(undefined, t, 3, "new"), "new");
  // 1W n/a (no reading at the 1W block, no snapshot price, no 1W block): n/a, though later readings could make a line
  assert.equal(weekSpark([5, 5, 5, null, 110, 90, 120, 130], t, 3, null), null);
  assert.equal(weekSpark([5, 5, 5, 100, 110, 90, 120, 130], t, null, null), null);
  assert.equal(weekSpark([5, 5, 5, 100, 110, 90, 120, 130], t, 3, undefined), null);
  assert.equal(weekSpark([5, 5, 5, 100, 110, 90, 120, 130], t, 3, Number.NaN), null);
});

test("Last 7 days: the line's colour is the 1W cell's direction (changeCell), and its ends are the 1W readings", () => {
  const t = [0, 1, 2, 3, 4].map((d) => d * 1.75 * 86_400_000);
  // SN51's price on Dec 3 (0.109367616 TAO, in rao) against made-up 1W readings around it
  for (const then of [109_000_000, 109_367_616, 109_367_000, 109_400_000, 120_000_000]) {
    const m = [110_000_000, then, 108_500_000, 109_100_000, 109_367_616];
    const w1 = 109_367_616 / then - 1;
    const s = weekSpark(m, t, 1, w1);
    assert.equal(s.dir, changeCell(w1).dir, `1W reading ${then}`);
    const pts = pathPoints(s.d);
    assert.equal(pts[0][0], 0, "starts at the 1W block");
    assert.equal(pts.at(-1)[0], SPARK_W, "ends now");
    assert.ok(s.d.length < 120, "a short path: it is in the HTML once per row");
  }
});
