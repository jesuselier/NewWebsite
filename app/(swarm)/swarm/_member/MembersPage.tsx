import { signInHref, type HubLinks } from "@/lib/hub/links";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import type { SwarmTab } from "../hub/_components/PageTabs";
import { DISCLAIMER } from "../hub/_components/Footer";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import SubnetLife from "../subnets/_components/SubnetLife";
import "../subnets/_components/subnets.css";
import HiveField from "./HiveField";
import Reel from "./Reel";
import "./member.css";

/** Why a sign-in ended without opening the page. The numbers are ours: a screenshot then says what to mend (lib/member/whop.ts). */
const SAY = {
  "no-swarm": "That Whop account isn\u2019t in Swarm. Joined with another one? Switch to it on Whop, then sign in again.",
  "try-again": "Your browser lost the sign-in. Please try again.",
  "error-1": "Sign-in isn\u2019t working right now. Error 1",
  "error-2": "Sign-in isn\u2019t working right now. Error 2",
  "error-3": "Sign-in isn\u2019t working right now. Error 3",
  "error-4": "Sign-in isn\u2019t working right now. Error 4",
  "error-5": "Whop didn\u2019t answer. Please try again. Error 5",
} as const;

/** The six cells round the core, on the logo's own grid (public/brand/swarm/logo/swarm-mark.svg). */
const RING = [[39, 0], [19.5, 33.775], [-19.5, 33.775], [-39, 0], [-19.5, -33.775], [19.5, -33.775]].map(([x, y]) => `M${x} ${y - 20}l17.32 10v20l-17.32 10-17.32-10v-20z`).join("");

/**
 * A page that is for members, as everyone else meets it: one screen, its name and "Sign in with Whop" in the middle
 * (Jesus, Dec 28, 2026: "way too much text", "I should be able to see the sign in the center of that page easily").
 * Over them the swarm (HiveField.tsx): Swarm's honeycomb in Bittensor's black and white, TAO in the core, a subnet on every
 * tile; the plain drawing here is what stands without it. Under them the features go by (Reel.tsx). Gold stays the bar's
 * Join Swarm.
 * A sign-in that did not open it comes back here with the reason (the address's own #no-swarm, #try-again or #error-1,
 * shown by CSS alone, since the page is one file for everybody).
 */
export default function MembersPage({ title, here, links, back }: { title: string; here: SwarmTab | "hub" | "whales" | "terminal"; links: HubLinks; back: string }) {
  return (
    <div className="gam sn mp">
      <GammaBarTop links={links} here={here} />
      <main className="mp-door">
        <div className="mp-mark" aria-hidden="true">
          <i className="mp-comb" />
          <i className="mp-comb mp-lit" />
          <svg viewBox="-75 -75 150 150" focusable="false">
            <path className="mp-ring" d={RING} />
            <path className="mp-core" d="M0-16.5 14.29-8.25v16.5L0 16.5-14.29 8.25v-16.5z" />
            <path className="mp-tao" transform="scale(.115) translate(-128 -128)" d="M58 80C58 66 70 55 84 55H197C197 69 185 80 171 80ZM115 80C130 80 142 92 142 107V180C142 192 148 199 158 200 152 203 147 203 143 203 127 203 115 191 115 176Z" />
          </svg>
        </div>
        <HiveField />
        <h1>{title}</h1>
        <p className="mp-for">For Swarm members</p>
        {Object.entries(SAY).map(([id, text]) => (
          <p className="mp-say" id={id} key={id} role="status">{text}</p>
        ))}
        <a className="mp-go" href={signInHref(back)} rel="nofollow">Sign in with Whop</a>
        <p className="mp-join">Not a member? <a href={links.join} data-join="">Join Swarm</a></p>
        <Reel />
      </main>
      <div className="sn-in">
        <footer className="ga-foot">
          <p>{DISCLAIMER}</p>
          <a href={links.home}>Bittensor price</a>
        </footer>
      </div>
      <SubnetLife />
    </div>
  );
}
