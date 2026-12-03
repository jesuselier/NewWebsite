// Scales, ticks and axis number formats for the hub's hand-built SVG charts (BUILD-SPEC section 5). Pure: plain
// numbers in, plain numbers and strings out, no DOM. Its only run-time import is the hub's own pure formatter, by its
// .ts path so Node's type stripping can load it in the tests (tsconfig allowImportingTsExtensions).
import { compact, num, utcDay } from "../format.ts";

export const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The smallest of 1, 2, 2.5, 5 or 10 x 10^k at or above `raw` (raw > 0): 1,492.7 -> 2,000; 41.9 -> 50; 0.3 -> 0.5. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const k = 10 ** Math.floor(Math.log10(raw));
  const m = raw / k;
  // a hair of tolerance so 2.0000000001 (float noise) stays 2
  const step = (m <= 1 + 1e-9 ? 1 : m <= 2 + 1e-9 ? 2 : m <= 2.5 + 1e-9 ? 2.5 : m <= 5 + 1e-9 ? 5 : 10) * k;
  return Number(step.toPrecision(12));
}

/**
 * The liquidation ladder's band width for a mark (BUILD-SPEC 7.1): 2.5% of the mark rounded UP to 1, 2, 2.5 or 5 x
 * 10^k. BTC 59,709 -> 2,000; ETH 1,676 -> 50; SOL 72.6 -> 2; HYPE 67.3 -> 2.
 */
export function bandStep(mark: number): number {
  return niceStep(mark * 0.025);
}

/** A linear map from [d0, d1] to [r0, r1] (a flat domain maps to the middle of the range). */
export function linear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0;
  if (!span) return () => (r0 + r1) / 2;
  const k = (r1 - r0) / span;
  return (v: number) => r0 + (v - d0) * k;
}

export type LinTicks = { lo: number; hi: number; step: number; ticks: number[] };

/**
 * Round gridlines for a value axis: the domain [lo, hi] widened to whole steps of 1, 2, 2.5 or 5 x 10^k, with at most
 * `maxCount` ticks (at least 2). A flat or empty domain is widened around its value.
 */
export function linTicks(lo: number, hi: number, maxCount: number): LinTicks {
  let a = Math.min(lo, hi);
  let b = Math.max(lo, hi);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { lo: 0, hi: 1, step: 1, ticks: [0, 1] };
  if (a === b) {
    const pad = a === 0 ? 1 : Math.abs(a) * 0.1;
    a -= pad;
    b += pad;
  }
  const max = Math.max(2, Math.floor(maxCount));
  let step = niceStep((b - a) / (max - 1));
  for (let i = 0; i < 40; i++) {
    const n0 = Math.floor(a / step + 1e-9);
    const n1 = Math.ceil(b / step - 1e-9);
    if (n1 - n0 + 1 <= max) {
      const ticks: number[] = [];
      for (let n = n0; n <= n1; n++) ticks.push(Number((n * step).toPrecision(12)));
      return { lo: ticks[0], hi: ticks[ticks.length - 1], step, ticks };
    }
    step = niceStep(step * 1.0001);
  }
  return { lo: a, hi: b, step: b - a, ticks: [a, b] };
}

/** How many ticks fit along `plotPx` with at least `minGapPx` between them: never fewer than 2. */
export function tickCountFor(plotPx: number, minGapPx: number): number {
  if (!(plotPx > 0) || !(minGapPx > 0)) return 2;
  return Math.max(2, Math.floor(plotPx / minGapPx) + 1);
}

export type TimeTick = { t: number; label: string };

/**
 * Date ticks between t0 and t1 (ms, UTC), at most `maxCount`: whole days (1, 2, 7 or 14 apart, "Nov 4"), then the
 * first of a month (1, 2, 3 or 6 apart; "Oct 2026" on the first tick and in January, "Nov" otherwise), then years.
 */
export function timeTicks(t0: number, t1: number, maxCount: number): TimeTick[] {
  const max = Math.max(1, Math.floor(maxCount));
  if (!(t1 >= t0)) return [];
  const opts: ["day" | "month" | "year", number][] = [
    ["day", 1], ["day", 2], ["day", 7], ["day", 14], ["month", 1], ["month", 2], ["month", 3], ["month", 6], ["year", 1], ["year", 2], ["year", 5],
  ];
  for (const [unit, k] of opts) {
    const out: number[] = [];
    if (unit === "day") {
      if ((t1 - t0) / DAY / k > max + 1) continue;
      for (let t = Math.ceil(t0 / DAY) * DAY; t <= t1; t += DAY) if (Math.round(t / DAY) % k === 0) out.push(t);
    } else {
      const d = new Date(t0);
      let y = d.getUTCFullYear();
      let m = d.getUTCMonth();
      for (;;) {
        const t = Date.UTC(y, m, 1);
        if (t > t1) break;
        if (t >= t0 && (unit === "month" ? m % k === 0 : m === 0 && y % k === 0)) out.push(t);
        m++;
        if (m > 11) {
          m = 0;
          y++;
        }
      }
    }
    if (out.length && out.length <= max) {
      return out.map((t, i) => {
        const d = new Date(t);
        const label =
          unit === "year"
            ? String(d.getUTCFullYear())
            : unit === "month"
              ? i === 0 || d.getUTCMonth() === 0
                ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
                : MONTHS[d.getUTCMonth()]
              : utcDay(t);
        return { t, label };
      });
    }
  }
  return [];
}

/** Decimals an axis needs to print every tick of `step` exactly: 2,000 -> 0; 0.5 -> 1; 0.25 -> 2; 0.0002 -> 4. */
export function stepDecimals(step: number): number {
  if (!(step > 0)) return 0;
  for (let d = 0; d <= 10; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-6) return d;
  return 10;
}

/** A tick on a price or value axis, grouped, with the decimals its step needs: 60,000; 1.5; 0.0012. */
export function axisNum(x: number, step: number): string {
  return num(x, stepDecimals(step));
}

/** A tick on a USD notional axis: "$0", "$20M", "$2.5M", "$500K" (trailing .0 dropped). */
export function axisUsd(x: number): string {
  if (x === 0) return "$0";
  const c = compact(Math.abs(x)).replace(/\.0+([KMBT]?)$/, "$1").replace(/(\.\d*?)0+([KMBT])$/, "$1$2").replace(/\.([KMBT])$/, "$1");
  return `${x < 0 ? "-" : ""}$${c}`;
}

/** A tick on a percent axis, from a fraction, signed: "+10%", "0%", "-20%" (decimals from the step). */
export function axisPct(x: number, step: number): string {
  const d = stepDecimals(step * 100);
  const body = Math.abs(x * 100).toFixed(d);
  if (Number(body) === 0) return `${(0).toFixed(d)}%`;
  return `${x < 0 ? "-" : "+"}${body}%`;
}
