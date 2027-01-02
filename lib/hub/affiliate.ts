// Affiliate (joinswarm.ai/affiliate, for members; Jesus, Dec 30, 2026: "its 30% recurring revenue, have it build the tab").
// A member's own link is the front page with ?a= and their Whop username (until Jan 1, 2027 /join, which still leads
// there), and the Join button hands it to Whop (_member/joinLinks.ts, joinWhop.ts). Whop counts the sale and pays the commission; the rate itself is set in Whop
// (Marketing, Affiliates), so REFER_PERCENT must say what is set there (one member's own share: lib/member/rates.ts). The prices are the site's own (sale.ts).
// Pure: only other pure hub modules (the tests load it with Node's type stripping).
import { REGULAR_COPY, SALE_COPY, type SaleState } from "./sale.ts";

export const REFER_PERCENT = 30;
/** The example: so many people joined with the link. */
export const PEOPLE = [1, 5, 10] as const;
/** Where Whop shows what someone earned, and pays it out (docs.whop.com, "Be an Affiliate"). */
export const WHOP_BALANCE = "https://whop.com/@me/settings/balance/";

/** A Whop username as Whop's links take it, from what someone typed ("@name", spaces round it), or null. */
export function whopName(typed: string | null | undefined): string | null {
  const v = (typed ?? "").trim().replace(/^@/, "");
  return /^[\w.-]{1,64}$/.test(v) ? v : null;
}

/** The link to share: `page` is the front page's whole address. */
export const referLink = (page: string, name: string): string => `${page}?a=${encodeURIComponent(name)}`;

/** Swarm's price in cents, as the site shows it. */
export const priceCents = (state: SaleState): number => Math.round(Number(/\$([\d.]+)/.exec(state === "sale" ? SALE_COPY.now : REGULAR_COPY.price)![1]) * 100);

/** What `people` who joined with the link bring in a month, in dollars and cents. */
export const earnedIn = (state: SaleState, people: number, percent: number = REFER_PERCENT): string => `$${(Math.round((priceCents(state) * people * percent) / 100) / 100).toFixed(2)}`;
