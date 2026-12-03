// The Year End Sale CTA at the bottom of the hub. Jesus, December 2, 2026: a Black Friday CTA "that just has the slash 99
// a month to 49 a month"; December 3: "were gonna extend the black friday sale as more of a year end sale so december
// 31st itll end". $99/mo struck, $49.99/mo on Whop's early bird plan "through Dec 31"; from Fri Jan 1, 2027, 12:00 AM ET
// (2027-01-01T05:00:00Z) Swarm Monthly at $99/mo. Launch day (Dec 4) changes nothing here: the hub's words never mention
// the waitlist, and the link is the same plan before and after it. It flips at the same instant as the pitch page's
// ENDED state (tests/hub-sale.test.mjs checks both).
// One instant drives everything: the server's state at render (html[data-bf-ssr], for readers without JavaScript)
// and the first script in <head>, which sets html[data-bf] from the visitor's clock before first paint and flips it
// at the instant in an open tab. CSS shows one state and hides the other (app/(swarm)/swarm.css). No countdown.
// Pure: no run-time imports (the tests load it with Node's type stripping).

/** Year, month (0-based), day, hour in UTC: Fri Jan 1, 2027, 05:00 UTC = 12:00 AM Eastern (EST, UTC-5). */
export const SALE_END_UTC = [2027, 0, 1, 5] as const;
export const SALE_END_MS = Date.UTC(...SALE_END_UTC);
export const SALE_END_ISO = new Date(SALE_END_MS).toISOString();

/** Whop's early bird plan (plan_s0q2KX44Mir3X, $49.99 every 30 days). Members who join at $49.99 keep it while subscribed. */
export const EARLY_BIRD_URL = "https://whop.com/swarmai/earlybirdvip/";
/** "Swarm Monthly", $99 every 30 days. Hidden on Whop until Jesus makes it visible on Jan 1, 2027, 12:00 AM ET. */
export const MONTHLY_URL = "https://whop.com/swarmai/swarm-monthly/";

export const SALE_COPY = {
  pill: "Year End Sale",
  was: "$99/mo",
  now: "$49.99/mo",
  note: "through Dec 31",
  button: "Join Swarm",
} as const;

export const REGULAR_COPY = {
  price: "$99/mo",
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
