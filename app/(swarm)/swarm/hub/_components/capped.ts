import { after } from "next/server";

/**
 * The page awaits its own sources first, so a loader a panel adds gets at most WAIT_MS more: on a warm cache it
 * answers at once (a stale entry is served while it refreshes). A cold read that runs longer leaves its part at n/a
 * (or the panel Unavailable) for this render and keeps going after it (after()), so the next regeneration finds it
 * cached. Used by the Subnet screener and Subnet heatmap (screenerData.ts) and the Crypto heatmap.
 */
export const WAIT_MS = 8_000;

export async function capped<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  const out = await Promise.race([work, late]);
  clearTimeout(timer);
  if (out === null) after(() => work.then(() => undefined));
  return out;
}
