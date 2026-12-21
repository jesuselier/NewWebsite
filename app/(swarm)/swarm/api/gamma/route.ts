import { GAMMA_EVERY_S } from "@/lib/hub/gamma";
import { getGammaNow } from "@/lib/hub/sources-gamma";

// The gamma page's newest numbers (joinswarm.ai/gamma, Dec 21, 2026; lib/hub/gamma.ts GammaView): everything the page
// shows, read at the chain's finalized head, about 10 KB of JSON (about 3 KB compressed). The page's browser asks once
// it runs and then every GAMMA_EVERY_S while its tab is visible (GammaBoard.tsx); the CDN keeps an answer that long and
// serves it as long again while it asks for a new one, so however many tabs are open this runs about once per
// GAMMA_EVERY_S per CDN region: one read is about 6 s of waiting on the chain's public node and 0.07 s of computing.
// Not ISR: no page save is spent on it (the page itself is saved once an hour). Served at /swarm/api/gamma because
// next.config.ts sends every other new joinswarm.ai path to the 404 page.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FRESH = `public, s-maxage=${GAMMA_EVERY_S}, stale-while-revalidate=${GAMMA_EVERY_S}`;

export async function GET(): Promise<Response> {
  const view = await getGammaNow().catch((error) => {
    console.warn(`[hub] gamma now not read: ${(error as Error)?.message}`);
    return null;
  });
  return new Response(JSON.stringify(view), {
    status: view ? 200 : 503,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": view ? FRESH : "public, s-maxage=30",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
