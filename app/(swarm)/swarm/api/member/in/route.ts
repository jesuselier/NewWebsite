import { NextResponse, type NextRequest } from "next/server";
import { backTo } from "@/lib/member/paths";
import { backUrl, lockedPage, nowS, siteOrigin } from "@/lib/member/request";
import { challengeOf, flowCookie, memberCookies, memberKey, newFlow, previewSwitch, whopSettings } from "@/lib/member/session";
import { authorizeUrl } from "@/lib/member/whop";

// "Sign in with Whop" (Dec 28, 2026): sends the visitor to Whop's own sign-in page and remembers, in a signed cookie for
// 10 minutes, which page they came from. Whop sends them back to ../back. On a preview without the Whop settings it opens
// the member view straight away, so the pages can be looked at; production has no such way in. `again`: proxy.ts sent them,
// a member it needs Whop's word on, and no button was pressed.
export const dynamic = "force-dynamic";

export function GET(request: NextRequest): NextResponse {
  const home = lockedPage();
  const to = backTo(request.nextUrl.searchParams.get("to"), home);
  const key = memberKey(process.env);
  const set = whopSettings(process.env);
  if (key && previewSwitch(process.env)) {
    const res = go(request, to);
    for (const c of memberCookies(key, { u: "preview", c: nowS() })) res.cookies.set(c);
    return res;
  }
  if (!key || !set) return go(request, `${home}#error-5`);
  const flow = newFlow(to, nowS(), request.nextUrl.searchParams.get("again") === "1");
  const res = NextResponse.redirect(authorizeUrl({ clientId: set.clientId, redirectUri: backUrl(request), state: flow.s, nonce: flow.n, challenge: challengeOf(flow.v) }), 302);
  res.cookies.set(flowCookie(key, flow));
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function go(request: NextRequest, path: string): NextResponse {
  const res = NextResponse.redirect(new URL(path, siteOrigin(request)), 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
