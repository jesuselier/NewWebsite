import { NextResponse, type NextRequest } from "next/server";
import { memberPath } from "@/lib/member/paths";
import { MEMBER_COOKIE, memberCookies, memberKey, pagesPass, readSession, recheckDue, stillGood, whopSettings } from "@/lib/member/session";
import { hasAccess } from "@/lib/member/whop";

// Swarm members only (Jesus, Dec 28, 2026: "How can we get the website by our whop subscription? Gate";
// design-lab/landing/HUB-NOTES.md "Dec 28, 2026: Members"). The page at an address is the free one and holds nothing of
// the member one, so a request that never comes through here sees only the free page. A signed-in member's request is
// shown the member version of the same address (app/(swarm)/swarm/m/[pass]), and once a day Whop is asked again whether
// they still are one. Nobody without the cookie costs a run: the matcher asks for it first.
// Whoever has the cookie is not asked to sign in by a page (Jesus, Dec 30, 2026: "Once I've signed in through whop it keeps
// asking me to sign in again"): where our key gets no yes, Whop is asked through their own sign-in there (askAgain).

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  // the member pages' own address, asked for from outside: there is no such page
  if (/^\/swarm\/m(?:\/|$)/i.test(decoded(pathname))) return NextResponse.rewrite(new URL("/swarm/page-not-found", request.url));
  // the other site this app serves has no member pages
  if (!/^(?:(?:www\.)?joinswarm\.ai|localhost|[a-z0-9-]+\.vercel\.app)(?::\d+)?$/i.test(request.headers.get("host") ?? "")) return NextResponse.next();
  const key = memberKey(process.env);
  const pass = pagesPass(process.env);
  const nowS = Math.floor(Date.now() / 1000);
  const session = readSession(key, request.cookies.get(MEMBER_COOKIE)?.value, nowS);
  // a member who comes to joinswarm.ai itself sees what they hold first (Jesus, Dec 28, 2026: "make it the first thing
  // people see on swarm"): the front page is for people who are not in yet. The logo on every page leads here too. One who
  // was away for days goes there too: it is /portfolio that asks Whop about them
  if (pathname === "/") {
    if (!ours(request)) return NextResponse.next();
    // one who went on to the Terminal without a wallet begins there (portfolio/_components/home.ts)
    const first = NextResponse.redirect(new URL(request.cookies.get("swarm_home")?.value === "terminal" ? "/terminal" : "/portfolio", request.url), 307);
    first.headers.set("Cache-Control", "private, no-store");
    return first;
  }
  const to = pass && memberPath(pathname, pass);
  if (!key || !to) return NextResponse.next();
  if (!session) return askAgain(request);

  let now = session;
  let changed = false;
  if (recheckDue(session, nowS)) {
    const set = whopSettings(process.env)!;
    const answer = await hasAccess(session.u, set.products, set.apiKey, fetch, 4_000);
    if (answer === "no") return askAgain(request);
    now = answer === "yes" ? { u: session.u, c: nowS } : { ...session, r: nowS };
    changed = true;
  }
  if (!stillGood(now, nowS)) return askAgain(request);
  const url = request.nextUrl.clone();
  url.pathname = to;
  const out = NextResponse.rewrite(url);
  // a page for members is nobody else's: no cache on the way may keep it
  out.headers.set("Cache-Control", "private, no-cache, must-revalidate");
  if (changed) for (const c of memberCookies(key, now)) out.cookies.set(c);
  return out;
}

/** A page's address opened, not a page's own request for a newer copy (KeepFresh.tsx). Browsers from before 2023 do not say. */
function opened(request: NextRequest): boolean {
  return (request.headers.get("sec-fetch-dest") ?? "document") === "document";
}

/** joinswarm.ai's own front page, opened as a page (on a preview "/" is the other site's). */
function ours(request: NextRequest): boolean {
  return /^(?:www\.)?joinswarm\.ai$/i.test(request.headers.get("host") ?? "") && opened(request);
}

/**
 * A cookie of ours without a yes from Whop to go with it: our key was told no, or got no answer for days, or the cookie
 * was signed with an earlier key. The person's own sign-in at Whop is asked then, as when they first came in. Whop sends a
 * person who has approved this site before straight back (docs.whop.com/developer/guides/oauth, "without needing to confirm
 * twice"), so a member sees no sign-in; for anyone else api/member/back takes the cookie away and says why. Nothing of a
 * member's page is given out before that. An open page's own request is refused, and Next then opens the address anew; so is
 * a browser's that asks ahead of a click.
 */
function askAgain(request: NextRequest): NextResponse {
  const res = opened(request) && !request.headers.get("sec-purpose")?.includes("prefetch")
    ? NextResponse.redirect(new URL(`/swarm/api/member/in?to=${encodeURIComponent(request.nextUrl.pathname)}&again=1`, request.url), 307)
    : new NextResponse(null, { status: 401 });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// plain strings only: Next reads them at build time (tests/member.test.mjs holds the cookie's name to lib/member/session.ts)
export const config = {
  matcher: [
    "/swarm/m/:path*",
    { source: "/", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/hub", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/whales", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/trending", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/portfolio", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/affiliate", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/crypto", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/terminal", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/subnets/:path*", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/hub", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/whales", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/trending", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/portfolio", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/affiliate", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/crypto", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/terminal", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
    { source: "/swarm/subnets/:path*", has: [{ type: "cookie", key: "__Host-swarm-member" }] },
  ],
};
