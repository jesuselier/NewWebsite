/** A small file of ours, asked for past every cache: it comes only when there is a line. */
const SMALL = "/brand/swarm/icons/favicon-32.png";
let line = true;
const tells = new Set<() => void>();
let again: ReturnType<typeof setTimeout> | undefined;
const say = (now: boolean) => {
  if (now === line) return;
  line = now;
  for (const tell of tells) tell();
  // what stopped asking waits for this word, and such a browser never says it
  if (now && !navigator.onLine) dispatchEvent(new Event("online"));
};
/** Whether anything of ours can be reached. Asked, not believed: a browser can say "offline" on a computer that is not (some VPNs). */
export const tryLine = (): Promise<boolean> =>
  fetch(SMALL, { method: "HEAD", cache: "no-store" }).then(() => true, () => false).then((got) => {
    say(got);
    // such a browser doesn't say either when the line is back
    clearTimeout(again);
    if (!got) again = setTimeout(look, 10_000);
    return got;
  });
const look = () => void (navigator.onLine ? say(true) : tryLine());

/** False: this device has no connection. True until that is known, on the server too. */
export const hasLine = (): boolean => line || (typeof navigator !== "undefined" && navigator.onLine);
export function onLine(tell: () => void): () => void {
  if (!tells.size) {
    addEventListener("online", look);
    addEventListener("offline", look);
    look();
  }
  tells.add(tell);
  return () => {
    tells.delete(tell);
    if (tells.size) return;
    removeEventListener("online", look);
    removeEventListener("offline", look);
  };
}
