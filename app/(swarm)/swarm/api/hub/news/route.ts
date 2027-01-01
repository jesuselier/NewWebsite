import { after, type NextRequest } from "next/server";
import type { NewsView, Talk } from "@/lib/hub/news";
import { within } from "@/lib/hub/cached";
import { HAVE, answerOnce } from "@/lib/hub/sameAnswer";
import { getNews, newsDue, newsLooks, newsOn, newsTick } from "@/lib/hub/sources-news";
import { getAnnounced } from "@/lib/hub/sources-signals";
import { accountsNow } from "@/lib/hub/sources-subnet-pages";
import { bigTrades, growBook } from "@/lib/hub/sources-trades";
import type { Big } from "@/lib/hub/tradeBook";
import { isMember } from "@/lib/member/request";

// The Terminal's News tile (Dec 29, 2026): what the subnets' teams post on X, what Bittensor announces on its Discord, and
// the past day's big trades. The first question is answered at once with what is kept; for one that comes again X is asked
// first (lib/hub/sources-news.ts), one server at a time, so a post made a moment ago is in this very answer (Jesus, Dec 30,
// 2026: "ideally we get the posts as they go live"). For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
/** Longer than this nobody waits for X: what it says is in the next answer. */
const WAIT_MS = 2_500;

/** What moves more slowly than X is read once a minute. */
let rest: { at: number; big: Big[]; late: boolean } | null = null;
async function getRest(now: number): Promise<{ big: Big[]; late: boolean }> {
  if (rest && now - rest.at < 60_000) return { ...rest, late: false };
  const { big, late } = await bigTrades().catch(() => ({ big: rest?.big ?? [], late: false }));
  rest = { at: now, big, late };
  return rest;
}

/** What Bittensor announced, as Discord has it now (Jesus, Jan 1, 2027: "Bittensor announcement went onto signals tab" /
 * "Should be on news"); while Discord takes long, what it said before. */
let told: Talk[] = [];
const DISCORD_MS = 1_000;
function announced(): Promise<Talk[]> {
  const asked = getAnnounced().then((now) => (told = now)).catch(() => told);
  after(() => asked);
  return within(DISCORD_MS, asked, told);
}

export async function GET(request: NextRequest): Promise<Response> {
  const began = Date.now();
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  if (newsDue()) {
    const asked = accountsNow().then((all) => newsTick(all, began + 45_000)).catch(() => 0);
    after(() => asked);
    if (request.headers.has(HAVE)) await Promise.race([asked, new Promise((done) => setTimeout(done, WAIT_MS))]);
  }
  const [view, talks, { big, late }] = await Promise.all([getNews(), announced(), getRest(began)]);
  after(() => newsLooks());
  if (late) after(() => growBook(began + 50_000));
  return answerOnce(request, { ...view, talks: [...talks, ...(view.talks ?? [])], big, ...(newsOn() ? {} : { off: true }) } satisfies NewsView, HEAD);
}
