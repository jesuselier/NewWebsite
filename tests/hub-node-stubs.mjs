// Stand-ins for next/cache and next/server when a test loads lib/hub/sources-net.ts in Node (tests/hub-node-hooks.mjs).
// unstable_cache logs every lookup (its key parts and arguments) and answers from the test's store (a Data Cache hit),
// else runs the function (a miss); after() keeps its callbacks. The log and the store live on globalThis.__hubStub, so
// the test and the loaded modules share them.
const state = (globalThis.__hubStub ??= { lookups: [], store: new Map(), afters: [] });

/** The store's key for an entry: its key parts and its arguments, as Next keys an unstable_cache entry. */
export const entryKey = (keyParts, args) => `${keyParts.join(",")}|${JSON.stringify(args)}`;

export function unstable_cache(cb, keyParts, options) {
  return async (...args) => {
    state.lookups.push({ key: keyParts.join(","), args, options });
    const k = entryKey(keyParts, args);
    if (state.store.has(k)) return structuredClone(state.store.get(k));
    return cb(...args);
  };
}

export function after(fn) {
  state.afters.push(fn);
}

export function revalidateTag() {}
