import { after } from "next/server";
import { freeRound, takeRound, windClock } from "@/lib/hub/clock";
import { codeTick } from "@/lib/hub/sources-code";
import { daysNoted } from "@/lib/hub/sources-deeds";
import { deskTick } from "@/lib/hub/sources-desk";
import { feedState } from "@/lib/hub/sources-feed";
import { halfTick } from "@/lib/hub/sources-half";
import { minuteTick } from "@/lib/hub/sources-minutes";
import { newsLooks, newsOn, newsTick } from "@/lib/hub/sources-news";
import { postTick } from "@/lib/hub/sources-posts";
import { signalsState } from "@/lib/hub/sources-signals";
import { factsTick } from "@/lib/hub/sources-subnet-facts";
import { getAccounts, getRepos } from "@/lib/hub/sources-subnet-pages";
import { growBook, growState } from "@/lib/hub/sources-trades";

// Called every twelve minutes by Vercel's clock (vercel.json; GitHub's until Dec 30, 2026), or by a visit when that did
// not come (lib/hub/clock.ts): makes the members' numbers again, of new readings, before
// anyone asks for them (lib/hub/ready.ts), tells Swarm's Discord about new moves over $100,000 (lib/hub/whaleAlerts.ts) and
// the members' phones about what they hold (lib/hub/bagAlerts.ts), and reads twice a day when each team last changed its
// code (lib/hub/sources-code.ts) and posted on X (lib/hub/sources-posts.ts), and each time what they posted (sources-news.ts). Then
// the subnets' own trades (sources-trades.ts), and with the time that is left the notes on who did something when
// (sources-deeds.ts): a month of them takes some thirty turns, and from then on they come with the trades.
// Anyone may call it: it takes nothing and says nothing but how it went. A second call within eight minutes only says how
// things stand (lib/hub/clock.ts, takeRound).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const HEAD = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(): Promise<Response> {
  const until = Date.now() + 100_000;
  if (!(await takeRound())) return Response.json({ soon: true, noted: await daysNoted().catch(() => null), trades: await growState().catch(() => null), feed: feedState() }, { headers: HEAD });
  try {
    const last = await windClock("whales/tick");
    const desk = await deskTick();
    // the teams' code and posts last: none of the rest waits for GitHub or X
    const code = getRepos().then((repos) => codeTick(repos, until)).catch(() => 0);
    const teams = getAccounts();
    const posts = teams.then((all) => postTick(all.map(([, handle, id]) => [handle, id]), until)).catch(() => 0);
    // the news knows whose a post is from the reading before it
    const news = posts.then(async () => newsTick(await teams, until)).catch(() => 0);
    // the subnets' trades since the last time (lib/hub/sources-trades.ts), once this is answered
    after(() => Promise.all([growBook(until + 170_000), newsLooks()]));
    // and the half hours that ended since, for the Terminal's 30m charts (lib/hub/sources-half.ts)
    after(() => halfTick().catch((e: Error) => console.warn(`[hub] half hours: ${e?.message}`)));
    // and every subnet's minutes since the last time, for its 1m charts (lib/hub/sources-minutes.ts)
    after(() => minuteTick().catch((e: Error) => console.warn(`[hub] minutes: ${e?.message}`)));
    return Response.json({ last, alerts: desk.alerts, bags: desk.bags, desks: desk.desks, subnets: await factsTick(until), noted: await daysNoted().catch(() => null), trades: await growState().catch(() => null), code: await code, ...(newsOn() ? { posts: await posts, news: await news } : { posts: "off", news: "off" }), feed: feedState(), signals: await signalsState() }, { headers: HEAD });
  } catch (e) {
    console.warn(`[hub] tick: ${(e as Error)?.message}`);
    await freeRound();
    return Response.json({ alerts: "failed" }, { status: 503, headers: HEAD });
  }
}
