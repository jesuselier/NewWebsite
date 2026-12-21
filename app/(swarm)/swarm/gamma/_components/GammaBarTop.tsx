import type { HubLinks } from "@/lib/hub/links";

/**
 * The gamma page's bar, as the burns page's: the Swarm logo back to the hub, the page's name on wide screens, the
 * outline "Back to the hub" ("Hub" on phones) and Join Swarm, gold only while the closing CTA's gold button is off
 * screen (GammaPageLife sets html[data-cta]) and outline without JavaScript. A server component.
 */
export default function GammaBarTop({ links, name = "Gamma" }: { links: HubLinks; name?: string }) {
  return (
    <header className="ga-bar">
      <a className="ga-logo" href={links.hub}>
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <span className="ga-tag">{name}</span>
      <nav className="ga-r" aria-label="Swarm">
        <a className="btn-out ga-back" href={links.hub}>
          <span className="ga-l">Back to the hub</span>
          <span className="ga-s">Hub</span>
        </a>
        <a className="join-side ga-join" href={links.join} data-join="">
          Join Swarm
        </a>
      </nav>
    </header>
  );
}
