import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks, signInHref } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import HiveArt from "../_member/HiveArt";
import MembersOnly from "../_member/MembersOnly";
import SiteFoot from "../_member/SiteFoot";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import { Ring } from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import SubnetLife from "../subnets/_components/SubnetLife";
import "../subnets/_components/subnets.css";
import OldAnchors from "./_components/OldAnchors";
import "./_components/front.css";

// The front page, joinswarm.ai/ (a host rewrite in next.config.ts), /swarm/front on Vercel preview deployments (Jesus, Dec
// 30, 2026: "Ultimate Bittensor Trading Terminal / something like that for base site / with the features of the site in a
// easy to understand well designed manner"; Dec 29: "putting the join swarm whop login on just joinswarm.ai instead / and
// putting the price one on a side tab joinswarm.ai/bittensor"). What it is, how to get in, then the members' pages in
// pictures, as they were on the day in SHOTS_FROM: no number of a member's page is on it, and it asks no server for
// anything. A signed-in member never sees it (proxy.ts). Made anew once a day, for the year-end price's last day.
export const revalidate = 86400;

const TITLE = "The Ultimate Bittensor Trading Terminal | Swarm";
const DESCRIPTION = "Subnet charts, whale moves, trade or hold scores, team news and your own portfolio, on one screen. Free: the TAO price, burns, gamma and every subnet.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-front-share-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Swarm, the ultimate Bittensor trading terminal" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/#webpage`,
    url: `${SWARM_ORIGIN}/`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

/** The members' pages a picture each, cut from the pages themselves (Dec 30, 2026). */
const SHOTS = [
  { file: "portfolio", to: "portfolio", name: "Portfolio", line: "Every buy and sell, and what it made" },
  { file: "whales", to: "whales", name: "Whale Watch", line: "The big wallets, and what they trade" },
  { file: "trending", to: "trending", name: "Trending", line: "Subnets on the move, newest on top" },
  { file: "scores", to: "subnets", name: "Trade or Hold", line: "Every subnet, scored out of 100" },
] as const;

export default function FrontPage() {
  const links = hubLinks(process.env.VERCEL_ENV);
  const free = [
    { name: "TAO Price", line: "Candles and AI crypto", href: links.price, mark: "price" },
    { name: "TAO Burns", line: "Everything ever burned", href: links.burns, mark: "burns" },
    { name: "Gamma", line: "Who pays for subnets", href: links.gamma, mark: "gamma" },
    { name: "Venice Burns", line: "VVV, burned by Venice AI", href: links.venice, mark: "venice" },
    { name: "Subnets", line: "All of them, with prices", href: links.subnets, mark: "subnets" },
  ];
  return (
    <div className="gam sn fp">
      <GammaBarTop links={links} here="home" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
        <header className="fp-door">
          <HiveArt />
          <h1>The Ultimate Bittensor Trading Terminal</h1>
          <p>Every subnet, whale and chart on one screen</p>
          <div className="fp-in">
            <a className="btn-gold cta-btn" href={links.join} data-join="">
              <Ring />
              <span className="bl">Join Swarm</span>
            </a>
            <a className="fp-sign" href={signInHref(links.portfolio)} rel="nofollow">Sign in with Whop</a>
          </div>
          <a className="fp-screen" href={links.terminal}>
            <picture>
              <source media="(max-width: 767px)" srcSet="/brand/swarm/front/terminal-phone.webp" width={880} height={1240} />
              {/* A finished picture with its size set: next/image would add nothing but a loader. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/swarm/front/terminal.webp" alt="Swarm's Terminal: a subnet's candle chart with its trades, the teams' news, trending subnets and a portfolio on one screen" width={2160} height={1350} fetchPriority="high" decoding="async" />
            </picture>
          </a>
        </header>
        <div className="sn-in">
          <ul className="fp-shots">
            {SHOTS.map((s) => (
              <li key={s.file}>
                <a href={links[s.to]}>
                  <h2>{s.name}</h2>
                  <p>{s.line}</p>
                  <picture>
                    <source media="(max-width: 767px)" srcSet={`/brand/swarm/front/${s.file}-phone.webp`} width={880} height={760} />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/brand/swarm/front/${s.file}.webp`} alt="" width={1232} height={760} loading="lazy" decoding="async" />
                  </picture>
                </a>
              </li>
            ))}
          </ul>
          <section className="fp-free" aria-labelledby="fp-free">
            <h2 id="fp-free">Free for everyone</h2>
            <ul>
              {free.map((f) => (
                <li key={f.mark}>
                  <a href={f.href} data-go={f.mark}>
                    <b>{f.name}</b>
                    <span>{f.line}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <MembersOnly show="front" links={links} back={links.portfolio} renderedAt={now()} />
          <SiteFoot links={links} />
        </div>
      </main>
      <OldAnchors hub={links.hub} />
      <SubnetLife />
    </div>
  );
}
