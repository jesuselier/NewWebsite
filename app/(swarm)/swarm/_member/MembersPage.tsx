import { signInHref, type HubLinks } from "@/lib/hub/links";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import type { SwarmTab } from "../hub/_components/PageTabs";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import SubnetLife from "../subnets/_components/SubnetLife";
import "../subnets/_components/subnets.css";
import HiveArt from "./HiveArt";
import Reel from "./Reel";
import SignedIn from "./SignedIn";
import SiteFoot from "./SiteFoot";
import "./member.css";

/** Why a sign-in ended without opening the page. The numbers are ours: a screenshot then says what to mend (lib/member/whop.ts). */
const SAY = {
  // Whop signs a person in with whichever account the browser is in, so pressing the button again changes nothing until they log out there
  "no-swarm": "That Whop account isn\u2019t in Swarm. Joined with another one? Log out at whop.com first, then sign in again.",
  "try-again": "Your browser lost the sign-in. Please try again.",
  "error-1": "Sign-in isn\u2019t working right now. Error 1",
  "error-2": "Sign-in isn\u2019t working right now. Error 2",
  "error-3": "Sign-in isn\u2019t working right now. Error 3",
  "error-4": "Sign-in isn\u2019t working right now. Error 4",
  "error-5": "Whop didn\u2019t answer. Please try again. Error 5",
} as const;

/**
 * A page that is for members, as everyone else meets it: one screen, its name and "Sign in with Whop" in the middle
 * (Jesus, Dec 28, 2026: "way too much text", "I should be able to see the sign in the center of that page easily").
 * Over them the swarm (HiveArt.tsx). Under them the features go by (Reel.tsx). Gold stays the bar's
 * Join Swarm.
 * A sign-in that did not open it comes back here with the reason (the address's own #no-swarm, #try-again or #error-1,
 * shown by CSS alone, since the page is one file for everybody).
 */
export default function MembersPage({ title, here, links, back }: { title: string; here: SwarmTab | "hub" | "whales" | "terminal" | "trending" | "portfolio" | "crypto" | "affiliate"; links: HubLinks; back: string }) {
  return (
    <div className="gam sn mp">
      <GammaBarTop links={links} here={here} />
      <main className="mp-door">
        <HiveArt />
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
        <SiteFoot links={links} />
      </div>
      <SubnetLife />
      <SignedIn />
    </div>
  );
}
