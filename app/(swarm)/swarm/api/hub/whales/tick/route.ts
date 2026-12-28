import { getWhaleView } from "@/lib/hub/sources-subnet-pages";
import { whaleAlerts } from "@/lib/hub/whaleAlerts";

// Called every half hour by .github/workflows/whale-alerts.yml (Dec 28, 2026): looks for new moves over $100,000 and tells
// Swarm's Discord (lib/hub/whaleAlerts.ts). Anyone may call it: it takes nothing, says nothing but how it went, and a
// second call finds nothing left to tell. Whale watch's own numbers are kept half an hour, so calling it more often
// reads nothing more.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(): Promise<Response> {
  try {
    const view = await getWhaleView();
    return Response.json({ alerts: view ? await whaleAlerts(view) : "no answer from the chain" }, { headers: HEAD });
  } catch (e) {
    console.warn(`[hub] whale alerts: ${(e as Error)?.message}`);
    return Response.json({ alerts: "failed" }, { status: 503, headers: HEAD });
  }
}
