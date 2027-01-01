import { withCampaign } from "@/lib/hub/links";

/** The code this visit came with, kept for its other pages; gone with the tab. checkout.js (/join) reads and writes the same. */
const KEY = "swarm-from";

/**
 * The affiliate's or the campaign's code on every "Join Swarm" of the page (lib/hub/links.ts withCampaign), on to Whop:
 * the address's own, or the one the visit came with (Jan 1, 2027: it was the address's only, and one click inside the
 * site lost the affiliate their sale).
 */
export function carryCampaign(): void {
  let from = withCampaign("", location.search);
  try {
    if (from) sessionStorage.setItem(KEY, from);
    else from = sessionStorage.getItem(KEY) ?? "";
  } catch {
    // a browser that keeps nothing: the address's own
  }
  if (!from) return;
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-join]")) {
    const href = a.getAttribute("href") || "";
    if (href.startsWith("/")) a.setAttribute("href", withCampaign(href, from));
  }
}
