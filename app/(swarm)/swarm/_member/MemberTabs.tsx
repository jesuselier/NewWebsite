import type { HubLinks } from "@/lib/hub/links";

/**
 * The members' pages side by side (Dec 28, 2026). The Terminal has its own tab at the top of every page (PageTabs.tsx), so it
 * is not here once more; on the Terminal itself these stand in the bar, where it comes first and Affiliate has no room (Dec 30, 2026). A server
 * component of plain links.
 */
export default function MemberTabs({ links, here }: { links: HubLinks; here: "portfolio" | "hub" | "trending" | "terminal" | "whales" | "scores" | "crypto" | "affiliate" }) {
  const tabs = [
    { key: "portfolio", label: "Portfolio", href: links.portfolio },
    { key: "hub", label: "Hub", href: links.hub },
    { key: "trending", label: "Trending", href: links.trending },
    { key: "whales", label: "Whale Watch", href: links.whales },
    { key: "crypto", label: "Crypto", href: links.crypto },
    { key: "scores", label: "Scores", href: `${links.subnets}/scores` },
    { key: "affiliate", label: "Affiliate", href: links.affiliate },
  ] as const;
  return (
    <nav className="sn-tabs mb-tabs" aria-label="Members' pages">
      {here === "terminal" ? <a className="pt-term" href={links.terminal} aria-current="page">Terminal</a> : null}
      {tabs.filter((t) => here !== "terminal" || t.key !== "affiliate").map((t) => <a key={t.key} href={t.href} aria-current={t.key === here ? "page" : undefined}>{t.label}</a>)}
    </nav>
  );
}
