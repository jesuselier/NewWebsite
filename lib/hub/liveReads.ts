// The live endpoint's two reads, gated per server instance (app/(swarm)/swarm/api/hub/live, wired in
// lib/hub/sources-live.ts). Pure: no run-time imports; the reads are handed in, so the tests drive every path (a
// failing source, a hanging one, a crowd of requests) with fakes.
//
// The numbers live in the instance's own memory and nowhere else. Until Dec 28, 2026 each read was a Data Cache entry
// (5 s and 12 s): with one tab open around the clock that is 17,280 + 7,200 cache writes a day, about 730,000 a month,
// against the 200,000 Vercel's free plan allows. The CDN's copy (5 s) already keeps the endpoint to a run or so per 5 s
// per region, so an instance reads the sources itself: at most once per window, one read at a time; every request in
// between gets its last good read.
//
// Why a deadline: the browser gives a request LIVE_TIMEOUT_MS (8 s, lib/hub/live.ts). A source that hangs must not cost
// the other part too, so the endpoint answers by ANSWER_BY_MS with whatever is ready (the last good read of a part
// still on its way); the slow read carries on and its result serves the next request.

/** At most one read of the mids per instance in this window. */
export const MIDS_EVERY_MS = 5_000;
/** At most one read of the chain per instance in this window (one block). */
export const CHAIN_EVERY_MS = 12_000;
/** The endpoint answers by then with what it has (the browser gives up at 8 s). */
export const ANSWER_BY_MS = 5_500;

/** At most one read of TAO's hourly candles per instance in this window. */
export const HOURS_EVERY_MS = 60_000;

/** `tao`: its hourly candles over the last day, oldest first (start, open, high, low, close), when they were read. */
export type LiveMidsRead = { t: number; mids: Record<string, number>; tao?: readonly (readonly number[])[] };
export type LiveChainRead<P> = { t: number; block: number; prices: P };

export type LiveReadDeps<P> = {
  /** One allMids read. */
  readMids: () => Promise<LiveMidsRead>;
  /** One read of the newest finalized block's prices. */
  readChain: () => Promise<LiveChainRead<P>>;
  now?: () => number;
  warn?: (message: string) => void;
};

/** One slower read an instance keeps: asked at most once in `every` ms and never twice at once; a failed one keeps the last good. */
export function keptRead<T>(read: () => Promise<T>, every: number, warn: (message: string) => void = () => {}, now: () => number = Date.now) {
  let last: T | null = null;
  let at = -Infinity;
  let ask: Promise<T | null> | null = null;
  return {
    last: () => last,
    get(): Promise<T | null> {
      if (ask) return ask;
      if (now() - at < every) return Promise.resolve(last);
      at = now();
      ask = (async () => {
        try {
          last = await read();
        } catch (error) {
          warn((error as Error)?.message);
        }
        return last;
      })().finally(() => {
        ask = null;
      });
      return ask;
    },
  };
}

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
 * first), asking their source at most once per window and never twice at once; `get()` both, by ANSWER_BY_MS.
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
        const got = await deps.readMids();
        if (!mids || got.t > mids.t) mids = got;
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
        const got = await deps.readChain();
        // never back to an older block (the second node can be a block behind the first)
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
