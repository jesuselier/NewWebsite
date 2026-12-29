import type { ReactNode } from "react";
import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import "./tabbar.css";

type TabKey = "price" | "burns" | "gamma" | "venice" | "subnets" | "tierlist" | "hub" | "terminal" | "whales" | "trending" | "portfolio" | "crypto";

/**
 * Under 1,024 px every Swarm page has the same bar at the foot of the screen (Jesus, Dec 28, 2026: "On mobile I should
 * have tabs segmented and more easily accessed"), as phone apps do: at most five places, which is Apple's own limit. A
 * visitor's are the free pages and More. A signed-in member's (html[data-in], app/(swarm)/layout.tsx) are the members'
 * five, what they hold first ("make it the first thing people see"), and the rest is behind the button at the top of the
 * page (MoreButton). It is only the look: proxy.ts opens the pages. The lists are native popovers, so all of it works
 * without JavaScript. A server component.
 */
export default function TabBar({ links, here }: { links: HubLinks; here: TabKey }) {
  const page = {
    price: { href: links.home, label: "Price" },
    burns: { href: links.burns, label: "Burns" },
    gamma: { href: links.gamma, label: "Gamma" },
    venice: { href: links.venice, label: "Venice" },
    subnets: { href: links.subnets, label: "Subnets" },
    hub: { href: links.hub, label: "Hub" },
    terminal: { href: links.terminal, label: "Terminal" },
    whales: { href: links.whales, label: "Whales" },
    trending: { href: links.trending, label: "Trending" },
    portfolio: { href: links.portfolio, label: "Portfolio" },
    crypto: { href: links.crypto, label: "Crypto" },
    tierlist: { href: links.tierlist, label: "Tier list" },
  } as const;
  return (
    <>
      {(
        [
          ["out", ["price", "burns", "gamma", "subnets"]],
          ["in", ["portfolio", "hub", "trending", "terminal", "whales"]],
        ] as const
      ).map(([who, keys]) => (
        <nav key={who} className={`tb tb-${who}`} aria-label="Swarm pages">
          {keys.map((k) => (
            <a key={k} className={`tb-${k}`} href={page[k].href} aria-current={k === here ? "page" : undefined}>
              {page[k].label}
            </a>
          ))}
          {who === "out" ? (
            <button type="button" className="tb-more" popoverTarget="tb-out" data-on={(keys as readonly TabKey[]).includes(here) ? undefined : ""}>
              More
            </button>
          ) : null}
        </nav>
      ))}
      <Sheet id="tb-out">
        <a className="tb-venice" href={links.venice}>
          Venice burns
        </a>
        <a className="tb-hub" href={links.hub}>
          Swarm hub
        </a>
        <a className="tb-tiers" href={links.tierlist}>
          Tier list
        </a>
        <a className="tb-quiz" href={links.smart}>
          Quiz
        </a>
        <a className="tb-join" href={links.join} data-join="">
          Join Swarm
        </a>
      </Sheet>
      <Sheet id="tb-in">
        <a className="tb-crypto" href={links.crypto}>
          Crypto
        </a>
        <a className="tb-subnets" href={links.subnets}>
          All subnets
        </a>
        <a className="tb-price" href={links.home}>
          TAO price
        </a>
        <a className="tb-burns" href={links.burns}>
          Burns
        </a>
        <a className="tb-gamma" href={links.gamma}>
          Gamma
        </a>
        <a className="tb-venice" href={links.venice}>
          Venice burns
        </a>
        <a className="tb-scores" href={`${links.subnets}/scores`}>
          Trade or hold
        </a>
        <p>Fun corner</p>
        <a className="tb-tiers" href={links.tierlist}>
          Tier list
        </a>
        <a className="tb-quiz" href={links.smart}>
          Quiz
        </a>
        {/* a form, so no link can do it */}
        <form action={SIGN_OUT} method="post">
          <button type="submit">Sign out</button>
        </form>
      </Sheet>
    </>
  );
}

/** A signed-in member's other pages, from the top of the page (every bar has one; tabbar.css shows it on phones only). */
export function MoreButton() {
  return (
    <button type="button" className="tb-menu" popoverTarget="tb-in">
      <span className="sr-only">More Swarm pages</span>
    </button>
  );
}

function Sheet({ id, children }: { id: string; children: ReactNode }) {
  return (
    <nav className="tb-sheet" id={id} popover="auto" aria-label="More Swarm pages">
      {children}
      <ul>
        {[SOCIAL.youtube, SOCIAL.x].map((s) => (
          <li key={s.href}>
            <a href={s.href} target="_blank" rel="noopener" aria-label={`${s.label} (opens in a new tab)`}>
              {s === SOCIAL.x ? "X" : "YouTube"}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
