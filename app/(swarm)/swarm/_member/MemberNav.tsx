import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import { XIcon, YouTubeIcon } from "../hub/_components/charts/Icons";
import TaoNow from "./TaoNow";
import "./nav.css";

/**
 * The members' pages down the left of every page from 1,024 px (Jesus, Dec 30, 2026: "make the other non terminal sections
 * better"): one menu and one name a page, where the hub had a list at its side, every other page a second row of tabs, and
 * the free pages neither. It is in the pages' own bar, which stands at the side for whoever is signed in (nav.css), so a page
 * starts right at the top; the Terminal keeps the bar over its tiles, which need the width. Under 1,280 px it is marks with
 * their names under them, as on a phone, where the bar at the foot has them (TabBar.tsx). Plain links; a server component.
 */
export default function MemberNav({ links, here }: { links: HubLinks; here: string }) {
  const mine = [
    { key: "terminal", label: "Terminal", href: links.terminal },
    { key: "hub", label: "Analytics", href: links.hub },
    { key: "portfolio", label: "Portfolio", href: links.portfolio },
    { key: "subnets", label: "Subnets", href: links.subnets },
    { key: "trending", label: "Trending", href: links.trending },
    { key: "whales", label: "Whale Watch", short: "Whales", href: links.whales },
    { key: "crypto", label: "Crypto", href: links.crypto },
    { key: "affiliate", label: "Affiliate", href: links.affiliate },
  ];
  const free = [
    { key: "price", label: "TAO Price", short: "Price", href: links.price },
    { key: "burns", label: "Burns", href: links.burns },
    { key: "gamma", label: "Gamma", href: links.gamma },
    { key: "venice", label: "Venice", href: links.venice },
    { key: "tierlist", label: "Tier List", href: links.tierlist },
  ];
  return (
    <div className="mn">
      {[mine, free].map((list, i) => (
        <nav key={i} className="mem-nav" aria-label={i ? "Free pages" : "Members' pages"}>
          {list.map((p) => (
            <a key={p.key} className={`mn-${p.key}`} href={p.href} aria-current={p.key === here ? "page" : undefined}>
              {p.short ? <><span className="mn-l">{p.label}</span><span className="mn-s">{p.short}</span></> : p.label}
              {p.key === "price" ? <TaoNow /> : null}
            </a>
          ))}
        </nav>
      ))}
      <div className="mn-end">
        {[{ ...SOCIAL.youtube, icon: <YouTubeIcon /> }, { ...SOCIAL.x, icon: <XIcon /> }].map((s) => (
          <a key={s.href} href={s.href} target="_blank" rel="noopener" aria-label={`${s.label} (opens in a new tab)`} title={s.label}>{s.icon}</a>
        ))}
        {/* a form, so no link can do it */}
        <form action={SIGN_OUT} method="post"><button type="submit">Sign out</button></form>
      </div>
    </div>
  );
}
