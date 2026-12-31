import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import { SHOWN_COOKIE } from "@/lib/member/session";
import HiveArt from "./_member/HiveArt";
import Lost from "./_member/Lost";
import SiteFoot from "./_member/SiteFoot";
import GammaBarTop from "./gamma/_components/GammaBarTop";
import "./hub/hub.css";
import "./hub/viz-tokens.css";
import "./gamma/_components/gamma.css";
import Finder from "./subnets/_components/Finder";
import "./subnets/_components/subnets.css";
import "./_member/lost.css";

/**
 * No page at this address, on joinswarm.ai (page-not-found/page.tsx) or for a subnet that is not there (Dec 30, 2026): the
 * search, and the pages most people come for. A signed-in member sees the members' own (html[data-in], app/(swarm)/layout.tsx).
 */
const TITLE = "Page not found | Swarm";
export const metadata: Metadata = { title: TITLE, robots: { index: false, follow: true } };

export default function NotFound() {
  const links = hubLinks(process.env.VERCEL_ENV);
  const pages = [
    ["out", [["Terminal", links.terminal], ["TAO Price", links.price], ["Subnets", links.subnets], ["TAO Burns", links.burns], ["Gamma", links.gamma], ["Venice Burns", links.venice]]],
    ["in", [["Portfolio", links.portfolio], ["Terminal", links.terminal], ["Analytics", links.hub], ["Trending", links.trending], ["Whale Watch", links.whales], ["Subnets", links.subnets]]],
  ] as const;
  return (
    <div className="gam sn lo">
      <Lost title={TITLE} cookie={SHOWN_COOKIE} />
      <GammaBarTop links={links} here="none" />
      <main>
        <header className="lo-door">
          <HiveArt />
          <h1>Page not found</h1>
          <Finder base={links.subnets} label="Find a subnet" className="lo-find">
            <span>Find a subnet</span>
          </Finder>
        </header>
        <div className="sn-in">
          {pages.map(([who, list]) => (
            <ul key={who} className={`lo-pages lo-${who}`}>
              {list.map(([name, href]) => (
                <li key={name}><a href={href}>{name}</a></li>
              ))}
            </ul>
          ))}
          <SiteFoot links={links} />
        </div>
      </main>
    </div>
  );
}
