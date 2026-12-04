// The Attention Cycle section (lib/hub/attention.ts, _components/AttentionSection.tsx, the two chart layouts
// lib/hub/charts/runUp.ts and forecast.ts): the facts and the canon's rules. Jesus, Dec 4 2026: no round trip in the
// thesis; explain the pandemic gaming boom and just the multiples. So: every figure is the canon data vault's
// PERMANENT figure, copied exactly with its date and wording ("about $42" stays about), cited on the page to the thesis
// article (and Newzoo, as the thesis reports it); the multiples are the vault's, or computed from its prices where it
// states none and the start is a price buyers paid (Unity, marked computed; Roblox's $45 was a direct listing's
// reference price, so it has no multiple); nothing anywhere shows what came after a peak (no later price, no percent,
// no decline, in any wording), and every number shown is on an explicit allowlist of vault figures, dates and ticks;
// the cycle is five steps, arrows 1 to 5 and back to 1; the section reads nothing at run time (no marks read); the
// AXS and GALA lows and highs equal an independent all-time low and high (CoinGecko, ac-coingecko-2026-12-04.json, a
// real read used here only as a cross-check: it is not a hub source and the page never names it); the Law, the Meta
// line and the tell are verbatim; the section's visible text runs are at most 6 words except the one blockquote; and
// the two charts lay out inside their width, no label over another, from 240 to 1000 px.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";
import {
  ATVI_52W_LOW,
  ATVI_LAYOFFS,
  CROSS_CHECKED_ON,
  CYCLE,
  CYCLE_ALT,
  CYCLE_HOW,
  CYCLE_NEXT,
  FORECAST_UNIT,
  GROUPS,
  INVALIDATION,
  INVALIDATION_TELL,
  LAW_BY,
  LAW_HOW,
  LOL_2020,
  META_LINE,
  NEWZOO,
  RBLX,
  RUNS,
  RUN_UP_UNIT,
  SOURCES,
  SRC_LABEL,
  THE_LAW,
  TTWO_LOW,
  VAULT_VERIFIED,
  boomHow,
  boomTable,
  boomTiles,
  computedMultiple,
  cycleList,
  dateText,
  forecastAnswer,
  forecastRows,
  multipleOf,
  multipleText,
  proofAnswer,
  proofHow,
  proofTable,
  proofTiles,
  runUpRows,
  usdText,
  wrap,
} from "../lib/hub/attention.ts";
import { FORECAST_DOMAIN, forecastTick, layoutForecast } from "../lib/hub/charts/forecast.ts";
import { RUN_UP_DECADES, RUN_UP_GROUPS, RUN_UP_TICKS, layoutRunUp, runUpFrac } from "../lib/hub/charts/runUp.ts";
import { textWidth } from "../lib/hub/viz/marks.ts";
import { ATTENTION_DEFINITIONS } from "../lib/hub/definitions.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const words = (s) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
const GECKO = JSON.parse(readFileSync(new URL("./fixtures/hub/ac-coingecko-2026-12-04.json", import.meta.url), "utf8"));
const SECTION = "app/(swarm)/swarm/hub/_components/AttentionSection.tsx";
const CSS = "app/(swarm)/swarm/hub/charts-attention.css";
const LAYOUTS = ["lib/hub/charts/runUp.ts", "lib/hub/charts/forecast.ts"];
const CLIENTS = ["app/(swarm)/swarm/hub/_components/charts/AttentionRunUp.tsx", "app/(swarm)/swarm/hub/_components/charts/AttentionForecast.tsx"];
const ISO = /^\d{4}-\d{2}(?:-\d{2})?$/;
const by = Object.fromEntries(RUNS.map((r) => [r.id, r]));

// The canon, as written in attention-cycle-canon (SKILL.md "The Law" and "What would prove him wrong").
const CANON_LAW =
  "Capital does not buy the best expression of a narrative. It buys the most levered one. And it does that at the exact moment the narrative has the most attention and the least remaining upside in its safe expression.";
const CANON_INVALIDATION =
  "If leverage unwinds out of equities and does not appear anywhere else, this is not a rotation, it is a deleveraging, and the thesis is wrong.";
// the vault's falsification log and the canon's Meta line, as written
const CANON_TELL = "FINRA margin debt falling while crypto volume also keeps falling, for two consecutive months.";
const CANON_META = "The narrative peaked when the biggest company on earth put it in its name. The price peaked four weeks later.";

// The vault's PERMANENT section (verified 2026-08-07), the lines the section uses, as written there:
//   GALA | $0.0001347 (Dec 28, 2020) | $0.8248 (Nov 25, 2021) | 6,123x
//   AXS | $0.1237 (Nov 6, 2020) | $164.90 (Nov 6, 2021) | 1,333x
//   SAND | $0.02898 (Nov 4, 2020) | $8.40 (Nov 24, 2021) | 290x
//   Activision Blizzard: about $42 in February 2019 (52-week low $39.85), peak close $103.81 on February 12, 2021 = 2.46x.
//   Activision laid off roughly 800 people on February 12, 2019 while announcing record profits.
//   Take-Two two-year low $84.41, February 2019.
//   Roblox direct listing March 10, 2021 at a $45 reference, peak $141.60 (Nov 22, 2021).
//   Unity IPO $52 (Sept 2020), peak $210.00 (Nov 18, 2021).
//   Newzoo revised its 2020 games forecast up from $159.3B to $177.8B in five months. An $18.5 billion upward revision.
//   Newzoo had cut its 2019 forecast mid-year from $152.1B to $148.8B.
//   League of Legends Worlds average minute audience: 2020 23.0M (record at the time).
const VAULT_RUNS = {
  atvi: { from: [42, "2019-02"], peak: [103.81, "2021-02-12"], stated: 2.46 },
  u: { from: [52, "2020-09"], peak: [210, "2021-11-18"], stated: null },
  sand: { from: [0.02898, "2020-11-04"], peak: [8.4, "2021-11-24"], stated: 290 },
  axs: { from: [0.1237, "2020-11-06"], peak: [164.9, "2021-11-06"], stated: 1333 },
  gala: { from: [0.0001347, "2020-12-28"], peak: [0.8248, "2021-11-25"], stated: 6123 },
};
// every dollar amount and every multiple the section may print: the vault's, as written, and the one it computes
const VAULT_USD = ["$42", "$39.85", "$103.81", "$84.41", "$45", "$141.60", "$52", "$210.00", "$0.02898", "$8.40", "$0.1237", "$164.90", "$0.0001347", "$0.8248"];
const VAULT_BILLIONS = ["$159.3B", "$177.8B", "$18.5B", "$152.1B", "$148.8B"];
const VAULT_MULTIPLES = ["2.46x", "290x", "1,333x", "6,123x"];
const COMPUTED_MULTIPLES = ["4.04x"];
const AXIS = { multiples: [...RUN_UP_TICKS], billions: ["$140B", "$150B", "$160B", "$170B", "$180B"] };
// What Jesus asked to leave out (Dec 4 2026): the round trip, and any figure of what came after a peak, in any wording
// (the vault writes its declines as "fell 26 percent"; the forecast's "cut" is Newzoo's 2019 revision, not a price).
const NO_ROUND_TRIP =
  /round[\s-]?trip|\bfell\b|\bfall(?:s|en)?\b|drawdown|trough|delist|microsoft|hyperliquid|94\.42|95\.00|\$21\.65|\$13\.895|-\s?\d|\u2212|%|percent|\bdown\s\d|\blost\b|\bcrash|\bcollaps|gave back|declin|\bdrop(?:s|ped|ping)?\b|plung|\bslid(?:e|es|ing)?\b|\bsank\b|\bsink|tumbl|wiped|\btank|\bslump|\bplummet|\bbottomed\b|\bnow\s(?:at\s|trades|\$)/i;
// Every number token any displayed string may carry, each from the vault (verified 2026-08-07) or the axes: its
// prices, forecasts and multiples as written; the one computed multiple; the axis ticks; roughly 800 laid off; the
// 23.0M audience; the 52-week low; five months; and the days and years of its dates (each run's start and peak,
// Roblox's listing and peak, the layoffs, Facebook to Meta on Oct 28 2021, the token peaks between Nov 24 and Nov 30
// 2021, the article of Aug 7 2026, and the canon's "since 2023" for AI). Any other number, a later price or a percent
// included, fails.
const NUMBERS = (() => {
  const s = new Set(
    [...VAULT_USD, ...VAULT_BILLIONS, ...VAULT_MULTIPLES, ...COMPUTED_MULTIPLES, ...AXIS.multiples, ...AXIS.billions].map((v) =>
      v.replace(/^\$|[Bx]$/g, ""),
    ),
  );
  for (const t of ["800", "23.0", "52", "5"]) s.add(t);
  const days = [
    ...RUNS.flatMap((r) => [r.from.date, r.peak.date]),
    RBLX.listing.date,
    RBLX.peak.date,
    ATVI_LAYOFFS.date,
    "2021-10-28",
    "2021-11-24",
    "2021-11-30",
    "2026-08-07",
    "2023",
  ];
  // the year and the day of each (the month is printed as a word, so its number is not allowed)
  for (const d of days) {
    const [y, , day] = d.split("-");
    s.add(String(Number(y)));
    if (day) s.add(String(Number(day)));
  }
  return s;
})();
const NUMBER_TOKEN = /\d[\d.,]*\d|\d/g;

/** The two charts at the widths they are drawn at: the server designs (full 1000/760/324, half 700/520/324) and phones. */
const WIDTHS = [240, 272, 288, 324, 358, 520, 700, 760, 1000];
const runUp = (w) => layoutRunUp(runUpRows(), w);
const forecast = (w) => layoutForecast(forecastRows(), w);

/** Every string the section can show a reader, outside the canon quotes: tiles, captions, tables, info, charts, tips. */
function displayed() {
  const out = [];
  const add = (at, s) => out.push({ at, s: String(s) });
  for (const g of GROUPS) {
    add("caption", g.caption);
    for (const t of proofTiles(g.group)) for (const k of ["label", "value", "sub"]) add(`proof tile ${t.label}.${k}`, t[k]);
  }
  for (const t of boomTiles()) {
    add(`boom tile ${t.label}.label`, t.label);
    add(`boom tile ${t.label}.value`, t.pre ? `${t.pre} ${t.value}` : t.value);
    add(`boom tile ${t.label}.sub`, t.sub);
  }
  for (const [i, row] of proofTable().entries()) row.forEach((c, j) => add(`proof table ${i}.${j}`, c));
  for (const [i, row] of boomTable().entries()) row.forEach((c, j) => add(`boom table ${i}.${j}`, c));
  for (const h of [...proofHow(), ...boomHow(), ...CYCLE_HOW, ...LAW_HOW]) add(`info ${h.term}`, `${h.term} ${h.text}`);
  const list = cycleList();
  for (const l of [...list.steps, list.next]) add(`list ${l.term}`, `${l.term} ${l.text}`);
  for (const s of CYCLE) add(`step ${s.n}`, `${s.label} ${s.ex}`);
  add("cycle alt", CYCLE_ALT);
  add("proof summary", proofAnswer());
  add("forecast summary", forecastAnswer());
  for (const [k, v] of Object.entries(SRC_LABEL)) add(`src ${k}`, v);
  add("unit", RUN_UP_UNIT);
  add("unit", FORECAST_UNIT);
  for (const d of ATTENTION_DEFINITIONS) add(`definition ${d.term}`, `${d.term} ${d.text}`);
  for (const w of [272, 324, 1000]) {
    for (const [name, m] of [
      ["run up", runUp(w)],
      ["forecast", forecast(w)],
    ]) {
      for (const n of m.nodes) if (n.t === "text") add(`${name} ${w} text`, n.s);
      for (const h of m.hits) {
        add(`${name} ${w} tip ${h.key}`, `${h.tip.value} ${h.tip.name}`);
        for (const r of h.tip.rows ?? []) add(`${name} ${w} tip ${h.key} row`, `${r.a} ${r.b}`);
      }
    }
  }
  return out;
}

test("every fact has a named source and a date; the page cites the thesis and Newzoo, never the internal vault", () => {
  for (const s of Object.values(SOURCES)) {
    assert.ok(s.name.trim().length > 3, s.name);
    assert.match(s.date, ISO, s.name);
  }
  assert.deepEqual(Object.keys(SOURCES), ["article", "newzoo"]);
  assert.equal(SOURCES.article.date, "2026-08-07");
  assert.match(SOURCES.newzoo.name, /^Newzoo\b.*as reported in THE ATTENTION CYCLE$/);
  for (const r of RUNS) {
    for (const k of ["from", "peak"]) {
      const p = r[k];
      assert.equal(p.source, SOURCES.article, `${r.id}.${k}: cited to the thesis`);
      assert.match(p.date, ISO, `${r.id}.${k}: its own date`);
      assert.ok(p.usd > 0 && Number.isFinite(p.usd), `${r.id}.${k}`);
      assert.ok(p.date <= p.source.date, `${r.id}.${k}: not newer than its source`);
    }
    assert.ok(r.from.date < r.peak.date, `${r.id}: the start comes before the peak`);
  }
  for (const p of [ATVI_52W_LOW, TTWO_LOW, ATVI_LAYOFFS, LOL_2020, RBLX.listing, RBLX.peak]) assert.equal(p.source, SOURCES.article);
  assert.equal(NEWZOO.source, SOURCES.newzoo);
  for (const s of CYCLE) assert.equal(s.source, SOURCES.article, `step ${s.n}`);
  // the vault is an internal file: never a source the page names
  assert.ok(Object.values(SOURCES).every((s) => !/vault|PERMANENT|coingecko/i.test(s.name)));
  assert.ok(displayed().every(({ s }) => !/vault|PERMANENT|coingecko/i.test(s)), "the vault and the cross-check are never named");
  assert.equal(VAULT_VERIFIED, "2026-08-07");
  assert.ok(VAULT_VERIFIED < CROSS_CHECKED_ON);
});

test("every figure is the vault's PERMANENT figure, copied exactly, with its date and wording", () => {
  assert.deepEqual(
    RUNS.map((r) => r.id),
    ["atvi", "u", "sand", "axs", "gala"],
    "stocks first, then tokens, each by multiple; Roblox has no run (its start is a listing reference)",
  );
  // Roblox, as the vault writes it: "direct listing March 10, 2021 at a $45 reference, peak $141.60 (Nov 22, 2021)"
  assert.deepEqual(
    [RBLX.listing.usd, RBLX.listing.date, RBLX.listing.what, RBLX.peak.usd, RBLX.peak.date],
    [45, "2021-03-10", "listing reference", 141.6, "2021-11-22"],
  );
  for (const r of RUNS) {
    const v = VAULT_RUNS[r.id];
    assert.deepEqual([r.from.usd, r.from.date], v.from, `${r.id}: the start`);
    assert.deepEqual([r.peak.usd, r.peak.date], v.peak, `${r.id}: the peak`);
    assert.equal(r.stated, v.stated, `${r.id}: the vault's stated multiple, or none`);
  }
  // the wording guards: about $42 (the thesis rounds it), a peak close, a listing reference, an IPO price, the 2020 lows
  assert.equal(by.atvi.from.approx, 0.5);
  assert.equal(usdText(by.atvi.from), "about $42");
  assert.equal(by.atvi.peak.what, "peak close");
  assert.equal(by.u.from.what, "IPO price");
  for (const id of ["sand", "axs", "gala"]) assert.deepEqual([by[id].from.what, by[id].peak.what], ["2020 low", "2021 high"]);
  assert.deepEqual([ATVI_52W_LOW.usd, ATVI_52W_LOW.date, TTWO_LOW.usd, TTWO_LOW.date], [39.85, "2019-02", 84.41, "2019-02"]);
  assert.deepEqual([ATVI_LAYOFFS.people, ATVI_LAYOFFS.date], [800, "2019-02-12"]);
  assert.deepEqual([LOL_2020.millions, LOL_2020.year], [23.0, 2020]);
  assert.deepEqual(
    [NEWZOO.y2019.first, NEWZOO.y2019.revised, NEWZOO.y2020.first, NEWZOO.y2020.revised, NEWZOO.y2020.months, NEWZOO.raise],
    [152.1, 148.8, 159.3, 177.8, 5, 18.5],
  );
  assert.equal(Math.round((NEWZOO.y2020.revised - NEWZOO.y2020.first) * 10) / 10, NEWZOO.raise, "the raise is the two forecasts apart");
  // every dollar amount and multiple anything prints is one of the vault's (or the axis's), exactly as written
  const usd = new Set([...VAULT_USD, ...VAULT_BILLIONS, ...AXIS.billions]);
  const mult = new Set([...VAULT_MULTIPLES, ...COMPUTED_MULTIPLES, ...AXIS.multiples]);
  for (const { at, s } of displayed()) {
    for (const m of s.matchAll(/\$[\d.,]*\d[BMK]?/g)) assert.ok(usd.has(m[0]), `${at}: ${m[0]} is not a vault figure ("${s}")`);
    for (const m of s.matchAll(/\b\d[\d.,]*x\b/g)) assert.ok(mult.has(m[0]), `${at}: ${m[0]} is not a vault or computed multiple ("${s}")`);
    for (const m of s.matchAll(/\b\d[\d.,]*M\b/g)) assert.equal(m[0], "23.0M", `${at}: ${m[0]}`);
    // "about $42", always: never a bare $42 (the boom tile prints "about" as its unit)
    for (const m of s.matchAll(/\$42\b/g)) assert.equal(s.slice(Math.max(0, m.index - 6), m.index), "about ", `${at}: "${s}"`);
    // the League of Legends record only ever with the canon's qualifier
    if (/23\.0M/.test(s)) assert.match(s, /Riot's own average minute audience metric/, at);
    // every number token is on the allowlist (a later price, a percent or an invented figure is not)
    for (const m of s.matchAll(NUMBER_TOKEN)) assert.ok(NUMBERS.has(m[0]), `${at}: ${m[0]} is not a vault figure, date or tick ("${s}")`);
    // Roblox never carries a multiple, and its old computed one (141.60 / 45) is gone everywhere
    assert.ok(!/3\.15|Roblox,? [\d.,]+x/.test(s), `${at}: "${s}"`);
  }
  // and every vault figure the section uses is shown somewhere
  const all = displayed().map((d) => d.s).join(" | ");
  for (const s of [...VAULT_USD, ...VAULT_BILLIONS, ...VAULT_MULTIPLES, ...COMPUTED_MULTIPLES, "23.0M", "800"]) assert.ok(all.includes(s), `${s} is shown`);
});

test("the multiples: the vault's where it states one, else peak over start; a rounded start allows its range", () => {
  for (const r of RUNS) {
    const c = computedMultiple(r);
    const shown = multipleOf(r);
    if (r.stated !== null) {
      assert.equal(shown, r.stated, `${r.id}: the vault's own`);
      if (r.from.approx) {
        assert.ok(c.min <= r.stated && r.stated <= c.max, `${r.id}: ${r.stated} outside ${c.min.toFixed(3)} to ${c.max.toFixed(3)}`);
      } else if (r.stated >= 100) {
        assert.equal(Math.round(c.mid), r.stated, `${r.id}: ${c.mid}`);
      } else {
        assert.equal(c.mid.toFixed(2), r.stated.toFixed(2), `${r.id}: ${c.mid}`);
      }
    } else {
      assert.equal(shown, r.peak.usd / r.from.usd, `${r.id}: computed`);
      assert.equal(r.from.approx, undefined, `${r.id}: computed only from an exact start`);
    }
  }
  assert.deepEqual(
    RUNS.map((r) => multipleText(multipleOf(r))),
    ["2.46x", "4.04x", "290x", "1,333x", "6,123x"],
  );
  // 210.00 / 52 = 4.0385
  assert.equal((210 / 52).toFixed(2), "4.04");
  // the computed one says so wherever its source is shown: the tooltip and the table (the info lines too)
  assert.deepEqual(
    runUpRows().map((r) => [r.key, r.note]),
    [
      ["atvi", null],
      ["u", "computed multiple"],
      ["sand", null],
      ["axs", null],
      ["gala", null],
    ],
  );
  assert.deepEqual(
    proofTable().map((r) => r[4]),
    ["2.46x", "4.04x, computed", "290x", "1,333x", "6,123x"],
  );
  assert.match(proofHow().find((h) => h.term === "Multiple").text, /; Unity 4\.04x is computed from its prices\./);
  // each surface prints the same multiple: tiles, chart rows and tips, the table
  const tiles = [...proofTiles("stock"), ...proofTiles("token")].map((t) => [t.label, t.value]);
  const rows = runUpRows().map((r) => [r.name, r.value]);
  const table = proofTable().map((r) => [r[0], r[4].replace(/, computed$/, "")]);
  const tips = runUp(760).hits.map((h) => [h.tip.name.split(",")[0], h.tip.value]);
  assert.deepEqual(rows, tiles);
  assert.deepEqual(table, tiles);
  assert.deepEqual(tips, tiles);
});

test("cross-check: the AXS and GALA lows and highs the thesis states are CoinGecko's all-time low and high (CROSS_CHECKED_ON)", () => {
  for (const [id, gid] of [
    ["axs", "axie-infinity"],
    ["gala", "gala"],
  ]) {
    const g = GECKO.find((x) => x.id === gid).market_data;
    const run = by[id];
    assert.equal(run.from.usd, Number(g.atl.usd.toPrecision(4)), `${id}: the all-time low`);
    assert.equal(run.peak.usd, Number(g.ath.usd.toPrecision(4)), `${id}: the all-time high`);
    assert.equal(run.from.date, g.atl_date.usd.slice(0, 10), `${id}: the low's day`);
    assert.equal(run.peak.date, g.ath_date.usd.slice(0, 10), `${id}: the high's day`);
  }
  assert.equal(CROSS_CHECKED_ON, "2026-12-04");
});

test("no round trip (Jesus, Dec 4 2026): no later price, no percent, no decline, in the data, the charts or the sources", () => {
  for (const { at, s } of displayed()) {
    if (at.startsWith("definition") && !/^definition (?:Pandemic boom|2021 proof|Multiple)/.test(at)) continue;
    // the invalidation line is the canon's, verbatim ("falling" margin debt is its tell, not a price)
    const t = at === "info Proves it wrong" ? s.replace(INVALIDATION_TELL, "") : s;
    assert.ok(!NO_ROUND_TRIP.test(t), `${at}: "${s}"`);
  }
  // the proof's tiles carry no chip: a multiple and its two prices, nothing else
  for (const g of GROUPS) {
    for (const t of proofTiles(g.group)) {
      assert.deepEqual(Object.keys(t).sort(), ["label", "sub", "value"], t.label);
      assert.match(t.value, /^[\d.,]+x$/);
      assert.match(t.sub, /^(?:about )?\$[\d.,]+(?: IPO price)? to \$[\d.,]+$/, t.sub);
    }
  }
  for (const t of boomTiles()) assert.ok(!("delta" in t) && !("chip" in t), t.label);
  // the section's sources, its chart layouts and clients, its styles and the facts module, comments included
  for (const f of [SECTION, CSS, "lib/hub/attention.ts", ...LAYOUTS, ...CLIENTS]) {
    const src = read(f);
    assert.ok(!/round[\s-]?trip|roundTrip|ROUND_TRIP|drawdown|trough|delist|microsoft|hyperliquid|94\.42|95\.00|\bfell\b|-99|liveRuns|LIVE_SOURCE|afterFrac|downFrac/i.test(src), f);
  }
  // and every string the section, its clients and its layouts write themselves (string literals, template text, JSX
  // text and the visible attributes), which never pass through the facts module: the same guards
  for (const f of [SECTION, ...CLIENTS, ...LAYOUTS]) {
    const { all, shown } = literals(f);
    assert.ok(all.length > 2 && (shown.length > 0 || !f.endsWith(".tsx")), `${f}: its literals are read`);
    for (const s of all) {
      assert.ok(!NO_ROUND_TRIP.test(s), `${f}: "${s}"`);
      for (const m of s.matchAll(/\$[\d.,]*\d[BMK]?/g)) assert.ok(VAULT_USD.includes(m[0]) || VAULT_BILLIONS.includes(m[0]), `${f}: ${m[0]} ("${s}")`);
      for (const m of s.matchAll(/\b\d[\d.,]*x\b/g)) assert.ok([...VAULT_MULTIPLES, ...COMPUTED_MULTIPLES, ...AXIS.multiples].includes(m[0]), `${f}: ${m[0]} ("${s}")`);
    }
    for (const s of shown) for (const m of s.matchAll(NUMBER_TOKEN)) assert.ok(NUMBERS.has(m[0]), `${f}: ${m[0]} in "${s}"`);
  }
  // the definitions the footer lists for the section
  assert.deepEqual(
    ATTENTION_DEFINITIONS.map((d) => d.term),
    ["Source", "Pandemic boom", "2021 proof", "Multiple"],
  );
  for (const d of ATTENTION_DEFINITIONS) assert.ok(!NO_ROUND_TRIP.test(`${d.term} ${d.text}`) && !/8-K|SEC\b/.test(d.text), d.term);
});

test("the cycle: five steps, arrows 1 to 2 to 3 to 4 to 5 and back to 1, the levered buy in teal", () => {
  assert.equal(CYCLE.length, 5);
  assert.deepEqual(
    CYCLE.map((s) => s.n),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    CYCLE.map((s) => s.label),
    ["Narrative left for dead", "Attention arrives", "Rails for speculation get built", "Capital buys the most levered expression", "Narrative peaks in public"],
  );
  for (const s of CYCLE) {
    assert.ok(words(s.label) <= 6, s.label);
    assert.ok(words(s.ex) <= 6, s.ex);
  }
  assert.deepEqual(
    CYCLE.filter((s) => s.tone).map((s) => [s.n, s.tone]),
    [[4, "up"]],
    "the levered buy is the one highlighted step",
  );
  assert.ok(words(CYCLE_NEXT.label) <= 6 && words(CYCLE_NEXT.ex) <= 6);
  assert.match(CYCLE_ALT, /^The Attention Cycle as a loop of five steps: /);
  assert.ok(CYCLE_ALT.includes(CYCLE.map((s) => s.label.toLowerCase()).join(", ")), "the alt names the five steps in order");
  assert.match(CYCLE_HOW[0].text, /the cycle in five steps/);
  // the list view: the five steps, in order, numbered; the hand-off after the list, never a sixth step
  const list = cycleList();
  assert.deepEqual(
    list.steps.map((l) => l.term),
    CYCLE.map((s) => s.label),
  );
  assert.deepEqual(list.next, { term: CYCLE_NEXT.label, text: `${CYCLE_NEXT.ex}.` });
  for (const l of [...list.steps, list.next]) assert.ok(l.text.trim().endsWith("."), l.text);
  // the diagram: nodes spaced evenly (360 / n), one arc per step, the last one (in text colour) back to step 1; the
  // phone column: an arrow between each step, the hand-off from the last back up to the first
  const src = read(SECTION);
  assert.match(src, /const n = CYCLE\.length;\s*const deg = CYCLE\.map\(\(_, i\) => -90 \+ \(360 \/ n\) \* i\);/);
  assert.match(src, /for \(let i = 0; i < n; i\+\+\) \{[\s\S]*?const tip = rad\(i === n - 1 \? deg\[0\] \+ 360 : deg\[i \+ 1\]\) - d;[\s\S]*?const next = i === n - 1;/);
  assert.match(src, /for \(let i = 0; i < n - 1; i\+\+\) \{\s*const tip = ys\[i \+ 1\] - nr - 4;/);
  assert.match(src, /d: `M\$\{nx\} \$\{r1\(ys\[n - 1\] \+ nr \+ 4\)\}V/);
  assert.ok(!/\bdown\b/.test(src.match(/type Diagram = \{[\s\S]*?\};/)[0]), "no second tone on the diagram");
  assert.ok(!/\.ac-node\.down/.test(read(CSS)), "no round trip colour left in the styles");
});

test("the canon: the Law verbatim, attributed; the invalidation condition in one info line; no banned words", () => {
  assert.equal(THE_LAW, CANON_LAW);
  assert.equal(INVALIDATION, CANON_INVALIDATION);
  assert.equal(INVALIDATION_TELL, CANON_TELL);
  assert.equal(META_LINE, CANON_META);
  assert.ok(LAW_HOW.some((h) => h.text.includes(`"${META_LINE}"`)), "the Meta line, quoted whole");
  assert.equal(`${LAW_BY.name}, ${LAW_BY.work}, ${LAW_BY.date}`, "Jesus Martinez, The Attention Cycle, Aug 7 2026");
  const wrong = CYCLE_HOW.filter((h) => h.text.includes(INVALIDATION));
  assert.equal(wrong.length, 1, "one line carries what would prove it wrong");
  assert.ok(!/\n/.test(wrong[0].text));
  assert.ok(LAW_HOW.some((h) => /verbatim/i.test(h.text)));
  const texts = [read("lib/hub/attention.ts"), read(SECTION), read(CSS), ...LAYOUTS.map(read), ...CLIENTS.map(read), JSON.stringify(ATTENTION_DEFINITIONS)];
  for (const t of texts) {
    assert.ok(!/[\u2013\u2014]/.test(t), "no en or em dash");
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(t), "no banned phrase");
    assert.ok(!/martinezaccess/i.test(t));
    // the thesis is never a price call
    assert.ok(!/\bwill (?:do|go|hit|reach|pump|moon)\b|guarantee/i.test(t), "no forecast grammar");
  }
  // no guessed link to the X Article: the canon files do not give its URL
  assert.ok(!/https?:\/\//.test(read(SECTION) + read("lib/hub/attention.ts")), "no URL in the section");
});

test("where each number comes from: the info lines name the thesis (Aug 7 2026), Newzoo as reported there, and closes or peaks", () => {
  const src = (how) => how.find((h) => h.term === "Source").text;
  assert.equal(
    src(proofHow()),
    "Jesus Martinez, THE ATTENTION CYCLE, pinned X Article, Aug 7 2026: the thesis's verified data. Each start and peak is as the thesis states it: Activision's Feb 2019 price and peak close, Unity's IPO price and peak, the tokens' 2020 lows and 2021 highs.",
  );
  assert.match(src(boomHow()), /^Jesus Martinez, THE ATTENTION CYCLE, pinned X Article, Aug 7 2026: the thesis's verified data, and Newzoo's global games market forecasts as reported there\.$/);
  assert.deepEqual(SRC_LABEL, { cycle: "Jesus Martinez, Aug 7 2026", boom: "Thesis, Newzoo", proof: "Thesis" });
  // the start that is not a low says so (Unity's IPO price), and why Roblox has no multiple (a listing reference)
  const stocks = proofHow().find((h) => h.term === "Stocks").text;
  assert.match(stocks, /Unity starts at its IPO price, not at a low\./);
  assert.match(stocks, /Roblox has no multiple here: its \$45 start was its direct listing's reference price/);
  assert.deepEqual(
    proofTiles("stock").map((t) => [t.label, t.value, t.sub]),
    [
      ["Activision", "2.46x", "about $42 to $103.81"],
      ["Unity", "4.04x", "$52 IPO price to $210.00"],
    ],
  );
  assert.deepEqual(
    proofTiles("token").map((t) => [t.label, t.value, t.sub]),
    [
      ["SAND", "290x", "$0.02898 to $8.40"],
      ["AXS", "1,333x", "$0.1237 to $164.90"],
      ["GALA", "6,123x", "$0.0001347 to $0.8248"],
    ],
  );
  assert.deepEqual(proofTable()[1], ["Unity", "Stock", "$52 IPO price, Sep 2020", "$210.00 peak, Nov 18 2021", "4.04x, computed"]);
  assert.deepEqual(proofTable()[4], ["GALA", "Token", "$0.0001347 2020 low, Dec 28 2020", "$0.8248 2021 high, Nov 25 2021", "6,123x"]);
  assert.deepEqual(
    boomTiles().map((t) => [t.label, t.pre ? `${t.pre} ${t.value}` : t.value, t.sub]),
    [
      ["Activision, Feb 2019", "about $42", "Roughly 800 laid off, record profits"],
      ["Games market, 2020", "+$18.5B", "Newzoo's forecast raised in 5 months"],
      ["Activision, Feb 2021", "2.46x", "Peak close $103.81"],
    ],
  );
  // the boom's info: Take-Two with its date, League of Legends in the canon's guard words, Roblox's peak (no multiple)
  const how = Object.fromEntries(boomHow().map((h) => [h.term, h.text]));
  assert.match(how["2019, in a hole"], /Take-Two hit a two-year low of \$84\.41 in Feb 2019\./);
  assert.match(how["2020, attention arrives"], /League of Legends Worlds 2020 set a record on Riot's own average minute audience metric, 23\.0M \(record at the time\)\./);
  assert.match(how["2021, the boom"], /Roblox, which listed on Mar 10 2021 at a \$45 reference, peaked at \$141\.60 on Nov 22 2021\./);
  assert.match(how["2021, the boom"], /4\.04x its \$52 IPO price \(computed from those two prices\)/);
  // the boom: steps 1 to 3 in order, 2019 (in a hole), 2020 (attention arrives), 2021 (the boom)
  assert.deepEqual(
    boomHow().map((h) => h.term),
    ["Source", "2019, in a hole", "2020, attention arrives", "2021, the boom", "Chart"],
  );
  assert.deepEqual(
    boomTable().map((r) => r[0]),
    ["Feb 2019", "Feb 12 2019", "Feb 2019", "2019, mid-year", "2020, in five months", "2020", "Feb 12 2021", "Nov 18 2021", "Nov 22 2021"],
  );
  assert.equal(forecastAnswer(), "Newzoo cut its 2019 games forecast from $152.1B to $148.8B, then raised its 2020 forecast from $159.3B to $177.8B in five months, up $18.5B.");
  assert.equal(proofAnswer(), "The gaming tokens ran far further than the gaming stocks: GALA 6,123x, AXS 1,333x, SAND 290x, against Unity 4.04x, Activision 2.46x.");
  assert.deepEqual(boomTable().at(-1), ["Nov 22 2021", "Roblox peak", "$141.60, after a direct listing on Mar 10 2021 at a $45 reference"]);
});

test("labels: tiles at most 4 words with a second line of at most 6; captions, units, chart text and tips short", () => {
  for (const g of GROUPS) assert.ok(words(g.caption) <= 6 && /^(Stocks|Tokens), the (safe|levered) expression$/.test(g.caption), g.caption);
  for (const t of [...proofTiles("stock"), ...proofTiles("token"), ...boomTiles()]) {
    assert.ok(words(t.label) <= 4 && !/:\s*$/.test(t.label), t.label);
    assert.ok(words(t.sub) <= 6, t.sub);
  }
  // the boom's tile labels never wrap on a wide screen (white-space: nowrap) and its half panel's tiles are 130 px
  // across at 1440 (measured): textWidth, an upper bound about 1.2 times the drawn width, keeps them to 150 (the
  // clipped "2020 games market forecast" measures 190 and "Activision, Feb 12 2021" 168)
  for (const t of boomTiles()) assert.ok(textWidth(t.label, 13, "body") <= 150, `${t.label}: ${textWidth(t.label, 13, "body")}`);
  for (const v of Object.values(SRC_LABEL)) assert.ok(words(v) <= 5 && !/[.!?]$/.test(v), v);
  for (const u of [RUN_UP_UNIT, FORECAST_UNIT]) assert.ok(words(u) >= 1 && words(u) <= 3, u);
  for (const w of WIDTHS) {
    for (const m of [runUp(w), forecast(w)]) {
      for (const n of m.nodes) if (n.t === "text") assert.ok(words(n.s) <= 6, n.s);
      for (const h of m.hits) {
        assert.ok(words(h.tip.value) <= 6 && words(h.tip.name) <= 6, h.tip.name);
        for (const r of h.tip.rows ?? []) assert.ok(words(`${r.a} ${r.b}`) <= 6, `${r.a} ${r.b}`);
      }
    }
  }
});

test("wrap and the date and price words", () => {
  assert.deepEqual(wrap("Capital buys the most levered expression", 24), ["Capital buys the most", "levered expression"]);
  assert.deepEqual(wrap("Narrative peaks in public", 30), ["Narrative peaks in public"]);
  assert.deepEqual(wrap("Supercalifragilistic word", 5), ["Supercalifragilistic", "word"]);
  assert.deepEqual(wrap("", 10), []);
  // balanced: the same number of lines as a greedy wrap, the longest line as short as it can be
  assert.deepEqual(wrap("Capital buys the most levered expression", 34), ["Capital buys the most", "levered expression"]);
  assert.deepEqual(wrap("Narrative left for dead", 40), ["Narrative left for dead"]);
  assert.equal(dateText("2021-11-06"), "Nov 6 2021");
  assert.equal(dateText("2019-02"), "Feb 2019");
  assert.equal(usdText({ usd: 42, approx: 0.5 }), "about $42");
  assert.equal(usdText({ usd: 45, decimals: 0 }), "$45");
  assert.equal(usdText({ usd: 210 }), "$210.00");
  assert.equal(usdText({ usd: 164.9 }), "$164.90");
  assert.equal(usdText({ usd: 0.0001347 }), "$0.0001347");
  assert.equal(usdText({ usd: 0.02898 }), "$0.02898");
});

// ---------- the two charts: pure layouts ----------

const FS = { "t-tick": 11, "t-lab": 12, "t-cap": 12, "t-name": 13 };
/** A text node's box (estimated with the hub's own textWidth, body font), its x from the anchor. */
function box(n) {
  const fs = FS[n.c.split(" ")[0]];
  assert.ok(fs, `a known text class: ${n.c}`);
  const w = textWidth(n.s, fs, "body");
  const x0 = n.a === "end" ? n.x - w : n.a === "middle" ? n.x - w / 2 : n.x;
  return { s: n.s, x0, x1: x0 + w, y0: n.y - fs * 0.8, y1: n.y + fs * 0.25 };
}
const overlap = (a, b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

test("the charts: every label inside the width and the height, none over another, at 240 to 1000 px", () => {
  for (const w of WIDTHS) {
    for (const [name, m] of [
      ["run up", runUp(w)],
      ["forecast", forecast(w)],
    ]) {
      assert.equal(m.w, w, `${name} ${w}: drawn at its width`);
      const boxes = m.nodes.filter((n) => n.t === "text").map(box);
      for (const b of boxes) {
        assert.ok(b.x0 >= -0.5 && b.x1 <= m.w + 0.5, `${name} ${w}: "${b.s}" from ${b.x0} to ${b.x1}`);
        assert.ok(b.y0 >= -0.5 && b.y1 <= m.h + 0.5, `${name} ${w}: "${b.s}" from ${b.y0} to ${b.y1} of ${m.h}`);
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `${name} ${w}: "${boxes[i].s}" over "${boxes[j].s}"`);
      // no mark crosses the width either
      for (const n of m.nodes) {
        if (n.t === "line") assert.ok(Math.min(n.x1, n.x2) >= 0 && Math.max(n.x1, n.x2) <= m.w, `${name} ${w}: a line`);
        if (n.t === "circle") assert.ok(n.cx - n.r >= 0 && n.cx + n.r <= m.w, `${name} ${w}: a dot`);
      }
      for (const h of m.hits) assert.ok(h.cx >= 0 && h.cx <= m.w && h.cy >= 0 && h.cy <= m.h, `${name} ${w}: the tip's anchor`);
      assert.equal(m.hitMode, "y");
    }
  }
});

test("the run up: one bar and one hit per run, log length, two labelled groups, no gold, no percent", () => {
  for (const w of WIDTHS) {
    const m = runUp(w);
    assert.equal(m.hits.length, RUNS.length, `${w}: a hit per run`);
    assert.deepEqual(
      m.hits.map((h) => h.key),
      RUNS.map((r) => r.id),
    );
    const bars = m.nodes.filter((n) => n.t === "path");
    assert.deepEqual(
      bars.map((b) => b.c),
      ["m-cat1", "m-cat1", "m-cat2", "m-cat2", "m-cat2"],
      "stocks blue, tokens violet",
    );
    // the groups are told apart by words, not colour alone: the group labels, and each tip names stock or token
    const texts = m.nodes.filter((n) => n.t === "text").map((n) => n.s);
    assert.ok(texts.includes("Stocks") && texts.includes("Tokens"), `${w}: the group labels`);
    assert.deepEqual(
      m.hits.map((h) => h.tip.name),
      ["Activision, stock", "Unity, stock, computed multiple", "SAND, token", "AXS, token", "GALA, token"],
    );
    for (const r of RUNS.map((x) => x.name)) assert.ok(texts.includes(r), `${w}: ${r} named`);
    // the ticks: 1x and 10,000x always (the ends), 100x between them; all five where they fit
    const ticks = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick").map((n) => n.s);
    assert.ok(["1x", "100x", "10,000x"].every((t) => ticks.includes(t)), `${w}: ${ticks.join(" ")}`);
    if (w >= 324) assert.deepEqual(ticks, [...RUN_UP_TICKS], `${w}: every power of ten labelled`);
    // gridlines at every power of ten and the 1x axis
    assert.equal(m.nodes.filter((n) => n.t === "line" && n.c === "viz-grid").length, RUN_UP_DECADES);
    assert.equal(m.nodes.filter((n) => n.t === "line" && n.c === "viz-axis").length, 1);
  }
  // the bar lengths: log10(multiple) over 4 decades
  assert.equal(runUpFrac(1), 0);
  assert.equal(runUpFrac(10000), 1);
  assert.ok(Math.abs(runUpFrac(6123) - Math.log10(6123) / 4) < 1e-12);
  assert.ok(Math.abs(runUpFrac(2.46) - Math.log10(2.46) / 4) < 1e-12);
  assert.deepEqual([...RUN_UP_TICKS], ["1x", "10x", "100x", "1,000x", "10,000x"]);
  // ordered by length within a group, as the multiples are
  for (const g of ["stock", "token"]) {
    const fr = runUpRows()
      .filter((r) => r.group === g)
      .map((r) => runUpFrac(r.multiple));
    assert.ok(fr.every((f, i) => i === 0 || fr[i - 1] < f), g);
  }
  // the captions' key squares and the bars use the same colour per group
  for (const g of GROUPS) assert.equal(g.key, RUN_UP_GROUPS[g.group].key, g.group);
});

test("the forecast: Newzoo's 2019 cut (coral) against its 2020 raise (teal), both ends labelled, one hit per year", () => {
  for (const w of WIDTHS) {
    const m = forecast(w);
    assert.deepEqual(
      m.hits.map((h) => [h.key, h.tip.value, h.tip.name, h.tip.rows]),
      [
        ["y2019", "$152.1B to $148.8B", "2019 forecast, cut mid-year", undefined],
        ["y2020", "+$18.5B", "2020 forecast, $159.3B to $177.8B", undefined],
      ],
    );
    // the compact card (about 62 px: a value and one line) fits: above the second row (ChartTip allows 12 px over
    // the top), and below the first within the chart's height
    const CARD = 62;
    assert.ok(m.hits[1].y - CARD - 8 >= -12, `${w}: room above the 2020 row`);
    assert.ok(m.hits[0].y + m.hits[0].h + 8 + CARD <= m.h, `${w}: room under the 2019 row`);
    const texts = m.nodes.filter((n) => n.t === "text").map((n) => n.s);
    for (const t of ["$152.1B", "$148.8B", "$159.3B", "$177.8B", "2019 forecast, cut mid-year", "2020 forecast, up in 5 months"]) assert.ok(texts.includes(t), `${w}: ${t}`);
    assert.deepEqual(
      m.nodes.filter((n) => n.t === "path").map((n) => n.c),
      ["m-down", "m-up"],
    );
    // the arrow points the way the forecast moved: left for the cut, right for the raise
    const dots = m.nodes.filter((n) => n.t === "circle");
    const tips = m.nodes.filter((n) => n.t === "path").map((p) => Number(p.d.slice(1).split(" ")[0]));
    assert.ok(tips[0] < dots[0].cx && tips[1] > dots[1].cx, `${w}: the arrows' directions`);
  }
  assert.deepEqual([...FORECAST_DOMAIN], [140, 180]);
  assert.equal(forecastTick(150), "$150B");
});

// ---------- the shell: what the section renders ----------

const parse = (f) => ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/**
 * Every string a source file writes itself (import paths aside): string literals, template text, JSX text (`all`);
 * and the ones a reader is shown (`shown`): JSX text and the text attributes (aria-label, title, alt, caption, label,
 * question, answer, summary).
 */
function literals(f) {
  const sf = parse(f);
  const all = [];
  const shown = [];
  const SHOWN = new Set(["aria-label", "title", "alt", "caption", "label", "question", "answer", "summary"]);
  const texts = (e) => {
    if (!e) return [];
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
    if (ts.isTemplateExpression(e)) return [e.head.text, ...e.templateSpans.map((s) => s.literal.text)];
    if (ts.isJsxExpression(e)) return texts(e.expression);
    return [];
  };
  const visit = (n) => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) all.push(n.text);
    if (ts.isJsxText(n) && n.text.trim()) {
      all.push(n.text);
      shown.push(n.text);
    }
    if (ts.isJsxAttribute(n) && SHOWN.has(n.name.getText(sf))) shown.push(...texts(n.initializer));
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { all, shown };
}

/** Strings an expression in the section renders, resolved against the facts module where it names one. */
const KNOWN = new Map([
  ["THE_LAW", THE_LAW],
  ["LAW_BY.name", LAW_BY.name],
  ["LAW_BY.work", LAW_BY.work],
  ["LAW_BY.date", LAW_BY.date],
  ["SRC_LABEL.cycle", SRC_LABEL.cycle],
  ["SRC_LABEL.boom", SRC_LABEL.boom],
  ["SRC_LABEL.proof", SRC_LABEL.proof],
  ["FORECAST_UNIT", FORECAST_UNIT],
  ["RUN_UP_UNIT", RUN_UP_UNIT],
  // the longer of the two group captions
  ["g.caption", GROUPS.map((g) => g.caption).sort((a, b) => words(b) - words(a))[0]],
]);

/** Every visible text run in the section: an element's own text, its expressions resolved (unknown ones as one word). */
function runs() {
  const f = SECTION;
  const sf = parse(f);
  const HIDDEN = new Set(["details", "HowTo", "TableView", "title", "desc"]);
  const INLINE = new Set(["b", "strong", "em", "i", "span", "a", "cite"]);
  const out = [];
  const expr = (e) => {
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    const k = e.getText(sf);
    return KNOWN.has(k) ? KNOWN.get(k) : "X";
  };
  const own = (children) =>
    children
      .map((ch) => {
        if (ts.isJsxText(ch)) return ch.text;
        if (ts.isJsxExpression(ch)) return ch.expression ? ` ${expr(ch.expression)} ` : "";
        if (ts.isJsxElement(ch) && INLINE.has(ch.openingElement.tagName.getText(sf))) return own(ch.children);
        return " ";
      })
      .join("")
      .replace(/\s+/g, " ")
      .replace(/ ([,.])/g, "$1")
      .trim();
  const visit = (node, hidden, tags) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const open = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = open.tagName.getText(sf);
      hidden = hidden || HIDDEN.has(tag);
      tags = [...tags, tag];
      if (ts.isJsxElement(node)) {
        const t = own(node.children);
        if (t) out.push({ text: t, hidden, tags, at: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
      }
    }
    ts.forEachChild(node, (ch) => visit(ch, hidden, tags));
  };
  visit(sf, false, []);
  return out;
}

test("shell: visible text runs are at most 6 words, except the one blockquote (the Law) and its attribution", () => {
  const all = runs();
  assert.ok(all.some((r) => r.text === "The Attention Cycle"), "the section title is found");
  assert.ok(all.some((r) => r.text === KNOWN.get("g.caption")), "the group captions are found");
  // the panel titles, passed as props and rendered as the h3: the boom before the proof
  const titles = [...read(SECTION).matchAll(/<Panel\s+id="[^"]+"\s+title="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(titles, ["The cycle", "The Law", "The pandemic gaming boom", "The 2021 proof"]);
  for (const t of titles) assert.ok(words(t) <= 6, t);
  const long = all.filter((r) => !r.hidden && words(r.text) > 6);
  // the exceptions: the Law in the blockquote, and the figcaption beside it, both inside the one .ac-q figure
  const allowed = long.filter((r) => r.tags.includes("blockquote") || r.tags.includes("figcaption"));
  assert.deepEqual(
    long.filter((r) => !allowed.includes(r)).map((r) => `${SECTION}:${r.at}: "${r.text.slice(0, 60)}"`),
    [],
  );
  assert.deepEqual(
    allowed.map((r) => r.text),
    [THE_LAW, "Jesus Martinez, The Attention Cycle, Aug 7 2026"],
  );
  const src = read(SECTION);
  assert.equal(src.match(/<blockquote\b/g).length, 1, "one blockquote");
  assert.equal(src.match(/\{THE_LAW\}/g).length, 1, "the Law is rendered once");
  assert.match(src, /<figure className="ac-q">\s*<blockquote className="ac-law">\{THE_LAW\}<\/blockquote>\s*<figcaption className="ac-by">/);
});

test("shell: the diagram's text equivalent, the disclosures and the keyboard", () => {
  const src = read(SECTION);
  // an ordered list behind the list icon (a real summary button), the info disclosures, and both charts' table views
  assert.match(
    src,
    /<details className="tv ac-list">\s*<summary className="p-tool" aria-label="Show as list"[^>]*>\s*<TableIcon \/>\s*<\/summary>\s*<div className="ac-lv">\s*<ol className="ac-ol">\s*\{list\.steps\.map\([\s\S]*?<\/ol>\s*\{\/\*[^*]*\*\/\}\s*<p className="ac-next">\s*<b>\{list\.next\.term\}<\/b> \{list\.next\.text\}\s*<\/p>/,
  );
  assert.match(src, /how=\{<HowTo items=\{CYCLE_HOW\} \/>\}/);
  assert.match(src, /how=\{<HowTo items=\{LAW_HOW\} \/>\}/);
  assert.match(src, /how=\{<HowTo items=\{boomHow\(\)\} \/>\}/);
  assert.match(src, /how=\{<HowTo items=\{proofHow\(\)\} \/>\}/);
  assert.equal(src.match(/<TableView\b/g).length, 2, "a table view for each chart");
  assert.match(src, /rows=\{boomTable\(\)\}/);
  assert.match(src, /rows=\{proofTable\(\)\}/);
  // the charts: the hub's ChartFigure (hover, keyboard focus, tooltips), fed plain rows from the server
  assert.match(src, /<AttentionForecast rows=\{forecastRows\(\)\} title="[^"]+" summary=\{forecastAnswer\(\)\} \/>/);
  assert.match(src, /<AttentionRunUp rows=\{runUpRows\(\)\} title="The 2021 proof" summary=\{proofAnswer\(\)\} \/>/);
  for (const f of CLIENTS) {
    const c = read(f);
    assert.match(c, /^"use client";/);
    assert.match(c, /<ChartFigure\b/);
    assert.ok(!/fetch\(|useEffect/.test(c), `${f}: nothing read from the browser`);
  }
  // every diagram variant is an image with a name; nothing in it takes focus
  assert.match(src, /role="img"\s*aria-label=\{CYCLE_ALT\}\s*focusable="false"/);
  assert.ok(!/tabIndex|onClick|onKey|"use client"/.test(src), "static: the section itself is a server component");
  // panels: the hub's classes, titled by an h3 the figure is labelled by
  for (const id of ["ac-cycle", "ac-boom", "ac-proof"]) assert.match(src, new RegExp(`aria-labelledby="${id}-t"`));
  assert.match(src, /<h3 className="p-title" id=\{t\}>/);
  // the proof's groups: a caption with its key square, then its tiles
  assert.match(src, /<h4 className="ac-gh">\s*<span className=\{`lk lk-rect k-\$\{g\.key\}`\} aria-hidden="true" \/>\s*\{g\.caption\}\s*<\/h4>\s*<StatTiles items=\{proofTiles\(g\.group\)\} \/>/);
  // no gold anywhere in the section's code or styles
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, "");
  const strip = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const t of [css, strip(src), ...LAYOUTS.map((f) => strip(read(f))), ...CLIENTS.map((f) => strip(read(f)))]) {
    assert.ok(!/gold|#F5C542|#D99A1E|#C9A24B|#E7CD92|amber|warn/i.test(t), "no gold");
  }
  // no sideways scroll: the diagram never exceeds its box; the narrow variant fits 320 px
  assert.match(css, /\.ac-svg \{[^}]*max-width: 100%/);
  assert.match(css, /\.ac-svg\.acv-n \{ display: block; width: 100%; max-width: 340px; \}/);
});

test("no marks dependency: the section takes no props and reads nothing at run time", () => {
  const src = read(SECTION)
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(src, /export default function AttentionSection\(\) \{/);
  assert.ok(!/\bmarks\b|MarksData|PanelShell|renderedAt|freshness|asOf|Unavailable|liveRuns|@\/lib\/hub\/(?:sources|hyperliquid|cached|freshness)/.test(src), "no marks read, no freshness");
  const lib = read("lib/hub/attention.ts");
  // the facts module imports only the formatter at run time (types from the two layouts)
  assert.deepEqual(
    [...lib.matchAll(/^import (?!type\b).*from "([^"]+)";$/gm)].map((m) => m[1]),
    ["./format.ts"],
  );
  assert.ok(!/hyperliquid|MarksCoin|markPx/i.test(lib));
  const page = read("app/(swarm)/swarm/hub/page.tsx");
  assert.match(page, /<AttentionSection \/>/);
  assert.ok(!/<AttentionSection\s+[a-z]/.test(page), "the page passes it nothing");
});

test("the aperture mark: the canon's files, unchanged, as the section label at 28 px", () => {
  const sha = (f) => createHash("sha256").update(readFileSync(new URL(f, root))).digest("hex");
  // deck-system/brand/ac-mark.svg and ac-mark-small.svg as copied (byte for byte)
  assert.equal(sha("public/brand/swarm/ac-mark.svg"), "57c9101f95fed7882e03dbdae239a90fa29734be0df1cbeafee8e7850d43c865");
  assert.equal(sha("public/brand/swarm/ac-mark-small.svg"), "1df3922e43dcaf9aad22ce80f963ff345c3cfadb07f467700d316f5b98c0046a");
  // its own three colours (a gold rim, a gold light opening, stone blades): kept as they are, never recoloured
  for (const f of ["ac-mark.svg", "ac-mark-small.svg"]) {
    const fills = [...read(`public/brand/swarm/${f}`).matchAll(/fill="(#[0-9A-F]{6})"/gi)].map((m) => m[1].toUpperCase());
    assert.deepEqual(fills, ["#C9A24B", "#E7CD92", "#22201B"], f);
  }
  const src = read(SECTION);
  // under 40 px the small cut reads crisper (brand README); 28 px is the full mark's minimum, so either is in bounds
  assert.match(src, /<img className="ac-mark" src="\/brand\/swarm\/ac-mark-small\.svg" alt="" width=\{28\} height=\{28\} \/>/);
  const css = read(CSS);
  // clear space: one fifth of 28 px (5.6) on every side: 6 px above and below, 12 px to the title
  assert.match(css, /\.ac-mark \{ flex: none; display: block; width: 28px; height: 28px; margin: 6px 0; \}/);
  assert.match(css, /\.ac-h \{ display: flex; align-items: center; gap: 12px; \}/);
  assert.ok(!/\.ac-mark[^{]*\{[^}]*(?:filter|transform|rotate|box-shadow|opacity)/.test(css), "never rotated, filtered or given a glow");
});

test("the page: the section last, after Bittensor; the nav keeps indices 0 to 2 and appends it; its Sources and method lines", () => {
  const page = read("app/(swarm)/swarm/hub/page.tsx");
  const at = (s) => page.indexOf(s);
  const tag = "<AttentionSection />";
  assert.ok(at("<BittensorSection ") > 0 && at(tag) > at("<BittensorSection ") && at(tag) < at("<Footer "), "after Bittensor, before the footer");
  assert.match(page, /import "\.\/charts-attention\.css";/);
  assert.match(page, /\{ title: SECTIONS\[3\]\.label, items: ATTENTION_DEFINITIONS \}/);
  const sidebar = read("app/(swarm)/swarm/hub/_components/Sidebar.tsx");
  assert.match(
    sidebar,
    /\{ id: "sentiment", label: "Market sentiment" \},\s*\{ id: "whales", label: "Whale tracker" \},\s*\{ id: "bittensor", label: "Bittensor" \},\s*\{ id: "attention", label: "The Attention Cycle" \},/,
  );
  // the hub's own Section (id "attention", its h2 "attention-h"), the mark in its title, no Updated stamp (fixed facts)
  assert.match(read(SECTION), /<Section\s+id="attention"\s+title=\{\s*<span className="ac-h">[\s\S]*?<\/span>\s*\}\s+updated=\{null\}\s*>/);
  for (const d of ATTENTION_DEFINITIONS) assert.ok(d.term && d.text && !/[\u2013\u2014]/.test(d.text), d.term);
  assert.ok(ATTENTION_DEFINITIONS.some((d) => /Newzoo/.test(d.text)), "the definitions name Newzoo");
  assert.ok(!ATTENTION_DEFINITIONS.some((d) => /Hyperliquid|8-K|round trip/i.test(d.text)), "nothing of the round trip's sources");
});
