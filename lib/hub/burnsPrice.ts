// The burns page's TAO price (joinswarm.ai/burns, Dec 17, 2026): Hyperliquid's TAO mid from the hub's own price
// endpoint (lib/hub/live.ts: LIVE_PATH, its browser checker), the one dollar source the page has. The page asks it once
// it loads and again while it is open and visible (BurnsClient.tsx); every $ figure appears only once a price is in.
// Its own module so the burns page's files name no hub module by path (tests/hub-cadence.test.mjs reads their text).
//
// Pure: imports only lib/hub/live.ts, by its .ts path (the tests load it with Node's type stripping).

import { LIVE_PATH, parseLiveWire } from "./live.ts";

/** Our own endpoint (no other host): the CDN keeps each answer a few seconds and shares it with the hub's readers. */
export const PRICE_PATH = LIVE_PATH;

/** How long the page waits between two price reads while it is visible (ms). */
export const PRICE_EVERY_MS = 120_000;

/** TAO's mid on Hyperliquid (USD) and when it was read (ms), from the endpoint's JSON; null when it has none. */
export function taoPriceOf(raw: unknown): { px: number; t: number } | null {
  const d = parseLiveWire(raw);
  const px = d && d.hl ? d.hl.mids.get("TAO") : undefined;
  return d && d.hl && px !== undefined && Number.isFinite(px) && px > 0 ? { px, t: d.hl.t } : null;
}
