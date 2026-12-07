import type { ReactNode } from "react";
import { utcClock } from "@/lib/hub/format";
import type { SourceId } from "@/lib/hub/types";
import LiveClock from "./LiveClock";

/**
 * A hub section: the h2 and one "Updated 22:52 UTC" stamp (when the section's data was read; absolute, so the server
 * HTML and hydration agree), then its panels. Each panel adds an age note only when its own data is clearly old. Every source
 * and definition is in the footer's "Sources and method" (Footer.tsx). The title is text, or text with a small mark
 * (The Attention Cycle's segment mark, AttentionSection.tsx); `updated` null shows no stamp (fixed facts). With `live`,
 * the stamp moves to the live numbers' read time for that source once they are newer (LiveClock.tsx).
 */
export default function Section(props: { id: string; title: ReactNode; updated: number | null; live?: SourceId; children: ReactNode }) {
  const h = `${props.id}-h`;
  return (
    <section className="sec" id={props.id} aria-labelledby={h}>
      <div className="sec-head">
        <h2 className="sec-t" id={h}>
          {props.title}
        </h2>
        {props.updated !== null ? (
          <p className="sec-upd">Updated {props.live ? <LiveClock source={props.live} at={props.updated} /> : utcClock(props.updated)}</p>
        ) : null}
      </div>
      <div className="grid">{props.children}</div>
    </section>
  );
}
