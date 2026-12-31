"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { terminalBeside } from "@/lib/hub/links";
import { lowVolume } from "@/lib/hub/marketDay";
import type { TapeCodes } from "@/lib/hub/tape";
import { changeOf, type TermRow, type TermView } from "@/lib/hub/terminal";
import { totalOf, type Whale, type WhaleView } from "@/lib/hub/whales";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useNows } from "../../terminal/_components/live";
import { usePrices } from "../../whales/_components/bits";
import type { Look } from "../../whales/_components/Sheet";
import { useWhale } from "../../whales/_components/useWhale";
import Hive from "./Hive";
import { homeIs } from "./home";
import { useHeldNow, usePast, useWarmPast } from "./past";
import { toggleWallet } from "./store";
import { useTheirBags, wordsOf, type BagView } from "./useBags";
import { AddWallet } from "./Wallets";
import WorthNow from "./WorthNow";
import "./worth.css";

/** How many of a wallet's subnets the example shows. */
const ROWS = 3;
/** Its subnets are looked at this long before the page opens, and a node that doesn't answer is waited for no longer than this. */
const LOOK_MS = 1_900;
const WAIT_MS = 6_000;
type Props = { /** Drawn by the server, for a browser it knows nothing of yet. */ early: boolean; data: { view: TermView; whales: WhaleView } | null; base: string; onHand: () => void; onLook: (look: Look) => void };

/**
 * A member's first page (Jesus, Dec 31, 2026: "I really want the design after they enter swarm for the first time to be
 * seamless / … once they login it just asks for wallet"): every subnet alive on the honeycomb the sign-in page showed, and
 * the one field. A wallet that is pasted lights up its subnets there, and what they come to goes on into the Portfolio,
 * which has been read behind it by then. Under it what is going on right now, and what the page will look like, from a
 * whale's wallet. Whoever would rather trade goes to the Terminal, and joinswarm.ai opens there from then on (home.ts).
 */
export default function Welcome({ early, data, base, onHand, onLook }: Props) {
  const [mine, setMine] = useState<string | null>(null);
  const { got, held, total } = useArriving(data?.view ?? null, mine);
  useWarmPast();
  return (
    <div className="hi" data-early={early || undefined} data-went={mine ? "" : undefined} inert={early}>
      <Hive view={data?.view ?? null} held={held} seek={!!mine && !got} onPick={(n) => (mine ? undefined : onLook({ n }))} />
      <section className="hi-add">
        {mine ? (
          <div className="hi-say" role="status">
            <h1 key={total ? 1 : 0} className={total ? "hi-got" : undefined}>{total ?? "Finding your subnets"}</h1>
            <p>{held?.length ? `In ${held.length} ${held.length === 1 ? "subnet" : "subnets"}` : <>&nbsp;</>}</p>
          </div>
        ) : (
          <>
            <h1>Welcome to the Swarm</h1>
            <p>Paste your wallet and your subnets light up, with your profit, your trades and alerts.</p>
            <AddWallet first paste onAdd={(w) => (data ? (scrollTo({ top: 0, behavior: "smooth" }), setMine(w)) : arrive(w))} />
            <details>
              <summary>Where is my address?</summary>
              <ol>
                <li>Open your wallet app</li>
                <li>Tap Receive</li>
                <li>Copy the address</li>
              </ol>
            </details>
            <div className="hi-or">
              <a className="btn-out" href={terminalBeside(base)} onClick={() => homeIs("terminal")}>Skip to the Terminal</a>
              <button type="button" className="btn-out" onClick={onHand}>Add coins by hand</button>
            </div>
          </>
        )}
      </section>
      {data && mine ? <Behind {...data} w={mine} /> : null}
      {data && !mine ? <><Now {...data} onLook={onLook} /><Example {...data} onLook={(w) => onLook({ w })} /></> : null}
    </div>
  );
}

/** Kept, and the Portfolio in place of this page: the total glides over where the browser can do that. */
function arrive(w: string): void {
  const put = () => flushSync(() => { toggleWallet(w); homeIs("portfolio"); });
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return put();
  const root = document.documentElement;
  root.dataset.arrive = "";
  const end = () => void delete root.dataset.arrive;
  document.startViewTransition(put).finished.then(end, end);
}

/** A real wallet with enough subnets in it: the biggest that is a person's, not a team's or an exchange's, and went into one
 * subnet and out of another this week, so its line has buys and sells on it. Nobody did: the biggest. */
const exampleOf = (whales: WhaleView, view: TermView): Whale | undefined => {
  const open = new Set(view.rows.map((r) => r.n));
  const theirs = whales.whales.filter((x) => (whales.who[x.w]?.kind ?? "whale") === "whale" && !whales.who[x.w]?.name && x.holds.filter((h) => open.has(h[0])).length >= ROWS);
  const week = whales.moves["7d"] ?? [];
  return theirs.find((x) => [1, -1].every((way) => week.some(([w, , by]) => w === x.w && by * way > 0))) ?? theirs[0];
};

/** The page as it will be: the wallet's own line over a week with its buys and sells on it, read by the Portfolio's own engine, and what it holds the most of. */
function Example({ view, whales, onLook }: { view: TermView; whales: WhaleView; onLook: (w: string) => void }) {
  const x = useMemo(() => exampleOf(whales, view), [whales, view]);
  return x ? <Shown x={x} view={view} whales={whales} onLook={onLook} /> : null;
}

function Shown({ x, view, whales, onLook }: { x: Whale; view: TermView; whales: WhaleView; onLook: (w: string) => void }) {
  const { live } = useNows(view);
  const { price, usd, unit, amount } = usePrices(whales);
  const { bags, codes } = useWhale({ page: whales, rows: view.rows, w: x.w });
  const about = totalOf(x, price);
  const holds = x.holds
    .flatMap((h) => {
      const row = view.rows.find((r) => r.n === h[0]);
      return row ? [{ row, tao: h[1] * price(h[0]) }] : [];
    })
    .sort((a, b) => b.tao - a.tao);
  return (
    <section className="wh-card hi-ex" aria-label="An example">
      <header><h2>What you&rsquo;ll see</h2><span>A real whale&rsquo;s wallet</span></header>
      {codes ? <Line w={x.w} bags={bags} codes={codes} about={about * (unit === "usd" ? usd! : 1)} /> : <p className="pf-total">{amount(about)}</p>}
      <ul>
        {holds.slice(0, ROWS).map(({ row, tao }) => (
          <li key={row.n}><Mark row={row} size={32} /><b>{row.name}</b><Pct by={changeOf(row, "d7", live(row), view)} /><strong>{amount(tao)}</strong></li>
        ))}
      </ul>
      <button type="button" className="btn-out" onClick={() => onLook(x.w)}>See its profit and trades</button>
    </section>
  );
}

const stay = () => undefined;
function Line({ w, bags, codes, about }: { w: string; bags: BagView; codes: TapeCodes; about: number }) {
  return <WorthNow b={useTheirBags(bags, codes, w, "7d", stay, true)} about={about} />;
}

const NONE: readonly string[] = [];
const EMPTY = { at: 0, taoUsd: null };
/** A wallet that was just pasted: what it holds, the biggest first, and what that comes to; a moment later it opens the page. */
function useArriving(view: TermView | null, w: string | null) {
  const wallets = useMemo(() => (w ? [w] : NONE), [w]);
  const { now, failed } = useHeldNow(wallets);
  const { live, usd, unit } = useNows(view ?? EMPTY);
  const got = w ? now.get(w) : undefined;
  const held = useMemo(() => {
    const px = new Map(view?.rows.map((r) => [r.n, r.px ?? 0]));
    return got ? got.h.flatMap(([n, x]) => (n && x * (px.get(n) ?? 0) > 0 ? [{ n, tao: x * px.get(n)! }] : [])).sort((a, b) => b.tao - a.tao).map((x) => x.n) : null;
  }, [got, view]);
  const wait = !w ? null : got ? (held?.length ? LOOK_MS : 0) : failed ? 0 : WAIT_MS;
  useEffect(() => {
    if (!w || wait === null) return;
    const t = setTimeout(() => arrive(w), wait);
    return () => clearTimeout(t);
  }, [w, wait]);
  const rows = new Map(view?.rows.map((r) => [r.n, r]));
  const tao = got?.h.reduce((s, [n, x]) => s + x * (n ? (rows.has(n) ? (live(rows.get(n)!).px ?? 0) : 0) : 1), 0) ?? 0;
  return { got, held, total: held?.length ? wordsOf(unit, false).money(tao * (unit === "usd" ? usd! : 1), true) : null };
}
/** Its past is on its way while its subnets are looked at. */
function Behind({ view, whales, w }: { view: TermView; whales: WhaleView; w: string }) {
  const wallets = useMemo(() => [w], [w]);
  const { now } = useHeldNow(wallets);
  usePast(wallets, now, 7, useMemo(() => (n: number) => (n === 0 ? 1 : (view.rows.find((r) => r.n === n)?.px ?? 0)), [view]), whales.codes);
  return null;
}

/** What is going on while they read this: a whale's biggest buy of the day, what rose the most in the past hour, and where the most money went. */
function Now({ view, whales, onLook }: { view: TermView; whales: WhaleView; onLook: (look: Look) => void }) {
  const { live, usd } = useNows(view);
  const { price, amount } = usePrices(whales);
  const row = (n: number) => view.rows.find((r) => r.n === n);
  const whale = (whales.moves["1d"] ?? [])
    .filter(([w, n, by]) => by > 0 && row(n) && (whales.who[w]?.kind ?? "whale") === "whale")
    .map(([w, n, by]) => ({ w, n, tao: by * price(n) }))
    .reduce<{ w: string; n: number; tao: number } | null>((a, b) => (a && a.tao >= b.tao ? a : b), null);
  const most = <T,>(of: (r: TermRow) => T | null, size: (x: T) => number) => view.rows.flatMap((r) => { const x = of(r); return x !== null && size(x) > 0 ? [{ r, x }] : []; }).sort((a, b) => size(b.x) - size(a.x))[0];
  const up = most((r) => (lowVolume(r.vol, usd) === false ? changeOf(r, "h1", live(r), view) : null), (x) => x);
  const into = most((r) => r.in1, (x) => x);
  const all: { say: string; r: TermRow; is: ReactNode; look: Look }[] = [
    ...(whale ? [{ say: "Biggest whale buy today", r: row(whale.n)!, is: <b className="up">+{amount(whale.tao)}</b>, look: { w: whale.w } }] : []),
    ...(up ? [{ say: "Up most this hour", r: up.r, is: <Pct by={up.x} />, look: { n: up.r.n } }] : []),
    ...(into ? [{ say: "Most money in today", r: into.r, is: <b className="up">+{amount(into.x)}</b>, look: { n: into.r.n } }] : []),
  ];
  if (!all.length) return null;
  return (
    <section className="wh-card hi-now">
      <h2>Happening now</h2>
      <ul>
        {all.map(({ say, r, is, look }) => (
          <li key={say}><button type="button" data-peek={look.n} onClick={() => onLook(look)}><Mark row={r} size={40} /><span><small>{say}</small><b>{r.name}</b></span>{is}</button></li>
        ))}
      </ul>
    </section>
  );
}
