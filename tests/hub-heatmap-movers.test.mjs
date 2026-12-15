// The crypto heatmap's volume floor (lib/hub/charts/heatmap.ts MOVER_MIN_VOL_USD): the Top mover tile and the Gainers
// and Losers 24H lists count only perps with $10M or more of 24H volume, in both size views. On real reads where a thin
// perp tops the unfiltered list: Hyperliquid's metaAndAssetCtxs of Dec 4, 2026, 05:28 UTC (STABLE +32.92% on $1.9M)
// and of Dec 14, 2026, 01:12 UTC (TNSR -26.28% on $1.1M), through parseMarks and marketCoins as the page reads them.
// Then the lists at live mids (lib/hub/live.ts liveMarketCoins): numbers move, the order does not, and a row whose
// change crosses zero leaves its list.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import { liveMarketCoins } from "../lib/hub/live.ts";
import { MARKET_DEFINITIONS } from "../lib/hub/definitions.ts";
import {
  MOVER_FLOOR,
  MOVER_MIN_VOL_USD,
  MOVER_ROWS,
  TOP_MOVER_MIN_TAO,
  heatSummary,
  marketAnswer,
  marketStats,
  moverLists,
  moverPool,
  moverRows,
  SUBNET_MOVER_FLOOR,
  subnetMoverLists,
  subnetMoverRows,
} from "../lib/hub/charts/heatmap.ts";
import { sortItems } from "../lib/hub/bittensorScreener.ts";
import { compact, signedPct } from "../lib/hub/format.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const read = (name) => marketCoins(parseMarks(JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"))).coins);
const DEC4 = read("hl-meta-ctxs-2026-12-04.json.gz");
const DEC14 = read("hl-meta-ctxs-2026-12-14.json.gz");
const coin = (coins, name) => coins.find((c) => c.coin === name);
/** The largest move with no floor, as the tile picked it before Dec 14, 2026. */
const unfiltered = (coins) => heatSummary(coins.map((c) => ({ key: c.coin, size: c.vol, change: c.ch24h }))).top;

test("the floor: $10M of 24H volume, next to the subnet heatmap's own", () => {
  assert.equal(MOVER_MIN_VOL_USD, 10_000_000);
  assert.equal(MOVER_FLOOR, "$10M");
  assert.equal(MOVER_ROWS, 5);
  assert.equal(TOP_MOVER_MIN_TAO, 10_000);
  // at or above: exactly $10M counts, a cent less does not; a perp with no change is in no list
  const at = { coin: "A", vol: 10_000_000, ch24h: 0.1 };
  const under = { coin: "B", vol: 9_999_999.99, ch24h: 0.5 };
  const none = { coin: "C", vol: 50_000_000, ch24h: Number.NaN };
  assert.deepEqual(moverPool([at, under, none]).map((c) => c.coin), ["A"]);
});

test("Dec 4, 05:28 UTC: STABLE's +32.92% on $1.9M topped every perp; the tile reads STRK +30.78% on $109M in both size views", () => {
  assert.equal(DEC4.length, 179);
  const thin = unfiltered(DEC4);
  assert.deepEqual(thin, { key: "STABLE", change: 0.329226771794642 });
  assert.ok(coin(DEC4, "STABLE").vol < 2_000_000, "STABLE traded $1.9M");
  for (const by of ["vol", "oi"]) {
    const st = marketStats(DEC4, by);
    assert.deepEqual(st.top, { coin: "STRK", change: 0.3077858880778588 }, by);
    assert.equal(st.pool, 24, by);
  }
  assert.ok(coin(DEC4, "STRK").vol >= MOVER_MIN_VOL_USD);
  assert.equal(DEC4.filter((c) => c.vol < 1_000_000).length, 98);
  assert.match(marketAnswer(DEC4, "oi"), /largest move of a perp with \$10M or more 24 hour volume STRK \+30\.78%\.$/);
});

test("Dec 14, 01:12 UTC: TNSR's -26.28% on $1.1M topped every perp; the tile reads HYPE +3.21%, and an open interest floor would not have done it", () => {
  assert.equal(DEC14.length, 179);
  assert.deepEqual(unfiltered(DEC14), { key: "TNSR", change: -0.2628236443575964 });
  assert.ok(coin(DEC14, "TNSR").vol < 1_200_000);
  for (const by of ["vol", "oi"]) {
    const st = marketStats(DEC14, by);
    assert.deepEqual(st.top, { coin: "HYPE", change: 0.0321432178567822 }, by);
    assert.equal(st.pool, 8, by);
  }
  // the tiles' size as the floor (heatSummary's minSize in the OI view) would have let MON through: -5.04% on $5.6M of
  // volume, $18.4M of open interest
  const oiFloor = heatSummary(DEC14.map((c) => ({ key: c.coin, size: c.oi, change: c.ch24h })), MOVER_MIN_VOL_USD).top;
  assert.equal(oiFloor.key, "MON");
  assert.ok(coin(DEC14, "MON").vol < MOVER_MIN_VOL_USD && coin(DEC14, "MON").oi >= MOVER_MIN_VOL_USD);
  assert.equal(DEC14.filter((c) => c.vol < 1_000_000).length, 130);
});

test("Gainers and Losers 24H: the 5 largest rises and falls at the floor, each on its own side only", () => {
  const d4 = moverLists(DEC4);
  assert.deepEqual(d4, { up: ["STRK", "ALGO", "ZEC", "TRUMP", "NEAR"], down: ["BTC", "XMR", "BNB", "LIT", "XRP"] });
  assert.deepEqual(moverRows(d4.up, DEC4, "up"), [
    { coin: "STRK", change: "+30.78%", dir: "up", vol: "109M" },
    { coin: "ALGO", change: "+22.78%", dir: "up", vol: "15.9M" },
    { coin: "ZEC", change: "+20.68%", dir: "up", vol: "1.42B" },
    { coin: "TRUMP", change: "+6.05%", dir: "up", vol: "36.0M" },
    { coin: "NEAR", change: "+4.80%", dir: "up", vol: "278M" },
  ]);
  assert.deepEqual(moverRows(d4.down, DEC4, "down"), [
    { coin: "BTC", change: "-10.12%", dir: "down", vol: "17.3B" },
    { coin: "XMR", change: "-9.04%", dir: "down", vol: "63.3M" },
    { coin: "BNB", change: "-7.34%", dir: "down", vol: "23.8M" },
    { coin: "LIT", change: "-7.02%", dir: "down", vol: "44.0M" },
    { coin: "XRP", change: "-6.76%", dir: "down", vol: "103M" },
  ]);
  // the thin movers of that read are in neither list: STABLE +32.92% ($1.9M), MEME -22.91% ($6.2M), USELESS -18.74%
  for (const thin of ["STABLE", "MEME", "USELESS", "CASHCAT", "WLFI"]) {
    assert.ok(![...d4.up, ...d4.down].includes(thin), thin);
    assert.ok(coin(DEC4, thin).vol < MOVER_MIN_VOL_USD, thin);
  }
  // a quiet Sunday night: 8 perps at the floor, 6 up and 2 down, so Losers has 2 rows and no riser fills it; SOL's +0.03%
  // is the sixth rise, below the 5 rows
  const d14 = moverLists(DEC14);
  assert.deepEqual(d14, { up: ["HYPE", "XMR", "XRP", "ETH", "NEAR"], down: ["ZEC", "BTC"] });
  assert.deepEqual(moverRows(d14.down, DEC14, "down"), [
    { coin: "ZEC", change: "-0.60%", dir: "down", vol: "66.8M" },
    { coin: "BTC", change: "-0.51%", dir: "down", vol: "1.98B" },
  ]);
  assert.equal(moverRows(d14.up, DEC14, "up").at(-1).change, "+0.10%");
  assert.ok(coin(DEC14, "SOL").ch24h > 0 && coin(DEC14, "SOL").vol >= MOVER_MIN_VOL_USD);
  // every row on its own side, every member at the floor, on both reads
  for (const [coins, l] of [
    [DEC4, d4],
    [DEC14, d14],
  ]) {
    for (const c of l.up) assert.ok(coin(coins, c).ch24h > 0 && coin(coins, c).vol >= MOVER_MIN_VOL_USD, c);
    for (const c of l.down) assert.ok(coin(coins, c).ch24h < 0 && coin(coins, c).vol >= MOVER_MIN_VOL_USD, c);
    assert.ok(l.up.length <= MOVER_ROWS && l.down.length <= MOVER_ROWS);
  }
  // a change that reads 0.00% is on neither side; ties go to the larger volume; nothing at the floor, no lists, no tile
  const flat = [
    { coin: "F", vol: 2e7, ch24h: 0.00004, price: 1, prev: 1, oi: 1 },
    { coin: "S", vol: 2e7, ch24h: 0.02, price: 1, prev: 1, oi: 1 },
    { coin: "T", vol: 3e7, ch24h: 0.02, price: 1, prev: 1, oi: 1 },
  ];
  assert.deepEqual(moverLists(flat), { up: ["T", "S"], down: [] });
  const thinOnly = DEC4.filter((c) => c.vol < MOVER_MIN_VOL_USD);
  assert.deepEqual(moverLists(thinOnly), { up: [], down: [] });
  assert.equal(marketStats(thinOnly).top, null);
});

test("the lists at live mids: the numbers move, the order is the refresh's, a row whose change crosses zero leaves", () => {
  const AT = Date.UTC(2026, 11, 14, 1, 12, 1);
  const order = moverLists(DEC14);
  const mid = (name, ch) => coin(DEC14, name).prev * (1 + ch);
  const hl = {
    t: AT + 5_000,
    mids: new Map([
      ["ETH", mid("ETH", 0.05)], // now the largest rise: it moves, but keeps its row (4th) until the refresh
      ["NEAR", mid("NEAR", -0.004)], // turned down: it leaves Gainers, and joins Losers only at the refresh
      ["XRP", mid("XRP", 0.00004)], // reads 0.00%: on neither side
      ["BTC", mid("BTC", 0.01)], // turned up: it leaves Losers
      ["ZEC", mid("ZEC", -0.031)],
    ]),
  };
  const live = liveMarketCoins(DEC14, AT, hl);
  assert.deepEqual(
    moverRows(order.up, live, "up").map((r) => [r.coin, r.change]),
    [
      ["HYPE", "+3.21%"],
      ["XMR", "+2.24%"],
      ["ETH", "+5.00%"],
    ],
  );
  assert.deepEqual(moverRows(order.down, live, "down").map((r) => [r.coin, r.change, r.vol]), [["ZEC", "-3.10%", "66.8M"]]);
  // the next refresh orders them again from the prices then on screen
  assert.deepEqual(moverLists(live), { up: ["ETH", "HYPE", "XMR", "BTC", "SOL"], down: ["ZEC", "NEAR"] });
  // the volume column stays the server's
  assert.equal(moverRows(order.down, live, "down")[0].vol, moverRows(order.down, DEC14, "down")[0].vol);
});

test("the tile's label and the lists' heads name the floor the code uses", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx", import.meta.url), "utf8");
  // the label is a plain literal (the shell test counts its words): "Top mover, $10M+ vol", no-break spaces inside
  assert.ok(src.includes(`label: "Top\\u00a0mover, ${MOVER_FLOOR}+\\u00a0vol"`), "Top mover tile label");
  // the heads' floor is MoverList's default (the crypto lists pass none; the subnet lists their own, B4)
  assert.ok(src.includes("floor = `${MOVER_FLOOR}+ vol`,") && src.includes('<p className="c-src mv-f">{floor}</p>'), "the lists' heads");
  assert.ok(src.includes('heads = ["Coin", "24H %", "Vol 24H $"],'), "the crypto lists' column heads");
  assert.ok(src.includes('title="Gainers 24H"') && src.includes('title="Losers 24H"'));
});

test("the footer names the floor and the lists", () => {
  const top = MARKET_DEFINITIONS.find((d) => d.term === "Top mover");
  assert.ok(top && top.text.includes(`${MOVER_FLOOR} or more of 24h volume`), "Top mover");
  const lists = MARKET_DEFINITIONS.find((d) => d.term === "Gainers, Losers 24H");
  assert.ok(lists && lists.text.includes(`The ${MOVER_ROWS} largest 24h rises`), "Gainers, Losers 24H");
});

test("a live tick never takes the Gainers or Losers box away (Dec 14 review): presence is fixed at the refresh", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx", import.meta.url), "utf8");
  // the box is there while the refresh gave it members, even when every live row has crossed zero (it then shows the
  // head over an empty table of the same height); the pair is there while either side had members at the refresh
  assert.match(src, /if \(!members\) return null;/);
  assert.ok(src.includes("members={lists.order.up.length}") && src.includes("members={lists.order.down.length}"));
  assert.ok(src.includes("lists.order.up.length || lists.order.down.length ?"), "the pair hangs on the refresh's members");
  // never on the live rows (the final review's mutations: an early return on empty rows, or the pair on the live lists,
  // both brought the vanishing box back and passed the earlier check)
  const list = src.slice(src.indexOf("function MoverList("), src.indexOf("\n}\n", src.indexOf("function MoverList(")));
  assert.ok(list.length > 200, "MoverList found");
  assert.equal((list.match(/return null/g) || []).length, 1, "MoverList's only early return is on members");
  assert.ok(!/rows\.length/.test(list), "MoverList never hangs on its live rows");
  const pair = src.slice(src.indexOf('<div className="mv">') - 120, src.indexOf('<div className="mv">'));
  assert.ok(pair.includes("lists.order.up.length || lists.order.down.length"), "the pair hangs on the refresh's members");
  assert.ok(!/(gainers|losers|rows)[\w.]*\.length/.test(pair), "never on the live rows");
  // the Top mover tile keeps its width: the chip's widest text and every coin that can lead are kept in the cell
  assert.ok(src.includes('room: "+000.0%"'), "the chip's room");
  assert.match(src, /room: stats\.top \? topRoom : undefined/);
  assert.match(src, /room: stats\.top \? snRoom : undefined/);
});

// ---------- the subnet heatmap's Gainers and Losers lists (TAO hub B4, Dec 15, 2026)

const SN = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items;
const KEY = { "1h": "h1", "1d": "d1", "1w": "w1" };

test("subnet lists: the screener sorted by the window with the Top mover's floor, its first five each way", () => {
  assert.equal(SN.length, 132);
  assert.equal(SUBNET_MOVER_FLOOR, "10K τ");
  assert.equal(SN.filter((it) => it.marketCapTao >= TOP_MOVER_MIN_TAO).length, 88);
  for (const win of ["1h", "1d", "1w"]) {
    const key = KEY[win];
    const lists = subnetMoverLists(SN, win);
    // the screener's own sort of that column (its order: largest first, ties by netuid), then the floor and the side
    const screener = (dir, side) =>
      sortItems(SN, key, dir)
        .filter((it) => it.marketCapTao >= TOP_MOVER_MIN_TAO && typeof it[key] === "number" && (side === "up" ? it[key] >= 0.00005 : it[key] <= -0.00005))
        .slice(0, 5)
        .map((it) => it.netuid);
    assert.deepEqual(lists.up, screener("desc", "up"), `${win} gainers`);
    assert.deepEqual(lists.down, screener("asc", "down"), `${win} losers`);
    // and by an independent sort of the numbers
    const pool = SN.filter((it) => it.marketCapTao >= 10_000 && typeof it[key] === "number");
    const rise = [...pool].sort((a, b) => b[key] - a[key] || a.netuid - b.netuid).slice(0, 5).map((it) => it.netuid);
    const fall = [...pool].sort((a, b) => a[key] - b[key] || a.netuid - b.netuid).slice(0, 5).map((it) => it.netuid);
    assert.deepEqual(lists.up, rise, win);
    assert.deepEqual(lists.down, fall, win);
  }
  // the read of Dec 4, 2026 (block 9,645,845), as the lists show it
  const rows = (win, dir) => subnetMoverRows(subnetMoverLists(SN, win)[dir], SN, win, dir).map((r) => `${r.coin} ${r.change} ${r.vol}`);
  assert.deepEqual(rows("1d", "up"), ["SN92 +14.03% 14.2K", "SN58 +7.06% 11.4K", "SN74 +4.79% 27.0K", "SN25 +4.10% 26.8K", "SN114 +3.04% 55.4K"]);
  assert.deepEqual(rows("1d", "down"), ["SN28 -14.18% 144K", "SN117 -13.07% 16.9K", "SN21 -8.14% 15.2K", "SN41 -7.84% 43.4K", "SN80 -7.09% 37.7K"]);
  assert.deepEqual(subnetMoverRows([92], SN, "1d", "up")[0], { coin: "SN92", name: "REAX", change: "+14.03%", dir: "up", vol: "14.2K" });
  // 1H and 1W print their own window's change, never 1D's (Dec 15 review: a key fixed to d1 passed every test)
  assert.deepEqual(rows("1h", "up"), ["SN31 +1.53% 11.6K", "SN117 +1.18% 16.9K", "SN53 +0.54% 189K", "SN28 +0.51% 144K", "SN114 +0.37% 55.4K"]);
  assert.deepEqual(rows("1h", "down"), ["SN92 -0.92% 14.2K", "SN50 -0.71% 31.1K", "SN94 -0.63% 10.8K", "SN65 -0.50% 12.3K", "SN8 -0.43% 251K"]);
  assert.deepEqual(rows("1w", "up"), ["SN74 +50.61% 27.0K", "SN114 +34.37% 55.4K", "SN42 +17.22% 14.5K", "SN39 +15.77% 51.6K", "SN11 +12.60% 47.9K"]);
  assert.deepEqual(rows("1w", "down"), ["SN65 -25.99% 12.3K", "SN28 -23.65% 144K", "SN41 -21.22% 43.4K", "SN46 -15.76% 13.4K", "SN117 -15.39% 16.9K"]);
  // and every row of every window is the screener's own cell for that subnet and window
  for (const win of ["1h", "1d", "1w"]) {
    for (const dir of ["up", "down"]) {
      const got = subnetMoverRows(subnetMoverLists(SN, win)[dir], SN, win, dir);
      assert.equal(got.length, 5, `${win} ${dir}`);
      for (const r of got) {
        const it = SN.find((x) => `SN${x.netuid}` === r.coin);
        assert.equal(r.change, signedPct(it[KEY[win]], 2), `${win} ${r.coin}`);
        assert.equal(r.vol, compact(it.marketCapTao), `${win} ${r.coin}`);
      }
    }
  }
});

test("subnet lists: the floor keeps out what nobody can trade (SN131 +115.98% on a 317 τ cap)", () => {
  const thin = SN.find((it) => it.netuid === 131);
  assert.ok(thin.marketCapTao < 400 && thin.d1 > 1.15);
  const all = (win) => [...SN].filter((it) => typeof it[KEY[win]] === "number").sort((a, b) => b[KEY[win]] - a[KEY[win]]);
  // unfiltered, thin subnets lead every window
  assert.deepEqual(all("1d").slice(0, 3).map((it) => it.netuid), [131, 84, 47]);
  assert.deepEqual(all("1w").slice(0, 3).map((it) => it.netuid), [78, 84, 113]);
  for (const win of ["1h", "1d", "1w"]) {
    const l = subnetMoverLists(SN, win);
    for (const n of [...l.up, ...l.down]) assert.ok(SN.find((it) => it.netuid === n).marketCapTao >= TOP_MOVER_MIN_TAO, `${win} SN${n}`);
  }
  // at the floor counts, a fraction under does not
  const at = { netuid: 1, name: "a", marketCapTao: 10_000, h1: 0.01, d1: 0.01, w1: 0.01 };
  const under = { netuid: 2, name: "b", marketCapTao: 9_999.99, h1: 0.5, d1: 0.5, w1: 0.5 };
  assert.deepEqual(subnetMoverLists([at, under], "1d"), { up: [1], down: [] });
});

test("subnet lists: the window switch, a short side, 0.00%, new, n/a and a gone window", () => {
  assert.deepEqual(subnetMoverLists(SN, "1h"), { up: [31, 117, 53, 28, 114], down: [92, 50, 94, 65, 8] });
  assert.deepEqual(subnetMoverLists(SN, "1d"), { up: [92, 58, 74, 25, 114], down: [28, 117, 21, 41, 80] });
  assert.deepEqual(subnetMoverLists(SN, "1w"), { up: [74, 114, 42, 39, 11], down: [65, 28, 41, 46, 117] });
  // the window's source gone: no lists (the panel shows none)
  assert.deepEqual(subnetMoverLists(SN, "1d", ["1h", "1d"]), { up: [], down: [] });
  assert.deepEqual(subnetMoverLists(SN, "1w", ["1h", "1d"]).up, [74, 114, 42, 39, 11]);
  const big = (netuid, d1) => ({ netuid, name: `s${netuid}`, marketCapTao: 50_000, h1: null, d1, w1: null });
  // ties by netuid low first; 0.00% (at 2 decimals), "new" and n/a on neither side; a short side a short list
  const few = [big(9, 0.02), big(3, 0.02), big(5, 0.00004), big(6, "new"), big(7, null), big(8, -0.00006), big(4, 0.01)];
  assert.deepEqual(subnetMoverLists(few, "1d"), { up: [3, 9, 4], down: [8] });
  assert.deepEqual(subnetMoverRows([8], few, "1d", "down"), [{ coin: "SN8", name: "s8", change: "-0.01%", dir: "down", vol: "50.0K" }]);
  // 1H with no number anywhere: empty lists
  assert.deepEqual(subnetMoverLists(few, "1h"), { up: [], down: [] });
});

test("subnet lists at live prices: the numbers move, the order is the refresh's, a row that crosses zero leaves", () => {
  const order = subnetMoverLists(SN, "1d");
  const live = SN.map((it) => {
    if (it.netuid === 58) return { ...it, d1: -0.002, marketCapTao: it.marketCapTao * 0.9 }; // turned down: leaves Gainers
    if (it.netuid === 25) return { ...it, d1: 0.2, marketCapTao: it.marketCapTao * 1.15 }; // now the largest: keeps its row
    if (it.netuid === 28) return { ...it, d1: 0.00004 }; // reads 0.00%: leaves Losers
    return it;
  });
  assert.deepEqual(subnetMoverRows(order.up, live, "1d", "up").map((r) => [r.coin, r.change]), [
    ["SN92", "+14.03%"],
    ["SN74", "+4.79%"],
    ["SN25", "+20.00%"],
    ["SN114", "+3.04%"],
  ]);
  assert.deepEqual(subnetMoverRows(order.down, live, "1d", "down").map((r) => r.coin), ["SN117", "SN21", "SN41", "SN80"]);
  // the market cap column is live
  assert.equal(subnetMoverRows([25], live, "1d", "up")[0].vol, "30.8K");
  // the next refresh orders them again
  assert.deepEqual(subnetMoverLists(live, "1d"), { up: [25, 92, 74, 114, 10], down: [117, 21, 41, 80, 105] });
});

test("subnet lists at live prices: a member whose live cap falls under the 10K τ floor leaves its row (Dec 15 review)", () => {
  // the review's case: SN118 at 10,623 τ, a 1D gainer, read "9.77K" under the head "10K τ+ cap" at a 0.92x tick while
  // the Top mover tile (the live caps) had already dropped it. Here SN92 (14.2K at the read) and SN117 (16.9K)
  const order = subnetMoverLists(SN, "1d");
  assert.equal(order.up[0], 92);
  assert.ok(order.down.includes(117));
  const at = (netuid, cap) => SN.map((it) => (it.netuid === netuid ? { ...it, marketCapTao: cap } : it));
  // under the floor by a fraction: gone from its row, the others keep their order
  assert.deepEqual(subnetMoverRows(order.up, at(92, 9_999.99), "1d", "up").map((r) => r.coin), ["SN58", "SN74", "SN25", "SN114"]);
  assert.deepEqual(subnetMoverRows(order.down, at(117, 9_770), "1d", "down").map((r) => r.coin), ["SN28", "SN21", "SN41", "SN80"]);
  // at the floor it stays, and no row ever shows a cap under it
  assert.equal(subnetMoverRows(order.up, at(92, 10_000), "1d", "up")[0].vol, "10.0K");
  for (const cap of [null, Number.NaN, 0]) assert.ok(!subnetMoverRows(order.up, at(92, cap), "1d", "up").some((r) => r.coin === "SN92"), String(cap));
  // the members come back with the next refresh only when it is over the floor again
  assert.ok(!subnetMoverLists(at(92, 9_999.99), "1d").up.includes(92));
  assert.equal(subnetMoverLists(at(92, 10_500), "1d").up[0], 92);
});

test("subnet lists in the panel: under the treemap, the crypto lists' component, members from the server's rows", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx", import.meta.url), "utf8");
  // the crypto heatmap's lists exactly as before (no floor or heads of their own)
  assert.ok(src.includes('<MoverList id="mv-up-t" title="Gainers 24H" rows={gainers} members={lists.order.up.length} />'));
  assert.ok(src.includes('<MoverList id="mv-down-t" title="Losers 24H" rows={losers} members={lists.order.down.length} />'));
  // the subnet lists: the window's names, the floor on market cap, members from the served rows (the screener's order)
  assert.ok(src.includes("const lists = useMemo(() => subnetMoverLists(served, shown, gone), [served, shown, gone]);"));
  assert.ok(src.includes("title={`Gainers ${win.label}`}") && src.includes("title={`Losers ${win.label}`}"));
  assert.ok(src.includes("floor={`${SUBNET_MOVER_FLOOR}+ cap`}"));
  assert.ok(src.includes('heads={["Subnet", `${win.label} %`, "MCap τ"]}'));
  const at = src.indexOf('<div className="mv mv-sn">');
  // under the treemap and after the open subnet's detail: a tapped tile's detail opens right under the treemap, not
  // under the lists (Dec 15 review: 478 px below it on a 390 px phone, the treemap scrolled off screen)
  const open = src.indexOf("{openItem ? (", src.indexOf('id="hm-sn-f"'));
  assert.ok(open > src.indexOf('id="hm-sn-f"') && at > src.indexOf('className="hm-d"', open), "the detail first, then the lists");
  assert.ok(at < src.indexOf("<ChartMore", open), "the lists before How to read this");
  const pair = src.slice(at - 80, at);
  assert.ok(pair.includes("lists.up.length || lists.down.length ?") && !/(gainers|losers)\.length/.test(pair), "the pair hangs on the refresh's members");
  // phones stacked, each across the body with its three columns; side by side from 600 px (the crypto lists' rule)
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-heatmap.css", import.meta.url), "utf8");
  assert.match(css, /@container \(max-width: 599px\) \{\s*\.hm \.mv-sn \{ grid-template-columns: minmax\(0, 1fr\); \}\s*\}/);
  assert.ok(css.includes(".hm .mv-sn .mv-tb :is(th, td):nth-child(3) { display: table-cell; padding-right: 8px; }"));
  assert.ok(css.includes(".hm .mv { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; max-width: 640px; margin-top: 18px; }"));
});
