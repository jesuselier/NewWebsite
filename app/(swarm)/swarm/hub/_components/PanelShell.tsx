"use client";

import { Activity, useEffect, useRef, useState, type ReactNode } from "react";
import { ageNote, showAgeNote } from "@/lib/hub/freshness";
import type { SourceId } from "@/lib/hub/types";
import Safe from "../../terminal/_components/Safe";
import { pageLoadedAt, useNow } from "./clock";
import { PanelGateContext, createPanelGate, useLiveAsOf } from "./liveStore";
import { watchNear } from "./nearScreen";
import { usePanelOpen } from "./panelOpen";

/** "ok": the panel has data (of any age); "unavailable": the server has never had data for it. */
export type PanelState = "ok" | "unavailable";

type Props = {
  id: string;
  title: string;
  source: SourceId;
  /** When the data was read (ms), or null when the server had none. */
  asOf: number | null;
  /** The page's render time (ms): the "now" for the server HTML and hydration. */
  renderedAt: number;
  /** What the panel says when the server had no data. */
  unavailableText: string;
  /** false: the live numbers do not keep this panel current (its numbers are the server's only), so its age note
   * follows the server's read alone. */
  liveAge?: boolean;
  /** A short source label shown in the header in every state ("Thesis, SEC, Hyperliquid"), at most 5 words. */
  src?: string;
  /** A control that belongs to the title, right after it in the header (the TAO price panel's USD or BTC switch,
   * charts/TaoView.tsx TaoSwitch). */
  head?: ReactNode;
  /** Anchors of panels that became this one (the TAO price panel keeps TAO vs BTC's taobtc and TAO perp's taoperp,
   * Dec 16, 2026): an empty box each at the panel's top edge (hub.css .p-alias), so the browser lands a shared link to
   * one on this panel by itself, before the page runs and without JavaScript. Hidden from screen readers. */
  aliases?: readonly string[];
  className?: string;
  children: ReactNode;
};

/**
 * A panel frame: the header bar (the title as a bold sentence-case h3, id `${id}-t`, which labels the panel and its
 * figure; the section carries the one "Updated" stamp and the footer the sources), the server-rendered body, and its
 * state (data-state "ok" or "unavailable"). The right end of the header is the tools slot: the body's "Show as table"
 * disclosure (TableView) puts its icon summary there by CSS (hub.css "panel tools"), while its content opens in the
 * body under the chart; the header keeps that room free only when the body has one.
 * The age of the data never dims, hides or covers a number (Jesus, Dec 7, 2026): a panel always shows the last numbers
 * it has. When they are clearly old for their source (lib/hub/freshness.ts AGE_NOTE_AFTER, counted from the newer of
 * the server's read and the live numbers that keep the source current, liveStore.ts), the header adds one small muted
 * note, "updated 12 min ago" (data-age="old"), and nothing else changes. Only a panel the server has never had data
 * for is covered, at full height (no layout shift, the icons too), by its "Unavailable" line.
 * Live numbers far from the screen (Dec 20, 2026, speed audit): the panel's gate (liveStore.ts PanelGate) holds what
 * every reader inside it shows, the age note here too, so its numbers and its note always come from one live answer.
 * nearScreen.ts tells the gate when the panel comes near the screen or goes far; far, nothing in it redraws on the live
 * poll's answers, and it catches up in one update before it shows.
 * Not opened yet (Dec 30, 2026): only the frame is in the page. What is inside is made in the browser's spare time and run
 * once the panel is first on screen (panelOpen.ts, React's Activity).
 */
export default function PanelShell(props: Props) {
  const now = useNow();
  const ref = useRef<HTMLElement>(null);
  const [gate] = useState(createPanelGate);
  const open = usePanelOpen(props.id);
  useEffect(() => {
    const el = ref.current;
    return el ? watchNear(el, gate.setNear) : undefined;
  }, [gate]);
  const liveAt = useLiveAsOf(props.source, gate);
  const live = props.liveAge === false ? null : liveAt;
  const asOf = props.asOf === null ? null : live !== null && live > props.asOf ? live : props.asOf;
  const state: PanelState = asOf === null ? "unavailable" : "ok";
  // the server HTML and hydration judge the age at render time; the browser at its own time from then on
  const old = asOf !== null && showAgeNote(props.source, asOf, props.renderedAt, now === null ? props.renderedAt : pageLoadedAt(), now ?? props.renderedAt);
  const titleId = `${props.id}-t`;
  return (
    <PanelGateContext value={gate}>
      <section
        ref={ref}
        className={`panel${props.className ? ` ${props.className}` : ""}`}
        id={props.id}
        data-state={state}
        data-age={old ? "old" : undefined}
        aria-labelledby={titleId}
      >
        {props.aliases?.map((a) => (
          <span key={a} id={a} className="p-alias" aria-hidden="true" />
        ))}
        <div className="p-head">
          <h3 className="p-title" id={titleId}>
            {props.title}
          </h3>
          {props.head}
          {props.src ? <p className="p-meta p-src">{props.src}</p> : null}
          {old && asOf !== null ? (
            <p className="p-meta">
              <span className="p-age">{ageNote(asOf, now)}</span>
            </p>
          ) : null}
        </div>
        <div className="p-body" aria-hidden={state === "unavailable" ? true : undefined}>
          <Safe note="p-msg"><Activity mode={open ? "visible" : "hidden"}>{props.children}</Activity></Safe>
        </div>
        {state === "unavailable" ? (
          <p className="p-msg" role="status">
            {props.unavailableText}
          </p>
        ) : null}
      </section>
    </PanelGateContext>
  );
}
