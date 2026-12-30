// Links on the hub that depend on where the page runs. Every Join Swarm button goes straight to Whop, through JOIN (Jesus,
// Dec 30, 2026; joinWhop.ts). The pitch page stays at joinswarm.ai/join for those who are sent there, and the legal pages
// are /terms, /privacy and /refunds (host rewrites in next.config.ts). Vercel preview deployments have no Swarm host, so
// there the legal pages are their files. The page is rendered on the server (at build and
// when it regenerates), where Vercel sets VERCEL_ENV, so the HTML is right without any client script.
// Pure: no run-time imports (the tests load it with Node's type stripping).

export const SOCIAL = {
  youtube: { href: "https://www.youtube.com/@jm_crypto", label: "JM Crypto on YouTube" },
  x: { href: "https://x.com/JesusMartinez", label: "@JesusMartinez on X" },
} as const;

/** Where "Join Swarm" goes: on to Swarm's page on Whop (api/join/route.ts), the same address everywhere. */
export const JOIN = "/swarm/api/join";

export const CONTACT_EMAIL = "JMCrypto@wealthgardenent.com";

/**
 * `hub`, `burns` (Dec 17, 2026), `gamma` (Dec 21), `venice` (Venice AI's token burns, Dec 28), `smart` (the quiz, Dec 22), `tierlist` (Dec 24) and `subnets` (Dec 26):
 * the hub and its pages link to each other. `home` is the front page, which says what Swarm is (Dec 30, 2026: "Ultimate
 * Bittensor Trading Terminal / something like that for base site"), `price` the free price page, the front page from Dec 28
 * to 30 and at /bittensor since ("putting the price one on a side tab joinswarm.ai/bittensor"), and `hub` the members' hub
 * (Jesus: "just have the page be a general Bittensor price watch ... and the rest of the info gated into the swarm
 * subscription"); `whales`, `terminal`, `trending`, `portfolio`, `crypto` (the main coins, Dec 29) and `affiliate` (Dec 30) are the members' too; `welcome` is where a new buyer gets into the Discord (Dec 30, claim.ts). On joinswarm.ai they are /, /hub, /burns, /gamma, /venice, /smart, /tierlist and /subnets (host rewrites in next.config.ts), on previews their files' paths.
 */
export type HubLinks = { join: string; terms: string; privacy: string; refunds: string; home: string; price: string; hub: string; burns: string; gamma: string; venice: string; smart: string; tierlist: string; subnets: string; whales: string; terminal: string; trending: string; portfolio: string; crypto: string; affiliate: string; welcome: string };

export function hubLinks(env: string | undefined): HubLinks {
  if (env === "preview") {
    return {
      join: JOIN,
      terms: "/swarm-site/terms.html",
      privacy: "/swarm-site/privacy.html",
      refunds: "/swarm-site/refunds.html",
      home: "/swarm/front",
      price: "/swarm/price",
      hub: "/swarm/hub",
      burns: "/swarm/burns",
      gamma: "/swarm/gamma",
      venice: "/swarm/venice",
      smart: "/swarm/smart",
      tierlist: "/swarm/tierlist",
      subnets: "/swarm/subnets",
      whales: "/swarm/whales",
      terminal: "/swarm/terminal",
      trending: "/swarm/trending",
      portfolio: "/swarm/portfolio",
      crypto: "/swarm/crypto",
      affiliate: "/swarm/affiliate",
      welcome: "/swarm/welcome",
    };
  }
  return { join: JOIN, terms: "/terms", privacy: "/privacy", refunds: "/refunds", home: "/", price: "/bittensor", hub: "/hub", burns: "/burns", gamma: "/gamma", venice: "/venice", smart: "/smart", tierlist: "/tierlist", subnets: "/subnets", whales: "/whales", terminal: "/terminal", trending: "/trending", portfolio: "/portfolio", crypto: "/crypto", affiliate: "/affiliate", welcome: "/welcome" };
}

/** The Terminal's address, for what is given the subnet pages' (`subnets` of the same links): the two stand side by side on every host. */
export const terminalBeside = (subnets: string): string => subnets.replace(/subnets$/, "terminal");

/** Where "Sign in with Whop" starts, and the page it comes back to (lib/member). */
export const signInHref = (to: string): string => `/swarm/api/member/in?to=${encodeURIComponent(to)}`;
export const SIGN_OUT = "/swarm/api/member/out";

/**
 * The Join Swarm link with the hub page's own campaign and affiliate parameters (utm_* and ?a=), so a campaign or
 * affiliate link to the hub (joinswarm.ai/?a=...) still reaches Whop, through JOIN. HubClient applies it to every Join Swarm link (a[data-join]) after the page loads; the server HTML keeps the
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
