import { getPrice } from "@/lib/hub/sources-price";
import { priceText } from "@/lib/hub/subnetView";
import { shareCard } from "../../shareCard";

// The front page's share picture (Dec 28, 2026, drawn by api/hub/shareCard.tsx): TAO's price now over its last 30 days.
// The numbers are the page's own, every source cached.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** TAO's own letter, as whale watch and the terminal draw it. */
const TAU = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="92" height="92" viewBox="0 0 92 92"><rect width="92" height="92" fill="#EEEBE4"/><path d="M25 31h42M47 31v24c0 7 4.5 10 11.5 7.5" fill="none" stroke="#0B0B0D" stroke-width="8" stroke-linecap="round"/></svg>').toString("base64")}`;

export async function GET(): Promise<Response> {
  const p = await getPrice();
  if (!p) return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });
  const from = (label: string, was: number | null) => (was ? [{ label, d: p.usd / was - 1 }] : []);
  return shareCard({
    mark: TAU,
    letters: "T",
    name: "Bittensor",
    line: "TAO price",
    price: priceText(p.usd, "usd"),
    moves: [...from("24 hours", p.ago.day), ...from("7 days", p.ago.week), ...from("30 days", p.ago.month)],
    bars: p.art.slice(-30),
    where: "joinswarm.ai",
  });
}
