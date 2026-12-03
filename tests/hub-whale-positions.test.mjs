// Largest open positions (BUILD-SPEC 7.4) on the real Dec 2, 2026 reads: the stat tiles over the table and its "How
// to read this"; plus the whale section's dashboard shape, read from the sources: tiles from the pure builders in
// every panel, no market number written into a component, each figure titled by its panel.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { POSITIONS_FIRST, POSITIONS_ROWS, positionsHow, positionsTiles } from "../lib/hub/charts/positions.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";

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
const ROWS = DATA.positions.slice(0, POSITIONS_ROWS);
const pos = (side, notionalUsd, coin = "BTC", unrealizedPnlUsd = 0) => ({ address: "0x" + "5".repeat(40), coin, side, size: 1, notionalUsd, entryPx: 1, markPx: 1, unrealizedPnlUsd, leverage: 1, leverageType: "cross", liquidationPx: null });

test("stat tiles: of the 10 largest positions how many are shorts, their notional and their unrealized PnL", () => {
  assert.equal(ROWS.length, 25);
  assert.deepEqual(positionsTiles(ROWS), [
    { label: "Top 10 shorts", key: "short", value: "7 of 10" },
    { label: "Top 10 notional", value: "$389M" },
    { label: "Top 10 uPnL", value: "+$35.3M", tone: "up" },
  ]);
  // the same numbers counted here from the rows: largest first (a $53.5M BTC short), 7 shorts among the first 10
  const top = ROWS.slice(0, POSITIONS_FIRST);
  assert.equal(top.filter((p) => p.side === "short").length, 7);
  assert.equal((top.reduce((s, p) => s + p.notionalUsd, 0) / 1e6).toFixed(0), "389");
  assert.equal((top.reduce((s, p) => s + p.unrealizedPnlUsd, 0) / 1e6).toFixed(1), "35.3");
  assert.deepEqual([top[0].coin, top[0].side, (top[0].notionalUsd / 1e6).toFixed(1)], ["BTC", "short", "53.5"]);
  for (let i = 1; i < ROWS.length; i++) assert.ok(ROWS[i - 1].notionalUsd >= ROWS[i].notionalUsd);
  // fewer than 10 rows: counted over what there is (a loss in the short colour); none: no tiles (the empty state)
  assert.deepEqual(positionsTiles([pos("long", 3e6, "ETH", 1e5), pos("short", 2e6, "BTC", -4e5)]), [
    { label: "Top 2 shorts", key: "short", value: "1 of 2" },
    { label: "Top 2 notional", value: "$5.00M" },
    { label: "Top 2 uPnL", value: "-$300K", tone: "down" },
  ]);
  assert.deepEqual(positionsTiles([]), []);
  for (const t of positionsTiles(ROWS)) assert.ok(t.label.split(" ").length <= 4 && !/:/.test(t.label), t.label);
});

test("How to read this: data lines, how many positions are tracked and shown, what leverage is", () => {
  const how = positionsHow(DATA.positionsTotal, ROWS.length);
  assert.deepEqual(how, [
    { term: "Tracked", text: "947 positions" },
    { term: "Shown", text: "top 25 by notional" },
    { term: "Leverage", text: "the account's setting, cross or isolated" },
  ]);
  for (const h of how) {
    assert.ok(!/[.!?]$/.test(h.text) && h.text.split(/\s+/).length <= 6, `${h.term}: a data line`);
    assert.ok(!/[–—]/.test(h.text));
  }
});

test("whale panels are dashboard style: tiles from the pure builders, nothing under the chart, figures titled by their panel", () => {
  const whales = read(`${C}Whales.tsx`);
  const liq = read(`${C}charts/LiqLevels.tsx`);
  // every panel's tiles come from its builder, through WhaleTiles (StatTiles)
  assert.match(whales, /tiles=\{ls && ls\.rows\.length \? <WhaleTiles tiles=\{longShortTiles\(ls\)\} \/> : undefined\}/);
  assert.match(whales, /tiles=\{d && traders\.length \? <WhaleTiles tiles=\{topTradersTiles\(d\.topTraders\.rows, d\.holdings\)\} \/> : undefined\}/);
  assert.match(whales, /<WhaleTiles tiles=\{positionsTiles\(rows\)\} \/>/);
  // the liquidation chart (its tiles follow the coin switch): the tiles' row with the switch at its end, then the
  // figures, then the closed disclosures, in that order; no paragraph but the empty state
  const order = ['className="c-top"', "<WhaleTiles tiles={liqTiles(input)} />", 'className="ctrls"', "liq-row", "<ChartMore"].map((s) => liq.indexOf(s));
  assert.ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), `order ${order}`);
  assert.deepEqual([...liq.matchAll(/<p\b[^>]*>([^<]*)/g)].map((m) => m[1]), ["No open whale positions"]);
  assert.ok(!/liqOffChart|liq-off/.test(liq + read("app/(swarm)/swarm/hub/charts-whales.css")), "the off-chart line lives in How to read this");
  // each figure's svg title is its panel's title (the price figure names its coin)
  assert.match(liq, /question="Liquidation levels"/);
  assert.match(whales, /<LongShortChart rows=\{ls\.rows\} question="Long vs short"/);
  assert.match(whales, /<TopTraders rows=\{shown\} links=\{[^}]*\} question="Top traders"/);
  // the positions table: real headers, no per-cell labels (a phone hides columns instead), its info as data lines
  assert.match(whales, /const COLS = \["#", "Account", "Coin", "Side", "Notional", "Entry", "uPnL", "Leverage", "Liq\. price"\];/);
  assert.match(whales, /<HowTo items=\{positionsHow\(d\.positionsTotal, rows\.length\)\} \/>/);
  assert.ok(!/className="k"|className=\{?"r-ph/.test(whales), "no card labels in the cells");
  // empty states are a few words (no sentences)
  for (const [, t] of [...(whales + liq).matchAll(/-empty">\s*(?:\{d \? )?<p>([^<]*)<\/p>/g)]) assert.ok(t.split(" ").length <= 4, t);
});

test("no market number is written into a whale component: every figure on the panels comes from the data", () => {
  const files = ["Whales.tsx", "charts/LiqLevels.tsx", "charts/LongShortChart.tsx", "charts/TopTraders.tsx", "charts/WhaleWords.tsx"];
  for (const f of files) {
    const src = read(`${C}${f}`)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const bad = src.match(/["'`>][^"'`<]*?(?:\$\d|\d+(?:\.\d+)?%|\b\d+(?:\.\d+)?[KMB]\b)[^"'`<]*/g) ?? [];
    assert.deepEqual(bad, [], `${f}: a number written in`);
  }
});
