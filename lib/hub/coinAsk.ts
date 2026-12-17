// When the browser asks CoinGecko for the crypto Bubbles' coins, and what each answer does to what the panel shows
// (Dec 17, 2026 review fixes: the decisions were inside the store, pinned only by its source text). The store
// (app/(swarm)/swarm/hub/_components/coinStore.ts) holds one CoinAsk for the page and does the fetch; this module is
// the pure part: no fetch, no DOM, no clock (the time is passed in), no import. tests/hub-coingecko.test.mjs pins it.
//
// The states: "idle" (never asked), "wait" (the first answer is on its way: the figure keeps the tiles, as while the
// Bubbles code loads), "ok" (the coins), "down" (no answer could be used yet: an error, a 429, a timeout, a changed
// format; the field shows the perps as before). A failure after a good answer keeps the good one. Asking again never
// takes a field away: only "idle" becomes "wait".

export type CoinStatus = "idle" | "wait" | "ok" | "down";

/** The store's state: what is shown (`status`, `field`) and when to ask next (`answeredAt`, `fails`, `asking`). */
export type CoinAsk<F> = {
  status: CoinStatus;
  field: F | null;
  /** When the last answer, good or not, came (ms), null before the first. */
  answeredAt: number | null;
  /** Failures in a row since the last good answer. */
  fails: number;
  /** A request is on its way. */
  asking: boolean;
};

export const COIN_ASK_START: CoinAsk<never> = { status: "idle", field: null, answeredAt: null, fails: 0, asking: false };

/** A good answer is asked again after this long while Bubbles is shown (CoinGecko's list changes about once a minute). */
export const COIN_FRESH_MS = 120_000;
/**
 * The first failure with no coins yet is asked again after this long, once (a 429 from a shared address often clears
 * within a minute); later failures wait COIN_FRESH_MS.
 */
export const COIN_RETRY_MS = 30_000;
/** How often the store checks whether to ask, while Bubbles is shown. */
export const COIN_TICK_MS = 15_000;
/** A request (the answer's body included) that takes longer counts as a failure. */
export const COIN_TIMEOUT_MS = 10_000;

/** Whether to ask now: the page visible, nothing on its way, and never asked, or the last answer old enough. */
export function coinShouldAsk<F>(s: CoinAsk<F>, now: number, visible: boolean): boolean {
  if (!visible || s.asking) return false;
  if (s.answeredAt === null) return true;
  const wait = s.status === "down" && s.fails === 1 ? COIN_RETRY_MS : COIN_FRESH_MS;
  return now - s.answeredAt >= wait;
}

/** A request leaves: "idle" becomes "wait" (the tiles hold the place); the coins or the perps already shown stay. */
export function coinAsked<F>(s: CoinAsk<F>): CoinAsk<F> {
  return { ...s, status: s.status === "idle" ? "wait" : s.status, asking: true };
}

/** A good answer: its field is shown, from any state. */
export function coinAnswered<F>(field: F, now: number): CoinAsk<F> {
  return { status: "ok", field, answeredAt: now, fails: 0, asking: false };
}

/** No usable answer: the last good field stays ("ok"); with none, "down" (the perps). The clock is set either way. */
export function coinFailed<F>(s: CoinAsk<F>, now: number): CoinAsk<F> {
  return { status: s.field ? "ok" : "down", field: s.field, answeredAt: now, fails: s.fails + 1, asking: false };
}
