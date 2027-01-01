// A page left open while a newer version of the site goes out (Jan 1, 2027). The files of the older one are gone by then: the
// card over a subnet never came again, a wallet pasted into the search took the whole page down, and old code went on reading
// new answers. Every answer of ours says which version gave it (next.config.ts, X-Site); a page that sees another one loads
// itself again when nobody is using it. In the browser; the rules themselves are pure.

/** The answers' header. */
export const SITE_HEADER = "X-Site";
declare global {
  interface Window {
    /** The version of the page itself (app/(swarm)/layout.tsx); undefined where versions have no name (on a desk). */
    swarmSite?: string;
  }
}
/** Nobody looked at the page for this long: loaded again behind their back, or as they come back to it. */
export const AWAY_MS = 120_000;
/** On the screen, and not touched for this long: a second screen that is only watched. */
export const STILL_MS = 10 * 60_000;
const LOOK_MS = 15_000;
/** The versions this tab has been, and those it loaded itself again for: never twice for the same one. */
const BEEN = "swarm-versions";
/** When this tab last mended itself, and how often in a row. */
const MENDED = "swarm-mended";
const ROW_MS = 10 * 60_000;
/** What the pages keep only to be quicker the next time, and can do without. A member's wallets, stars, names and layout are not in here. */
export const QUICK = /^swarm-(desk-.+|bags-acts|bags-now|terminal-next)$/;

/** Is this the moment? `open`: a window or a menu is open, or something is being typed. Times in ms. */
export const quiet = (away: number, still: number, open: boolean): boolean => !open && (away >= AWAY_MS || still >= STILL_MS);

/** What a page that broke does about it: load again, then without what it kept to be quicker, then say so. */
export function mendOf(text: string | null, now: number): { step: "again" | "clean" | "say"; keep: string } {
  const [at, n] = (text ?? "").split(" ").map(Number);
  const before = at > 0 && now - at >= 0 && now - at < ROW_MS ? n : 0;
  return { step: before === 0 ? "again" : before === 1 ? "clean" : "say", keep: `${now} ${before + 1}` };
}

const read = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
/** False: nothing can be kept here, so nothing may load itself again either: it would not know that it had. */
const wrote = (key: string, text: string): boolean => {
  try {
    sessionStorage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
};

const busy = (): boolean => {
  const at = document.activeElement;
  // an iPhone before iOS 17 has no popover, and refuses the whole rule that names one
  const open = CSS.supports("selector(:popover-open)") ? "dialog[open], :popover-open" : "dialog[open]";
  return Boolean(document.querySelector(open) || ((at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && at.value));
};

let waiting = false;
/** What an answer says of the version that gave it. */
export function sawVersion(id: string | null): void {
  const mine = window.swarmSite;
  if (waiting || !id || !mine || id === mine) return;
  const been = (read(BEEN) ?? "").split(" ").filter(Boolean);
  // an answer out of the browser's own memory can be older than the page
  if (been.includes(id)) return;
  waiting = true;
  let used = Date.now();
  let left = document.visibilityState === "visible" ? 0 : Date.now();
  const look = () => {
    const away = left ? Date.now() - left : 0;
    if (!navigator.onLine || !quiet(away, left ? 0 : Date.now() - used, busy())) return;
    if (wrote(BEEN, [...been.slice(-8), mine, id].join(" "))) location.reload();
  };
  for (const kind of ["pointerdown", "pointermove", "keydown", "wheel", "scroll"]) addEventListener(kind, () => (used = Date.now()), { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    look();
    left = document.visibilityState === "visible" ? 0 : Date.now();
    used = Date.now();
  });
  setInterval(look, LOOK_MS);
}

/** The page broke. True: it is loading itself again. */
export function mended(): boolean {
  const { step, keep } = mendOf(read(MENDED), Date.now());
  if (step === "say" || !navigator.onLine || !wrote(MENDED, keep)) return false;
  if (step === "clean")
    try {
      for (const key of Object.keys(localStorage)) if (QUICK.test(key)) localStorage.removeItem(key);
    } catch {
      // storage is off: nothing was kept
    }
  location.reload();
  return true;
}

/** A part of the page that is loaded when it is needed: when its file is gone, the page is an old one, and loads itself again. */
export const part = <T>(load: () => Promise<T>): Promise<T> =>
  load().catch((e: unknown) => {
    if (mended()) return new Promise<never>(() => {});
    throw e;
  });
