"use client";

import { useMemo } from "react";
import type { TapeCodes } from "@/lib/hub/tape";
import type { NetRow } from "@/lib/hub/terminal";
import { lookOf } from "@/lib/hub/walletLook";
import { pastKnown, type Whale, type WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import type { BagView } from "../../portfolio/_components/useBags";
import { usePrices } from "./bits";
import type { NetView } from "./SubnetCard";
import { useLook, useNames } from "./useLook";

/** A page's view and, where the page has it, how the chain's trades are told apart (tape.ts): without it nobody's past can be read. */
export type PortView = NetView & { codes?: TapeCodes | null };
type Desk = { whales: WhaleView; rows: NetRow[] };

/**
 * One wallet as a page's lists have it. One that is in none of them, or whose whole past they don't know, is read from
 * the chain by the browser, and so is a pasted one (`whole`). `wait`: what it held before is still being read.
 */
export function useWhale({ page, rows, w, whole }: { page: PortView; rows: readonly NetRow[]; w: string; whole?: boolean }) {
  // a page about something else (the Hub) has the prices and no more: whale watch's own answer has the rest
  const { data } = useDesk<Desk>(page.codes ? null : "whales");
  const full: PortView = page.codes ? page : (data?.whales ?? page);
  const listed = full.whales.find((x) => x.w === w) ?? full.movers.find((x) => x.w === w);
  const known = listed !== undefined && pastKnown(listed, (n) => full.price[n] ?? 0);
  const got = useLook(whole || !known ? w : undefined);
  const names = useNames(full.who[w] === undefined);
  const { price } = usePrices(full);
  const priced = Object.keys(full.price).length > 0;
  const looked = priced && got !== null && typeof got === "object" ? lookOf(w, got.now, got.was, price, listed) : null;
  const x: Whale | undefined = looked ?? listed;
  const view = names ? { ...full, who: { ...names, ...full.who } } : full;
  const list = rows.length ? rows : (data?.rows ?? rows);
  const ours = listed !== undefined || full.who[w] !== undefined;
  /** The same for the Portfolio's own engine. */
  const bags = useMemo((): BagView => ({
    at: full.at,
    taoUsd: full.taoUsd,
    ours,
    rows: list.map((r) => ({ n: r.n, px: r.px, score: r.score, verdict: r.verdict, name: full.nets[r.n]?.name ?? `Subnet ${r.n}`, logo: full.nets[r.n]?.logo ?? null, tag: full.nets[r.n]?.tag })),
  }), [full.at, full.taoUsd, full.nets, list, ours]);
  return {
    x, view, bags,
    codes: priced && list.length ? (full.codes ?? null) : null,
    /** Whether anybody has named it is known by now. */
    sure: names !== null || full.who[w] !== undefined,
    wait: (got !== null && typeof got === "object" && got.was === null) || (!known && got === "wait"),
    /** Why there is nothing to show yet. */
    not: got === "typo" || got === "failed" ? got : null,
  };
}
