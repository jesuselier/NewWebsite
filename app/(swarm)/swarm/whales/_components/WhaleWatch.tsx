"use client";

import { useRef, useState } from "react";
import type { NetRow } from "@/lib/hub/terminal";
import { SPANS, flowOf, totalOf, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import { useBack } from "../../_member/back";
import Peek from "../../_member/Peek";
import Title from "../../_member/Title";
import { useSwipe } from "../../_member/useSwipe";
import { useWarmPast } from "../../portfolio/_components/past";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import { useNarrow } from "../../terminal/_components/store";
import { Change, usePrices } from "./bits";
import { useFollowed } from "./follow";
import Locks from "./Locks";
import Moves from "./Moves";
import Sheet, { type Look } from "./Sheet";
import StarredShifts from "./StarredShifts";
import WhaleList, { StarredList } from "./WhaleList";
import WhalePort from "./WhalePort";

export const SHOWS = [
  { key: "worth", label: "Biggest" },
  { key: "added", label: "Adding" },
  { key: "sold", label: "Selling" },
  { key: "moves", label: "Moves" },
  { key: "locks", label: "Locks" },
  { key: "mine", label: "Starred" },
] as const;
type Show = (typeof SHOWS)[number]["key"];
const ORDER = SHOWS.map((s) => s.key);
const isShow = (x: unknown): x is Show => ORDER.includes(x as Show);
const isSpan = (x: unknown): x is SpanKey => SPANS.some((s) => s.key === x);
const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;

/** Who is adding and who is not, in three numbers: the biggest whales, the subnets' own teams, and every big move together. */
function Totals({ view, span }: { view: WhaleView; span: SpanKey }) {
  const { price, amount } = usePrices(view);
  const whales = view.whales.filter((x) => (view.who[x.w]?.kind ?? "whale") === "whale");
  const flows = whales.map((x) => flowOf(x, span, price));
  const teams = view.teams[span];
  const moves = (view.moves[span] ?? []).map((m) => m[2] * price(m[1]));
  const side = (up: boolean) => moves.reduce((s, x) => (x > 0 === up ? s + x : s), 0);
  const cards = [
    { key: "whales", label: "Biggest whales", worth: whales.reduce((s, x) => s + totalOf(x, price), 0), by: flows.every((f) => f === null) ? null : flows.reduce<number>((s, f) => s + (f ?? 0), 0) },
    { key: "teams", label: "Subnet teams", worth: teams[0], by: teams[1] },
  ];
  return (
    <dl className="wh-sums">
      {cards.map((c) => <div key={c.key}><dt>{c.label}</dt><dd>{amount(c.worth)}</dd><dd><Change tao={c.by} amount={amount} /></dd></div>)}
      <div><dt>Moves over $100,000</dt><dd><Change tao={side(true)} amount={amount} none="None added" /></dd><dd><Change tao={side(false)} amount={amount} none="None sold" /></dd></div>
    </dl>
  );
}

/**
 * Whale watch: the wallets on the left, the one that was tapped on the right as its owner would see it, its subnets, its
 * profit and its trades (Jesus, Dec 30, 2026: "needs to be updated to be more sleek" / "easier to get to what the whales are
 * holding" / "pull it up like their portfolio"). The biggest one is there from the start. On a phone, and for a subnet, the window.
 * The live trades are beside Trending (Dec 28, 2026: "Live trades should be by the trending tab").
 */
export default function WhaleWatch({ view, rows, base }: { view: WhaleView; rows: readonly NetRow[]; base: string }) {
  useWarmPast(true);
  const [show, setShow] = useBack<Show>("whales-show", "worth", isShow);
  const [find, setFind] = useState("");
  const [span, setSpan] = useBack<SpanKey>("whales-span", "1d", isSpan);
  const [look, setLook] = useState<Look | null>(null);
  const narrow = useNarrow();
  const [picked, setPicked] = useState(() => biggest(view));
  const pane = useRef<HTMLElement>(null);
  const list = useRef<HTMLElement>(null);
  const starred = useFollowed().length > 0;
  const unit = useUnit(view.taoUsd !== null);
  const on = narrow ? null : picked;
  const onLook = (next: Look | null) => {
    if (narrow || !next?.w || next.n !== undefined) return setLook(next);
    setLook(null);
    setPicked(next.w);
    pane.current?.scrollTo(0, 0);
  };
  const onWallet = (w: string) => onLook({ w });
  const onNet = (n: number) => onLook({ n });
  const q = find.trim();
  const turn = (next: Show) => {
    setFind("");
    setShow(() => next);
    // on a wide screen the list has a scroll of its own
    list.current?.lastElementChild?.scrollTo(0, 0);
  };
  const zone = useSwipe<HTMLDivElement>(ORDER, show, (next) => { turn(next as Show); scrollTo({ top: 0, behavior: "instant" }); }, narrow);
  return (
    <>
      <Title name="Whale Watch">
        <Totals view={view} span={span} />
        <div className="wh-picks">
          <Pick label="How far back" value={span} options={SHORT} onPick={(next) => setSpan(() => next)} />
          {view.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
        </div>
      </Title>
      <div className="wh-two">
        <section ref={list} className="wh-card wh-left" aria-label="Wallets">
          <Pick wide label="Which wallets" value={show} options={SHOWS} onPick={turn} />
          <label className="sg-find">
            <span className="sr-only">Find a wallet by name or address</span>
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or address" autoComplete="off" spellCheck={false} />
          </label>
          <div ref={zone}>
          {!q && show === "moves" ? (
            <>
              <h2>Moves over $100,000</h2>
              <Moves view={view} span={span} rows={20} whole on={on} onWallet={onWallet} onNet={onNet} />
            </>
          ) : !q && show === "locks" ? (
            <Locks view={view} on={on} onWallet={onWallet} onNet={onNet} />
          ) : !q && show === "mine" ? (
            <>
              <div className="wh-whales"><StarredList view={view} span={span} on={on} onWhale={onWallet} /></div>
              {starred ? <><h2>What changed</h2><StarredShifts view={view} span={span} onWallet={onWallet} onNet={onNet} /></> : null}
            </>
          ) : (
            <WhaleList view={view} span={span} by={show === "added" || show === "sold" ? show : "worth"} find={q} on={on} onWhale={onWallet} />
          )}
          </div>
        </section>
        {on ? <section ref={pane} className="wh-card wh-pane" aria-label="The wallet"><WhalePort key={on} w={on} page={view} rows={rows} onNet={(n) => onLook({ w: on, n })} onWallet={onWallet} /></section> : null}
      </div>
      <Sheet view={view} rows={rows} look={look} base={base} onLook={onLook} />
      <Peek />
    </>
  );
}

export const SHORT = SPANS.map((s) => ({ key: s.key, label: s.short }));
/** By the page's own prices, once: the one on the right doesn't change places with every block. */
const biggest = (view: WhaleView): string | null => view.whales.reduce<{ w: string; v: number } | null>((best, x) => {
  const v = totalOf(x, (n) => view.price[n] ?? 0);
  return best && best.v >= v ? best : { w: x.w, v };
}, null)?.w ?? null;
