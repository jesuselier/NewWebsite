"use client";

import { useState } from "react";
import type { NetRow } from "@/lib/hub/terminal";
import { SPANS, flowOf, totalOf, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import Peek from "../../_member/Peek";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import { Change, usePrices } from "./bits";
import { useFollowed } from "./follow";
import Moves from "./Moves";
import Sheet, { type Look } from "./Sheet";
import StarredShifts from "./StarredShifts";
import WhaleList, { StarredList } from "./WhaleList";

const WHOSE = [
  { key: "all", label: "All wallets" },
  { key: "mine", label: "Starred" },
] as const;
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
      <div className="wh-both"><dt>Moves over $100,000</dt><dd><Change tao={side(true)} amount={amount} none="None added" /></dd><dd><Change tao={side(false)} amount={amount} none="None sold" /></dd></div>
    </dl>
  );
}

/** Whale watch: the moves, then the biggest wallets; or the same of the wallets the member starred. The live trades are beside Trending (Jesus, Dec 28, 2026: "Live trades
    should be by the trending tab"). */
export default function WhaleWatch({ view, rows, base }: { view: WhaleView; rows: readonly NetRow[]; base: string }) {
  const [whose, setWhose] = useState<(typeof WHOSE)[number]["key"]>("all");
  const starred = useFollowed().length > 0;
  const [span, setSpan] = useState<SpanKey>("1d");
  const [look, setLook] = useState<Look | null>(null);
  const unit = useUnit(view.taoUsd !== null);
  const onWallet = (w: string) => setLook({ w });
  const onNet = (n: number) => setLook({ n });
  return (
    <>
      <div className="wh-picks">
        <Pick label="Which wallets" value={whose} options={WHOSE} onPick={setWhose} />
        <Pick label="How far back" value={span} options={SPANS} onPick={setSpan} />
        {view.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      {whose === "mine" ? (
        <>
          <section className="wh-card wh-big wh-whales" aria-labelledby="wh-s">
            <h2 id="wh-s">Starred wallets</h2>
            <StarredList view={view} span={span} onWhale={onWallet} />
          </section>
          {starred ? (
            <section className="wh-card wh-big" aria-labelledby="wh-c">
              <h2 id="wh-c">What changed</h2>
              <StarredShifts view={view} span={span} onWallet={onWallet} onNet={onNet} />
            </section>
          ) : null}
        </>
      ) : (
        <>
          <Totals view={view} span={span} />
          <section className="wh-card wh-big" aria-labelledby="wh-m">
            <h2 id="wh-m">Moves over $100,000</h2>
            <Moves view={view} span={span} whole onWallet={onWallet} onNet={onNet} />
          </section>
          <section className="wh-card wh-big" aria-labelledby="wh-b">
            <h2 id="wh-b">Biggest wallets</h2>
            <WhaleList view={view} span={span} whole onWhale={onWallet} />
          </section>
        </>
      )}
      <Sheet view={view} rows={rows} look={look} base={base} onLook={setLook} />
      <Peek />
    </>
  );
}
