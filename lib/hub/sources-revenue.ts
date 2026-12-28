import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { REVENUE_URL, parseRevenue, type RevenueBook } from "./revenue";
import seed from "./revenueSeed.json";

// Subnet revenue (lib/hub/revenue.ts), read from the source's own page twice a day; its numbers move once a day. When the
// page does not answer or has changed, the last good copy stays (the Data Cache's, else the committed one,
// scripts/build-revenue-seed.mjs).

const BUDGET_MS = 10_000;
const MAX_BYTES = 3_000_000;

const revenueCached = cached(
  async (): Promise<RevenueBook> => {
    const res = await fetch(REVENUE_URL, { signal: AbortSignal.timeout(BUDGET_MS), redirect: "error", headers: { accept: "text/html" } });
    if (!res.ok) throw new Error(`revenue: HTTP ${res.status}`);
    const html = await res.text();
    if (html.length > MAX_BYTES) throw new Error(`revenue: ${html.length} characters`);
    return parseRevenue(html);
  },
  ["hub-revenue-v1"],
  { revalidate: 43200, tags: ["hub-revenue"] },
);

let last: RevenueBook = seed;

/** What each subnet earned; never throws. */
export const getRevenue = cache(async (): Promise<RevenueBook> => {
  try {
    last = await revenueCached();
  } catch (error) {
    console.warn(`[hub] ${(error as Error)?.message}; serving ${last.through}`);
  }
  return last;
});
