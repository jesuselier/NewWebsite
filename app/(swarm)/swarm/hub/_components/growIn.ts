/**
 * Bars that grow in once, the first time they come into view (the burns and gamma pages, Dec 22, 2026). Each element
 * `selector` finds under the first screen is marked data-grow="wait" (the page's CSS holds its bars at zero), then "go"
 * when a part of it shows (the CSS plays the growth, transforms only). What is already on screen is left alone, so
 * nothing jumps, and nothing is ever marked, so every bar is just there, without JavaScript, without an
 * IntersectionObserver and for a reader who asked for less motion. Returns the cleanup, which shows them all.
 */
export function growIn(selector: string): () => void {
  if (typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const waiting = new Set([...document.querySelectorAll<HTMLElement>(selector)].filter((el) => {
    const r = el.getBoundingClientRect();
    // a list in a hidden tab has no box: it waits for its first showing
    return r.height === 0 || r.top > innerHeight;
  }));
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.dataset.grow = "go";
        waiting.delete(el);
        io.unobserve(el);
      }
    },
    { rootMargin: "0px 0px -12% 0px", threshold: 0.12 },
  );
  for (const el of waiting) {
    el.dataset.grow = "wait";
    io.observe(el);
  }
  return () => {
    io.disconnect();
    for (const el of waiting) delete el.dataset.grow;
  };
}
