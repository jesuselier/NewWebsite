import type { ReactNode } from "react";
import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import "./tabbar.css";

type TabKey = "home" | "price" | "burns" | "gamma" | "venice" | "subnets" | "tierlist" | "hub" | "terminal" | "whales" | "trending" | "portfolio" | "crypto" | "affiliate" | "welcome" | "none";

/**
 * Under 1,024 px every Swarm page has the same bar at the foot of the screen (Jesus, Dec 28, 2026: "On mobile I should
 * have tabs segmented and more easily accessed"), as phone apps do: at most five places, which is Apple's own limit. The
 * Terminal is in the middle and filled in, for visitors too, since it is what a subscription is for (Jesus, Dec 30, 2026).
 * Round it a visitor has the free pages, a signed-in member (html[data-in], app/(swarm)/layout.tsx) the members' own, what
 * they hold first ("make it the first thing people see"). The rest is behind the button at the top of the page (MoreButton). It is only the look: proxy.ts opens the pages. The lists are native popovers, so all of it works
 * without JavaScript. A server component.
 */
export default function TabBar({ links, here }: { links: HubLinks; here: TabKey }) {
  const page = {
    price: { href: links.price, label: "Price" },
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
    tierlist: { href: links.tierlist, label: "Tier List" },
  } as const;
  return (
    <>
      {(
        [
          ["out", ["price", "burns", "terminal", "gamma", "subnets"]],
          ["in", ["portfolio", "hub", "terminal", "trending", "whales"]],
        ] as const
      ).map(([who, keys]) => (
        <nav key={who} className={`tb tb-${who}`} aria-label="Swarm pages">
          {keys.map((k) => (
            <a key={k} className={`tb-${k}`} href={page[k].href} aria-current={k === here ? "page" : undefined}>
              {page[k].label}
            </a>
          ))}
        </nav>
      ))}
      <Sheet id="tb-out">
        <a className="tb-venice" href={links.venice}>
          Venice Burns
        </a>
        <a className="tb-hub" href={links.hub}>
          Swarm Hub
        </a>
        <a className="tb-tiers" href={links.tierlist}>
          Tier List
        </a>
        <a className="tb-quiz" href={links.smart}>
          Quiz
        </a>
        <a className="tb-claim" href={links.welcome}>
          Claim access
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
        <a className="tb-price" href={links.price}>
          TAO Price
        </a>
        <a className="tb-burns" href={links.burns}>
          Burns
        </a>
        <a className="tb-gamma" href={links.gamma}>
          Gamma
        </a>
        <a className="tb-venice" href={links.venice}>
          Venice Burns
        </a>
        <a className="tb-scores" href={`${links.subnets}/scores`}>
          Trade or Hold
        </a>
        <a className="tb-affiliate" href={links.affiliate}>
          Affiliate
        </a>
        <a className="tb-claim" href={links.welcome}>
          Claim access
        </a>
        <p>Fun Corner</p>
        <a className="tb-tiers" href={links.tierlist}>
          Tier List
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

/** In a page's bar, for a visitor: the way in for whoever has paid (Dec 30, 2026). Shorter where the bar is (page-tabs.css). */
export function ClaimLink({ links }: { links: HubLinks }) {
  return (
    <a className="ga-claim" href={links.welcome}>
      <span className="ga-claim-l">Member? Claim your access</span>
      <span className="ga-claim-s">Claim access</span>
    </a>
  );
}

/** The other pages, from the top of the page (every bar has one; tabbar.css shows a visitor's or a member's, on phones only). */
export function MoreButton() {
  return (["out", "in"] as const).map((who) => (
    <button key={who} type="button" className={`tb-menu tb-menu-${who}`} popoverTarget={`tb-${who}`}>
      <span className="sr-only">More Swarm pages</span>
    </button>
  ));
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
