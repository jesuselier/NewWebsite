import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { HOLD_FROM, MIXED_FROM, SCORE_PARTS, VERDICTS } from "@/lib/hub/holdScore";
import { hubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import { getScoreboard } from "@/lib/hub/sources-subnet-pages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../../hub/_components/Footer";
import SaleCta from "../../hub/_components/SaleCta";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import ScoreBoard from "../_components/ScoreBoard";
import SubnetLife from "../_components/SubnetLife";
import SubnetTabs from "../_components/SubnetTabs";
import "../_components/subnets.css";

// Trade or hold: joinswarm.ai/subnets/scores (Jesus, Dec 28, 2026: "some sort of score on whether or not it's a coin you
// should trade vs a long term hold coin", "easily compare subnets scores, next to each other the different metrics").
// Every subnet's score and its seven readings, in color. ISR: 10 minutes, as the other subnet pages.
export const revalidate = 600;
export const maxDuration = 60;

const TITLE = "Bittensor Subnet Scores: Trade or Hold? Revenue, Inflation and Risk | Swarm";
const DESCRIPTION = "Every Bittensor subnet scored out of 100 on revenue, 90-day price, inflation, locked team tokens, big wallets, token inflows and removal risk, side by side. Free.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-hub-og-2-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Swarm data hub" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/subnets/scores" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/subnets/scores", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const url = `${SWARM_ORIGIN}/subnets/scores`;
  const page = { "@type": "WebPage", "@id": `${url}#webpage`, url, name: TITLE, description: DESCRIPTION, inLanguage: "en", isPartOf: { "@id": `${SWARM_ORIGIN}/#website` }, publisher: { "@id": `${SWARM_ORIGIN}/#organization` } };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function ScoresPage() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const { rows, through, taoUsd } = await getScoreboard();
  // the scores need the chain and TAO's price: without them the last good copy of the page stays up (a build has none, and
  // a throw there would stop the deploy)
  if (!rows.length && process.env.NEXT_PHASE !== "phase-production-build") throw new Error("scores: the chain did not answer");
  return (
    <div className="gam sn">
      <GammaBarTop links={links} here="subnets" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
        <header className="sn-top">
          <h1>Trade or hold?</h1>
          <p>Every Bittensor subnet, scored out of 100 on what matters if you hold its token for years.</p>
          <SubnetTabs base={links.subnets} here="scores" />
        </header>
        <div className="sn-in">
          {rows.length ? <ScoreBoard rows={rows} base={links.subnets} taoUsd={taoUsd} /> : <p className="sg-none">The Bittensor chain isn&rsquo;t answering right now. Please try again in a few minutes.</p>}
          <details className="hr so-how">
            <summary>How the score works</summary>
            <dl className="sf-why">
              {SCORE_PARTS.map((p) => (
                <div key={p.key}><dt>{p.label}: up to {p.max} points</dt><dd>{p.rule}</dd></div>
              ))}
              <div><dt>{VERDICTS.hold}</dt><dd>{HOLD_FROM} points or more, and down less than 40% in 90 days.</dd></div>
              <div><dt>{VERDICTS.mixed}</dt><dd>{MIXED_FROM} to {HOLD_FROM - 1} points.</dd></div>
              <div><dt>{VERDICTS.trade}</dt><dd>Under {MIXED_FROM} points: more a token to trade than to keep.</dd></div>
              <div><dt>{VERDICTS.high}</dt><dd>Fewer than 1,000 TAO in its market, so it is hard to sell without moving the price, or it is one of the next five Bittensor would remove.</dd></div>
            </dl>
          </details>
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <footer className="ga-foot">
            <p>{DISCLAIMER} Revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a> through {through}, the rest from the Bittensor chain.</p>
            <a href={links.subnets}>All subnets</a>
          </footer>
        </div>
      </main>
      <SubnetLife />
    </div>
  );
}
