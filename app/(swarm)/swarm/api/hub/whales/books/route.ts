import type { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isMember } from "@/lib/member/request";

// The past of the biggest wallets, read once for everybody (Dec 31, 2026; lib/hub/whaleBooks.ts). Asked whole by a member's
// browser, which looks up the wallet it opened by itself: no address comes here. For Swarm members only. GET only, not for
// search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEAD = { "X-Robots-Tag": "noindex" };
let file: Promise<Uint8Array> | null = null;

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: { ...HEAD, "Cache-Control": "private, no-store" } });
  try {
    const got = await (file ??= readFile(path.join(process.cwd(), "data", "books", "whales.bin.gz")).then((b) => new Uint8Array(b)));
    // an older one is as right as the newest: what came since is in the notes. Packed as it lies here: _member/whaleBooks.ts opens it
    return new Response(new Uint8Array(got), { headers: { ...HEAD, "Content-Type": "application/gzip", "Cache-Control": "private, max-age=604800" } });
  } catch (e) {
    file = null;
    console.warn(`[hub] whale books: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: { ...HEAD, "Cache-Control": "private, no-store" } });
  }
}
