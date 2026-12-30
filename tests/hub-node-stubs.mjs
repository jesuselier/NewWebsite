// Stand-ins for next/cache and next/server when a test loads lib/hub/sources-net.ts in Node (tests/hub-node-hooks.mjs).
// unstable_cache logs every lookup (its key parts and arguments) and answers from the test's store (a Data Cache hit),
// else runs the function (a miss); after() keeps its callbacks. An entry in `old` is past its time: whoever asks waits
// until it was read again, as Next has it for a page that is not made yet. The log and the store live on
// globalThis.__hubStub, so the test and the loaded modules share them.
const state = (globalThis.__hubStub ??= { lookups: [], store: new Map(), old: new Set(), afters: [] });

/** The store's key for an entry: its key parts and its arguments, as Next keys an unstable_cache entry. */
export const entryKey = (keyParts, args) => `${keyParts.join(",")}|${JSON.stringify(args)}`;

export function unstable_cache(cb, keyParts, options) {
  return async (...args) => {
    state.lookups.push({ key: keyParts.join(","), args, options });
    const k = entryKey(keyParts, args);
    // no entry is two years old
    const old = state.old?.has(k) && options.revalidate < 63_072_000;
    if (state.store.has(k) && !old) return structuredClone(state.store.get(k));
    const made = await cb(...args);
    if (old && state.old.delete(k)) state.store.set(k, made);
    return made;
  };
}

export function after(fn) {
  state.afters.push(fn);
}

export function revalidateTag() {}
