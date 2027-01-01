"use client";

import { rawOfAddress } from "@/lib/hub/tape";
import type { Kept } from "@/lib/hub/walletBook";
import { bookKey, bookOf } from "@/lib/hub/whaleBooks";

// The biggest wallets' past, which came with the site (Dec 31, 2026; lib/hub/whaleBooks.ts): one file for everybody, asked
// for whole. Which wallet somebody opens is looked up in it here.

/** So long an opened wallet waits for it, before it is read from the chain. On a slow line the file goes on coming, for the next one. */
const WAIT_MS = 6_000;
const MOST_MS = 40_000;
/** A browser keeps it for a week: a new file needs a new number here to be asked for. */
const FILE = "/swarm/api/hub/whales/books?v=2";
/** It comes packed (gzip) and is opened here: Next takes the header off that would have the browser do it. A browser that can't reads the wallet as ever. */
async function opened(r: Response): Promise<Uint8Array | null> {
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : b;
}
let file: Promise<Uint8Array | null> | null = null;
export const whaleBooks = (): Promise<Uint8Array | null> =>
  (file ??= fetch(FILE, { signal: AbortSignal.timeout(MOST_MS) }).then(opened).catch(() => null).then((got) => {
    // asked for again when the next wallet is opened
    if (!got) file = null;
    return got;
  }));
/** A big wallet's past as far as it came with the site; null: it isn't one of them, or the file did not come. */
export async function bookOfWhale(w: string): Promise<Kept | null> {
  try {
    const all = await Promise.race([whaleBooks(), new Promise<null>((r) => setTimeout(r, WAIT_MS, null))]);
    return all && bookOf(all, bookKey(rawOfAddress(w)));
  } catch {
    return null;
  }
}
