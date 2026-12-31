// Trade or hold (Dec 28, 2026; HUB-NOTES.md "Trade or hold"): one score out of 100 for every subnet, from what matters to
// someone who would hold its token for years. Eight readings, each with its share of the 100 and a rule simple enough to say
// in one line (SCORE_PARTS is what the page prints), and points on top: for a team that talks, or off for one that went
// silent, and for a team that ships code. What a week's trading or the pool tax does counts for little (Jesus, Dec 30:
// "token inflows shouldn't be worth that many points in or out, liquidity shouldn't be worth many points either"). Low is
// not "bad": it is a token to trade, not to keep. A market too small to get out of, or a subnet about to be removed, is
// neither, and says so. And whatever else is good about it, a chart that keeps falling is never a hold (Jesus, Dec 28:
// "Really ugly charts should not be holds"). Pure: worked out on the server.
import { CODE_MONTH, CODE_POINTS, CODE_SOME, CODE_WEEK, codePoints, codeWords } from "./codeFeed.ts";
import { liquidityOf, poolTone, poolWords, type Liquidity } from "./poolLiquidity.ts";
import type { NameRow } from "./subnetNames.ts";
import { signedPct } from "./format.ts";
import { dollars, fallTone, fallWords, flowTone, lockedSoon, pct, removalOf, sale, teamTone, type Tone, type Words } from "./subnetFacts.ts";
import { poolOf, type PoolInput } from "./tradeCost.ts";
import { ACTIVE_POINTS, GONE_FROM, GONE_POINTS, pointWords, postPoints, postShare, postTone, QUIET_FROM, SILENT_FROM, SILENT_POINTS } from "./xPosts.ts";

/** What the chain says about one subnet's token (hub-bt-score-v6). */
export type ScoreRaw = {
  n: number;
  /** The block it registered at: a number that changed hands is another subnet. */
  reg: number;
  /** New tokens a day that reach people (what the subnet holds back from miners is not made). */
  perDay: number;
  /** The team's wallets: all they hold, the locked part, and the part of that which is unlocking bit by bit. */
  team: [total: number, locked: number, fades: number];
  /** All that the biggest whale holds, one that could sell it all now (subnetWallets.ts couldSell); 0: none of the ten biggest is one. */
  whale: number | null;
  /** TAO a day that emissions put in its pool, and the part of a pool the pool tax burns a day (null: not known). */
  emitted: number;
  tax: number | null;
  /** The part of `emitted` the chain buys the token with (SubnetExcessTao): it is in the day's volume and nobody's trade. */
  buys: number;
  /** Dollars of its gamma bought in the last 30 days, and used in them, as a yearly pace. */
  gamma: number;
  used: number;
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

export type ScoreKey = "revenue" | "price" | "inflation" | "team" | "holders" | "posts" | "code" | "flow" | "pool" | "removal";
/** `off`: not one of the 100 but on top of them, up to `max` more or as many as `off` less. */
export const SCORE_PARTS: readonly { key: ScoreKey; label: string; max: number; off?: number; rule: string }[] = [
  { key: "revenue", label: "Revenue a year", max: 30, rule: "Money that buys the token: team buybacks, and gamma that customers used. Full points when it pays for half of the new tokens. Revenue that only began last month counts half." },
  { key: "price", label: "90-day price", max: 22, rule: "How its price in dollars moved over the past 90 days, or since it opened. Full points when it held its price, none once it lost half. Down 40% or more is never a hold." },
  { key: "inflation", label: "Inflation a year", max: 15, rule: "New tokens made in a year, next to all that exist now. Full points at 10% or less, none at 100%." },
  { key: "team", label: "Team tokens locked", max: 12, rule: "How much of the team's tokens can't be sold. Ones that are unlocking now count half. A team too small to move the price gets part of the points." },
  { key: "holders", label: "If biggest whale sells", max: 12, rule: "How far the price would fall if the biggest whale sold everything. Only a wallet with nothing locked counts, and never the team's or one we know." },
  { key: "posts", label: "Social score", max: ACTIVE_POINTS, off: GONE_POINTS, rule: `On top of the 100: ${ACTIVE_POINTS} points more when the team's own account posted on X in the past ${QUIET_FROM} days, ${-SILENT_POINTS} less after ${SILENT_FROM} days of silence, ${-GONE_POINTS} less after ${GONE_FROM}. Accounts we can't check don't count.` },
  { key: "code", label: "Code updates", max: CODE_POINTS, off: 0, rule: `On top of the 100: ${CODE_POINTS} points more when the team changed its public code in the past ${CODE_WEEK} days, ${CODE_SOME} more in the past ${CODE_MONTH}. An older date takes nothing off, as teams also work where nobody can see.` },
  { key: "flow", label: "Token inflows, 7 days", max: 2, rule: "What went into the token over the past week, minus what came out, next to its size." },
  { key: "pool", label: "Pool liquidity a year", max: 2, rule: "The TAO emissions put in its pool, minus what the pool tax burns, at today's pace. Full points when the pool gains." },
  { key: "removal", label: "Removal risk", max: 5, rule: "Bittensor removes its cheapest subnets. Full points for the safer half." },
];
/** The readings that are not of the 100: a page leaves them out while nobody has one. */
export const ON_TOP: readonly ScoreKey[] = SCORE_PARTS.filter((p) => p.off !== undefined).map((p) => p.key);

export type Verdict = "hold" | "mixed" | "trade" | "high";
export const VERDICTS: Record<Verdict, string> = { hold: "Long-term hold", mixed: "In between", trade: "Trade", high: "High risk" };
/** What a score says of a pool too small to trade in. */
export const THIN = "Thin market";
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
  /** Gamma bought and not used, which the revenue leaves out. */
  idle: number;
  company: number | null;
  /** Its revenue began in the last month. */
  fresh: boolean;
  /** Days since its team posted on X; null: not known. */
  quiet: number | null;
  /** Days since its team changed its public code; null: not known. */
  code: number | null;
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
export type ScoreInput = { row: Row; raw: ScoreRaw | null; money: Revenue | null; /** Its price in dollars now, next to 90 days ago or to when it opened (-0.5: half gone); null: too new. */ change: number | null; flow7d: number | null; /** Days since its team posted on X (xPosts.ts) and changed its code (codeFeed.ts); null: not known. */ quiet: number | null; code: number | null; line: number; taoUsd: number | null };

const clamp = (x: number): number => Math.max(0, Math.min(1, x));

/** Yearly inflation in words: young subnets make more tokens in a year than there are today. */
export const inflationWords = (x: number): string => (x >= 10 ? "1,000%+" : `${Math.round(x * 100).toLocaleString("en-US")}%`);
export const priceTone = (x: number): Tone => (x > -0.1 ? "good" : x > -0.4 ? "mid" : "risk");
export const inflationTone = (x: number): Tone => (x < 0.25 ? "good" : x < 0.6 ? "mid" : "risk");
export const coverTone = (x: number): Tone => (x >= 0.05 ? "good" : x >= 0.01 ? "mid" : "risk");

/** Two counts of the same gamma can be this far apart: the source prices the TAO paid, the chain the credit made. */
const SAME = 0.95;

/**
 * What of a subnet's revenue is money somebody paid to use it: the buybacks, and the gamma that was used. Gamma is
 * prepaid credit, and credit nobody has used is no customer yet (Jesus, Dec 30, 2026: "i'm a bit confused on how layer 1
 * (sn 135) is at 1m arr / they barely have any activity at all on discord": two wallets had bought $82K of it, all of
 * its revenue, and none was ever used).
 */
export function paidOf(year: number, bought: number, used: number): { revenue: number; gamma: number; idle: number } {
  const gamma = bought >= year * SAME ? year : bought;
  const idle = bought > 0 ? gamma * clamp(1 - used / bought) : 0;
  return { revenue: year - idle, gamma: gamma - idle, idle };
}

/** One subnet's score; null: it has not opened trading, or the chain or TAO's price did not answer. */
export function scoreOf({ row: r, raw, money, change, flow7d, quiet, code, line, taoUsd }: ScoreInput): Score | null {
  if (!raw || raw.reg !== r.registeredAt || !r.started || !r.priceTao || !r.marketCapTao || taoUsd === null) return null;
  const pool = poolOf(r);
  if (!pool) return null;
  const mine = money && (money.reg === null || money.reg === r.registeredAt) ? money : null;
  const made = raw.perDay * 365;
  const inflation = (made * r.priceTao) / r.marketCapTao;
  const { revenue, gamma, idle } = paidOf(mine?.year ?? 0, raw.gamma, raw.used);
  const cover = made > 0 ? revenue / (made * r.priceTao * taoUsd) : revenue > 0 ? 1 : 0;
  const month = ((mine?.year ?? 0) * 30) / 365;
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
    holders: { got: fall === null ? null : 1 - clamp(fall / 0.4), ...(fall === null ? {} : { tone: fallTone(fall) }), w: [fall === null ? "Not known" : fallWords(raw.whale!, fall)], x: fall },
    posts: quiet === null ? { got: null, w: ["Not known"], x: null } : { got: postShare(quiet), tone: postTone(quiet), w: [pointWords(quiet)], x: quiet },
    code: code === null ? { got: null, w: ["Not known"], x: null } : { got: codePoints(code) / CODE_POINTS, ...(codePoints(code) ? { tone: "good" as const } : {}), w: [codeWords(code)], x: code },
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
    if (g === null || p.off !== undefined) return;
    got += g * p.max;
    of += p.max;
  });
  const score = Math.round(Math.max(0, Math.min(100, (got / of) * 100 + (quiet === null ? 0 : postPoints(quiet)) + (code === null ? 0 : codePoints(code)))));
  const ugly = change === null || priceTone(change) === "risk";
  const danger = r.thinPool ? THIN : r.protectedDaysLeft === null && r.deregRank !== null && r.deregRank <= 5 ? "Could be removed" : null;
  const kept = !danger && score >= HOLD_FROM && ugly;
  const why = danger ?? (kept ? (change === null ? "Too new" : "Weak chart") : null);
  const verdict: Verdict = danger ? "high" : kept ? "mixed" : score >= HOLD_FROM ? "hold" : score >= MIXED_FROM ? "mixed" : "trade";
  return { score, verdict, why, parts, inflation, cover, revenue, gamma, idle, company: mine?.company ?? null, fresh, quiet, code, liquidity };
}
