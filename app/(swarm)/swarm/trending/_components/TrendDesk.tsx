"use client";

import type { TrendDeskPage } from "@/lib/hub/trendPage";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting, { none, Rows, UnitRoom } from "../../_member/Waiting";
import Pick from "../../subnets/_components/Pick";
import TrendBoard, { SIDES } from "./TrendBoard";

export default function TrendDesk({ base, terminal }: { base: string; terminal: string }) {
  const { data, failed } = useDesk<TrendDeskPage>("trending");
  return data ? <TrendBoard page={data} base={base} terminal={terminal} /> : <Waits failed={failed} />;
}

function Waits({ failed }: { failed: boolean }) {
  return (
    <Waiting failed={failed}>
      <Title name="Trending">
        <div className="tr-side"><Pick label="What to show" value="hot" options={SIDES} onPick={none} /></div>
        <button type="button" role="switch" aria-checked={false} className="wh-sw">Thin markets</button>
        <UnitRoom />
      </Title>
      <div className="tr-two" data-side="hot">
        <section className="wh-card tr-hot"><div className="tr-head"><h2>Big moves</h2><i>1 hour</i></div><div><Rows n={9} high={82} /></div></section>
        <section className="wh-card tr-tape"><h2>Live trades</h2><div><Rows n={15} high={48} logo={32} /></div></section>
        <section className="wh-card tr-new"><div className="tr-head"><h2>New subnets</h2><i>24 hours</i></div><div><Rows n={13} high={56} /></div></section>
      </div>
    </Waiting>
  );
}
