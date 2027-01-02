import { LIVE_PATH, LIVE_TIMEOUT_MS, STILL_MS } from "./live.ts";
import { SITE_HEADER, sawVersion } from "./newer.ts";

// What a members' page asks for the moment it opens, and the last answers a browser keeps (Jesus, Dec 29, 2026: "fast
// sleek"). Pure but for the browser's own store; used by _member/DeskFirst.tsx, _member/useDesk.ts and the Terminal.

export type DeskPage = "terminal" | "whales" | "trending" | "crypto" | "subnets" | "flow";
/** Goes up whenever the browser's side needs something an older answer does not have: older ones are not read any more. */
export const DESK = 8;
export const deskUrl = (page: DeskPage): string => `/swarm/api/hub/desk/${page}`;
export const chartUrl = (n: number): string => `/swarm/api/hub/chart/${n}`;
/** A subnet's half hours of the whole days since their files were made (sources-half.ts). */
export const halfDaysUrl = (n: number): string => `/swarm/api/hub/half/${n}`;
/** A subnet's minutes of the last two days (sources-minutes.ts). */
export const minutesUrl = (n: number): string => `/swarm/api/hub/minutes/${n}`;
/** TAO's shortest candles (sources-live.ts getTaoBars). */
export const taoBarsUrl = (frame: string): string => `/swarm/api/hub/tao/${frame}`;
export const ownersUrl = (n: number): string => `/swarm/api/hub/whales/${n}`;
/** A subnet's trades of the past day, as far as they were read: at once. The blocks since take the server a second or two, and are asked for by the second address once those are on the screen. */
export const tradesUrl = (n: number): string => `${newTradesUrl(n)}?known`;
export const newTradesUrl = (n: number): string => `/swarm/api/hub/trades/${n}`;
/** One coin's candles (sources-coins.ts). */
export const coinUrl = (s: string): string => `/swarm/api/hub/coin/${s}`;
export const NEWS_URL = "/swarm/api/hub/news";
export const netNewsUrl = (n: number): string => `${NEWS_URL}/${n}`;
export const SIGNALS_URL = "/swarm/api/hub/signals";

/** Where the Terminal writes what its tiles read besides its own numbers, for the next visit's first request. */
export const NEXT_KEY = "swarm-terminal-next";
/** Before it has: what the start shows (terminal.ts START). */
const START = [chartUrl(64), deskUrl("trending"), tradesUrl(64), ownersUrl(64), NEWS_URL, SIGNALS_URL];

declare global {
  interface Window {
    /** The page's own first requests by address (firstScript), until each is taken. */
    swarmFirst?: Record<string, Promise<Response> | undefined>;
  }
}

/** Portfolio's: html[data-bags] says that this browser keeps a wallet or coins of its owner's (portfolio/_components/store.ts), so that the page is drawn right before its code is there. */
const BAGS = `try{["swarm-bags","swarm-bags-own"].forEach(function(k){if((localStorage.getItem(k)||"").length>2)document.documentElement.dataset.bags=""})}catch(e){}`;

/**
 * The page's first script: it asks while the code is still on its way, and no longer than the page itself would (useDesk.ts,
 * answer.ts): a phone that changed its network on the way left the page at "Reading". Only addresses of the shapes
 * above are asked for.
 */
export function firstScript(page: DeskPage, next = false): string {
  const more = next ? `try{(JSON.parse(localStorage.getItem("${NEXT_KEY}"))||${JSON.stringify(START)}).slice(0,6).forEach(function(u){if(/^\\/swarm\\/api\\/hub\\/(desk\\/trending|news|signals|(chart|whales)\\/\\d{1,4}|trades\\/\\d{1,4}\\?known)$/.test(u))a(u)})}catch(e){}` : page === "terminal" ? BAGS : "";
  return `(function(){var f=window.swarmFirst=window.swarmFirst||{};function a(u){(f[u]=fetch(u,{signal:AbortSignal.timeout(u.indexOf("/desk/")<0?2e4:65e3)})).catch(function(){})}a("${deskUrl(page)}");${more}})()`;
}

/** Where a browser writes when it last saw the chain stand still (_member/Still.tsx). */
export const STILL_KEY = "swarm-still";
/**
 * The same for the live prices, on every page that has them (_member/StillRoom.tsx): they came one to three seconds in, once
 * all the code had run, and with them the line that says the chain stands still, which pushed the page down under the reader's
 * thumb (Dec 30, 2026). html[data-still] keeps its room from the first paint: when this browser saw the chain stand still in
 * the past day, or as soon as the answer says so.
 */
export function liveScript(): string {
  return `(function(){var d=document.documentElement.dataset,f=window.swarmFirst=window.swarmFirst||{};try{if(Date.now()-localStorage.getItem("${STILL_KEY}")<864e5)d.still=""}catch(e){}(f["${LIVE_PATH}"]=fetch("${LIVE_PATH}",{cache:"reload",headers:{accept:"application/json"},signal:AbortSignal.timeout(${LIVE_TIMEOUT_MS})})).then(function(r){return r.clone().json()}).then(function(j){if(j.hl&&j.bt&&j.hl.t-j.bt.t>${STILL_MS})d.still=""}).catch(function(){})})()`;
}

/** The answer already on its way, taken once; or a new request. It says too which version of the site gave it (newer.ts). */
export function ask(url: string, init?: RequestInit): Promise<Response> {
  const first = typeof window === "undefined" ? undefined : window.swarmFirst?.[url];
  if (first) delete window.swarmFirst![url];
  return (first ?? fetch(url, init)).then((res) => {
    sawVersion(res.headers.get(SITE_HEADER));
    return res;
  });
}

/** An answer kept longer than this is not shown again: its prices would be too old to look at. */
export const KEPT_MS = 30 * 60_000;
const keyOf = (page: DeskPage): string => `swarm-desk-${page}`;
/** "version made-at answer", as one text; null: another version, too old, or not ours. */
export function readKept(text: string | null, now: number): string | null {
  const m = /^(\d+) (\d+) /.exec(text ?? "");
  if (!m || Number(m[1]) !== DESK) return null;
  const age = now - Number(m[2]);
  return age >= 0 && age < KEPT_MS ? text!.slice(m[0].length) : null;
}
export const writeKept = (body: string, at: number): string => `${DESK} ${at} ${body}`;

/** The last answer, for the moment before the new one comes. */
export function lastDesk<T>(page: DeskPage): T | null {
  try {
    const body = readKept(localStorage.getItem(keyOf(page)), Date.now());
    return body === null ? null : (JSON.parse(body) as T);
  } catch {
    return null;
  }
}
/** Null forgets it: no member any more. */
export function keepDesk(page: DeskPage, body: string | null, at: number): void {
  try {
    if (body === null) localStorage.removeItem(keyOf(page));
    else localStorage.setItem(keyOf(page), writeKept(body, at));
  } catch {
    // private mode, or no room: the next visit waits for the answer
  }
}
