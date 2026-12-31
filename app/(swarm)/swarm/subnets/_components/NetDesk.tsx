"use client";

import { VIEWS, type NetTableView } from "@/lib/hub/netTable";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting, { none, Rows, UnitRoom } from "../../_member/Waiting";
import NetTable from "./NetTable";
import Pick from "./Pick";

/** The members' table of every subnet, once its numbers are there (sources-desk.ts). */
export default function NetDesk({ base, first }: { base: string; first: "prices" | "score" }) {
  const { data, failed } = useDesk<NetTableView>("subnets");
  return data ? <NetTable page={data} base={base} first={first} /> : <Waits failed={failed} first={first} />;
}

function Waits({ failed, first }: { failed: boolean; first: "prices" | "score" }) {
  return (
    <Waiting failed={failed}>
      <section className="nb">
        <Title name="Subnets"><Pick wide label="What to show" value={first} options={VIEWS} onPick={none} /><UnitRoom /></Title>
        <div className="nb-tools">
          <div className="gl-chips"><button type="button" aria-pressed>All</button><button type="button">Whales buying</button><button type="button">TAO flowing in</button></div>
          <div className="nb-sort"><label><select aria-label="Sort by"><option>{first === "score" ? "Score" : "Market cap"}</option></select></label><button type="button" className="nb-flip" aria-label="Turn the order round" /><button type="button" className="nb-cmp">Compare</button></div>
        </div>
        <div className="nb-top" />
        <Rows n={14} high={60} wide={52} logo={32} more={7} />
      </section>
    </Waiting>
  );
}
