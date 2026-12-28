import type { HubLinks } from "@/lib/hub/links";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import type { SwarmTab } from "../hub/_components/PageTabs";
import { DISCLAIMER } from "../hub/_components/Footer";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import SubnetLife from "../subnets/_components/SubnetLife";
import "../subnets/_components/subnets.css";
import MembersOnly from "./MembersOnly";
import type { ShowKind } from "./shows";

/**
 * A whole page that is for members, as everyone else meets it (Dec 28, 2026): its name, what is inside, Join Swarm and
 * "Sign in with Whop". A sign-in that ended without a membership comes back here with the reason (the address's own
 * #no-swarm or #try-again, shown by CSS alone, since the page is one file for everybody).
 */
export default function MembersPage({ show, title, line, here, links, back, renderedAt }: { show: ShowKind; title: string; line?: string; here: SwarmTab | "hub" | "whales" | "terminal"; links: HubLinks; back: string; renderedAt: number }) {
  return (
    <div className="gam sn mp">
      <GammaBarTop links={links} here={here} />
      <main>
        <header className="sn-top">
          <h1>{title}</h1>
          {line ? <p>{line}</p> : null}
        </header>
        <div className="sn-in">
          <p className="mp-say" id="no-swarm" role="status">That Whop account has no active Swarm membership. Joined with another one? Switch accounts on Whop, then sign in again.</p>
          <p className="mp-say" id="try-again" role="status">The sign-in didn&rsquo;t go through. Please try again.</p>
          <MembersOnly show={show} links={links} back={back} renderedAt={renderedAt} />
          <footer className="ga-foot">
            <p>{DISCLAIMER}</p>
            <a href={links.home}>Bittensor price</a>
          </footer>
        </div>
      </main>
      <SubnetLife />
    </div>
  );
}
