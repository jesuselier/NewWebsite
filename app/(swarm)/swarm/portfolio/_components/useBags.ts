"use client";

import { useMemo, useState } from "react";
import { BAG_RANGES, addUp, crumbsOf, gridOf, heldAt, priceFrom, worthOver, type BagRange, type Holding, type Reading, type Worth } from "@/lib/hub/bags";
import { num, usdAmount } from "@/lib/hub/format";
import type { TapeCodes } from "@/lib/hub/tape";
import type { TermRow, TermView } from "@/lib/hub/terminal";
import { beganWith, claimedOf, earnedOf, lotsOf, pointsOf, putsOf, storyOf, tokensAt, upToDate, type Deed, type Fate, type Kept, type Story } from "@/lib/hub/walletBook";
import { useCharts, useNows } from "../../terminal/_components/live";
import { useBooks, useHeldKnown, useHeldNow, usePast } from "./past";
import { usePriceAt } from "./prices";
import { putRange, useHidden, useOwn, useRange, useWallets } from "./store";

const DAY = 86_400_000;
/** How far back the charts' own prices go. */
const CHARTS_MS = 89 * DAY;
const NO_DEEDS: readonly Deed[] = [];

/** One wallet's moments, oldest first, up to now. What changed since the last one that was read changed just now, not little by little. */
function readingsOf(k: Kept | undefined, is: Reading | undefined, same: boolean): Reading[] {
  if (!is) return [];
  const past: Reading[] = (k ? pointsOf(k) : []).filter((r) => r.t < is.t);
  const last = past[past.length - 1];
  return [...past, ...(last && !same ? [{ ...last, t: Math.max(last.t, is.t - 1) }] : []), is];
}

type PriceAt = (n: number, t: number) => number | null;
type Unit = "usd" | "tao";
/** What was paid for what is still held, and what every sale made; each found by its trade. */
function bookOf(story: Story, mine: readonly Kept[], priceAt: PriceAt) {
  const all = lotsOf(story, beganWith(mine), (n, b) => mine.reduce((s, k) => s + tokensAt(k, n, b - 1), 0), (t) => priceAt(0, t), (n, t) => priceAt(n, t));
  return { ...all, sold: new Map(all.closed.map((c) => [`${c.b} ${c.n}`, c])), bought: new Map(all.buys.map((f) => [`${f.b} ${f.n}`, f])) };
}
/** A trade with what it came to and at which price, what a sale made, and what a buy is up or down: what its tokens were
 * sold for and what is left of them is worth, less what they cost. `left`: that worth now; null: not every trade since is known. */
function tradeOf(d: Deed, unit: Unit, priceAt: PriceAt, book: ReturnType<typeof bookOf> | null, left: ((f: Fate) => number) | null) {
  const r = unit === "usd" ? priceAt(0, d.t) : 1;
  const c = d.buy ? undefined : book?.sold.get(`${d.b} ${d.n}`);
  const f = d.buy && left ? book?.bought.get(`${d.b} ${d.n}`) : undefined;
  const now = f?.left ? left!(f) : 0;
  const [cost, back] = f ? (unit === "usd" ? [f.usd, f.backUsd] : [f.tao, f.backTao]) : [0, 0];
  const up = cost > 0 && Number.isFinite(back + now) ? { gain: back + now - cost, cost } : null;
  return { ...d, worth: r === null ? null : d.tao * r, price: r === null ? null : (d.tao / d.tokens) * r, gain: c ? (unit === "usd" ? c.usd : c.tao) : null, by: c ? (unit === "usd" ? c.byUsd : c.byTao) : null, up, /** What a sale's tokens had cost, each, and since when they were held (PnlCard.tsx). */ was: c ? { entry: unit === "usd" ? c.inUsd : c.inTao, from: c.from } : null };
}
/** An amount in the chosen unit, and the same with its sign; dots while the member hides them. */
export function wordsOf(unit: Unit, hide: boolean) {
  const money = (x: number, exact = false): string => (hide ? "\u2022\u2022\u2022\u2022\u2022" : unit === "usd" ? (exact || Math.abs(x) < 100_000 ? `$${num(x, Math.abs(x) < 1_000 ? 2 : 0)}` : usdAmount(x)) : `${num(x, Math.abs(x) < 1 ? 3 : Math.abs(x) < 100 ? 2 : 0)} TAO`);
  const least = unit === "usd" ? 0.005 : 0.0005;
  const signed = (x: number): string => `${x >= least ? "+" : x <= -least ? "-" : ""}${money(Math.abs(x))}`;
  return { money, signed };
}

/** What is needed of a page: the prices, and each subnet's name, mark and score. */
export type BagView = Pick<TermView, "at" | "taoUsd"> & { rows: readonly Pick<TermRow, "n" | "name" | "logo" | "tag" | "px" | "score" | "verdict">[]; };
type Whose = { wallets: readonly string[]; own: readonly Holding[]; hide: boolean; range: BagRange; onRange: (next: BagRange) => void; /** Somebody else's: its subnets alone, and the crumbs of a big wallet at today's price. */ theirs?: boolean; /** Nothing from before the range (past.ts). */ shallow?: boolean };

/** What the member holds, now and over a range, with every trade and what it made: the page's (Portfolio.tsx) and the Terminal's (Tiles.tsx). */
export function useBags(view: TermView, codes: TapeCodes) {
  return useWorth(view, codes, { wallets: useWallets(), own: useOwn(), hide: useHidden(), range: useRange(), onRange: putRange });
}
/** Anybody's wallet the same way (Jesus, Dec 30, 2026: "pull it up like their portfolio"), its TAO apart: whale watch is about subnets. Nothing of it is kept in the browser (past.ts). */
export function useTheirBags(view: BagView, codes: TapeCodes, w: string, range: BagRange, onRange: (next: BagRange) => void, shallow = false) {
  const wallets = useMemo(() => [w], [w]);
  return useWorth(view, codes, { wallets, own: NO_OWN, hide: false, range, onRange, theirs: true, shallow });
}
const NO_OWN: readonly Holding[] = [];

function useWorth(view: BagView, codes: TapeCodes, { wallets, own, hide, range, onRange, theirs = false, shallow = false }: Whose) {
  const { live, usd, unit, at: priced } = useNows(view);
  const { now: heldNow, failed: lost } = useHeldNow(wallets);
  const spec = BAG_RANGES.find((r) => r.key === range)!;
  const byN = useMemo(() => new Map(view.rows.map((r) => [r.n, r])), [view]);
  /** A token's price now, in TAO; and about, for telling a trade from dust: the page's own, that stands still. */
  const px = (n: number): number | null => (n === 0 ? 1 : byN.has(n) ? live(byN.get(n)!).px : null);
  const about = useMemo(() => (n: number) => (n === 0 ? 1 : (byN.get(n)?.px ?? 0)), [byN]);
  const past = usePast(wallets, heldNow, spec.span / DAY, about, codes, shallow);
  const { books } = past;

  // a minute's steps: the prices come every few seconds, and the past does not change with them
  const now = Math.floor(Math.max(priced, ...wallets.map((w) => heldNow.get(w)?.t ?? 0)) / 60_000) * 60_000;
  const { grid, held, until } = useMemo(() => {
    const grid = gridOf(now - spec.span, now, spec.step);
    const all = wallets.map((w) => ({ k: books.get(w), is: heldNow.get(w) })).map((x) => ({ ...x, same: !!x.k && !!x.is && upToDate(x.k, x.is, about) }));
    const lines = all.map((x) => readingsOf(x.k, x.is, x.same));
    const at = (t: number) => {
      const all = addUp([...lines.map((l) => heldAt(l, t)), own]);
      if (theirs) all.delete(0);
      return all;
    };
    return {
      grid,
      held: grid.map(at),
      /** Up to when everything the wallets did is known. */
      until: Math.min(...all.map((x) => (x.same ? Infinity : (x.k?.fulls.at(-1)?.t ?? 0)))),
    };
  }, [now, spec, wallets, books, heldNow, own, about, theirs]);
  const story = useMemo((): Story | null => {
    const mine = wallets.flatMap((w) => books.get(w) ?? []);
    return mine.length && mine.length === wallets.length ? storyOf(mine, about) : null;
  }, [wallets, books, about]);

  const is = held[held.length - 1];
  const ns = [...new Set(held.flatMap((h) => [...h.keys()]))].filter((n) => n === 0 || byN.has(n)).sort((a, b) => a - b);
  // what never came to anything (a wallet can hold a hundred crumbs) keeps today's price: its own chart is not asked for.
  // Of a whale's hundred coins those that never were a five-hundredth of it are crumbs
  const crumbs = useMemo(() => (theirs ? crumbsOf(held, about, Infinity, 1 / 500) : crumbsOf(held, about)), [held, about, theirs]);
  // tokens that came from elsewhere are worth what they were worth that day
  const came = useMemo(() => [...new Set(story?.flows.flatMap((f) => (f.n && !(theirs && crumbs.has(f.n)) ? [f.n] : [])) ?? [])], [story, theirs, crumbs]);
  const charts = useCharts([...new Set([0, ...ns.filter((n) => !crumbs.has(n)), ...came])]);
  const old = useMemo(() => {
    const first = Math.min(...[...(story?.deeds ?? []), ...(story?.flows ?? [])].map((x) => x.t));
    return first < now - CHARTS_MS ? [...new Set(story!.flows.flatMap((f) => (f.n && f.t < now - CHARTS_MS ? [f.n] : [])))] : null;
  }, [story, now]);
  const priceAt = usePriceAt(charts, old);

  const rate = unit === "usd" ? usd! : 1;
  const candles = (n: number) => {
    const c = charts.get(n);
    return n === 0 && unit === "tao" ? null : (unit === "usd" ? c?.usd : c?.tao)?.[range];
  };
  const prices = new Map(ns.map((n) => {
    const list = candles(n);
    const opened = (unit === "usd" ? charts.get(n)?.opens.usd : charts.get(n)?.opens.tao)?.[range];
    const last = px(n);
    return [n, grid.map((t, i) => (n === 0 && unit === "tao" ? 1 : i === grid.length - 1 || (crumbs.has(n) && !charts.has(n)) ? (last === null ? null : last * rate) : i === 0 && opened ? opened : list ? priceFrom(list, spec.step, t) : null))];
  }));
  const loaded = ns.every((n) => (n === 0 && unit === "tao") || crumbs.has(n) || charts.has(n));
  const put = useMemo(() => {
    if (!story) return [];
    const all = putsOf(theirs ? { ...story, flows: story.flows.filter((f) => f.n && !crumbs.has(f.n)) } : story, until, grid, unit === "usd" ? (t) => priceAt(0, t) : () => 1, (n, t) => priceAt(n, t));
    // what was paid in TAO left the wallet's subnets for its TAO, and that is not looked at
    if (theirs) for (const m of all) m?.delete(0);
    return all;
  }, [story, until, grid, unit, priceAt, theirs, crumbs]);
  const w: Worth = worthOver(grid, held, (n, i) => prices.get(n)?.[i] ?? null, put);
  const total = w.worth[w.worth.length - 1];
  /** The line can be drawn; `sure`: with every trade in it, so that what it made is known too. A line that stood stays: a coin
   * held in between turns up with the trades, and until its prices came the chart was taken away again (Jan 1, 2027). */
  const line = past.line && (total > 0 || w.worth.some((v) => v > 0));
  const [stood, setStood] = useState("");
  const mine = `${range} ${unit} ${wallets.join()}`;
  if (line && loaded && stood !== mine) setStood(mine);
  const drawn = line && (loaded || stood === mine);
  const sure = line && loaded && past.busy === null;

  const { money, signed } = wordsOf(unit, hide);

  // what was paid for what is still held, and what every sale made
  const book = useMemo(() => {
    if (!story || !charts.has(0)) return null;
    return bookOf(story, wallets.flatMap((x) => books.get(x) ?? []), priceAt);
  }, [story, charts, wallets, books, priceAt]);
  const added = new Map(own);
  const mixed = new Set(added.keys());
  // what staking added by itself: of a subnet's tokens once their entry is known, and of TAO on Root what waits to be claimed, with what was claimed before
  const owed = theirs ? undefined : wallets.reduce<number | undefined>((s, w) => (heldNow.get(w)?.o === undefined ? s : (s ?? 0) + heldNow.get(w)!.o!), undefined);
  const claimed = useMemo(() => (theirs || !story ? null : claimedOf(wallets.flatMap((w) => books.get(w) ?? []))), [theirs, story, wallets, books]);
  const rows = ns.map((n) => {
    const tokens = is.get(n) ?? 0;
    const worth = tokens * (px(n) ?? 0) * rate;
    const lot = mixed.has(n) ? undefined : book?.lots.get(n);
    const cost = lot && (unit === "usd" ? lot.usd : lot.tao);
    // since it was bought. What was added by hand has no trades, nor has TAO: over the range. Else nothing, until its entry is found
    const over = n === 0 || mixed.has(n);
    const pl = lot && cost ? { entry: cost / lot.paid, gain: worth - cost, by: worth / cost - 1, cost } : { entry: null, ...((over ? w.each.get(n) : null) ?? { gain: null, by: null }), cost: 0 };
    const since = pl.entry === null ? null : (book?.since.get(n) ?? null);
    const more = theirs || mixed.has(n) ? null : n === 0 ? (owed === undefined ? null : owed + (claimed ?? 0)) : lot ? earnedOf(book?.grown.get(n), tokens, now) : null;
    return { n, row: byN.get(n) ?? null, tokens, worth, ...pl, since, more: more === null ? null : { tokens: more, worth: more * (px(n) ?? 0) * rate, owed: n === 0 ? owed! : 0 } };
  }).filter((r) => r.worth >= 0.01 * (unit === "usd" ? 1 : 0.005)).sort((a, b) => b.worth - a.worth);

  // of a whale's hundred coins, what the crumbs made is not looked for
  const nets = rows.filter((r) => r.n !== 0 && !(theirs && crumbs.has(r.n)));
  const known = nets.filter((r) => r.entry !== null);
  const paid = known.reduce((s, r) => s + r.cost, 0);
  const made = known.reduce((s, r) => s + (r.gain ?? 0), 0);
  const open = { gain: made, by: paid > 0 ? made / paid : null, known: known.length, of: nets.length };
  const extra = { gain: rows.reduce((s, r) => s + (r.more?.worth ?? 0), 0), known: nets.filter((r) => r.more).length, of: nets.length, any: nets.length > 0 || (owed ?? 0) > 0 };
  const sold = (book?.closed ?? []).filter((c) => c.t >= now - spec.span);
  const closed = { gain: sold.reduce((s, c) => s + (unit === "usd" ? c.usd : c.tao), 0), known: sold.length, of: sold.length + (book?.blind ?? []).filter((d) => d.t >= now - spec.span).length };
  const left = past.busy === null ? (f: Fate) => ((is.get(f.n) ?? 0) - (added.get(f.n) ?? 0)) * f.left * (px(f.n) ?? NaN) * rate : null;
  const trades = (story?.deeds ?? NO_DEEDS).map((d) => ({ ...tradeOf(d, unit, priceAt, book, left), row: byN.get(d.n) ?? null }));
  /** How many wallets this browser has never read: the total is without them. */
  const out = wallets.filter((x) => !heldNow.has(x)).length;
  /** Nothing is shown yet. When the chain doesn't answer, what is known is, and what the total is without is said beside it. */
  const waiting = out > 0 && (!lost || (out === wallets.length && !own.length));
  /** Something is still being read that a number waits for. */
  const seeking = past.busy !== null || past.deeper;
  /** It was read, and there was nothing in it over the whole range: no line to draw. */
  const none = past.line && !out && !ns.length;
  /** The TAO in somebody else's wallet, staked or not. */
  const tao = theirs ? (heldNow.get(wallets[0])?.h.find((h) => h[0] === 0)?.[1] ?? null) : null;
  return { wallets, unit, rate, usd, hide, range, onRange, spec, now, px, grid, w, total, tao, theirs, drawn, none, sure, seeking, rows, open, closed, extra, trades, money, signed, waiting, out, lost, past };
}
export type Bagful = ReturnType<typeof useBags>;
export type Bag = Bagful["rows"][number];
export type Trade = Bagful["trades"][number];

const NO_TRADES: readonly Trade[] = [];
/** The member's own trades of one subnet, for the marks on its chart and the card at one: what this browser already knows,
 * nothing is asked for but the prices of those days. `px`: each token's price in TAO, about; `now` and `usd`: its own now, and TAO's in dollars. */
export function useMarks(n: number, px: (n: number) => number, { now, usd, unit }: { now: number | null; usd: number | null; unit: Unit }) {
  const wallets = useWallets();
  const hide = useHidden();
  const books = useBooks();
  const held = useHeldKnown().now;
  const mine = useMemo(() => wallets.flatMap((w) => books.get(w) ?? []), [wallets, books]);
  const story = useMemo((): Story | null => {
    if (!mine.length) return null;
    const all = storyOf(mine, px);
    const deeds = all.deeds.filter((d) => d.n === n);
    return deeds.length ? { ...all, deeds, flows: all.flows.filter((f) => f.n === n) } : null;
  }, [mine, px, n]);
  const charts = useCharts(story ? [0, n] : NO_NETS);
  const old = useMemo(() => (story && Math.min(...[...story.deeds, ...story.flows].map((x) => x.t)) < (charts.get(0)?.at ?? 0) - CHARTS_MS ? [n] : null), [story, charts, n]);
  const priceAt = usePriceAt(charts, old);
  const book = useMemo(() => (story && charts.has(0) && charts.has(n) && mine.length === wallets.length ? bookOf(story, mine, priceAt) : null), [story, charts, n, mine, wallets, priceAt]);
  /** What the wallets hold of it now; null: a trade of the last moments may not have been read yet. */
  const has = useMemo(() => (wallets.every((w) => { const [k, is] = [books.get(w), held.get(w)]; return !!k && !!is && upToDate(k, is, px); }) ? wallets.reduce((s, w) => s + (new Map(held.get(w)!.h).get(n) ?? 0), 0) : null), [wallets, books, held, px, n]);
  // the price now moves with every block, and a mark does not
  const worth = now === null || has === null || (unit === "usd" && usd === null) ? null : Number((has * now * (unit === "usd" ? usd! : 1)).toPrecision(4));
  const trades = useMemo((): readonly Trade[] => (story ? story.deeds.map((d) => ({ ...tradeOf(d, unit, priceAt, book, worth === null ? null : (f) => worth * f.left), row: null })) : NO_TRADES), [story, unit, priceAt, book, worth]);
  return { trades, b: useMemo(() => ({ unit, ...wordsOf(unit, hide) }), [unit, hide]) };
}
const NO_NETS: readonly number[] = [];
/** Keeps the trades up to date while a page shows them on its charts. */
export function useKeepTrades(view: TermView, codes: TapeCodes, on: boolean): void {
  const all = useWallets();
  const wallets = on ? all : NO_WALLETS;
  const { now } = useHeldNow(wallets);
  const about = useMemo(() => {
    const px = new Map(view.rows.map((r) => [r.n, r.px ?? 0]));
    return (n: number) => (n === 0 ? 1 : (px.get(n) ?? 0));
  }, [view]);
  usePast(wallets, now, 7, about, codes);
}
const NO_WALLETS: readonly string[] = [];
