"use client";

import { compact } from "@/lib/hub/format";
import type { Words } from "@/lib/hub/subnetFacts";
import { priceText } from "@/lib/hub/subnetView";
import { useUnit } from "./unit";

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
