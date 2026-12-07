// The crypto heatmap's perps (Market sentiment): Hyperliquid's main dex, from the hub's one marks read (hub-marks-v3,
// lib/hub/sources.ts; parsed by lib/hub/hyperliquid.ts parseMarks), so the heatmap costs no read of its own. Pure: no
// run-time imports (the tests load it with Node's type stripping).
//
// The rule, decided on the read of Dec 4, 2026, 05:28 UTC (tests/fixtures/hub/hl-meta-ctxs-2026-12-04.json.gz): every
// listed perp with positive 24 hour volume (and a mark and open interest that can be read; the info line shows N of the
// listed). That day all 179 listed perps had traded (the least, $26K). The 79 below the
// top 100 by volume held 0.07% of the volume, so a top 100 cut would have changed nothing visible when sized by volume,
// but 11 of them were in the top 100 by open interest (SYRUP 67th), so the cut would have taken real tiles out of the
// open interest view, and "Up 24H n of N" would describe an arbitrary slice instead of the whole main market. Tiles too
// small to see are slivers on a desktop (hover and the arrow keys still reach them) and join "Other N" on a phone; the
// table lists every one.
import type { CoinMark } from "./types";

/** A 24H change, a fraction: a price against the mark 24 hours ago. The one formula for the server's prices and the
 * browser's live mids (lib/hub/live.ts), so a tile coloured by either never disagrees with the other. */
export function change24h(px: number, prevDayPx: number): number {
  return px / prevDayPx - 1;
}

/** The price the hub shows for a perp: its mid (what the browser's live allMids are), else its mark. The server's
 * tiles and the live ones are then the same kind of price, so a tile never changes colour from the switch alone
 * (Dec 7, 2026: mark against mid moved 7 of 179 tiles a colour step). */
export function shownPx(m: Pick<CoinMark, "markPx" | "midPx">): number {
  return m.midPx !== undefined && m.midPx > 0 ? m.midPx : m.markPx;
}

/**
 * A perp as the panel gets it, named as Hyperliquid names it: a "k" perp (kPEPE, kBONK, kSHIB, ...) trades 1,000 of the
 * token, so its price is per 1,000.
 */
export type MarketCoin = {
  coin: string;
  /** Price, USD per unit of the perp: the mid, else the mark (shownPx). */
  price: number;
  /** 24H change, a fraction (0.0123 = +1.23%): price / prevDayPx - 1 (change24h, which the live mids use too). */
  ch24h: number;
  /** The mark 24 hours ago, USD per unit of the perp (prevDayPx): what a live mid's 24H change is measured from. */
  prev: number;
  /** 24 hour notional volume, USD (dayNtlVlm). */
  vol: number;
  /** Open interest, USD: openInterest (units of the perp) x markPx. */
  oi: number;
};

/**
 * The heatmap's perps: every listed perp with a mark, positive 24 hour volume and a readable open interest (both sizes
 * need it), largest volume first (ties by name).
 */
export function marketCoins(marks: CoinMark[]): MarketCoin[] {
  const out: MarketCoin[] = [];
  for (const m of marks) {
    const vol = m.dayNtlVlm;
    const oi = m.openInterest;
    if (vol === null || !(vol > 0) || oi === null || !(m.markPx > 0) || !(m.prevDayPx > 0)) continue;
    const px = shownPx(m);
    out.push({ coin: m.coin, price: px, ch24h: change24h(px, m.prevDayPx), prev: m.prevDayPx, vol, oi: oi * m.markPx });
  }
  return out.sort((a, b) => b.vol - a.vol || (a.coin < b.coin ? -1 : a.coin > b.coin ? 1 : 0));
}

/** The token a 1,000-unit perp trades ("k" and a capital: kPEPE trades 1,000 PEPE), or null for any other perp. */
export function perThousand(coin: string): string | null {
  return /^k[A-Z0-9]/.test(coin) ? coin.slice(1) : null;
}

/** The 1,000-unit perps among them (kPEPE, kBONK, ...), whose prices are per 1,000 of the token. */
export function thousandPerps(coins: Pick<MarketCoin, "coin">[]): string[] {
  return coins.map((c) => c.coin).filter((c) => perThousand(c) !== null);
}
