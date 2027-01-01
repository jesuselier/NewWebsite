// What people pay Venice for, by UTC day (Jesus, Jan 1, 2027: "Isn't there a place to get venice stats on ai tokens, etc.?",
// then "Build both panels"): new paid plans, and AI credits. Every new plan and every $100 of credits burns some VVV, and
// VeniceStats, a community site, tells the two kinds of burn apart and counts them. The chain alone gives this page only
// the two together (veniceSeed.ts, sales): from Jul 17 to Dec 31, 2026 the two counts are 0.3% apart.
// Pure: the server (sources-venice.ts) and the seed script ask, the browser never does; it only links there.
import { midnightOf, nextDate, utcDate } from "./burns.ts";

const DAY_MS = 86_400_000;
/** No key; they allow 60 requests a minute. The page needs one every six hours. */
export const STATS_90 = "https://venicestats.com/api/burns-timeline?granularity=daily&range=90d";
export const STATS_ALL = "https://venicestats.com/api/burns-timeline?granularity=daily&range=all";
export const STATS_PAGE = "https://venicestats.com/burns";

/** One whole UTC day: plans started, and credits sold in steps of $100 ($5 of VVV burned for each). */
export type PaidDay = { d: string; plans: number; credits: number };
export const CREDIT_USD = 100;
/** The first days Venice burned VVV for a new plan, and for credits. */
export const PLANS_SINCE = "2026-04-12";
export const CREDITS_SINCE = "2026-07-17";
/** Days on the page, as the burns by day above them. */
export const PAID_DAYS = 90;
/** A day is taken once it has been over this long: their reading of the chain runs a little behind it. */
const SETTLED_MS = 900_000;

const whole = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 1e6;

/**
 * Their answer as whole days, oldest first. The first row is never one: "90d" starts at this hour 90 days ago, so its first
 * day holds only what came after that. Throws on anything that is not a row a day of plain counts.
 */
export function paidDays(json: unknown, now: number): PaidDay[] {
  const buckets = (json as { buckets?: unknown } | null)?.buckets;
  if (!Array.isArray(buckets)) throw new Error("no days");
  const out: PaidDay[] = [];
  for (const b of buckets.slice(1) as { t?: unknown; proSubCount?: unknown; creditsCount?: unknown }[]) {
    if (typeof b?.t !== "number" || b.t % DAY_MS !== 0) throw new Error("not a UTC day");
    const d = utcDate(b.t);
    if (d < PLANS_SINCE || b.t + DAY_MS + SETTLED_MS > now) continue;
    if (!whole(b.proSubCount) || !whole(b.creditsCount)) throw new Error(`${d}: no count`);
    if (out.length && nextDate(out[out.length - 1].d) !== d) throw new Error(`${d}: days missing before it`);
    out.push({ d, plans: b.proSubCount, credits: b.creditsCount });
  }
  if (!out.length) throw new Error("no whole day");
  return out;
}

/**
 * Days already known with newer ones put on them (theirs win: they correct old days now and then). Throws if the days both
 * have are more than a tenth apart in all, or one of them lost a quarter of its count: then a count no longer means what it
 * did, or a day came in half, and the known days stand.
 */
export function joinPaid(known: readonly PaidDay[], fresh: readonly PaidDay[]): PaidDay[] {
  const was = new Map(known.map((x) => [x.d, x]));
  for (const k of ["plans", "credits"] as const) {
    let a = 0;
    let b = 0;
    for (const x of fresh) {
      const y = was.get(x.d);
      if (!y) continue;
      if (x[k] < y[k] * 0.75) throw new Error(`${x.d}, ${k}: ${x[k]} where ${y[k]} was known`);
      [a, b] = [a + y[k], b + x[k]];
    }
    if (Math.abs(b - a) > a * 0.1) throw new Error(`${k}: ${b} where ${a} was known`);
  }
  const before = known.filter((x) => x.d < fresh[0].d);
  // a hole between the two (nobody renewed the seed for three months): the newer ones alone
  if (before.length && midnightOf(fresh[0].d) - midnightOf(before[before.length - 1].d) !== DAY_MS) return [...fresh];
  const after = known.filter((x) => x.d > fresh[fresh.length - 1].d);
  return [...before, ...fresh, ...after];
}

const mean = (v: readonly number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** The last seven days' average, and how it compares with the first seven of these days ("up 2.1x", "up 36%"). */
export function pace(v: readonly number[]): { now: number; change: string } {
  const now = mean(v.slice(-7));
  const x = now / mean(v.slice(0, 7));
  const change = !Number.isFinite(x) ? "" : x >= 2 ? `up ${x.toFixed(1)}x` : x >= 1.005 ? `up ${Math.round((x - 1) * 100)}%` : x > 0.995 ? "level" : `down ${Math.round((1 - x) * 100)}%`;
  return { now, change };
}
