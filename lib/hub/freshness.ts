// How old a panel's data may be before it reads "stale", then "Unavailable". Used by the server at render and by the
// browser at view time (components/PanelShell), so a page the CDN kept for a while never shows old numbers as fresh.
// Pure: no run-time imports (the tests load it with Node's type stripping).
import type { SourceId } from "./types";

const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * Age bands per source (BUILD-SPEC section 6): fresh under `stale`, stale from `stale` up to and including
 * `expired`, Unavailable after. Each band follows its cache window: a source read every minute goes stale after 3
 * minutes; the daily TAO candles and the hourly archive history allow longer.
 */
export const BANDS: Record<SourceId, { stale: number; expired: number }> = {
  marks: { stale: 3 * MIN, expired: 15 * MIN },
  whales: { stale: 3 * MIN, expired: 15 * MIN },
  tao: { stale: 15 * MIN, expired: 6 * HOUR },
  bittensor: { stale: 15 * MIN, expired: 60 * MIN },
  bthist: { stale: 3 * HOUR, expired: 30 * HOUR },
  sentiment: { stale: 3 * HOUR, expired: 30 * HOUR },
  market: { stale: 15 * MIN, expired: 60 * MIN },
};

export type Freshness = "fresh" | "stale" | "expired";

export function freshnessState(source: SourceId, asOf: number, now: number): Freshness {
  const band = BANDS[source];
  const age = now - asOf;
  // A clock that runs behind the server's (asOf in the future) reads fresh, never a negative age.
  if (!(age >= band.stale)) return "fresh";
  if (age <= band.expired) return "stale";
  return "expired";
}

/** The words a panel shows when its data is too old to show (the numbers are hidden). */
export function expiredMessage(source: SourceId): string {
  const minutes = BANDS[source].expired / MIN;
  return minutes >= 120
    ? `Unavailable. This data is more than ${Math.round(minutes / 60)} hours old.`
    : `Unavailable. This data is more than ${minutes} minutes old.`;
}

// An old cached copy of the page. When the site has been quiet, the CDN can hand the first visitor a copy rendered many
// minutes ago (and regenerates it in the background). The browser then asks for the page again on a schedule
// (HubClient) and, meanwhile, panels whose numbers are too old read "Updating", not "Unavailable": the source is fine,
// only this copy is old. Once a newer copy arrives, or the window ends, the usual states apply.

/** A copy rendered longer ago than this is an old cached copy. */
export const OLD_COPY_MS = 120_000;
/** When the browser asks for the page again after loading an old copy (ms after load). */
export const RETRY_AT_MS = [4_000, 10_000, 20_000, 35_000, 60_000] as const;
/** How long after load an old copy's too-old panels read "Updating" (the last retry and its answer). */
export const UPDATING_FOR_MS = 70_000;

/** True while an old copy (rendered at `renderedAt`, loaded at `loadedAt`) is waiting for a newer one at `now`. */
export function awaitingNewCopy(renderedAt: number, loadedAt: number, now: number): boolean {
  return now - renderedAt > OLD_COPY_MS && now - loadedAt < UPDATING_FOR_MS;
}

/** What a too-old panel says while a newer copy is on its way (the numbers stay hidden). `age` is "18 min ago". */
export function updatingMessage(age: string): string {
  return `Updating. Newer numbers are on the way; this copy of the page is from ${age}.`;
}
