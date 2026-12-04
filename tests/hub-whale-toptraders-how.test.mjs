// The fills side of the top 10 (BUILD-SPEC 7.3): the style read, the portfolio's PnL line, the sub-accounts and the
// positions now, on the real reads of Dec 3, 2026 22:06 UTC (fixtures/hub/hl-trader-reads-2026-12-03.json.gz: the
// leaderboard's top 10; for three accounts the portfolio, userFillsByTime and subAccounts answers exactly as the paged
// read asked for them, fills trimmed to the fields the hub reads; one account's spot fills; a spotMeta subset; and the
// 10 aggregates and holdings the read stored). What they held over the 30 days (the "how") is tested on the Dec 4
// reads in hub-whale-positions-held.test.mjs. Every number checked here is recomputed in this file straight from the
// raw fills by their dir strings, or read off the raw answers, never taken from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  HELD_HEAD,
  PNL_H,
  TOP_TRADERS_TABLE_COLUMNS,
  heldTableRows,
  layoutTraderPnl,
  rankList,
  rowLabel,
  topTradersHow,
  topTradersTable,
  traderPnlAnswer,
  traderRow,
} from "../lib/hub/charts/topTraders.ts";
import {
  FILL_PAGE,
  FILL_PAGES_MAX,
  HOW_MAX_AGE_MS,
  HOW_WINDOW_MS,
  PNL_POINTS,
  STYLE,
  closeSide,
  fillsWeight,
  nameSpot,
  nextFillPage,
  parseFillPage,
  parsePortfolioMonth,
  parseSpotNames,
  readTraderHow,
  subAccountCount,
  summarizeFills,
  topTradersAnswer,
  topTradersTiles,
  traderStyle,
  traderViews,
  usableHow,
} from "../lib/hub/topTraders.ts";

const F = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/hl-trader-reads-2026-12-03.json.gz", import.meta.url))).toString("utf8"));
const NOW = F.now;
const addr = (tag) => F.top.find((t) => t.address.slice(2, 8) === tag).address;
const A45 = addr("45d26f"); // #3: 2 pages, the whole window
const A21 = addr("218a65"); // #10: 1 short page
const A87 = addr("87f9cd"); // #4: trades through sub-accounts

/** A fake info call serving the recorded answers, checking each call asks what the live read asked. */
function replay(address) {
  const r = F.reads[address];
  const calls = [];
  let page = 0;
  const call = async (body, maxWeight) => {
    calls.push({ ...body, maxWeight });
    assert.equal(body.user, address);
    if (body.type === "portfolio") return r.portfolio;
    if (body.type === "subAccounts") return r.subAccounts;
    assert.equal(body.type, "userFillsByTime");
    const p = r.pages[page++];
    assert.ok(p, "no more pages were read live");
    assert.deepEqual([body.startTime, body.endTime, body.aggregateByTime], [p.startTime, p.endTime, true]);
    return p.fills;
  };
  return { call, calls };
}

// The independent recompute (no hub code): the raw fills of an account, deduped by tid, inside the window, by dir string.
const SIDE_BY_DIR = { "Close Long": "long", "Long > Short": "long", "Close Short": "short", "Short > Long": "short", Sell: "spot" };
function recompute(fills, from, to) {
  const byTid = new Map();
  for (const f of fills) byTid.set(f.tid, f);
  const kept = [...byTid.values()].filter((f) => f.time >= from && f.time <= to);
  const coins = {};
  const out = { fills: kept.length, closes: 0, wins: 0, maker: 0, fees: 0, coins };
  for (const f of kept) {
    if (f.crossed === false) out.maker++;
    if (f.feeToken === "USDC") out.fees += Number(f.fee);
    const side = SIDE_BY_DIR[f.dir];
    if (!side) continue;
    out.closes++;
    if (Number(f.closedPnl) > 0) out.wins++;
    coins[f.coin] ??= { long: 0, short: 0, spot: 0 };
    coins[f.coin][side] += Number(f.closedPnl);
  }
  return out;
}
const allFills = (address) => F.reads[address].pages.flatMap((p) => p.fills);
const close = (a, b, eps = 0.005) => Math.abs(a - b) <= eps;

test("parseFillPage and closeSide: every fill of the Dec 3 reads, side checked against its dir string", () => {
  const dirs = new Set();
  let n = 0;
  for (const r of Object.values(F.reads)) {
    for (const p of r.pages) {
      const { fills, raw, bad } = parseFillPage(p.fills);
      assert.deepEqual([raw, bad, fills.length], [p.fills.length, 0, p.fills.length]);
      for (const f of fills) {
        dirs.add(f.dir);
        assert.equal(closeSide(f), SIDE_BY_DIR[f.dir] ?? null, `${f.coin} ${f.dir} ${f.side}`);
        n++;
      }
    }
  }
  for (const f of parseFillPage(F.spot.fills).fills) assert.equal(closeSide(f), f.dir === "Sell" ? "spot" : null);
  assert.equal(n, 282 + 2000 + 1044 + 371);
  assert.deepEqual([...dirs].sort(), ["Close Long", "Close Short", "Long > Short", "Open Long", "Open Short", "Short > Long"]);
  // the rules for strings not in this read: HIP-3 coins are perps; a fill with realised PnL closes the side it trades against
  assert.equal(closeSide({ coin: "xyz:SILVER", dir: "Close Short", side: "B", closedPnl: 10 }), "short");
  assert.equal(closeSide({ coin: "BTC", dir: "Liquidated Isolated Long", side: "A", closedPnl: -50 }), "long");
  assert.equal(closeSide({ coin: "BTC", dir: "Open Long", side: "B", closedPnl: 0 }), null);
  assert.equal(closeSide({ coin: "PURR/USDC", dir: "Buy", side: "B", closedPnl: 0 }), null);
  // malformed fills are counted, a non-list answer throws
  const page = parseFillPage([F.reads[A21].pages[0].fills[0], { coin: "BTC" }, { ...F.reads[A21].pages[0].fills[0], px: "-1" }, null]);
  assert.deepEqual([page.fills.length, page.raw, page.bad], [1, 4, 3]);
  assert.throws(() => parseFillPage({ error: "x" }), /not a list/);
});

test("paging: the next startTime, the end, and the cap", () => {
  const from = NOW - HOW_WINDOW_MS;
  const day = 86_400_000;
  assert.deepEqual(nextFillPage([], from, NOW), { start: from });
  assert.deepEqual(nextFillPage([{ n: 1044, first: from, last: NOW }], from, NOW), { done: true, capped: false });
  // a full page covering 12 of the 30 days: 2 more fit in the cap, the next starts at its last fill (not +1 ms)
  assert.deepEqual(nextFillPage([{ n: FILL_PAGE, first: from, last: from + 12 * day }], from, NOW), { start: from + 12 * day });
  // a full page covering 5 days would need 5 more: stopped now, capped (the weight is not spent on a slightly larger sample)
  assert.deepEqual(nextFillPage([{ n: FILL_PAGE, first: from, last: from + 5 * day }], from, NOW), { done: true, capped: true });
  const full = Array.from({ length: FILL_PAGES_MAX }, (_, i) => ({ n: FILL_PAGE, first: from + i * day, last: from + (i + 1) * day }));
  assert.deepEqual(nextFillPage(full, from, NOW), { done: true, capped: true });
  // the live read of #3: page 1 ended Nov 26 (19 days in), so page 2 started at that very millisecond
  const p1 = F.reads[A45].pages[0].fills;
  assert.deepEqual(nextFillPage([{ n: p1.length, first: p1[0].time, last: p1.at(-1).time }], from, NOW), { start: F.reads[A45].pages[1].startTime });
  assert.equal(fillsWeight(FILL_PAGE), 120);
  assert.equal(fillsWeight(282), 34);
});

test("readTraderHow #3 (2 pages): the calls the live read made, deduped by tid, realised PnL by coin matches the raw fills", async () => {
  const { call, calls } = replay(A45);
  const lb = F.top.find((t) => t.address === A45).vlm;
  const how = await readTraderHow(A45, lb, NOW, call);
  // portfolio, then two pages; its own volume equals the leaderboard's, so no sub-account call
  assert.deepEqual(calls.map((c) => [c.type, c.maxWeight]), [["portfolio", 20], ["userFillsByTime", 120], ["userFillsByTime", 120]]);
  assert.deepEqual([how.pages, how.capped, how.subAccounts, how.from], [2, false, null, NOW - HOW_WINDOW_MS]);
  const raw = recompute(allFills(A45), how.from, NOW);
  // the two pages share a millisecond: one fill came twice and is counted once
  assert.equal(allFills(A45).length, 3044);
  assert.equal(raw.fills, 3043);
  assert.deepEqual([how.stats.fills, how.stats.closes, how.stats.wins, how.stats.maker], [raw.fills, raw.closes, raw.wins, raw.maker]);
  assert.deepEqual([raw.closes, raw.wins, raw.maker], [2915, 2915, 0]);
  assert.ok(close(how.stats.fees, raw.fees));
  for (const c of how.stats.coins) {
    const r = raw.coins[c.coin];
    assert.ok(close(c.long, r.long) && close(c.short, r.short) && close(c.spot, r.spot), c.coin);
  }
  assert.deepEqual(Object.keys(raw.coins).sort(), how.stats.coins.map((c) => c.coin).sort(), "4 coins: all kept, no Other");
  assert.equal(how.stats.other, null);
  // the numbers checked by hand on Dec 3 (scratch verify.mjs), in USD
  const by = Object.fromEntries(how.stats.coins.map((c) => [c.coin, c]));
  assert.deepEqual(
    [by.DOGE.short, by.GRAM.short, by.GRAM.long, by.TIA.short, by.XRP.short],
    [691134.23, 62045.41, 5.8, 33666.17, 27791.02],
  );
  assert.deepEqual(how.stats.coins.map((c) => c.coin), ["DOGE", "GRAM", "TIA", "XRP"], "best first");
  // the 3 biggest closes are the 3 largest positive closedPnl among the closing fills
  const biggest = allFills(A45).filter((f) => SIDE_BY_DIR[f.dir] && Number(f.closedPnl) > 0).sort((a, b) => Number(b.closedPnl) - Number(a.closedPnl)).slice(0, 3);
  assert.deepEqual(how.stats.best.map((b) => [b.coin, b.px, b.time, b.pnl.toFixed(2)]), biggest.map((f) => [f.coin, Number(f.px), f.time, Number(f.closedPnl).toFixed(2)]));
  // the portfolio's month: its own volume, its PnL line (time ascending, last point the latest)
  const month = F.reads[A45].portfolio.find(([w]) => w === "month")[1];
  assert.equal(how.monthVlm, Math.round(Number(month.vlm)));
  assert.equal(how.pnl.length, month.pnlHistory.length);
  assert.deepEqual(how.pnl.at(-1), [month.pnlHistory.at(-1)[0], Math.round(Number(month.pnlHistory.at(-1)[1]))]);
  // the same as what the live read stored (one code path for the scratch read and the cache); the account values
  // (av, read since for the leverage) are empty: the recorded portfolio kept only the PnL history
  const { av, ...rest } = how;
  assert.deepEqual(av, []);
  assert.deepEqual(rest, F.hows[A45]);
});

test("readTraderHow #10 (1 page) and #4 (sub-accounts): realised PnL by coin, sub-accounts read only when needed", async () => {
  const r10 = replay(A21);
  const h10 = await readTraderHow(A21, F.top.find((t) => t.address === A21).vlm, NOW, r10.call);
  assert.deepEqual(r10.calls.map((c) => c.type), ["portfolio", "userFillsByTime"]);
  const raw = recompute(allFills(A21), h10.from, NOW);
  assert.deepEqual([h10.stats.fills, h10.stats.closes, h10.stats.wins, h10.stats.maker], [raw.fills, raw.closes, raw.wins, raw.maker]);
  assert.deepEqual([raw.fills, raw.closes, raw.wins], [282, 207, 207]);
  assert.deepEqual(h10.stats.coins.map((c) => [c.coin, c.long, c.short]), [["ETH", 0, 2355299.89], ["BTC", 0, 4884.99]]);
  for (const c of h10.stats.coins) assert.ok(close(c.short, raw.coins[c.coin].short));
  assert.ok(close(h10.stats.fees, raw.fees));
  assert.deepEqual({ ...h10, av: undefined }, { ...F.hows[A21], av: undefined });
  // #4: its own month volume is a sliver of the leaderboard's (which adds sub-accounts): the sub-account list is read
  const r4 = replay(A87);
  const lb4 = F.top.find((t) => t.address === A87).vlm;
  const h4 = await readTraderHow(A87, lb4, NOW, r4.call);
  assert.deepEqual(r4.calls.map((c) => [c.type, c.maxWeight]), [["portfolio", 20], ["userFillsByTime", 120], ["subAccounts", 20]]);
  assert.equal(h4.subAccounts, F.reads[A87].subAccounts.length);
  assert.equal(h4.subAccounts, 80);
  assert.ok(h4.monthVlm < STYLE.ownShare * lb4);
  assert.deepEqual({ ...h4, av: undefined }, { ...F.hows[A87], av: undefined });
  assert.equal(subAccountCount(null), 0);
  assert.throws(() => subAccountCount({}), /not a list/);
});

test("readTraderHow: no weight for a further page caps the read; a page stuck in one millisecond stops; a failed call fails", async () => {
  const { call, calls } = replay(A45);
  const how = await readTraderHow(A45, F.top.find((t) => t.address === A45).vlm, NOW, call, () => false);
  assert.deepEqual([how.pages, how.capped, how.stats.fills], [1, true, 2000]);
  assert.equal(calls.filter((c) => c.type === "userFillsByTime").length, 1);
  // a full page whose fills all share the start millisecond would ask for itself again: one call, capped
  const one = F.reads[A21].pages[0].fills[0];
  const stuck = Array.from({ length: FILL_PAGE }, (_, i) => ({ ...one, time: NOW - HOW_WINDOW_MS, tid: i + 1 }));
  let fillCalls = 0;
  const h2 = await readTraderHow(A21, 0, NOW, async (body) => (body.type === "portfolio" ? F.reads[A21].portfolio : (fillCalls++, stuck)));
  assert.deepEqual([fillCalls, h2.pages, h2.capped, h2.stats.fills], [1, 1, true, FILL_PAGE]);
  // fills outside the window are dropped
  const late = [{ ...one, time: NOW + 1, tid: 1 }, { ...one, time: NOW - HOW_WINDOW_MS - 1, tid: 2 }, { ...one, tid: 3 }];
  const h3 = await readTraderHow(A21, 0, NOW, async (body) => (body.type === "portfolio" ? F.reads[A21].portfolio : late));
  assert.equal(h3.stats.fills, 1);
  await assert.rejects(readTraderHow(A21, 0, NOW, async (body) => {
    if (body.type === "portfolio") return F.reads[A21].portfolio;
    throw new Error("hyperliquid: HTTP 429");
  }), /429/);
});

test("parsePortfolioMonth: the month entry, ascending, thinned to PNL_POINTS keeping the last; bad answers throw", () => {
  const p = parsePortfolioMonth(F.reads[A21].portfolio);
  const month = F.reads[A21].portfolio.find(([w]) => w === "month")[1];
  const week = F.reads[A21].portfolio.find(([w]) => w === "week")[1];
  assert.equal(p.vlm, Number(month.vlm));
  assert.notEqual(Number(week.vlm), Number(month.vlm));
  assert.equal(p.pnl.length, month.pnlHistory.length);
  assert.deepEqual(p.av, [], "no account values in the answer: an empty line");
  const withAv = parsePortfolioMonth([["month", { ...month, accountValueHistory: [[month.pnlHistory[0][0], "5000000.5"], ["x", "1"]] }]]);
  assert.deepEqual(withAv.av, [[month.pnlHistory[0][0], 5000000.5]]);
  const t0 = Date.UTC(2026, 10, 1);
  const long = [["month", { vlm: "5", pnlHistory: Array.from({ length: 300 }, (_, i) => [t0 + (299 - i) * 60_000, String(i)]) }]];
  const thin = parsePortfolioMonth(long);
  assert.equal(thin.pnl.length, PNL_POINTS);
  assert.deepEqual(thin.pnl.at(-1), [t0 + 299 * 60_000, 0]);
  assert.deepEqual(thin.pnl[0], [t0, 299]);
  for (let i = 1; i < thin.pnl.length; i++) assert.ok(thin.pnl[i][0] > thin.pnl[i - 1][0]);
  assert.throws(() => parsePortfolioMonth({}), /not a list/);
  assert.throws(() => parsePortfolioMonth([["week", { vlm: "1", pnlHistory: [] }]]), /no month/);
  assert.throws(() => parsePortfolioMonth([["month", { vlm: "x", pnlHistory: [] }]]), /volume/);
});

test("spot: a spot pair's sells are realised on its own row, named from spotMeta (plain token names only)", () => {
  const s = summarizeFills(parseFillPage(F.spot.fills).fills);
  const sells = F.spot.fills.filter((f) => f.dir === "Sell");
  const pnl = sells.reduce((sum, f) => sum + Number(f.closedPnl), 0);
  assert.equal(sells.length, 203);
  assert.deepEqual([s.coins.length, s.coins[0].coin, s.closes, s.long, s.short], [1, "@142", 203, 0, 0]);
  assert.ok(close(s.spot, pnl, 1e-6));
  assert.equal(s.spot.toFixed(2), "53191.18");
  const names = parseSpotNames(F.spot.meta);
  assert.equal(names["@142"], "UBTC/USDC");
  assert.equal(names["@107"], "HYPE/USDC");
  const how = { ...F.hows[F.spot.address], stats: { ...s, best: s.best } };
  const named = nameSpot(how, names);
  assert.equal(named.stats.coins[0].coin, "UBTC/USDC");
  assert.ok(named.stats.best.every((b) => b.coin === "UBTC/USDC"));
  assert.equal(nameSpot(how, {}).stats.coins[0].coin, "@142", "unknown ids stay");
  const odd = parseSpotNames({ universe: [{ name: "@9", tokens: [1, 0] }], tokens: [{ name: "USDC", index: 0 }, { name: "B@D x", index: 1 }] });
  assert.deepEqual(odd, {});
  assert.throws(() => parseSpotNames([]), /spotMeta/);
});

test("style read: thresholds from STYLE, on the real 10 and at the edges", () => {
  const views = traderViews(F.top, F.hows, F.holdings, NOW);
  const styles = views.map((v) => traderStyle(v.row, v.how));
  assert.deepEqual(styles, ["Directional", "Directional", "Directional", "Sub-accounts", "Directional", "Directional", "Market maker", "Market maker", "Market maker", "Directional"]);
  // #7 by hand: 30-day PnL / volume 1.16% (under 2%), 57% of its fills read were maker (50% or more)
  const v7 = views[6];
  assert.equal((v7.row.pnl / v7.row.vlm * 100).toFixed(2), "1.16");
  assert.equal(Math.round(v7.how.stats.maker / v7.how.stats.fills * 100), 57);
  // edges
  const how = (maker, fills, monthVlm = 1e8) => ({ ...F.hows[A21], monthVlm, stats: { ...F.hows[A21].stats, maker, fills } });
  const t = (pnl, vlm = 1e8) => ({ address: A21, pnl, roi: 0, vlm, accountValue: 0 });
  assert.equal(traderStyle(t(STYLE.edge * 1e8), how(0, 10)), "Directional");
  assert.equal(traderStyle(t(STYLE.edge * 1e8 - 1), how(5, 10)), "Market maker");
  assert.equal(traderStyle(t(STYLE.edge * 1e8 - 1), how(4, 10)), "High frequency");
  assert.equal(traderStyle(t(5e7), how(0, 10, STYLE.ownShare * 1e8 - 1)), "Sub-accounts");
  assert.equal(traderStyle(t(5e7), how(0, 10, STYLE.ownShare * 1e8)), "Directional");
  assert.equal(traderStyle(t(1e6), how(0, 0)), null, "no fills read and a thin edge: no read");
  assert.equal(traderStyle(t(1e6, 0), how(0, 10)), null);
  // a read older than 6 hours is not shown
  const h = F.hows[A21];
  assert.equal(usableHow(h, h.readAt + HOW_MAX_AGE_MS), h);
  assert.equal(usableHow(h, h.readAt + HOW_MAX_AGE_MS + 1), undefined);
  assert.equal(traderViews(F.top, F.hows, F.holdings, NOW + HOW_MAX_AGE_MS + 1).filter((v) => v.how).length, 0);
});

test("rows on the real 10 with the fills read and no positions read: the style and the PnL line, every positions cell n/a", () => {
  const views = traderViews(F.top, F.hows, F.holdings, NOW);
  const rows = views.map((v) => traderRow(v, `https://app.hyperliquid.xyz/explorer/address/${v.row.address}`));
  assert.deepEqual(
    rows.map((r) => [r.rank, r.style, r.topCoin, r.split, r.win, r.trades, r.read]),
    [
      [1, "Directional", null, null, null, null, false],
      [2, "Directional", null, null, null, null, false],
      [3, "Directional", null, null, null, null, false],
      [4, "Sub-accounts", null, null, null, null, false],
      [5, "Directional", null, null, null, null, false],
      [6, "Directional", null, null, null, null, false],
      [7, "Market maker", null, null, null, null, false],
      [8, "Market maker", null, null, null, null, false],
      [9, "Market maker", null, null, null, null, false],
      [10, "Directional", null, null, null, null, false],
    ],
  );
  // the PnL line is the portfolio's month line, as read; the lanes and the biggest trades wait for the positions.
  // #4 trades through 80 sub-accounts: its own line and positions are not its "how", so its detail has none
  for (const [i, v] of views.entries()) {
    const via = rows[i].style === "Sub-accounts";
    assert.deepEqual(rows[i].detail.line, !via && v.how.pnl.length > 1 ? v.how.pnl : null);
    assert.deepEqual([rows[i].detail.lanes, rows[i].detail.best], [null, null]);
    assert.equal(rows[i].detail.via, via ? 80 : null);
    if (rows[i].detail.line) assert.deepEqual(rows[i].detail.span, [v.how.pnl[0][0], v.how.pnl.at(-1)[0]]);
  }
  assert.deepEqual([rows[3].detail.positions, rows[3].detail.positionsOpen], [null, null]);
  assert.equal(rowLabel(rows[2]), "Rank 3, 0x45d2…4029, 30-day PnL +$40.2M, made most on n/a, long and short n/a, win n/a, trades n/a, style Directional");
  assert.equal(rows[9].href, `https://app.hyperliquid.xyz/explorer/address/${A21}`);
  // the facts: the leaderboard's two, the sub-accounts read for #4; the positions' facts n/a
  const facts = Object.fromEntries(rows[9].detail.facts.map((f) => [f.label, f.value]));
  assert.deepEqual(facts, { Explained: "n/a", "Peak size": "n/a", Leverage: "n/a", "Median hold": "n/a", Funding: "n/a", "PnL / volume": "+244.8%", "Volume 30D": "$9.70M" });
  // #4's facts are only the ones that cover its sub-accounts too
  assert.deepEqual(rows[3].detail.facts.map((f) => f.label), ["Sub-accounts", "Volume 30D", "PnL / volume"]);
  assert.equal(Object.fromEntries(rows[3].detail.facts.map((f) => [f.label, f.value]))["Sub-accounts"], "80");
  assert.equal(F.hows[A87].subAccounts, 80);
  // positions now (the minute read), largest first, as the table prints them
  assert.deepEqual(HELD_HEAD, ["Coin", "Side", "Size", "uPnL"]);
  assert.deepEqual(heldTableRows(rows[9].detail.positions), [["BTC", "Short", "$46.6M", "+$21.6M"], ["ETH", "Short", "$8.80K", "+$3.07K"]]);
  assert.equal(rows[9].detail.positionsOpen, 2);
  // the tiles need the positions: all n/a, never $0
  assert.deepEqual(topTradersTiles(views).map((t) => [t.label, t.value]), [["PnL from shorts", null], ["Made most on", null], ["Median win", null]]);
  assert.equal(topTradersAnswer(views), "Of the top 10 by 30-day PnL (0 with positions read): n/a of the positions PnL from shorts, made most on n/a, median win n/a.");
});

test("table view and info lines: 13 columns, unread ranks, thresholds printed from STYLE", () => {
  const views = traderViews(F.top, F.hows, F.holdings, NOW);
  const rows = views.map((v) => traderRow(v, null));
  const table = topTradersTable(views, rows);
  assert.deepEqual(TOP_TRADERS_TABLE_COLUMNS.map((c) => c.label), ["#", "Account", "30D PnL", "Style", "Made most on", "Long", "Short", "Funding", "Explained", "Win", "Trades", "Peak size", "Holds now"]);
  assert.deepEqual(table[2], ["3", "0x45d2…4029", "+$40.2M", "Directional", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "-$101M"]);
  assert.deepEqual(table[9], ["10", "0x218a…7da2", "+$23.7M", "Directional", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "-$46.6M"]);
  const lines = topTradersHow({ leaderboardAt: "Dec 3, 21:14 UTC", positionsAt: "Dec 3, 22:06 UTC", heldAt: null, views });
  const how = Object.fromEntries(lines.map((h) => [h.dt, h.dd]));
  assert.equal(how["Not read"], "#1 to #10");
  assert.equal(how.Directional, `PnL / volume ${STYLE.edge * 100}% or more`);
  assert.equal(how["Market maker"], `under ${STYLE.edge * 100}%, ${STYLE.maker * 100}%+ maker fills`);
  assert.equal(how["Sub-accounts"], `own volume under ${STYLE.ownShare * 100}%`);
  assert.equal(how.Excluded, "HLP and its vaults");
  for (const { dt, dd } of lines) assert.ok(dd.split(/\s+/).length <= 6 && !/[.!?]$/.test(dd) && dt.split(" ").length <= 3, `${dt}: a data line`);
  assert.equal(rankList([1, 2, 5, 6, 7, 8, 9]), "#1, #2, #5 to #9");
  assert.equal(rankList([3]), "#3");
  assert.equal(rankList([9, 1, 2, 3]), "#1 to #3, #9");
});

test("detail chart: the PnL line (teal above 0, coral below) at every width, its axis ticks whole where they can be", () => {
  const line = F.hows[A45].pnl;
  for (const w of [520, 404, 358, 240]) {
    const m = layoutTraderPnl(line, w);
    assert.ok(!/NaN|Infinity|null|undefined/.test(JSON.stringify(m.nodes)), `${w}: finite`);
    assert.equal(m.h, PNL_H);
    assert.equal(m.hits.length, line.length);
    assert.equal(m.hitMode, "x");
    // the washes and lines are split by the zero line's clip: teal only above, coral only below
    for (const g of m.nodes.filter((n) => n.t === "g")) {
      const c = g.kids.map((k) => k.c).join(" ");
      if (g.clip === "up") assert.ok(!/short|down/.test(c), c);
      if (g.clip === "dn") assert.ok(!/long|up/.test(c), c);
    }
    const dot = m.nodes.find((n) => n.t === "circle");
    assert.ok(dot.c.startsWith(line.at(-1)[1] >= 0 ? "m-up" : "m-down"));
    assert.equal(m.hits.at(-1).tip.value, `+$${(line.at(-1)[1] / 1e6).toFixed(1)}M`);
    // the left labels: "+$40M", "$0", never "$40.0M"
    const ticks = m.nodes.filter((n) => n.t === "text" && n.a === "end" && n.x < 100).map((n) => n.s);
    assert.ok(ticks.includes("$0"), ticks.join(" "));
    for (const t of ticks) assert.ok(!/\.0[KMB]$/.test(t), t);
  }
  assert.match(traderPnlAnswer(line), /^30-day PnL of this address, from .+ on [A-Z][a-z]{2} \d{1,2} to .+ on [A-Z][a-z]{2} \d{1,2}\.$/);
});

test("visible words: no en or em dashes, none of the banned phrases, labels and numbers only", () => {
  const views = traderViews(F.top, F.hows, F.holdings, NOW);
  const rows = views.map((v) => traderRow(v, null));
  const words = [
    ...rows.flatMap((r) => [rowLabel(r), r.topCoin, r.trades, r.style, ...r.detail.facts.flatMap((f) => [f.label, f.value])]),
    ...rows.flatMap((r) => (r.detail.positions ? heldTableRows(r.detail.positions).flat() : [])),
    ...topTradersTable(views, rows).flat(),
    ...topTradersHow({ leaderboardAt: "a", positionsAt: "b", heldAt: "c", views }).flatMap((h) => [h.dt, h.dd]),
    ...topTradersTiles(views).flatMap((t) => [t.label, t.value, t.unit]),
    topTradersAnswer(views),
    traderPnlAnswer(F.hows[A45].pnl),
    ...layoutTraderPnl(F.hows[A45].pnl, 400).nodes.filter((n) => n.t === "text").map((n) => n.s),
  ].filter((s) => typeof s === "string");
  assert.ok(words.length > 200, `${words.length}`);
  for (const s of words) {
    assert.ok(!/[\u2013\u2014]/.test(s), `dash in "${s}"`);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon|martinezaccess/i.test(s), s);
  }
});
