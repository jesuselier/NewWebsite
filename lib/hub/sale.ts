// The Black Friday CTA at the bottom of the hub (Jesus, December 2, 2026): $99/mo struck, $49.99/mo on Whop's early bird
// plan "until launch day, Dec 4"; from Dec 4, 12:00 AM ET (2026-12-04T05:00:00Z) Swarm Monthly at $99/mo.
// One instant drives everything: the server's state at render (html[data-bf-ssr], for readers without JavaScript)
// and the first script in <head>, which sets html[data-bf] from the visitor's clock before first paint and flips it
// at the instant in an open tab. CSS shows one state and hides the other (app/(swarm)/swarm.css). No countdown.
// Pure: no run-time imports (the tests load it with Node's type stripping).

/** Year, month (0-based), day, hour in UTC: Fri Dec 4, 2026, 05:00 UTC = 12:00 AM Eastern (EST, UTC-5). */
export const SALE_END_UTC = [2026, 11, 4, 5] as const;
export const SALE_END_MS = Date.UTC(...SALE_END_UTC);
export const SALE_END_ISO = new Date(SALE_END_MS).toISOString();

/** Whop's early bird plan (plan_s0q2KX44Mir3X, $49.99 every 30 days). Members who join at $49.99 keep it while subscribed. */
export const EARLY_BIRD_URL = "https://whop.com/swarmai/earlybirdvip/";
/** "Swarm Monthly", $99 every 30 days. Hidden on Whop until Jesus makes it visible at launch. */
export const MONTHLY_URL = "https://whop.com/swarmai/swarm-monthly/";

export const SALE_COPY = {
  pill: "Black Friday",
  was: "$99/mo",
  now: "$49.99/mo",
  note: "until launch day, Dec 4",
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
 * back-forward cache, and flips at the instant in a tab left open. It never writes anything but those two attributes.
 */
export function clockScript(): string {
  const [y, m, d, h] = SALE_END_UTC;
  return (
    `(function(){var d=document.documentElement,E=Date.UTC(${y},${m},${d},${h}),t;` +
    `function f(){var n=Date.now();d.dataset.bf=n<E?'sale':'regular';clearTimeout(t);` +
    `if(n<E&&E-n<2147483647)t=setTimeout(f,E-n+20)}` +
    `d.dataset.js='';f();document.addEventListener('visibilitychange',f);addEventListener('pageshow',f)})();`
  );
}
