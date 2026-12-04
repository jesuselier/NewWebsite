"use client";

import type { ReactNode } from "react";
import { awaitingNewCopy, expiredMessage, freshnessState, updatingMessage } from "@/lib/hub/freshness";
import { ageText, utcClock, utcTime } from "@/lib/hub/format";
import type { SourceId } from "@/lib/hub/types";
import { pageLoadedAt, useNow } from "./clock";
import RefreshButton from "./RefreshButton";

export type PanelState = "fresh" | "stale" | "expired" | "unavailable";

/** fresh, stale or expired at `now`, or unavailable when the server had no data. */
export function panelState(source: SourceId, asOf: number | null, now: number): PanelState {
  return asOf === null ? "unavailable" : freshnessState(source, asOf, now);
}

/**
 * The words after the source name: absolute on the server and at hydration ("22:52 UTC", no longer than the relative
 * words that replace it, so the header keeps its line count and nothing below it moves), relative afterwards ("2 min
 * ago"). A panel marked `absolute` keeps "updated Dec 2, 22:52 UTC".
 */
export function ageLabel(state: PanelState, asOf: number | null, now: number | null, absolute = false): string {
  if (asOf === null) return "unavailable";
  if (absolute) return `${state === "stale" && now !== null ? "stale, " : ""}updated ${utcTime(asOf)}`;
  if (now === null) return `${state === "stale" ? "stale, updated " : ""}${utcClock(asOf)}`;
  const age = ageText(asOf, now);
  return state === "fresh" ? age : `${state === "stale" ? "stale, " : ""}updated ${age}`;
}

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
  /** Keep the absolute time (daily data). */
  absolute?: boolean;
  /** false: no Refresh button (a slot with nothing to fetch yet). */
  refreshable?: boolean;
  /** A short source label shown in the header in every state ("Thesis, SEC, Hyperliquid"), at most 5 words. */
  src?: string;
  className?: string;
  children: ReactNode;
};

/**
 * A panel frame: the header bar (the title as a bold sentence-case h3, id `${id}-t`, which labels the panel and its
 * figure; a small meta line only when the data is not fresh: its age and a Refresh button; the section carries the
 * one "Updated" stamp and the footer the sources), the server-rendered body, and its freshness state (data-state),
 * which the browser recomputes every 30 s. The right end of the header is the tools slot: the body's
 * "How to read this" and "Show as table" disclosures (HowTo, TableView) put their icon summaries there by CSS
 * (hub.css "panel tools", positioned against this section), while their content opens in the body under the chart;
 * the header keeps that room free only when the body has them. Stale data turns muted with a Refresh button; data
 * past its band, or none at all, is hidden at full height (no layout shift, the icons too) behind an "Unavailable"
 * line.
 */
export default function PanelShell(props: Props) {
  const now = useNow();
  const state = panelState(props.source, props.asOf, now ?? props.renderedAt);
  const titleId = `${props.id}-t`;
  // Too old to show: "Unavailable", or "Updating" while this is an old cached copy of the page and a newer one is on its
  // way (HubClient asks for it); the numbers stay hidden either way.
  const message =
    state === "unavailable"
      ? props.unavailableText
      : state === "expired"
        ? now !== null && props.asOf !== null && awaitingNewCopy(props.renderedAt, pageLoadedAt(), now)
          ? updatingMessage(ageText(props.renderedAt, now))
          : expiredMessage(props.source)
        : null;
  return (
    <section className={`panel${props.className ? ` ${props.className}` : ""}`} id={props.id} data-state={state} aria-labelledby={titleId}>
      <div className="p-head">
        <h3 className="p-title" id={titleId}>
          {props.title}
        </h3>
        {props.src ? <p className="p-meta p-src">{props.src}</p> : null}
        {state !== "fresh" ? (
          <p className="p-meta">
            {/* unavailable: the body says so; the header keeps only the Refresh button */}
            {state !== "unavailable" ? <span className="p-age">{ageLabel(state, props.asOf, now, props.absolute)}</span> : null}
            {props.refreshable !== false ? <RefreshButton /> : null}
          </p>
        ) : null}
      </div>
      <div className="p-body" aria-hidden={message ? true : undefined}>
        {props.children}
      </div>
      {message ? (
        <p className="p-msg" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
