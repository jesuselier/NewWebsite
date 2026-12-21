"use client";

// Which panels are near the screen (Dec 20, 2026, speed audit): PanelShell watches its panel here and tells its gate
// (liveStore.ts PanelGate), so a panel far from the view keeps its last live numbers instead of redrawing on every
// answer of the live poll. One IntersectionObserver for every panel, with a screen of margin above and below the view
// (rootMargin 100%), so a reader scrolling gets each panel current about a screen before it shows.
//
// A jump lands faster than that observer: its callback comes in a task after the frame that first draws the new place.
// So the jumps are caught before that frame too, measured in this Chromium (a ResizeObserver sampling each frame after
// layout and before paint): the scroll event of a link's jump (a sidebar link, a jump bar chip, the quick search's
// links), of scrollIntoView and of scrollTo (the quick search's landing, HashLanding) comes before the frame that draws
// the new place, and so does hashchange for an address changed by hand. At each of them, and when the page's size or
// the window's changes (a table folding away moves the panels under it up), a panel on screen that still reads as far
// is marked near at once (`check`), so its readers render the newest numbers in the same task (useSyncExternalStore
// updates are synchronous), before that frame. Printing marks every panel near first. Without IntersectionObserver
// every panel stays near: the page as before.

type Watch = { onNear: (near: boolean) => void; near: boolean; at: number };

const watched = new Map<Element, Watch>();
let io: IntersectionObserver | null = null;
let ro: ResizeObserver | null = null;

/**
 * `at` is when the panel last turned near, on the page's clock (performance.now(), as an observer's reading's time):
 * now for `check` (its place read at once), the reading's own time for the observer. A far reading taken before `at`
 * is out of date. An observer's task can run frames after its readings (a busy phone) and bring a near and a later far
 * together, or the far in a later task; stamped with the task's time, that far would read as out of date and the
 * panel would stay live off screen until it came near and left again.
 */
function set(w: Watch, near: boolean, at = performance.now()): void {
  if (w.near === near) return;
  w.near = near;
  if (near) w.at = at;
  w.onNear(near);
}

/** Panels on screen that still read as far: marked near now (a jump landed on them, or the page moved under them). */
function check(): void {
  const vh = window.innerHeight;
  for (const [el, w] of watched) {
    if (w.near) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh && r.height > 0) set(w, true);
  }
}

function onEntries(entries: IntersectionObserverEntry[]): void {
  for (const e of entries) {
    const w = watched.get(e.target);
    if (!w) continue;
    if (e.isIntersecting) set(w, true, e.time);
    // a far reading taken before `check` marked the panel near (its task can come a frame late) is out of date
    else if (e.time >= w.at) set(w, false);
  }
}

/** Before printing: every panel near (the printout shows every panel's newest numbers). */
function beforePrint(): void {
  for (const w of watched.values()) set(w, true);
}

/** After printing: each panel back to what its place says (the observer only reports changes). */
function afterPrint(): void {
  const vh = window.innerHeight;
  for (const [el, w] of watched) {
    const r = el.getBoundingClientRect();
    set(w, r.bottom > -vh && r.top < 2 * vh);
  }
}

function start(): void {
  io = new IntersectionObserver(onEntries, { rootMargin: "100% 0px" });
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(check);
    ro.observe(document.documentElement);
  }
  addEventListener("scroll", check, { passive: true });
  addEventListener("resize", check, { passive: true });
  addEventListener("hashchange", check);
  addEventListener("beforeprint", beforePrint);
  addEventListener("afterprint", afterPrint);
}

function stop(): void {
  io?.disconnect();
  ro?.disconnect();
  io = null;
  ro = null;
  removeEventListener("scroll", check);
  removeEventListener("resize", check);
  removeEventListener("hashchange", check);
  removeEventListener("beforeprint", beforePrint);
  removeEventListener("afterprint", afterPrint);
}

/**
 * Tells `onNear` when `el` comes near the screen (true) or goes far from it (false), until the returned function is
 * called. It starts as near; the observer's first reading follows at once.
 */
export function watchNear(el: Element, onNear: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver !== "function") return () => {};
  if (!io) start();
  watched.set(el, { onNear, near: true, at: 0 });
  io!.observe(el);
  return () => {
    watched.delete(el);
    io?.unobserve(el);
    if (!watched.size) stop();
  };
}
