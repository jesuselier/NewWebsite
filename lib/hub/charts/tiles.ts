// The whale panels' shared pieces: stat tiles as plain values, lines with number parts, and the USD notional format.
// Pure: no React, no DOM; run-time imports only from the hub's pure modules by .ts path.
import { compactUsd } from "../format.ts";

/** Text with some parts set as numbers (`b`: rendered as <b class="num">, tabular mono, text colour). */
export type Words = { t: string; b?: boolean }[];
export const wordsText = (w: Words): string => w.map((p) => p.t).join("");

/**
 * One stat tile as plain values (StatTiles.tsx renders it): a label of at most 4 words, no colon; the value (null: the
 * hub's muted n/a); optionally a muted qualifier after it (`unit`), a side's colour dot before the label (`key`: the
 * chart's legend for that side, so the plot needs no key of its own), the value in a side's or a direction's colour
 * (`tone`) and a delta chip (`dir`: up teal, down coral, or coloured by side: long teal, short coral).
 */
export type Tile = {
  label: string;
  value: string | null;
  unit?: string;
  key?: "long" | "short";
  tone?: Tone;
  /** `room`: the chip's widest text in normal running, digits as 0s ("Net short 00%"), so a new figure at the minute's
   * refresh never moves the chip from beside the value to under it (StatDelta.room). */
  delta?: { text: string; dir: "up" | "down" | "flat" | "long" | "short"; room?: string };
  /** A split tile (StatTile.cols): two to four values of one measure side by side, each under its own short key and
   * after its side's dot; `label` is then for screen readers only and `value` is not used. */
  cols?: { key: string; value: string | null; dot?: "long" | "short" }[];
};

/** A value's colour: a side (long teal, short coral) or a direction (up teal, down coral). */
export type Tone = "long" | "short" | "up" | "down";

/** The tone of a signed amount as it prints (none for zero). */
export function toneOf(x: number): Tone | undefined {
  return x > 0 ? "up" : x < 0 ? "down" : undefined;
}

/** USD notional, 3 significant digits ("$51.9M"); nothing reads "$0" (never "$0.00"). */
export function usd(x: number): string {
  return Math.abs(x) < 0.5 ? "$0" : compactUsd(x);
}
