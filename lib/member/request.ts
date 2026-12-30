import "server-only";
import type { NextRequest } from "next/server";
import { hubLinks } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { MEMBER_COOKIE, memberKey, readSession, stillGood } from "./session";

// Swarm members only (Dec 28, 2026): what the sign-in's routes and the members' data routes share.

/** This site's own address: always joinswarm.ai's in production, whatever host a request names. */
export const siteOrigin = (request: NextRequest): string => (process.env.VERCEL_ENV === "production" ? SWARM_ORIGIN : request.nextUrl.origin);
/** Where Whop sends a sign-in back to. The same address must be in the Whop app's settings, letter for letter. */
export const backUrl = (request: NextRequest): string => `${siteOrigin(request)}/swarm/api/member/back`;
export const lockedPage = (): string => hubLinks(process.env.VERCEL_ENV).hub;

export const nowS = (): number => Math.floor(Date.now() / 1000);

/** Is this request a member's? For a data route that answers members only. The daily question to Whop is proxy.ts's. */
export const isMember = (request: NextRequest): boolean => memberId(request) !== null;

/** The signed-in member's Whop user id ("preview" on a preview without Whop), or null for anyone else. */
export function memberId(request: NextRequest): string | null {
  const t = nowS();
  const s = readSession(memberKey(process.env), request.cookies.get(MEMBER_COOKIE)?.value, t);
  return s !== null && stillGood(s, t) ? s.u : null;
}
