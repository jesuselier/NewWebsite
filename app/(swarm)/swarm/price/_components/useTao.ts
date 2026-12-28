"use client";

import { useLiveMids } from "../../hub/_components/liveData";

/** TAO's price now: the page's own until the hub's live feed brings a newer one. */
export function useTao(server: { usd: number; at: number }): { usd: number; at: number; live: boolean } {
  const mids = useLiveMids();
  const m = mids && mids.t > server.at ? mids.mids.get("TAO") : undefined;
  return m === undefined ? { usd: server.usd, at: server.at, live: false } : { usd: m, at: mids!.t, live: true };
}
