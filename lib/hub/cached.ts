import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";

/**
 * unstable_cache with a key that survives deploys. Next keys an entry by the function's source text (cb.toString())
 * plus its key parts and arguments, and the production build minifies server code, so the same function compiles to
 * new text whenever anything else in its chunk changes: every deploy would start the hub's Data Cache over (for the
 * archive's day entries, 30 cold reads). Here the function's text is pinned to its key parts, so an entry is shared
 * across deploys until its key's version changes (the "-v3" in "hub-bittensor-v3"): bump it whenever what a function
 * stores changes shape or meaning.
 */
export const cached: typeof unstable_cache = (cb, keyParts, options) => {
  if (!keyParts || !keyParts.length) throw new Error("cached: key parts are required (they are the entry's key)");
  Object.defineProperty(cb, "toString", { value: () => `hub-cache:${keyParts.join(",")}`, configurable: true });
  const fresh = unstable_cache(cb, keyParts, options);
  // the same entry whatever its age; a throw is never kept, so a missing one stays missing
  const none = async (): Promise<never> => Promise.reject(new Error("cached: no entry yet"));
  Object.defineProperty(none, "toString", { value: () => cb.toString(), configurable: true });
  const last = unstable_cache(none as unknown as typeof cb, keyParts, { ...options, revalidate: YEAR_S });
  const quick = async (...args: Parameters<typeof cb>) => {
    const now = fresh(...args);
    if (!hurry().on || typeof options?.revalidate !== "number") return now;
    const first = await Promise.race([now.then((v: unknown) => ({ v }), () => null), new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS))]);
    return first ? first.v : last(...args).catch(() => now);
  };
  return quick as unknown as typeof cb;
};

const YEAR_S = 31_536_000;
const WAIT_MS = 500;
const hurry = cache(() => ({ on: false }));

/** The pages this server has made: from the second time on nobody waits, as the copy before is handed out meanwhile. */
const made = new Set<string>();

/**
 * For a page somebody is waiting for (Jesus, Dec 28, 2026: "When I clicked on reax in all subnets it took forever to
 * load"). A page that is not made yet waits, by Next's rule, until every reading past its time was read again (8 s for the
 * wallets alone). A page that calls this first gets the last reading after half a second; the new one is kept when it
 * comes, for the copy made after this one. Lasts for one render.
 */
export function quickly(page: string): void {
  if (made.has(page)) return;
  made.add(page);
  hurry().on = true;
}
