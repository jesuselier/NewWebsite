"use client";

import { useSyncExternalStore } from "react";

// The TAO price panel's view (Jesus, Dec 16, 2026: "Tao vs btc on mobile and desktop should be a toggle in Tao price
// section instead of having its own section"): USD, the TAO price chart, or BTC, the TAO vs BTC chart that was a panel
// of its own until then. One choice for the page, shared by the switch in the panel's header and the panel's body
// (charts/TaoView.tsx). Nothing remembers it: a reload opens on USD again, as the Fear & Greed panel's tabs do. The
// server and hydration render USD (getServerSnapshot); a link to an old anchor of the BTC chart (BTC_ANCHORS) opens the
// BTC view once the page runs (HashLanding.tsx), and the address keeps #taobtc while the BTC view is shown.

export type TaoCur = "usd" | "btc";

/**
 * Anchors that open the BTC view: TAO vs BTC's own (taobtc, its panel until Dec 16, 2026) and the TAO perp's (taoperp,
 * a panel until Dec 15, 2026, whose links opened TAO vs BTC). Both land on #tao (HashLanding.tsx MOVED_ANCHORS). Their
 * only elements are TAO price's empty, hidden alias spans (so a link lands natively before the page runs, and without
 * JavaScript); the BTC view itself is a state of the #tao panel, not a place of its own.
 */
export const BTC_ANCHORS: readonly string[] = ["taobtc", "taoperp"];
/** The BTC view's own link: the address bar names it once a link to either anchor has landed (HashLanding.tsx). */
export const BTC_ANCHOR = "taobtc";

let picked: TaoCur = "usd";
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = (): TaoCur => picked;
const server = (): TaoCur => "usd";

/** Shows a view of the TAO price panel (the header's switch, or a link to an old TAO vs BTC anchor). */
export function setTaoView(view: TaoCur): void {
  if (view === picked) return;
  picked = view;
  listeners.forEach((l) => l());
}

/**
 * The switch's choice: the view, and an address that named the BTC view (#taobtc) names the panel again on USD, so a
 * reload or a copied link opens what is shown.
 */
export function pickTaoView(view: TaoCur): void {
  setTaoView(view);
  if (view === "usd" && location.hash === `#${BTC_ANCHOR}`) history.replaceState(null, "", "#tao");
}

/** The TAO price panel's view: "usd" (the default) or "btc". */
export function useTaoView(): TaoCur {
  return useSyncExternalStore(subscribe, read, server);
}
