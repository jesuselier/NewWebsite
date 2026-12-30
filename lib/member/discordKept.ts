// What a member's browser knows of "is my Discord connected to Whop?" (Dec 30, 2026; _member/Discord.tsx). Pure: no imports.

/** `yes`; `no`: the line under the bar is there; `later`: they closed it; `unknown`: Whop did not say. With when, in ms: "no 1798655193004". */
export const DISCORD_KEY = "swarm-discord";
export type Linked = "yes" | "no" | "later" | "unknown";
const DAY_MS = 86_400_000;
/** Whop is asked again after this long. Someone who was told, and comes back to the page, has just connected it. */
const AGAIN: Record<Linked, number> = { yes: 30 * DAY_MS, later: 30 * DAY_MS, unknown: DAY_MS, no: 20_000 };

export function readLinked(kept: string | null): { is: Linked; at: number } | null {
  const [is, at] = kept?.split(" ") ?? [];
  return is in AGAIN && Number(at) > 0 ? { is: is as Linked, at: Number(at) } : null;
}
export const askAgain = (kept: string | null, now: number): boolean => {
  const last = readLinked(kept);
  return last === null || now - last.at > AGAIN[last.is] || last.at > now;
};
/** In the page before anything is drawn: the line has its place from the first paint, or none at all. */
export const DISCORD_JS = `(function(){try{if(/^no /.test(localStorage.getItem("${DISCORD_KEY}")))document.documentElement.dataset.nodc=""}catch(e){}})()`;
