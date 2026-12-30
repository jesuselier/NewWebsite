import type { HubLinks } from "@/lib/hub/links";
import PageTabs from "../../hub/_components/PageTabs";
import Finder from "../../subnets/_components/Finder";
import TabBar, { ClaimLink, MoreButton } from "../../_member/TabBar";
import "../../_member/member.css";

/**
 * The burns page's bar (Inferno's, the hub's top bar without the sidebar): the Swarm logo to the price page, Burns and
 * Gamma side by side (PageTabs, Dec 22, 2026), the outline "Swarm hub" (with a lock until a member signs in, Dec 28, 2026) and Join Swarm,
 * gold only while the closing CTA's gold button is off screen (BurnsClient sets html[data-cta]) and outline without
 * JavaScript, the hub's own .join-side. The arrow is CSS (burns.css). The subnet finder is the other pages' (Dec 27, 2026).
 * Under 1,024 px the pages are in the bar at the foot of the screen instead (TabBar). A server component.
 */
export default function BurnsBar({ links }: { links: HubLinks }) {
  return (
    <>
      <header className="bb pt-bar">
        <a className="bb-logo" href={links.home}>
          {/* A small vector file with its size set: next/image would add nothing but a loader. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
        </a>
        <PageTabs links={links} here="burns" />
        <nav className="bb-r" aria-label="Swarm">
          <Finder base={links.subnets} bar />
          <a className="btn-out bb-back hub-go" href={links.hub}>
            <span className="bb-l">Swarm Hub</span>
            <span className="bb-s">Hub</span>
          </a>
          <ClaimLink links={links} />
          <a className="join-side bb-join" href={links.join} data-join="">
            Join Swarm
          </a>
          <MoreButton />
        </nav>
      </header>
      <TabBar links={links} here="burns" />
    </>
  );
}
