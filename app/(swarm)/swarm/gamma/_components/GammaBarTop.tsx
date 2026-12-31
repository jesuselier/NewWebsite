import type { ReactNode } from "react";
import type { HubLinks } from "@/lib/hub/links";
import PageTabs, { type SwarmTab } from "../../hub/_components/PageTabs";
import Finder from "../../subnets/_components/Finder";
import MemberNav from "../../_member/MemberNav";
import StillRoom from "../../_member/StillRoom";
import TabBar, { ClaimLink, MoreButton } from "../../_member/TabBar";
import UnitNow from "../../_member/UnitNow";
import "../../_member/member.css";

/**
 * The gamma and tier list pages' bar, as the burns page's: the Swarm logo to the price page, the pages side by side (PageTabs)
 * and Join Swarm, gold only while the closing CTA's gold button is off
 * screen (GammaPageLife sets html[data-cta]) and outline without JavaScript. The subnet finder (Dec 27, 2026) opens from
 * here. Under 1,024 px the pages are in the bar at the foot of the screen instead (TabBar,
 * beside the header: a fixed box inside its blurred glass would stick to the header). There a members' page has its name
 * in the bar, beside the logo's mark, as an app does (`title`, or the page's own), and not once more under it (tabbar.css).
 * `tabs`: what stands there instead of the pages (the Terminal's members' pages, so its tiles start higher), `tools`: what stands
 * where the search does (the Terminal's Edit; Jesus, Dec 30, 2026: "the search on the top right isn't useful because people can
 * just switch subnets by clicking on the subnet"). Whoever paid and has not got in finds the way here ("Member? Claim your
 * access", Dec 30, 2026, for a visitor only; on phones it is behind the button at the end of the bar). For a member on a computer the
 * bar stands at the side with the members' menu in it (MemberNav.tsx), on every page but the Terminal. A server component.
 */
const NAMES = { portfolio: "Portfolio", trending: "Trending", terminal: "Terminal", whales: "Whale Watch", crypto: "Crypto", affiliate: "Affiliate" } as const;
/** The members' pages whose amounts are in dollars or TAO: on a phone their bar has the switch. */
const MONEY: ReadonlySet<string> = new Set(["portfolio", "subnets", "trending", "whales"]);
export default function GammaBarTop({ links, title, back, tabs, tools, here = "gamma", live = false }: { links: HubLinks; title?: string; /** A subnet's page: on a phone the way back to the list is where the logo is. */ back?: string; tabs?: ReactNode; tools?: ReactNode; here?: SwarmTab | "hub" | "whales" | "terminal" | "trending" | "portfolio" | "crypto" | "affiliate" | "welcome" | "none"; /** The page has the live prices (SubnetLife). */ live?: boolean }) {
  const now = title ?? (here in NAMES ? NAMES[here as keyof typeof NAMES] : null);
  return (
    <>
      <header className="ga-bar pt-bar">
        <a className="ga-logo" href={links.home}>
          {/* A small vector file with its size set: next/image would add nothing but a loader. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
        </a>
        {back ? <a className="ga-back" href={links.subnets}>{back}</a> : null}
        {now ? <span className="ga-name" aria-hidden="true">{now}</span> : null}
        {tabs ?? <PageTabs links={links} here={here} />}
        <nav className="ga-r" aria-label="Swarm">
          {MONEY.has(here) ? <UnitNow /> : null}
          {tools ?? <Finder base={links.subnets} bar />}
          <ClaimLink links={links} />
          <a className="join-side ga-join" href={links.join} data-join="">
            Join Swarm
          </a>
          <MoreButton />
        </nav>
        {tabs ? null : <MemberNav links={links} here={here} />}
      </header>
      <TabBar links={links} here={here} />
      {live ? <StillRoom welcome={links.welcome} /> : null}
    </>
  );
}
