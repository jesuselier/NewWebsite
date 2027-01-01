import { ask as askFirst } from "@/lib/hub/deskAsk";
import { SITE_HEADER, sawVersion } from "@/lib/hub/newer";
import { LIVE_PATH, LIVE_TIMEOUT_MS, liveAsOf, mergeLive, nextPollIn, parseLiveWire, type LiveData } from "@/lib/hub/live";
import { publishLive, readLive } from "./liveStore";

/** Newer numbers into the store, part by part (the newer mids, the newer block); whether anything in them was newer. */
export function bringLive(next: LiveData): boolean {
  const state = readLive();
  const prev = state ? (state.data as LiveData) : null;
  const merged = mergeLive(prev, next);
  if (merged === prev) return false;
  publishLive({ asOf: liveAsOf(merged), data: merged });
  return true;
}

/**
 * The live poller (HubClient.tsx starts it once, after hydration; returns its stop function). It asks our own live
 * endpoint (LIVE_PATH; no other host) at once, then LIVE_POLL_MS after each answer with newer mids in it, sooner after one
 * without (nextPollIn: the CDN's new copy is on its way), while the tab is visible and the browser online, one request at
 * a time, each given up after LIVE_TIMEOUT_MS. A failure (no answer, an error status, an answer that does not parse)
 * keeps the numbers on screen and waits longer before the next ask (10, 20, 40, then 60 s: lib/hub/live.ts
 * nextPollIn). Hidden: no timer and the request on its way is dropped; back: at once when the next ask was due
 * meanwhile. Each answer is merged part by part with the last (the newer mids, the newer block) and published only when
 * something is newer, so no panel redraws for a repeated CDN copy.
 */
export function startLivePoll(): () => void {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy: AbortController | null = null;
  let errors = 0;
  let same = 0;
  let lastAsk = 0;
  const canAsk = () => alive && document.visibilityState === "visible" && navigator.onLine;

  const plan = (ms: number) => {
    clearTimeout(timer);
    timer = undefined;
    if (canAsk() && !busy) timer = setTimeout(ask, Math.max(0, ms));
  };

  const ask = async () => {
    timer = undefined;
    if (!canAsk() || busy) return;
    const ctl = new AbortController();
    busy = ctl;
    lastAsk = Date.now();
    const giveUp = setTimeout(() => ctl.abort(), LIVE_TIMEOUT_MS);
    try {
      // reload: the CDN's copy (5 s at most), never one in the browser's own cache. The first one was asked for by the page's
      // own script (deskAsk.ts liveScript); a tab opened behind another comes to it too late to take it
      const res = await (performance.now() < 15_000 ? askFirst : fetch)(LIVE_PATH, { cache: "reload", signal: ctl.signal, headers: { accept: "application/json" } });
      sawVersion(res.headers.get(SITE_HEADER));
      if (!res.ok) throw new Error(`live: HTTP ${res.status}`);
      const next = parseLiveWire(await res.json());
      if (!next) throw new Error("live: an answer that does not parse");
      errors = 0;
      const was = (readLive()?.data as LiveData | undefined)?.hl?.t ?? 0;
      bringLive(next);
      same = next.hl && next.hl.t > was ? 0 : same + 1;
    } catch {
      // dropped because the tab was hidden: not a failure
      if (!ctl.signal.aborted || document.visibilityState === "visible") errors++;
    } finally {
      clearTimeout(giveUp);
      if (busy === ctl) busy = null;
      if (alive) plan(nextPollIn(errors, same));
    }
  };

  const onVisible = () => {
    if (document.visibilityState !== "visible") {
      clearTimeout(timer);
      timer = undefined;
      if (busy) busy.abort();
      return;
    }
    plan(lastAsk + nextPollIn(errors, same) - Date.now());
  };
  const onOnline = () => plan(0);
  const onOffline = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  // back from the browser's back-forward cache
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) plan(0);
  };
  document.addEventListener("visibilitychange", onVisible);
  addEventListener("online", onOnline);
  addEventListener("offline", onOffline);
  addEventListener("pageshow", onPageShow);
  plan(0);
  return () => {
    alive = false;
    clearTimeout(timer);
    if (busy) busy.abort();
    document.removeEventListener("visibilitychange", onVisible);
    removeEventListener("online", onOnline);
    removeEventListener("offline", onOffline);
    removeEventListener("pageshow", onPageShow);
  };
}
