import { NextResponse, type NextRequest } from "next/server";
import { memberPath } from "@/lib/member/paths";
import { MEMBER_COOKIE, goneCookies, memberCookies, memberKey, pagesPass, readSession, recheckDue, stillGood, whopSettings } from "@/lib/member/session";
import { hasAccess } from "@/lib/member/whop";

// Swarm members only (Jesus, Dec 28, 2026: "How can we get the website by our whop subscription? Gate";
// design-lab/landing/HUB-NOTES.md "Dec 28, 2026: Members"). The page at an address is the free one and holds nothing of
// the member one, so a request that never comes through here sees only the free page. A signed-in member's request is
// shown the member version of the same address (app/(swarm)/swarm/m/[pass]), and once a day Whop is asked again whether
// they still are one. Nobody without the cookie costs a run: the matcher asks for it first.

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
  // people see on swarm"); from one of our own pages the same address stays the price page they asked for
  if (pathname === "/") {
    if (!session || !stillGood(session, nowS) || !arrives(request)) return NextResponse.next();
    const first = NextResponse.redirect(new URL("/portfolio", request.url), 307);
    first.headers.set("Cache-Control", "private, no-store");
    return first;
  }
  const to = pass && memberPath(pathname, pass);
  if (!key || !to) return NextResponse.next();
  if (!session) return clear(NextResponse.next());

  let now = session;
  let changed = false;
  if (recheckDue(session, nowS)) {
    const set = whopSettings(process.env)!;
    const answer = await hasAccess(session.u, set.products, set.apiKey, fetch, 4_000);
    if (answer === "no") return clear(NextResponse.redirect(new URL(`${pathname}#no-swarm`, request.url), 307));
    now = answer === "yes" ? { u: session.u, c: nowS } : { ...session, r: nowS };
    changed = true;
  }
  if (!stillGood(now, nowS)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = to;
  const out = NextResponse.rewrite(url);
  // a page for members is nobody else's: no cache on the way may keep it
  out.headers.set("Cache-Control", "private, no-cache, must-revalidate");
  if (changed) for (const c of memberCookies(key, now)) out.cookies.set(c);
  return out;
}

/** joinswarm.ai typed, bookmarked, or opened from another site or app. */
function arrives(request: NextRequest): boolean {
  return /^(?:www\.)?joinswarm\.ai$/i.test(request.headers.get("host") ?? "") && /^(?:none|cross-site)$/.test(request.headers.get("sec-fetch-site") ?? "") && request.headers.get("sec-fetch-dest") === "document";
}

function clear(res: NextResponse): NextResponse {
  for (const c of goneCookies()) res.cookies.set(c);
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
