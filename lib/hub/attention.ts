// The Attention Cycle section (Jesus Martinez's thesis, "THE ATTENTION CYCLE", his pinned X Article of Aug 7 2026):
// the Law quoted verbatim, the cycle's six moves as short labels, the 2021 proof with both halves, the invalidation
// condition. Every figure carries a public source a visitor can check, and its date. The fixed figures come from the
// canon's data vault (attention-cycle-canon, PERMANENT section, stamped VAULT_VERIFIED), an internal file the page
// never names: the page cites the 2019 to 2021 lows and peaks to the thesis itself, the public article, and Microsoft's
// cash price to the SEC filing. On CROSS_CHECKED_ON the AXS and GALA lows and highs were cross-checked against an
// independent all-time low and high read (a test-only fixture, see tests/hub-attention.test.mjs; that site is not a hub
// source). The AXS and GALA round trips run to now: each one's live Hyperliquid perp mark from the page's marks read
// (hub-marks-v3, read every minute; liveRuns), measured at that read's time, which the tiles, the table and the info
// line show. A mark that is missing leaves its run out (never a guessed price), and the panel follows the marks'
// freshness (stale, then Unavailable). Nothing is estimated. Plain words, no dashes.
// Pure: run-time imports from other pure hub modules only (the tests load it with Node's type stripping).
import { num, sig, signedPct, utcClock } from "./format.ts";

/** The canon data vault's one stamp: every vault figure was verified on this day. */
export const VAULT_VERIFIED = "2026-08-07";
/** The day the AXS and GALA lows and highs were cross-checked against an independent all-time low and high read. */
export const CROSS_CHECKED_ON = "2026-12-04";

/** Canon, quoted verbatim (attention-cycle-canon, "The Law"). Never paraphrased. */
export const THE_LAW =
  "Capital does not buy the best expression of a narrative. It buys the most levered one. And it does that at the exact moment the narrative has the most attention and the least remaining upside in its safe expression.";
/** The Law's attribution, shown under it: "Jesus Martinez, The Attention Cycle, Aug 7 2026". */
export const LAW_BY = { name: "Jesus Martinez", work: "The Attention Cycle", date: "Aug 7 2026" } as const;

/** Canon's stated invalidation condition, verbatim (attention-cycle-canon, "What would prove him wrong"). */
export const INVALIDATION =
  "If leverage unwinds out of equities and does not appear anywhere else, this is not a rotation, it is a deleveraging, and the thesis is wrong.";
/** Canon's tell for it, verbatim (the data vault's falsification log). */
export const INVALIDATION_TELL = "FINRA margin debt falling while crypto volume also keeps falling, for two consecutive months.";

/** Canon, verbatim (canon language, "On the Meta rename"). */
export const META_LINE = "The narrative peaked when the biggest company on earth put it in its name. The price peaked four weeks later.";

// ---------- sources ----------

/** Who published or served a figure, and the day (ISO, YYYY-MM-DD) it was published, filed or read. */
export type Source = { name: string; date: string };

export const SOURCES = {
  article: { name: "Jesus Martinez, THE ATTENTION CYCLE, pinned X Article", date: "2026-08-07" },
  sec: { name: "Activision Blizzard 8-K, exhibit 99.1, SEC EDGAR", date: "2022-01-18" },
} as const satisfies Record<string, Source>;

/** The live second halves' source (its date is the read's own day): Hyperliquid's perp mark, main market. */
export const LIVE_SOURCE = "Hyperliquid perp mark";

// ---------- the cycle (the thesis spine's moves, as labels of at most 6 words) ----------

export type CycleStep = {
  n: number;
  /** The move, at most 6 words. */
  label: string;
  /** Its 2021 instance, at most 6 words, from the thesis. */
  ex: string;
  /** The levered buy and the round trip take the proof chart's colours (run up teal, round trip coral). */
  tone?: "up" | "down";
  /** Where the move comes from (shown in the list view). */
  source: Source;
};

export const CYCLE: CycleStep[] = [
  // the thesis: gaming equities "in a hole going into 2020" (Activision's low, about $42, was in Feb 2019)
  { n: 1, label: "Narrative left for dead", ex: "Gaming stocks in a hole, 2019", source: SOURCES.article },
  { n: 2, label: "Attention arrives", ex: "Pandemic puts the world on screens", source: SOURCES.article },
  { n: 3, label: "Rails for speculation get built", ex: "Robinhood, free options, WallStreetBets", source: SOURCES.article },
  { n: 4, label: "Capital buys the most levered expression", ex: "Axie and Gala, not Activision", tone: "up", source: SOURCES.article },
  { n: 5, label: "Narrative peaks in public", ex: "Facebook becomes Meta, Oct 28 2021", source: SOURCES.article },
  { n: 6, label: "The round trip", ex: "The levered tokens give it back", tone: "down", source: SOURCES.article },
];

/** The arc from the round trip back to the start, and the eras it has run in (canon: 2021 gaming, now AI). */
export const CYCLE_NEXT = { label: "Where it goes next", ex: "Then gaming, now AI" } as const;

/** The diagram's accessible name (the list view has every step). */
export const CYCLE_ALT =
  "The Attention Cycle as a loop of six steps: narrative left for dead, attention arrives, rails for speculation get built, capital buys the most levered expression, narrative peaks in public, the round trip, then where it goes next. The list view has each step with its 2021 instance.";

/** The list view's lines: each move with its instance as the diagram shows it, then the hand-off. */
export function cycleList(): { term: string; text: string }[] {
  return [...CYCLE.map((s) => ({ term: s.label, text: `${s.ex}.` })), { term: CYCLE_NEXT.label, text: `${CYCLE_NEXT.ex}.` }];
}

// ---------- the 2021 proof: the safe expression against the levered ones, both halves ----------

/** One price at one time. */
export type PricePoint = {
  usd: number;
  /** ISO day (YYYY-MM-DD), or month (YYYY-MM) where the source gives only the month. */
  date: string;
  /** The source rounds the price ("about $42"): the true value is within usd plus or minus approx. */
  approx?: number;
  /** A closed historical fact (the vault's PERMANENT section, a filing). false: a live price, read at `at`. */
  permanent: boolean;
  source: Source;
  /** A live price's read time (ms since the epoch): what the round trip is measured to. */
  at?: number;
};

export type Run = {
  id: "atvi" | "axs" | "gala";
  name: string;
  symbol: string;
  /** Canon vocabulary: Activision was the safe expression of 2021 gaming, Axie and Gala the levered ones. */
  kind: "safe" | "levered";
  low: PricePoint;
  peak: PricePoint;
  /** The thesis's stated multiple, low to peak (2.46x, 1,333x, 6,123x; the vault's PERMANENT section). */
  multiple: number;
  /**
   * The second half: what the peak became. Fixed (Activision), or filled from the live marks by liveRuns (`perp`). A
   * run without it is never shown (the both-halves rule).
   */
  after?: PricePoint & { what: string };
  /** The Hyperliquid perp whose live mark is the second half (AXS, GALA: both listed on the main market). */
  perp?: string;
};

export const RUNS: Run[] = [
  {
    id: "atvi",
    name: "Activision",
    symbol: "ATVI",
    kind: "safe",
    low: { usd: 42, approx: 0.5, date: "2019-02", permanent: true, source: SOURCES.article },
    peak: { usd: 103.81, date: "2021-02-12", permanent: true, source: SOURCES.article },
    multiple: 2.46,
    // DECK LAB correction (attention-cycle-canon): Microsoft paid $95.00 a share in cash, not the $94.42 last close.
    after: { usd: 95, date: "2022-01-18", permanent: true, source: SOURCES.sec, what: "Microsoft cash price" },
  },
  {
    id: "axs",
    name: "AXS",
    symbol: "AXS",
    kind: "levered",
    // the vault's (and the thesis's) low and high; they equal the cross-check's all-time low and high to 4 digits
    low: { usd: 0.1237, date: "2020-11-06", permanent: true, source: SOURCES.article },
    peak: { usd: 164.9, date: "2021-11-06", permanent: true, source: SOURCES.article },
    multiple: 1333,
    // the round trip runs to the AXS perp's live mark (liveRuns)
    perp: "AXS",
  },
  {
    id: "gala",
    name: "GALA",
    symbol: "GALA",
    kind: "levered",
    // the vault's (and the thesis's) low and high; same cross-check
    low: { usd: 0.0001347, date: "2020-12-28", permanent: true, source: SOURCES.article },
    peak: { usd: 0.8248, date: "2021-11-25", permanent: true, source: SOURCES.article },
    multiple: 6123,
    // the round trip runs to the GALA perp's live mark (liveRuns)
    perp: "GALA",
  },
];

/** "2026-12-04" for a time in ms (UTC). */
function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The runs with their live second halves: a run with a `perp` takes that perp's mark from the marks read (`asOf`, ms)
 * as its `after`, dated and timed to the read; a perp the read does not have (or no read at all: null) leaves the run
 * without a second half, so proofRows leaves it out. Fixed runs (Activision) are kept as they are.
 */
export function liveRuns(marks: { coin: string; markPx: number }[] | null, asOf: number | null, runs: Run[] = RUNS): Run[] {
  return runs.map((run) => {
    if (!run.perp) return run;
    const m = marks && asOf !== null && Number.isFinite(asOf) ? marks.find((c) => c.coin === run.perp) : undefined;
    if (!m || !(Number.isFinite(m.markPx) && m.markPx > 0) || asOf === null) return { ...run, after: undefined };
    const date = isoDay(asOf);
    return { ...run, after: { usd: m.markPx, date, at: asOf, permanent: false, source: { name: LIVE_SOURCE, date }, what: "on Hyperliquid" } };
  });
}

/** When a price was: "Jan 18 2022", or for a live one its read, "Dec 4 2026, 05:28 UTC". */
export function whenText(p: Pick<PricePoint, "date" | "at">): string {
  return p.at === undefined ? dateText(p.date) : `${dateText(p.date)}, ${utcClock(p.at)}`;
}

/** The run up bars' log scale: 1x to 10,000x, a gridline at every power of ten, a tick at every other one. */
export const RUN_UP_MAX = 10_000;
export const RUN_UP_TICKS = ["1x", "100x", "10,000x"] as const;
export const ROUND_TRIP_TICKS = ["0%", "-50%", "-100%"] as const;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2021-11-06" -> "Nov 6 2021", "2019-02" -> "Feb 2019". */
export function dateText(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return d ? `${MONTHS[m - 1]} ${d} ${y}` : `${MONTHS[m - 1]} ${y}`;
}

/** A price as the sources state it: "$164.90", "$0.0001347", "about $42". */
export function usdText(p: Pick<PricePoint, "usd" | "approx">): string {
  const body = p.usd >= 1 ? num(p.usd, p.approx ? 0 : 2) : sig(p.usd, 4);
  return `${p.approx ? "about " : ""}$${body}`;
}

/** "6,123x", "1,333x", "2.46x". */
export function multipleText(m: number): string {
  return m >= 100 ? `${num(m)}x` : `${m.toFixed(2)}x`;
}

/** Low to peak, computed: the range the true multiple lies in when the low is rounded. */
export function computedMultiple(run: Run): { mid: number; min: number; max: number } {
  const a = run.low.approx ?? 0;
  return { mid: run.peak.usd / run.low.usd, min: run.peak.usd / (run.low.usd + a), max: run.peak.usd / (run.low.usd - a) };
}

export type ProofRow = {
  id: Run["id"];
  name: string;
  kind: Run["kind"];
  multiple: number;
  multipleText: string;
  /** Peak to the later price, a fraction (-0.998). */
  roundTrip: number;
  roundTripText: string;
  /** Bar lengths, 0 to 1: the run up on the log scale, the round trip on 0 to -100%. */
  upFrac: number;
  downFrac: number;
  run: Run & { after: NonNullable<Run["after"]> };
};

/**
 * The proof's one view model: a row carries the multiple AND its round trip, or it does not exist. A run without a
 * second half (or with a broken one: a live AXS or GALA mark that is missing) is left out, never shown as a bare
 * multiple. Pass liveRuns(...) for the live round trips; RUNS alone has only Activision's.
 */
export function proofRows(runs: Run[] = RUNS): ProofRow[] {
  const out: ProofRow[] = [];
  for (const run of runs) {
    const after = run.after;
    if (!after || !(after.usd > 0) || !(run.peak.usd > 0) || !(run.multiple >= 1)) continue;
    const roundTrip = after.usd / run.peak.usd - 1;
    out.push({
      id: run.id,
      name: run.name,
      kind: run.kind,
      multiple: run.multiple,
      multipleText: multipleText(run.multiple),
      roundTrip,
      roundTripText: signedPct(roundTrip, 1),
      upFrac: Math.min(1, Math.log10(run.multiple) / Math.log10(RUN_UP_MAX)),
      downFrac: Math.min(1, Math.max(0, -roundTrip)),
      run: { ...run, after },
    });
  }
  return out;
}

/**
 * The proof's stat tiles: the multiple with its round trip as the chip, one tile per row (both halves, one tile); a
 * live round trip's chip says what it is measured to ("-99.6% to 05:28 UTC", the marks read).
 */
export function proofTiles(rows: ProofRow[]): { label: string; value: string; delta: { text: string; dir: "up" | "down" | "flat" } }[] {
  return rows.map((r) => ({
    label: `${r.name}, ${r.kind}`,
    value: r.multipleText,
    delta: {
      text: r.run.after.at === undefined ? r.roundTripText : `${r.roundTripText} to ${utcClock(r.run.after.at)}`,
      dir: r.roundTrip < 0 ? "down" : r.roundTrip > 0 ? "up" : "flat",
    },
  }));
}

/** The table view: per asset, the run up and its round trip, each with its prices and dates (both halves, one row). */
export function proofTable(rows: ProofRow[]): string[][] {
  const at = (p: PricePoint) => `${usdText(p)} (${dateText(p.date)})`;
  return rows.map((r) => [
    r.run.name,
    `${r.multipleText}, from ${at(r.run.low)} to ${at(r.run.peak)}`,
    `${r.roundTripText}, to ${usdText(r.run.after)} ${r.run.after.what} (${whenText(r.run.after)})`,
  ]);
}

/** The proof's info lines: what each half measures, the sources by name and date, the as-of time of the live marks. */
export function proofHow(rows: ProofRow[]): { term: string; text: string }[] {
  const live = rows.filter((r) => r.run.after.at !== undefined);
  const safe = rows.find((r) => r.kind === "safe");
  return [
    {
      term: "Run up",
      text: `Low to peak, as a multiple of the low, from the lows and peaks the thesis states (${SOURCES.article.name}, ${dateText(SOURCES.article.date)}).`,
    },
    {
      term: "Round trip",
      text: [
        safe ? `${safe.name}: the ${dateText(safe.run.peak.date)} peak close to ${usdText(safe.run.after)} a share, Microsoft's all cash price (${SOURCES.sec.name}, ${dateText(safe.run.after.date)}).` : "",
        live.length
          ? `${live.map((r) => r.name).join(" and ")}: the 2021 peak to the ${LIVE_SOURCE} at ${whenText(live[0].run.after)} (${live.map((r) => usdText(r.run.after)).join(" and ")}).`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    },
    {
      term: "As of",
      text: `${live.length ? `${live.map((r) => r.name).join(" and ")} marks read every minute, last at ${whenText(live[0].run.after)}. ` : ""}Never a multiple without its round trip.`,
    },
    { term: "Scale", text: "Run up bars on a log scale, 1x to 10,000x, a gridline at each power of ten; round trip bars from 0 to -100%." },
  ];
}

/** The cycle panel's info lines: the source, the 2021 proof of the Law, now, and what would prove it wrong. */
export const CYCLE_HOW: { term: string; text: string }[] = [
  { term: "Source", text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}: the thesis in six moves, labels drawn from its argument.` },
  {
    term: "2021",
    text: "Gaming stocks were in a hole going into 2020 (Activision about $42 in Feb 2019), the pandemic sent the world's attention to screens, and the money bought Axie and Gala, not Activision. Facebook became Meta on Oct 28 2021; SAND, MANA, GALA, IMX and ENJ all peaked between Nov 24 and Nov 30 2021.",
  },
  { term: "Now", text: "Since 2023 the attention is in AI. Per the thesis, the next levered expression is AI crypto: a reading of the cycle, not a price call." },
  { term: "Proves it wrong", text: `${INVALIDATION} The tell: ${INVALIDATION_TELL}` },
];

/** The Law panel's info lines. */
export const LAW_HOW: { term: string; text: string }[] = [
  { term: "Source", text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}. Quoted verbatim.` },
  { term: "The proof", text: `"${META_LINE}" Facebook became Meta on Oct 28 2021; SAND, MANA, GALA, IMX and ENJ all peaked between Nov 24 and Nov 30 2021.` },
];

/** The panels' source labels in the header (at most 5 words). */
export const SRC_LABEL = {
  cycle: `${LAW_BY.name}, ${LAW_BY.date}`,
  proof: "Thesis, SEC, Hyperliquid",
} as const;

/**
 * Word wrap at a character budget (the diagram's SVG labels), balanced: as few lines as a greedy wrap needs, with the
 * longest line as short as it can be. A word longer than the budget keeps its own line.
 */
export function wrap(text: string, max: number): string[] {
  const greedy = (m: number) => {
    const lines: string[] = [];
    let line = "";
    for (const w of text.split(/\s+/).filter(Boolean)) {
      if (!line) line = w;
      else if (line.length + 1 + w.length <= m) line += ` ${w}`;
      else {
        lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  const best = greedy(max);
  for (let m = Math.ceil(text.length / Math.max(1, best.length)); m < max; m++) {
    const lines = greedy(m);
    if (lines.length <= best.length) return lines;
  }
  return best;
}
