// Largest subnets, 30 days (BUILD-SPEC 7.6): the tiles' values, the hidden summary and the table rows of the ten cards
// (_components/charts/SubnetMultiples.tsx). Pure: no React, no DOM; run-time imports only from the hub's pure modules by .ts path.
import { etTime, num, sig, signedPct } from "../format.ts";
import type { HistoryChange, SubnetSeries } from "../btHistory";

/** What the tiles and the summary need of a subnet. */
type Month = { netuid: number; name: string; ch30: HistoryChange };

/** A subnet on a stat tile: its number, name and 30-day change against TAO (a fraction). */
export type MultiplesPick = { netuid: number; name: string; ch30: number };

/**
 * The panel's stat tiles, plain values: of the subnets with a 30-day reading (`known` of `total`), how many rose against
 * TAO (`up`), their average 30-day change (`avg`), the best and the worst. avg, best and worst are null when none has a
 * reading from 30 days ago (the tiles show n/a). Dec 2: 2 of 10 up, best SN8 Vanta +17.8%, worst SN3 Teutonic -22.4%.
 */
export function multiplesTiles(series: readonly Month[]): {
  up: number;
  known: number;
  total: number;
  avg: number | null;
  best: MultiplesPick | null;
  worst: MultiplesPick | null;
} {
  const known = series.filter((s): s is Month & { ch30: number } => typeof s.ch30 === "number");
  const pick = (s: Month & { ch30: number }): MultiplesPick => ({ netuid: s.netuid, name: s.name, ch30: s.ch30 });
  return {
    up: known.filter((s) => s.ch30 > 0).length,
    known: known.length,
    total: series.length,
    avg: known.length ? known.reduce((sum, s) => sum + s.ch30, 0) / known.length : null,
    best: known.length ? pick(known.reduce((a, b) => (b.ch30 > a.ch30 ? b : a))) : null,
    worst: known.length ? pick(known.reduce((a, b) => (b.ch30 < a.ch30 ? b : a))) : null,
  };
}

/**
 * The figure's hidden summary (its aria label, never shown), one sentence from the tiles' values: "2 of the 10 largest
 * subnets rose against TAO over 30 days; best SN8 Vanta +17.8%, worst SN3 Teutonic -22.4%."
 */
export function multiplesAnswer(series: readonly Month[]): string {
  const { up, known, best, worst } = multiplesTiles(series);
  if (!best || !worst) return "None of these subnets has a reading from 30 days ago.";
  const of = known === series.length ? `${series.length} largest subnets` : `${known} largest subnets with a 30-day reading`;
  return `${up} of the ${of} rose against TAO over 30 days; best SN${best.netuid} ${best.name} ${signedPct(best.ch30, 1)}, worst SN${worst.netuid} ${worst.name} ${signedPct(worst.ch30, 1)}.`;
}

/** The table view: one row per reading (time, block), one column per subnet (alpha price in TAO). */
export function multiplesTable(series: SubnetSeries[], t: number[], blocks: number[], live: boolean): string[][] {
  return t.map((ti, i) => [
    `${etTime(ti)}${live && i === t.length - 1 ? ", live" : ""}`,
    num(blocks[i]),
    ...series.map((s) => (s.prices[i] === null ? "n/a" : sig(s.prices[i], 4))),
  ]);
}
