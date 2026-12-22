import "../page-tabs.css";
import type { HubLinks } from "@/lib/hub/links";

/**
 * Burns and Gamma side by side in the bar of both pages (Dec 22, 2026, Jesus: "on the burn site at the top where it says
 * burns it should say gamma next to it"), the open one underlined. Two plain links, so they work without JavaScript; the
 * marks are hub.css's own. The bar that holds them has the class pt-bar and its logo first (page-tabs.css fits it to a
 * phone). A server component.
 */
export default function PageTabs({ links, here }: { links: HubLinks; here: "burns" | "gamma" }) {
  return (
    <nav className="pt" aria-label="Burns and gamma">
      <a className="pt-burns" href={links.burns} aria-current={here === "burns" ? "page" : undefined}>
        Burns
      </a>
      <a className="pt-gamma" href={links.gamma} aria-current={here === "gamma" ? "page" : undefined}>
        Gamma
      </a>
    </nav>
  );
}
