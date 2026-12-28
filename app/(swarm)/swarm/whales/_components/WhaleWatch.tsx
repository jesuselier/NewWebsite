"use client";

import { useState } from "react";
import { SPANS, flowOf, totalOf, type Move, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import { Change, usePrices } from "./bits";
import Moves from "./Moves";
import Sheet, { type Look } from "./Sheet";
import Tape from "./Tape";
import WhaleList from "./WhaleList";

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
      <div className="wh-both"><dt>Moves over $100,000</dt><dd><Change tao={side(true)} amount={amount} none="None" /></dd><dd><Change tao={side(false)} amount={amount} none="None" /></dd></div>
    </dl>
  );
}

/** Whale watch: the moves and the live trades next to each other, then the biggest wallets. */
export default function WhaleWatch({ view, base }: { view: WhaleView; base: string }) {
  const [span, setSpan] = useState<SpanKey>("1d");
  const [look, setLook] = useState<Look | null>(null);
  const unit = useUnit(view.taoUsd !== null);
  const whales = new Set(view.whales.map((x) => x.w));
  const onMove = (m: Move) => setLook(whales.has(m[0]) ? { w: m[0] } : { w: m[0], n: m[1] });
  return (
    <>
      <div className="wh-picks">
        <Pick label="How far back" value={span} options={SPANS} onPick={setSpan} />
        {view.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      <Totals view={view} span={span} />
      <div className="wh-two">
        <section className="wh-card" aria-labelledby="wh-m">
          <h2 id="wh-m">Moves over $100,000</h2>
          <Moves view={view} span={span} onMove={onMove} />
        </section>
        <section className="wh-card" aria-labelledby="wh-t">
          <h2 id="wh-t">Live trades</h2>
          <Tape view={view} rows={14} onNet={(n) => setLook({ n })} />
        </section>
      </div>
      <section className="wh-card wh-big" aria-labelledby="wh-b">
        <h2 id="wh-b">Biggest wallets</h2>
        <WhaleList view={view} span={span} onWhale={(w) => setLook({ w })} />
      </section>
      <Sheet view={view} look={look} base={base} onLook={setLook} />
    </>
  );
}
