"use client";

import { keptList } from "../../_member/kept";

// What a member follows, kept in this browser only: wallets (Jesus, Dec 28, 2026: "whale wallets that are moving or I might
// want to track") and subnets (the Terminal's strip).
const NONE: readonly never[] = [];
const wallets = keptList("swarm-whales", (x): x is string => typeof x === "string" && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(x), 200);
const subnets = keptList("swarm-subnets", (x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0 && x < 10_000, 40);

export const toggleFollow = wallets.toggle;
export const useFollowed = (): readonly string[] => wallets.use() ?? NONE;
export const toggleSubnet = subnets.toggle;
export const putSubnets = subnets.put;
/** Null: this member never followed one. */
export const useSubnets = subnets.use;
