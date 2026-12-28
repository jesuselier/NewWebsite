import type { ReactNode } from "react";
import type { PartKey } from "@/lib/hub/hubParts";
import { utcClock } from "@/lib/hub/format";
import type { SourceId } from "@/lib/hub/types";
import LiveClock from "./LiveClock";

/** "Updated 22:52 UTC", or nothing without a time. */
export function Updated({ at, live }: { at: number | null; live?: SourceId }) {
  return at !== null ? <p className="sec-upd">Updated {live ? <LiveClock source={live} at={at} /> : utcClock(at)}</p> : null;
}

/**
 * A hub section: the h2 and one "Updated 22:52 UTC" stamp (when the section's data was read; absolute, so the server
 * HTML and hydration agree), then its panels. Each panel adds an age note only when its own data is clearly old. The
 * title is text, or text with a small mark
 * (The Attention Cycle's segment mark, AttentionSection.tsx); `updated` null shows no stamp (fixed facts). With `live`,
 * the stamp moves to the live numbers' read time for that source once they are newer (LiveClock.tsx). `quiet`: the h2 is
 * for screen readers and the outline only, with no stamp (the first section: the page's title line right above it says
 * both, page.tsx). `part`: which of the hub's three parts it is in; under 1,024 px one shows at a time (Parts.tsx).
 */
export default function Section(props: { id: string; part: PartKey; title: ReactNode; updated: number | null; live?: SourceId; quiet?: boolean; children: ReactNode }) {
  const h = `${props.id}-h`;
  return (
    <section className="sec" id={props.id} data-part={props.part} aria-labelledby={h}>
      {props.quiet ? (
        <h2 className="sr-only" id={h}>
          {props.title}
        </h2>
      ) : (
        <div className="sec-head">
          <h2 className="sec-t" id={h}>
            {props.title}
          </h2>
          <Updated at={props.updated} live={props.live} />
        </div>
      )}
      <div className="grid">{props.children}</div>
    </section>
  );
}
