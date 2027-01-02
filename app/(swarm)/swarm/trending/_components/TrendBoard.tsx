"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { TrendDeskPage } from "@/lib/hub/trendPage";
import { useBack } from "../../_member/back";
import { hasLine } from "../../_member/line";
import Peek from "../../_member/Peek";
import Title from "../../_member/Title";
import { useSwipe } from "../../_member/useSwipe";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import type { NetView } from "../../whales/_components/SubnetCard";
import Tape from "../../whales/_components/Tape";
import { openOn, useNarrow } from "../../terminal/_components/store";
import { HotList, NewList, pagePrices } from "./TrendLists";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
export const SIDES = [
  { key: "hot", label: "Trending" },
  { key: "tape", label: "Live trades", short: "Trades" },
  { key: "new", label: "New subnets", short: "New" },
] as const;
type Side = (typeof SIDES)[number]["key"];
const ORDER = SIDES.map((s) => s.key);
const isSide = (x: unknown): x is Side => ORDER.includes(x as Side);

/** Trending, the live trades and the newest subnets, side by side; one at a time on a phone, where the trades are followed
    only while they are the one shown. A tap opens the subnet on the Terminal's chart (Jesus, Dec 29, 2026: "I click on a
    trending subnet it should take me to it on the trader tab"), or the quick look when the member has no chart there. */
export default function TrendBoard({ page, base, terminal }: { page: TrendDeskPage; base: string; terminal: string }) {
  const [side, setSide] = useBack<Side>("trending-side", "hot", isSide);
  const [look, setLook] = useState<Look | null>(null);
  const unit = useUnit(page.taoUsd !== null);
  const narrow = useNarrow();
  const zone = useSwipe<HTMLDivElement>(ORDER, side, (next) => { setSide(() => next as Side); scrollTo({ top: 0, behavior: "instant" }); }, narrow);
  const router = useRouter();
  // every row leads there: its page is here before the tap
  useEffect(() => router.prefetch(terminal), [router, terminal]);
  // without a signal the page stays, and says what it knows
  const go = (n: number) => (hasLine() && openOn(n) ? router.push(terminal) : setLook({ n }));
  const view = useMemo((): NetView => ({
    ...pagePrices(page),
    nets: Object.fromEntries(page.rows.map((r) => [r.n, { name: r.name, slug: r.slug, logo: r.logo, tag: r.tag }])),
    whales: [],
    movers: [],
    who: {},
  }), [page]);
  return (
    <>
      <Title name="Trending">
        <div className="tr-side"><Pick label="What to show" value={side} options={SIDES} onPick={(next) => setSide(() => next)} /></div>
        {page.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </Title>
      <div ref={zone} className="tr-two" data-side={side}>
        <section className="wh-card tr-hot" aria-labelledby="tr-h">
          <div className="tr-head"><h2 id="tr-h">Trending</h2><i>1 hour</i></div>
          <HotList page={page} base={base} onLook={go} />
        </section>
        <section className="wh-card tr-tape" aria-labelledby="tr-t">
          <h2 id="tr-t">Live trades</h2>
          {page.codes === null ? <p className="wh-none">The chain didn&rsquo;t answer. Please try again in a minute.</p> : narrow && side !== "tape" ? null : <Tape view={{ ...view, codes: page.codes }} rows={20} onNet={go} />}
        </section>
        <section className="wh-card tr-new" aria-labelledby="tr-n">
          <div className="tr-head"><h2 id="tr-n">New subnets</h2><i>24 hours</i></div>
          <NewList page={page} base={base} onLook={go} />
        </section>
      </div>
      <Sheet view={view} rows={page.rows} look={look} base={base} onLook={setLook} />
      <Peek />
    </>
  );
}
