"use client";

import { useMemo, useState } from "react";
import type { TrendDeskPage } from "@/lib/hub/trendPage";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import type { NetView } from "../../whales/_components/SubnetCard";
import Tape from "../../whales/_components/Tape";
import { useNarrow } from "../../terminal/_components/store";
import { HotList, NewList, pagePrices } from "./TrendLists";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
const SIDES = [
  { key: "hot", label: "Trending" },
  { key: "tape", label: "Live trades", short: "Trades" },
  { key: "new", label: "New subnets", short: "New" },
] as const;
type Side = (typeof SIDES)[number]["key"];

/** Trending, the live trades and the newest subnets, side by side; one at a time on a phone, where the trades are followed
    only while they are the one shown. A tap opens the quick look. */
export default function TrendBoard({ page, base }: { page: TrendDeskPage; base: string }) {
  const [side, setSide] = useState<Side>("hot");
  const [look, setLook] = useState<Look | null>(null);
  const unit = useUnit(page.taoUsd !== null);
  const narrow = useNarrow();
  const view = useMemo((): NetView => ({
    ...pagePrices(page),
    nets: Object.fromEntries(page.rows.map((r) => [r.n, { name: r.name, slug: r.slug, logo: r.logo, tag: r.tag }])),
    whales: [],
    movers: [],
    who: {},
  }), [page]);
  return (
    <>
      <div className="wh-picks">
        <div className="tr-side"><Pick label="What to show" value={side} options={SIDES} onPick={setSide} /></div>
        {page.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      <div className="tr-two" data-side={side}>
        <section className="wh-card tr-hot" aria-labelledby="tr-h">
          <div className="tr-head"><h2 id="tr-h">Over 5% in an hour</h2><i>1 hour</i></div>
          <HotList page={page} base={base} onLook={(n) => setLook({ n })} />
        </section>
        <section className="wh-card tr-tape" aria-labelledby="tr-t">
          <h2 id="tr-t">Live trades</h2>
          {page.codes === null ? <p className="wh-none">The chain didn&rsquo;t answer. Please try again in a minute.</p> : narrow && side !== "tape" ? null : <Tape view={{ ...view, codes: page.codes }} rows={20} onNet={(n) => setLook({ n })} />}
        </section>
        <section className="wh-card tr-new" aria-labelledby="tr-n">
          <div className="tr-head"><h2 id="tr-n">New subnets</h2><i>24 hours</i></div>
          <NewList page={page} base={base} onLook={(n) => setLook({ n })} />
        </section>
      </div>
      <Sheet view={view} rows={page.rows} look={look} base={base} onLook={setLook} />
    </>
  );
}
