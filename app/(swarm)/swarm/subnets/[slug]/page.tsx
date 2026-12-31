import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { forNow, quickly } from "@/lib/hub/cached";
import { hubLinks } from "@/lib/hub/links";
import { getSubnetNames, getSubnetPage } from "@/lib/hub/sources-subnet-pages";
import { slugNetuid, slugPair } from "@/lib/hub/subnetPages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import MembersPage from "../../_member/MembersPage";
import SubnetOne from "../_views/SubnetOne";

// One subnet: joinswarm.ai/subnets/64-chutes. The number decides the page; an address with an old name goes to the new
// one. Made on the first visit, then kept ten minutes (ISR). None is made at build: a page throws when the chain does not
// answer, so the last good copy stays up, and in a build that would stop the whole site's deploy (Dec 27, 2026).
// Two numbers are two subnets side by side (joinswarm.ai/subnets/51-vs-64, Dec 27, 2026), for members, kept out of search: there are
// ten thousand of them and each says what the two pages say.
export const revalidate = 600;
export const maxDuration = 60;

type Props = { params: Promise<{ slug: string }> };

const IMAGE = { url: "/brand/swarm/social/swarm-subnets-share-1200x630.png?v=3", width: 1200, height: 630, type: "image/png", alt: "Bittensor subnets: prices, real charts and what each one does" };

export function generateStaticParams(): { slug: string }[] {
  return [];
}

async function load({ params }: Props) {
  const { slug } = await params;
  quickly(`free ${slug}`);
  const n = slugNetuid(slug);
  return { slug, view: n === null ? null : await getSubnetPage(n) };
}

/** Two subnets' names, for an address that compares them: only members see the comparison itself. */
async function loadPair({ params }: Props): Promise<{ pair: [number, number]; names: [string, string] | null } | null> {
  const pair = slugPair((await params).slug);
  if (!pair) return null;
  const rows = pair[0] === pair[1] ? [] : await getSubnetNames();
  const [a, b] = pair.map((n) => rows.find((r) => r.n === n)?.name);
  return { pair, names: a && b ? [a, b] : null };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const two = await loadPair(props);
  if (two?.names) {
    const [a, b] = two.names;
    const title = `${a} vs ${b}: Two Bittensor Subnets Side by Side | Swarm`;
    const description = `${a} next to ${b}: trade or hold score, revenue, inflation, price and who could sell. For Swarm members.`;
    return { title, description, robots: { index: false, follow: true }, openGraph: { siteName: "Swarm", type: "website", title, description, images: [IMAGE] }, twitter: { card: "summary_large_image", creator: "@JesusMartinez", title, description, images: [IMAGE] } };
  }
  const { view } = await load(props);
  if (!view) return { title: "Subnet not found | Swarm", robots: { index: false } };
  const title = `${view.name} (Subnet ${view.n}): Price, Chart and What It Does | Swarm`;
  const description = view.story
    ? `${view.story.line} The ${view.name} token's live price, real candlestick chart and what the project does, in plain words.`
    : `${view.name} is Bittensor subnet ${view.n}. Its live price, real candlestick chart, market cap and volume.`;
  const url = `/subnets/${view.slug}`;
  // its own picture with the price now (api/hub/subnet/[netuid]/card); a new address every time this page is made, so
  // an app that keeps pictures by address shows the price of the day it was shared
  const image =
    view.server.tao !== null && view.server.taoUsd !== null
      ? { url: `/swarm/api/hub/subnet/${view.n}/card?t=${Math.floor(view.server.at / 60_000)}`, width: 1200, height: 630, type: "image/png", alt: `${view.name}, Bittensor subnet ${view.n}: its price and 30 days of candles` }
      : IMAGE;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: view.story !== null && !view.story.quiet, follow: true, "max-image-preview": "large" },
    openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title, description, url, images: [image] },
    twitter: { card: "summary_large_image", creator: "@JesusMartinez", title, description, images: [image] },
  };
}

function jsonLd(view: { n: number; name: string; slug: string; line: string | null }): string {
  const keep = structuredData["@graph"].filter((x) => x["@type"] === "WebSite" || x["@type"] === "Organization" || x["@type"] === "Person");
  const url = `${SWARM_ORIGIN}/subnets/${view.slug}`;
  const page = {
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: `${view.name}, Bittensor subnet ${view.n}`,
    ...(view.line ? { description: view.line } : {}),
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
  };
  const crumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Swarm", item: `${SWARM_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "Bittensor subnets", item: `${SWARM_ORIGIN}/subnets` },
      { "@type": "ListItem", position: 3, name: view.name, item: url },
    ],
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page, crumbs] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function SubnetPage(props: Props) {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const two = await loadPair(props);
  if (two?.names) return <MembersPage title={`${two.names[0]} vs ${two.names[1]}`} here="subnets" links={links} back={`${links.subnets}/${two.pair.join("-vs-")}`} />;
  if (two) {
    if (two.pair[0] === two.pair[1]) permanentRedirect(`${links.subnets}/${two.pair[0]}`);
    notFound();
  }
  const { slug, view } = await load(props);
  if (!view) notFound();
  if (slug !== view.slug) permanentRedirect(`${links.subnets}/${view.slug}`);
  await forNow();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...view, line: view.story?.line ?? null }) }} />
      <SubnetOne view={view} links={links} renderedAt={renderedAt} />
    </>
  );
}
