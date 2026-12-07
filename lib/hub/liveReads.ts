// The live endpoint's two reads, gated per server instance (app/(swarm)/swarm/api/hub/live, wired in
// lib/hub/sources-live.ts). Pure: no run-time imports; the reads are handed in, so the tests drive every path (a cold
// cache, a failing source, a hanging one, a crowd of requests) with fakes.
//
// Why a gate in front of the Data Cache entries: unstable_cache has no cross-request dedupe. Every request that finds
// an entry past its revalidate starts its own background refresh, so without the CDN in front (a deploy purges it, and
// each region misses on its own) the source calls grow with the request rate (Dec 7, 2026, next start, 10 parallel
// clients: 105 allMids and 40 chain reads in a minute). Here each instance asks each entry at most once per window
// (MIDS_EVERY_MS, CHAIN_EVERY_MS), one ask at a time; every request in between gets this instance's last good read.
//
// Why a deadline: the browser gives a request LIVE_TIMEOUT_MS (8 s, lib/hub/live.ts). A source that hangs on a cold
// cache must not cost the other part too, so the endpoint answers by ANSWER_BY_MS with whatever is ready (the last good
// read of a part still on its way); the slow read carries on and its result serves the next request.

/** At most one ask of the mids entry per instance in this window (the entry's revalidate, 5 s). */
export const MIDS_EVERY_MS = 5_000;
/** At most one ask of the chain entry per instance in this window (the entry's revalidate, 12 s: one block). */
export const CHAIN_EVERY_MS = 12_000;
/** Mids older than this (an entry left from a quiet spell) are read again directly, once, before answering. */
export const MIDS_STALE_MS = 20_000;
/** The endpoint answers by then with what it has (the browser gives up at 8 s). */
export const ANSWER_BY_MS = 5_500;

export type LiveMidsRead = { t: number; mids: Record<string, number> };
export type LiveChainRead<P> = { t: number; block: number; prices: P };

export type LiveReadDeps<P> = {
  /** The mids' Data Cache entry (it may hand back an old value and refresh itself after). */
  midsCached: () => Promise<LiveMidsRead>;
  /** One direct allMids read (when the entry's value is too old). */
  readMids: () => Promise<LiveMidsRead>;
  /** The chain's Data Cache entry. */
  chainCached: () => Promise<LiveChainRead<P>>;
  now?: () => number;
  warn?: (message: string) => void;
};

const newer = <T extends { t: number }>(a: T | null, b: T | null): T | null => (!a ? b : !b ? a : b.t > a.t ? b : a);

/** `p`, or the fallback's value once `ms` have passed without an answer (p keeps running). */
export function answerBy<T>(p: Promise<T>, ms: number, fallback: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback()), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/**
 * One instance's live reads. `mids()` and `chain()` return the newest good read this instance has (null before its
 * first), asking their entry at most once per window and never twice at once; `get()` both, by ANSWER_BY_MS.
 */
export function liveReads<P>(deps: LiveReadDeps<P>) {
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? (() => {});
  let mids: LiveMidsRead | null = null;
  let chain: LiveChainRead<P> | null = null;
  let midsAt = -Infinity;
  let chainAt = -Infinity;
  let midsAsk: Promise<LiveMidsRead | null> | null = null;
  let chainAsk: Promise<LiveChainRead<P> | null> | null = null;

  function readMidsNow(): Promise<LiveMidsRead | null> {
    if (midsAsk) return midsAsk;
    if (now() - midsAt < MIDS_EVERY_MS) return Promise.resolve(mids);
    midsAt = now();
    midsAsk = (async () => {
      try {
        mids = newer(mids, await deps.midsCached());
      } catch (error) {
        // a cold entry whose read failed: that was the direct read already, so no second one now
        warn(`live mids: ${(error as Error)?.message}`);
        return mids;
      }
      if (mids && now() - mids.t < MIDS_STALE_MS) return mids;
      // a quiet spell left only an old entry (it refreshes itself meanwhile): one direct read
      try {
        mids = newer(mids, await deps.readMids());
      } catch (error) {
        warn(`live mids: ${(error as Error)?.message}`);
      }
      return mids;
    })().finally(() => {
      midsAsk = null;
    });
    return midsAsk;
  }

  function readChainNow(): Promise<LiveChainRead<P> | null> {
    if (chainAsk) return chainAsk;
    if (now() - chainAt < CHAIN_EVERY_MS) return Promise.resolve(chain);
    chainAt = now();
    chainAsk = (async () => {
      try {
        const got = await deps.chainCached();
        // never back to an older block (an entry another instance wrote from a node a block behind)
        if (!chain || got.block >= chain.block) chain = got;
      } catch (error) {
        warn(`live alpha: ${(error as Error)?.message}`);
      }
      return chain;
    })().finally(() => {
      chainAsk = null;
    });
    return chainAsk;
  }

  return {
    mids: readMidsNow,
    chain: readChainNow,
    /** Both parts by ANSWER_BY_MS: a part still on its way gives this instance's last good read (or null). */
    get(): Promise<[LiveMidsRead | null, LiveChainRead<P> | null]> {
      return Promise.all([answerBy(readMidsNow(), ANSWER_BY_MS, () => mids), answerBy(readChainNow(), ANSWER_BY_MS, () => chain)]);
    },
  };
}
