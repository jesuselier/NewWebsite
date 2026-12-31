// Where a member left a page, or a tile of the Terminal: a tab opens where it was (Dec 31, 2026). For as long as the site is
// open, never sent anywhere.

/** Longer ago than this a list starts at its top again, with what is new. */
const KEEP_MS = 600_000;
/** A list that is still being drawn has this long to get as tall as it was. */
const GROW_MS = 3_000;
const left = new Map<string, { y: number; at: number }>();

export const leave = (key: string): void => void left.set(key, { y: scrollY, at: Date.now() });
export const forget = (key: string): void => void left.delete(key);
/** How far down it was left; 0: at its top, never seen, or too long ago. */
export function placeOf(key: string): number {
  const was = left.get(key);
  return was && Date.now() - was.at < KEEP_MS ? was.y : 0;
}

const HANDS = ["pointerdown", "wheel", "keydown"] as const;
let stop = () => {};
/** Goes there at once, and on as the page grows: a list draws its first rows, then the rest. Whoever scrolls meanwhile is not pulled back. */
export function toPlace(y: number): void {
  stop();
  const there = () => {
    scrollTo({ top: y, behavior: "instant" });
    return Math.abs(scrollY - y) < 2;
  };
  if (there()) return;
  const grows = new ResizeObserver(() => there() && stop());
  const off = () => stop();
  const timer = setTimeout(off, GROW_MS);
  stop = () => {
    stop = () => {};
    clearTimeout(timer);
    grows.disconnect();
    for (const h of HANDS) removeEventListener(h, off);
  };
  grows.observe(document.body);
  for (const h of HANDS) addEventListener(h, off, { passive: true });
}

/**
 * The way back to a list that draws its rows as one scrolls (Dec 31, 2026: Subnets, a subnet, Back, and the list stood
 * thousands of pixels higher). A browser puts one back where one was, but only as far down as the page is tall by then.
 */
const spot = () => `swarm-back-place${location.pathname}`;
export function holdPlace(): void {
  try {
    sessionStorage.setItem(spot(), String(Math.round(scrollY)));
  } catch {
    // storage is off: as far as the browser gets
  }
}
export function regainPlace(): void {
  const [how] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (how?.type !== "back_forward" || location.hash) return;
  let y = 0;
  try {
    y = Number(sessionStorage.getItem(spot())) || 0;
  } catch {
    // storage is off
  }
  // whoever is where they were, or scrolls already, is left alone
  if (y > document.documentElement.scrollHeight - innerHeight + 1) toPlace(y);
}
