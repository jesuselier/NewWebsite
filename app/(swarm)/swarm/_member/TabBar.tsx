import type { ReactNode } from "react";
import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import "./tabbar.css";

type TabKey = "price" | "burns" | "gamma" | "subnets" | "tierlist" | "hub" | "terminal" | "whales" | "trending";

/**
 * Under 1,024 px every Swarm page has the same bar at the foot of the screen (Jesus, Dec 28, 2026: "On mobile I should
 * have tabs segmented and more easily accessed"), as phone apps do: the four pages people go to most and More for the
 * rest. A signed-in member's four are the members' pages (html[data-in], app/(swarm)/layout.tsx); it is only the look,
 * proxy.ts opens them. More is a native popover, so all of it works without JavaScript. A server component.
 */
export default function TabBar({ links, here }: { links: HubLinks; here: TabKey }) {
  const page = {
    price: { href: links.home, label: "Price" },
    burns: { href: links.burns, label: "Burns" },
    gamma: { href: links.gamma, label: "Gamma" },
    subnets: { href: links.subnets, label: "Subnets" },
    hub: { href: links.hub, label: "Hub" },
    terminal: { href: links.terminal, label: "Terminal" },
    whales: { href: links.whales, label: "Whales" },
    trending: { href: links.trending, label: "Trending" },
    tierlist: { href: links.tierlist, label: "Tier list" },
  } as const;
  return (
    <>
      {(
        [
          ["out", ["price", "burns", "gamma", "subnets"]],
          ["in", ["hub", "trending", "terminal", "whales"]],
        ] as const
      ).map(([who, keys]) => (
        <nav key={who} className={`tb tb-${who}`} aria-label="Swarm pages">
          {keys.map((k) => (
            <a key={k} className={`tb-${k}`} href={page[k].href} aria-current={k === here ? "page" : undefined}>
              {page[k].label}
            </a>
          ))}
          <button type="button" className="tb-more" popoverTarget={`tb-${who}`} data-on={(keys as readonly TabKey[]).includes(here) ? undefined : ""}>
            More
          </button>
        </nav>
      ))}
      <Sheet id="tb-out">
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
