import { after } from "next/server";

/**
 * The page awaits its own sources first, so a loader a panel adds gets at most WAIT_MS more: on a warm cache it
 * answers at once (a stale entry is served while it refreshes). A read that runs longer (a cold one, or a stale entry
 * the regeneration refreshes in the foreground) gives way, for this render, to the server instance's last good answer
 * (screenerData.ts: lib/hub/sources.ts lastGood; its part reads n/a only without one) and keeps going after it
 * (after()), so the next regeneration finds it cached. Used by the Subnet screener and Subnet heatmap (screenerData.ts).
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
