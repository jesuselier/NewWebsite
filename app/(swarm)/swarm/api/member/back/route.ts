import { NextResponse, type NextRequest } from "next/server";
import { backUrl, lockedPage, nowS, siteOrigin } from "@/lib/member/request";
import { FLOW_COOKIE, goneCookies, goneFlow, memberCookies, memberKey, readFlow, same, whopSettings } from "@/lib/member/session";
import { errorNumber, memberNow, whoSignedIn } from "@/lib/member/whop";

// Whop's answer to a sign-in (Dec 28, 2026). It counts only with the cookie ../in set in this same browser. Then two
// questions on the server: who is this, and are they a Swarm member now? Yes: the member cookie, and back to the page they
// were on. No: the locked page says so. Only the Whop user id is kept, in the visitor's own cookie; Whop's tokens are not.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const key = memberKey(process.env);
  const set = whopSettings(process.env);
  const flow = readFlow(key, request.cookies.get(FLOW_COOKIE)?.value, nowS());
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!key || !set || !flow || !code || !state || !same(state, flow.s)) return go(request, `${lockedPage()}#try-again`);
  let answer: Awaited<ReturnType<typeof memberNow>>;
  let user: string;
  try {
    const who = await whoSignedIn({ clientId: set.clientId, clientSecret: set.clientSecret, redirectUri: backUrl(request), code, verifier: flow.v, nonce: flow.n });
    user = who.user;
    answer = await memberNow({ ...who, products: set.products, apiKey: set.apiKey });
  } catch (error) {
    console.error(`[member] sign-in: ${(error as Error)?.message}`);
    return go(request, `${lockedPage()}#error-${errorNumber(error)}`);
  }
  if (answer !== "yes") {
    const res = go(request, `${lockedPage()}#${answer === "no" ? "no-swarm" : `error-${errorNumber(answer)}`}`);
    for (const c of goneCookies()) res.cookies.set(c);
    return res;
  }
  const res = go(request, flow.t);
  for (const c of memberCookies(key, { u: user, c: nowS() })) res.cookies.set(c);
  return res;
}

function go(request: NextRequest, path: string): NextResponse {
  const res = NextResponse.redirect(new URL(path, siteOrigin(request)), 302);
  res.cookies.set(goneFlow());
  res.headers.set("Cache-Control", "no-store");
  return res;
}
