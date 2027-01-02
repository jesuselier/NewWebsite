"use client";

import { useEffect, useMemo, useState } from "react";
import { halfDaysUrl, minutesUrl } from "@/lib/hub/deskAsk";
import { fineBack, fineCandles, hadOf, NONE_HAD, rateOf, ratesOf } from "@/lib/hub/fineCandles";
import { FIRST_FRAME, frameOf, opensWith, type FrameKey } from "@/lib/hub/frames";
import { HALF, halfFile, joinHalves, joinRows, soldOf, type Halved, type Halves } from "@/lib/hub/halfHours";
import { unpackMinutes, type Minutes } from "@/lib/hub/minutes";
import { joinPast, moved, pastCandles, pastFile, pastRates, TAO_STEPS, taoPast, trackOf, unpackBars, unpackNear, windowOf, withPast, zoomed, type PastNet, type PastTao, type PastTimes, type View } from "@/lib/hub/pastChart";
import { DAY, HOUR, MINUTE, startOf, WEEK, withLive, type SubCandle } from "@/lib/hub/subnetCandles";
import { withBars, type Bar } from "@/lib/hub/taoPrice";
import type { ChartData } from "@/lib/hub/terminal";
import type { Roam } from "../../subnets/_components/useRoam";
import { whileSeen } from "../../_member/whileSeen";
import { reachBack, useFine, useOldBars, useTaoBars, weHave } from "./fine";

// ---------- the older prices: files that never change (public/swarm/past), read once by a browser that needs them

const MOST_KEPT = 24;
const kept = new Map<string, Promise<unknown>>();
const read = <T,>(v: string, name: string): Promise<T> => readUrl(pastFile(v, name));
function readUrl<T>(url: string, name: string = url): Promise<T> {
  const was = kept.get(name) as Promise<T> | undefined;
  if (was) return was;
  const now = fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(String(r.status)))));
  kept.set(name, now);
  now.catch(() => kept.delete(name));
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

/**
 * A subnet's half hours from before the chart's own answer (halfHours.ts): the file of the 90 days before it was made,
 * and the whole days since; those again once another one is over.
 */
function useHalves(v: string | null, n: number, first: number, on: boolean, at: number): Halved | "wait" | "failed" {
  const today = startOf(at, DAY);
  const key = `${v} ${n} ${first}`;
  const [got, setGot] = useState<{ key: string; of: Halved | "failed" } | null>(null);
  useEffect(() => {
    if (!on || !today) return;
    let here = true;
    let timer = 0;
    const ask = () =>
      void Promise.all([v === null ? null : readUrl<Halves>(halfFile(v, n)), readUrl<Halves | null>(halfDaysUrl(n), `days ${n} ${today}`)]).then(
        ([file, days]) => here && setGot({ key, of: joinHalves(file, days, first) }),
        () => {
          if (!here) return;
          setGot((was) => (was?.key === key && was.of !== "failed" ? was : { key, of: "failed" }));
          timer = window.setTimeout(ask, AGAIN);
        },
      );
    ask();
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [v, n, first, key, on, today]);
  return got?.key === key ? got.of : "wait";
}

/** A subnet's minutes of the last two days (minutes.ts), asked for again every quarter of an hour: the newest 45 the browser reads itself. */
const QUARTER = 15 * MINUTE;
function useMinutes(n: number, first: number, on: boolean): Halved | "wait" | "failed" {
  const key = `${n} ${first}`;
  const [got, setGot] = useState<{ key: string; of: Halved | "failed" } | null>(null);
  useEffect(() => {
    if (!on) return;
    let here = true;
    let timer = 0;
    const ask = () => {
      clearTimeout(timer);
      readUrl<Minutes | null>(minutesUrl(n), `minutes ${n} ${Math.floor(Date.now() / QUARTER)}`).then(
        (x) => here && setGot({ key, of: x ? unpackMinutes(x, first) : { points: [], sold: new Map() } }),
        () => {
          if (!here) return;
          setGot((was) => (was?.key === key && was.of !== "failed" ? was : { key, of: "failed" }));
          timer = window.setTimeout(ask, AGAIN);
        },
      );
    };
    const stop = whileSeen(ask, QUARTER);
    return () => {
      here = false;
      stop();
      clearTimeout(timer);
    };
  }, [n, first, key, on]);
  return got?.key === key ? got.of : "wait";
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
type Win = { of: string; view: View };
/** Fewer candles than this say nothing: a line of words instead. */
const DRAWN = 2;
/** The most candles side by side; on a small screen as many as it has room for. */
const MOST = 360;
/** And of a subnet's minutes when ours did not come: older ones than 45 are then read one by one from a node with little time for each reader. */
const MOST_READ = 120;
/** The price a day and a week ago comes with the chart (terminal.ts ChartData.opens). */
const OPENS: Readonly<Record<number, string>> = { [DAY]: "1d", [WEEK]: "7d" };

/**
 * One chart that goes all the way back (Jesus, Dec 29, 2026: "I should be able to move around the chart to different
 * timelines, we should have up to the yearly or when hte subnet was created in data"), in any of seven lengths of candle
 * (Dec 30: "all subnets should have 1m, 30m, 1h, 4h, 1d, 30d, 1w timeframes"). A frame opens on its newest candles;
 * dragging and zooming lay a window over everything there is of that length. Only its member changes the frame (Jan 1,
 * 2027: "I want it to stick to the 1m if im on it"). Where each comes from:
 *   1h to 30D   the chart's own answer, and the files of older readings
 *   30m         a subnet: ours, 90 days of them (useHalves) and the past day in the chart's own answer, and the blocks
 *               since, read by the browser itself (fine.ts). TAO: Hyperliquid's own
 *   1m          a subnet: ours, two days of them (useMinutes), and the newest blocks read by the browser. TAO: Hyperliquid's own
 */
export function useTravel({ n, unit, data, chosen, ago, big, at, price, bars, onRange }: { n: number; unit: "usd" | "tao"; data: ChartData | null; /** The frame the tile keeps. */ chosen: FrameKey | undefined; /** A moment to have in sight where the frame can, so long ago (ms). */ ago?: number; /** It has the whole screen: twice as many candles, not fatter ones. */ big: boolean; at: number; price: number | null; bars: readonly Bar[] | null; onRange: (key: FrameKey) => void }) {
  const [win, setWin] = useState<Win | null>(null);
  const [turn, setTurn] = useState(0);
  const [since, sinceTao] = [data?.since, data?.sinceTao];
  const set = data ? (unit === "usd" ? data.usd : data.tao) : null;
  const range = chosen ?? FIRST_FRAME;
  const of = `${n} ${range}`;
  const mine = win?.of === of ? win : null;
  const { step, span, set: own } = frameOf(range);
  const opening = opensWith(range, ago);
  const made = set?.[own ?? ""] ?? null;

  const files = useFiles(since?.v ?? sinceTao?.v ?? null, n, mine !== null || (data !== null && (made?.length ?? 0) < opening - 1));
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

  // ---------- minutes and half hours
  const short = step < HOUR ? step : 0;
  const near = useMemo(() => (data?.near ? unpackNear(data.near) : []), [data]);
  const sold = useMemo(() => soldOf(data?.near ?? {}), [data]);
  const first = since?.first ?? 0;
  const halfOn = short === HALF;
  const halves = useHalves(since?.half ?? null, n, first, halfOn && since !== undefined, at);
  const minutes = useMinutes(n, first, short === MINUTE && since !== undefined);
  const ours = halfOn ? halves : minutes;
  const old = typeof ours === "string" ? null : ours;
  /** Older ones are there already, so a window may be wide. (A subnet of today has no minutes of ours yet.) */
  const kept = halfOn || !!old?.points.length;
  const had = useMemo(() => {
    if (!halfOn) return old ? hadOf(old.points.map((x) => x.t), old.sold, MINUTE) : NONE_HAD;
    return hadOf([...(old?.points ?? []), ...near].map((x) => x.t), new Map([...(old?.sold ?? []), ...sold]), HALF);
  }, [near, sold, old, halfOn]);
  // (of half hours only the newest, until it is known which of the others are ours)
  const fine = useFine(n, since ? short : 0, short === HALF && near.length ? HALF : span, first, had);
  useEffect(() => weHave(n, short, had), [n, short, had]);
  const taos = useTaoBars(sinceTao || unit === "usd" ? short : 0);
  const bars90 = useOldBars(halfOn && (sinceTao !== undefined || unit === "usd"));
  // what one TAO cost then: of half hours from its half hours; of minutes from its minutes, and where those are not there
  // (the exchange lends them, and at times says no) from the chart's own readings, ten minutes apart
  const rates = useMemo(() => {
    if (unit === "tao") return null;
    if (halfOn) return bars90 && ratesOf(bars90, HALF);
    const exact = taos.sets.get(MINUTE)?.rates ?? [];
    return [...near.filter((x) => !exact.length || x.t < exact[0][0]).map((x) => [x.t, x.usd] as const), ...exact];
  }, [unit, halfOn, bars90, taos, near]);
  const oldRow = useMemo(() => {
    if (!old?.points.length || (unit === "usd" && !rates?.length)) return NONE;
    return fineCandles([], old.points, halfOn ? HALF : MINUTE, rates ? rateOf(rates) : () => 1, old.sold);
  }, [old, unit, rates, halfOn]);
  const brief = useMemo((): SubCandle[] => {
    if (!short) return [];
    const tao = taos.sets.get(short);
    if (sinceTao) {
      const begins = tao?.bars[0]?.[0] ?? Infinity;
      return [...(tao && short === HALF ? (bars90 ?? []).filter((b) => b[0] < begins) : []), ...(tao?.bars ?? [])].map(([t, o, h, l, c]): SubCandle => [t, o, h, l, c, null]);
    }
    const reads = fine.reads.values();
    // a subnet's price is in TAO: in dollars, each at what one TAO cost at that moment
    const rate = unit === "tao" ? () => 1 : rateOf((halfOn ? tao?.rates : rates) ?? near.map((x) => [x.t, x.usd]));
    // (of ours there are whole minutes only: where both have one, ours)
    if (short === MINUTE) return joinRows(oldRow, fineCandles(reads, [], short, rate), Infinity);
    return joinRows(oldRow, fineCandles(reads, near, short, rate, sold), near.length ? startOf(near[0].t, short) + short : Infinity);
  }, [short, sinceTao, unit, near, sold, oldRow, bars90, fine, taos, halfOn, rates]);

  /** Every candle of the frame there is, the newest one at the price now. */
  const row = useMemo(() => {
    const live = (c: readonly SubCandle[] | null) => withLive(withBars(c, step, bars), step, at, price);
    const now = live(short ? brief : made);
    const old = older && !short ? older(step) : null;
    const all = old ? (now ? withPast(old, now) : live(old)) : now;
    return all && all.length >= DRAWN ? all : NONE;
  }, [made, older, bars, at, price, brief, short, step]);
  /** What there is to look at: from the first candle, or from where the window opens while the ones in it are still read. */
  const whole = trackOf(row, step);
  const begins = since?.first ?? sinceTao?.first ?? whole.first;
  // (the older half is laid beside the other once it is there, of minutes and half hours most of it: until then it opens as in its tile)
  const half = row[row.length - Math.ceil(opening * 1.5)];
  const wide = big && (short ? half !== undefined && half[0] >= whole.end - opening * 2 * step : older !== null) ? opening * 2 : opening;
  const from = Math.max(whole.end - wide * step, startOf(begins, step));
  // minutes and half hours come as they are wanted: half a window of room before the first, so a zoom or a drag never waits for them
  const room = short && row.length ? Math.max(whole.first - ((mine?.view.n ?? wide) / 2) * step, startOf(begins, step), startOf(at - fineBack(step), step)) : whole.first;
  const track = { ...whole, first: Math.min(whole.first, from, room) };

  const w = windowOf(mine?.view ?? { n: wide, end: null }, track);
  const [start, count] = useMemo(() => {
    const [t1, eps] = [w.t0 + w.n * step, step * 1e-6];
    let i = 0;
    while (i < row.length - 1 && row[i][0] + step <= w.t0 + eps) i++;
    let j = i + 1;
    while (j < row.length && row[j][0] < t1 - eps) j++;
    return [i, Math.min(j, row.length) - i];
  }, [row, step, w.t0, w.n]);
  const candles = useMemo(() => row.slice(start, start + count), [row, start, count]);

  // the ones a drag would bring in are read before it gets there: half a window of them, and a whole one once somebody drags (of minutes that are not ours never more than half)
  const want = Math.max(first, at - fineBack(step), startOf(w.t0 - w.n * step * (mine && kept ? 1 : 0.5), step));
  // (those that are ours are not asked for, so not before it is known which those are)
  const ahead = since && short && row.length && ours !== "wait" && (mine || fine.whole) ? want : null;
  useEffect(() => {
    if (ahead !== null) reachBack(n, short, ahead, had);
  }, [n, short, ahead, had]);

  /** As it opened, at the newest candle; and with a candle from its very beginning on. */
  const opened = w.live && Math.abs(w.n - opensWith(range)) < 0.5;
  const full = opened && row.length > 0 && row[0][0] <= w.t0 + step;
  const go = (next: (view: View) => View) => setWin((was) => ({ of, view: next(was?.of === of ? was.view : { n: wide, end: null }) }));
  const roam: Roam | undefined = row.length
    ? {
        t0: w.t0,
        n: w.n,
        live: w.live,
        shown: full || !candles.length ? null : [Math.max(first, candles[0][0]), Math.min(candles[candles.length - 1][0] + step, w.live ? Math.max(at, candles[candles.length - 1][0]) + MINUTE : Infinity)],
        turn,
        move: (by) => go((view) => moved(view, by, track)),
        zoom: (by, x, width) => go((view) => zoomed(view, by, x, track, Math.min(since && !kept && short ? MOST_READ : MOST, Math.max(90, width / 2.6)))),
        back: () => go((view) => ({ n: view.n, end: null })),
      }
    : undefined;
  const pick = (k: FrameKey) => {
    setWin(null);
    setTurn((x) => x + 1);
    onRange(k);
  };
  const failed = short ? fine.failed || taos.failed : files === "failed";
  const busy = !failed && (short ? (since ? !fine.whole || (mine !== null && short === HALF && (halves === "wait" || (unit === "usd" && !bars90))) : !taos.sets.has(short)) : older === null);
  return {
    range,
    row,
    from: start,
    candles,
    roam,
    pick,
    /** The closes before the first candle, while the older ones are not there. */
    lead: (older === null && !short && data?.lead?.[unit][own ?? ""]) || null,
    /** Bars of what was traded are drawn, or on their way: their room is kept, so that nothing jumps when they come. */
    traded: short > 0 && n > 0,
    failed,
    busy,
    /** What it cost where the window begins, when that is known better than from its first candle. */
    open: (opened && data?.opens[unit][OPENS[span] ?? ""]) || null,
  };
}
