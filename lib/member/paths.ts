// Swarm members only (Dec 28, 2026): which addresses have a member version, and which a sign-in may come back to.
// Pure. The free page and the member page share one address: proxy.ts shows a member the second one.

/** What the subnet pages' addresses end in: a subnet ("64-chutes"), two of them ("51-vs-64"), or "scores" (next.config.ts has the same). */
const SLUG = "(?:scores|[1-9][0-9]{0,4}(?:-[a-z0-9-]*)?)";
/** joinswarm.ai's addresses, and the same pages on a preview under /swarm. */
const GATED = new RegExp(`^(?:/swarm)?/(hub|whales|terminal|trending|portfolio|crypto|affiliate|subnets(?:/${SLUG})?)$`);
const OPEN = new RegExp("^(?:/|(?:/swarm)?/(?:price|burns|gamma|venice|smart|tierlist))$");

/** The member version's own address for a page's address, or null for a page that has none. */
export function memberPath(pathname: string, pass: string): string | null {
  const m = GATED.exec(pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname);
  return m && `/swarm/m/${pass}/${m[1]}`;
}

/** Where a sign-in goes back to: one of our own pages, else `home` (never another site). */
export function backTo(to: string | null | undefined, home: string): string {
  return to && to.length < 200 && (GATED.test(to) || OPEN.test(to)) ? to : home;
}
