import type { HubLinks } from "@/lib/hub/links";

/**
 * The burns page's bar (Inferno's, the hub's top bar without the sidebar): the Swarm logo back to the hub, the flame
 * "Burns" page tag (wide screens), the outline "Back to the hub" ("Hub" on phones, an arrow before it) and Join Swarm,
 * gold only while the closing CTA's gold button is off screen (BurnsClient sets html[data-cta]) and outline without
 * JavaScript, the hub's own .join-side. The flame and the arrow are CSS (burns.css). A server component.
 */
export default function BurnsBar({ links }: { links: HubLinks }) {
  return (
    <header className="bb">
      <a className="bb-logo" href={links.hub}>
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <span className="bb-tag">Burns</span>
      <nav className="bb-r" aria-label="Swarm">
        <a className="btn-out bb-back" href={links.hub}>
          <span className="bb-l">Back to the hub</span>
          <span className="bb-s">Hub</span>
        </a>
        <a className="join-side bb-join" href={links.join} data-join="">
          Join Swarm
        </a>
      </nav>
    </header>
  );
}
