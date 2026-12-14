// Emission share (BUILD-SPEC 7.7): lib/hub/charts/emission.ts on the chain snapshot of Dec 2, 2026 (block 9,636,512).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMISSION_TOP,
  EMISSION_UNIT,
  EMISSION_UNIT_TAO,
  compactEmission,
  emissionAnswer,
  emissionHow,
  emissionInput,
  emissionLabel,
  emissionTail,
  emissionTable,
  emissionTableParts,
  emissionTiles,
  emissionUnit,
  emissionUsdCell,
  layoutEmission,
  subnetsPerDayTao,
  taoInUsd,
} from "../lib/hub/charts/emission.ts";
import { bittensorDefinitions } from "../lib/hub/definitions.ts";
import { compact, compactUsd, num, sharePct } from "../lib/hub/format.ts";
import { MARK_PREFERRED_MS } from "../lib/hub/freshness.ts";
import { overlaps, textWidth } from "../lib/hub/viz/marks.ts";
import { snapshotDec2 } from "./hub-bt-fixtures.mjs";

const { data } = snapshotDec2();
const input = emissionInput(data, 184.31);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("emission: top 5 by share plus Other, which together are every subnet's share (100%)", () => {
  assert.equal(EMISSION_TOP, 5);
  assert.equal(input.rows.length, 5);
  const sum = input.rows.reduce((s, r) => s + r.share, 0) + input.other.share;
  assert.ok(Math.abs(sum - 1) < 1e-9, String(sum));
  assert.equal(input.other.count, 127);
  assert.equal((input.other.share * 100).toFixed(2), "61.95");
  assert.equal(input.earning, 104);
  assert.equal(input.zero, 28);
  assert.equal(input.other.zero, 28, "every subnet that earns nothing is in Other");
  for (let i = 1; i < input.rows.length; i++) assert.ok(input.rows[i - 1].share >= input.rows[i].share);
});

test("emission: the Dec 2 values (SN51 lium.io 14.24%, 512.5 TAO a day; SN8 last at 4.84%)", () => {
  const [first, second, third] = input.rows;
  assert.equal(first.netuid, 51);
  assert.equal(first.name, "lium.io");
  assert.equal((first.share * 100).toFixed(2), "14.24");
  assert.equal(first.taoPerDay.toFixed(1), "512.5");
  assert.equal((second.share * 100).toFixed(2), "7.48");
  assert.equal(second.netuid, 64);
  assert.equal((third.share * 100).toFixed(2), "6.57");
  assert.equal(input.rows.at(-1).netuid, 8);
  assert.equal((input.rows.at(-1).share * 100).toFixed(2), "4.84");
  assert.equal(input.perDayTao.toFixed(0), "3600");
  // the stat tiles: Top 5 share 38.05%, Top 5 daily 1,370 TAO, Earning zero 28 of 132; the top earner (SN51 14.24%)
  // is the first bar
  const t = emissionTiles(input);
  assert.deepEqual([`SN${t.top.netuid}`, t.top.name, sharePct(t.top.share)], ["SN51", "lium.io", "14.24%"]);
  assert.deepEqual([`Top ${t.count}`, sharePct(t.topShare)], ["Top 5", "38.05%"]);
  assert.equal(num(Math.round(t.topTao)), "1,370");
  assert.ok(Math.abs(t.topTao - input.rows.reduce((s, r) => s + r.taoPerDay, 0)) < 1e-6, "the 5 bars' own TAO a day");
  assert.equal(`${num(t.zero)} of ${num(t.total)}`, "28 of 132");
  // the page sends the compacted input: the same tiles
  const tc = emissionTiles(compactEmission(input));
  assert.deepEqual([sharePct(tc.top.share), sharePct(tc.topShare), tc.zero, tc.total], ["14.24%", "38.05%", 28, 132]);
  // no earner at all: n/a on the first two tiles
  const none = emissionTiles(emissionInput({ ...data, subnets: data.subnets.map((r) => ({ ...r, emissionShare: 0 })) }, null));
  assert.deepEqual([none.top, none.count, none.zero, none.total], [null, 0, 132, 132]);
  // the svg's <desc> (never shown) from the same numbers; the chain's totals are in "How to read this", as data lines
  assert.equal(emissionAnswer(input), "SN51 lium.io earns the most, 14.24% of all subnet emission; the top 5 take 38.05%.");
  const how = Object.fromEntries(emissionHow(input, data.network.paidToSubnetsPerBlockTao, "hyperliquid").map((h) => [h.dt, h.dd]));
  // each TAO amount with its USD at the section's TAO price ($184.31 in these tests), and the price with its source
  assert.deepEqual(how, {
    "Per block": "0.50 TAO, $92.2",
    "Per day": "3,600 TAO, $664K",
    Earning: "104 of 132 subnets",
    "TAO price": "$184.31, Hyperliquid",
  });
  for (const dd of Object.values(how)) {
    assert.ok(dd.split(/\s+/).length <= 6 && !/[.!?]$/.test(dd), dd);
    assert.ok(!/[–—]/.test(dd));
  }
  // the chain's oracle price is labelled so; no price: no USD on any line, and the price line reads n/a
  assert.equal(emissionHow(input, 0.5, "oracle").at(-1).dd, "$184.31, chain oracle");
  const bare = Object.fromEntries(emissionHow(emissionInput(data, null), data.network.paidToSubnetsPerBlockTao, null).map((h) => [h.dt, h.dd]));
  assert.deepEqual(bare, { "Per block": "0.50 TAO", "Per day": "3,600 TAO", Earning: "104 of 132 subnets", "TAO price": "n/a" });
  const slim = compactEmission(input);
  // each bar's TAO a day to 6 significant digits: exactly the table's (a bar's USD and its row's USD agree at any price)
  assert.equal(slim.rows[0].taoPerDay, 512.481);
  const parts = emissionTableParts(data);
  for (const [i, r] of slim.rows.entries()) {
    assert.equal(r.taoPerDay, parts.tao[i], r.name);
    for (const px of [184.31, 191.77, 0.37]) assert.equal(num(r.taoPerDay * px), emissionUsdCell(parts.tao[i], px));
  }
  assert.equal(slim.taoUsd, 184.31);
  assert.equal(compactEmission({ ...input, taoUsd: 184.3123456789 }).taoUsd, 184.312);
  assert.ok(JSON.stringify(slim).length < 3000);
});

test("emission USD: the Top 5 daily tile, and every TAO amount at the one TAO price (none without a price)", () => {
  const t = emissionTiles(compactEmission(input));
  // 1,370 TAO a day at $184.31
  assert.equal(compactUsd(t.topUsd), "$252K");
  assert.ok(Math.abs(t.topUsd - t.topTao * 184.31) < 1e-6);
  assert.equal(emissionTiles(emissionInput(data, null)).topUsd, null);
  assert.equal(emissionTiles({ ...input, taoUsd: 0 }).topUsd, null, "a zero price is no price");
  assert.equal(taoInUsd(512.5, 184.31), "$94.5K");
  assert.equal(taoInUsd(512.5, null), null);
  assert.equal(taoInUsd(512.5, -1), null);
  assert.equal(taoInUsd(Number.NaN, 184.31), null);
  assert.equal(taoInUsd(0, 184.31), null, "no TAO: no USD, never $0.00");
  // the footer's Bittensor source names the oracle fallback the How line labels, at the marks' 3 minute preference
  // (lib/hub/freshness.ts pageTaoMark), and Hyperliquid's last price when the chain has none
  const src = bittensorDefinitions().find((d) => d.term === "Source").text;
  assert.equal(MARK_PREFERRED_MS, 3 * 60_000);
  assert.match(src, /TAO price from Hyperliquid, and the chain's own oracle for USD figures when Hyperliquid's is missing or over 3 minutes old \(Hyperliquid's last price when the chain has none\)\.$/);
});

test("emission: a chain with fewer earners than 5 keeps only the earners as bars", () => {
  const few = { ...data, subnets: data.subnets.map((r, i) => ({ ...r, emissionShare: i < 3 ? 1 / 3 : 0 })) };
  const x = emissionInput(few, null);
  assert.equal(x.rows.length, 3);
  assert.equal(x.other.count, 129);
  assert.equal(x.other.share, 0);
  assert.equal(x.zero, 129);
  // with a TAO price: the 3 bars carry their TAO and USD a day; Other (0.00%, 0 TAO) has neither, in its row or its card
  const m = layoutEmission(compactEmission(emissionInput(few, 184.31)), 520);
  assert.deepEqual(labels(m), ["33.33% · 1.20K τ · $221K", "33.33% · 1.20K τ · $221K", "33.33% · 1.20K τ · $221K", "0.00%"]);
  assert.deepEqual(m.hits.at(-1).tip.rows.map((r) => r.b), ["a day, together", "of them earn nothing now"]);
  assert.deepEqual(m.hits[0].tip.rows.slice(0, 2).map((r) => r.b), ["a day", "a day in USD"]);
  assert.ok(!JSON.stringify(m).includes("$0.00") && !/· 0 τ/.test(JSON.stringify(m)));
  // three equal bars: each fills the plot
  assert.deepEqual(new Set(barEnds(m)).size, 1);
});

/** Each row's label as it reads: the share, then the rest of the label after it (same row key). */
function labels(m) {
  const shares = m.nodes.filter((n) => n.t === "text" && /\bt-lab\b/.test(n.c));
  return shares.map((s) => {
    const tail = m.nodes.find((n) => n.t === "text" && n.k === s.k && n.c === "t-tick" && n.s.startsWith("·"));
    return tail ? `${s.s} ${tail.s}` : s.s;
  });
}
/** Where each bar's rounded end starts (x0 + length - 4), in row order. */
const barEnds = (m) => m.nodes.filter((n) => n.t === "path" && /m-cat1/.test(n.c)).map((n) => Number(n.d.match(/H([\d.]+)A/)[1]));

test("emission labels: \"13.85% · 499 τ · $80.4K\", middle dots, never a dash; the unit line names TAO and USD a day", () => {
  assert.equal(emissionLabel(0.1385, 498.7, 161.2), "13.85% · 499 τ · $80.4K");
  assert.equal(emissionLabel(0.1385, 498.7, null), "13.85% · 499 τ");
  assert.equal(emissionLabel(0.6195, 2230.2, 184.31), "61.95% · 2.23K τ · $411K");
  assert.equal(emissionLabel(0, 0, 184.31), "0.00%");
  assert.equal(emissionTail(512.481, 184.31), "· 512 τ · $94.5K");
  assert.equal(emissionTail(0, 184.31), null);
  assert.equal(emissionTail(Number.NaN, 184.31), null);
  assert.equal(EMISSION_UNIT, "Emission share, TAO and USD a day");
  assert.equal(EMISSION_UNIT_TAO, "Emission share, TAO a day");
  assert.equal(emissionUnit(184.31), EMISSION_UNIT);
  assert.equal(emissionUnit(null), EMISSION_UNIT_TAO);
  assert.equal(emissionUnit(0), EMISSION_UNIT_TAO, "a zero price is no price");
  for (const s of [EMISSION_UNIT, EMISSION_UNIT_TAO, emissionLabel(0.1385, 498.7, 161.2)]) assert.ok(!/[–—]|\s-\s/.test(s), s);
  // the Dec 2 bars and Other as they read at $184.31
  assert.deepEqual(labels(layoutEmission(compactEmission(input), 520)), [
    "14.24% · 512 τ · $94.5K",
    "7.48% · 269 τ · $49.6K",
    "6.57% · 236 τ · $43.6K",
    "4.92% · 177 τ · $32.7K",
    "4.84% · 174 τ · $32.1K",
    "61.95% · 2.23K τ · $411K",
  ]);
  // the client puts the unit line over the bars at the live TAO price, like the bars' own USD
  const live = read("app/(swarm)/swarm/hub/_components/charts/EmissionLive.tsx");
  assert.match(live, /export function EmissionUnit\(props: Priced\) \{\n  const \{ input \} = useLiveInput\(props\);\n  return <p className="c-unit">\{emissionUnit\(input\.taoUsd\)\}<\/p>;/);
  const tsx = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.match(tsx, /legend=\{input \? <EmissionUnit input=\{input\} at=\{usdAt\} \/> : undefined\}/);
  assert.ok(!/Daily TAO share/.test(tsx + live + read("lib/hub/charts/emission.ts")));
});

test("emission layout: 5 bars scaled to the largest subnet, Other a muted text row with no bar; inline labels from 440 px", () => {
  for (const w of [1038, 760, 700, 662, 520, 440, 439, 358, 324, 300, 254, 240]) {
    const m = layoutEmission(input, w);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)));
    assert.equal(m.hits.length, 6);
    assert.equal(m.hitMode, "y");
    for (const h of m.hits) assert.ok(h.h >= 24);
    const inline = w >= 440;
    const LW = inline ? Math.min(172, Math.round(w * 0.34)) : 0;
    const names = m.nodes.filter((n) => n.t === "text" && /\bt-name\b/.test(n.c));
    assert.equal(names.length, 6);
    // five bars, one colour; Other draws none (no m-other mark, no path of its own)
    const bars = m.nodes.filter((n) => n.t === "path");
    assert.equal(bars.length, 5);
    assert.ok(bars.every((n) => n.c === "m-cat1"));
    assert.ok(!m.nodes.some((n) => n.k === "other" && n.t !== "text"));
    // the top subnet fills the plot: its bar runs to the label room (VW) and the others are in proportion to it
    const ends = barEnds(m);
    const lens = ends.map((e) => e + 4 - LW);
    const shares = input.rows.map((r) => r.share);
    for (let i = 1; i < lens.length; i++) assert.ok(Math.abs(lens[i] / lens[0] - shares[i] / shares[0]) < 0.002, `${w}: bar ${i}`);
    // the share at each bar's tip, then the rest of its label, stay inside the plot and never touch each other
    const tips = m.nodes.filter((n) => n.t === "text" && /\bt-lab\b/.test(n.c));
    const tails = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && n.s.startsWith("·"));
    assert.equal(tips.length, 6);
    assert.equal(tails.length, 6);
    for (const t of tips) assert.ok(t.x + textWidth(t.s, 12) <= w + 1, `${w}: ${t.s}`);
    for (const u of tails) assert.ok(u.x + textWidth(u.s, 11) <= w - 4, `${w}: ${u.s} ends at ${u.x + textWidth(u.s, 11)}`);
    // the longest label with a six-character USD still fits right of the top bar (a live price never moves a bar)
    const top = tails[0];
    assert.ok(top.x + textWidth(top.s.replace(/\$[^ ]+$/, "$00.0K"), 11) <= w - 4, `${w}: room for the widest USD`);
    const boxes = [
      ...tips.map((t) => ({ x: t.x, y: t.y - 10, w: textWidth(t.s, 12), h: 12, priority: 0 })),
      ...tails.map((t) => ({ x: t.x, y: t.y - 10, w: textWidth(t.s, 11), h: 12, priority: 0 })),
    ];
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.ok(!overlaps(boxes[a], boxes[b]), `${w}: ${a} ${b}`);
    // each tail sits right after its own share, on the same baseline
    for (const u of tails) {
      const s = tips.find((t) => t.k === u.k);
      assert.equal(s.y, u.y);
      assert.ok(Math.abs(u.x - (s.x + textWidth(s.s, 12) + 4)) <= 0.1, `${w}: ${s.s} ${u.s}`);
    }
    // a label never runs into its bar or past the plot, and no tip runs into a name or an SN label
    for (const n of names) {
      const right = n.x + textWidth(n.s, 13, "body");
      if (inline) assert.ok(right <= LW - 8, `${w}: ${n.s}`);
      else assert.ok(n.x >= 10 && right <= w, `${w}: ${n.s}`);
    }
    const named = m.nodes.filter((n) => n.t === "text" && (/\bt-name\b/.test(n.c) || /^SN\d+$/.test(n.s)));
    for (const t of [...tips, ...tails]) {
      const tb = { x: t.x, y: t.y - 10, w: textWidth(t.s, 12), h: 12 };
      for (const n of named) assert.ok(!overlaps(tb, { x: n.x, y: n.y - 10, w: textWidth(n.s, 13, /\bt-name\b/.test(n.c) ? "body" : "mono"), h: 12 }), `${w}: ${t.s} / ${n.s}`);
    }
    // Other: last, below every bar with 10 px more air, its name and share muted (t-oth), its label where a bar starts
    const other = m.nodes.filter((n) => n.k === "other");
    assert.deepEqual(other.map((n) => n.c), ["t-name t-oth", "t-lab t-oth", "t-tick"]);
    const lastBar = m.hits.at(-2);
    assert.ok(other.every((n) => n.y - 10 >= lastBar.y + lastBar.h), `${w}: Other under the bars`);
    assert.equal(m.hits.at(-1).y - (lastBar.y + lastBar.h), 10);
    assert.equal(other[1].x, inline ? LW + 6 : 10);
    // the baseline stops at the bars
    const axis = m.nodes.find((n) => n.t === "line");
    assert.ok(axis.y2 <= m.hits.at(-1).y, `${w}: axis ends at ${axis.y2}`);
  }
  const m = layoutEmission(input, 520);
  assert.equal(m.hits[0].tip.value, "14.24%");
  assert.equal(m.hits[0].tip.name, "SN51 lium.io");
  assert.deepEqual(m.hits[0].tip.rows.map((r) => r.b), ["a day", "a day in USD", "in its pool", "market cap", "market cap in USD"]);
  assert.deepEqual(m.hits[0].tip.rows.slice(0, 2).map((r) => r.a), ["512.5 TAO", "$94.5K"]);
  assert.equal(m.hits.at(-1).tip.name, "Other, 127 subnets");
  assert.deepEqual(m.hits.at(-1).tip.rows.map((r) => r.b), ["a day, together", "a day in USD", "of them earn nothing now"]);
  assert.ok(m.hits.at(-1).tip.rows.every((r) => r.key === undefined), "Other has no mark, so its card draws no key");
  assert.equal(m.hits.at(-1).tip.rows[2].a, "28");
  // the card opens right of the whole label where the plot has room (SN64's row); the top bar fills the plot, so its
  // anchor stays 40 px inside the right edge and the card goes over the dimmed rows below (ChartTip, "vertical")
  const tail1 = m.nodes.find((n) => n.t === "text" && n.s === "· 269 τ · $49.6K");
  assert.ok(m.hits[1].cx >= tail1.x + textWidth(tail1.s, 11));
  assert.equal(m.hits[0].cx, 520 - 40);
  // Dec 2: the bars were scaled to Other (61.95%), so SN51's 14.24% filled about 23% of its room; now it fills all of it
  assert.equal(barEnds(m)[0] + 4, 520 - Math.max(58, 6 + Math.max(...input.rows.map((r) => textWidth(sharePct(r.share), 12) + 4 + textWidth(`· ${compact(r.taoPerDay)} τ · $00.0K`, 11))) + 4));
  // no TAO price: no USD row and no USD in any label, the bars exactly as long (the USD room is kept)
  const bare = layoutEmission(emissionInput(data, null), 520);
  assert.equal(bare.hits[0].tip.rows.length, 3, "no TAO price: no USD row");
  assert.equal(bare.hits.at(-1).tip.rows.length, 2);
  assert.deepEqual(labels(bare), ["14.24% · 512 τ", "7.48% · 269 τ", "6.57% · 236 τ", "4.92% · 177 τ", "4.84% · 174 τ", "61.95% · 2.23K τ"]);
  assert.deepEqual(barEnds(bare), barEnds(m));
});

test("emission layout: labels fit the plot at any TAO price, and a live price never moves a bar", () => {
  const base = barEnds(layoutEmission(compactEmission(emissionInput(data, 184.31)), 520));
  for (const price of [0.5, 5, 184.31, 2000, 25000, 1e6]) {
    const x = compactEmission(emissionInput(data, price));
    for (const w of [240, 254, 300, 324, 439, 440, 520, 700, 1038]) {
      const m = layoutEmission(x, w);
      const texts = m.nodes.filter((n) => n.t === "text" && (/\bt-lab\b/.test(n.c) || n.s.startsWith("·")));
      assert.equal(texts.length, 12);
      for (const t of texts) assert.ok(t.x + textWidth(t.s, /\bt-lab\b/.test(t.c) ? 12 : 11) <= w, `${price} ${w}: ${t.s}`);
      // every bar's length is the same at any price (the live TAO price only rewrites the USD)
      assert.deepEqual(barEnds(m), barEnds(layoutEmission(compactEmission(emissionInput(data, null)), w)), `${price} ${w}`);
    }
    assert.deepEqual(barEnds(layoutEmission(x, 520)), base);
  }
});

test("emission svg: labels are subnet numbers, names, shares and their TAO and USD a day (no captions, no sentences)", () => {
  for (const w of [760, 520, 324]) {
    const m = layoutEmission(input, w);
    for (const n of m.nodes.filter((x) => x.t === "text")) {
      if (n.c === "t-tick") assert.match(n.s, /^(?:SN\d+|· \d+(?:\.\d+)?[KMB]? τ(?: · \$\d+(?:\.\d+)?[KMB]?)?)$/);
      else if (/\bt-lab\b/.test(n.c)) assert.match(n.s, /^(?:<?\d+\.\d+%)$/);
      else assert.match(n.c, /^t-name(?: t-oth)?$/, n.s);
      assert.ok(!/[–—]/.test(n.s), n.s);
    }
    // the only non-name words: "Other, 127 subnets"
    assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "Other, 127 subnets" && n.c === "t-name t-oth"));
  }
  // Other's muted text is the tick colour, a token (hub's .c-svg vocabulary), never gold
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  assert.match(css, /\.em-p \.c-svg \.t-oth \{ fill: var\(--viz-tick\); \}/);
});

test("emission: a bar's USD is its table row's USD, at the served and the live price", () => {
  const parts = emissionTableParts(data);
  for (const px of [184.31, 155.31, 0.37, 2000]) {
    const x = compactEmission(emissionInput(data, px));
    const m = layoutEmission(x, 760);
    const tails = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && n.s.startsWith("·"));
    x.rows.forEach((r, i) => {
      // the bar multiplies the table's own TAO a day by the same price; the table prints it in whole dollars
      assert.equal(r.taoPerDay, parts.tao[i]);
      assert.equal(tails[i].s, `· ${compact(parts.tao[i])} τ · ${compactUsd(parts.tao[i] * x.taoUsd)}`);
      assert.equal(emissionUsdCell(parts.tao[i], x.taoUsd), num(parts.tao[i] * x.taoUsd));
    });
  }
});

test("emission table: all 132 subnets by share", () => {
  const rows = emissionTable(data, 184.31);
  assert.equal(rows.length, 132);
  // SN, name, share, TAO a day (one decimal), USD a day (whole dollars)
  assert.deepEqual(rows[0], ["SN51", "lium.io", "14.24%", "512.5", "94,455"]);
  assert.equal(rows.filter((r) => r[2] === "0.00%").length, 28);
  assert.ok(rows.filter((r) => r[2] === "0.00%").every((r) => r[3] === "0.0" && r[4] === "0"));
  // no TAO price: the column is left out
  const bare = emissionTable(data, null);
  assert.deepEqual(bare[0], ["SN51", "lium.io", "14.24%", "512.5"]);
  assert.ok(bare.every((r) => r.length === 4));
});

test("emission table on phones: SN ids never split, the number headers wrap as \"TAO\" over \"a day\"", () => {
  const tsx = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  const panel = tsx.slice(tsx.indexOf("function EmissionPanel"));
  assert.match(panel, /className="em-p"/);
  // the table is a client part (its USD column follows the live TAO price)
  const live = read("app/(swarm)/swarm/hub/_components/charts/EmissionLive.tsx");
  assert.match(live, /label: "TAO a\\u00a0day"/);
  assert.match(live, /label: "USD a\\u00a0day"/);
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  // hub.css lets table cells break anywhere: "SN120" would split over three lines in a narrow column
  assert.match(css, /\.em-p \.tv tbody th \{ white-space: nowrap; overflow-wrap: normal; \}/);
  assert.match(css, /@container \(max-width: 439px\) \{ \.em-p \.tv thead th\.n \{ white-space: normal; \} \}/);
  // the Top 5 daily tile: its USD beside the TAO where the tile has room, on the same baseline
  assert.match(css, /\.em-p \.tile-v \{ align-items: baseline; \}/);
  assert.match(css, /\.em-p \.tile-s \{ flex-basis: auto; \}/);
});

test("emission: a subnet detail's TAO a day (share x subnetsPerDayTao) is the table's number; USD at the panel's price", () => {
  const perDay = subnetsPerDayTao(data);
  assert.equal(perDay, data.network.paidToSubnetsPerBlockTao * 7200);
  assert.equal(perDay.toFixed(1), input.perDayTao.toFixed(1));
  const table = new Map(emissionTable(data, 184.31).map((r) => [r[0], r]));
  for (const r of data.subnets) {
    const share = r.emissionShare !== null && r.emissionShare > 0 ? r.emissionShare : 0;
    assert.equal(num(share * perDay, 1), table.get(`SN${r.netuid}`)[3], `SN${r.netuid}`);
  }
  // SN51 on Dec 2: 512.5 TAO a day, $94.5K at the panel's rounded price
  const sn51 = data.subnets.find((r) => r.netuid === 51);
  const price = compactEmission(input).taoUsd;
  assert.equal(num(sn51.emissionShare * perDay, 1), "512.5");
  assert.equal(compactUsd(sn51.emissionShare * perDay * price), "$94.5K");
});
