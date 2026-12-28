import { EXCHANGES_SECTION } from "@/lib/hub/exchanges";
import { SIGN_OUT, SOCIAL, type HubLinks } from "@/lib/hub/links";
import { XIcon, YouTubeIcon } from "./charts/Icons";
import { DISCLAIMER } from "./Footer";
import QuickFind from "./QuickFind";

/** The sections in page order (the nav below, the footer's Sources and method groups). */
export const SECTIONS = [
  { id: "sentiment", label: "Market sentiment" },
  { id: "bittensor", label: "Bittensor" },
  { id: "attention", label: "The Attention Cycle" },
  EXCHANGES_SECTION,
] as const;

/** Trending subnets' own shortcut (Jesus, Dec 21, 2026: "trending subnets should be a shortcut on the left side"): a panel
 * of Market sentiment (SentimentSection.tsx), not a section, so its link follows that one's, in page order. */
const TRENDING = { id: "trending", label: "Trending subnets" } as const;

/** What each section holds, in page order (Jesus, Dec 26, 2026: "i need an easier way to get to information ... right now
 * it's quite long", "like a drop down on the side that's easy to view to go through the site"): the panels' own names. */
const PANELS: Record<string, readonly { id: string; label: string }[] | undefined> = {
  sentiment: [
    { id: "crypto-heatmap", label: "Crypto heatmap" },
    { id: "us-macro", label: "US macro" },
  ],
  bittensor: [
    { id: "tao", label: "TAO price" },
    { id: "subnet-heatmap", label: "Subnet heatmap" },
    { id: "screener", label: "Subnet screener" },
    { id: "sumprices", label: "Sum of subnet prices" },
    { id: "flows", label: "Stake flow" },
    { id: "shorts", label: "Subnet shorts" },
    { id: "supply", label: "Supply and halving" },
    { id: "staking", label: "Staking" },
    { id: "subnets30d", label: "Largest subnets" },
    { id: "emission", label: "Emission share" },
    { id: "dereg", label: "Deregistration watch" },
    { id: "dca", label: "TAO DCA" },
  ],
  attention: [
    { id: "ac-cycle", label: "The cycle" },
    { id: "ac-law", label: "The Law" },
    { id: "ac-boom", label: "Pandemic gaming boom" },
    { id: "ac-proof", label: "The 2021 proof" },
  ],
};

/** The nav's links, in page order (the scrollspy reads its targets from them). */
const NAV = [SECTIONS[0], TRENDING, ...SECTIONS.slice(1)];

/**
 * The page's contents: a section with panels is a drop down of their links, one open at a time (`name`), and one without
 * is a link. Native details, so it works without JavaScript; with it HubClient opens the section being read and marks
 * its panel.
 */
function SectionLinks({ group }: { group: string }) {
  return (
    <ul className="nav-list">
      {NAV.map((s, i) => {
        const panels = PANELS[s.id];
        return (
          <li key={s.id}>
            {panels ? (
              <details className="nav-g" name={group} open={i === 0}>
                <summary className="nav-it">
                  <span className="nav-t">{s.label}</span>
                </summary>
                <ul className="nav-sub">
                  {panels.map((p) => (
                    <li key={p.id}>
                      <a className="nav-p" href={`#${p.id}`} data-spy={p.id}>
                        {p.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <a className="nav-it" href={`#${s.id}`} data-spy={s.id}>
                <span className="nav-t">{s.label}</span>
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Under 1,024 px, where the sidebar is a bar: a button at the foot of the screen that names the panel being read and
 * opens the Menu there, under the thumb. HubClient writes the name and shows it once the page's first screen has gone by.
 */
export function HereButton() {
  return (
    <button type="button" className="here" popoverTarget="hub-menu" data-here-btn="">
      <span className="menu-t">Go to a section. Now at </span>
      <span className="here-t" data-here="">
        Crypto heatmap
      </span>
    </button>
  );
}

/**
 * The social links as icons (each link carries its name for screen readers and as a tooltip), and the quiz (joinswarm.ai/smart)
 * beside them: a small link, not a row or a tile (Jesus, Dec 22, 2026: "on a smaller section, don't put it on the main sections").
 */
function Socials({ quiz }: { quiz: string }) {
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
      <li>
        <a className="soc-q" href={quiz}>
          Quiz
        </a>
      </li>
    </ul>
  );
}

/** The hub is for signed-in Swarm members (Dec 28, 2026), so Join Swarm's place is Sign out's: a form, so no link can do it. */
function SignOut() {
  return (
    <form className="side-out" action={SIGN_OUT} method="post">
      <button type="submit">Sign out</button>
    </form>
  );
}

/** The members' other pages (Dec 28, 2026): rows of words at the top of the sidebar and of the Menu. */
function MemberPages({ links }: { links: HubLinks }) {
  return (
    <nav className="mem-nav" aria-label="Members' pages">
      <a href={links.terminal}>Terminal</a>
      <a href={links.whales}>Whale watch</a>
      <a href={`${links.subnets}/scores`}>Trade or hold</a>
    </nav>
  );
}

/**
 * The sidebar at 1024px and wider, a sticky top bar with a Menu below that (one element, two layouts). The logo
 * leads to the price page (joinswarm.ai/). Members have joined, so there is no Join Swarm here since Dec 28, 2026.
 * The quick subnet search (QuickFind, Dec 16, 2026) follows the logo: a field under it in the sidebar, a search button
 * in the top bar.
 * The burns page (Dec 17, 2026, joinswarm.ai/burns) is a page of its own, so its link is set apart from the section links:
 * a row under the search in the sidebar, a 44 px tile after the logo in the top bar (hub.css places it before the
 * search), and the first link in the Menu. Its flame and arrow are drawn by hub.css, a static file, so the hub's HTML
 * carries only the links' words: "Burns" on the tile, and in the Menu "Burn tracker" (Dec 18, 2026), the words people
 * search for the page.
 * The gamma page (Dec 21, 2026, joinswarm.ai/gamma) follows it the same way: a row in the sidebar, "Gamma tracker" in the
 * Menu and, since Dec 22, 2026, a tile beside Burns in the top bar (Jesus: "There should be a gamma tab next to burns on
 * the main swarm site"). Under 360 px, where a second tile does not fit, the Menu alone. The tier list (Dec 24, 2026,
 * joinswarm.ai/tierlist) is the third, its tile from 430 px and the Menu alone under that. The subnet pages (Dec 26, 2026,
 * joinswarm.ai/subnets) are the fourth: a row in the sidebar and in the Menu. From 1,280 px the four are two by two, so
 * the section drop downs under them have the room.
 */
export default function Sidebar({ links }: { links: HubLinks }) {
  return (
    <header className="side">
      <a className="side-logo" href={links.home}>
        {/* A small vector file with its size set: next/image would add nothing but a loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
      </a>
      <QuickFind />
      <MemberPages links={links} />
      <a className="burns-side" href={links.burns}>
        Burns
      </a>
      <a className="burns-side gamma-side" href={links.gamma}>
        Gamma
      </a>
      <a className="burns-side tiers-side" href={links.tierlist}>
        Tier list
      </a>
      <a className="burns-side subs-side" href={links.subnets}>
        Subnets
      </a>
      <nav className="side-nav" aria-label="Hub sections">
        <SectionLinks group="nav-side" />
      </nav>
      <SignOut />
      {/* under 520 px a three line icon (hub.css), its name still "Menu" */}
      <button type="button" className="btn-out menu-btn" popoverTarget="hub-menu">
        <span className="menu-t">Menu</span>
      </button>
      <div className="side-soc">
        <Socials quiz={links.smart} />
      </div>
      <p className="side-note">{DISCLAIMER}</p>
      <nav className="menu" id="hub-menu" popover="auto" aria-label="Hub sections">
        <MemberPages links={links} />
        <a className="menu-burns" href={links.burns}>
          Burn tracker
        </a>
        <a className="menu-burns menu-gamma" href={links.gamma}>
          Gamma tracker
        </a>
        <a className="menu-burns menu-tiers" href={links.tierlist}>
          Tier list maker
        </a>
        <a className="menu-burns menu-subs" href={links.subnets}>
          All subnets
        </a>
        <SectionLinks group="nav-menu" />
        <Socials quiz={links.smart} />
        <SignOut />
      </nav>
    </header>
  );
}
