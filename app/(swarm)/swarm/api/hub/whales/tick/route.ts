import { windClock } from "@/lib/hub/clock";
import { deskTick } from "@/lib/hub/sources-desk";
import { factsTick } from "@/lib/hub/sources-subnet-facts";

// Called every half hour by .github/workflows/whale-alerts.yml (Dec 28, 2026), or by a visit when that did not come
// (lib/hub/clock.ts): makes the members' numbers again before
// anyone asks for them (lib/hub/ready.ts), tells Swarm's Discord about new moves over $100,000 (lib/hub/whaleAlerts.ts) and
// the members' phones about what they hold (lib/hub/bagAlerts.ts).
// Anyone may call it: it takes nothing, says nothing but how it went, and a second call finds nothing left to do.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(): Promise<Response> {
  const until = Date.now() + 45_000;
  try {
    await windClock();
    const desk = await deskTick();
    return Response.json({ alerts: desk.alerts, bags: desk.bags, desks: desk.desks, subnets: await factsTick(until) }, { headers: HEAD });
  } catch (e) {
    console.warn(`[hub] tick: ${(e as Error)?.message}`);
    return Response.json({ alerts: "failed" }, { status: 503, headers: HEAD });
  }
}
