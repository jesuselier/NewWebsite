import { NextResponse, type NextRequest } from "next/server";
import { hubLinks } from "@/lib/hub/links";
import { siteOrigin } from "@/lib/member/request";
import { goneCookies } from "@/lib/member/session";

// "Sign out" (Dec 28, 2026): a form's POST, so no link or picture on another site can do it. The visitor's Whop account
// itself stays signed in at Whop.
export const dynamic = "force-dynamic";

export function POST(request: NextRequest): NextResponse {
  const res = NextResponse.redirect(new URL(hubLinks(process.env.VERCEL_ENV).home, siteOrigin(request)), 303);
  for (const c of goneCookies()) res.cookies.set(c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
