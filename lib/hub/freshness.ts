// How the hub treats the age of its numbers, and when the browser asks the server for a newer copy of the page. Used by
// the server at render and by the browser (PanelShell, HubClient). Pure: it imports only the pure formatter at run time
// (the tests load it with Node's type stripping).
//
// Jesus, Dec 7, 2026: "for the website the colors seem like they have a dark overcast while they're updating or
// something" / "and also they should always have data, it can update live as it updates in the market". So the age of
// the data never dims, greys, hides or covers a number: a panel always shows the last numbers it has (Unavailable only
// when the server has never had any), and a panel whose numbers are clearly old says so in one small muted note in its
// header ("updated 12 min ago"), nothing else. The page keeps itself current (HubClient: a newer copy every 10 minutes
// while the tab is visible, at once on return, and within a couple of seconds when the CDN handed out an old copy;
// every minute until Dec 15, 2026, when the page's ISR revalidate went from 60 s to 600 s to cut Vercel ISR writes).
import { ageText, utcClock } from "./format.ts";
import type { SourceId } from "./types";

const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * Per source: from this age on, the panel's header carries the muted "updated 12 min ago" note (its numbers and colours
 * stay exactly as they are). Several times each source's cache window, so the note never shows in normal running:
 * marks, whales, the TAO candles and the chain snapshot are read every 10 minutes, the archive history, the sentiment
 * readings, the root metagraph and TAO's funding history every hour.
 * Since Dec 15, 2026 (the page regenerates every 10 minutes, not every minute) the oldest a number gets in normal
 * running is its data's age at render (up to its cache window: 10 minutes for the four above, an hour for the hourly
 * ones) plus the copy's age on screen (up to 10 minutes of revalidate, plus STALE_MARGIN_MS before the ask, the
 * REGEN_WAIT_MS it may wait and the render itself, about 11 minutes): about 21 minutes, or 71 for an hourly source.
 * So marks and whales go from 10 to 30 minutes (three missed 10 minute reads), the TAO candles and the chain snapshot
 * stay at 30 (their window doubled to 10 minutes, still three missed reads), and the hourly sources stay at 3 hours. A
 * source that really fails keeps its last entry with its own time, so its note still shows, 30 minutes or 3 hours
 * after its last good read. Panels that take the live endpoint's time for marks or the chain snapshot (PanelShell takes
 * the newer one) show no note while the live prices flow. Those with liveAge false (Supply and halving, Staking,
 * Emission share, Deregistration watch, Stake flow, TAO perp) and the whale panels follow the server's reads only:
 * about 21 minutes at worst in normal running, under their 30.
 */
export const AGE_NOTE_AFTER: Record<SourceId, number> = {
  marks: 30 * MIN,
  whales: 30 * MIN,
  tao: 30 * MIN,
  bittensor: 30 * MIN,
  bthist: 3 * HOUR,
  sentiment: 3 * HOUR,
  btroot: 3 * HOUR,
  // a new day block every 24 hours (Supply and Stake flow, hub-bt-net-day-v1): clearly old once one is 2 hours late
  btnet: 26 * HOUR,
  // TAO's hourly funding history (the TAO perp panel; read hourly)
  funding: 3 * HOUR,
};

/** "fresh", or "old": clearly old for its source (the header's age note). */
export type Freshness = "fresh" | "old";

export function freshnessState(source: SourceId, asOf: number, now: number): Freshness {
  const age = now - asOf;
  // A clock that runs behind the server's (asOf in the future) reads fresh, never a negative age.
  return age >= AGE_NOTE_AFTER[source] ? "old" : "fresh";
}

/**
 * The header's age note: "updated 22:52 UTC" in the server HTML and at hydration (`now` null: the same text on both,
 * and no shorter than the relative words that replace it), "updated 12 min ago" afterwards.
 */
export function ageNote(asOf: number, now: number | null): string {
  return `updated ${now === null ? utcClock(asOf) : ageText(asOf, now)}`;
}

/**
 * Hyperliquid's TAO mark is the Bittensor section's TAO/USD price while it is under this age at render; older, the
 * chain's own oracle is preferred when it has one, and Hyperliquid's last mark is used when it has none (a USD figure
 * from a known price, never n/a while one exists).
 */
export const MARK_PREFERRED_MS = 3 * MIN;

/**
 * The page's TAO/USD price for the Bittensor section: Hyperliquid's TAO mark while it is under MARK_PREFERRED_MS old at
 * render, else null when the chain's oracle has a price (taoUsdFor then takes the oracle), else Hyperliquid's last mark
 * at any age; null without a mark.
 */
export function pageTaoMark(mark: { px: number; asOf: number } | null, oracleUsd: number | null, renderedAt: number): number | null {
  if (!mark || !(mark.px > 0)) return null;
  if (renderedAt - mark.asOf < MARK_PREFERRED_MS) return mark.px;
  return oracleUsd !== null && oracleUsd > 0 ? null : mark.px;
}

// ---------- the page keeping itself current (HubClient)
// The hub is an ISR page (revalidate 600 since Dec 15, 2026; 60 before): the CDN answers from its copy and regenerates
// it in the background once the copy is over 10 minutes old. After a quiet spell the first visitor gets an old copy
// (Dec 7, 2026: x-vercel-cache STALE, age 137 s, twice in a row), so the browser asks again (router.refresh(): the same
// cached page's RSC payload, about 100 KB brotli) soon after load and keeps asking, a few seconds apart, until a copy
// rendered under RECENT_COPY_MS ago arrives. After that it asks about once every 10 minutes while the tab is visible:
// when its copy turns 10 minutes old (the CDN regenerates it then), never more than REFRESH_EVERY_MS after its last
// ask. Asking more often would only bring the same copy back (the CDN keeps it 10 minutes), so no path asks on a
// shorter rhythm while the copy on screen is current: the quick asks are only the few after a copy is due (MIN_GAP_MS
// apart, until RECENT_COPY_MS) and the catch-up on an old copy (RETRY_GAPS_MS, then REFRESH_EVERY_MS apart). Each ask
// is a HEAD request first (does the page answer, and is the CDN regenerating it?): when the CDN says STALE, it has just
// started a new copy (about 8 s, measured Dec 7, 2026), so the refresh waits REGEN_WAIT_MS and fetches that copy
// instead of the old one; when the HEAD's Age shows the CDN still holds the very copy on screen (sameCopy), nothing is
// downloaded and the page asks again later. Nothing is asked while the tab is hidden; a reader who comes back after the
// next ask was due gets one at once.
// Client state (sorts, toggles, open tables, scroll) survives every refresh.

/** While the tab is visible, the page asks for a newer copy about this long after its copy was rendered (the CDN's
 * revalidate, page.tsx: 600 s) plus STALE_MARGIN_MS, and at most that plus REGEN_WAIT_MS after its last ask. */
export const REFRESH_EVERY_MS = 600_000;
/**
 * The CDN regenerates a copy once it is older than revalidate (600 s), counted from when the copy was STORED, which is
 * the render's end: renderedAt is stamped at its start, and a render takes about 8 s on Vercel (13 s on next start,
 * Dec 7, 2026). Asking at renderedAt + 61 s (revalidate 60 then) found the copy still fresh, so the refresh downloaded
 * the same copy and a second one 15 s later brought the new one (about 1.7 times the traffic). Asking 15 s after the
 * revalidate finds it past: the HEAD starts the regeneration and the one refresh brings the new copy.
 */
export const STALE_MARGIN_MS = 15_000;
/** Never two asks closer than this, except while catching up on an old copy (RETRY_GAPS_MS). */
export const MIN_GAP_MS = 15_000;
/** A copy rendered longer ago than this when it loads is asked again FIRST_ASK_MS after load (past revalidate: the
 * CDN is regenerating it). */
export const OLD_COPY_MS = REFRESH_EVERY_MS;
export const FIRST_ASK_MS = 1_500;
/**
 * A copy rendered longer ago than this is still an old copy: the page keeps asking, RETRY_GAPS_MS apart. A minute past
 * revalidate, as it was at 60 s (120 s): the normal ask at REFRESH_EVERY_MS + STALE_MARGIN_MS and the MIN_GAP_MS asks
 * after it fit under it (at most three, 15 s apart), then the catch-up backs off.
 */
export const RECENT_COPY_MS = REFRESH_EVERY_MS + 60_000;
/** The gaps between asks while the copy is still old (the CDN regenerates it meanwhile), then REFRESH_EVERY_MS. */
export const RETRY_GAPS_MS = [3_000, 5_000, 10_000, 15_000, 20_000, 30_000] as const;
/** After a HEAD that found the CDN regenerating the page (STALE), the refresh waits this long for the new copy. */
export const REGEN_WAIT_MS = 10_000;

export type AskPlan = {
  /** The browser's time now and when the page loaded (ms). */
  now: number;
  loadedAt: number;
  /** The copy's render time, on the browser's clock (the server's renderedAt minus the clock skew). */
  renderedAt: number;
  /** When the page last asked for a newer copy (null: not yet). */
  lastAskAt: number | null;
  /** Asks so far made while the copy on screen was older than RECENT_COPY_MS (reset when a recent copy arrives). */
  retries: number;
};

/** How long (ms, 0 = now) until the page should ask for a newer copy, while the tab is visible. */
export function nextAskIn(p: AskPlan): number {
  const age = p.now - p.renderedAt;
  let at: number;
  if (p.lastAskAt === null) {
    // the first ask: soon after load for a copy that was already old then, else when the copy turns 10 minutes old
    // (at most 10 minutes after load, whatever the clocks say)
    at = p.loadedAt - p.renderedAt > OLD_COPY_MS ? p.loadedAt + FIRST_ASK_MS : Math.min(p.renderedAt + REFRESH_EVERY_MS + STALE_MARGIN_MS, p.loadedAt + REFRESH_EVERY_MS + STALE_MARGIN_MS);
  } else if (age > RECENT_COPY_MS) {
    const i = Math.max(0, p.retries - 1);
    at = p.lastAskAt + (i < RETRY_GAPS_MS.length ? RETRY_GAPS_MS[i] : REFRESH_EVERY_MS);
  } else {
    // when the copy turns 10 minutes old; the cap only guards a clock still off (a regular cycle is the 10 minutes,
    // plus the regeneration the last ask may have waited for, so it never asks for a copy the CDN has not yet replaced)
    at = Math.max(p.lastAskAt + MIN_GAP_MS, Math.min(p.renderedAt + REFRESH_EVERY_MS + STALE_MARGIN_MS, p.lastAskAt + REFRESH_EVERY_MS + STALE_MARGIN_MS + REGEN_WAIT_MS));
  }
  return Math.max(0, at - p.now);
}

/**
 * Whether an ask refreshes at once even while the CDN is regenerating the page (no REGEN_WAIT_MS): the first ask of a
 * copy that was already old at load, and every ask while the copy on screen is older than RECENT_COPY_MS.
 */
export function catchingUp(p: Pick<AskPlan, "now" | "loadedAt" | "renderedAt" | "lastAskAt">): boolean {
  return p.now - p.renderedAt > RECENT_COPY_MS || (p.lastAskAt === null && p.loadedAt - p.renderedAt > OLD_COPY_MS);
}

/**
 * The server's clock minus the browser's (ms), from a response's Date header (when the CDN cached it, 1 s resolution)
 * plus its Age header (seconds in the CDN since): renderedAt and every asOf are server times, so a browser clock that
 * runs minutes off would otherwise misjudge how old a copy is. null when the Date header does not parse.
 */
export function clockSkew(date: string | null, age: string | null, browserNow: number): number | null {
  const t = date ? Date.parse(date) : NaN;
  if (!Number.isFinite(t)) return null;
  const a = age !== null && /^\d+$/.test(age.trim()) ? Number(age.trim()) * 1000 : 0;
  return t + a - browserNow;
}

/** The CDN (x-vercel-cache) or Next's own cache (x-nextjs-cache, next start) answered from a copy it is regenerating. */
export function regenerating(vercelCache: string | null, nextCache: string | null): boolean {
  return /^STALE$/i.test((vercelCache ?? nextCache ?? "").trim());
}

/** Copies are at least revalidate (600 s) apart, so a CDN copy stored within this long of the render on screen is it. */
export const SAME_COPY_MS = 30_000;

/**
 * Whether the CDN still holds the copy on screen, from the HEAD's Age header (seconds since the CDN stored its copy;
 * the store follows the render by the render's own length, well under SAME_COPY_MS): then a refresh would download
 * the same copy again, so the page skips it and asks later. false without an Age header (next start sends none), so
 * the page refreshes as before.
 */
export function sameCopy(age: string | null, browserNow: number, renderedLocal: number): boolean {
  if (age === null || !/^\d+$/.test(age.trim())) return false;
  const storedAt = browserNow - Number(age.trim()) * 1000;
  return storedAt <= renderedLocal + SAME_COPY_MS;
}

/** How long after load an old copy has to be replaced before its panels' age notes show. */
export const CATCH_UP_MS = 60_000;

/**
 * Whether a panel shows its muted age note at `now`: its data is clearly old (AGE_NOTE_AFTER), and either it was
 * already clearly old when this copy was rendered (the source itself is behind) or the page has had CATCH_UP_MS since
 * load to fetch a newer copy (an old copy from the CDN is replaced within seconds, so its note would only flash).
 */
export function showAgeNote(source: SourceId, asOf: number, renderedAt: number, loadedAt: number, now: number): boolean {
  if (freshnessState(source, asOf, now) !== "old") return false;
  return freshnessState(source, asOf, renderedAt) === "old" || now - loadedAt >= CATCH_UP_MS;
}
