import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import {
  alphaDay,
  alphaToday,
  blockText,
  dayBars,
  headAlphaRows,
  headTax,
  heroParts,
  milestone,
  pct,
  poolTaxFacts,
  rateText,
  rateWindow,
  sinceStart,
  sources,
  stamp,
  subnetRows,
  taoOf,
  tau,
  tau4,
  today,
  utcDate,
  windowLabel,
  clockSec,
  dayLabel,
  midnightOf,
  COUNTER_START,
  type BurnsDays,
  type BurnsHead,
  type CounterAt,
  type HeadFrom,
  type PoolTaxBySubnet,
} from "@/lib/hub/burns";
import { hubLinks, type HubLinks } from "@/lib/hub/links";
import { getBurnsDays, getBurnsHead, getPoolTaxBySubnet } from "@/lib/hub/sources-burns";
import { SWARM_ORIGIN } from "@/lib/swarm";

// The burns page: joinswarm.ai/burns (a host rewrite in next.config.ts), /swarm/burns on Vercel preview deployments
// (Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns page"). ISR at a day: the HTML carries every
// number as of the head entry's block, with its block and UTC time shown, for readers without JavaScript, crawlers and
// share previews; the browser makes every number live from the chain itself (lib/hub/burnsLive.ts), at no server cost.
// Next lowers a page's revalidate to the shortest Data Cache entry its render reads, so the page reads only
// lib/hub/sources-burns.ts (entries at 86400 or kept for good; tests/hub-cadence.test.mjs).
// Build A (data and routing): the markup below is a plain rendering of every server number; the page's design (the
// fire hero, the panels) replaces it, on the same data and the props type below.
export const revalidate = 86400;
// Seconds: the head read has a 30 s budget (about 3 s normally, plus the runtime's metadata on a cold instance for
// the subnet names), the day rows and the hub's day blocks DAY_WAIT_MS (15 s) each at most, the rest in after().
export const maxDuration = 60;

// No cadence word in either (tests/hub-seo.test.mjs CADENCE bans "live" and "daily"), no dash
const TITLE = "Bittensor Burn Tracker: TAO Burned | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor burn tracker: total TAO burned, burn rate, share of minted TAO burned, burns by UTC day, the pool tax by subnet and alpha burned by subnet.";
const KEYWORDS = "Bittensor burn tracker, TAO burned, Bittensor burn, pool liquidity tax, alpha burn, subnet burns";
// The page's share card, drawn in code (design-lab/landing/burns-og: the fire shader at a fixed time, the Swarm logo and
// the wordmark in HTML fonts), with no numbers on it, since they would go stale
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-burns-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm Bittensor burn tracker: a hexagon of embers above a field of fire",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/burns" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (generate-metadata.md, "Merging"): these two objects replace the layout's whole, so
  // its site name, locale, type, card and creator are repeated here
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/burns", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(renderedAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/burns#webpage`,
    url: `${SWARM_ORIGIN}/burns`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    // Bittensor's identity for search engines: its official site, named here only (never read, never a link)
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
    mentions: [{ "@type": "Thing", name: "TAO" }],
    keywords: KEYWORDS,
    dateModified: new Date(renderedAt).toISOString(),
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

/**
 * Everything the page's components get from the server (Build C's props): the head entry and where it came from, the
 * UTC day rows with the newest alpha rows, the pool tax by subnet (null before the tax), the render time and links.
 * Every figure the page shows derives from these through lib/hub/burns.ts, on the server and in the browser alike.
 */
export type BurnsPageData = {
  head: BurnsHead;
  from: HeadFrom;
  days: BurnsDays;
  poolTax: PoolTaxBySubnet | null;
  renderedAt: number;
  links: HubLinks;
};

function now() {
  return Date.now();
}

/** The data, read in parallel where it can be: the head first (the other two count to its block and date). */
async function loadBurnsPage(): Promise<BurnsPageData> {
  const renderedAt = now();
  const { head, from } = await getBurnsHead();
  const [days, poolTax] = await Promise.all([getBurnsDays(head.ts), getPoolTaxBySubnet(head)]);
  return { head, from, days, poolTax, renderedAt, links: hubLinks(process.env.VERCEL_ENV) };
}

export default async function BurnsPage() {
  const data = await loadBurnsPage();
  const { head, days, poolTax, links } = data;
  const at: CounterAt = { block: head.block, ts: head.ts, burned: BigInt(head.burned), issued: BigInt(head.issued) };
  const total = taoOf(head.burned);
  const hero = heroParts(total);
  const rates = rateWindow(days.rows, at);
  const day = today(days.rows, at);
  const start = sinceStart(at);
  const fuse = milestone(total);
  const tax = headTax(head);
  const thisBlock = BigInt(head.thisBlock);
  const other = thisBlock > tax.total ? thisBlock - tax.total : BigInt(0);
  const bars = dayBars(days.rows, at);
  const subnets = poolTax ? subnetRows(head, poolTax) : [];
  const split = poolTax ? sources(at.burned, BigInt(poolTax.total), head.block) : null;
  const facts = poolTaxFacts(head);
  const alpha = alphaDay(days, head);
  const alphaNow = alphaToday(days, utcDate(head.ts), headAlphaRows(head), head);
  const asOf = `Block ${blockText(head.block)}, ${stamp(head.ts)}`;
  return (
    <main className="burns" data-from={data.from}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data.renderedAt) }} />
      <nav>
        <a href={links.hub}>Back to the hub</a> <a href={links.join}>Join Swarm</a>
      </nav>
      <section aria-labelledby="burns-h1">
        <p>{asOf}</p>
        <h1 id="burns-h1">TAO burned on Bittensor</h1>
        <p data-digits={hero.digits}>
          {hero.int}
          {hero.frac} τ
        </p>
        <p>Since {stamp(COUNTER_START.ts)}</p>
        <dl>
          {day ? (
            <>
              <dt>{day.label}</dt>
              <dd>{tau(day.tao)} τ</dd>
            </>
          ) : null}
          {rates ? (
            <>
              <dt>A day</dt>
              <dd>{tau(rates.aDay)} τ</dd>
            </>
          ) : null}
          {(rates?.ofMinted ?? start.ofMinted) !== null ? (
            <>
              <dt>Of TAO minted</dt>
              <dd>{pct((rates?.ofMinted ?? start.ofMinted) as number)}</dd>
            </>
          ) : null}
        </dl>
        <p>
          Next {tau(fuse.next, 0)} τ <progress max={1} value={fuse.progress} />
        </p>
      </section>

      <section aria-labelledby="burns-ledger">
        <h2 id="burns-ledger">Block by block</h2>
        <table>
          <thead>
            <tr>
              <th>Block</th>
              <th>UTC</th>
              <th>Burned</th>
              <th>Pool tax</th>
              <th>Other</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{blockText(head.block)}</td>
              <td>{clockSec(head.ts)}</td>
              <td>{tau4(taoOf(thisBlock))}</td>
              <td>{tau4(taoOf(tax.total))}</td>
              <td>{tau4(taoOf(other))}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {rates ? (
        <section aria-labelledby="burns-rate">
          <h2 id="burns-rate">Burn rate</h2>
          <p>{windowLabel(rates)}</p>
          <dl>
            <dt>A block</dt>
            <dd>{tau4(rates.perBlock)} τ</dd>
            <dt>An hour</dt>
            <dd>{tau(rates.anHour)} τ</dd>
            <dt>A year at this rate</dt>
            <dd>{tau(rates.aYear, 0)} τ</dd>
            <dt>Minted a day</dt>
            <dd>{tau(rates.mintedADay)} τ</dd>
          </dl>
          <p>
            Burned a day {tau(rates.aDay)} τ ({rates.mintedADay > 0 ? pct(rates.aDay / rates.mintedADay) : ""}), net new a day {tau(rates.netNewADay)} τ
          </p>
        </section>
      ) : null}

      <section aria-labelledby="burns-days">
        <h2 id="burns-days">Burned by day</h2>
        <table>
          <thead>
            <tr>
              <th>UTC day</th>
              <th>Burned</th>
              <th>Minted</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.date}>
                <td>
                  {b.label}
                  {b.fromClock ? `, from ${b.fromClock}` : ""}
                  {b.open ? ", so far" : ""}
                </td>
                <td>{tau(b.tao)} τ</td>
                <td>{tau(b.minted)} τ</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {poolTax ? (
        <section aria-labelledby="burns-subnets">
          <h2 id="burns-subnets">Pool tax by subnet</h2>
          <p>
            {subnets.length} pools, since {stamp(poolTax.from.ts)}
          </p>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Subnet</th>
                <th>Since</th>
                <th>A day now</th>
                <th>Pool</th>
              </tr>
            </thead>
            <tbody>
              {subnets.map((s) => (
                <tr key={s.netuid}>
                  <td>{s.rank}</td>
                  <td>
                    {s.name} SN{s.netuid}
                  </td>
                  <td>{tau(s.since, 4)} τ</td>
                  <td>{tau(s.aDayNow, 4)} τ</td>
                  <td>{tau(s.pool, 0)} τ</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {split ? (
        <section aria-labelledby="burns-sources">
          <h2 id="burns-sources">Where it comes from</h2>
          <p>Since {stamp(COUNTER_START.ts)}</p>
          <dl>
            <dt>Pool tax</dt>
            <dd>
              {tau(split.tax)} τ {split.taxShare !== null ? pct(split.taxShare) : ""}, {tau4(taoOf(tax.total))} τ a block now
            </dd>
            <dt>Other burns</dt>
            <dd>
              {tau(split.other)} τ {split.otherShare !== null ? pct(split.otherShare) : ""}
              {split.otherPerBlock !== null ? `, ${tau(split.otherPerBlock, 4)} τ a block on average` : ""}
            </dd>
            {BigInt(head.recycled) > BigInt(0) ? (
              <>
                <dt>Recycled</dt>
                <dd>{tau(taoOf(head.recycled))} τ</dd>
              </>
            ) : null}
          </dl>
        </section>
      ) : null}

      <section aria-labelledby="burns-tax">
        <h2 id="burns-tax">Pool tax</h2>
        <dl>
          <dt>Rate</dt>
          <dd>{rateText(facts.bps)}</dd>
          <dt>Pools taxed</dt>
          <dd>{facts.pools}</dd>
          <dt>TAO in pools</dt>
          <dd>{tau(facts.poolTao, 0)} τ</dd>
          {facts.firstBlock !== null ? (
            <>
              <dt>First block</dt>
              <dd>{blockText(facts.firstBlock)}</dd>
            </>
          ) : null}
          {poolTax ? (
            <>
              <dt>Started</dt>
              <dd>{stamp(poolTax.from.ts)}</dd>
            </>
          ) : null}
        </dl>
      </section>

      {alpha ? (
        <section aria-labelledby="burns-alpha">
          <h2 id="burns-alpha">Alpha burned</h2>
          <p>{dayLabel(midnightOf(alpha.date))}, UTC</p>
          <dl>
            <dt>In τ at today&apos;s prices</dt>
            <dd>{tau(alpha.tao)} τ</dd>
            <dt>Subnets burning</dt>
            <dd>{alpha.subnets}</dd>
            {alphaNow ? (
              <>
                <dt>Today so far in τ</dt>
                <dd>{tau(alphaNow.tao)} τ</dd>
              </>
            ) : null}
          </dl>
          <table>
            <thead>
              <tr>
                <th>Subnet</th>
                <th>α burned</th>
                <th>In τ now</th>
              </tr>
            </thead>
            <tbody>
              {alpha.rows.map((r) => (
                <tr key={r.netuid}>
                  <td>
                    {r.name} SN{r.netuid}
                  </td>
                  <td>{tau(r.alpha, 0)} α</td>
                  <td>{r.tao !== null ? `${tau(r.tao)} τ` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <footer>
        <p>Chain data from Bittensor. TAO price from Hyperliquid.</p>
        <a href={links.hub}>Back to the hub</a>
      </footer>
    </main>
  );
}
