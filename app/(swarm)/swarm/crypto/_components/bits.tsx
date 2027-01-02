"use client";

import { coinLogo, litChecks, momTone, momWord, unitOf, type Coin, type CoinRow } from "@/lib/hub/coins";
import { moveTone, signedPct } from "@/lib/hub/format";
import { useLiveMids } from "../../hub/_components/liveData";

/** A coin's price now: Hyperliquid's live one once it is newer than the page's. */
export function useCoinPrice(at: number): (r: Pick<CoinRow, "perp" | "px">) => number {
  const live = useLiveMids();
  return (r) => {
    const mid = live && live.t > at ? live.mids.get(r.perp) : undefined;
    return mid ? mid / unitOf(r.perp) : r.px;
  };
}

/** Marks drawn in a dark color, for a light page: they get a light ground. */
const DARK = new Set(["ETH", "XRP", "ADA", "XLM", "UNI", "NEAR", "DOT", "ONDO", "WLD", "INJ", "ICP"]);

export function CoinLogo({ coin, size }: { coin: Pick<Coin, "s" | "perp">; size: number }) {
  return (
    <span className="cy-logo" data-dark={DARK.has(coin.s) || undefined} style={{ width: size, height: size }} aria-hidden="true">
      {/* our own small file, its size set: next/image would add nothing but a loader */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={coinLogo(coin.perp)} alt="" width={size} height={size} loading="lazy" decoding="async" />
    </span>
  );
}

export function Move({ now, was }: { now: number; was: number | null }) {
  if (!was) return <i className="wh-flat">New</i>;
  const x = now / was - 1;
  return <b className={moveTone(x, 1)}>{signedPct(x, 1)}</b>;
}

/** Six parts, as many lit as checks are on, and the word for it. */
export function Momentum({ row }: { row: Pick<CoinRow, "mom"> }) {
  const on = litChecks(row);
  if (on === null) return <i className="wh-flat">Too new</i>;
  return (
    <span className="cy-mom" data-tone={momTone(on)}>
      <span className="cy-seg" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((i) => <i key={i} data-on={i <= on || undefined} />)}</span>
      <em>{momWord(on)}</em>
      <span className="sr-only">{on} of 6</span>
    </span>
  );
}
