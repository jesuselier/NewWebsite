// The members' one table of every subnet (Jesus, Dec 30, 2026: the hub's screener, All subnets and Trade or Hold were three
// lists of the same subnets, each with its own numbers): one row a subnet and three ways to look at it, its prices, its
// whales or its score. The numbers are the Terminal's own (terminal.ts TermView), so no two pages can say something else;
// `more` is what only this table shows. Pure; the screen is subnets/_components/NetTable.tsx, the reading
// sources-subnet-pages.ts getSubnetTable.
import type { CodeSeen } from "./codeFeed.ts";
import type { FilterKey, Glance, Sig } from "./glance.ts";
import { FILTERS } from "./glance.ts";
import { ON_TOP, SCORE_PARTS, type BoardRow, type ScoreKey } from "./holdScore.ts";
import { changeOf, type Live, type TermRow, type TermView } from "./terminal.ts";

/** What the table knows of a subnet besides the Terminal's row. */
export type NetMore = {
  n: number;
  /** Its past 7 days, a candle for every 12 hours, in dollars and in TAO (subnetCandles.ts weekShape). */
  wk: [usd: string, tao: string];
  /** When it was registered, ms. */
  since: number;
  /** Its part of all emissions, 0 to 1. */
  es: number | null;
  /** That part next to its part of all subnets' market cap: 2 is twice its size. */
  em: number | null;
  wh: Sig["wh"];
  /** What its social score is made of, in words ("Active on X, busy on Discord"). */
  post: string | null;
  code?: CodeSeen;
  /** Places in glance.ts FLAGS. */
  fl: number[];
  /** Its score's readings, in the order of SCORE_PARTS; null: it has no score. */
  cells: BoardRow["cells"] | null;
};
export type NetTableView = Pick<TermView, "at" | "taoUsd" | "taoHour"> & { rows: TermRow[]; more: NetMore[]; /** The last day of the revenue that is counted. */ through: string };

export const VIEWS = [
  { key: "prices", label: "Prices" },
  { key: "whales", label: "Whales" },
  { key: "score", label: "Score" },
] as const;
export type ViewKey = (typeof VIEWS)[number]["key"];

/** The score's columns, short enough for ten beside each other, and which end is the good one: a first tap puts the best on top. */
const PARTS: Record<ScoreKey, [short: string, long: string, dir: 1 | -1]> = {
  revenue: ["Revenue", "Revenue a year", -1],
  price: ["90 days", "90-day price", -1],
  inflation: ["Inflation", "Inflation a year", 1],
  team: ["Locked", "Team locked", -1],
  holders: ["Whale", "Biggest whale sells", 1],
  posts: ["Social", "Social score", -1],
  code: ["Code", "Code updates", 1],
  flow: ["Inflows", "Token inflows", -1],
  pool: ["Liquidity", "Liquidity a year", -1],
  removal: ["Removal", "Removal risk", -1],
};

export type Col = { key: string; label: string; /** In the list a phone sorts by, where there is no head over it. */ long: string; /** Which way a first tap sorts: -1 the biggest first; null: it does not. */ dir: 1 | -1 | null; /** Its place in the score's readings. */ part?: number };
const col = (key: string, label: string, dir: Col["dir"] = -1, long = label): Col => ({ key, label, long, dir });
export const SCORE_COLS: readonly Col[] = SCORE_PARTS.map((p, part) => ({ key: p.key, label: PARTS[p.key][0], long: PARTS[p.key][1], dir: PARTS[p.key][2], part }));

export const COLS: Readonly<Record<ViewKey, readonly Col[]>> = {
  prices: [
    col("px", "Price"), col("h1", "1H", -1, "1 hour"), col("d1", "1D", -1, "1 day"), col("d7", "7D", -1, "7 days"), col("d30", "30D", -1, "30 days"),
    col("vol", "Volume 24H"), col("cap", "Market cap"), col("es", "Emission"), col("wk", "Last 7 days", null), col("score", "Score"),
  ],
  whales: [
    col("px", "Price"), col("d1", "1D", -1, "1 day"), col("wh", "Whales 7D", -1, "Whales, 7 days"), col("who", "Big wallets", null), col("in1", "Inflows 1D", -1, "Inflows, 1 day"), col("in7", "Inflows 7D", -1, "Inflows, 7 days"),
    col("side", "Bought and sold 1D", null), col("note", "Warnings", null),
  ],
  score: [col("score", "Score"), ...SCORE_COLS],
};
/** What each view stands by until the member picks something else, and what a list of FILTERS opens in: its own order. */
export const OPENS: Readonly<Record<ViewKey, string>> = { prices: "cap", whales: "wh", score: "score" };

/** The columns that have something in them: a reading on top of the 100 stays out while nobody has one. */
export const colsOf = (view: ViewKey, more: readonly NetMore[]): readonly Col[] =>
  COLS[view].filter((c) => c.part === undefined || !ON_TOP.includes(SCORE_PARTS[c.part].key) || more.some((m) => m.cells && m.cells[c.part!].x !== null));
/** What a phone can sort by: the columns, and the newest first. */
export const sortsOf = (cols: readonly Col[]): Col[] => [...cols.filter((c) => c.dir !== null), ...(cols.some((c) => c.key === "cap") ? [col("new", "Newest")] : [])];

export type Sort = { key: string; /** The other way round from the column's own. */ flip: boolean };
export type TableSet = { view: ViewKey; filter: FilterKey; /** Null: in the list's own order. */ sort: Sort | null; picks: readonly number[] };
export const startAt = (view: ViewKey): TableSet => ({ view, filter: "all", sort: { key: OPENS[view], flip: false }, picks: [] });
export const isTableSet = (x: unknown): x is TableSet => {
  const s = x as TableSet | null;
  return VIEWS.some((v) => v.key === s?.view) && FILTERS.some((f) => f.key === s!.filter) && (s!.sort === null || (typeof s!.sort?.key === "string" && typeof s!.sort.flip === "boolean")) && Array.isArray(s!.picks) && s!.picks.every(Number.isInteger);
};

export type Net = { r: TermRow; m: NetMore | undefined };
/** What the lists of glance.ts read of a subnet. */
export const glanceOf = ({ r, m }: Net): Glance => {
  const was = r.was.tao[1];
  return {
    n: r.n, cap: r.cap, d7: was && r.px !== null ? r.px / was - 1 : null,
    ...(r.score !== null && r.verdict ? { score: [r.score, r.verdict] as [number, NonNullable<TermRow["verdict"]>] } : {}),
    ...(m?.code ? { code: m.code } : {}),
    sig: { vol: r.vol, in1: r.in1, in7: r.in7, busy: r.busy, side: r.side, wh: m?.wh ?? null, em: m?.em ?? null, fl: m?.fl ?? [] },
  };
};

/** The number a column sorts by, at the price now. */
export function valueOf({ r, m }: Net, key: string, live: Live, view: Pick<TermView, "at" | "taoHour">): number | null {
  switch (key) {
    case "px": return live.px;
    case "h1": case "d1": case "d7": case "d30": return changeOf(r, key, live, view);
    case "vol": return r.vol;
    case "cap": return r.cap === null || !r.px || live.px === null ? r.cap : (r.cap * live.px) / r.px;
    case "es": return m?.es ?? null;
    case "new": return m?.since ?? null;
    case "score": return r.score;
    // nobody moved much: it stands under the ones that did, before the ones nobody knows about
    case "wh": return m?.wh ? m.wh[0] : null;
    case "in1": return r.in1;
    case "in7": return r.in7;
    default: {
      const part = SCORE_COLS.find((c) => c.key === key)?.part;
      return part === undefined ? null : (m?.cells?.[part].x ?? null);
    }
  }
}

/** The table's rows in a column's order; what is not known always last. By score, the best first, a subnet that is a high
 * risk never stands over one that is not, however many points it has. */
export function inOrder(rows: readonly Net[], sort: Sort, cols: readonly Col[], live: (r: TermRow) => Live, view: Pick<TermView, "at" | "taoHour">): Net[] {
  const dir = (cols.find((c) => c.key === sort.key)?.dir ?? -1) * (sort.flip ? -1 : 1);
  const best = sort.key === "score" && dir < 0;
  return rows
    .map((x) => ({ x, v: valueOf(x, sort.key, live(x.r), view), low: best && x.r.verdict === "high" ? 1 : 0 }))
    .sort((a, b) => (a.v === null || b.v === null ? Number(a.v === null) - Number(b.v === null) : a.low - b.low || (a.v - b.v) * dir) || (b.x.r.cap ?? 0) - (a.x.r.cap ?? 0))
    .map((x) => x.x);
}

/** A team that went silent is a red flag: its words are red too, and it never leads a column. */
export const silent = (part: number, tone?: string): boolean => SCORE_PARTS[part].key === "posts" && tone === "risk";

/** Of a few picked subnets next to each other: the words that lead each reading; null where they all say the same. */
export function leaders(rows: readonly Net[], say: (w: BoardRow["cells"][number]["w"]) => string): (string | null)[] {
  return SCORE_COLS.map((c) => {
    const known = rows.flatMap((x) => { const k = x.m?.cells?.[c.part!]; return k && k.x !== null && !silent(c.part!, k.tone) ? [k] : []; });
    if (new Set(known.map((k) => say(k.w))).size < 2) return null;
    return say(known.reduce((top, k) => ((k.x! - top.x!) * c.dir! < 0 ? k : top)).w);
  });
}
