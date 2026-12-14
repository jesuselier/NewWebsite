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
} from "../lib/hub/charts/heatmap.ts";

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
  assert.ok(src.includes(`<p className="c-src mv-f">{MOVER_FLOOR}+ vol</p>`), "the lists' heads");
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
