// Subnet screener, hub v3 (BUILD-SPEC 7.9): the 1H, 4H and 1D changes from the archive (lib/hub/bittensorRecent.ts),
// the rows, sort and cells (lib/hub/bittensorScreener.ts). Fixture: the archive read of Dec 3, 2026 cut to 7 subnets,
// with the same blocks read again with plain JSON-RPC (one subnet per call, no app codecs) as `verified`.
import { KEPT_LOGOS } from "../lib/hub/subnetLogos.ts";
import { unpackShape, weekShape } from "../lib/hub/subnetCandles.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RECENT_SPANS,
  anchorGuess,
  anchorRefine,
  buildBlockPrices,
  buildRecent,
  closestAnchor,
  decodePrices,
  priceOf,
  recentChanges,
} from "../lib/hub/bittensorRecent.ts";
import {
  SCR_COLUMNS,
  phoneColumn,
  SCR_DEFAULT_SORT,
  changeCell,
  firstSort,
  logoSrc,
  logoVersion,
  monogram,
  monogramSlot,
  nextSort,
  ranks,
  screenerItems,
  sortItems,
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

test("a block's prices need its time", () => {
  assert.throws(() => buildBlockPrices(1, 0n, []), /no time for block/);
});

const rows = fx.snapshot.subnets.map((s) => ({ ...s, emissionOn: true, started: true, ch7: 0.01, ch30: s.netuid === 132 ? "new" : -0.2 }));

test("screener rows: rank by market cap, the six changes, the identity's links, nothing invented", () => {
  const ids = { 51: { logo: "https://lium.io/web-app-manifest-512x512.png", web: "https://lium.io/", gh: "https://github.com/Datura-ai/lium-io" }, 4: { web: "https://targon.com/" } };
  // the week in candles (subnetCandles.ts weekShape), as made: "" (too few readings) draws nothing
  const shapes = new Map([[51, "AzAz"], [4, ""]]);
  const items = screenerItems({ rows, registeredAt: reg, recent, ids, shapes });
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
  assert.equal(r51.k, "AzAz");
  assert.equal(by.get(4).k, undefined);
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
  assert.equal(by.get(8).k, undefined);
  // Liquidity: the pool's TAO exactly as read (the chain's tao_in; SN51's on Dec 3), null when it is not a number
  const pool = (poolTao) => screenerItems({ rows: [{ ...rows[0], poolTao }], registeredAt: null, recent: null, ids: null, shapes: null })[0].poolTao;
  assert.equal(pool(185_211.100209164), 185_211.100209164);
  assert.equal(pool(Number.NaN), null);
  assert.equal(pool(undefined), null);
  // every source missing: changes n/a, no logo but our own copy, no links, the snapshot's own values stay
  const bare = screenerItems({ rows: fx.snapshot.subnets.map((s) => ({ ...s, emissionOn: true, started: true })), registeredAt: null, recent: null, ids: null, shapes: null });
  for (const r of bare) {
    assert.deepEqual([r.h1, r.h4, r.d1, r.w1, r.m1], [null, null, null, null, null]);
    assert.equal(r.logo, KEPT_LOGOS.has(r.netuid) ? logoVersion(`kept:${r.netuid}`) : null, "our own copy, or none");
    assert.equal(r.web, undefined);
  }
  assert.equal(bare.find((r) => r.netuid === 51).marketCapTao, 715799.8742884719);
});

test("screener sort: market cap high to low first; every column both ways; n/a and new last both ways", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, shapes: null });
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

test("Last 7 days in candlesticks (Jesus, Dec 28, 2026: \"The charts on subnet screener should be candlesticks not base lines\"): one for every 12 hours, the open one last, drawn for the rows on screen", () => {
  const H = 3_600_000, now = Date.UTC(2026, 11, 28, 15), step = 12 * H;
  // a price every hour for eight days, rising, with a dip in the third half day of the window
  const first = Math.floor(now / step) * step - 13 * step;
  const pts = Array.from({ length: 8 * 24 }, (_, i) => now - (8 * 24 - 1 - i) * H).map((at, i) => [at, at >= first + 2 * step && at < first + 3 * step ? 0.5 : 1 + i / 100]);
  const c = unpackShape(weekShape(pts, now));
  assert.equal(c.length, 14);
  assert.ok(c.every((x) => x && x[1] >= Math.max(x[0], x[3]) && x[2] <= Math.min(x[0], x[3])), "open, high, low, close");
  assert.equal(c[2][2], 0, "the dip is the week's low");
  assert.equal(c[13][1], 63, "now is the week's high");
  assert.equal(weekShape(pts.slice(-3), now), "", "too few readings: nothing to draw, never a made-up candle");
  // the screener reads the subnet pages' own readings and sends each row its candles packed (56 characters)
  assert.ok(weekShape(pts, now).length === 56);
  const HUB = "app/(swarm)/swarm/hub/_components/";
  const src = (f) => readFileSync(new URL(`../${HUB}${f}`, import.meta.url), "utf8");
  assert.match(src("screenerData.ts"), /weekShape\(book\.points\(r\.netuid\), book\.at\)/);
  assert.match(src("ScreenerTable.tsx"), /import Shape from "\.\.\/\.\.\/subnets\/_components\/Shape";/);
  assert.ok(!/<polyline|linePath|weekSpark/.test(src("ScreenerTable.tsx")), "no base line left");
  // the open row: the subnet pages' own chart, asked for once when it opens
  assert.match(src("SubnetDetail.tsx"), /import CandleView from "\.\.\/\.\.\/subnets\/_components\/CandleView";/);
  assert.match(src("SubnetDetail.tsx"), /const data = useChart\(n\);/);
});

test("two subnets side by side on top of the screener (Jesus, Dec 28, 2026: \"people should be able to have that awesome comparison\")", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/CompareBar.tsx", import.meta.url), "utf8");
  // the two largest first, never the same one twice, a plain link to their comparison
  assert.match(src, /useState\(\(\) => top\(1\)\);\s*const \[b, setB\] = useState\(\(\) => top\(2\)\);/);
  assert.match(src, /not=\{other\.n\}/);
  assert.match(src, /<a className="cmp-go" href=\{`\$\{base\}\/\$\{a\.n\}-vs-\$\{b\.n\}`\}/);
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/parts.css", import.meta.url), "utf8");
  assert.match(css, /\.cmp a \{[^}]*height: 44px;/, "a 44 px target");
});
