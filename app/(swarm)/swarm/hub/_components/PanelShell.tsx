"use client";

import type { ReactNode } from "react";
import { awaitingNewCopy, expiredMessage, freshnessState, updatingMessage } from "@/lib/hub/freshness";
import { ageText, utcTime } from "@/lib/hub/format";
import type { SourceId } from "@/lib/hub/types";
import { pageLoadedAt, useNow } from "./clock";
import RefreshButton from "./RefreshButton";

export type PanelState = "fresh" | "stale" | "expired" | "unavailable";

/** fresh, stale or expired at `now`, or unavailable when the server had no data. */
export function panelState(source: SourceId, asOf: number | null, now: number): PanelState {
  return asOf === null ? "unavailable" : freshnessState(source, asOf, now);
}

/** The words after the source name: absolute on the server and at hydration, relative afterwards. */
export function ageLabel(state: PanelState, asOf: number | null, now: number | null, absolute = false): string {
  if (asOf === null) return "unavailable";
  if (now === null || absolute) return `${state === "stale" && now !== null ? "stale, " : ""}updated ${utcTime(asOf)}`;
  const age = ageText(asOf, now);
  return state === "fresh" ? age : `${state === "stale" ? "stale, " : ""}updated ${age}`;
}

type Props = {
  id: string;
  title: string;
  source: SourceId;
  /** Shown in the header: "Hyperliquid", "Bittensor chain". Empty when the body names the source itself. */
  sourceLabel: string;
  /** Optional middle part of the header line, e.g. "150 accounts". */
  detail?: string;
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
  className?: string;
  children: ReactNode;
};

/**
 * A panel frame: title, source and age in the header bar, the server-rendered body, and its freshness state
 * (data-state), which the browser recomputes every 30 s. Stale data turns muted with a Refresh button; data past its
 * band, or none at all, is hidden at full height (no layout shift) behind an "Unavailable" line.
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
        <p className="p-meta">
          {props.sourceLabel ? <span>{props.sourceLabel} · </span> : null}
          {props.detail ? <span>{props.detail} · </span> : null}
          <span>{ageLabel(state, props.asOf, now, props.absolute)}</span>
          {state !== "fresh" && props.refreshable !== false ? <RefreshButton /> : null}
        </p>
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
