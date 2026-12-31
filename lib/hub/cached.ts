import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { unstable_cache } from "next/cache";
import { after } from "next/server";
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
  const key = `hub-cache:${keyParts.join(",")}`;
  const every = typeof options?.revalidate === "number" ? options.revalidate : null;
  const idOf = (args: unknown[]) => `${keyParts.join(",")} ${JSON.stringify(args)}`;
  // what is read again for somebody who has time is remembered here: Next hands him the entry before it
  const read = (...args: Parameters<typeof cb>) => {
    const job = cb(...args);
    if (rush.getStore()?.wait && every !== null && every <= SOON_S) {
      for (const [id, { at }] of runs) if (Date.now() - at >= READING_MS) runs.delete(id);
      runs.set(idOf(args), { at: Date.now(), job });
    }
    return job;
  };
  Object.defineProperty(read, "toString", { value: () => key, configurable: true });
  const fresh = unstable_cache(read as unknown as typeof cb, keyParts, options);
  // the same entry whatever its age; a throw is never kept, so a missing one stays missing
  const none = async (): Promise<never> => Promise.reject(new Error("cached: no entry yet"));
  Object.defineProperty(none, "toString", { value: () => key, configurable: true });
  const last = unstable_cache(none as unknown as typeof cb, keyParts, { ...options, revalidate: ANY_AGE_S });
  const quick = async (...args: Parameters<typeof cb>) => {
    if (rush.getStore()?.kept) return last(...args);
    if (every !== null && rush.getStore()?.wait) {
      const got = await fresh(...args);
      const run = runs.get(idOf(args));
      return run && Date.now() - run.at < READING_MS ? run.job.catch(() => got) : got;
    }
    if (!hurried() || every === null) return fresh(...args);
    const was = await last(...args).then((v: unknown) => ({ v }), () => null);
    if (!was) return fresh(...args);
    const asOf = (was.v as { asOf?: unknown } | null)?.asOf;
    if (every <= PRICES_S && typeof asOf === "number" && Date.now() - asOf > OLD_MS) gaveOld();
    afterwards(idOf(args), () => fresh(...args));
    return was.v;
  };
  return quick as unknown as typeof cb;
};

/** What is read this often, in seconds, are prices, and older than OLD_MS they are old. */
const PRICES_S = 1_200;
const OLD_MS = 25 * 60_000;
/** What is read this often is worth waiting for (patiently). */
const SOON_S = 3_600;
/** Two years: Vercel gives an entry past its time the age of one. */
const ANY_AGE_S = 63_072_000;

/** `on`: somebody is waiting for what is being made, so it takes the last readings, whatever their age. `old`: they were
 * old. `wait`: nobody is, so it takes the new ones, once they are there. `kept`: only what is there already. */
type Hurry = { on: boolean; old: boolean; wait?: boolean; kept?: boolean };
const page = cache((): Hurry => ({ on: false, old: false }));
const rush = new AsyncLocalStorage<Hurry>();
const hurry = (): Hurry => rush.getStore() ?? page();
export const hurried = (): boolean => hurry().on;
/** Whoever hands an old reading to somebody who waits says so. */
export function gaveOld(): void {
  hurry().old = true;
}

/** The pages this server has made: from the second time on nobody waits, as the copy before is handed out meanwhile. */
const made = new Set<string>();

/**
 * For a page somebody is waiting for (Jesus, Dec 28, 2026: "When I clicked on reax in all subnets it took forever to
 * load"; Dec 30: "when i go to click on a subnet it takes forever to actually load the subnet page"). A page that is not
 * made yet waits, by Next's rule, until every reading past its time was read again. A page that calls this first gets the
 * last readings at once, and what is past its time is read again once the page is on its way. Lasts for one render.
 */
export function quickly(name: string): void {
  if (made.has(name)) return;
  if (made.size > 2_000) made.clear();
  made.add(name);
  page().on = true;
}

/** The same for an answer to a browser (a route has no render to remember it by), and whether it was made of old readings. */
export async function inHurry<T>(run: () => Promise<T>): Promise<{ got: T; old: boolean }> {
  const state: Hurry = { on: true, old: false };
  return { got: await rush.run(state, run), old: state.old };
}

/** Readings made for whoever has time, by entry and arguments. */
const runs = new Map<string, { at: number; job: Promise<unknown> }>();
/**
 * For an answer nobody is waiting for (the clock's, or the next one after a visit): in a route Next hands out an entry
 * past its time and reads it again beside that, so an answer made then was of the readings before, up to an hour old,
 * and looked new (Dec 30, 2026). Here it is made of the new ones; one that does not come leaves the one before it.
 */
export const patiently = <T>(run: () => Promise<T>): Promise<T> => rush.run({ on: false, old: false, wait: true }, run);

/**
 * The entry that is there, whatever its age, and nothing is read; null: there is none. For a page that has stopped waiting
 * for the new one: it is kept for everybody, so what it leaves empty stays empty until it is made again (Jesus, Dec 31,
 * 2026: "Subnet shorts on mobile shows unavailable").
 */
export const keptOnly = <T>(run: () => Promise<T>): Promise<T | null> => rush.run({ on: false, old: false, kept: true }, run).catch(() => null);

const moment = unstable_cache(async () => 0, ["hub-moment-v1"], { revalidate: 5 });
/** Was the page made of old readings? Then it is kept for five seconds, not for ten minutes (Next takes the shortest
 * entry a page has read), and asks for the next copy itself (_member/KeepFresh.tsx). To be asked once it has read everything. */
export async function forNow(): Promise<boolean> {
  if (!page().old) return false;
  await moment();
  return true;
}

/** What this server is reading again, and since when. */
const reading = new Map<string, number>();
const READING_MS = 60_000;
/** Does it once the answer is on its way, in its own time, and not a second time while it is being done. */
export function afterwards(what: string, run: () => Promise<unknown>): void {
  if (Date.now() - (reading.get(what) ?? 0) < READING_MS) return;
  reading.set(what, Date.now());
  after(() =>
    rush
      .run({ on: false, old: false }, run)
      .catch((e: unknown) => console.warn(`[hub] ${what}: ${(e as Error)?.message}`))
      .finally(() => reading.delete(what)),
  );
}

/** What comes within `ms`, else `or`. */
export async function within<T, O>(ms: number, job: Promise<T>, or: O): Promise<T | O> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<O>((done) => (timer = setTimeout(() => done(or), ms)));
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}
