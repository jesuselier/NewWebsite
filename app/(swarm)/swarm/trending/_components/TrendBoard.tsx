"use client";

import { useMemo, useState } from "react";
import type { TrendPage } from "@/lib/hub/trendPage";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import type { NetView } from "../../whales/_components/SubnetCard";
import { HotList, NewList, pagePrices } from "./TrendLists";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
type Side = "hot" | "new";

/** Trending and the newest subnets, side by side; one at a time on a phone. A tap opens the quick look. */
export default function TrendBoard({ page, base }: { page: TrendPage; base: string }) {
  const [side, setSide] = useState<Side>("hot");
  const [look, setLook] = useState<Look | null>(null);
  const unit = useUnit(page.taoUsd !== null);
  const view = useMemo((): NetView => ({
    ...pagePrices(page),
    nets: Object.fromEntries(page.rows.map((r) => [r.n, { name: r.name, slug: r.slug, logo: r.logo }])),
    whales: [],
    movers: [],
    who: {},
  }), [page]);
  return (
    <>
      <div className="wh-picks">
        <div className="tr-side"><Pick label="What to show" value={side} options={[{ key: "hot", label: "Trending" }, { key: "new", label: "New subnets" }]} onPick={setSide} /></div>
        {page.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      <div className="tr-two" data-side={side}>
        <section className="wh-card tr-hot" aria-labelledby="tr-h">
          <div className="tr-head"><h2 id="tr-h">Over 5% in an hour</h2><i>1 hour</i></div>
          <HotList page={page} base={base} onLook={(n) => setLook({ n })} />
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
