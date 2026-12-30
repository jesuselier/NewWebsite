import "../page-tabs.css";
import type { HubLinks } from "@/lib/hub/links";

export type SwarmTab = "home" | "price" | "burns" | "gamma" | "venice" | "tierlist" | "subnets";

/**
 * Burns and Gamma side by side in the bar of both pages (Dec 22, 2026, Jesus: "on the burn site at the top where it says
 * burns it should say gamma next to it"), the open one underlined. Two plain links, so they work without JavaScript; the
 * marks are hub.css's own. The bar that holds them has the class pt-bar and its logo first (page-tabs.css fits it to a
 * phone). Subnets is before the tier list (Jesus, Dec 28, 2026: "subnets should be before tier list section on the top section"). The price page is the first since Dec 28; under 768 px, where five do not fit, the logo is its link. Venice is Venice AI's token burns (Dec 28, 2026).
 * The Terminal is what a subscription is for, so it is the first of them on every page, filled in (Jesus, Dec 30, 2026:
 * "Terminal should have a special tab on the top side of the page so people know the terminal is the main feature for the
 * subscription"). A server component.
 */
export default function PageTabs({ links, here }: { links: HubLinks; here: SwarmTab | "hub" | "whales" | "terminal" | "trending" | "portfolio" | "crypto" | "affiliate" | "welcome" | "none" }) {
  return (
    <nav className="pt" aria-label="Swarm pages">
      <a className="pt-term" href={links.terminal} aria-current={here === "terminal" ? "page" : undefined}>
        Terminal
      </a>
      <a className="pt-price" href={links.price} aria-current={here === "price" ? "page" : undefined}>
        Price
      </a>
      <a className="pt-burns" href={links.burns} aria-current={here === "burns" ? "page" : undefined}>
        Burns
      </a>
      <a className="pt-gamma" href={links.gamma} aria-current={here === "gamma" ? "page" : undefined}>
        Gamma
      </a>
      <a className="pt-venice" href={links.venice} aria-current={here === "venice" ? "page" : undefined}>
        Venice
      </a>
      <a className="pt-subs" href={links.subnets} aria-current={here === "subnets" ? "page" : undefined}>
        Subnets
      </a>
      <a className="pt-tiers" href={links.tierlist} aria-current={here === "tierlist" ? "page" : undefined}>
        Tier List
      </a>
    </nav>
  );
}
