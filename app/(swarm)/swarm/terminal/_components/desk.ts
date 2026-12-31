// The way from Analytics to Trade for whatever stands on its panels (OpenOn.tsx): the switch in the bar knows how to go there
// without a new page, and says so while it is up.
let go: (() => void) | null = null;

/** The switch's own: what goes to Trade. Returns how to take it back. */
export function waitForTrade(to: () => void): () => void {
  go = to;
  return () => {
    if (go === to) go = null;
  };
}
/** True: on the way there. False: this page is not the Terminal, so a link goes on as links do. */
export function toTrade(): boolean {
  go?.();
  return go !== null;
}
