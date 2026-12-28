"use client";

import type { Bar } from "@/lib/hub/taoPrice";
import { useLiveMids } from "../../hub/_components/liveData";

/** TAO's price now: the page's own until the hub's live feed brings a newer one, with the last day's hourly candles (`bars`). */
export function useTao(server: { usd: number; at: number }): { usd: number; at: number; live: boolean; bars: readonly Bar[] | null } {
  const mids = useLiveMids();
  const m = mids && mids.t > server.at ? mids.mids.get("TAO") : undefined;
  return m === undefined ? { usd: server.usd, at: server.at, live: false, bars: null } : { usd: m, at: mids!.t, live: true, bars: mids!.tao ?? null };
}
