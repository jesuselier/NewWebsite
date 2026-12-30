import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { forNow, quickly } from "@/lib/hub/cached";
import { hubLinks } from "@/lib/hub/links";
import { getMemberSubnetPage, getSubnetPair } from "@/lib/hub/sources-subnet-pages";
import { slugNetuid, slugPair } from "@/lib/hub/subnetPages";
import { pagesPass } from "@/lib/member/session";
import SubnetOne from "../../../../subnets/_views/SubnetOne";
import SubnetPair from "../../../../subnets/_views/SubnetPair";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
export const revalidate = 1800;
export const maxDuration = 60;

type Props = { params: Promise<{ pass: string; slug: string }> };

export function generateStaticParams(): { pass: string; slug: string }[] {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pass, slug } = await params;
  const robots = { index: false, follow: false };
  if (pass !== pagesPass(process.env)) return { title: "Swarm", robots };
  quickly(slug);
  const pair = slugPair(slug);
  if (pair && pair[0] !== pair[1]) {
    const two = await getSubnetPair(...pair);
    return { title: two ? `${two.a.name} vs ${two.b.name} | Swarm` : "Swarm", robots };
  }
  const n = slugNetuid(slug);
  const view = n === null ? null : await getMemberSubnetPage(n);
  return { title: view ? `${view.name} (Subnet ${view.n}) | Swarm` : "Swarm", robots };
}

function now() {
  return Date.now();
}

export default async function MemberSubnet({ params }: Props) {
  const { pass, slug } = await params;
  if (pass !== pagesPass(process.env)) notFound();
  quickly(slug);
  const links = hubLinks(process.env.VERCEL_ENV);
  const pair = slugPair(slug);
  if (pair) {
    if (pair[0] === pair[1]) permanentRedirect(`${links.subnets}/${pair[0]}`);
    const two = await getSubnetPair(...pair);
    if (!two) notFound();
    return <SubnetPair view={two} links={links} soon={await forNow()} />;
  }
  const n = slugNetuid(slug);
  const view = n === null ? null : await getMemberSubnetPage(n);
  if (!view) notFound();
  if (slug !== view.slug) permanentRedirect(`${links.subnets}/${view.slug}`);
  return <SubnetOne view={view} member={view} links={links} renderedAt={now()} soon={await forNow()} />;
}
