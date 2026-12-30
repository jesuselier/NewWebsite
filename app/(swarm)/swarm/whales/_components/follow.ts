"use client";

import { keptList } from "../../_member/kept";

// What a member starred, kept in this browser only: wallets (Jesus, Dec 29, 2026: "for whale watch we should be able to star
// wallets we want to track") and subnets, which are the Terminal's watchlist (Dec 29, 2026: "it's a watchlist I'm supposed to star
// things to add to my watchlist"). The watchlist has both: "whale watch stars should be able to be put onto the watchlist".
const NONE: readonly never[] = [];
const wallets = keptList("swarm-whales", (x): x is string => typeof x === "string" && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(x), 200);
const subnets = keptList("swarm-subnets", (x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0 && x < 10_000, 200);

export const toggleFollow = wallets.toggle;
export const useFollowed = (): readonly string[] => wallets.use() ?? NONE;
export const toggleSubnet = subnets.toggle;
export const addSubnets = subnets.add;
/** The watchlist; null: this member never starred one. */
export const useSubnets = subnets.use;
export const starredNow = subnets.get;
