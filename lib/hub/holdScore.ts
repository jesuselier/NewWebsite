// Trade or hold (Dec 28, 2026; HUB-NOTES.md "Trade or hold"): one score out of 100 for every subnet, from what matters to
// someone who would hold its token for years. Nine readings, each with its share of the 100 and a rule simple enough to say
// in one line (SCORE_PARTS is what the page prints). Low is not "bad": it is a token to trade, not to keep. A market too
// small to get out of, or a subnet about to be removed, is neither, and says so. And whatever else is good about it, a
// chart that keeps falling is never a hold (Jesus, Dec 28: "Really ugly charts should not be holds"). Pure: worked out on
// the server.
import { liquidityOf, poolTone, poolWords, type Liquidity } from "./poolLiquidity.ts";
import type { NameRow } from "./subnetNames.ts";
import { signedPct } from "./format.ts";
import { dollars, fallTone, flowTone, lockedSoon, pct, removalOf, sale, teamTone, type Tone, type Words } from "./subnetFacts.ts";
import { poolOf, type PoolInput } from "./tradeCost.ts";
import { postShare, postTone, postWords, QUIET_FROM, SILENT_FROM } from "./xPosts.ts";

/** What the chain says about one subnet's token (hub-bt-score-v3). */
export type ScoreRaw = {
  n: number;
  /** The block it registered at: a number that changed hands is another subnet. */
  reg: number;
  /** New tokens a day that reach people (what the subnet holds back from miners is not made). */
  perDay: number;
  /** The team's wallets: all they hold, the locked part, and the part of that which is unlocking bit by bit. */
  team: [total: number, locked: number, fades: number];
  /** The most any big wallet outside the team could sell now. */
  whale: number | null;
  /** TAO a day that emissions put in its pool, and the part of a pool the pool tax burns a day (null: not known). */
  emitted: number;
  tax: number | null;
  /** The part of `emitted` the chain buys the token with (SubnetExcessTao): it is in the day's volume and nobody's trade. */
  buys: number;
  /** Dollars of its gamma bought in the last 30 days, as a yearly pace. */
  gamma: number;
};

/** What was paid into one subnet's token, in dollars a year at the last 30 days' pace (lib/hub/revenue.ts). */
export type Revenue = {
  n: number;
  /** The block its subnet registered at, when the source gives it. */
  reg: number | null;
  /** What the company behind it says it earns. */
  company: number | null;
  /** Its token bought back by the team, and gamma bought with TAO. */
  year: number;
  /** The same since the source's records began, in dollars; null: not given. */
  total: number | null;
};

export type ScoreKey = "revenue" | "price" | "inflation" | "team" | "holders" | "posts" | "flow" | "pool" | "removal";
export const SCORE_PARTS: readonly { key: ScoreKey; label: string; max: number; rule: string }[] = [
  { key: "revenue", label: "Revenue a year", max: 25, rule: "Money that buys the token: team buybacks and gamma. Full points when it pays for half of the new tokens. Revenue that only began last month counts half." },
  { key: "price", label: "90-day price", max: 20, rule: "How its price in dollars moved over the past 90 days, or since it opened. Full points when it held its price, none once it lost half. Down 40% or more is never a hold." },
  { key: "inflation", label: "Inflation a year", max: 10, rule: "New tokens made in a year, next to all that exist now. Full points at 10% or less, none at 100%." },
  { key: "team", label: "Team tokens locked", max: 10, rule: "How much of the team's tokens can't be sold. Ones that are unlocking now count half. A team too small to move the price gets part of the points." },
  { key: "holders", label: "If biggest whale sells", max: 10, rule: "How far the price would fall if the biggest wallet outside the team sold all it can. Locked tokens don't count." },
  { key: "posts", label: "Last X post", max: 10, rule: `When the team's own account last posted on X. Full points within ${QUIET_FROM} days, none after ${SILENT_FROM} days of silence. Accounts we can't check don't count.` },
  { key: "flow", label: "Token inflows, 7 days", max: 5, rule: "What went into the token over the past week, minus what came out, next to its size." },
  { key: "pool", label: "Pool liquidity a year", max: 5, rule: "The TAO emissions put in its pool, minus what the pool tax burns, at today's pace. Full points when the pool gains." },
  { key: "removal", label: "Removal risk", max: 5, rule: "Bittensor removes its cheapest subnets. Full points for the safer half." },
];

export type Verdict = "hold" | "mixed" | "trade" | "high";
export const VERDICTS: Record<Verdict, string> = { hold: "Long-term hold", mixed: "In between", trade: "Trade", high: "High risk" };
/** From these scores on. */
export const HOLD_FROM = 60;
export const MIXED_FROM = 40;

/** One reading: how much of its points it got (0 to 1; null: not known), its colour, its words, and the number to sort by. */
export type ScorePart = { got: number | null; tone?: Tone; w: Words; x: number | null };
export type Score = {
  score: number;
  verdict: Verdict;
  /** What decided it when that was not the points, in two or three words. */
  why: string | null;
  /** In the order of SCORE_PARTS. */
  parts: ScorePart[];
  /** New tokens a year next to all there are, and the part of them the revenue pays for (fractions). */
  inflation: number;
  cover: number;
  /** Dollars a year. */
  revenue: number;
  gamma: number;
  company: number | null;
  /** Its revenue began in the last month. */
  fresh: boolean;
  /** Days since its team posted on X; null: not known. */
  quiet: number | null;
  /** Whether its pool gains or loses TAO: emissions against the pool tax. */
  liquidity: Liquidity | null;
};

/** One line of the scoreboard: a reading is its colour, its words and the number it is sorted by, in SCORE_PARTS' order. */
export type BoardRow = NameRow & { score: number; verdict: Verdict; why: string | null; cells: (Omit<ScorePart, "got"> & { level: number | null })[] };
/** A score as a subnet's own page and the comparison show it: the number, the word, and each reading with its bar. */
export type ScoreCard = { score: number; verdict: Verdict; why: string | null; parts: { key: ScoreKey; label: string; tone?: Tone; w: Words; x: number | null; level: number | null }[] };

/** A reading's bar, 1 to 5, longer is always better: green fills 4 or 5, orange 2 or 3, red 1, so the length and the colour
    never disagree. `got`: how much of its points it got (null: not known, the middle of its colour). Null: no colour, no bar. */
export function levelOf(tone: Tone | undefined, got: number | null): number | null {
  if (!tone) return null;
  if (tone === "risk") return 1;
  return tone === "good" ? (got === null || got >= 0.75 ? 5 : 4) : got === null || got >= 0.5 ? 3 : 2;
}

type Row = PoolInput & { started: boolean; priceTao: number | null; marketCapTao: number | null; registeredAt: number; protectedDaysLeft: number | null; deregRank: number | null; thinPool: boolean };
export type ScoreInput = { row: Row; raw: ScoreRaw | null; money: Revenue | null; /** Its price in dollars now, next to 90 days ago or to when it opened (-0.5: half gone); null: too new. */ change: number | null; flow7d: number | null; /** Days since its team posted on X (xPosts.ts); null: not known. */ quiet: number | null; line: number; taoUsd: number | null };

const clamp = (x: number): number => Math.max(0, Math.min(1, x));

/** Yearly inflation in words: young subnets make more tokens in a year than there are today. */
export const inflationWords = (x: number): string => (x >= 10 ? "Over 1,000%" : `${Math.round(x * 100).toLocaleString("en-US")}%`);
export const priceTone = (x: number): Tone => (x > -0.1 ? "good" : x > -0.4 ? "mid" : "risk");
export const inflationTone = (x: number): Tone => (x < 0.25 ? "good" : x < 0.6 ? "mid" : "risk");
export const coverTone = (x: number): Tone => (x >= 0.05 ? "good" : x >= 0.01 ? "mid" : "risk");

/** One subnet's score; null: it has not opened trading, or the chain or TAO's price did not answer. */
export function scoreOf({ row: r, raw, money, change, flow7d, quiet, line, taoUsd }: ScoreInput): Score | null {
  if (!raw || raw.reg !== r.registeredAt || !r.started || !r.priceTao || !r.marketCapTao || taoUsd === null) return null;
  const pool = poolOf(r);
  if (!pool) return null;
  const mine = money && (money.reg === null || money.reg === r.registeredAt) ? money : null;
  const made = raw.perDay * 365;
  const inflation = (made * r.priceTao) / r.marketCapTao;
  const revenue = mine?.year ?? 0;
  const cover = made > 0 ? revenue / (made * r.priceTao * taoUsd) : revenue > 0 ? 1 : 0;
  const month = (revenue * 30) / 365;
  const fresh = revenue > 0 && mine!.total !== null && mine!.total > 0 && month >= mine!.total * 0.8;
  const [held, locked, fades] = raw.team;
  const soon = lockedSoon(held, locked, fades);
  const lock = held < 1 ? 0 : clamp(locked / held);
  const teamFall = sale(pool, Math.max(0, held - locked)).fall;
  const fall = raw.whale === null ? null : sale(pool, raw.whale).fall;
  const out = removalOf(r.deregRank === null ? null : r.deregRank - 1, r.protectedDaysLeft, line);
  const liquidity = liquidityOf(r.poolTao, raw.emitted, raw.tax);
  const by: Record<ScoreKey, ScorePart> = {
    revenue: { got: Math.sqrt(clamp(cover / 0.5)) * (fresh ? 0.5 : 1), tone: coverTone(cover), w: [revenue >= 1 ? dollars(revenue) : "None"], x: revenue },
    price: { got: change === null ? null : clamp(1 + change / 0.5), ...(change === null ? {} : { tone: priceTone(change) }), w: [change === null ? "Too new" : signedPct(change, 0)], x: change },
    inflation: { got: clamp((1 - inflation) / 0.9), tone: inflationTone(inflation), w: [inflationWords(inflation)], x: inflation },
    team: { got: Math.max(soon, 0.6 * (1 - clamp(teamFall / 0.3))), ...(held < 1 ? {} : { tone: teamTone(soon, teamFall) }), w: [held < 1 ? "None held" : pct(lock)], x: held < 1 ? null : lock },
    holders: { got: fall === null ? null : 1 - clamp(fall / 0.4), ...(fall === null ? {} : { tone: fallTone(fall) }), w: [fall === null ? "Not known" : fall < 0.0005 ? "0%" : `-${pct(fall)}`], x: fall },
    posts: quiet === null ? { got: null, w: ["Not known"], x: null } : { got: postShare(quiet), tone: postTone(quiet), w: postWords(quiet), x: quiet },
    flow: { got: flow7d === null ? null : clamp(0.5 + flow7d / r.marketCapTao / 0.04), ...(flow7d === null ? {} : { tone: flowTone(flow7d, r.marketCapTao) }), w: flow7d === null ? ["Not known"] : [flow7d >= 0 ? "+" : "-", { tao: Math.abs(flow7d) }], x: flow7d },
    pool: liquidity ? { got: liquidity.taxed > 0 ? clamp(liquidity.emitted / liquidity.taxed) : 1, tone: poolTone(liquidity), w: [poolWords(liquidity.year)], x: liquidity.year } : { got: null, w: ["Not known"], x: null },
    removal: out ? { got: out.rank === null ? 0.5 : clamp(out.rank / 0.5), tone: out.tone, w: [out.word], x: out.rank ?? 0.5 } : { got: null, w: ["Not known"], x: null },
  };
  const parts = SCORE_PARTS.map((p) => by[p.key]);
  // a reading that is missing takes its points out of the count: it neither helps nor hurts
  let got = 0;
  let of = 0;
  SCORE_PARTS.forEach((p, i) => {
    const g = parts[i].got;
    if (g === null) return;
    got += g * p.max;
    of += p.max;
  });
  const score = Math.round((got / of) * 100);
  const ugly = change === null || priceTone(change) === "risk";
  const danger = r.thinPool ? "Thin market" : r.protectedDaysLeft === null && r.deregRank !== null && r.deregRank <= 5 ? "Could be removed" : null;
  const kept = !danger && score >= HOLD_FROM && ugly;
  const why = danger ?? (kept ? (change === null ? "Too new" : "Weak chart") : null);
  const verdict: Verdict = danger ? "high" : kept ? "mixed" : score >= HOLD_FROM ? "hold" : score >= MIXED_FROM ? "mixed" : "trade";
  return { score, verdict, why, parts, inflation, cover, revenue, gamma: Math.min(raw.gamma, revenue), company: mine?.company ?? null, fresh, quiet, liquidity };
}
