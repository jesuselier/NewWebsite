"use client";

import { useCallback, useEffect, useState } from "react";

// Notifications on this device for the coins a member holds (Dec 28, 2026; lib/hub/bagAlerts.ts sends them). What goes to
// the site: where the browser takes notifications, and the coins' numbers. Never an address or an amount.
const HOME = "/brand/swarm/app/";
const ROUTE = "/swarm/api/hub/alerts";
/** The coins last sent, and when: again when they change, and once a day, so a device in use is never forgotten. */
const SENT = "swarm-bags-push";
const AGAIN_MS = 86_400_000;

export type PushState = "wait" | "none" | "install" | "blocked" | "off" | "on";
const able = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** An iPhone or iPad shows notifications only for a page that was added to its Home Screen. */
const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const bytes = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function current(): Promise<PushSubscription | null> {
  return (await (await navigator.serviceWorker.getRegistration(HOME))?.pushManager.getSubscription()) ?? null;
}
async function send(method: "POST" | "DELETE", body: object): Promise<void> {
  const res = await fetch(ROUTE, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`alerts: HTTP ${res.status}`);
}
async function tell(sub: PushSubscription, coins: string): Promise<void> {
  await send("POST", { sub: sub.toJSON(), ns: coins ? coins.split(",").map(Number) : [] });
  try {
    localStorage.setItem(SENT, JSON.stringify({ at: Date.now(), coins }));
  } catch {
    // private mode: sent again next time
  }
}
/** The worker that shows them, once it runs: a browser takes no subscription before. */
async function worker(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register(`${HOME}sw.js`);
  const next = reg.active ? null : (reg.installing ?? reg.waiting);
  if (next && next.state !== "activated") await new Promise<void>((done, stop) => next.addEventListener("statechange", () => (next.state === "activated" ? done() : next.state === "redundant" ? stop(new Error("alerts: no worker")) : undefined)));
  return reg;
}
async function subscribe(): Promise<PushSubscription> {
  const [reg, res] = await Promise.all([worker(), fetch(ROUTE)]);
  if (!res.ok) throw new Error(`alerts: HTTP ${res.status}`);
  const { key } = (await res.json()) as { key: string };
  // one made for another key of ours would never be heard
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

/** `ns`: the coins to be told about; null: not known yet. */
export function usePush(ns: readonly number[] | null): { state: PushState; busy: boolean; failed: boolean; turn: (on: boolean) => void } {
  const [state, setState] = useState<PushState>("wait");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const coins = ns === null ? null : [...ns].sort((a, b) => a - b).join();

  useEffect(() => {
    let here = true;
    const look = async (): Promise<PushState> => {
      if (!able()) return apple() ? "install" : "none";
      if (Notification.permission === "denied") return "blocked";
      return Notification.permission === "granted" && (await current()) ? "on" : "off";
    };
    look().then((s) => here && setState(s), () => here && setState("none"));
    return () => {
      here = false;
    };
  }, []);

  useEffect(() => {
    if (state !== "on" || coins === null) return;
    // a wallet read token by token changes the list a few times in a row: the last one counts
    const t = setTimeout(async () => {
      let last: { at?: number; coins?: string } = {};
      try {
        last = JSON.parse(localStorage.getItem(SENT) ?? "{}");
      } catch {
        // sent again
      }
      if (last.coins === coins && Date.now() - (last.at ?? 0) < AGAIN_MS) return;
      const sub = await current().catch(() => null);
      if (sub) await tell(sub, coins).catch(() => undefined);
    }, 2_000);
    return () => clearTimeout(t);
  }, [state, coins]);

  const turn = useCallback((on: boolean) => {
    const run = async (): Promise<PushState> => {
      if (!on) {
        const sub = await current();
        if (sub) {
          // off in this browser whatever the site answers: a device that takes no more is forgotten by the next one sent
          await sub.unsubscribe();
          await send("DELETE", { e: sub.endpoint }).catch(() => undefined);
        }
        return "off";
      }
      // asked first, while the tap still counts: Safari shows the question only then
      const said = await Notification.requestPermission();
      if (said !== "granted") return said === "denied" ? "blocked" : "off";
      await tell(await subscribe(), coins ?? "");
      return "on";
    };
    setBusy(true);
    setFailed(false);
    run().then(setState, () => setFailed(true)).finally(() => setBusy(false));
  }, [coins]);

  return { state, busy, failed, turn };
}
