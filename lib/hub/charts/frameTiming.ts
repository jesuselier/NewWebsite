// The animation loops' shared frame timing: the hub's Bubbles (lib/hub/charts/bubbleGovernor.ts, bubbles.ts) and the
// burns page's fire (fireGovernor.ts). A module of its own with no imports (Dec 20, 2026), so the burns page's fire
// takes these helpers without the Bubbles' physics, the heatmap and the coin logo list, which it never uses (they
// came with it through bubbleGovernor.ts, which imported bubbles.ts for H_STEP). bubbleGovernor.ts and bubbles.ts
// export these names as before. Pure: no DOM, no clock.

/**
 * The physics step, s: the longest one step may be. The loop splits each frame's time into equal steps no longer than
 * this (lib/hub/charts/bubbleGovernor.ts stepPlan: two at 60 Hz, four at 30 Hz, one at 120 Hz).
 */
export const H_STEP = 1 / 120;

/** The display intervals the estimate snaps to (ms): 120, 60 and 30 Hz. */
export const DISPLAY_MS = [1000 / 120, 1000 / 60, 1000 / 30] as const;

/**
 * A calm field at a full tier draws at most this often (ms between draws): about 60 a second, every frame at 60 Hz and
 * every second frame at 120 Hz. A drift of 3 to 40 px a second moves under 0.7 px a draw at 60 a second, and the
 * governor judges a 120 Hz screen as it judges a 60 Hz one (Dec 16, 2026 review: at 120 Hz a 4 ms frame read as a
 * half-busy main thread, and the field lost resolution on a fast phone). A drag, a fling, easing and fading draw every
 * frame.
 */
export const FULL_DRAW_GAP_MS = 1000 / 60 + 0.5;

/** The median of `a` (NaN when empty). */
export const median = (a: readonly number[]): number => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * The display's frame interval (ms): the median of the recent rAF deltas (a stall or a 0 left out), snapped to 120, 60
 * or 30 Hz when within 10% of one, and never longer than 30 Hz: no screen is slower, so longer deltas are the page's
 * own slow frames (a slow phone's 40 ms frames at 60 Hz are not a 25 Hz screen). `fallback` (60 Hz) until there are 4.
 */
export function frameInterval(deltas: readonly number[], fallback = 1000 / 60): number {
  const d = deltas.filter((x) => x >= 2 && x <= 250);
  if (d.length < 4) return fallback;
  const m = median(d);
  for (const I of DISPLAY_MS) if (Math.abs(m - I) <= 0.1 * I) return I;
  return Math.min(m, 1000 / 30);
}

/**
 * A drawn frame's cost from its MessageChannel ping, posted at the end of the frame's loop (the message arrives once the
 * browser has rendered the frame): the loop's own `work` (ms), plus the time from the end of the frame's last loop
 * callback (the other field's, when it ran after this one's) to the message at `now`. A message that arrives after the
 * next frame's loop has run (`lastLoop.ts` is no longer the ping's frame `pingTs`) also timed the wait for that frame, a
 * frame interval or more that is not this frame's rendering: the cost is then the loop's own work only, as where there
 * is no MessageChannel (Dec 16, 2026 verify: a browser that delivered every ping late would read each frame as a frame
 * or more, a duty near 1, and a fast iPhone would step down).
 */
export function pingCost(work: number, pingAt: number, pingTs: number, now: number, lastLoop: { ts: number; end: number }): number {
  const own = Math.max(0, work);
  if (lastLoop.ts !== pingTs) return own;
  return own + Math.max(0, now - Math.max(pingAt, lastLoop.end));
}
