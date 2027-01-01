// Where every "Join Swarm" button goes (Jesus, Dec 30, 2026: "the join swarm button should just take them straight to the
// whop"; until then it opened the pitch page, /join). The buttons link our own address (links.ts, api/join/route.ts),
// which sends people on to Swarm's page on Whop: the one with the sale (its address still says early bird), Swarm Monthly from the same instant
// the prices on our pages change (sale.ts), once that page can take buyers (MONTHLY_OPEN). So no page names a Whop link, and none can hold on to the old one.
// Whoever sent them comes along: ?a= (Whop's own affiliate code) and utm_*, by the rules of the checkout on /join
// (public/swarm-site/checkout.js).
// Pure: only other pure hub modules (the tests load it with Node's type stripping).
import { withCampaign } from "./links.ts";
import { SALE_END_MS, saleState } from "./sale.ts";

export const WHOP_PAGE = { sale: "https://whop.com/swarmai/earlybirdvip/", regular: "https://whop.com/swarmai/swarm-monthly/" } as const;

/**
 * Swarm Monthly's page on Whop had no price and no button (seen Dec 30 and 31, 2026): whoever came there could not join. So
 * the buttons stay on the sale's page past the end of the sale until it does (Jesus, Dec 31: "Yes do that"). Then
 * this turns true, and so does the one in scripts/build-swarm-site.mjs, for the link on /join (tests/hub-sale.test.mjs).
 */
export const MONTHLY_OPEN: boolean = false;

const NAME = /^[\w.-]{1,64}$/;
const VALUE = /^[\p{L}\p{N} ._~:/+@%,&()!?=-]{1,200}$/u;
/** What came with the click, without anything Whop could not use. */
function clean(search: string): string {
  const keep = new URLSearchParams();
  new URLSearchParams(search).forEach((value, key) => {
    const v = value.trim();
    if ((key === "a" ? NAME : VALUE).test(v)) keep.append(key, v);
  });
  return keep.toString();
}

export const joinAt = (now: number, search: string): string => withCampaign(WHOP_PAGE[MONTHLY_OPEN ? saleState(now) : "sale"], clean(search));

/** How many seconds the CDN may keep the answer: an hour, and never past the instant the price changes. */
export const joinKeep = (now: number): number => (now < SALE_END_MS ? Math.min(3600, Math.floor((SALE_END_MS - now) / 1000)) : 3600);
