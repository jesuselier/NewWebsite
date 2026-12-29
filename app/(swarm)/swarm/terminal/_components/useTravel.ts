"use client";

import { useEffect, useMemo, useState } from "react";
import { joinPast, moved, pastCandles, pastFile, pastRanges, pastRates, slotsOf, TAO_STEPS, taoPast, trackOf, unpackBars, windowOf, withPast, zoomed, type PastNet, type PastTao, type PastTimes, type View } from "@/lib/hub/pastChart";
import { DAY, withLive, type SubCandle } from "@/lib/hub/subnetCandles";
import { withBars, type Bar } from "@/lib/hub/taoPrice";
import type { ChartData } from "@/lib/hub/terminal";
import type { Roam } from "../../subnets/_components/useRoam";

// ---------- the older prices: files that never change (public/swarm/past), read once by a browser that needs them

const MOST_KEPT = 24;
const kept = new Map<string, Promise<unknown>>();
function read<T>(v: string, name: string): Promise<T> {
  const url = pastFile(v, name);
  const was = kept.get(url) as Promise<T> | undefined;
  if (was) return was;
  const now = fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(String(r.status)))));
  kept.set(url, now);
  now.catch(() => kept.delete(url));
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
  return now;
}
type Files = { times: PastTimes; net: PastNet } | PastTao;
const filesOf = (v: string, n: number): Promise<Files> => (n === 0 ? read<PastTao>(v, "tao") : Promise.all([read<PastTimes>(v, "times"), read<PastNet>(v, String(n))]).then(([times, net]) => ({ times, net })));

/** Prices from before the charts begin, for trades that old (the Portfolio): TAO's in dollars, and a few subnets' in TAO, each as readings, oldest first. */
export async function oldPrices(v: string, subnets: readonly { n: number; since: NonNullable<ChartData["since"]> }[]): Promise<Map<number, readonly (readonly [t: number, p: number])[]>> {
  const times = await read<PastTimes>(v, "times");
  const all = await Promise.all(subnets.map(async ({ n, since }) => [n, joinPast(since.v === null ? null : { times, net: await read<PastNet>(since.v, String(n)) }, since).points.map(([t, p]) => [t, p] as const)] as const));
  return new Map([[0, pastRates(times)] as const, ...all]);
}

/** They are asked for a moment after a chart is on the screen, so that the first drag finds them there. */
const SOON = 1_200;
const AGAIN = 30_000;
function useFiles(v: string | null, n: number, now: boolean): Files | "wait" | "failed" {
  const key = `${v} ${n}`;
  const [got, setGot] = useState<{ key: string; files: Files | "failed" } | null>(null);
  useEffect(() => {
    if (v === null) return;
    let on = true;
    let timer = 0;
    const ask = () =>
      void filesOf(v, n).then(
        (files) => on && setGot({ key, files }),
        () => {
          if (!on) return;
          setGot({ key, files: "failed" });
          timer = window.setTimeout(ask, AGAIN);
        },
      );
    timer = window.setTimeout(ask, now ? 0 : SOON);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [v, n, key, now]);
  return got?.key === key ? got.files : "wait";
}

// ---------- the window a member moves over them

const NONE: readonly SubCandle[] = [];
/** Worked out when it is first asked for, and once. */
function once<K>(make: (k: K) => readonly SubCandle[]): (k: K) => readonly SubCandle[] {
  const made = new Map<K, readonly SubCandle[]>();
  return (k) => {
    const c = made.get(k) ?? make(k);
    made.set(k, c);
    return c;
  };
}
type Win = { of: string; key: string; view: View | null };

/**
 * One chart that goes all the way back (Jesus, Dec 29, 2026: "I should be able to move around the chart to different
 * timelines, we should have up to the yearly or when hte subnet was created in data"). A range's button shows it as the
 * server made it; dragging and zooming lay a window over everything there is of that length of candle, and zooming far
 * enough goes on with longer or shorter ones.
 */
export function useTravel({ n, unit, data, chosen, at, price, bars, onRange }: { n: number; unit: "usd" | "tao"; data: ChartData | null; /** The range the tile keeps. */ chosen: string | undefined; at: number; price: number | null; bars: readonly Bar[] | null; onRange: (key: string) => void }) {
  const [win, setWin] = useState<Win | null>(null);
  const [turn, setTurn] = useState(0);
  const [since, sinceTao] = [data?.since, data?.sinceTao];
  const set = data ? (unit === "usd" ? data.usd : data.tao) : null;
  const ranges = useMemo(
    () => (data ? [...data.ranges, ...(data.since ? pastRanges(data.since.first, data.at) : [])].map((r) => ({ ...r, short: r.key.toUpperCase().replace("1D", "24H").replace("ALL", "All") })) : []),
    [data],
  );
  const range = ranges.find((r) => r.key === chosen)?.key ?? (chosen === "1y" || chosen === "all" ? ranges.at(-1)?.key : undefined) ?? ranges.find((r) => r.key === "7d")?.key ?? ranges[0]?.key ?? "7d";
  const of = `${n} ${range}`;
  const mine = win?.of === of && ranges.some((r) => r.key === win.key) ? win : null;
  const key = mine?.key ?? range;

  const files = useFiles(since?.v ?? sinceTao?.v ?? null, n, mine !== null || (data !== null && !set?.[range]));
  const older = useMemo((): ((step: number) => readonly SubCandle[]) | null => {
    if (sinceTao) {
      if (typeof files === "string" || !("h" in files)) return null;
      const all = { h: unpackBars(files.h, TAO_STEPS.h), q: unpackBars(files.q, TAO_STEPS.q), d: unpackBars(files.d, TAO_STEPS.d) };
      return once((step) => taoPast(all, sinceTao.bars, step));
    }
    // a subnet newer than the files has everything in the chart's own answer
    if (!since || (since.v !== null && (typeof files === "string" || !("net" in files)))) return null;
    const past = joinPast(since.v === null || typeof files === "string" || !("net" in files) ? null : files, since);
    return once((step) => pastCandles(past, step, unit));
  }, [since, sinceTao, files, unit]);

  /** Every candle of one range's length there is, the newest one at the price now. */
  const rowOf = useMemo(
    () =>
      once((k: string) => {
        const step = ranges.find((r) => r.key === k)?.step ?? DAY;
        const live = (c: readonly SubCandle[] | null) => withLive(withBars(c, step, bars), step, at, price);
        const own = live(set?.[k] ?? null);
        const old = older?.(step);
        return old ? (own ? withPast(old, own) : (live(old) ?? NONE)) : (own ?? NONE);
      }),
    [ranges, set, older, bars, at, price],
  );
  const row = rowOf(key);
  const step = ranges.find((r) => r.key === key)?.step ?? DAY;

  /** How many candles the range's button shows. */
  const own = useMemo(() => {
    const r = ranges.find((x) => x.key === range);
    if (!r) return 1;
    const made = set?.[range];
    if (made?.length) return slotsOf([made[0], rowOf(range).at(-1)!], r.step);
    return "span" in r ? Math.round(Number(r.span) / r.step) : slotsOf(rowOf(range), r.step);
  }, [ranges, range, set, rowOf]);

  const track = trackOf(row, step);
  const w = windowOf(mine?.view ?? { n: own, end: null }, track);
  const [first, count] = useMemo(() => {
    const [t1, eps] = [w.t0 + w.n * step, step * 1e-6];
    let i = 0;
    while (i < row.length - 1 && row[i][0] + step <= w.t0 + eps) i++;
    let j = i + 1;
    while (j < row.length && row[j][0] < t1 - eps) j++;
    return [i, Math.min(j, row.length) - i];
  }, [row, step, w.t0, w.n]);
  const candles = useMemo(() => row.slice(first, first + count), [row, first, count]);

  const sized = key === range && Math.abs(w.n - own) < 0.5;
  const go = (next: (key: string, view: View) => { key: string; view: View }) =>
    setWin((was) => {
      const cur = was?.of === of && ranges.some((r) => r.key === was.key) ? was : { of, key: range, view: null };
      return { of, ...next(cur.key, cur.view ?? { n: own, end: null }) };
    });
  const all = (k: string) => trackOf(rowOf(k), ranges.find((r) => r.key === k)!.step);
  const roam: Roam | undefined = row.length
    ? {
        t0: w.t0,
        n: w.n,
        live: w.live,
        sized,
        plain: sized && w.live,
        turn,
        move: (by) => go((k, view) => ({ key: k, view: moved(view, by, all(k)) })),
        zoom: (by, x, width) => go((k, view) => zoomed(view, by, x, k, ranges.flatMap((r) => (rowOf(r.key).length ? [{ key: r.key, ...all(r.key) }] : [])), Math.min(240, Math.max(90, width / 2.6)))),
        back: () => go((k, view) => ({ key: k, view: { n: view.n, end: null } })),
      }
    : undefined;
  const pick = (k: string) => {
    setWin(null);
    setTurn((x) => x + 1);
    onRange(k);
  };
  return { ranges, key, row, from: first, candles, roam, pick, whole: older !== null, failed: files === "failed", open: (sized && w.live && data?.opens[unit][range]) || null };
}
