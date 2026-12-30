"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { MOST_LEVELS, isLevel, type Level, type Wants } from "@/lib/hub/alerts";
import { starredNow, useSubnets } from "../whales/_components/follow";
import { keptList } from "./kept";

// Notifications on this device (Dec 28, 2026; lib/hub/bagAlerts.ts sends them): what happens to the coins a member holds and
// to those they starred, his signals, and the prices they set (Dec 30). What goes to the site: where the browser takes
// notifications, the coins' numbers, and those prices. Never an address or an amount.
const HOME = "/brand/swarm/app/";
const ROUTE = "/swarm/api/hub/alerts";
/** What was last sent, and when: again when it changes, and once a day, so a device in use is never forgotten. */
const SENT = "swarm-bags-push";
const AGAIN_MS = 86_400_000;
/** With prices set: which of them were reached is asked this often at most when a page opens. */
const TOLD_MS = 600_000;

export type PushState = "wait" | "none" | "install" | "blocked" | "off" | "on";
const able = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** An iPhone or iPad shows notifications only for a page that was added to its Home Screen. */
const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const bytes = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function current(): Promise<PushSubscription | null> {
  return (await (await navigator.serviceWorker.getRegistration(HOME))?.pushManager.getSubscription()) ?? null;
}
async function send(method: "POST" | "DELETE", body: object): Promise<unknown> {
  const res = await fetch(ROUTE, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`alerts: HTTP ${res.status}`);
  return res.json();
}

// ---------- what this member wants to hear about, kept in this browser

/** The switches of the Alerts window that are off; a kind that comes later is on. */
export const KINDS = ["signals", "held", "starred"] as const;
export type Kind = (typeof KINDS)[number];
const off = keptList("swarm-alerts-off", (x): x is Kind => KINDS.includes(x as Kind), KINDS.length);
export const toggleKind = off.toggle;
export const useKindsOff = (): readonly Kind[] => off.use() ?? NONE;
const NONE: readonly never[] = [];

const levels = keptList("swarm-levels", isLevel, MOST_LEVELS);
export const useLevels = (): readonly Level[] => levels.use() ?? NONE;
export const addLevel = (n: number, usd: number, up: boolean): void => levels.put([...levels.get(), [n, usd, up ? 1 : 0, Date.now()]]);
export const dropLevel = (at: number): void => levels.put(levels.get().filter((l) => l[3] !== at));

type Sent = { at?: number; coins?: string; body?: string };
function lastSent(): Sent {
  try {
    return (JSON.parse(localStorage.getItem(SENT) ?? "{}") as Sent | null) ?? {};
  } catch {
    return {};
  }
}
/** The coins held, as the Portfolio last read them; null: this page has not, and the last it did still count. */
let held: string | null = null;
const coinsNow = (): string => held ?? lastSent().coins ?? "";
function wanted(): Wants {
  const no = off.get();
  const coins = coinsNow();
  return {
    ns: coins && !no.includes("held") ? coins.split(",").map(Number) : [],
    st: no.includes("starred") ? [] : [...starredNow()].sort((a, b) => a - b),
    sg: no.includes("signals") ? 0 : 1,
    lv: [...levels.get()],
  };
}
async function tell(sub: PushSubscription): Promise<void> {
  const want = wanted();
  const got = (await send("POST", { sub: sub.toJSON(), ...want })) as { told?: number[] };
  try {
    localStorage.setItem(SENT, JSON.stringify({ at: Date.now(), coins: coinsNow(), body: JSON.stringify(want) } satisfies Sent));
  } catch {
    // private mode: sent again next time
  }
  // reached, and told: it is done
  if (got.told?.length) levels.put(levels.get().filter((l) => !got.told!.includes(l[3])));
}

// ---------- whether this device shows them: one answer for every bell on the page

let state: PushState = "wait";
const listeners = new Set<() => void>();
const say = (next: PushState) => {
  state = next;
  for (const l of listeners) l();
};
const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
async function look(): Promise<PushState> {
  if (!able()) return apple() ? "install" : "none";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await current()) ? "on" : "off";
}
let looked = false;
const lookOnce = () => {
  if (looked) return;
  looked = true;
  look().then(say, () => say("none"));
};

let timer: ReturnType<typeof setTimeout> | undefined;
/** Sends what is wanted when it is not what was sent. A wallet read token by token, or a few taps, change it a few times in a row: the last one counts. */
function keepUp(wait = 2_000): void {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (state !== "on") return;
    const last = lastSent();
    if (last.body === JSON.stringify(wanted()) && Date.now() - (last.at ?? 0) < (levels.get().length ? TOLD_MS : AGAIN_MS)) return;
    const sub = await current().catch(() => null);
    if (sub) await tell(sub).catch(() => undefined);
  }, wait);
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
async function turnTo(on: boolean): Promise<PushState> {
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
  await tell(await subscribe());
  return "on";
}

/** `coins`: what is held, from the page that knows; null: not known yet. */
export function usePush(coins: readonly number[] | null = null): { state: PushState; busy: boolean; failed: boolean; turn: (on: boolean) => void } {
  const now = useSyncExternalStore(listen, () => state, () => "wait" as const);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [kinds, stars, set] = [useKindsOff(), useSubnets(), useLevels()];
  const has = coins === null ? null : [...coins].sort((a, b) => a - b).join();

  useEffect(lookOnce, []);
  useEffect(() => {
    if (has !== null) held = has;
    if (now === "on") keepUp();
  }, [now, has, kinds, stars, set]);

  const turn = useCallback((on: boolean) => {
    setBusy(true);
    setFailed(false);
    turnTo(on).then(say, () => setFailed(true)).finally(() => setBusy(false));
  }, []);

  return { state: now, busy, failed, turn };
}
