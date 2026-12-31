"use client";

import { useMemo } from "react";
import { flowSpan, netsOf, type FlowView } from "@/lib/hub/rotation";
import { amountText } from "@/lib/hub/subnetView";
import { useDesk } from "../../_member/useDesk";
import { warmNet } from "../../whales/_components/SubnetCard";
import { Mark } from "./bits";
import { useNows } from "./live";
import type { Desk } from "./Tiles";

/** Fewer than this many TAO either way is nothing to show. */
const LEAST = 1;

/**
 * Where the money is moving, small enough for the Terminal (Dec 31, 2026; lib/hub/rotation.ts): what each subnet gained from
 * others or lost to them over the past day, from people's direct swaps, the biggest first whichever way it went. The bars
 * start in the middle, right and green for what came in, left and red for what left. A tap puts the subnet on the chart. The whole picture is in Analytics.
 */
export default function FlowTile({ desk }: { desk: Desk }) {
  const { data, failed } = useDesk<FlowView>("flow");
  const { usd, unit } = useNows(desk.view);
  const nets = useMemo(() => (data ? netsOf(data.pairs).filter((x) => Math.abs(x.net) >= LEAST).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)) : []), [data]);
  if (!data) return <p className="tm-note tm-soon">{failed ? "Still reading the past day" : "Reading the past day"}</p>;
  if (!nets.length) return <p className="tm-note">No moves between subnets yet</p>;
  const most = Math.abs(nets[0].net);
  return (
    <>
    <p className="fl-top">Past {flowSpan(data)}</p>
    <ul className="fl">
      {nets.map((x) => {
        const row = desk.view.rows.find((r) => r.n === x.n);
        const tao = Math.abs(x.net);
        return (
          <li key={x.n}>
            <button type="button" aria-current={desk.on === x.n || undefined} disabled={!row} onPointerDown={() => warmNet(x.n)} onClick={() => desk.focus(x.n)}>
              {row ? <Mark row={row} size={24} /> : null}
              <b>{row?.name ?? `Subnet ${x.n}`}</b>
              <i data-way={x.net < 0 ? "out" : "in"} aria-hidden="true"><s style={{ width: `${Math.max(2, (tao / most) * 50)}%` }} /></i>
              <em className={x.net < 0 ? "dn" : "up"}>{x.net < 0 ? "-" : "+"}{amountText(unit === "usd" ? tao * usd! : tao, unit).replace(" TAO", "")}</em>
            </button>
          </li>
        );
      })}
    </ul>
    </>
  );
}
