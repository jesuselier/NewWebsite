"use client";

import { useMemo } from "react";
import { BAG_RANGES, addUp, gridOf, heldAt, priceFrom, worthOver, type BagRange, type Reading, type Worth } from "@/lib/hub/bags";
import { num, usdAmount } from "@/lib/hub/format";
import type { TermView } from "@/lib/hub/terminal";
import { useCharts, useNows } from "../../terminal/_components/live";
import { useHeldNow, usePast } from "./past";
import { useHidden, useOwn, useWallets } from "./store";

const readingsOf = (past: readonly Reading[] | undefined, is: Reading | undefined): Reading[] => (is ? [...(past ?? []).filter((r) => r.t < is.t), is] : []);

/** What the member holds, now and over a range: the page's (Portfolio.tsx) and the Terminal's (Bags.tsx). */
export function useBags(view: TermView, range: BagRange) {
  const wallets = useWallets();
  const own = useOwn();
  const hide = useHidden();
  const { live, usd, unit, at: priced } = useNows(view);
  const { now: heldNow, failed: lost } = useHeldNow(wallets);
  const spec = BAG_RANGES.find((r) => r.key === range)!;
  const byN = useMemo(() => new Map(view.rows.map((r) => [r.n, r])), [view]);
  /** A token's price now, in TAO. */
  const px = (n: number): number | null => (n === 0 ? 1 : byN.has(n) ? live(byN.get(n)!).px : null);
  const past = usePast(wallets, heldNow, range, (n) => px(n) ?? 0);

  // a minute's steps: the prices come every few seconds, and the past does not change with them
  const now = Math.floor(Math.max(priced, ...wallets.map((w) => heldNow.get(w)?.t ?? 0)) / 60_000) * 60_000;
  const { grid, held } = useMemo(() => {
    const grid = gridOf(now - spec.span, now, spec.step);
    const lines = wallets.map((w) => readingsOf(past.failed ? [] : past.by[w], heldNow.get(w)));
    return { grid, held: grid.map((t) => addUp([...lines.map((l) => heldAt(l, t)), own])) };
  }, [now, spec, wallets, past, heldNow, own]);
  const is = held[held.length - 1];
  const ns = [...new Set(held.flatMap((h) => [...h.keys()]))].filter((n) => n === 0 || byN.has(n)).sort((a, b) => a - b);
  const charts = useCharts([...new Set([0, ...ns])].slice(0, 60));

  const rate = unit === "usd" ? usd! : 1;
  const candles = (n: number) => {
    const c = charts.get(n);
    return n === 0 && unit === "tao" ? null : (unit === "usd" ? c?.usd : c?.tao)?.[range];
  };
  const prices = new Map(ns.map((n) => {
    const list = candles(n);
    const opened = (unit === "usd" ? charts.get(n)?.opens.usd : charts.get(n)?.opens.tao)?.[range];
    const last = px(n);
    return [n, grid.map((t, i) => (n === 0 && unit === "tao" ? 1 : i === grid.length - 1 ? (last === null ? null : last * rate) : i === 0 && opened ? opened : list ? priceFrom(list, spec.step, t) : null))];
  }));
  const loaded = ns.every((n) => (n === 0 && unit === "tao") || charts.has(n));
  const w: Worth = worthOver(grid, held, (n, i) => prices.get(n)?.[i] ?? null);
  const total = w.worth[w.worth.length - 1];
  const drawn = loaded && past.busy === null && (total > 0 || w.worth.some((v) => v > 0));

  const money = (x: number, exact = false): string => (hide ? "\u2022\u2022\u2022\u2022\u2022" : unit === "usd" ? (exact || Math.abs(x) < 100_000 ? `$${num(x, Math.abs(x) < 1_000 ? 2 : 0)}` : usdAmount(x)) : `${num(x, Math.abs(x) < 1 ? 3 : Math.abs(x) < 100 ? 2 : 0)} TAO`);
  const least = unit === "usd" ? 0.005 : 0.0005;
  const signed = (x: number): string => `${x >= least ? "+" : x <= -least ? "-" : ""}${money(Math.abs(x))}`;

  // each holding now, and what was sold on the way when it made or lost something
  const rows = ns.map((n) => {
    const tokens = is.get(n) ?? 0;
    return { n, row: byN.get(n) ?? null, tokens, worth: tokens * (px(n) ?? 0) * rate, ...(w.each.get(n) ?? { gain: 0, by: null }) };
  }).filter((r) => r.worth >= 0.01 * (unit === "usd" ? 1 : 0.005) || (r.tokens === 0 && Math.abs(r.gain) > total * 0.001)).sort((a, b) => b.worth - a.worth || b.gain - a.gain);
  /** Not one of the wallets was read yet. */
  const waiting = wallets.some((x) => !heldNow.has(x)) && !own.length;
  return { wallets, unit, rate, usd, hide, spec, now, px, grid, w, total, drawn, rows, money, signed, waiting, lost, past };
}
export type Bagful = ReturnType<typeof useBags>;
export type Bag = Bagful["rows"][number];
