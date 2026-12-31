import type { NextRequest } from "next/server";
import type { LinkBook } from "@/lib/hub/walletLinks";
import book from "@/lib/hub/walletLinksSeed.json";
import { isMember } from "@/lib/member/request";

// What connects the big wallets (Dec 31, 2026; walletLinks.ts). Asked whole by a member's browser when it opens a wallet
// (whales/_components/Links.tsx), so the wallet itself is never sent here. For Swarm members only. GET only, not for
// search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export function GET(request: NextRequest): Response {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  return Response.json(book as unknown as LinkBook, { headers: HEAD });
}
