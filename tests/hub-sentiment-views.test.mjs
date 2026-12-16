// The Fear & Greed panel's views (Dec 15, 2026; Jesus: "on fear & greed index part you should have a toggle there to go
// to some other key analytics, but not have people have to scroll down to do so"): the tabs and the CSS that switches
// the views (lib/hub/charts/sntViews.ts, charts/SntTabs.tsx, SentimentSection.tsx, charts-sentiment.css), the Perps
// view on the real marks read of Dec 14, 2026 (tests/fixtures/hub/hl-meta-ctxs-2026-12-14.json.gz, funding included;
// lib/hub/hyperliquid.ts perpRates, lib/hub/charts/perps.ts), and the ETH/BTC view on Hyperliquid's ETH daily candles
// read Dec 15, 2026, 19:25 UTC (hl-eth-1d-2026-12-15.json.gz, from Feb 26, 2023 as the read asks) over the BTC daily
// candles of Dec 3, 2026 (hl-btc-1d-2026-12-03.json.gz; lib/hub/charts/ethBtc.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseCandles } from "../lib/hub/candles.ts";
import { btcDays } from "../lib/hub/fng.ts";
import { parseMarks, perpRates } from "../lib/hub/hyperliquid.ts";
import { SNT_VIEWS } from "../lib/hub/charts/sntViews.ts";
import { direction } from "../lib/hub/format.ts";
import {
  HOURS_A_YEAR,
  PERPS_KEYS,
  PERPS_LEFT_OUT,
  PERPS_TOP,
  PERPS_UNIT,
  RESTING_RATE,
  chartRows,
  fundingTone,
  hourPct,
  layoutPerps,
  perpRows,
  perpsAnswer,
  perpsHow,
  perpsSummary,
  perpsTable,
  yearPct,
  yearly,
} from "../lib/hub/charts/perps.ts";
import {
  AVG_DAYS,
  ETH_BTC_DEFAULT,
  ETH_FROM,
  ethBtcAnswer,
  ethBtcDown,
  ethBtcHow,
  ethBtcSeries,
  ethBtcStats,
  ethBtcTable,
  ethRangePoints,
  ethRatioDays,
  ethRatioText,
  layoutEthBtc,
  liveEthBtc,
  volText,
} from "../lib/hub/charts/ethBtc.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const HUB = "app/(swarm)/swarm/hub/";
const DAY = 86_400_000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const words = (s) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;

// ---------- the views and their switch

test("views: at most five, Fear & Greed first, ids letters only and unique, labels short", () => {
  assert.ok(SNT_VIEWS.length >= 2 && SNT_VIEWS.length <= 5);
  assert.equal(SNT_VIEWS[0].id, "fng");
  assert.equal(SNT_VIEWS[0].label, "Fear & Greed");
  assert.deepEqual(SNT_VIEWS.map((v) => v.id), ["fng", "perps", "ethbtc"]);
  assert.equal(new Set(SNT_VIEWS.map((v) => v.id)).size, SNT_VIEWS.length);
  for (const v of SNT_VIEWS) {
    assert.match(v.id, /^[a-z]+$/);
    assert.ok(words(v.label) <= 3 && (!v.short || words(v.short) === 1), v.label);
  }
});

test("tabs: native radios in labels, the first checked by the server, nothing remembered, no JavaScript needed", () => {
  const tabs = read(`${HUB}_components/charts/SntTabs.tsx`);
  assert.ok(!/^["']use client["']/.test(tabs), "a server component");
  assert.ok(!/\buse(State|Effect|Ref|Memo|Callback)\b|localStorage|sessionStorage|location\.hash|searchParams|onChange/.test(tabs), "no state, no persistence");
  assert.match(tabs, /<div className="snt-tabs" role="radiogroup" aria-label="View">/);
  assert.match(tabs, /<label className="snt-tab" key=\{v\.id\}>/);
  assert.match(tabs, /<input type="radio" name="snt-view" id=\{`snt-r-\$\{v\.id\}`\} value=\{v\.id\} defaultChecked=\{i === 0\} autoComplete="off" \/>/);
  // the short label is for sight only; the full one stays for screen readers
  assert.match(tabs, /<span className="snt-tl">\{v\.label\}<\/span>\s*<span className="snt-tsh" aria-hidden="true">/);
});

test("section: tabs first, the views stacked in one cell, the macro calendar under every view, the title following", () => {
  const src = read(`${HUB}_components/SentimentSection.tsx`);
  assert.ok(!/^["']use client["']/.test(src), "a server component");
  const at = (s) => {
    const i = src.indexOf(s);
    assert.ok(i >= 0, s);
    return i;
  };
  const tabs = at("<SntTabs views={SNT_VIEWS} />");
  const stack = at('<div className="snt-vs">');
  const mac = at('<div className="snt-mac">');
  assert.ok(tabs < stack && stack < mac, "tabs, then the views, then the macro calendar");
  assert.ok(at("<MacroTable renderedAt={renderedAt} />") > mac);
  // one figure per view, in the views' order, each labelled by its own title span
  let last = stack;
  for (const v of SNT_VIEWS) {
    const i = at(`<figure className="c-body snt-v" data-v="${v.id}" aria-labelledby={\`\${PANEL_ID}-t-${v.id}\`}>`);
    assert.ok(i > last && i < mac, v.id);
    last = i;
  }
  assert.match(src, /<span key=\{v\.id\} className="snt-t" data-v=\{v\.id\} id=\{`\$\{PANEL_ID\}-t-\$\{v\.id\}`\}>/);
  assert.match(src, /const PANEL_ID = "sentiment-btc";/);
  // the macro calendar left the Fear & Greed chart (it would show under one view only)
  assert.ok(!/MacroTable/.test(read(`${HUB}_components/charts/SentimentChart.tsx`).replace(/\/\/.*$|\/\*[\s\S]*?\*\/|^\s*\*.*$/gm, "")));
  // the page stays static: the views' reads are cached loaders, nothing request-time
  assert.match(src, /await Promise\.all\(\[getPerpRates\(\), getEthDaily\(\)\]\)/);
  // a panel title may be one span per view
  assert.match(read(`${HUB}_components/PanelShell.tsx`), /\n  title: ReactNode;\n/);
});

test("CSS: one rule set per view id, in step with SNT_VIEWS, :has() only inside @supports, never gold", () => {
  const css = read(`${HUB}charts-sentiment.css`);
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const sup = code.indexOf("@supports selector(:has(*)) {");
  assert.ok(sup > 0);
  // every :has() rule sits in the @supports block (an older browser keeps Fear & Greed alone, tabs hidden)
  const before = code.slice(0, sup);
  assert.ok(!/:has\(/.test(before.replace(/\.panel:has[^{]*\{[^}]*\}/g, "")), "no view :has() rule outside @supports");
  const block = code.slice(sup);
  const ids = new Set([...block.matchAll(/#snt-r-([a-z]+)/g)].map((m) => m[1]));
  assert.deepEqual([...ids].sort(), SNT_VIEWS.map((v) => v.id).sort(), "the CSS knows exactly the views there are");
  for (const { id } of SNT_VIEWS) {
    // the checked view shows only in a panel with data (the Unavailable cover keeps the body hidden)
    assert.ok(block.includes(`.snt[data-state="ok"]:has(#snt-r-${id}:checked) .snt-vs > .snt-v[data-v="${id}"]`), `${id}: shown`);
    assert.ok(block.includes(`.snt:has(#snt-r-${id}:checked) .snt-t[data-v="${id}"]`), `${id}: title`);
    assert.ok(block.includes(`.snt:not(:has(#snt-r-${id}:checked)) .snt-v[data-v="${id}"] details[open] > :not(summary)`), `${id}: hidden view's open disclosure`);
    assert.ok(block.includes(`.snt:has(#snt-r-${id}:checked):has(.snt-v[data-v="${id}"] details.tv[open]) .snt-mac`), `${id}: macro makes way`);
  }
  // each rule's selector list is all :has() selectors or none (a list mixing them would be dropped whole where :has()
  // cannot be read)
  for (const [, sel] of code.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const parts = sel.split(",").map((s) => s.trim()).filter(Boolean);
    const has = parts.filter((p) => p.includes(":has("));
    assert.ok(has.length === 0 || has.length === parts.length, `mixed selector list: ${sel.trim().slice(0, 80)}`);
  }
  // the views stack in one grid cell and hide by visibility (the cell keeps the tallest view's height)
  assert.match(code, /\.snt-vs \{ display: grid; \}/);
  assert.match(code, /\.snt-vs > \.snt-v \{ grid-area: 1 \/ 1;/);
  assert.match(block, /\.snt-vs > \.snt-v \{ visibility: hidden; \}/);
  // tab targets: 44 px
  assert.match(code, /\.snt-tab \{[^}]*height: 44px; min-width: 44px;/);
  // the full labels on every phone the hub is built for (a 320 px phone's body is 288 px): "F&G" only below that
  assert.match(code, /@container \(max-width: 269px\) \{\s*\.snt-tl \{ position: absolute;/);
  // a live value's room stays one grid cell, never a wrapping row of invisible copies
  assert.match(code, /\.snt \.tile-nr \{ display: inline-grid; \}/);
  assert.ok(!/gold|#F5C542|#D99A1E/i.test(code));
  // without JavaScript the range buttons are a label of the range drawn (the checked one), as in the Bittensor section
  assert.match(code, /html:not\(\[data-js\]\) \.snt \.seg button\[aria-checked="false"\] \{ display: none; \}/);
  assert.match(code, /html:not\(\[data-js\]\) \.snt \.seg button \{ pointer-events: none; cursor: default; \}/);
  // the inert rule went with the macro calendar's move out of the figure
  assert.ok(!/\.c-body:has\(details\.tv\[open\]\) \.mac/.test(code));
  // a perp's name never breaks inside the word in the Perps table (review, Dec 15, 2026: "HYP" over "E" on phones, the
  // table view's text cells may break anywhere), as the crypto heatmap's table keeps its names whole
  assert.match(code, /\.snt-v\[data-v="perps"\] \.tv tbody th \{ white-space: nowrap; overflow-wrap: normal; \}/);
});

// ---------- Perps

const META = gz("hl-meta-ctxs-2026-12-14.json.gz");

test("perpRates: each listed perp's hourly funding by name, never throws, never guesses", () => {
  const rates = perpRates(META);
  const [meta, ctxs] = META;
  const listed = meta.universe.filter((u) => !u.isDelisted).length;
  assert.equal(listed, 179);
  assert.equal(rates.length, 179);
  const byName = new Map(rates);
  assert.equal(byName.get("BTC"), 0.0000031939);
  assert.equal(byName.get("ETH"), -1.514e-7);
  // paired by position in the answer, kept by name; a delisted perp is left out
  const i = meta.universe.findIndex((u) => u.name === "SOL");
  assert.equal(byName.get("SOL"), Number(ctxs[i].funding));
  for (const u of meta.universe.filter((x) => x.isDelisted)) assert.ok(!byName.has(u.name) || meta.universe.some((x) => x.name === u.name && !x.isDelisted), u.name);
  // about 3.5 KB in the marks entry
  assert.ok(JSON.stringify(rates).length < 4500, `${JSON.stringify(rates).length} bytes`);
  // a changed format gives fewer rows, never a throw (the marks are what fails a read)
  for (const bad of [null, {}, [], [1, 2], [{ universe: [] }, [1]], "x"]) assert.deepEqual(perpRates(bad), []);
  const junk = structuredClone(META);
  junk[1][0].funding = "abc";
  junk[1][1].funding = "1e-5";
  junk[1][2].funding = null;
  const kept = new Map(perpRates(junk));
  for (const k of [0, 1, 2]) assert.ok(!kept.has(junk[0].universe[k].name), junk[0].universe[k].name);
  assert.equal(kept.size, 176);
});

test("perps: totals and funding from the marks read (Dec 14, 2026)", () => {
  const marks = parseMarks(META);
  const rows = perpRows(marks.coins, perpRates(META));
  // every listed perp but TAO's (the TAO perp panel went on Dec 15, 2026; TAO lives in the Bittensor section)
  assert.deepEqual(PERPS_LEFT_OUT, ["TAO"]);
  assert.ok(marks.coins.some((c) => c.coin === "TAO") && !rows.some((r) => r.coin === "TAO"));
  assert.equal(rows.length, 178);
  // largest open interest first, open interest in USD as the crypto heatmap sizes it (size x mark)
  assert.deepEqual(rows.slice(0, 6).map((r) => r.coin), ["BTC", "HYPE", "ETH", "SOL", "ZEC", "XRP"]);
  for (let k = 1; k < rows.length; k++) assert.ok((rows[k - 1].oi ?? -1) >= (rows[k].oi ?? -1));
  const btc = marks.coins.find((c) => c.coin === "BTC");
  assert.equal(rows[0].oi, btc.openInterest * btc.markPx);
  const s = perpsSummary(rows);
  // independent sums
  let oi = 0;
  let vol = 0;
  let w = 0;
  let neg = 0;
  for (const c of marks.coins) {
    if (c.coin === "TAO") continue;
    oi += c.openInterest * c.markPx;
    vol += c.dayNtlVlm;
  }
  for (const r of rows) {
    w += r.rate * r.oi;
    if (r.rate < 0) neg++;
  }
  assert.ok(Math.abs(s.oi - oi) < 1e-3 && Math.abs(s.vol - vol) < 1e-3);
  assert.equal(s.nOi, 178);
  assert.equal(s.nRate, 178);
  assert.equal(s.negative, neg);
  assert.equal(s.negative, 51);
  assert.equal(s.positive, 127);
  assert.ok(Math.abs(s.weighted - w / oi) < 1e-15);
  // as the tiles write them
  assert.equal(yearPct(yearly(s.weighted)), "+3.62%");
  assert.equal(yearPct(yearly(s.btc)), "+2.80%");
  assert.equal(yearPct(yearly(s.eth)), "-0.13%");
  assert.equal(hourPct(s.btc), "+0.00032%");
  // the resting rate: 0.01% every 8 hours
  assert.equal(HOURS_A_YEAR, 8760);
  assert.equal(yearPct(yearly(RESTING_RATE)), "+10.95%");
  assert.equal(hourPct(RESTING_RATE), "+0.00125%");
  // a tiny rate keeps its sign and two significant digits
  assert.equal(yearPct(4e-5), "+0.004%");
  assert.equal(yearPct(null), "n/a");
});

test("perps chart: the largest perps by open interest, a bar each from zero, the Fear & Greed chart's heights", () => {
  const rows = perpRows(parseMarks(META).coins, perpRates(META));
  for (const [w, n, h] of [
    [1000, PERPS_TOP.wide, 398],
    [760, PERPS_TOP.wide, 398],
    [324, PERPS_TOP.phone, 278],
    [254, PERPS_TOP.phone, 278],
  ]) {
    const m = layoutPerps(rows, w);
    assert.equal(m.w, w);
    assert.equal(m.h, h, `height at ${w}`);
    assert.equal(m.hitMode, "y");
    assert.equal(m.hits.length, n);
    assert.deepEqual(chartRows(rows, w).map((r) => r.coin), rows.slice(0, n).map((r) => r.coin));
    // every row is at least 24 px tall, inside the frame, and every text inside the width
    for (const hit of m.hits) assert.ok(hit.h >= 24 && hit.y >= 0 && hit.y + hit.h <= h, `${w}: ${hit.key}`);
    for (const t of m.nodes.filter((x) => x.t === "text")) assert.ok(t.x >= 0 && t.x <= w, `${w}: ${t.s} at ${t.x}`);
    // a bar in the long token when longs pay, the short token when shorts pay; the zero line and the resting rate line
    const bars = m.nodes.filter((x) => x.t === "path");
    for (const b of bars) {
      const r = rows[Number(b.k.slice(1))].rate;
      assert.equal(b.c, r > 0 ? "m-long" : "m-short", b.k);
    }
    assert.equal(m.nodes.filter((x) => x.c === "viz-axis").length, 1);
    assert.equal(m.nodes.filter((x) => x.c === "viz-ref").length, 1);
    // never gold, no dashes
    assert.ok(!/gold|dash/.test(JSON.stringify(m)));
  }
  // the bars go left of zero for shorts paying: ETH (-0.13%) ends left of BTC's (+2.80%) start
  const m = layoutPerps(rows, 1000);
  const zero = m.nodes.find((x) => x.c === "viz-axis").x1;
  const rest = m.nodes.find((x) => x.c === "viz-ref").x1;
  assert.ok(rest > zero, "the resting rate is right of zero");
  const eth = m.nodes.find((x) => x.t === "text" && x.c === "t-lab halo" && x.k === "p2");
  assert.equal(eth.s, "-0.13%");
  // the value labels are drawn after both lines (their halo keeps the resting line out of the text)
  const lastLine = m.nodes.findLastIndex((x) => x.t === "line");
  assert.ok(m.nodes.every((x, i) => x.c !== "t-lab halo" || i > lastLine));
  assert.equal(eth.a, "end");
  assert.ok(eth.x < zero);
  // the tooltip: the rate a year, who pays, the rate an hour, open interest and volume
  const tip = m.hits[0].tip;
  assert.equal(tip.value, "+2.80% a year");
  assert.equal(tip.name, "BTC, funding this hour");
  assert.deepEqual(
    tip.rows.map((r) => r.a),
    ["Longs pay shorts", "+0.00032%", "$2.02B", "$1.98B"],
  );
  assert.equal(tip.rows[0].key, "long");
  // nothing to draw: the frame and one line
  const empty = layoutPerps([], 1000);
  assert.equal(empty.h, 398);
  assert.equal(empty.hits.length, 0);
});

test("perps tiles: funding coloured from the rate a year they show, as each bar is (review, Dec 15, 2026)", () => {
  const rows = perpRows(parseMarks(META).coins, perpRates(META));
  const s = perpsSummary(rows);
  // Dec 14, 2026: +3.62% and +2.80% a year, longs pay; ETH -0.13%, shorts pay. On the hourly fraction at two decimals of
  // a percent each read flat (the tiles stayed white below 43.8% a year)
  assert.equal(fundingTone(s.weighted), "long");
  assert.equal(fundingTone(s.btc), "long");
  assert.equal(fundingTone(s.eth), "short");
  for (const x of [s.weighted, s.btc, s.eth]) assert.equal(direction(x, 2), "flat", "the old rule's reading");
  // the review's rates: resting 10.95%, -34.08%, 43.80% a year; a tiny rate keeps its colour as it keeps its sign
  assert.equal(fundingTone(RESTING_RATE), "long");
  assert.equal(fundingTone(-0.0000389), "short");
  assert.equal(fundingTone(0.00005), "long");
  assert.equal(fundingTone(4e-5 / HOURS_A_YEAR), "long");
  assert.equal(yearPct(yearly(4e-5 / HOURS_A_YEAR)), "+0.004%");
  for (const x of [0, -0, null, undefined, NaN, Infinity]) assert.equal(fundingTone(x), undefined, String(x));
  // every perp: the colour follows the sign the tile writes and the class its bar gets
  const bars = new Map(layoutPerps(rows, 1000).nodes.filter((x) => x.t === "path").map((b) => [rows[Number(b.k.slice(1))].coin, b.c]));
  for (const r of rows) {
    const text = yearPct(yearly(r.rate));
    const tone = fundingTone(r.rate);
    assert.equal(tone, text.startsWith("+") ? "long" : text.startsWith("-") ? "short" : undefined, `${r.coin} ${text}`);
    if (bars.has(r.coin)) assert.equal(bars.get(r.coin), `m-${tone}`, r.coin);
  }
  // the view uses it for both funding tiles, and no longer judges the hourly fraction
  const view = read(`${HUB}_components/charts/PerpsView.tsx`);
  assert.match(view, /label: "Avg funding", value: year\(s\.weighted\), tone: fundingTone\(s\.weighted\),/);
  assert.match(view, /label: "BTC funding", value: year\(s\.btc\), tone: fundingTone\(s\.btc\),/);
  assert.ok(!/direction\(/.test(view));
});

test("perps: summary sentence, table of every perp, How lines, keys and unit", () => {
  const rows = perpRows(parseMarks(META).coins, perpRates(META));
  const s = perpsSummary(rows);
  assert.equal(
    perpsAnswer(rows, s),
    "Funding a year of the 12 largest Hyperliquid perps by open interest: 5 at the resting rate of +10.95%, shorts pay on ETH, XRP, XMR, AAVE; 51 of 178 listed perps have negative funding.",
  );
  // the summary tells what the svg at each width draws: 12 rows wide, 10 on a phone (review, Dec 15, 2026: a phone
  // heard "12 largest" under a chart of 10)
  for (const w of [1000, 760, 324, 254]) {
    const m = layoutPerps(rows, w);
    const said = perpsAnswer(rows, s, m.w);
    assert.match(said, new RegExp(`^Funding a year of the ${m.hits.length} largest `), `${w}`);
    const neg = chartRows(rows, m.w).filter((r) => r.rate < 0).map((r) => r.coin);
    assert.ok(said.includes(neg.length ? `shorts pay on ${neg.join(", ")};` : "none where shorts pay"), `${w}: ${said}`);
  }
  // the view hands ChartFigure the summary as a function of the width, and ChartFigure asks it at the width it draws
  assert.match(read(`${HUB}_components/charts/PerpsView.tsx`), /const answer = useCallback\(\(w: number\) => perpsAnswer\(rows, s, w\), \[rows, s\]\);/);
  const fig = read(`${HUB}_components/charts/ChartFigure.tsx`);
  assert.match(fig, /answer: string \| \(\(width: number\) => string\);/);
  assert.match(fig, /<ChartSvg model=\{model\} ids=\{`\$\{id\}-x`\} question=\{question\} answer=\{say\(model\.w\)\}/);
  assert.match(fig, /<ChartSvg key=\{i\} model=\{layout\(w\)\} ids=\{`\$\{id\}-v\$\{i \+ 1\}`\} question=\{question\} answer=\{say\(w\)\}/);
  const t = perpsTable(rows, Date.UTC(2026, 11, 14, 21, 0));
  assert.equal(t.rows.length, 178);
  assert.deepEqual(t.rows[0], ["BTC", "+2.80%", "+0.00032%", "$2.02B", "$1.98B"]);
  assert.deepEqual(t.columns.map((c) => c.label), ["Perp", "Funding a year", "An hour", "Open interest", "Volume 24H"]);
  assert.match(t.caption, /Dec 14, 21:00 UTC/);
  const how = perpsHow(s, Date.UTC(2026, 11, 14, 21, 0));
  assert.deepEqual(how.find((h) => h.term === "Shorts pay"), { term: "Shorts pay", text: "51 of 178 perps" });
  assert.deepEqual(how.find((h) => h.term === "Resting rate"), { term: "Resting rate", text: "+0.00125% an hour, +10.95% a year" });
  for (const h of how) assert.ok(!/[–—]/.test(h.text) && h.text.length < 100, h.text);
  for (const k of Object.values(PERPS_KEYS)) assert.ok(words(k) <= 2, k);
  assert.equal(PERPS_UNIT, "Funding, % a year");
});

test("the marks entry carries the funding rates at no new request, as hub-marks-v5 (Dec 16, 2026); ETH's daily read is hourly", () => {
  const src = read("lib/hub/sources.ts");
  assert.match(src, /return sized\("marks", \{ data: parseMarks\(raw\), asOf, perps: perpRates\(raw\) \}\);/);
  // v5: without TAO's perp context and with the rates, so no v4 entry (main's, without the rates) is ever read
  assert.match(src, /\["hub-marks-v5"\]/);
  assert.ok(!/hub-marks-v4"/.test(src));
  // one read of the entry per render, shared by the marks and the rates
  assert.match(src, /const marksEntry = cache\(\(\): Promise<MarksEntry> => marksCached\(\)\);/);
  assert.match(src, /export const getMarks = cache\(\(\): Promise<SourceResult<MarksData>> => settle\("marks", "Hyperliquid", \(\) => marksEntry\(\), "marks"\)\);/);
  assert.match(src, /export const getPerpRates = cache\(/);
  // an entry written before the funding rates fails as "not-built" (Hyperliquid answered); an empty list is a failure
  assert.match(src, /if \(!Array\.isArray\(e\.perps\)\) throw Object\.assign\(new Error\("[^"]+"\), \{ name: "NotBuilt" \}\);/);
  assert.match(src, /if \(!e\.perps\.length\) throw new Error\(/);
  assert.match(src, /e && e\.name === "NotBuilt" \? "not-built"/);
  assert.equal((src.match(/type: "metaAndAssetCtxs"/g) || []).length, 1, "still one metaAndAssetCtxs request");
  // the entry as stored on the Dec 14 answer: 21,858 bytes for the marks, 25,482 with the rates (the weight table's
  // 25 KB); a 13 digit read time as every real one
  const at = Date.UTC(2026, 11, 14, 12);
  assert.equal(JSON.stringify({ data: parseMarks(META), asOf: at }).length, 21_858);
  assert.equal(JSON.stringify({ data: parseMarks(META), asOf: at, perps: perpRates(META) }).length, 25_482);
  const snt = read("lib/hub/sources-sentiment.ts");
  assert.match(snt, /hlInfo\(\{ type: "candleSnapshot", req: \{ coin: "ETH", interval: "1d", startTime: ETH_FROM, endTime: now \} \}, undefined, 15_000\)/);
  assert.match(snt, /\["hub-hl-eth-1d-v1"\],\n  \{ revalidate: 3600, tags: \["hub-sentiment"\] \},/);
  assert.match(snt, /return ethCached\(day\)\.catch\(\(\) => ethCached\(prev\)\);/);
  assert.equal(ETH_FROM, Date.UTC(2023, 1, 26));
  // ETH's read starts with the page's own sources and the view awaits the same read (React cache), so its hourly
  // refresh runs beside them, never after them (review, Dec 15, 2026: up to 30 s more past the 45 s history budget)
  assert.match(snt, /export const getEthDaily = cache\(/);
  assert.match(snt, /export function preloadEthDaily\(\): void \{\n  void getEthDaily\(\);\n\}/);
  const page = read(`${HUB}page.tsx`);
  const pre = page.indexOf("  preloadEthDaily();\n");
  assert.ok(pre > 0 && pre < page.indexOf("await Promise.all(["), "started before the page awaits its sources");
});

// ---------- ETH/BTC

const ETH = btcDays(parseCandles(gz("hl-eth-1d-2026-12-15.json.gz")));
const BTC = btcDays(parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles));
const ETH_AT = Date.UTC(2026, 11, 15, 19, 25);
const BTC_AT = Date.UTC(2026, 11, 3, 21, 47);

test("ETH daily read: traded days from Feb 26, 2023, about 20 KB", () => {
  assert.equal(ETH.length, 1389);
  assert.equal(ETH[0][0], day("2023-02-26"));
  assert.equal(ETH[ETH.length - 1][0], day("2026-12-15"));
  assert.ok(JSON.stringify({ days: ETH }).length < 25_000);
});

test("ETH/BTC series: completed days both reads have, the ratio of the same day's closes, the 200D average", () => {
  const s = ethBtcSeries(ETH, ETH_AT, BTC, BTC_AT);
  assert.ok(s);
  const days = ethRatioDays(s);
  // BTC was read Dec 3, 21:47 UTC: Dec 3 had not ended, so Dec 2 is the last day both have
  assert.equal(days[0].day, day("2023-02-26"));
  assert.equal(days[days.length - 1].day, day("2026-12-02"));
  const e = new Map(ETH);
  const b = new Map(BTC);
  for (const d of [days[0], days[400], days[days.length - 1]]) {
    assert.equal(d.eth, e.get(d.day));
    assert.equal(d.btc, b.get(d.day));
    assert.equal(d.r, e.get(d.day) / b.get(d.day));
  }
  // the 200D average: the mean of the last 200 ratios, null before 200
  assert.equal(days[AVG_DAYS - 2].avg, null);
  const k = days.length - 1;
  const mean = days.slice(k - AVG_DAYS + 1, k + 1).reduce((a, d) => a + d.r, 0) / AVG_DAYS;
  assert.ok(Math.abs(days[k].avg - mean) < 1e-12);
  // nothing shared: null
  assert.equal(ethBtcSeries(ETH, ETH_AT, [], BTC_AT), null);
  // a day counts once it has ended for both reads
  const early = ethBtcSeries(ETH, Date.UTC(2026, 11, 2, 23, 59), BTC, BTC_AT);
  assert.equal(ethRatioDays(early).at(-1).day, day("2026-12-01"));
});

test("ETH/BTC stats: now, 24H change, anchors that read n/a when missing, 200D, 1Y high, 30D volatility", () => {
  const days = ethRatioDays(ethBtcSeries(ETH, ETH_AT, BTC, BTC_AT));
  const at = Date.UTC(2026, 11, 3, 21, 0);
  const pair = { eth: 1500, btc: 50_000, at, ethPrev: 1480, btcPrev: 50_500 };
  const s = ethBtcStats(days, pair);
  assert.equal(s.today, day("2026-12-03"));
  assert.equal(s.now.r, 0.03);
  assert.ok(Math.abs(s.now.ch24 - (1500 / 1480 / (50_000 / 50_500) - 1)) < 1e-15);
  const by = new Map(days.map((d) => [d.day, d]));
  // two windows, so the split tile's values fit a 320 px phone and a fifth of a wide panel
  assert.deepEqual(s.changes.map((c) => c.key), ["30D", "1Y"]);
  for (const c of s.changes) {
    const from = by.get(c.day);
    assert.ok(from, c.key);
    assert.ok(Math.abs(c.change - (0.03 / from.r - 1)) < 1e-15, c.key);
  }
  assert.equal(s.changes[1].day, day("2025-12-03"));
  // the 1Y high is the highest ratio of the 365 completed days before today
  const year = days.filter((d) => d.day >= s.today - 365 && d.day < s.today);
  const hi = year.reduce((a, d) => (d.r > a.r ? d : a));
  assert.equal(s.high.day, hi.day);
  assert.ok(Math.abs(s.fromHigh - (0.03 / hi.r - 1)) < 1e-15);
  assert.ok(Math.abs(s.vsAvg - (0.03 / days.at(-1).avg - 1)) < 1e-15);
  // 30D volatility: 30 daily log returns over consecutive days, sample SD times the square root of 365
  const last = days.slice(-31);
  const lr = last.slice(1).map((d, i) => Math.log(d.eth / last[i].eth));
  const m = lr.reduce((a, x) => a + x, 0) / 30;
  const sd = Math.sqrt((lr.reduce((a, x) => a + (x - m) ** 2, 0) / 29) * 365);
  assert.ok(Math.abs(s.vol.eth - sd) < 1e-12);
  assert.equal(s.vol.to, day("2026-12-02"));
  assert.equal(volText(s.vol.eth), `${Math.round(sd * 100)}%`);
  // a missing anchor day reads n/a, never another day's
  const gap = days.filter((d) => d.day !== s.today - 30);
  assert.equal(ethBtcStats(gap, pair).changes[0].change, null);
  // no price now: no ratio, no changes
  const none = ethBtcStats(days, null);
  assert.equal(none.now, null);
  assert.ok(none.changes.every((c) => c.change === null));
  assert.equal(none.today, day("2026-12-03"));
});

test("ETH/BTC points, chart, table, How and summary", () => {
  const days = ethRatioDays(ethBtcSeries(ETH, ETH_AT, BTC, BTC_AT));
  const pair = { eth: 1500, btc: 50_000, at: Date.UTC(2026, 11, 3, 21, 0), ethPrev: 1480, btcPrev: 50_500 };
  const s = ethBtcStats(days, pair);
  assert.equal(ETH_BTC_DEFAULT, "1Y");
  const p1 = ethRangePoints(days, s, "1Y");
  // the range starts on the close the tiles count from (today - 365, How's "1Y vs"), today's point is live, at the
  // mids, with yesterday's average
  assert.equal(p1.length, 366);
  assert.equal(p1[0].day, day("2025-12-03"));
  const y1 = s.changes.find((c) => c.key === "1Y");
  assert.equal(p1[0].day, y1.day);
  assert.equal(p1[0], y1.from);
  // the 1Y high is on the 1Y chart
  assert.ok(p1.some((d) => d === s.high));
  assert.deepEqual(p1.at(-1), { day: day("2026-12-03"), eth: 1500, btc: 50_000, r: 0.03, avg: days.at(-1).avg, live: true });
  assert.equal(ethRangePoints(days, s, "3M").length, 91);
  assert.equal(ethRangePoints(days, s, "3M")[0].day, day("2026-09-04"));
  assert.equal(ethRangePoints(days, s, "ALL").length, days.length + 1);
  // a price read before the last completed day ended adds no point
  const older = ethBtcStats(days, { ...pair, at: Date.UTC(2026, 11, 2, 23, 0) });
  assert.equal(ethRangePoints(days, older, "1Y").at(-1).live, undefined);
  for (const [w, h] of [
    [1000, 398],
    [760, 398],
    [324, 278],
    [254, 278],
  ]) {
    const m = layoutEthBtc(p1, w);
    assert.equal(m.h, h);
    assert.equal(m.hits.length, p1.length);
    assert.equal(m.hitMode, "x");
    for (const t of m.nodes.filter((x) => x.t === "text")) assert.ok(t.x >= 0 && t.x <= w, `${w}: ${t.s}`);
    assert.equal(m.nodes.filter((x) => x.c === "snt-a200").length, 1);
    assert.equal(m.nodes.filter((x) => x.c === "viz-price").length, 1);
  }
  const lastTip = layoutEthBtc(p1, 1000).hits.at(-1).tip;
  assert.equal(lastTip.value, "0.030000");
  assert.equal(lastTip.name, "Dec 3, 2026, now (live mids)");
  const t = ethBtcTable(p1, "1Y");
  assert.equal(t.rows.length, 366);
  assert.deepEqual(t.rows[0].slice(0, 4), ["Dec 3, 2026, live", "$1,500", "$50,000", "0.030000"]);
  assert.deepEqual(t.columns.map((c) => c.label), ["Day (UTC)", "ETH", "BTC", "ETH/BTC", "200D avg"]);
  assert.match(ethBtcAnswer(p1, s, "1Y"), /^ETH\/BTC the past year: 0\.030000 on Dec 3, 2026, (up|down) [\d.]+% from [\d.]+ on Dec 3, 2025; 200D average [\d.]+\.$/);
  // the summary's change is the 1Y tile's (review, Dec 15, 2026: -8.2% beside the tile's -9.7%)
  const said = ethBtcAnswer(p1, s, "1Y").match(/(up|down) ([\d.]+)%/);
  assert.equal(`${said[1] === "down" ? "-" : "+"}${said[2]}`, `${y1.change < 0 ? "-" : "+"}${Math.abs(y1.change * 100).toFixed(1)}`);
  const how = ethBtcHow(days, s);
  assert.deepEqual(how.slice(0, 2).map((h) => h.term), ["Ratio", "Prices"]);
  assert.ok(how.some((h) => h.term === "1Y high") && how.some((h) => h.term === "Volatility 30D"));
  for (const h of how) assert.ok(!/[–—]/.test(h.text), h.text);
  assert.equal(ethRatioText(0.0309567, 4), "0.03096");
});

test("ETH/BTC live: the mids once newer than the server's, the marks 24 hours ago kept", () => {
  const server = { eth: 1500, btc: 50_000, at: 1_000, ethPrev: 1480, btcPrev: 50_500 };
  const mids = (t, eth, btc) => ({ t, mids: new Map([...(eth ? [["ETH", eth]] : []), ...(btc ? [["BTC", btc]] : [])]) });
  assert.equal(liveEthBtc(server, null), server);
  assert.equal(liveEthBtc(server, mids(900, 1510, 50_100)), server, "an older live read");
  assert.equal(liveEthBtc(server, mids(2_000, 1510)), server, "a live read without BTC");
  assert.deepEqual(liveEthBtc(server, mids(2_000, 1510, 50_100)), { eth: 1510, btc: 50_100, at: 2_000, ethPrev: 1480, btcPrev: 50_500 });
  assert.deepEqual(liveEthBtc(null, mids(2_000, 1510, 50_100)), { eth: 1510, btc: 50_100, at: 2_000, ethPrev: null, btcPrev: null });
});

test("views' Unavailable lines name what failed", () => {
  assert.equal(ethBtcDown(false, true), "Unavailable. Hyperliquid's ETH daily candles did not answer.");
  assert.equal(ethBtcDown(true, false), "Unavailable. Hyperliquid's BTC daily candles did not answer.");
  assert.equal(ethBtcDown(false, false), "Unavailable. Hyperliquid's ETH and BTC daily candles did not answer.");
  assert.match(ethBtcDown(true, true), /^Unavailable\. /);
  // Perps: an entry from before the funding rates (a guard: no hub-marks-v5 entry is one) never says Hyperliquid failed
  const src = read(`${HUB}_components/SentimentSection.tsx`);
  assert.match(src, /const PERPS_DOWN = "Unavailable\. Hyperliquid's perps did not answer\.";/);
  assert.match(src, /const PERPS_NEXT = "Unavailable until the next Hyperliquid read\.";/);
  assert.match(src, /<Down text=\{!rates\.ok && rates\.reason === "not-built" \? PERPS_NEXT : PERPS_DOWN\} \/>/);
  for (const line of src.match(/const [A-Z_]+ = "Unavailable[^"]*";/g)) assert.ok(!/[–—]|Coming soon/i.test(line), line);
});
