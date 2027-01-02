"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { REST, flowShape, flowSpan, netsOf, type FlowNet, type FlowView, type Node } from "@/lib/hub/rotation";
import { amountText } from "@/lib/hub/subnetView";
import { useDesk } from "../../../_member/useDesk";
import Logo from "../../../subnets/_components/Logo";
import { setUnit, useUnit } from "../../../subnets/_components/unit";
import OpenOn from "../../../terminal/_components/OpenOn";
import { ChartMore } from "./HowTo";
import Seg from "./Seg";
import StatTiles from "./StatTiles";
import TableView from "./TableView";
import { useChartWidth } from "./useChartWidth";

const UNITS = [
  { value: "usd", label: "USD" },
  { value: "tao", label: "TAO" },
] as const;
/** The dots on their way, all bands together. */
const DOTS = 26;

/**
 * Where the money is moving (Dec 31, 2026; lib/hub/rotation.ts): the TAO that went from one subnet straight into another over
 * the past day. On the left what subnets lost, on the right what the others got, the bands between them as thick as the TAO
 * that went that way, with dots that travel along the thickest. A tap on a subnet keeps its own bands bright, and the numbers
 * over the picture are its own. Two bars of colour, red for left and green for came in, as everywhere; the bands are grey.
 */
export default function MoneyFlow({ base }: { base: string }) {
  const { data, failed } = useDesk<FlowView>("flow");
  if (!data) return <p className="mf-wait" role="status">{failed ? "Still reading the past day" : "Reading the past day"}</p>;
  return <Flow view={data} base={base} />;
}

function Flow({ view, base }: { view: FlowView; base: string }) {
  const unit = useUnit(view.taoUsd !== null);
  const [ref, width] = useChartWidth();
  const [on, setOn] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const small = width !== null && width < 640;
  const shape = useMemo(() => flowShape(view.pairs, small ? { most: 8, row: 44, gap: 4, tall: 300 } : { most: 10, row: 44, gap: 4, tall: 340 }), [view.pairs, small]);
  const nets = useMemo(() => netsOf(view.pairs), [view.pairs]);
  const named = useMemo(() => new Map(view.nets.map((x) => [x.n, x])), [view.nets]);
  const say = (tao: number) => amountText(unit === "usd" ? tao * view.taoUsd! : tao, unit).replace(" TAO", "\u00a0\u03c4");
  const signed = (tao: number) => `${tao < 0 ? "-" : "+"}${say(Math.abs(tao))}`;
  if (!view.pairs.length || !nets.length) return <p className="mf-wait" role="status">No moves between subnets yet</p>;

  // one that has no moves any more is no longer picked
  const picked = nets.find((x) => x.n === on);
  const lit = over ?? picked?.n ?? null;
  const [best, worst] = [nets[0], nets[nets.length - 1]];
  const name = (n: number) => named.get(n)?.name ?? `SN${n}`;
  // the bands' room: between the two columns of names
  const side = small ? 116 : 176;
  const [x0, x1] = [side, (width ?? 0) - side];
  const mid = (x0 + x1) / 2;
  const top = shape.bands.slice(0, small ? 9 : 14);
  const all = top.reduce((sum, b) => sum + b.tao, 0);
  const dots = top.flatMap((b, i) => {
    const many = Math.max(1, Math.round((b.tao / all) * (small ? DOTS * 0.6 : DOTS)));
    return Array.from({ length: many }, (_, k) => ({ b, key: `${b.from}-${b.to}-${k}`, wait: (k / many + i * 0.382) % 1 }));
  });
  const row = (x: Node, way: "left" | "right") => (
    <NodeRow key={x.n} x={x} way={way} net={named.get(x.n)} on={lit === x.n} faint={lit !== null && lit !== x.n && !shape.bands.some((b) => (way === "left" ? b.from === x.n && b.to === lit : b.to === x.n && b.from === lit))} onPick={x.n === REST ? undefined : () => setOn((was) => (was === x.n ? null : x.n))} onOver={(is) => setOver(is && x.n !== REST ? x.n : null)}>
      {signed(way === "left" ? -x.tao : x.tao)}
    </NodeRow>
  );
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={picked ? [
            { label: name(picked.n), short: name(picked.n), value: signed(picked.net), tone: picked.net < 0 ? "down" : "up" },
            { label: "Came in", short: "Came in", value: say(picked.came) },
            { label: "Left", short: "Left", value: say(picked.left) },
          ] : [
            { label: `Moved in ${flowSpan(view)}`, short: "Moved", value: say(view.tao) },
            { label: "Gained the most", short: "Gained", value: name(best.n), delta: { text: signed(best.net), dir: "up" } },
            { label: "Lost the most", short: "Lost", value: name(worst.n), delta: { text: signed(worst.net), dir: "down" } },
          ]}
        />
        {view.taoUsd === null ? null : (
          <div className="ctrls">
            <Seg label="Amounts in" options={[...UNITS]} value={unit} onChange={setUnit} />
          </div>
        )}
      </div>
      <div ref={ref} className="c-plot mf" style={{ "--h": `${shape.height}px`, "--side": `${side}px` } as CSSProperties} onPointerLeave={() => setOver(null)}>
        <div className="mf-k"><span>Left</span>{picked ? <OpenOn n={picked.n} name={name(picked.n)} base={base} className="mf-open">Open chart</OpenOn> : null}<span>Came in</span></div>
        <div className="mf-in">
          {width === null ? null : (
            <svg width={width} height={shape.height} viewBox={`0 0 ${width} ${shape.height}`} aria-hidden="true">
              {shape.bands.map((b) => (
                <path key={`${b.from}-${b.to}`} data-lit={lit === null ? undefined : b.from === lit || b.to === lit ? "on" : "off"} d={`M${x0} ${b.y0}C${mid} ${b.y0} ${mid} ${b.y1} ${x1} ${b.y1}v${b.h}C${mid} ${b.y1 + b.h} ${mid} ${b.y0 + b.h} ${x0} ${b.y0 + b.h}z`} />
              ))}
            </svg>
          )}
          {width === null ? null : (
            <div className="mf-dots" aria-hidden="true" style={{ "--dx": `${x1 - x0}px` } as CSSProperties}>
              {dots.map(({ b, key, wait }) => (
                <i key={key} data-lit={lit === null || b.from === lit || b.to === lit ? undefined : "off"} style={{ top: b.y0 + b.h / 2, "--dy": `${b.y1 - b.y0}px`, "--at": wait } as CSSProperties}><b /></i>
              ))}
            </div>
          )}
          <ul aria-label="Left">{shape.left.map((x) => row(x, "left"))}</ul>
          <ul aria-label="Came in">{shape.right.map((x) => row(x, "right"))}</ul>
        </div>
      </div>
      <ChartMore
        table={
          <TableView
            caption="What came into each subnet from others, and what left it for others"
            columns={[{ label: "Subnet" }, { label: "Came in", numeric: true }, { label: "Left", numeric: true }, { label: "In all", numeric: true }]}
            rows={nets.map((x) => [name(x.n), say(x.came), say(x.left), signed(x.net)])}
          />
        }
      />
    </>
  );
}

function NodeRow({ x, way, net, on, faint, onPick, onOver, children }: { x: Node; way: "left" | "right"; net?: FlowNet; on: boolean; faint: boolean; onPick?: () => void; onOver: (is: boolean) => void; children: ReactNode }) {
  const words = (
    <>
      {net ? <Logo netuid={x.n} name={net.name} logo={net.logo} size={28} /> : null}
      <span><b>{net?.name ?? "The rest"}</b><em>{children}</em></span>
    </>
  );
  return (
    <li data-way={way} data-faint={faint || undefined} style={{ top: x.top, height: x.row }}>
      {onPick ? <button type="button" aria-pressed={on} onClick={onPick} onPointerEnter={(e) => e.pointerType === "mouse" && onOver(true)}>{words}</button> : <div>{words}</div>}
      <i style={{ top: x.y - x.top, height: x.h }} />
    </li>
  );
}
