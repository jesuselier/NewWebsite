import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import { XIcon, YouTubeIcon } from "./charts/Icons";
import { PartSwitch } from "./Parts";
import { MoreButton } from "../../_member/TabBar";
import QuickFind from "./QuickFind";

/** The social links as icons (each link carries its name for screen readers and as a tooltip). */
function Socials() {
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
    </ul>
  );
}

/**
 * The sidebar at 1024px and wider, a sticky top bar below that (one element, two layouts).
 * - The sidebar: the logo (to the front page), the quick subnet search (QuickFind), the members' other pages, the free
 *   pages two by two, Sign out, the fun corner (Jesus, Dec 28, 2026: the tier list is "just bloat on
 *   paid", "You can have a fun corner or something"; the quiz was already "on a smaller section") and the social links.
 * - The top bar: the logo's mark, the parts' switch and the search. Every other page is in the bar at the foot of the
 *   screen (_member/TabBar.tsx), under the thumb.
 */
export default function Sidebar({ links }: { links: HubLinks }) {
  return (
    <header className="side">
      <a className="side-logo" href={links.home}>
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <PartSwitch />
      <QuickFind base={links.subnets} />
      <MoreButton />
      <nav className="mem-nav" aria-label="Members' pages">
        <a className="side-term" href={links.terminal}>Terminal</a>
        <a href={links.portfolio}>Portfolio</a>
        <a href="#top" aria-current="page">Hub</a>
        <a href={links.trending}>Trending</a>
        <a href={links.whales}>Whale Watch</a>
        <a href={links.crypto}>Crypto</a>
        <a href={`${links.subnets}/scores`}>Trade or Hold</a>
        <a href={links.affiliate}>Affiliate</a>
      </nav>
      <nav className="pg" aria-label="Swarm pages">
        <a className="pg-price" href={links.price}>
          Price
        </a>
        <a className="pg-burns" href={links.burns}>
          Burns
        </a>
        <a className="pg-gamma" href={links.gamma}>
          Gamma
        </a>
        <a className="pg-venice" href={links.venice}>
          Venice
        </a>
        <a className="pg-subs" href={links.subnets}>
          Subnets
        </a>
      </nav>
      <nav className="fun" aria-label="Fun Corner">
        <span>Fun Corner</span>
        <a href={links.tierlist}>Tier List</a>
        <a href={links.smart}>Quiz</a>
      </nav>
      <div className="side-soc">
        <Socials />
        {/* a form, so no link can do it */}
        <form className="side-out" action={SIGN_OUT} method="post">
          <button type="submit">Sign out</button>
        </form>
      </div>
    </header>
  );
}
