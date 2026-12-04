// The Attention Cycle section (lib/hub/attention.ts, _components/AttentionSection.tsx): the facts and the canon's
// rules. Every fact has a public source and a date (and says whether it is PERMANENT); the multiples are the vault's low
// and high, cited on the page to the thesis article; the AXS and GALA lows and highs equal an independent all-time low
// and high (CoinGecko, ac-coingecko-2026-12-04.json, a real read used here only as a cross-check: it is not a hub
// source and the page never names it); a multiple never exists without its round trip in the one view model the
// tiles, bars and table come from; the AXS and GALA round trips run to the live Hyperliquid perp marks of the page's
// marks read (liveRuns, checked on the real metaAndAssetCtxs read of Dec 4 2026, 05:28 UTC,
// hl-meta-ctxs-2026-12-04.json.gz), timed to that read, and a missing mark leaves its run out; the Law, the Meta line and
// the tell are verbatim; and the section's visible text runs are at most 6 words except the one blockquote.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import ts from "typescript";
import {
  CYCLE,
  CYCLE_HOW,
  CROSS_CHECKED_ON,
  CYCLE_NEXT,
  INVALIDATION,
  INVALIDATION_TELL,
  LAW_BY,
  LAW_HOW,
  LIVE_SOURCE,
  META_LINE,
  ROUND_TRIP_TICKS,
  RUNS,
  RUN_UP_TICKS,
  SOURCES,
  SRC_LABEL,
  THE_LAW,
  VAULT_VERIFIED,
  computedMultiple,
  cycleList,
  dateText,
  liveRuns,
  multipleText,
  proofHow,
  proofRows,
  proofTable,
  proofTiles,
  usdText,
  whenText,
  wrap,
} from "../lib/hub/attention.ts";
import { ATTENTION_DEFINITIONS } from "../lib/hub/definitions.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const words = (s) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
// the page's marks read: every listed Hyperliquid perp (hub-marks-v3), here the real read of Dec 4 2026, 05:28:01 UTC
const MARKS = parseMarks(JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/hl-meta-ctxs-2026-12-04.json.gz", import.meta.url))).toString("utf8"))).coins;
const READ_AT = Date.parse("2026-12-04T05:28:01.788Z");
const LIVE = liveRuns(MARKS, READ_AT);
const GECKO = JSON.parse(readFileSync(new URL("./fixtures/hub/ac-coingecko-2026-12-04.json", import.meta.url), "utf8"));
const SECTION = "app/(swarm)/swarm/hub/_components/AttentionSection.tsx";
const ISO = /^\d{4}-\d{2}(?:-\d{2})?$/;

// The canon, as written in attention-cycle-canon (SKILL.md "The Law" and "What would prove him wrong").
const CANON_LAW =
  "Capital does not buy the best expression of a narrative. It buys the most levered one. And it does that at the exact moment the narrative has the most attention and the least remaining upside in its safe expression.";
const CANON_INVALIDATION =
  "If leverage unwinds out of equities and does not appear anywhere else, this is not a rotation, it is a deleveraging, and the thesis is wrong.";
// the vault's falsification log and the canon's Meta line, as written
const CANON_TELL = "FINRA margin debt falling while crypto volume also keeps falling, for two consecutive months.";
const CANON_META = "The narrative peaked when the biggest company on earth put it in its name. The price peaked four weeks later.";

/** Every price point in the facts (and the live second halves on the real read), with where it sits. */
function points() {
  const out = [];
  for (const r of LIVE) for (const k of ["low", "peak", "after"]) if (r[k]) out.push({ at: `${r.id}.${k}`, p: r[k] });
  return out;
}

test("every fact has a named source and a date, and says whether it is PERMANENT", () => {
  for (const s of Object.values(SOURCES)) {
    assert.ok(s.name.trim().length > 3, s.name);
    assert.match(s.date, ISO, s.name);
  }
  for (const { at, p } of points()) {
    assert.ok(p.source && p.source.name && ISO.test(p.source.date), `${at}: a source with a date`);
    assert.match(p.date, ISO, `${at}: the price's own date`);
    assert.equal(typeof p.permanent, "boolean", `${at}: PERMANENT or not`);
    assert.ok(p.usd > 0, at);
    if (p.permanent) {
      // a closed historical fact, cited to a public source: the thesis article, or a filing dated when it was filed
      assert.ok([SOURCES.article, SOURCES.sec].includes(p.source), `${at}: permanent from ${p.source.name}`);
      assert.ok(p.date <= p.source.date, `${at}: a source is not older than its price`);
    } else {
      // outside the PERMANENT section: a live Hyperliquid mark, dated and timed to the marks read it came from
      assert.equal(p.source.name, LIVE_SOURCE, `${at}: the live source`);
      assert.equal(p.at, READ_AT, `${at}: timed to the read`);
      assert.equal(p.date, new Date(READ_AT).toISOString().slice(0, 10), `${at}: dated the day it was read`);
      assert.equal(p.source.date, p.date, `${at}: the source's date is the read's`);
      assert.ok(p.source.date > VAULT_VERIFIED, `${at}: newer than the vault stamp`);
    }
  }
  for (const s of CYCLE) assert.ok(s.source && s.source.name && ISO.test(s.source.date), `step ${s.n}`);
  // the vault is an internal file: never a source the page names
  assert.ok(!("vault" in SOURCES));
  assert.ok(Object.values(SOURCES).every((s) => !/vault|PERMANENT|coingecko/i.test(s.name)));
  assert.deepEqual(Object.keys(SOURCES), ["article", "sec"]);
  assert.ok(VAULT_VERIFIED < CROSS_CHECKED_ON);
  // only Activision's second half is fixed; AXS and GALA name the perp whose mark is theirs
  assert.deepEqual(RUNS.map((r) => [r.id, r.perp ?? null, r.after ? r.after.usd : null]), [
    ["atvi", null, 95],
    ["axs", "AXS", null],
    ["gala", "GALA", null],
  ]);
  assert.equal(SOURCES.article.date, "2026-08-07");
});

test("cross-check: the AXS and GALA lows and highs the thesis states are CoinGecko's all-time low and high (CROSS_CHECKED_ON)", () => {
  const by = Object.fromEntries(RUNS.map((r) => [r.id, r]));
  for (const [id, gid] of [
    ["axs", "axie-infinity"],
    ["gala", "gala"],
  ]) {
    const g = GECKO.find((x) => x.id === gid).market_data;
    const run = by[id];
    assert.equal(run.low.source, SOURCES.article, `${id}: low cited to the thesis`);
    assert.equal(run.peak.source, SOURCES.article, `${id}: high cited to the thesis`);
    assert.equal(run.low.usd, Number(g.atl.usd.toPrecision(4)), `${id}: the all-time low`);
    assert.equal(run.peak.usd, Number(g.ath.usd.toPrecision(4)), `${id}: the all-time high`);
    assert.equal(run.low.date, g.atl_date.usd.slice(0, 10), `${id}: the low's day`);
    assert.equal(run.peak.date, g.ath_date.usd.slice(0, 10), `${id}: the high's day`);
  }
  assert.equal(CROSS_CHECKED_ON, "2026-12-04");
  assert.equal(by.atvi.low.source, SOURCES.article);
  assert.equal(by.atvi.peak.source, SOURCES.article);
});

test("the multiples are the vault's low and high, within rounding (a rounded low allows its range)", () => {
  const stated = { atvi: 2.46, axs: 1333, gala: 6123 };
  for (const r of RUNS) {
    assert.equal(r.multiple, stated[r.id], `${r.id}: the vault's PERMANENT multiple`);
    const c = computedMultiple(r);
    if (r.low.approx) {
      assert.ok(c.min <= r.multiple && r.multiple <= c.max, `${r.id}: ${r.multiple} outside ${c.min.toFixed(3)} to ${c.max.toFixed(3)}`);
    } else if (r.multiple >= 100) {
      assert.equal(Math.round(c.mid), r.multiple, `${r.id}: ${c.mid}`);
    } else {
      assert.equal(c.mid.toFixed(2), r.multiple.toFixed(2), `${r.id}: ${c.mid}`);
    }
  }
  // the vault's figures, verbatim
  const by = Object.fromEntries(RUNS.map((r) => [r.id, r]));
  assert.deepEqual([by.gala.low.usd, by.gala.low.date, by.gala.peak.usd, by.gala.peak.date], [0.0001347, "2020-12-28", 0.8248, "2021-11-25"]);
  assert.deepEqual([by.axs.low.usd, by.axs.low.date, by.axs.peak.usd, by.axs.peak.date], [0.1237, "2020-11-06", 164.9, "2021-11-06"]);
  assert.deepEqual([by.atvi.low.usd, by.atvi.low.approx, by.atvi.low.date, by.atvi.peak.usd, by.atvi.peak.date], [42, 0.5, "2019-02", 103.81, "2021-02-12"]);
  assert.deepEqual(RUNS.map((r) => multipleText(r.multiple)), ["2.46x", "1,333x", "6,123x"]);
});

test("both halves: no multiple without its round trip in the view model, on the tiles, the bars or the table", () => {
  const rows = proofRows(LIVE);
  assert.deepEqual(
    rows.map((r) => [r.name, r.multipleText, r.roundTripText]),
    [
      ["Activision", "2.46x", "-8.5%"],
      ["AXS", "1,333x", "-99.6%"],
      ["GALA", "6,123x", "-99.8%"],
    ],
  );
  for (const r of rows) {
    assert.ok(Number.isFinite(r.multiple) && Number.isFinite(r.roundTrip) && r.roundTrip < 0, r.id);
    assert.ok(r.upFrac > 0 && r.upFrac <= 1 && r.downFrac > 0 && r.downFrac <= 1, r.id);
  }
  // a run without its second half (or with a broken one) is left out, never shown bare
  const gala = LIVE.find((r) => r.id === "gala");
  assert.deepEqual(proofRows([{ ...gala, after: undefined }]), []);
  assert.deepEqual(proofRows([RUNS.find((r) => r.id === "gala")]), [], "no live mark, no row");
  assert.deepEqual(proofRows([{ ...gala, after: { ...gala.after, usd: 0 } }]), []);
  assert.deepEqual(proofRows([{ ...gala, after: { ...gala.after, usd: Number.NaN } }]), []);
  // every surface is built from the rows, both halves together
  for (const t of proofTiles(rows)) {
    assert.match(t.value, /x$/);
    assert.ok(t.delta && /^-\d/.test(t.delta.text) && t.delta.dir === "down", `${t.label}: its round trip is the chip`);
    assert.ok(words(t.label) <= 4 && !/:\s*$/.test(t.label), t.label);
  }
  for (const [i, cells] of proofTable(rows).entries()) {
    assert.equal(cells.length, 3);
    assert.ok(cells[1].startsWith(`${rows[i].multipleText}, from `) && cells[2].startsWith(`${rows[i].roundTripText}, to `), cells.join(" | "));
  }
  assert.deepEqual(proofTable(rows)[2], ["GALA", "6,123x, from $0.0001347 (Dec 28 2020) to $0.8248 (Nov 25 2021)", "-99.8%, to $0.001321 on Hyperliquid (Dec 4 2026, 05:28 UTC)"]);
  assert.deepEqual(proofTable(rows)[1], ["AXS", "1,333x, from $0.1237 (Nov 6 2020) to $164.90 (Nov 6 2021)", "-99.6%, to $0.5849 on Hyperliquid (Dec 4 2026, 05:28 UTC)"]);
  // the tiles: the multiple, its round trip as the chip; a live one says what it is measured to
  assert.deepEqual(
    proofTiles(rows).map((t) => [t.label, t.value, t.delta.text]),
    [
      ["Activision, safe", "2.46x", "-8.5%"],
      ["AXS, levered", "1,333x", "-99.6% to 05:28 UTC"],
      ["GALA, levered", "6,123x", "-99.8% to 05:28 UTC"],
    ],
  );
  assert.deepEqual(proofTable(rows)[0], ["Activision", "2.46x, from about $42 (Feb 2019) to $103.81 (Feb 12 2021)", "-8.5%, to $95.00 Microsoft cash price (Jan 18 2022)"]);
  // the bars: log scale for the run up (10,000x is the end), linear for the round trip
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.ok(Math.abs(by.gala.upFrac - Math.log10(6123) / 4) < 1e-9 && Math.abs(by.gala.downFrac + by.gala.roundTrip) < 1e-9);
  assert.deepEqual([...RUN_UP_TICKS], ["1x", "100x", "10,000x"]);
  assert.deepEqual([...ROUND_TRIP_TICKS], ["0%", "-50%", "-100%"]);
});

test("the round trips: Microsoft's $95.00 cash price (8-K, Jan 18 2022) and the live Hyperliquid marks, timed to the read", () => {
  const by = Object.fromEntries(LIVE.map((r) => [r.id, r]));
  // DECK LAB correction: $95.00 a share in cash, not the $94.42 last close
  assert.equal(by.atvi.after.usd, 95);
  assert.equal(by.atvi.after.source, SOURCES.sec);
  assert.equal(by.atvi.after.date, "2022-01-18");
  assert.equal(by.atvi.after.at, undefined, "a fixed price has no read time");
  assert.equal(usdText(by.atvi.after), "$95.00");
  assert.equal(LIVE.find((r) => r.id === "atvi"), RUNS.find((r) => r.id === "atvi"), "Activision is kept as it is");
  // AXS and GALA: the perp's mark as read, unrounded, with the read's time
  for (const [id, coin, mark, shown, rt] of [
    ["axs", "AXS", 0.58493, "$0.5849", "-99.6%"],
    ["gala", "GALA", 0.001321, "$0.001321", "-99.8%"],
  ]) {
    const run = by[id];
    assert.equal(run.after.usd, MARKS.find((c) => c.coin === coin).markPx, `${id}: the mark read`);
    assert.equal(run.after.usd, mark);
    assert.equal(run.after.permanent, false);
    assert.equal(run.after.what, "on Hyperliquid");
    assert.equal(usdText(run.after), shown);
    assert.equal(whenText(run.after), "Dec 4 2026, 05:28 UTC");
    const raw = mark / run.peak.usd - 1;
    assert.equal(proofRows([run])[0].roundTrip, raw);
    assert.equal(proofRows([run])[0].roundTripText, rt);
  }
  // the info lines name each source and date, and the as-of time of the live marks
  const text = proofHow(proofRows(LIVE)).map((h) => h.text).join(" ");
  for (const s of ["8-K", "SEC EDGAR", "Jan 18 2022", "Hyperliquid perp mark", "THE ATTENTION CYCLE", "Dec 4 2026, 05:28 UTC", "Aug 7 2026", "$95.00", "$0.5849", "$0.001321", "read every minute"]) {
    assert.ok(text.includes(s), `info names ${s}`);
  }
  assert.ok(!/vault|PERMANENT|coingecko/i.test(text), "the internal vault is never named, nor a source the hub excludes");
});

test("a missing mark: its run is left out, never a guessed price; no marks read leaves Activision alone (the panel is Unavailable)", () => {
  const names = (runs) => proofRows(runs).map((r) => r.name);
  // no read at all (Hyperliquid did not answer), or a read without a time
  assert.deepEqual(names(liveRuns(null, null)), ["Activision"]);
  assert.deepEqual(names(liveRuns(MARKS, null)), ["Activision"]);
  assert.deepEqual(names(liveRuns(MARKS, Number.NaN)), ["Activision"]);
  // a read without the AXS perp (delisted, say): GALA still shows, AXS is left out
  assert.deepEqual(names(liveRuns(MARKS.filter((c) => c.coin !== "AXS"), READ_AT)), ["Activision", "GALA"]);
  // the perps are found by name, never by place: the marks in any order give the same round trips
  const after = (runs) => proofRows(runs).map((r) => [r.name, r.run.after.usd]);
  assert.deepEqual(after(liveRuns([...MARKS].reverse(), READ_AT)), after(LIVE));
  assert.deepEqual(after(liveRuns([...MARKS].sort((a, b) => (a.coin < b.coin ? 1 : -1)), READ_AT)).slice(1), [["AXS", 0.58493], ["GALA", 0.001321]]);
  // an unreadable volume or open interest does not take a round trip away (only the heatmap needs them)
  const noOi = MARKS.map((c) => (c.coin === "AXS" ? { ...c, openInterest: null, dayNtlVlm: null } : c));
  assert.deepEqual(names(liveRuns(noOi, READ_AT)), ["Activision", "AXS", "GALA"]);
  // a broken mark is never used
  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const marks = MARKS.map((c) => (c.coin === "GALA" ? { ...c, markPx: bad } : c));
    assert.deepEqual(names(liveRuns(marks, READ_AT)), ["Activision", "AXS"], String(bad));
  }
  // with neither live round trip the info lines say nothing about a read
  const how = proofHow(proofRows(liveRuns(null, null))).map((h) => h.text).join(" ");
  assert.ok(!/Hyperliquid|read every minute/.test(how), how);
  // the section: the proof panel follows the marks read's freshness, Unavailable without a live round trip
  const src = read(SECTION);
  assert.match(src, /const rows = proofRows\(liveRuns\(read \? read\.data\.coins : null, read \? read\.asOf : null\)\);/);
  assert.match(src, /const proofAsOf = read && rows\.some\(\(r\) => r\.run\.after\.at !== undefined\) \? read\.asOf : null;/);
  assert.match(src, /<PanelShell\s+id="ac-proof"\s+title="The 2021 proof"\s+src=\{SRC_LABEL\.proof\}\s+source="marks"\s+asOf=\{proofAsOf\}\s+renderedAt=\{renderedAt\}\s+unavailableText=\{PROOF_DOWN\}/);
  assert.match(src, /const PROOF_DOWN = "Unavailable\. [^"]+";/);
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
  const texts = [
    read("lib/hub/attention.ts"),
    read(SECTION),
    read("app/(swarm)/swarm/hub/charts-attention.css"),
    JSON.stringify(ATTENTION_DEFINITIONS),
  ];
  for (const t of texts) {
    assert.ok(!/[–—]/.test(t), "no en or em dash");
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(t), "no banned phrase");
    assert.ok(!/martinezaccess/i.test(t));
    // the thesis is never a price call
    assert.ok(!/\bwill (?:do|go|hit|reach|pump|moon)\b|guarantee/i.test(t), "no forecast grammar");
  }
  // no guessed link to the X Article: the canon files do not give its URL
  assert.ok(!/https?:\/\//.test(read(SECTION) + read("lib/hub/attention.ts")), "no URL in the section");
});

test("labels: cycle moves at most 6 words, tiles at most 4, legend keys at most 2, source labels at most 5", () => {
  for (const s of CYCLE) {
    assert.ok(words(s.label) <= 6, s.label);
    assert.ok(words(s.ex) <= 6, s.ex);
  }
  assert.equal(CYCLE.length, 6);
  assert.deepEqual(
    CYCLE.map((s) => s.n),
    [1, 2, 3, 4, 5, 6],
  );
  assert.ok(words(CYCLE_NEXT.label) <= 6 && words(CYCLE_NEXT.ex) <= 6);
  assert.equal(CYCLE.find((s) => s.tone === "up").n, 4, "the levered buy takes the run up colour");
  assert.equal(CYCLE.find((s) => s.tone === "down").n, 6, "the round trip takes its colour");
  for (const v of Object.values(SRC_LABEL)) assert.ok(words(v) <= 5 && !/[.!?]$/.test(v), v);
  // the list view: every step, in order, then the hand-off
  const list = cycleList();
  assert.deepEqual(
    list.map((l) => l.term),
    [...CYCLE.map((s) => s.label), CYCLE_NEXT.label],
  );
  for (const l of list) assert.ok(l.text.trim().endsWith("."), l.text);
});

test("wrap and the date and price words", () => {
  assert.deepEqual(wrap("Capital buys the most levered expression", 24), ["Capital buys the most", "levered expression"]);
  assert.deepEqual(wrap("The round trip", 24), ["The round trip"]);
  assert.deepEqual(wrap("Supercalifragilistic word", 5), ["Supercalifragilistic", "word"]);
  assert.deepEqual(wrap("", 10), []);
  // balanced: the same number of lines as a greedy wrap, the longest line as short as it can be
  assert.deepEqual(wrap("Capital buys the most levered expression", 34), ["Capital buys the most", "levered expression"]);
  assert.deepEqual(wrap("Narrative left for dead", 40), ["Narrative left for dead"]);
  assert.equal(dateText("2021-11-06"), "Nov 6 2021");
  assert.equal(dateText("2019-02"), "Feb 2019");
  assert.equal(usdText({ usd: 42, approx: 0.5 }), "about $42");
  assert.equal(usdText({ usd: 164.9 }), "$164.90");
  assert.equal(usdText({ usd: 0.0001347 }), "$0.0001347");
});

// ---------- the shell: what the section renders ----------

const parse = (f) => ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** Strings an expression in the section renders, resolved against the facts module where it names one. */
const KNOWN = new Map([
  ["THE_LAW", THE_LAW],
  ["LAW_BY.name", LAW_BY.name],
  ["LAW_BY.work", LAW_BY.work],
  ["LAW_BY.date", LAW_BY.date],
  ["SRC_LABEL.cycle", SRC_LABEL.cycle],
  ["SRC_LABEL.proof", SRC_LABEL.proof],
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
  // the panel titles, passed as props and rendered as the h3
  const titles = [...read(SECTION).matchAll(/<Panel(?:Shell)?\s+id="[^"]+"\s+title="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(titles, ["The cycle", "The Law", "The 2021 proof"]);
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
  // the visible labels the diagram, tiles, legend, ticks and bars draw come from the facts (checked above) or are short
  for (const t of [...RUN_UP_TICKS, ...ROUND_TRIP_TICKS, ...proofRows(LIVE).flatMap((r) => [r.name, r.multipleText, r.roundTripText])]) assert.ok(words(t) <= 2, t);
  for (const t of proofTiles(proofRows(LIVE))) assert.ok(words(t.delta.text) <= 4, t.delta.text);
  for (const [, label] of src.matchAll(/\{ label: "([^"]+)", key: /g)) assert.ok(words(label) <= 2, label);
});

test("shell: the diagram's text equivalent, the disclosures and the keyboard", () => {
  const src = read(SECTION);
  // an ordered list behind the list icon (a real summary button), the info disclosure, and the proof's table view
  assert.match(src, /<details className="tv ac-list">\s*<summary className="p-tool" aria-label="Show as list"[^>]*>\s*<TableIcon \/>\s*<\/summary>\s*<ol className="ac-ol">/);
  assert.match(src, /how=\{<HowTo items=\{CYCLE_HOW\} \/>\}/);
  assert.match(src, /how=\{<HowTo items=\{proofHow\(rows\)\} \/>\}/);
  assert.match(src, /<TableView\b/);
  // every diagram variant is an image with a name; nothing in it takes focus
  assert.match(src, /role="img"\s*aria-label=\{CYCLE_ALT\}\s*focusable="false"/);
  assert.ok(!/tabIndex|onClick|onKey|"use client"/.test(src), "static: nothing focusable but the disclosures (and the proof panel's Refresh while its marks are stale)");
  // panels: the hub's classes, titled by an h3 the figure is labelled by
  for (const id of ["ac-cycle", "ac-proof"]) assert.match(src, new RegExp(`aria-labelledby="${id}-t"`));
  assert.match(src, /<h3 className="p-title" id=\{t\}>/);
  // no gold anywhere in the section's code or styles
  const css = read("app/(swarm)/swarm/hub/charts-attention.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const code = src.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const t of [css, code]) assert.ok(!/gold|#F5C542|#D99A1E|#C9A24B|#E7CD92/i.test(t), "no gold");
  // no sideways scroll: the diagram never exceeds its box; the narrow variant fits 320 px
  assert.match(css, /\.ac-svg \{[^}]*max-width: 100%/);
  assert.match(css, /\.ac-svg\.acv-n \{ display: block; width: 100%; max-width: 340px; \}/);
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
  const css = read("app/(swarm)/swarm/hub/charts-attention.css");
  // clear space: one fifth of 28 px (5.6) on every side: 6 px above and below, 12 px to the title
  assert.match(css, /\.ac-mark \{ flex: none; display: block; width: 28px; height: 28px; margin: 6px 0; \}/);
  assert.match(css, /\.ac-h \{ display: flex; align-items: center; gap: 12px; \}/);
  assert.ok(!/\.ac-mark[^{]*\{[^}]*(?:filter|transform|rotate|box-shadow|opacity)/.test(css), "never rotated, filtered or given a glow");
});

test("the page: the section last, after Bittensor; the nav keeps indices 0 to 2 and appends it; its Sources and method lines", () => {
  const page = read("app/(swarm)/swarm/hub/page.tsx");
  const at = (s) => page.indexOf(s);
  const tag = "<AttentionSection marks={marks} renderedAt={renderedAt} />";
  assert.ok(at("<BittensorSection ") > 0 && at(tag) > at("<BittensorSection ") && at(tag) < at("<Footer "), "after Bittensor, before the footer, with the page's marks read");
  assert.match(page, /import "\.\/charts-attention\.css";/);
  assert.match(page, /\{ title: SECTIONS\[3\]\.label, items: ATTENTION_DEFINITIONS \}/);
  const sidebar = read("app/(swarm)/swarm/hub/_components/Sidebar.tsx");
  assert.match(
    sidebar,
    /\{ id: "sentiment", label: "Market sentiment" \},\s*\{ id: "whales", label: "Whale tracker" \},\s*\{ id: "bittensor", label: "Bittensor" \},\s*\{ id: "attention", label: "The Attention Cycle" \},/,
  );
  // the hub's own Section (id "attention", its h2 "attention-h"), the mark in its title, no Updated stamp (fixed facts)
  assert.match(read(SECTION), /<Section\s+id="attention"\s+title=\{\s*<span className="ac-h">[\s\S]*?<\/span>\s*\}\s+updated=\{null\}\s*>/);
  for (const d of ATTENTION_DEFINITIONS) assert.ok(d.term && d.text && !/[–—]/.test(d.text), d.term);
  assert.ok(ATTENTION_DEFINITIONS.some((d) => /Hyperliquid/.test(d.text) && /8-K/.test(d.text)));
});
