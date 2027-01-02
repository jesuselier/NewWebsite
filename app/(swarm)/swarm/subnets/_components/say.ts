"use client";

import { compact } from "@/lib/hub/format";
import type { Words } from "@/lib/hub/subnetFacts";
import { priceText } from "@/lib/hub/subnetView";
import { useLiveTao } from "../../hub/_components/liveData";
import { useUnit } from "./unit";

/** TAO's price in dollars now: the page's own until the live feed brings a newer one. Every dollar on a page goes by it, so an
    amount never says something else than the price over it, or than the same amount on another page. */
export function useRate(server: { taoUsd: number | null; at: number }): number | null {
  const now = useLiveTao(server.at);
  return server.taoUsd === null ? null : (now ?? server.taoUsd);
}

/** A finding's words with its amounts in the visitor's unit, and one amount alone (`px`: as a price). */
export function useSay(taoUsd: number | null) {
  const unit = useUnit(taoUsd !== null);
  const amount = (tao: number, px = false) => {
    const v = unit === "usd" ? tao * taoUsd! : tao;
    if (px) return priceText(v, unit);
    return unit === "usd" ? `$${compact(v)}` : `${compact(v)} TAO`;
  };
  return { unit, amount, say: (w: Words) => w.map((x) => (typeof x === "string" ? x : amount(x.tao, x.px))).join("") };
}
