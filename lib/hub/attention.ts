// The Attention Cycle section (Jesus Martinez's thesis, "THE ATTENTION CYCLE", his pinned X Article of Aug 7, 2026):
// the Law quoted verbatim, the cycle's five steps as short labels, the pandemic gaming boom (2019 in a hole, the 2020
// attention, the 2021 boom) and the 2021 proof (each run's multiple, gaming stocks against gaming tokens). Jesus,
// Dec 4, 2026: show the multiples only, so no later price, no decline and nothing that is live: every figure is a
// closed historical fact from the canon's data vault (attention-cycle-canon, PERMANENT section, stamped
// VAULT_VERIFIED), an internal file the page never names. The page cites the thesis itself, the public article, and
// names Newzoo for the forecasts the thesis reports. Every price keeps the vault's wording ("about $42" stays about)
// and its date. On CROSS_CHECKED_ON the AXS and GALA lows and highs were cross-checked against an independent all-time
// low and high read (a test-only fixture, see tests/hub-attention.test.mjs; that site is not a hub source). Nothing
// is estimated and nothing is read at run time. Plain words, no dashes.
// Pure: run-time imports from other pure hub modules only (the tests load it with Node's type stripping).
import { num, sig } from "./format.ts";
import type { ForecastRow } from "./charts/forecast";
import type { RunUpRow } from "./charts/runUp";

/** The canon data vault's one stamp: every vault figure was verified on this day. */
export const VAULT_VERIFIED = "2026-08-07";
/** The day the AXS and GALA lows and highs were cross-checked against an independent all-time low and high read. */
export const CROSS_CHECKED_ON = "2026-12-04";

/** Canon, quoted verbatim (attention-cycle-canon, "The Law"). Never paraphrased. */
export const THE_LAW =
  "Capital does not buy the best expression of a narrative. It buys the most levered one. And it does that at the exact moment the narrative has the most attention and the least remaining upside in its safe expression.";
/** The Law's attribution, shown under it: "Jesus Martinez, The Attention Cycle, Aug 7, 2026". */
export const LAW_BY = { name: "Jesus Martinez", work: "The Attention Cycle", date: "Aug 7, 2026" } as const;

/** Canon's stated invalidation condition, verbatim (attention-cycle-canon, "What would prove him wrong"). */
export const INVALIDATION =
  "If leverage unwinds out of equities and does not appear anywhere else, this is not a rotation, it is a deleveraging, and the thesis is wrong.";
/** Canon's tell for it, verbatim (the data vault's falsification log). */
export const INVALIDATION_TELL = "FINRA margin debt falling while crypto volume also keeps falling, for two consecutive months.";

/** Canon, verbatim (canon language, "On the Meta rename"). */
export const META_LINE = "The narrative peaked when the biggest company on earth put it in its name. The price peaked four weeks later.";

// ---------- sources ----------

/** Who published or reported a figure, and the day (ISO, YYYY-MM-DD) it was published. */
export type Source = { name: string; date: string };

export const SOURCES = {
  article: { name: "Jesus Martinez, THE ATTENTION CYCLE, pinned X Article", date: "2026-08-07" },
  // Newzoo's own forecasts, as the thesis reports them (the page names Newzoo; the figures are the thesis's)
  newzoo: { name: "Newzoo global games market forecasts, as reported in THE ATTENTION CYCLE", date: "2026-08-07" },
} as const satisfies Record<string, Source>;

// ---------- the cycle (the thesis's sequence, as labels of at most 6 words) ----------

export type CycleStep = {
  n: number;
  /** The step, at most 6 words. */
  label: string;
  /** Its 2021 instance, at most 6 words, from the thesis. */
  ex: string;
  /** The levered buy is the one highlighted step (teal). */
  tone?: "up";
  /** Where the step comes from (the cycle's info line names it). */
  source: Source;
};

export const CYCLE: CycleStep[] = [
  // the thesis: gaming equities "in a hole going into 2020" (Activision's price, about $42, was in Feb 2019)
  { n: 1, label: "Narrative left for dead", ex: "Gaming stocks in a hole, 2019", source: SOURCES.article },
  { n: 2, label: "Attention arrives", ex: "Pandemic puts the world on screens", source: SOURCES.article },
  { n: 3, label: "Rails for speculation get built", ex: "Robinhood, free options, WallStreetBets", source: SOURCES.article },
  { n: 4, label: "Capital buys the most levered expression", ex: "Axie and Gala, not Activision", tone: "up", source: SOURCES.article },
  { n: 5, label: "Narrative peaks in public", ex: "Facebook becomes Meta, Oct 28, 2021", source: SOURCES.article },
];

/** The arc from the last step back to the first, and the eras it has run in (canon: 2021 gaming, now AI). */
export const CYCLE_NEXT = { label: "Where it goes next", ex: "Then gaming, now AI" } as const;

/** The diagram's accessible name (the list view has every step). */
export const CYCLE_ALT =
  "The Attention Cycle as a loop of five steps: narrative left for dead, attention arrives, rails for speculation get built, capital buys the most levered expression, narrative peaks in public, then where it goes next. The list view has each step with its 2021 instance.";

/**
 * The list view: the five steps, numbered as the diagram numbers them (each with its instance), and the hand-off as
 * its own line after the list, never a sixth step.
 */
export function cycleList(): { steps: { term: string; text: string }[]; next: { term: string; text: string } } {
  return { steps: CYCLE.map((s) => ({ term: s.label, text: `${s.ex}.` })), next: { term: CYCLE_NEXT.label, text: `${CYCLE_NEXT.ex}.` } };
}

// ---------- prices and the runs ----------

/** One price on one day, as the vault states it. */
export type PricePoint = {
  usd: number;
  /** ISO day (YYYY-MM-DD), or month (YYYY-MM) where the vault gives only the month. */
  date: string;
  /** The vault rounds the price ("about $42"): the true value is within usd plus or minus approx. */
  approx?: number;
  /** Decimals as the vault writes the price ("$45", "$52"); default 2 for prices of $1 and up. */
  decimals?: number;
  /** What the price is, as the vault says it: "peak close", "IPO price", "2020 low". Empty: just a price. */
  what: string;
  /** The words on a tile ("$52 IPO price to $210.00"), where the start is not a low. */
  tag?: string;
  source: Source;
};

export type Run = {
  id: "atvi" | "u" | "sand" | "axs" | "gala";
  name: string;
  /** Gaming stocks (the safe expression of the 2021 gaming narrative) or gaming tokens (the levered one). */
  group: "stock" | "token";
  from: PricePoint;
  peak: PricePoint;
  /** The vault's stated multiple, where it states one (2.46x, 290x, 1,333x, 6,123x); null: computed from the prices (and marked so). */
  stated: number | null;
};

const A = SOURCES.article;

// The vault, PERMANENT: "Gaming equities, 2018 to 2021" and "The 2021 gaming and metaverse anchor". Stocks first, then
// tokens, each by multiple. A multiple only where the start is a price someone paid: Roblox's $45 was its direct
// listing's reference price, so it has none (RBLX below: the boom panel shows its peak).
export const RUNS: Run[] = [
  {
    id: "atvi",
    name: "Activision",
    group: "stock",
    // "about $42 in February 2019 (52-week low $39.85)": the start the thesis measures its 2.46x from
    from: { usd: 42, approx: 0.5, date: "2019-02", what: "", source: A },
    peak: { usd: 103.81, date: "2021-02-12", what: "peak close", source: A },
    stated: 2.46,
  },
  {
    id: "u",
    name: "Unity",
    group: "stock",
    // not a low: its IPO price, the price its IPO buyers paid; the multiple is computed (the vault states none)
    from: { usd: 52, decimals: 0, date: "2020-09", what: "IPO price", tag: "IPO price", source: A },
    peak: { usd: 210, date: "2021-11-18", what: "peak", source: A },
    stated: null,
  },
  {
    id: "sand",
    name: "SAND",
    group: "token",
    from: { usd: 0.02898, date: "2020-11-04", what: "2020 low", source: A },
    peak: { usd: 8.4, date: "2021-11-24", what: "2021 high", source: A },
    stated: 290,
  },
  {
    id: "axs",
    name: "AXS",
    group: "token",
    // the vault's (and the thesis's) low and high; they equal the cross-check's all-time low and high to 4 digits
    from: { usd: 0.1237, date: "2020-11-06", what: "2020 low", source: A },
    peak: { usd: 164.9, date: "2021-11-06", what: "2021 high", source: A },
    stated: 1333,
  },
  {
    id: "gala",
    name: "GALA",
    group: "token",
    // the vault's (and the thesis's) low and high; same cross-check
    from: { usd: 0.0001347, date: "2020-12-28", what: "2020 low", source: A },
    peak: { usd: 0.8248, date: "2021-11-25", what: "2021 high", source: A },
    stated: 6123,
  },
];

/**
 * Roblox, from the vault as written: "direct listing March 10, 2021 at a $45 reference, peak $141.60 (Nov 22, 2021)".
 * Its start is a direct listing's reference price, not a low and not a price buyers paid, so the page states no
 * multiple for it: the boom panel shows its listing and its peak.
 */
export const RBLX: { name: string; listing: PricePoint; peak: PricePoint } = {
  name: "Roblox",
  listing: { usd: 45, decimals: 0, date: "2021-03-10", what: "listing reference", source: A },
  peak: { usd: 141.6, date: "2021-11-22", what: "peak", source: A },
};

/** The two groups: the tiles' captions, with the chart's colour key (the same key as RUN_UP_GROUPS, tested). */
export const GROUPS = [
  { group: "stock", caption: "Stocks, the safe expression", key: "cat1" },
  { group: "token", caption: "Tokens, the levered expression", key: "cat2" },
] as const;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2021-11-06" -> "Nov 6, 2021", "2019-02" -> "Feb 2019". */
export function dateText(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return d ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${y}`;
}

/** A price as the vault writes it: "$164.90", "$0.0001347", "$45", "about $42". */
export function usdText(p: Pick<PricePoint, "usd" | "approx" | "decimals">): string {
  const body = p.usd >= 1 ? num(p.usd, p.decimals ?? (p.approx ? 0 : 2)) : sig(p.usd, 4);
  return `${p.approx ? "about " : ""}$${body}`;
}

/** "about $42, Feb 2019", "$52 IPO price, Sep 2020", "$0.8248 2021 high, Nov 25, 2021". */
export function pointText(p: PricePoint): string {
  return `${usdText(p)}${p.what ? ` ${p.what}` : ""}, ${dateText(p.date)}`;
}

/** "6,123x", "1,333x", "290x", "2.46x". */
export function multipleText(m: number): string {
  return m >= 100 ? `${num(m)}x` : `${m.toFixed(2)}x`;
}

/** Peak over start, computed: the range the true multiple lies in when the start is rounded ("about $42"). */
export function computedMultiple(run: Run): { mid: number; min: number; max: number } {
  const a = run.from.approx ?? 0;
  return { mid: run.peak.usd / run.from.usd, min: run.peak.usd / (run.from.usd + a), max: run.peak.usd / (run.from.usd - a) };
}

/** The multiple the page shows: the vault's where it states one, else computed from its prices (marked computed). */
export function multipleOf(run: Run): number {
  return run.stated ?? run.peak.usd / run.from.usd;
}

// ---------- the 2021 proof: the stocks against the tokens, multiples only ----------

/** One tile per run: the name, the multiple, and its start and peak prices as its second line. */
export function proofTiles(group: Run["group"], runs: Run[] = RUNS): { label: string; value: string; sub: string }[] {
  return runs
    .filter((r) => r.group === group)
    .map((r) => ({
      label: r.name,
      value: multipleText(multipleOf(r)),
      sub: `${usdText(r.from)}${r.from.tag ? ` ${r.from.tag}` : ""} to ${usdText(r.peak)}`,
    }));
}

/**
 * The run up chart's rows (lib/hub/charts/runUp.ts): plain values, the tooltip's start and peak with their dates, and
 * a note on the one the page computed.
 */
export function runUpRows(runs: Run[] = RUNS): RunUpRow[] {
  const line = (p: PricePoint) => ({ a: usdText(p), b: `${p.what ? `${p.what}, ` : ""}${dateText(p.date)}` });
  return runs.map((r) => ({
    key: r.id,
    name: r.name,
    group: r.group,
    multiple: multipleOf(r),
    value: multipleText(multipleOf(r)),
    note: r.stated === null ? "computed multiple" : null,
    from: line(r.from),
    to: line(r.peak),
  }));
}

/** The table view: every run, its group, where it started, where it peaked, the multiple (marked where computed). */
export function proofTable(runs: Run[] = RUNS): string[][] {
  return runs.map((r) => [
    r.name,
    r.group === "stock" ? "Stock" : "Token",
    pointText(r.from),
    pointText(r.peak),
    `${multipleText(multipleOf(r))}${r.stated === null ? ", computed" : ""}`,
  ]);
}

/** "A", "A and B", "A, B and C". */
function andList(xs: string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The chart's hidden summary (its svg <desc>). */
export function proofAnswer(runs: Run[] = RUNS): string {
  const list = (g: Run["group"]) =>
    runs
      .filter((r) => r.group === g)
      .slice()
      .reverse()
      .map((r) => `${r.name} ${multipleText(multipleOf(r))}`)
      .join(", ");
  return `The gaming tokens ran far further than the gaming stocks: ${list("token")}, against ${list("stock")}.`;
}

/** The proof's info lines: where every number comes from, what each start is, how the multiple and the scale work. */
export function proofHow(runs: Run[] = RUNS): { term: string; text: string }[] {
  const by = Object.fromEntries(runs.map((r) => [r.id, r])) as Record<Run["id"], Run>;
  const run = (r: Run) => `${r.name}, ${multipleText(multipleOf(r))}: ${pointText(r.from)}, to ${pointText(r.peak)}.`;
  const stated = runs.filter((r) => r.stated !== null).map((r) => `${r.name} ${multipleText(multipleOf(r))}`);
  const computed = runs.filter((r) => r.stated === null).map((r) => `${r.name} ${multipleText(multipleOf(r))}`);
  const verb = (xs: string[]) => (xs.length === 1 ? "is" : "are");
  return [
    {
      term: "Source",
      text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}: the thesis's verified data. Each start and peak is as the thesis states it: Activision's Feb 2019 price and peak close, Unity's IPO price and peak, the tokens' 2020 lows and 2021 highs.`,
    },
    {
      term: "Multiple",
      text: `Peak divided by the starting price. ${andList(stated)} ${verb(stated)} the thesis's own; ${andList(computed)} ${verb(computed)} computed from its prices. Activision's start is about $42, as the thesis rounds it (its 52-week low was $39.85).`,
    },
    {
      term: "Stocks",
      text: `${runs.filter((r) => r.group === "stock").map(run).join(" ")} Unity starts at its IPO price, not at a low. ${RBLX.name} has no multiple here: its ${usdText(RBLX.listing)} start was its direct listing's reference price, so the pandemic gaming boom panel shows only its peak.`,
    },
    { term: "Tokens", text: `${runs.filter((r) => r.group === "token").map(run).join(" ")} AXS started and peaked on the same calendar date, a year apart.` },
    {
      term: "The Law",
      text: `The stocks were the safe expression of the 2021 gaming narrative, the tokens the levered one. The money bought ${by.axs.name} at ${multipleText(multipleOf(by.axs))}, not ${by.atvi.name} at ${multipleText(multipleOf(by.atvi))}.`,
    },
    { term: "Scale", text: "Bars on a log scale, 1x to 10,000x, a gridline at each power of ten. Stocks in blue, tokens in violet." },
  ];
}

// ---------- the pandemic gaming boom: 2019 in a hole, the 2020 attention, the 2021 boom ----------

/** Newzoo's forecasts for the global games market, in billions of US dollars, as the thesis reports them. */
export const NEWZOO = {
  /** "Newzoo had cut its 2019 forecast mid-year from $152.1B to $148.8B." */
  y2019: { first: 152.1, revised: 148.8 },
  /** "Newzoo revised its 2020 games forecast up from $159.3B to $177.8B in five months." */
  y2020: { first: 159.3, revised: 177.8, months: 5 },
  /** "An $18.5 billion upward revision inside a single year." */
  raise: 18.5,
  source: SOURCES.newzoo,
} as const;

/** "$177.8B", "+$18.5B". */
export function billionsText(b: number, signed = false): string {
  return `${signed && b > 0 ? "+" : ""}$${b.toFixed(1)}B`;
}

/** Activision in Feb 2019: "laid off roughly 800 people on February 12, 2019 while announcing record profits". */
export const ATVI_LAYOFFS = { people: 800, date: "2019-02-12", source: A } as const;
/** Activision's 52-week low in Feb 2019. */
export const ATVI_52W_LOW: PricePoint = { usd: 39.85, date: "2019-02", what: "52-week low", source: A };
/** "Take-Two two-year low $84.41, February 2019." */
export const TTWO_LOW: PricePoint = { usd: 84.41, date: "2019-02", what: "two-year low", source: A };
/** League of Legends Worlds 2020: 23.0M average minute audience, a record at the time on Riot's own metric. */
export const LOL_2020 = { millions: 23.0, year: 2020, source: A } as const;

/** The chart's rows (lib/hub/charts/forecast.ts): 2019's forecast cut against 2020's raise. */
export function forecastRows(): ForecastRow[] {
  const z = NEWZOO;
  return [
    {
      key: "y2019",
      label: "2019 forecast, cut mid-year",
      name: "2019 forecast, cut mid-year",
      first: z.y2019.first,
      revised: z.y2019.revised,
      firstText: billionsText(z.y2019.first),
      revisedText: billionsText(z.y2019.revised),
      change: null,
    },
    {
      key: "y2020",
      label: `2020 forecast, up in ${z.y2020.months} months`,
      name: `2020 forecast, ${billionsText(z.y2020.first)} to ${billionsText(z.y2020.revised)}`,
      first: z.y2020.first,
      revised: z.y2020.revised,
      firstText: billionsText(z.y2020.first),
      revisedText: billionsText(z.y2020.revised),
      change: billionsText(z.raise, true),
    },
  ];
}

/**
 * The boom's three tiles: Activision in the hole, the attention (Newzoo's raise of its games market forecast), and
 * Activision's boom as its multiple (Jesus: "just explain the multiples").
 */
export function boomTiles(): { label: string; value: string; pre?: string; sub: string }[] {
  const atvi = RUNS.find((r) => r.id === "atvi")!;
  return [
    { label: `Activision, ${dateText(atvi.from.date)}`, pre: "about", value: `$${num(atvi.from.usd)}`, sub: `Roughly ${num(ATVI_LAYOFFS.people)} laid off, record profits` },
    { label: "Games market, 2020", value: billionsText(NEWZOO.raise, true), sub: `Newzoo's forecast raised in ${NEWZOO.y2020.months} months` },
    // the month only on the tile (its full day, Feb 12, 2021, is in the info and the table): a half panel's tile fits it
    { label: `Activision, ${dateText(atvi.peak.date.slice(0, 7))}`, value: multipleText(multipleOf(atvi)), sub: `Peak close ${usdText(atvi.peak)}` },
  ];
}

/** The boom's table view: the dated sequence, 2019 to 2021, every figure as the thesis reports it. */
export function boomTable(): string[][] {
  const by = Object.fromEntries(RUNS.map((r) => [r.id, r])) as Record<Run["id"], Run>;
  const z = NEWZOO;
  return [
    [dateText(by.atvi.from.date), "Activision share price", `${usdText(by.atvi.from)} (${ATVI_52W_LOW.what} ${usdText(ATVI_52W_LOW)})`],
    [dateText(ATVI_LAYOFFS.date), "Activision layoffs, with record profits", `roughly ${num(ATVI_LAYOFFS.people)} people`],
    [dateText(TTWO_LOW.date), "Take-Two two-year low", usdText(TTWO_LOW)],
    ["2019, mid-year", "Newzoo 2019 games forecast, cut", `${billionsText(z.y2019.first)} to ${billionsText(z.y2019.revised)}`],
    ["2020, in five months", "Newzoo 2020 games forecast, raised", `${billionsText(z.y2020.first)} to ${billionsText(z.y2020.revised)}, up ${billionsText(z.raise)}`],
    [String(LOL_2020.year), "League of Legends Worlds average minute audience", `${LOL_2020.millions.toFixed(1)}M, set a record on Riot's own average minute audience metric (at the time)`],
    [dateText(by.atvi.peak.date), "Activision peak close", `${usdText(by.atvi.peak)}, ${multipleText(multipleOf(by.atvi))} from ${usdText(by.atvi.from)}`],
    [dateText(by.u.peak.date), "Unity peak", `${usdText(by.u.peak)}, ${multipleText(multipleOf(by.u))} its ${usdText(by.u.from)} ${by.u.from.what} (${dateText(by.u.from.date)}), computed`],
    [dateText(RBLX.peak.date), "Roblox peak", `${usdText(RBLX.peak)}, after a direct listing on ${dateText(RBLX.listing.date)} at a ${usdText(RBLX.listing)} reference`],
  ];
}

/** The chart's hidden summary (its svg <desc>). */
export function forecastAnswer(): string {
  const z = NEWZOO;
  return `Newzoo cut its 2019 games forecast from ${billionsText(z.y2019.first)} to ${billionsText(z.y2019.revised)}, then raised its 2020 forecast from ${billionsText(z.y2020.first)} to ${billionsText(z.y2020.revised)} in five months, up ${billionsText(z.raise)}.`;
}

/** The boom's info lines: the three years in order, and where each number comes from. */
export function boomHow(): { term: string; text: string }[] {
  const by = Object.fromEntries(RUNS.map((r) => [r.id, r])) as Record<Run["id"], Run>;
  const z = NEWZOO;
  return [
    {
      term: "Source",
      text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}: the thesis's verified data, and Newzoo's global games market forecasts as reported there.`,
    },
    {
      term: "2019, in a hole",
      text: `The equities, not the industry. Activision traded at ${usdText(by.atvi.from)} in ${dateText(by.atvi.from.date)} (${ATVI_52W_LOW.what} ${usdText(ATVI_52W_LOW)}) and laid off roughly ${num(ATVI_LAYOFFS.people)} people on ${dateText(ATVI_LAYOFFS.date)} while announcing record profits. Take-Two hit a ${TTWO_LOW.what} of ${usdText(TTWO_LOW)} in ${dateText(TTWO_LOW.date)}. Newzoo had cut its 2019 forecast mid-year, from ${billionsText(z.y2019.first)} to ${billionsText(z.y2019.revised)}.`,
    },
    {
      term: "2020, attention arrives",
      text: `The pandemic put the world on screens. Newzoo raised its 2020 games forecast from ${billionsText(z.y2020.first)} to ${billionsText(z.y2020.revised)} in five months: an ${billionsText(z.raise)} upward revision inside a single year, the thesis's cleanest single measure of the pandemic attention effect. League of Legends Worlds ${LOL_2020.year} set a record on Riot's own average minute audience metric, ${LOL_2020.millions.toFixed(1)}M (record at the time).`,
    },
    {
      term: "2021, the boom",
      text: `Activision's peak close was ${usdText(by.atvi.peak)} on ${dateText(by.atvi.peak.date)}, ${multipleText(multipleOf(by.atvi))} its ${dateText(by.atvi.from.date)} price. Unity peaked at ${usdText(by.u.peak)} on ${dateText(by.u.peak.date)}, ${multipleText(multipleOf(by.u))} its ${usdText(by.u.from)} IPO price (computed from those two prices). ${RBLX.name}, which listed on ${dateText(RBLX.listing.date)} at a ${usdText(RBLX.listing)} reference, peaked at ${usdText(RBLX.peak)} on ${dateText(RBLX.peak.date)}.`,
    },
    {
      term: "Chart",
      text: "Each line runs from Newzoo's earlier forecast (the hollow dot) to its revised one (the arrow), in billions of US dollars.",
    },
  ];
}

// ---------- the cycle and the Law: info lines ----------

/** The cycle panel's info lines: the source, the 2021 sequence, now, and what would prove it wrong. */
export const CYCLE_HOW: { term: string; text: string }[] = [
  { term: "Source", text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}: the cycle in five steps, labels drawn from its argument.` },
  {
    term: "2021",
    text: "Gaming stocks were in a hole going into 2020 (Activision about $42 in Feb 2019), the pandemic sent the world's attention to screens, and the money bought Axie and Gala, not Activision. Facebook became Meta on Oct 28, 2021; SAND, MANA, GALA, IMX and ENJ all peaked between Nov 24 and Nov 30, 2021.",
  },
  { term: "Now", text: "Since 2023 the attention is in AI. Per the thesis, the next levered expression is AI crypto: a reading of the cycle, not a price call." },
  { term: "Proves it wrong", text: `${INVALIDATION} The tell: ${INVALIDATION_TELL}` },
];

/** The Law panel's info lines. */
export const LAW_HOW: { term: string; text: string }[] = [
  { term: "Source", text: `${SOURCES.article.name}, ${dateText(SOURCES.article.date)}. Quoted verbatim.` },
  { term: "The proof", text: `"${META_LINE}" Facebook became Meta on Oct 28, 2021; SAND, MANA, GALA, IMX and ENJ all peaked between Nov 24 and Nov 30, 2021.` },
];

/** The panels' source labels in the header (at most 5 words). */
export const SRC_LABEL = {
  cycle: `${LAW_BY.name}, ${LAW_BY.date}`,
  boom: "Thesis, Newzoo",
  proof: "Thesis",
} as const;

/** The one unit over each chart (1 to 3 words). */
export const RUN_UP_UNIT = "Multiple, log scale";
export const FORECAST_UNIT = "Games market forecast";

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
