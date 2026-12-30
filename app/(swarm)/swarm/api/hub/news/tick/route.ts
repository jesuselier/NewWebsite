import { phoneTick } from "@/lib/hub/bagAlerts";
import { windClock } from "@/lib/hub/clock";
import { dayState, feedState } from "@/lib/hub/sources-feed";
import { newsDue, newsOn, newsTick } from "@/lib/hub/sources-news";
import { accountsNow, getSubnetNames } from "@/lib/hub/sources-subnet-pages";
import { talkOn, talkState, talkTick } from "@/lib/hub/sources-talk";

// Called every minute by Vercel's clock (vercel.json), so what the teams post on X reaches Discord's #subnet-feed when no
// member has the news open either (Dec 30, 2026), and now and then for what they wrote on Discord (sources-talk.ts). It also
// tells the members' phones of a new signal, and of a price they set (bagAlerts.ts). Anyone may call it: it takes nothing,
// says nothing but how it went, and a second call finds the turn taken (lib/hub/sources-news.ts).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(): Promise<Response> {
  // first of all, and beside the rest: a signal is worth most in its first minute
  const phones = phoneTick(getSubnetNames);
  if (!newsOn() && !talkOn()) return Response.json({ news: "off", phones: await phones }, { headers: HEAD });
  const last = await windClock("news/tick");
  // this server asked X a moment ago for a member
  const news = newsDue() ? await accountsNow().then((all) => newsTick(all, Date.now() + 15_000)).catch(() => 0) : 0;
  await talkTick(Date.now() + 25_000);
  return Response.json({ last, news, feed: feedState(), day: dayState(), talk: talkState(), phones: await phones }, { headers: HEAD });
}
