// Pure transform for the Crypto Fear and Greed Index from alternative.me (GET https://api.alternative.me/fng/?limit=31).
// Their terms allow commercial use "as long as the attribution is given right next to the display of the data", so the
// panel prints "Data from alternative.me" beside the number. No run-time imports (tests use Node's type stripping).
import type { FearGreedData } from "./types";

export const FNG_URL = "https://api.alternative.me/fng/?limit=31";
export const FNG_PAGE = "https://alternative.me/crypto/fear-and-greed-index/";

const value = (v: unknown): number | null => {
  const x = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isInteger(x) && x >= 0 && x <= 100 ? x : null;
};

/** -> the index, its words, yesterday, a week ago and 30 days ago, and `asOf` = the day the index is for (ms). */
export function parseFng(raw: unknown): { data: FearGreedData; asOf: number } {
  const r = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const meta = r && typeof r.metadata === "object" && r.metadata !== null ? (r.metadata as Record<string, unknown>) : null;
  if (meta && meta.error) throw new Error(`fng: source error ${String(meta.error).slice(0, 80)}`);
  const rows = r && Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : null;
  if (!rows || !rows.length) throw new Error("fng: no data");
  const today = rows[0];
  const v = value(today.value);
  const ts = Number(today.timestamp);
  // The source's own word for the value; letters and spaces only, so nothing odd can reach the page.
  const label = typeof today.value_classification === "string" ? today.value_classification.replace(/[^A-Za-z ]/g, "").trim().slice(0, 24) : "";
  if (v === null || !Number.isFinite(ts) || ts < 1.6e9 || !label) throw new Error("fng: unreadable latest value");
  const at = (i: number) => (rows[i] ? value(rows[i].value) : null);
  return {
    data: { value: v, label, yesterday: at(1), weekAgo: at(7), monthAgo: at(30) },
    asOf: ts * 1000,
  };
}
