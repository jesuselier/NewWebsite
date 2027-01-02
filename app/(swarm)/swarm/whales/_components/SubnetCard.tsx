"use client";

import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { moveTone, signedPct } from "@/lib/hub/format";
import { ask, ownersUrl } from "@/lib/hub/deskAsk";
import { VERDICTS } from "@/lib/hub/holdScore";
import { NOTES } from "@/lib/hub/labelNotes";
import { usualWords } from "@/lib/hub/marketDay";
import { withLive } from "@/lib/hub/subnetCandles";
import { amountText, priceText } from "@/lib/hub/subnetView";
import type { TopTen } from "@/lib/hub/subnetWallets";
import type { NetRow } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { LevelButton, LevelForm } from "../../_member/Alerts";
import TopTenList from "../../_member/TopTenList";
import { whileSeen } from "../../_member/whileSeen";
import { useLiveChain, useLiveTao } from "../../hub/_components/liveData";
import CandleView from "../../subnets/_components/CandleView";
import { RangeBar, Sides } from "../../subnets/_components/DayBars";
import { ScoreChip } from "../../subnets/_components/Score";
import { useSpan } from "../../subnets/_components/span";
import Term from "../../subnets/_components/Term";
import MarkCard from "../../portfolio/_components/MarkCard";
import { useMarks } from "../../portfolio/_components/useBags";
import { useChart, warmChart } from "../../terminal/_components/live";
import OpenOn from "../../terminal/_components/OpenOn";
import { Change, Net, NetStar, Owner, usePrices } from "./bits";

const KEEP_MS = 30 * 60_000;
const got = new Map<number, { at: number; read: Promise<TopTen> }>();
/** A subnet's ten biggest wallets, from the members' own route; asked once in half an hour. */
function topTen(n: number): Promise<TopTen> {
  const was = got.get(n);
  if (was && Date.now() - was.at < KEEP_MS) return was.read;
  const read = ask(ownersUrl(n)).then((r) => (r.ok ? (r.json() as Promise<TopTen>) : Promise.reject(new Error(String(r.status)))));
  got.set(n, { at: Date.now(), read });
  read.catch(() => got.delete(n));
  return read;
}
/** Asked for as the finger goes down, so they are on their way when the window opens. A finger that turns out to scroll asks for nothing. */
export function warmNet(n: number): void {
  const off = () => {
    clearTimeout(t);
    removeEventListener("pointercancel", off, true);
  };
  const t = setTimeout(() => {
    off();
    warmChart(n);
    topTen(n).catch(() => undefined);
  }, 60);
  addEventListener("pointercancel", off, true);
}

/** What the window reads of a page: Trending has no wallets to show. */
export type NetView = Pick<WhaleView, "at" | "taoUsd" | "price" | "nets" | "whales" | "movers" | "who">;
type Props = { n: number; view: NetView; base: string; onWhale: (w: string) => void; /** The page is the Terminal: it brings the subnet to the chart itself. */ onOpen?: (n: number) => void };
/** What a page that knows more adds: the subnet's own links, more numbers, and what goes under them. */
export type Extra = { links: ReactNode; cells: ReactNode; under: ReactNode };

function Head({ n, view }: Pick<Props, "n" | "view">) {
  const net = view.nets[n];
  const px = usePrices(view).price(n);
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="mw-top">
        <Net n={n} nets={view.nets} size={48} />
        {net ? <span className="wh-acts"><LevelButton n={n} name={net.name} className="wh-star" open={open} onTap={() => setOpen(!open)} /><NetStar n={n} name={net.name} /></span> : null}
      </header>
      {net && open ? <LevelForm n={n} name={net.name} now={px && view.taoUsd !== null ? px * view.taoUsd : null} /> : null}
    </>
  );
}

/** Where to go on from here: its chart on the Terminal, or its own page. */
function Ways({ n, view, base, onOpen }: Omit<Props, "onWhale">) {
  const net = view.nets[n];
  return net ? <p className="wh-ways"><OpenOn n={n} name={net.name} base={base} onOpen={onOpen} /><a className="btn-out" href={`${base}/${net.slug}`}>Open page</a></p> : null;
}

/** A subnet at a glance: its price and numbers at once, then its candles and its ten biggest wallets. */
export function SubnetCard({ n, row, view, base, onWhale, onOpen, extra }: Props & { row: NetRow | undefined; extra?: Extra }) {
  const { price, usd, unit, amount } = usePrices(view);
  const px = price(n);
  const now = unit === "usd" ? px * usd! : px;
  const was = (unit === "usd" ? row?.was.usd : row?.was.tao)?.[0];
  const day = was ? now / was - 1 : null;
  const cap = row?.cap ? (row.px ? (row.cap * px) / row.px : row.cap) : null;
  return (
    <>
      <Head n={n} view={view} />
      <p className="wh-px"><strong>{priceText(now, unit)}</strong>{day === null ? null : <span><b className={moveTone(day, 1)}>{signedPct(day, 1)}</b> 24 hours</span>}</p>
      <Ways n={n} view={view} base={base} onOpen={onOpen} />
      {extra ? <div className="gl-ln">{extra.links}</div> : null}
      {row ? (
        <dl className="wh-nums">
          <div><dt><Term label="Market cap">{NOTES.cap}</Term></dt><dd>{cap === null ? <i className="wh-flat">Not known</i> : amount(cap)}</dd></div>
          <div><dt><Term label="Volume, 24H">{NOTES.vol}</Term></dt><dd>{row.vol === null ? <i className="wh-flat">Not known</i> : amount(row.vol)}{row.busy === null ? null : <small>{usualWords(row.busy)}</small>}</dd></div>
          <div><dt><Term label="Inflows, 24H">{NOTES.in1}</Term></dt><dd><Change tao={row.in1} amount={amount} none="None" /></dd></div>
          <div><dt><Term label="Trade or Hold">{NOTES.score}</Term></dt><dd className="wh-score">{row.score !== null && row.verdict ? <><ScoreChip score={row.score} verdict={row.verdict} />{row.why ?? VERDICTS[row.verdict]}</> : <i className="wh-flat">No score yet</i>}</dd></div>
          {extra?.cells}
        </dl>
      ) : null}
      {extra?.under}
      {row?.side ? <div className="dy"><Sides bought={row.side[0]} sold={row.side[1]} amount={amount} /></div> : null}
      <Candles n={n} name={view.nets[n]?.name ?? `Subnet ${n}`} now={now} unit={unit} usd={view.taoUsd} from={view.at} prices={view.price} />
      <Ten n={n} mark={[]} view={view} onWhale={onWhale} />
    </>
  );
}

/** `bare`: the candles alone, on the range `first`, in a tile that has said the rest. */
export function Candles({ n, name, now, unit, usd, from, prices, first = "7d", bare }: { n: number; name: string; now: number; unit: "usd" | "tao"; /** What TAO was worth when the page was made. */ usd: number | null; from: number; prices: NetView["price"]; first?: string; bare?: boolean }) {
  const data = useChart(n);
  // the member's own trades of it, when this browser knows their wallet
  const chain = useLiveChain();
  const { trades, b } = useMarks(n, useCallback((k: number) => (k === 0 ? 1 : (prices[k] ?? 0)), [prices]), { now: chain?.prices.get(n) ?? prices[n] ?? null, usd: useLiveTao() ?? usd, unit });
  const at = Math.max(chain?.t ?? 0, from);
  const ranges = typeof data === "object" ? data.ranges : [];
  const [range, setRange] = useSpan(bare ? "tile" : "net", first, ranges.map((r) => r.key));
  const spec = ranges.find((r) => r.key === range);
  const set = typeof data === "object" ? (unit === "usd" ? data.usd : data.tao) : null;
  const candles = useMemo(() => (set && spec ? withLive(set[range] ?? null, spec.step, at, now) : null), [set, spec, range, at, now]);
  return (
    <div className="wh-cc">
      {typeof data !== "object" || !ranges.length ? <p className="wh-none">{data === "wait" ? "Reading the prices" : data === "failed" ? <>The prices didn&rsquo;t load. They are asked for again in a minute.</> : "Too new for a chart"}</p> : (
        <>
        {bare ? null : <div className="dy"><RangeBar candles={set?.["90d"] ?? null} now={now} p={(v) => priceText(v, unit)} /></div>}
        <CandleView
          key={unit}
          name={name}
          ranges={ranges}
          range={range}
          onRange={setRange}
          candles={candles}
          open={(unit === "usd" ? data.opens.usd : data.opens.tao)[range] ?? null}
          p={(v) => priceText(v, unit, true)}
          full={(v) => priceText(v, unit)}
          amount={(v) => amountText(v, unit)}
          marks={trades}
          card={(on, x, low) => <MarkCard one on={on.map((i) => trades[i])} x={x} low={low} b={b} />}
        />
        </>
      )}
    </div>
  );
}

/** A subnet's ten biggest wallets with one of them lit up. */
export function TopView({ mark, ...at }: Props & { mark: string[] }) {
  return (
    <>
      <Head {...at} />
      <Ways {...at} />
      <Ten {...at} mark={mark} />
    </>
  );
}

/** `bare`: under a title of its own (the Terminal's tile). */
export const Ten = memo(function Ten({ n, mark, view, bare, onWhale }: Omit<Props, "base" | "onOpen"> & { mark: string[]; bare?: boolean }) {
  const [top, setTop] = useState<TopTen | "wait" | "failed">("wait");
  const { price, amount } = usePrices(view);
  useEffect(() => {
    let on = true;
    const stop = whileSeen(() => {
      topTen(n).then((t) => on && setTop(t), () => on && setTop((was) => (typeof was === "object" ? was : "failed")));
    }, 60_000);
    return () => {
      on = false;
      stop();
    };
  }, [n]);
  const all = [...view.whales, ...view.movers];
  // a marked wallet outside the ten gets a line of its own, with its place when that is known
  const rows = typeof top === "object" ? top.rows : [];
  const out = rows.length ? mark.filter((w) => !rows.some((r) => r.w === w)) : [];
  return (
    <>
      {bare ? null : <h3>The 10 biggest wallets</h3>}
      {top === "wait" ? <p className="wh-none">Reading the chain</p> : top === "failed" ? <p className="wh-none">The chain didn&rsquo;t answer. Please try again in a minute.</p> : (
        <>
          <TopTenList rows={rows} mark={mark} value={(tokens) => amount(tokens * price(n))} onPick={onWhale} />
          {out.map((w) => {
            const h = all.find((x) => x.w === w)?.holds.find((x) => x[0] === n);
            return (
              <div key={w} className="tt-out">
                <span>{h?.[5] ? `#${h[5]}` : ""}</span>
                <Owner w={w} who={view.who[w]} />
                <strong>{h ? amount(h[1] * price(n)) : "Not in the top 10"}</strong>
              </div>
            );
          })}
        </>
      )}
    </>
  );
});
