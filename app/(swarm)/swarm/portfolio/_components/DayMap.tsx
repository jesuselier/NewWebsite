"use client";

import { squarify } from "@/lib/hub/viz/treemap";
import type { TermRow } from "@/lib/hub/terminal";
import { Mark, Pct } from "../../terminal/_components/bits";
import { warmNet } from "../../whales/_components/SubnetCard";
import type { Look } from "../../whales/_components/Sheet";

/** A coin that is held: what it is worth, and how its past 24 hours went (null: not known). */
export type Held = { n: number; row: Pick<TermRow, "n" | "name" | "logo"> | null; worth: number; by: number | null };
/** The box in pixels, as the page's side gives it; drawn in parts of it, so a narrower side only stretches it. */
const [W, H] = [304, 200];
/** This many tiles and no more, the smallest together in the last. */
const MOST = 12;
/** How far a day went, in steps: 2%, 6%, and more. */
const step = (by: number | null): string | undefined => {
  const x = Math.abs(by ?? 0);
  return x < 0.0005 ? undefined : x < 0.02 ? "1" : x < 0.06 ? "2" : "3";
};

/**
 * What the member holds as a map of the past 24 hours: a tile as big as what it is worth, green or red by how the day
 * went. Which coin moves the total is seen at once, where the list has it in two columns.
 */
export default function DayMap({ held, onLook }: { held: readonly Held[]; onLook: (look: Look) => void }) {
  const rest = held.length > MOST ? held.slice(MOST - 1) : [];
  const own = rest.length ? held.slice(0, MOST - 1) : held;
  const tiles = squarify([...own.map((x) => x.worth), ...(rest.length ? [rest.reduce((s, x) => s + x.worth, 0)] : [])], { x: 0, y: 0, w: W, h: H }, rest.length ? own.length : undefined);
  return (
    <section className="wh-card pf-map" aria-label="Past 24 hours">
      <h2>Past 24 hours</h2>
      <div>
        {tiles.map(({ i, x, y, w, h }) => {
          const at = { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` };
          const c = own[i];
          // the smallest stand together: there are too many to tell apart, and the list has them all
          if (!c) return <span key="rest" className="pf-t" style={at}>{w >= 44 && h >= 28 ? <i>{rest.length} more</i> : null}</span>;
          const name = c.row?.name ?? "TAO";
          const size = w >= 88 && h >= 88 ? 32 : w >= 28 && h >= 28 ? 20 : 0;
          const inside = <>{size ? <Mark row={c.row} size={size} /> : null}{w >= 72 && h >= 64 ? <b>{name}</b> : null}{w >= 52 && h >= 48 ? <Pct by={c.by} none="" /> : null}</>;
          const how = { "data-big": size > 20 || undefined, style: at, title: name, "data-up": (c.by ?? 0) > 0 ? step(c.by) : undefined, "data-dn": (c.by ?? 0) < 0 ? step(c.by) : undefined };
          return c.n ? (
            <button key={c.n} type="button" className="pf-t" {...how} aria-label={w >= 72 && h >= 64 ? undefined : name} data-peek={c.n} onPointerDown={() => warmNet(c.n)} onClick={() => onLook({ n: c.n })}>{inside}</button>
          ) : <span key={0} className="pf-t" {...how}>{inside}</span>;
        })}
      </div>
    </section>
  );
}
