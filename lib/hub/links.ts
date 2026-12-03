// Links on the hub that depend on where the page runs. On joinswarm.ai the pitch is /join and the legal pages are
// /terms, /privacy and /refunds (host rewrites in next.config.ts). Vercel preview deployments have no Swarm host, so
// there the pitch is /swarm and the legal pages are their files. The page is rendered on the server (at build and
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
