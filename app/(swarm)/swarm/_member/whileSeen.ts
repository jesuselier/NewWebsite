/** Asks now, every `ms` while the page is looked at, and at once when somebody comes back to it, or the signal does: a timer alone let a chart stand at last night's price for up to a minute. Returns what stops it. */
export function whileSeen(ask: () => void, ms: number): () => void {
  const go = () => {
    if (document.visibilityState === "visible" && navigator.onLine !== false) ask();
  };
  go();
  const t = setInterval(go, ms);
  document.addEventListener("visibilitychange", go);
  addEventListener("online", go);
  return () => {
    clearInterval(t);
    document.removeEventListener("visibilitychange", go);
    removeEventListener("online", go);
  };
}
