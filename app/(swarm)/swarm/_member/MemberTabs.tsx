import type { HubLinks } from "@/lib/hub/links";

/** The members' pages side by side (Dec 28, 2026). A server component of plain links. */
export default function MemberTabs({ links, here }: { links: HubLinks; here: "portfolio" | "hub" | "trending" | "terminal" | "whales" | "scores" | "crypto" }) {
  const tabs = [
    { key: "portfolio", label: "Portfolio", href: links.portfolio },
    { key: "hub", label: "Hub", href: links.hub },
    { key: "trending", label: "Trending", href: links.trending },
    { key: "terminal", label: "Terminal", href: links.terminal },
    { key: "whales", label: "Whale watch", href: links.whales },
    { key: "crypto", label: "Crypto", href: links.crypto },
    { key: "scores", label: "Scores", href: `${links.subnets}/scores` },
  ] as const;
  return (
    <nav className="sn-tabs mb-tabs" aria-label="Members' pages">
      {tabs.map((t) => <a key={t.key} href={t.href} aria-current={t.key === here ? "page" : undefined}>{t.label}</a>)}
    </nav>
  );
}
