"use client";

import type { NetRow } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting, { Bar, none, Rows, UnitRoom } from "../../_member/Waiting";
import Pick from "../../subnets/_components/Pick";
import WhaleWatch, { SHORT, SHOWS } from "./WhaleWatch";

export default function WhalesDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<{ whales: WhaleView; rows: NetRow[] }>("whales");
  return data ? <WhaleWatch view={data.whales} rows={data.rows} base={base} /> : <Waits failed={failed} />;
}

function Waits({ failed }: { failed: boolean }) {
  return (
    <Waiting failed={failed}>
      <Title name="Whale Watch">
        <dl className="wh-sums">{["Biggest whales", "Subnet teams", "Moves over $100,000"].map((x) => <div key={x}><dt>{x}</dt><dd><Bar w={72} /></dd><dd><Bar w={56} /></dd></div>)}</dl>
        <div className="wh-picks"><Pick label="How far back" value="1d" options={SHORT} onPick={none} /><UnitRoom /></div>
      </Title>
      <div className="wh-two">
        <section className="wh-card wh-left">
          <Pick wide label="Which wallets" value="worth" options={SHOWS} onPick={none} />
          <label className="sg-find"><input type="search" placeholder="Name or address" aria-label="Name or address" /></label>
          <div><Rows n={11} high={65} logo={0} /></div>
        </section>
        <section className="wh-card wh-pane wt-wide"><Rows n={11} high={64} logo={40} more={3} /></section>
      </div>
    </Waiting>
  );
}
