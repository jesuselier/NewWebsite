// Long vs short by coin (BUILD-SPEC 7.2) on the real Dec 2, 2026 reads: the top 10, one symmetric scale, the signed
// net, the stat tiles, How to read this and the table; the layout at every width the page renders; plus the whale
// section's dashboard shape, read from the sources: tiles from the pure builder, no market number written into a
// component, the figure titled by its panel. Since Dec 14, 2026 (D4 and F4): each side's average entry and uPnL in
// the tooltip, the table and, on wide panels, four columns after Net; the tiles over every coin the accounts hold,
// with each side's uPnL; the source line naming the coins drawn (also on the Dec 14 read).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  LONG_SHORT_COLS,
  LONG_SHORT_STACK,
  entryText,
  layoutLongShort,
  longShortAnswer,
  longShortHow,
  longShortSource,
  longShortTable,
  longShortTiles,
  longShortTotals,
  netSigned,
  netWords,
  pnlParts,
  roundSplit,
  MIN_SIDE_N,
  symmetricMax,
  topCoins,
} from "../lib/hub/charts/longShort.ts";
import { usd, wordsText } from "../lib/hub/charts/tiles.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";
import { pickHit } from "../lib/hub/viz/model.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const C = "app/(swarm)/swarm/hub/_components/";

function dec2() {
  const exclude = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);
  const states = gz("hl-states-2026-12-02.json.gz");
  const { whales } = pickWhaleCandidates(gz("hl-leaderboard-2026-12-02.json.gz"), exclude);
  const wa = whales.map((w) => w.address);
  return parseWhales(
    wa.filter((a) => states[a]).map((a) => ({ address: a, state: states[a] })),
    { queried: wa.length, whales: wa },
  );
}
const DATA = dec2();
const INPUT = { rows: topCoins(DATA.byCoin) };
const TOTALS = longShortTotals(DATA.byCoin, INPUT.rows, { accountsWithPositions: DATA.accountsWithPositions, accounts: DATA.accountsAnswered, positions: DATA.positionsTotal });
const split = (coin, longUsd, shortUsd, o = {}) => ({
  coin,
  longUsd,
  shortUsd,
  longN: 1,
  shortN: 1,
  accounts: 1,
  longEntry: 100,
  shortEntry: 100,
  longPnl: 0,
  shortPnl: 0,
  ...o,
});
/** The Dec 14, 2026 read (01:29 UTC, the 150 accounts with their addresses replaced), as the page sees it. */
function dec14() {
  const f = gz("hl-whale-states-2026-12-14.json.gz");
  return parseWhales(f.answers, { queried: f.queried, whales: f.answers.map((a) => a.address) });
}
/** The plot's column under a head ("Net", "uPnL S"): the texts right aligned at that head's x, in row order. */
const column = (m, head) => {
  const cap = m.nodes.find((n) => n.t === "text" && n.c === "t-cap" && n.s === head);
  return m.nodes.filter((n) => n.t === "text" && n.c !== "t-cap" && n.a === "end" && n.x === cap.x).map((n) => n.s);
};
const texts = (m, cls) => m.nodes.filter((n) => n.t === "text" && (!cls || n.c === cls));
/** A bar's length from its path: barPath starts at the baseline (M x0,...) and reaches its far end in the arc (A ... x,y). */
const barLen = (d) => {
  const x0 = Number(/^M(-?[\d.]+),/.exec(d)[1]);
  const far = [...d.matchAll(/A[\d.]+,[\d.]+ 0 0 [01] (-?[\d.]+),/g)].map((m) => Number(m[1]));
  return Math.max(...far.map((x) => Math.abs(x - x0)));
};

test("top 10 coins by whale notional, largest total first", () => {
  assert.deepEqual(
    INPUT.rows.map((r) => r.coin),
    ["BTC", "ETH", "HYPE", "SOL", "ZEC", "NEAR", "XRP", "LIT", "VVV", "PUMP"],
  );
  assert.equal(topCoins([split("A", 1, 1), split("B", 5, 0), split("C", 0, 3)], 2).map((r) => r.coin).join(), "B,C");
});

test("one symmetric scale: the largest long or short sets a round top for both sides", () => {
  assert.equal(symmetricMax(INPUT.rows), 400e6, "BTC's $336M short");
  for (const w of [760, 520, 324]) {
    const m = layoutLongShort(INPUT, w);
    const btc = m.nodes.filter((n) => n.k === "c0" && n.t === "path");
    const [short, long] = [btc.find((n) => n.c === "m-short"), btc.find((n) => n.c === "m-long")];
    const ratio = barLen(short.d) / barLen(long.d);
    assert.ok(Math.abs(ratio - 335.637882 / 91.599234) < 0.03, `${w}: short/long bar ratio ${ratio}`);
    // the same scale on every row: PUMP's short is in proportion to BTC's (a bar is never under 2 px)
    const pump = m.nodes.find((n) => n.k === "c9" && n.c === "m-short");
    const want = Math.max(2, (8.03 / 335.64) * barLen(short.d));
    assert.ok(Math.abs(barLen(pump.d) - want) < 1.2, `${w}: PUMP ${barLen(pump.d)} vs ${want}`);
  }
});

test("net: signed in the figure and the table (coloured by sign, the sign says it without colour), in words in the tooltip", () => {
  const btc = INPUT.rows[0];
  assert.deepEqual(netSigned(btc), { s: "-$244M", c: "t-neg" });
  assert.deepEqual(netSigned(split("X", 2e6, 5e5)), { s: "+$1.50M", c: "t-pos" });
  assert.deepEqual(netSigned(split("X", 7, 7)), { s: "$0", c: "t-tick" });
  assert.equal(netWords(btc), "Net short $244M");
  assert.equal(netWords(INPUT.rows.find((r) => r.coin === "NEAR")), "Net short $558K");
  assert.equal(netWords(split("X", 2e6, 5e5)), "Net long $1.50M");
  assert.equal(netWords(split("X", 7, 7)), "Even");
  assert.deepEqual(
    [btc.longUsd, btc.shortUsd, btc.longN, btc.shortN, btc.accounts].map((x, i) => (i < 2 ? (x / 1e6).toFixed(1) : x)),
    ["91.6", "335.6", 11, 27, 38],
  );
});

test("stat tiles over every coin, svg summary and How to read this (BUILD-SPEC 7.2 expected values, Dec 14 tiles)", () => {
  // over the plot, over every coin the accounts hold (175 on Dec 2, not only the 10 drawn): the long and short shares
  // of their notional in one split tile (whole percents adding up to 100), each after its side's dot; the total
  // notional with the net side (long share minus short share) as a chip whose width is kept; each side's uPnL
  const tiles = longShortTiles(TOTALS);
  assert.deepEqual(tiles, [
    {
      label: "Long and short share",
      value: null,
      cols: [
        { key: "Longs", value: "32%", dot: "long" },
        { key: "Shorts", value: "68%", dot: "short" },
      ],
    },
    { label: "Total notional", value: "$1.42B", delta: { text: "Net short 36%", dir: "short", room: "Net short 00%" } },
    { label: "Longs uPnL", value: "-$33.6M", tone: "down" },
    { label: "Shorts uPnL", value: "+$153M", tone: "up" },
  ]);
  assert.ok(tiles.length <= 5, "at most 5 tiles in a panel");
  // the shares, the total and the uPnL are every coin's own sums, computed here independently
  const sum = (f) => DATA.byCoin.reduce((s, c) => s + f(c), 0);
  const L = sum((c) => c.longUsd);
  const S = sum((c) => c.shortUsd);
  assert.equal(tiles[0].cols[0].value, `${Math.round((L / (L + S)) * 100)}%`);
  assert.equal(((L / (L + S)) * 100).toFixed(2), "31.78");
  assert.equal(Number(tiles[0].cols[0].value.slice(0, -1)) + Number(tiles[0].cols[1].value.slice(0, -1)), 100);
  assert.equal(((L + S) / 1e9).toFixed(2), "1.42");
  assert.equal(`Net short ${Number(tiles[0].cols[1].value.slice(0, -1)) - Number(tiles[0].cols[0].value.slice(0, -1))}%`, tiles[1].delta.text);
  assert.deepEqual([sum((c) => c.longPnl), sum((c) => c.shortPnl)].map((x) => (x / 1e6).toFixed(1)), ["-33.6", "152.8"]);
  // the 10 coins drawn hold less: the tiles used to read $1.30B from them alone
  const drawn = INPUT.rows.reduce((s, r) => s + r.longUsd + r.shortUsd, 0);
  assert.equal((drawn / 1e9).toFixed(2), "1.30");
  assert.ok(L + S - drawn > 100e6, "the other 165 coins hold over $100M");
  // 10 of the 10 coins are net short; the biggest gap is BTC's (How to read this and the summary)
  assert.equal(INPUT.rows.filter((r) => r.shortUsd > r.longUsd).length, 10);
  const btc = INPUT.rows[0];
  assert.deepEqual([(btc.longUsd / 1e6).toFixed(1), (btc.shortUsd / 1e6).toFixed(1), ((btc.longUsd - btc.shortUsd) / 1e6).toFixed(0)], ["91.6", "335.6", "-244"]);
  // the svg summary (desc, never shown): the same numbers in a sentence
  assert.equal(longShortAnswer(INPUT), "Net short in all 10 of their largest coins; the biggest gap is BTC, $91.6M long vs $336M short.");
  // How to read this (the info icon): data lines, the totals over every coin (the tiles'), the 10 drawn, the accounts,
  // how the entry and the uPnL are measured, the biggest gap
  assert.deepEqual(
    longShortHow(INPUT, TOTALS).map((h) => [h.dt, wordsText(h.dd)]),
    [
      ["All coins", "175 · long $451M · short $968M"],
      ["Top 10", "long $412M · short $890M"],
      ["Accounts", "72 of 150 · 947 positions"],
      ["Avg entry", "size weighted, per side of 3+ positions"],
      ["uPnL", "at Hyperliquid's mark when read, not live"],
      ["Biggest gap", "BTC · -$244M"],
    ],
  );
  for (const h of longShortHow(INPUT, TOTALS)) assert.ok(wordsText(h.dd).split(/\s+/).length <= 7 && !/[.!?]$/.test(wordsText(h.dd)), `${h.dt}: a data line`);
  const M = 1e6;
  const tot = (rows) => longShortTotals(rows, rows, { accountsWithPositions: 1, accounts: 1, positions: 1 });
  const mixed = [split("A", 5 * M, M, { longPnl: 2 * M, shortPnl: -0.25 * M }), split("B", M, 5 * M), split("C", 3 * M, M, { longPnl: -M })];
  assert.deepEqual(longShortTiles(tot(mixed)), [
    // $9M long of $16M
    { label: "Long and short share", value: null, cols: [{ key: "Longs", value: "56%", dot: "long" }, { key: "Shorts", value: "44%", dot: "short" }] },
    { label: "Total notional", value: "$16.0M", delta: { text: "Net long 12%", dir: "long", room: "Net short 00%" } },
    { label: "Longs uPnL", value: "+$1.00M", tone: "up" },
    { label: "Shorts uPnL", value: "-$250K", tone: "down" },
  ]);
  assert.equal(longShortAnswer({ rows: mixed }), "Net long in 2 of their 3 largest coins; the biggest gap is A, $5.00M long vs $1.00M short.");
  const tie = [split("A", 5 * M, M), split("B", M, 6 * M)];
  assert.deepEqual(longShortTiles(tot(tie)).map((t) => t.value ?? t.cols.map((c) => c.value).join(" ")), ["46% 54%", "$13.0M", "$0", "$0"]);
  // a uPnL of $0 has no colour; one coin's unknown uPnL makes its side's tile n/a (never a total over part of the coins)
  assert.deepEqual(longShortTiles(tot(tie)).slice(2), [{ label: "Longs uPnL", value: "$0" }, { label: "Shorts uPnL", value: "$0" }]);
  assert.deepEqual(longShortTiles(tot([...tie, split("C", M, M, { shortPnl: null })])).slice(2), [{ label: "Longs uPnL", value: "$0" }, { label: "Shorts uPnL", value: null }]);
  assert.equal(longShortAnswer({ rows: tie }), "Net long in 1 and net short in 1 of their 2 largest coins; the biggest gap is B, $1.00M long vs $6.00M short.");
  // even: 50 | 50 and a flat (muted) "Even" chip; no notional: no tiles (the panel's empty state)
  assert.deepEqual(longShortTiles(tot([split("E", 2 * M, 2 * M)])).slice(0, 2).map((t) => [t.value ?? t.cols.map((c) => c.value).join(" "), t.delta?.text]), [["50% 50%", undefined], ["$4.00M", "Even"]]);
  assert.deepEqual(longShortTiles(tot([])), []);
  assert.equal(longShortAnswer({ rows: [] }), "None of the tracked accounts holds a position right now.");
  for (const t of [...tiles, ...longShortTiles(tot(mixed))]) assert.ok(t.label.split(" ").length <= 4 && !/:/.test(t.label), t.label);
});

test("the Dec 14 read: tiles over all 176 coins, the source line says the chart draws the top 10 of them", () => {
  const d = dec14();
  const rows = topCoins(d.byCoin).map(roundSplit);
  const t = longShortTotals(d.byCoin, rows, { accountsWithPositions: d.accountsWithPositions, accounts: d.accountsAnswered, positions: d.positionsTotal });
  assert.deepEqual(longShortSource(d.accountsAnswered, rows.length, d.byCoin.length), ["Hyperliquid", "150 largest accounts", "top 10 of 176 coins"]);
  assert.deepEqual(
    longShortTiles(t).map((x) => [x.label, x.value ?? x.cols.map((c) => c.value).join(" "), x.delta?.text ?? x.tone ?? ""]),
    [
      ["Long and short share", "36% 64%", ""],
      ["Total notional", "$1.42B", "Net short 28%"],
      ["Longs uPnL", "-$27.9M", "down"],
      ["Shorts uPnL", "+$220M", "up"],
    ],
  );
  // the top 10 alone would have read $1.30B
  assert.equal(usd(t.shownLong + t.shownShort), "$1.30B");
  assert.deepEqual(rows.map((r) => r.coin), ["BTC", "ETH", "HYPE", "SOL", "ZEC", "XRP", "LIT", "NEAR", "PUMP", "XMR"]);
  // BTC: shorts $331M from $58,528, up $75.9M; longs $182M from $48,364, down $2.87M (the table view, long first)
  assert.deepEqual(longShortTable({ rows })[0], ["BTC", "$182M", "$331M", "-$149M", "35%", "57", "$48,364", "$58,528", "-$2.87M", "+$75.9M"]);
  // the wide plot's columns, short first as the bars are drawn
  const m = layoutLongShort({ rows }, 1038);
  assert.deepEqual(column(m, "Avg entry S").slice(0, 3), ["$58,528", "$1,878", "$60.31"]);
  assert.deepEqual(column(m, "Avg entry L").slice(0, 3), ["$48,364", "$1,505", "$60.26"]);
  assert.deepEqual(column(m, "uPnL S").slice(0, 3), ["+$75.9M", "+$63.0M", "-$2.03M"]);
  assert.deepEqual(column(m, "uPnL L").slice(0, 3), ["-$2.87M", "-$1.90M", "+$1.59M"]);
  // the smallest prices keep 4 significant digits (PUMP)
  assert.deepEqual(longShortTable({ rows })[8].slice(6, 8), ["$0.002372", "$0.003830"]);
});

test("table: coin, long, short, signed net, long share, accounts, then each side's average entry and uPnL", () => {
  const rows = longShortTable(INPUT);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[0], ["BTC", "$91.6M", "$336M", "-$244M", "21%", "38", "$64,680", "$68,827", "-$7.63M", "+$51.3M"]);
  // the page's props keep the entries and uPnL exact, so each is rounded once (68,827.45 reads $68,827)
  assert.deepEqual(longShortTable({ rows: INPUT.rows.map(roundSplit) })[0], rows[0]);
  // a side of 1 or 2 positions: no entry and no uPnL (n/a), so no one account's position reads exactly; 3 keep theirs
  const thin = roundSplit(split("T", 1e6, 2e6, { longN: 2, shortN: 3, longEntry: 150, shortEntry: 160, longPnl: -12.5, shortPnl: 4 }));
  assert.deepEqual([thin.longEntry, thin.longPnl, thin.shortEntry, thin.shortPnl, thin.longUsd, thin.longN], [null, null, 160, 4, 1e6, 2]);
  assert.deepEqual(longShortTable({ rows: [thin] })[0].slice(6), ["n/a", "$160.00", "n/a", "+$4.00"]);
  assert.deepEqual(roundSplit(split("U", 1e6, 0, { shortN: 0, shortEntry: null })).shortPnl, 0);
  assert.equal(MIN_SIDE_N, 3);
  // no long position: $0 notional, no entry (n/a), $0 uPnL
  assert.deepEqual(longShortTable({ rows: [split("Z", 0, 3e6, { longN: 0, longEntry: null })] })[0].slice(1), ["$0", "$3.00M", "-$3.00M", "0%", "1", "n/a", "$100.00", "$0", "$0"]);
  assert.deepEqual([entryText(null), entryText(58528.4), entryText(0.0023718), pnlParts(null).s, pnlParts(0).s, pnlParts(-0.2).s], ["n/a", "$58,528", "$0.002372", "n/a", "$0", "-$0.20"]);
  assert.deepEqual([pnlParts(0).tone, pnlParts(-0.2).tone, pnlParts(5e6).tone], [undefined, "down", "up"]);
});

test("layout: one line per row at every width (compact under 600 px); every row is a 24 px+ hit; labels never collide", () => {
  assert.equal(LONG_SHORT_STACK, 600);
  // the columns show where the page shows the wide server variant: a panel body of 880 px or more, a plot of 840
  assert.equal(LONG_SHORT_COLS, 840);
  for (const w of [1038, 878, 840, 839, 760, 520, 490, 358, 324]) {
    const m = layoutLongShort(INPUT, w);
    const cols = w >= LONG_SHORT_COLS;
    assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(m.nodes)), `${w}: finite`);
    assert.equal(m.hits.length, 10);
    for (const h of m.hits) assert.ok(h.h >= 24 && h.w === m.w);
    assert.equal(m.h, w < LONG_SHORT_STACK ? 328 : 348, `${w}: 30 px rows compact, 32 px from 600 (the columns add no height)`);
    // the column heads: Short, Long, Net, and on wide plots each side's average entry and uPnL, short first
    assert.deepEqual(
      texts(m, "t-cap").map((t) => t.s),
      cols ? ["Short", "Long", "Net", "Avg entry S", "Avg entry L", "uPnL S", "uPnL L"] : ["Short", "Long", "Net"],
    );
    // each row's net, signed and coloured by its sign
    assert.deepEqual(column(m, "Net"), INPUT.rows.map((r) => netSigned(r).s));
    const netX = texts(m, "t-cap").find((c) => c.s === "Net").x;
    for (const n of texts(m).filter((x) => x.c !== "t-cap" && x.x === netX)) assert.equal(n.c, netSigned(INPUT.rows.find((r) => netSigned(r).s === n.s)).c);
    if (cols) {
      // the columns, right aligned in 84 px each from the net's edge to the plot's
      assert.deepEqual(texts(m, "t-cap").slice(2).map((t) => m.w - t.x), [336, 252, 168, 84, 0]);
      assert.deepEqual(column(m, "Avg entry S"), INPUT.rows.map((r) => entryText(r.shortEntry)));
      assert.deepEqual(column(m, "Avg entry L"), INPUT.rows.map((r) => entryText(r.longEntry)));
      assert.deepEqual(column(m, "uPnL S"), INPUT.rows.map((r) => pnlParts(r.shortPnl).s));
      assert.deepEqual(column(m, "uPnL L"), INPUT.rows.map((r) => pnlParts(r.longPnl).s));
      // uPnL teal up, coral down; entries in label colour
      for (const n of texts(m).filter((x) => x.c !== "t-cap" && x.x >= m.w - 84)) assert.equal(n.c, n.s.startsWith("+") ? "t-pos" : n.s.startsWith("-") ? "t-neg" : "t-tick", n.s);
      for (const n of texts(m).filter((x) => x.c !== "t-cap" && (x.x === m.w - 252 || x.x === m.w - 168))) assert.equal(n.c, "t-lab", n.s);
      // the bars keep over 100 px a side for the largest
      const short = m.nodes.find((n) => n.k === "c0" && n.c === "m-short");
      assert.ok(barLen(short.d) >= 100, `${w}: BTC's short bar ${barLen(short.d)}`);
    }
    const all = texts(m).filter((t) => t.c !== "t-cap");
    const box = (t) => {
      const per = t.c === "t-tick" ? 6.6 : t.c === "t-coin" ? 8.6 : 7.2;
      const tw = t.s.length * per;
      return { x: t.a === "end" ? t.x - tw : t.x, y: t.y - 10, w: tw, h: 12 };
    };
    for (let i = 0; i < all.length; i++) {
      const b = box(all[i]);
      assert.ok(b.x >= -1 && b.x + b.w <= m.w + 1, `${w}: ${all[i].s} inside the figure`);
      for (let j = i + 1; j < all.length; j++) assert.ok(!overlaps(b, box(all[j])), `${w}: ${all[i].s} / ${all[j].s}`);
    }
    // no sentences in the figure: every text 1 to 3 words (heads Short, Long, Net; coins; values; signed nets)
    for (const t of texts(m)) assert.ok(t.s.trim().split(/\s+/).length <= 3, `${w}: "${t.s}"`);
    // hover by row: a pointer anywhere in BTC's row picks BTC
    assert.equal(pickHit(m, 3, m.hits[0].y + 2), 0);
    assert.equal(pickHit(m, m.w - 3, m.hits[9].y + m.hits[9].h - 2), 9);
  }
  // the tooltip has every figure of the row at every width: each side's notional, average entry and uPnL
  for (const w of [1038, 520]) {
    assert.deepEqual(layoutLongShort(INPUT, w).hits[0].tip, {
      value: "Net short $244M",
      name: "BTC, 38 accounts",
      rows: [
        { key: "long", a: "$91.6M", b: "Long, 11 positions" },
        { a: "$64,680", b: "Long avg entry" },
        { a: "-$7.63M", b: "Long uPnL" },
        { key: "short", a: "$336M", b: "Short, 27 positions" },
        { a: "$68,827", b: "Short avg entry" },
        { a: "+$51.3M", b: "Short uPnL" },
        { a: "21%", b: "Long share" },
      ],
    });
  }
  // a side with no position has no entry or uPnL row
  const one = layoutLongShort({ rows: [split("Z", 0, 3e6, { longN: 0, longEntry: null })] }, 520).hits[0].tip;
  assert.deepEqual(one.rows.map((r) => r.b), ["Long, 0 positions", "Short, 1 position", "Short avg entry", "Short uPnL", "Long share"]);
});

test("the whale panel is dashboard style: tiles from the pure builder, nothing under the chart, the figure titled by its panel", () => {
  const whales = read(`${C}Whales.tsx`);
  // the source line and How to read this count the accounts that answered, not the 150 asked (a read may keep up to a
  // fifth unanswered; Dec 14, 2026 final review)
  assert.ok(whales.includes("longShortSource(d.accountsAnswered,") && whales.includes("accounts: d.accountsAnswered,"), "answered accounts");
  assert.ok(!whales.includes("accountsQueried"), "never the accounts asked");
  // the tiles come from the builder, over every coin (longShortTotals of the whole byCoin), through WhaleTiles (StatTiles)
  assert.match(whales, /tiles=\{ls && ls\.rows\.length && lsTotals \? <WhaleTiles tiles=\{longShortTiles\(lsTotals\)\} \/> : undefined\}/);
  assert.match(whales, /const lsTotals = d && ls \? longShortTotals\(d\.byCoin, ls\.rows, /);
  // the source line names the coins drawn of all the accounts hold
  assert.match(whales, /<WhoLine parts=\{longShortSource\(d\.accountsAnswered, ls\.rows\.length, d\.byCoin\.length\)\} \/>/);
  // the liquidation levels panel is gone (hub v3: the sentiment section replaced it)
  assert.ok(!/LiqLevels|liqCoins|title="Liquidation levels"/.test(whales), "no liquidation levels panel");
  assert.ok(!existsSync(new URL(`../${C}charts/LiqLevels.tsx`, import.meta.url)), "the liquidation chart is gone");
  // the figure's svg title is its panel's title
  assert.match(whales, /<LongShortChart rows=\{ls\.rows\} question="Long vs short"/);
  // empty states are a few words (no sentences)
  const empties = [...whales.matchAll(/-empty">\s*(?:\{d \? )?<p>([^<]*)<\/p>/g)].map((m) => m[1]);
  assert.ok(empties.includes("No open whale positions"), "the long vs short empty state");
  for (const t of empties) assert.ok(t.split(" ").length <= 4, t);
});

test("no market number is written into a whale component: every figure on the panel comes from the data", () => {
  const files = ["Whales.tsx", "charts/LongShortChart.tsx", "charts/WhaleWords.tsx"];
  for (const f of files) {
    const src = read(`${C}${f}`)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const bad = src.match(/["'`>][^"'`<]*?(?:\$\d|\d+(?:\.\d+)?%|\b\d+(?:\.\d+)?[KMB]\b)[^"'`<]*/g) ?? [];
    assert.deepEqual(bad, [], `${f}: a number written in`);
  }
});
