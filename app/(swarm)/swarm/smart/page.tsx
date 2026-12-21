import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import GammaPageLife from "../gamma/_components/GammaPageLife";
import "../gamma/_components/gamma.css";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import HowSmart from "./_components/HowSmart";
import SmartGame from "./_components/SmartGame";
import "./_components/smart.css";

// The quiz: joinswarm.ai/smart (a host rewrite in next.config.ts), /swarm/smart on Vercel preview deployments (Jesus,
// Dec 21, 2026: "something like smartestcountry.com where we do quizzes on crypto different topics", "general crypto
// would be great, Bitcoin, Bittensor, Trading", "what do you hold? but include all the crypto's on coingecko";
// design-lab/landing/HUB-NOTES.md "Dec 21, 2026: the quiz"). The game runs in the browser (SmartGame.tsx); the page
// reads no data. A day, only so that the closing sale panel follows the calendar.
export const revalidate = 86400;

const TITLE = "Crypto Quiz: How Smart Is Your Bag? | Swarm";
const DESCRIPTION = "Free crypto quiz: pick the coin you hold, then five timed questions on crypto, Bitcoin, Bittensor or trading. Share your score.";
const KEYWORDS = "crypto quiz, Bitcoin quiz, Bittensor quiz, crypto trading quiz, crypto trivia, crypto IQ test";
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-smart-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm. How smart is your bag? Five questions on crypto, Bitcoin, Bittensor and trading.",
};

export const metadata: Metadata = {
  metadataBase: new URL(SWARM_ORIGIN),
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: KEYWORDS,
  alternates: { canonical: "/smart" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/smart", siteName: "Swarm", type: "website", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(): string {
  const keep = (structuredData["@graph"] as { "@type": string }[]).filter((n) => n["@type"] === "Organization" || n["@type"] === "WebSite");
  const page = {
    "@type": ["WebPage", "Quiz"],
    "@id": `${SWARM_ORIGIN}/smart#webpage`,
    url: `${SWARM_ORIGIN}/smart`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isAccessibleForFree: true,
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    about: ["Cryptocurrency", "Bitcoin", "Bittensor", "Trading"].map((name) => ({ "@type": "Thing", name })),
    keywords: KEYWORDS,
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default function SmartPage() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <div className="gam smart">
      <GammaBarTop links={links} name="Quiz" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
        <section className="sm" aria-labelledby="smart-h1">
          <h1 className="sm-h1" id="smart-h1">
            How smart is your bag?
          </h1>
          <p className="sm-sub">Five questions. Fifteen seconds each.</p>
          <SmartGame />
          <noscript>
            <p className="sm-sub">The quiz needs JavaScript.</p>
          </noscript>
        </section>
        <div className="ga-wrap">
          <HowSmart />
          <SaleCta renderedAt={now()} join={links.join} />
          <footer className="ga-foot">
            <p>{DISCLAIMER}</p>
            <a href={links.hub}>Back to the hub</a>
          </footer>
        </div>
      </main>
      <GammaPageLife />
    </div>
  );
}
