"use client";

import { useLiveChain, useLiveMids } from "../../hub/_components/liveData";

/** A subnet's price now: the page's own until the live feed (the hub's, asked every few seconds) brings a newer one. */
export type Now = { tao: number | null; usd: number | null; at: number; live: boolean };

export function useNow(netuid: number, server: { tao: number | null; taoUsd: number | null; at: number }): Now {
  const chain = useLiveChain();
  const mids = useLiveMids();
  const p = chain && chain.t > server.at ? chain.prices.get(netuid) : undefined;
  const m = mids && mids.t > server.at ? mids.mids.get("TAO") : undefined;
  // no price from the server: nobody can trade it yet, so the feed's number is not a price either
  const tao = server.tao === null ? null : (p ?? server.tao);
  const rate = m ?? server.taoUsd;
  return { tao, usd: tao !== null && rate !== null ? tao * rate : null, at: p !== undefined ? chain!.t : server.at, live: p !== undefined };
}
