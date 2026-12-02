import { SOCIAL, type HubLinks } from "@/lib/hub/links";
import { DISCLAIMER } from "./Footer";

export const SECTIONS = [
  { id: "pulse", n: "01", label: "Market pulse" },
  { id: "whales", n: "02", label: "Whale tracker" },
  { id: "bittensor", n: "03", label: "Bittensor hub" },
] as const;

function SectionLinks() {
  return (
    <ul className="nav-list">
      {SECTIONS.map((s) => (
        <li key={s.id}>
          <a className="nav-it" href={`#${s.id}`} data-spy={s.id}>
            <span className="nav-n" aria-hidden="true">
              {s.n}
            </span>
            <span className="nav-t">{s.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Socials() {
  return (
    <ul className="soc">
      {[SOCIAL.youtube, SOCIAL.x].map((s) => (
        <li key={s.href}>
          <a href={s.href} target="_blank" rel="noopener">
            {s.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * The sidebar at 1024px and wider, a sticky top bar with a Menu below that (one element, two layouts). Join Swarm goes
 * to the pitch (/join, or /swarm on previews) in the same tab: a plain link, since the pitch is a static page. It is
 * gold while the bottom CTA's gold button is off screen and turns to the outline style when that one shows
 * (HubClient sets html[data-cta]), so a view never has two gold buttons; without JavaScript it stays outline.
 */
export default function Sidebar({ links }: { links: HubLinks }) {
  return (
    <header className="side">
      <a className="side-logo" href="#top">
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <nav className="side-nav" aria-label="Hub sections">
        <SectionLinks />
      </nav>
      <a className="join-side" href={links.join}>
        Join Swarm
      </a>
      <button type="button" className="btn-out menu-btn" popoverTarget="hub-menu">
        Menu
      </button>
      <div className="side-soc">
        <Socials />
      </div>
      <p className="side-note">{DISCLAIMER}</p>
      <nav className="menu" id="hub-menu" popover="auto" aria-label="Hub sections">
        <SectionLinks />
        <Socials />
        <p className="menu-note">{DISCLAIMER}</p>
      </nav>
    </header>
  );
}
