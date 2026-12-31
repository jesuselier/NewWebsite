import type { HubLinks } from "@/lib/hub/links";

/**
 * The members' other pages side by side (Dec 28, 2026), in the Terminal's bar since Dec 30, 2026: its tiles need the width
 * that the menu at the side takes on every other page (MemberNav.tsx, the same names). The Terminal's own two sides stand
 * before them (terminal/_components/DeskSwitch.tsx). A server component of plain links.
 */
export default function MemberTabs({ links }: { links: HubLinks }) {
  const tabs = [
    { key: "portfolio", label: "Portfolio", href: links.portfolio },
    { key: "subnets", label: "Subnets", href: links.subnets },
    { key: "trending", label: "Trending", href: links.trending },
    { key: "whales", label: "Whale Watch", href: links.whales },
    { key: "crypto", label: "Crypto", href: links.crypto },
    { key: "affiliate", label: "Affiliate", href: links.affiliate },
  ] as const;
  return (
    <nav className="sn-tabs mb-tabs" aria-label="Members' pages">
      {tabs.map((t) => <a key={t.key} href={t.href}>{t.label}</a>)}
    </nav>
  );
}
