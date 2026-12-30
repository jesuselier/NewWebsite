/** Runs `then` once the page has loaded and the browser has a moment to spare (Safari has no requestIdleCallback: soon after). */
export function whenIdle(then: () => void): () => void {
  let idle = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const go = () => {
    if (typeof requestIdleCallback === "function") idle = requestIdleCallback(then, { timeout: 2_000 });
    else timer = setTimeout(then, 300);
  };
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
  return () => {
    removeEventListener("load", go);
    clearTimeout(timer);
    if (idle) cancelIdleCallback(idle);
  };
}
