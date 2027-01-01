// What Swarm costs, in the CTA at the foot of the hub, under the front page's button and on the Affiliate page. Jesus,
// December 2, 2026: a CTA "that just has the slash 99 a month to 49 a month". January 1, 2027: "i just increased whop
// pricing, can u check and update the site to match all of hte new info on whop?" Whop's page then showed $139.98 struck,
// $69.99 a month and "Save 50%", and the site said the same for an evening, until he set it right: "its not 50% off base
// price is $99 so its more like 30%". So $99.99 is struck, and it is 30% off. (Who joined at $49.99 keeps it: the Terms.)
// Whop's own answer there, the same evening: "the price is going up to $99.99/month. Join at today's price and keep it as
// long as you stay subscribed." So $99.99 is what follows (REGULAR_COPY). It names no day: once Jesus does, the moment
// goes into SALE_END_UTC here, and every page, open tabs too, turns by itself. Its Join Swarm button goes straight to Whop (joinWhop.ts). The hub itself names no Whop link or plan
// (tests/hub-sale.test.mjs).
// One instant drives everything: the server's state at render (html[data-bf-ssr], for readers without JavaScript)
// and the first script in <head>, which sets html[data-bf] from the visitor's clock before first paint and flips it
// at the instant in an open tab. CSS shows one state and hides the other (app/(swarm)/swarm.css). No countdown.
// Pure: no run-time imports (the tests load it with Node's type stripping).

/** When the 30% off ends: year, month (0-based), day, hour in UTC. 2100 stands for "no end is set". */
export const SALE_END_UTC = [2100, 0, 1, 5] as const;
export const SALE_END_MS = Date.UTC(...SALE_END_UTC);
export const SALE_END_ISO = new Date(SALE_END_MS).toISOString();

export const SALE_COPY = {
  pill: "30% off",
  was: "$99.99/mo",
  now: "$69.99/mo",
  note: "30% off",
  button: "Join Swarm",
} as const;

export const REGULAR_COPY = {
  price: "$99.99/mo",
  button: "Join Swarm",
} as const;

export type SaleState = "sale" | "regular";

export function saleState(now: number): SaleState {
  return now < SALE_END_MS ? "sale" : "regular";
}

/**
 * The inline script for the top of <head>. It marks JavaScript as on (html[data-js], used by the sidebar button's
 * gold handoff), sets html[data-bf] now, re-checks when the tab comes back or the page is restored from the
 * back-forward cache, and flips at the instant in a tab left open (by a timer only when its delay is under
 * setTimeout's 2147483647 ms cap, about 24.8 days; a tab opened earlier flips on its next re-check). It never writes
 * anything but those two attributes.
 */
export function clockScript(): string {
  const [y, m, d, h] = SALE_END_UTC;
  return (
    `(function(){var d=document.documentElement,E=Date.UTC(${y},${m},${d},${h}),t;` +
    `function f(){var n=Date.now();d.dataset.bf=n<E?'sale':'regular';clearTimeout(t);` +
    `if(n<E&&E-n+20<2147483647)t=setTimeout(f,E-n+20)}` +
    `d.dataset.js='';f();document.addEventListener('visibilitychange',f);addEventListener('pageshow',f)})();`
  );
}
