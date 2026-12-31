"use client";

import { memo, useEffect, useMemo, useRef, type CSSProperties } from "react";
import { signedPct } from "@/lib/hub/format";
import { changeOf, type TermRow, type TermView } from "@/lib/hub/terminal";
import Logo from "../../subnets/_components/Logo";
import { useNows } from "../../terminal/_components/live";
import { warmNet } from "../../whales/_components/SubnetCard";
import "./hive.css";

/** The rings round the middle cell: six on a wide screen, 127 cells, and four on a phone, 61. */
const RINGS = 6;
const PHONE = 61;
const ROW = Math.sqrt(3) / 2;
type Spot = readonly [x: number, y: number];
/** Where each cell of a honeycomb lies, from its middle outwards, in cells' widths. */
const SPOTS: readonly Spot[] = (() => {
  const steps = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]] as const;
  const all: Spot[] = [[0, 0]];
  for (let ring = 1; ring <= RINGS; ring++) {
    let [q, r] = [ring, 0];
    for (const [dq, dr] of steps) for (let i = 0; i < ring; i++) {
      all.push([q + r / 2, r * ROW]);
      q += dq;
      r += dr;
    }
  }
  return all;
})();
/** Where a cell's subnet comes flying from: outside, each from its own side. */
const FROM: readonly Spot[] = SPOTS.map((_, i) => {
  const [turn, far] = [i * 2.4, 7 + (i % 5)];
  return [Math.cos(turn) * far, Math.sin(turn) * far];
});
const hex = ([x, y]: Spot, r: number): string => {
  const h = r / ROW;
  return `M${[[x, y - h], [x + r, y - h / 2], [x + r, y + h / 2], [x, y + h], [x - r, y + h / 2], [x - r, y - h / 2]].map((p) => p.map((v) => v.toFixed(3)).join(" ")).join("L")}Z`;
};
const COMB = [SPOTS.slice(0, PHONE), SPOTS.slice(PHONE)].map((all) => all.map((s) => hex(s, 0.47)).join(""));
const BOX = RINGS + 0.5;
const TALL = RINGS * ROW + 0.5 / ROW;
/** A day's move of a tenth is as strong as the color gets. */
const FULL = 0.1;

/**
 * Every subnet on a tile of Swarm's honeycomb, the biggest in the middle: green up and red down on the day, and a beat of
 * its own when its price moves (Jesus, Dec 31, 2026: "I really want the design after they enter swarm for the first time to be
 * seamless … maybe it's exciting at all to see"). The sign-in page ends with the same comb, so the page goes on from there.
 * `held`: a wallet's subnets, the biggest first: they move to the middle, which comes closer, and the others step back.
 * `seek`: it is being read.
 */
export default function Hive({ view, held, seek, onPick }: { view: TermView | null; held: readonly number[] | null; seek: boolean; onPick: (n: number) => void }) {
  return (
    <div className="hv" data-seek={seek || undefined} data-held={held ? (held.length <= 7 ? 7 : held.length <= 19 ? 19 : "") : undefined}>
      <div>
        <svg viewBox={`${-BOX} ${-TALL} ${2 * BOX} ${2 * TALL}`} aria-hidden="true"><path d={COMB[0]} /><path className="hv-rim" d={COMB[1]} /></svg>
        {view ? <Cells view={view} held={held} onPick={onPick} /> : null}
      </div>
    </div>
  );
}

function Cells({ view, held, onPick }: { view: TermView; held: readonly number[] | null; onPick: (n: number) => void }) {
  const { live } = useNows(view);
  const big = useMemo(() => view.rows.filter((r) => r.px !== null).sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0)), [view]);
  /** Which spot each has: the wallet's own first. The list itself keeps its order, so that a cell moves and isn't made anew. */
  const spot = useMemo(() => {
    const mine = new Set(held ?? []);
    return new Map([...(held ?? []), ...big.flatMap((r) => (mine.has(r.n) ? [] : [r.n]))].map((n, i) => [n, i] as const));
  }, [big, held]);
  return (
    <ul>
      {big.map((r, i) => {
        const at = spot.get(r.n)!;
        const now = live(r);
        // one that has no place comes in only when the wallet has it
        return at < SPOTS.length ? <Cell key={r.n} n={r.n} name={r.name} logo={r.logo} px={now.px} by={changeOf(r, "d1", now, view)} at={at} i={Math.min(i, SPOTS.length - 1)} mine={!!held && at < held.length} onPick={onPick} /> : null;
      })}
    </ul>
  );
}

type CellProps = Pick<TermRow, "n" | "name" | "logo" | "px"> & { by: number | null; at: number; i: number; mine: boolean; onPick: (n: number) => void };
const Cell = memo(function Cell({ n, name, logo, px, by, at, i, mine, onPick }: CellProps) {
  const [x, y] = SPOTS[at];
  const [fx, fy] = FROM[i];
  const flat = by === null || Math.abs(by) < 0.0005;
  const tile = useRef<HTMLButtonElement>(null);
  // a tenth of a percent or more: what every block does to all of them is no news
  const seen = px === null ? null : Number(px.toPrecision(3));
  const was = useRef(seen);
  useEffect(() => {
    if (was.current === seen) return;
    was.current = seen;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) tile.current?.animate([{ scale: 1.14 }, { scale: 0.94 }], { duration: 700, easing: "ease-out" });
  }, [seen]);
  return (
    <li data-rim={at >= PHONE || undefined} data-ring={at < 19 ? 2 : at < 37 ? 3 : undefined} data-mine={mine || undefined} style={{ "--x": x.toFixed(4), "--y": y.toFixed(4), "--fx": fx.toFixed(2), "--fy": fy.toFixed(2), "--i": i } as CSSProperties}>
      <button ref={tile} type="button" data-peek={n} aria-label={flat ? name : `${name}, ${signedPct(by, 1)} today`} onPointerDown={() => warmNet(n)} onClick={() => onPick(n)}>
        {flat ? null : <s data-way={by > 0 ? "up" : "dn"} style={{ opacity: (0.12 + 0.6 * Math.min(1, Math.abs(by) / FULL)).toFixed(2) }} />}
        <Logo netuid={n} name={name} logo={logo} size={24} eager={at < PHONE} />
      </button>
    </li>
  );
});
