import "server-only";
import { unstable_cache } from "next/cache";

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
  return unstable_cache(cb, keyParts, options);
};
