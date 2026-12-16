// Pure transforms from Hyperliquid's public API answers to the hub's own small types. No fetching here (that is
// lib/hub/sources.ts) and no run-time imports, so the tests load it with Node's type stripping. Every function throws
// on data it cannot trust; the loader then keeps the last good value or shows "Unavailable", never a guess.
// Field meanings are from the data spec (DATA.md sections 2 and 4) and Hyperliquid's API docs.
// The whale read (the leaderboard file, HLP's vaultDetails and 150 clearinghouseState a minute, with its parsers) went
// once the Whale tracker and the TAO perp panel, its two readers, were both gone (release candidate rel7, Dec 15, 2026).
import type { CoinMark, MarksData } from "./types";

export const INFO_URL = "https://api.hyperliquid.xyz/info";

class BadData extends Error {
  constructor(message: string) {
    super(`hyperliquid: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A perp name the hub shows as it is: letters and digits, at least one capital or digit ("BTC", "kPEPE", "0G"). */
const PERP_NAME = /^(?=.*[A-Z0-9])[A-Za-z0-9]{1,20}$/;

/**
 * `POST /info {type:"metaAndAssetCtxs"}` (the main dex) -> every listed perp's mark (and mid, when its book has one),
 * 24 hour volume and open interest:
 * the TAO "Now" and the Bittensor section's USD figures, the crypto heatmap and the Fear & Greed panel's Perps view (open
 * interest, volume and mark; its funding rates are perpRates below, from the same answer) read this one entry
 * (hub-marks-v4).
 * Paired by position in the answer, then used by name, never by index. A delisted perp is skipped, and so is a row without a finite positive markPx and prevDayPx or a plain name
 * (never guessed: no oracle price stands in for a mark). A dayNtlVlm or openInterest that cannot be read is kept as
 * null (only the heatmap needs them, so one bad field never takes away a perp's mark). `listed` counts every listed
 * perp, so the heatmap can say how many of them it shows. Throws BadData when the answer is not [meta, contexts] of
 * equal length, or when fewer than half of the listed perps can be read (a changed format fails the read, so the last
 * good entry is served, instead of shrinking the hub).
 */
export function parseMarks(raw: unknown): MarksData {
  if (!Array.isArray(raw) || raw.length !== 2) throw new BadData("metaAndAssetCtxs is not [meta, ctxs]");
  const [meta, ctxs] = raw;
  if (!isObj(meta) || !Array.isArray(meta.universe) || !Array.isArray(ctxs) || meta.universe.length !== ctxs.length) {
    throw new BadData("metaAndAssetCtxs universe and contexts do not line up");
  }
  const out: CoinMark[] = [];
  const seen = new Set<string>();
  let listed = 0;
  meta.universe.forEach((u: unknown, i: number) => {
    const c = ctxs[i];
    if (!isObj(u) || u.isDelisted === true) return;
    listed++;
    if (typeof u.name !== "string" || !PERP_NAME.test(u.name) || seen.has(u.name) || !isObj(c)) return;
    const markPx = n(c.markPx);
    const prevDayPx = n(c.prevDayPx);
    if (!(Number.isFinite(markPx) && markPx > 0 && Number.isFinite(prevDayPx) && prevDayPx > 0)) return;
    const amount = (v: unknown) => {
      const x = n(v);
      return Number.isFinite(x) && x >= 0 ? x : null;
    };
    seen.add(u.name);
    const midPx = n(c.midPx);
    const row: CoinMark = { coin: u.name, markPx, prevDayPx, dayNtlVlm: amount(c.dayNtlVlm), openInterest: amount(c.openInterest) };
    if (Number.isFinite(midPx) && midPx > 0) row.midPx = midPx;
    out.push(row);
  });
  if (!out.length || out.length < listed / 2) throw new BadData(`only ${out.length} of ${listed} listed perps have a usable mark`);
  return { coins: out, listed };
}

/**
 * `POST /info {type:"allMids"}` (weight 2; about 25 KB and 1,436 entries on Dec 7, 2026, spot pairs included) -> the mid
 * price of every perp on the main dex, by its own name: the live endpoint (app/(swarm)/swarm/api/hub/live) sends these
 * to the browser every few seconds, so the heatmap and the TAO and BTC prices follow the market between the page's
 * minute refreshes. Spot pairs ("@107", "PURR/USDC") and builder-deployed markets ("xyz:SP500") are left out by their
 * names; a value that is not a finite positive number is left out (never guessed). Throws BadData when the answer is
 * not an object or holds no perp at all (a changed format then keeps the browser's last numbers).
 */
export function parseAllMids(raw: unknown): Record<string, number> {
  if (!isObj(raw)) throw new BadData("allMids is not an object");
  const out: Record<string, number> = {};
  let n = 0;
  for (const [name, v] of Object.entries(raw)) {
    if (!PERP_NAME.test(name)) continue;
    const px = n2(v);
    if (!(Number.isFinite(px) && px > 0)) continue;
    out[name] = px;
    n++;
  }
  if (!n) throw new BadData("allMids has no perp mid");
  return out;
}

/** A mid as Hyperliquid writes it: a decimal string ("47901.5"); a number is taken as it is. */
const n2 = (v: unknown): number => (typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN);

/** A perp's funding rate for the hour being accrued, a fraction an hour (0.0000125 = 0.00125% an hour). */
export type PerpRate = [coin: string, hourly: number];

/**
 * The same `metaAndAssetCtxs` answer (the marks read, hub-marks-v4) -> each listed perp's funding rate for the hour
 * being accrued, by its own name, in the answer's order: the Fear & Greed panel's Perps view (Dec 15, 2026), at no new
 * request. Only a signed decimal is taken ("-0.0000034"; a finite number as it is); a perp whose rate cannot be read, a
 * delisted perp and a name the marks would not show are left out, never guessed. Never throws (the marks are what
 * fails a read): a changed format gives fewer rows, and the view says how many it has. About 3.5 KB for 179 perps.
 */
export function perpRates(raw: unknown): PerpRate[] {
  if (!Array.isArray(raw) || raw.length !== 2) return [];
  const [meta, ctxs] = raw;
  if (!isObj(meta) || !Array.isArray(meta.universe) || !Array.isArray(ctxs) || meta.universe.length !== ctxs.length) return [];
  const out: PerpRate[] = [];
  const seen = new Set<string>();
  meta.universe.forEach((u: unknown, i: number) => {
    const c = ctxs[i];
    if (!isObj(u) || u.isDelisted === true || typeof u.name !== "string" || !PERP_NAME.test(u.name) || seen.has(u.name) || !isObj(c)) return;
    const f = c.funding;
    const rate = typeof f === "string" && /^-?\d+(\.\d+)?$/.test(f) ? Number(f) : typeof f === "number" ? f : NaN;
    if (!Number.isFinite(rate)) return;
    seen.add(u.name);
    out.push([u.name, rate]);
  });
  return out;
}
