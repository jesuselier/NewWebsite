// Links on the hub that depend on where the page runs. On joinswarm.ai the pitch is /join (every Join Swarm button on
// the hub opens it at the top, where Swarm is explained; its own buttons then lead to the embedded Whop checkout further
// down, Jesus, December 3, 2026), and the legal pages are /terms, /privacy and /refunds
// (host rewrites in next.config.ts). Vercel preview deployments have no Swarm host, so there the pitch is /swarm and the
// legal pages are their files. The page is rendered on the server (at build and
// when it regenerates), where Vercel sets VERCEL_ENV, so the HTML is right without any client script.
// Pure: no run-time imports (the tests load it with Node's type stripping).

export const SOCIAL = {
  youtube: { href: "https://www.youtube.com/@jm_crypto", label: "JM Crypto on YouTube" },
  x: { href: "https://x.com/JesusMartinez", label: "@JesusMartinez on X" },
} as const;

export const CONTACT_EMAIL = "JMCrypto@wealthgardenent.com";

export type HubLinks = { join: string; terms: string; privacy: string; refunds: string };

export function hubLinks(env: string | undefined): HubLinks {
  if (env === "preview") {
    return {
      join: "/swarm",
      terms: "/swarm-site/terms.html",
      privacy: "/swarm-site/privacy.html",
      refunds: "/swarm-site/refunds.html",
    };
  }
  return { join: "/join", terms: "/terms", privacy: "/privacy", refunds: "/refunds" };
}

/**
 * The Join Swarm link with the hub page's own campaign and affiliate parameters (utm_* and ?a=), so a campaign or
 * affiliate link to the hub (joinswarm.ai/?a=...) still reaches Whop's checkout on the pitch, which reads them from its
 * own URL. HubClient applies it to every Join Swarm link (a[data-join]) after the page loads; the server HTML keeps the
 * plain link.
 * Only the keys checkout.js uses are carried, at most 20, and nothing changes when there are none.
 */
export function withCampaign(href: string, search: string): string {
  const keep = new URLSearchParams();
  let n = 0;
  new URLSearchParams(search).forEach((value, key) => {
    if (n < 20 && (key === "a" || /^utm_[a-z0-9_]{1,40}$/i.test(key))) {
      keep.append(key, value);
      n++;
    }
  });
  const query = keep.toString();
  if (!query) return href;
  const hash = href.indexOf("#");
  // the link's own query, if any, is replaced, so applying it twice changes nothing
  const path = (hash === -1 ? href : href.slice(0, hash)).split("?")[0];
  return `${path}?${query}${hash === -1 ? "" : href.slice(hash)}`;
}
