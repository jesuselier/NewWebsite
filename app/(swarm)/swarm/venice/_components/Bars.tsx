import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { axisSteps } from "@/lib/hub/charts/gammaDays";
import { useTip } from "../../hub/_components/charts/useTip";

/** One column: its parts from the bottom up (a height and a tone each), the text over it and the date under it. */
export type Col = {
  key: string;
  parts: readonly { v: number; tone: "hi" | "lo" | "mute" }[];
  /** Side by side instead of one on the other. */
  pair?: boolean;
  top?: string;
  /** A mark at the top of the plot, with its words. */
  flag?: string;
  x?: string;
  xPhone?: string;
  far?: boolean;
  open?: boolean;
  /** Not there yet: announced. */
  next?: boolean;
  tip: ReactNode;
};

/** The tooltip's centre: over the column, kept inside the plot (at most 200 px wide). */
function tipX(e: PointerEvent<HTMLDivElement>): number {
  const col = e.currentTarget;
  const w = col.parentElement ? col.parentElement.offsetWidth : 0;
  const x = col.offsetLeft + col.offsetWidth / 2;
  return w > 200 ? Math.min(Math.max(x, 100), w - 100) : x;
}

/**
 * The page's column charts, the gamma page's (gamma.css .gd-*): heights are CSS percentages, so the server's HTML draws
 * them without JavaScript. Pointing at a column, or tapping it, reads it out.
 */
export default function Bars({ cols, tick, least, className = "" }: { cols: readonly Col[]; tick: (v: number) => string; least?: number; className?: string }) {
  const { tip, setTip, plot } = useTip();
  const { top, ticks } = axisSteps(Math.max(...cols.map((c) => (c.pair ? Math.max(...c.parts.map((p) => p.v)) : c.parts.reduce((s, p) => s + p.v, 0)))), least);
  const shown = tip ? cols[tip.i] : null;
  return (
    <div className={`gd ${className}`}>
      <div className="gd-plot" {...plot} aria-hidden="true">
        {ticks.map((v) => (
          <div key={v} className={v === 0 ? "gd-g base" : "gd-g"} style={{ bottom: `${(v / top) * 100}%` }}>
            <span>{tick(v)}</span>
          </div>
        ))}
        <div className="gd-bars">
          {cols.map((c, i) => {
            const sum = c.pair ? Math.max(...c.parts.map((p) => p.v)) : c.parts.reduce((s, p) => s + p.v, 0);
            return (
              <div key={c.key} className={tip?.i === i ? "gd-col on" : "gd-col"} data-far={c.far ? "" : undefined} data-pair={c.pair ? "" : undefined} data-open={c.open ? "" : undefined} data-next={c.next ? "" : undefined} onPointerEnter={(e) => setTip({ i, x: tipX(e) })}>
                {c.flag ? <em className="vb-flag"><b>{c.flag}</b></em> : null}
                <div className="vb-stack" style={{ "--i": i } as CSSProperties}>
                  {[...c.parts].reverse().map((p) => (p.v > 0 ? <i key={p.tone} className={`vb-${p.tone}`} style={{ height: `${(p.v / top) * 100}%` }} /> : null))}
                </div>
                {c.top ? <span style={{ bottom: `${(sum / top) * 100}%` }}>{c.top}</span> : null}
              </div>
            );
          })}
        </div>
        {shown && tip ? (
          <div className="tip show gd-tip" style={{ left: `${tip.x}px` }}>
            {shown.tip}
          </div>
        ) : null}
      </div>
      <div className="gd-x" aria-hidden="true">
        {cols.map((c) => (
          <div key={c.key} data-far={c.far ? "" : undefined}>
            {c.x ? <b className="wide">{c.x}</b> : null}
            {c.xPhone ? <b className="phone">{c.xPhone}</b> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A tooltip's words: the number, when, and the rows under it. */
export function Tip({ v, n, rows = [] }: { v: string; n: string; rows?: readonly (readonly [string, string])[] }) {
  return (
    <>
      <p className="tip-v">{v}</p>
      <p className="tip-n">{n}</p>
      {rows.length ? (
        <div className="tip-rows">
          {rows.map(([k, x]) => (
            <p className="tip-r nokey" key={k}>
              <b>{k}</b>
              <span>{x}</span>
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
