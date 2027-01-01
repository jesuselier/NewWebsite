import type { CSSProperties, ReactNode } from "react";

/** A purchase is a B in a green circle, a sale an S in a red one (Jesus, Dec 30, 2026: "the buys should be big B's that are green circle and sells big S's that have red circle"): the letter says it without the color. */
export default function TradeMark({ buy, size = 18, id, on }: { buy: boolean; size?: number; /** One that can be pointed at. */ id?: string; on?: boolean }) {
  return <svg className={`td ${buy ? "up" : "dn"}`} viewBox="0 0 20 20" width={size} height={size} data-mark={id} data-on={on || undefined} aria-hidden="true"><circle cx="10" cy="10" r="10" /><text x="10" y="14.7" textAnchor="middle">{buy ? "B" : "S"}</text></svg>;
}

/** On a chart they are this big. */
export const MARK_PX = 22;
/** A face is larger, or nobody knows whose it is; and what it takes of a column, counted in circles with the gap under them. */
export const FACE_PX = 28;
const FACE = (FACE_PX + 2) / (MARK_PX + 2);

type Side = { ids: readonly string[]; /** How many more had no room. */ more?: number };
/** Whoever said something about this subnet at that moment (the Terminal's, Signals.tsx). */
type Said = { id: string; face: ReactNode };
const NOBODY: readonly Said[] = [];
const NOTHING: Side = { ids: [] };
/** The circles of one spot in a column: sells go up from it, buys down, the first nearest to it; a face over them. `x`, `y`: 0 to 100; `on`:
 * the one pointed at; `mid`: the spot is on a line, and the middle of the column stands on it (Jesus, Dec 30, 2026: "the b
 * ... is like under where the line is"). */
export function MarkStack({ x, y, sold = NOTHING, bought = NOTHING, said = NOBODY, on, mid }: { x: number; y: number; sold?: Side; bought?: Side; said?: readonly Said[]; on: string | null; mid?: boolean }) {
  const row = (ids: readonly string[], buy: boolean) => ids.map((id) => <TradeMark key={id} buy={buy} size={MARK_PX} id={id} on={id === on} />);
  const up = sold.ids.length + (sold.more ? 1 : 0) + said.length * FACE;
  const n = up + bought.ids.length + (bought.more ? 1 : 0);
  return (
    <span className="td-at" style={{ "--x": `${x}%`, "--y": `${y}%`, "--above": mid ? n / 2 : up, "--all": n } as CSSProperties}>
      {said.map((s) => <span key={s.id} className="td-face" data-mark={s.id} data-on={s.id === on || undefined}>{s.face}</span>)}
      {sold.more ? <small>+{sold.more}</small> : null}
      {row([...sold.ids].reverse(), false)}
      {row(bought.ids, true)}
      {bought.more ? <small>+{bought.more}</small> : null}
    </span>
  );
}

/** The circle that is pointed at, and whether its card goes under it. */
export type Tip = { id: string; low: boolean };
/** The circle the mouse is on, or the one nearest to a finger. Only that one has a card. */
export function markAt(plot: Element, e: { clientX: number; clientY: number; pointerType: string }): Tip | null {
  const box = plot.getBoundingClientRect();
  let best: Tip | null = null;
  let least = Infinity;
  for (const el of plot.querySelectorAll<HTMLElement | SVGElement>("[data-mark]")) {
    const r = el.getBoundingClientRect();
    const y = r.top + r.height / 2;
    const far = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - y);
    if (far <= least && far <= (e.pointerType === "mouse" ? r.width / 2 + 1 : MARK_PX)) [best, least] = [{ id: el.dataset.mark!, low: y < box.top + box.height / 2 }, far];
  }
  return best;
}

/** What the two marks on a chart say. */
/** `off`: only its room, while the trades are still being looked for. */
export const TradeKey = ({ off }: { off?: boolean }) => <p className="td-key" style={off ? { visibility: "hidden" } : undefined}><span><TradeMark buy />You bought</span><span><TradeMark buy={false} />You sold</span></p>;
