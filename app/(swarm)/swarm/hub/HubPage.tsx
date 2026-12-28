import { heatViewScript } from "@/lib/hub/charts/bubbleView";
import { ATTENTION_DEFINITIONS, MARKET_DEFINITIONS, bittensorDefinitions } from "@/lib/hub/definitions";
import { EXCHANGES_SECTION, EXCHANGE_DEFINITIONS } from "@/lib/hub/exchanges";
import { pageTaoMark } from "@/lib/hub/freshness";
import { hubLinks } from "@/lib/hub/links";
import { MACRO_DEFINITIONS } from "@/lib/hub/macro";
import { shownPx } from "@/lib/hub/market";
import { getBittensor, getBtHistory, getMarks, getRootConcentration, getTaoCandles } from "@/lib/hub/sources";
import { getBtNet } from "@/lib/hub/sources-net";
import { getAnnouncements } from "@/lib/hub/sources-discord";
import { getBtcDaily } from "@/lib/hub/sources-sentiment";
import { preloadScreener, preloadShorts } from "@/lib/hub/sources-subnets";
import { getTrendReadings } from "@/lib/hub/sources-trend";
import { TREND_DEFINITIONS } from "@/lib/hub/trending";
import AttentionSection from "./_components/AttentionSection";
import BittensorSection from "./_components/BittensorSection";
import ExchangesSection from "./_components/ExchangesSection";
import Footer from "./_components/Footer";
import HubClient from "./_components/HubClient";
import { Updated } from "./_components/Section";
import SentimentSection, { headAt } from "./_components/SentimentSection";
import Sidebar, { HereButton, SECTIONS } from "./_components/Sidebar";
import "./hub.css";
import "./viz-tokens.css";
import "./charts-bittensor.css";
import "./charts-sentiment.css";
import "./charts-heatmap.css";
import "./charts-attention.css";
import "./charts-exchanges.css";
import "./stat-tiles.css";
import "./announce.css";

// The Swarm data hub, for Swarm members since Dec 28, 2026 (Jesus: "for the analytics and hub it's gated"): what
// joinswarm.ai/hub shows them, through proxy.ts and app/(swarm)/swarm/m/[pass]/hub. Everyone else gets hub/page.tsx at
// that address, which holds none of this. revalidate and maxDuration below are repeated there as plain numbers, since
// Next reads them from the route's own file.
// ISR: the HTML and its RSC payload are regenerated at most once every half hour, in the background, from the cached
// sources in lib/hub/sources.ts; visitors never trigger a call to Hyperliquid or the Bittensor nodes themselves.
// 1800 since Dec 28, 2026 (600 from Dec 15, 60 before). Vercel's Hobby plan counts each regeneration's write (about 1.7 MB of HTML and 0.5 MB of
// RSC) against 200,000 ISR writes a month, and the team hit 100% (design-lab/landing/HUB-NOTES.md). Every Data Cache
// entry the render reads must be kept at least this long: Next lowers the page's revalidate to the shortest one it
// reads (unstable_cache in a prerender), so one entry at 300 s would make the page regenerate every 5 minutes. That
// includes the Discord announcements (lib/hub/sources-discord.ts, 60 s until Dec 16, 2026), read only where the bot
// token is set, so a build without it never shows theirs (tests/hub-cadence.test.mjs pins every entry at 1800 s or
// longer).
// The prices keep moving every 5 s through the live endpoint (app/(swarm)/swarm/api/hub/live), which is not ISR.
// Seconds; the sources load in parallel, so a regeneration takes as long as its slowest source. The Bittensor chain read
// has a 35 s budget (about 4 s normally), the archive node's 30-day history 45 s before the render (the hourly read 12
// to 25 s normally; block reads left running after it end by 55 s). The Trending panel reads its new prices (15 s
// at most, the rest after the render) alongside them too: started below, awaited in SentimentSection. (The whale path, up to 60 s when the hourly whale list was due, went with the whale read on Dec 15,
// 2026.)

function now() {
  return Date.now();
}

/**
 * The short-side hatch for forced colours and "more contrast" (viz-tokens.css: --viz-short-fill: url(#viz-hatch-short)),
 * drawn once per page. Never shown otherwise.
 */
function HatchDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="viz-hatch-short" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#C25E53" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#111114" strokeWidth="2" />
        </pattern>
      </defs>
    </svg>
  );
}

export default async function HubPage() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  // the screener's 1H to 1D and logos start now; Screener.tsx awaits them (at most 8 s more) once the page's sources are in
  preloadScreener();
  // Subnet shorts (every open short on the chain); ShortsPanel awaits the same read
  preloadShorts();
  // the Staking panel's root concentration (hourly), read alongside the others
  const btrootRead = getRootConcentration();
  // Supply and Stake flow's day blocks (archive, kept for good) count back from the snapshot's block: read as soon as it is in
  const bittensorRead = getBittensor();
  const btnetRead = bittensorRead.then((b) => getBtNet(b.ok ? b.data.network.block : null));
  // Trending's prices about every 10 minutes over the last day, up to the snapshot's block; SentimentSection awaits the same read
  void bittensorRead.then((b) => getTrendReadings(b.ok ? b.data.network.block : null));
  // Bittensor announcements (Discord, every half hour; none without the bot token or when Discord fails), with the rest
  const announceRead = getAnnouncements();
  const [marks, tao, bittensor, bthist, btc] = await Promise.all([
    getMarks(),
    getTaoCandles(),
    bittensorRead,
    getBtHistory(),
    getBtcDaily(),
  ]);
  const btroot = await btrootRead;
  const btnet = await btnetRead;
  const announcements = await announceRead;
  // One TAO price for the whole page: Hyperliquid's TAO price (hub-marks-v5: its mid, as the live mids, else its mark;
  // lib/hub/market.ts shownPx), the TAO chart's "Now" (the last one, at any age) and every USD figure in the Bittensor
  // section. The USD figures take the mark while it is under 3 minutes
  // old at render; older, the chain's own oracle when it has a price (labelled), else Hyperliquid's last mark, so a USD
  // figure never reads n/a while a price is known (Jesus, Dec 7, 2026: "they should always have data").
  const taoCoin = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const oracle = bittensor.ok ? bittensor.data.network.oracleTaoUsd : null;
  const taoMark = pageTaoMark(taoCoin && marks.ok ? { px: shownPx(taoCoin), asOf: marks.asOf } : null, oracle ? oracle.usd : null, renderedAt);
  // "Sources and method" in the footer: one line per source and a few one-line definitions, by section
  const method = [
    { title: SECTIONS[0].label, items: [...TREND_DEFINITIONS, ...MACRO_DEFINITIONS, ...MARKET_DEFINITIONS] },
    // the section's heading, not its sidebar label (the sidebar and menu keep "Bittensor")
    { title: "Bittensor subnet analytics", items: bittensorDefinitions({ announcements: announcements.length > 0 }) },
    { title: SECTIONS[2].label, items: ATTENTION_DEFINITIONS },
    // its own constant, not an index into SECTIONS, so a section added or removed above never renames this group
    { title: EXCHANGES_SECTION.label, items: EXCHANGE_DEFINITIONS },
  ];
  return (
    <>
      {/* before the panels: marks html[data-hv] with the heatmaps that open on Bubbles, so the taller desktop
          field's height is held from the first paint (lib/hub/charts/bubbleView.ts heatViewScript) */}
      <script dangerouslySetInnerHTML={{ __html: heatViewScript() }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <HatchDefs />
      <div className="hub" id="top">
        <Sidebar links={links} />
        <main className="main" id="main" data-rendered-at={renderedAt}>
          {/* the title ("Bittensor analytics" for search, Dec 16, 2026) and when the first panel was read, on one line; the
              disclaimer is in the footer and the sidebar */}
          <div className="intro">
            <h1>Bittensor analytics</h1>
            <Updated {...headAt(marks, bittensor)} />
          </div>
          <SentimentSection bittensor={bittensor} bthist={bthist} marks={marks} renderedAt={renderedAt} />
          <BittensorSection bittensor={bittensor} tao={tao} marks={marks} bthist={bthist} btroot={btroot} btnet={btnet} btc={btc} taoMark={taoMark} announcements={announcements} renderedAt={renderedAt} burnsHref={links.burns} />
          <AttentionSection />
          <ExchangesSection />
          <Footer links={links} method={method} />
        </main>
      </div>
      <HereButton />
      <HubClient renderedAt={renderedAt} />
    </>
  );
}
