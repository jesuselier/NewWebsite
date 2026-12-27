import { EXCHANGES_SECTION } from "@/lib/hub/exchanges";
import { SOCIAL, type HubLinks } from "@/lib/hub/links";
import { XIcon, YouTubeIcon } from "./charts/Icons";
import { DISCLAIMER } from "./Footer";
import QuickFind from "./QuickFind";

/** The sections in page order (the nav below, the footer's Sources and method groups). */
export const SECTIONS = [
  { id: "sentiment", label: "Market sentiment" },
  { id: "bittensor", label: "Bittensor" },
  { id: "attention", label: "The Attention Cycle" },
  EXCHANGES_SECTION,
] as const;

/** Trending subnets' own shortcut (Jesus, Dec 21, 2026: "trending subnets should be a shortcut on the left side"): a panel
 * of Market sentiment (SentimentSection.tsx), not a section, so its link follows that one's, in page order. */
const TRENDING = { id: "trending", label: "Trending subnets" } as const;

/** The nav's links, in page order (the scrollspy reads its targets from them). */
const NAV = [SECTIONS[0], TRENDING, ...SECTIONS.slice(1)];

function SectionLinks() {
  return (
    <ul className="nav-list">
      {NAV.map((s) => (
        <li key={s.id}>
          <a className="nav-it" href={`#${s.id}`} data-spy={s.id}>
            <span className="nav-t">{s.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * The social links as icons (each link carries its name for screen readers and as a tooltip), and the quiz (joinswarm.ai/smart)
 * beside them: a small link, not a row or a tile (Jesus, Dec 22, 2026: "on a smaller section, don't put it on the main sections").
 */
function Socials({ quiz }: { quiz: string }) {
  return (
    <ul className="soc">
      {[
        { ...SOCIAL.youtube, icon: <YouTubeIcon /> },
        { ...SOCIAL.x, icon: <XIcon /> },
      ].map((s) => (
        <li key={s.href}>
          <a className="soc-a" href={s.href} target="_blank" rel="noopener" aria-label={`${s.label} (opens in a new tab)`} title={s.label}>
            {s.icon}
          </a>
        </li>
      ))}
      <li>
        <a className="soc-q" href={quiz}>
          Quiz
        </a>
      </li>
    </ul>
  );
}

/**
 * The sidebar at 1024px and wider, a sticky top bar with a Menu below that (one element, two layouts). Join Swarm opens
 * the pitch at the top (/join, or /swarm on previews) in the same tab, so the reader sees what Swarm is before the
 * checkout further down that page (Jesus, December 3, 2026): a plain link, since the pitch is a static page. It is
 * gold while the bottom CTA's gold button is off screen and turns to the outline style when that one shows
 * (HubClient sets html[data-cta]), so a view never has two gold buttons; without JavaScript it stays outline.
 * The quick subnet search (QuickFind, Dec 16, 2026) follows the logo: a field under it in the sidebar, a search button
 * before Join Swarm in the top bar.
 * The burns page (Dec 17, 2026, joinswarm.ai/burns) is a page of its own, so its link is set apart from the section links:
 * a row under the search in the sidebar, a 44 px tile after the logo in the top bar (hub.css places it before the
 * search), and the first link in the Menu. Its flame and arrow are drawn by hub.css, a static file, so the hub's HTML
 * carries only the links' words: "Burns" on the tile, and in the Menu "Burn tracker" (Dec 18, 2026), the words people
 * search for the page.
 * The gamma page (Dec 21, 2026, joinswarm.ai/gamma) follows it the same way: a row in the sidebar, "Gamma tracker" in the
 * Menu and, since Dec 22, 2026, a tile beside Burns in the top bar (Jesus: "There should be a gamma tab next to burns on
 * the main swarm site"). Under 360 px, where a second tile does not fit, the Menu alone. The tier list (Dec 24, 2026,
 * joinswarm.ai/tierlist) is the third, its tile from 430 px and the Menu alone under that. The subnet pages (Dec 26, 2026,
 * joinswarm.ai/subnets) are the fourth: a row in the sidebar and in the Menu.
 */
export default function Sidebar({ links }: { links: HubLinks }) {
  return (
    <header className="side">
      <a className="side-logo" href="#top">
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <QuickFind />
      <a className="burns-side" href={links.burns}>
        Burns
      </a>
      <a className="burns-side gamma-side" href={links.gamma}>
        Gamma
      </a>
      <a className="burns-side tiers-side" href={links.tierlist}>
        Tier list
      </a>
      <a className="burns-side subs-side" href={links.subnets}>
        Subnets
      </a>
      <nav className="side-nav" aria-label="Hub sections">
        <SectionLinks />
      </nav>
      <a className="join-side" href={links.join} data-join="">
        Join Swarm
      </a>
      {/* under 520 px a three line icon (hub.css), its name still "Menu" */}
      <button type="button" className="btn-out menu-btn" popoverTarget="hub-menu">
        <span className="menu-t">Menu</span>
      </button>
      <div className="side-soc">
        <Socials quiz={links.smart} />
      </div>
      <p className="side-note">{DISCLAIMER}</p>
      <nav className="menu" id="hub-menu" popover="auto" aria-label="Hub sections">
        <a className="menu-burns" href={links.burns}>
          Burn tracker
        </a>
        <a className="menu-burns menu-gamma" href={links.gamma}>
          Gamma tracker
        </a>
        <a className="menu-burns menu-tiers" href={links.tierlist}>
          Tier list maker
        </a>
        <a className="menu-burns menu-subs" href={links.subnets}>
          All subnets
        </a>
        <SectionLinks />
        <Socials quiz={links.smart} />
      </nav>
    </header>
  );
}
