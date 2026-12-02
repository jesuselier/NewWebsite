"use client";

import type { ReactNode } from "react";
import { awaitingNewCopy } from "@/lib/hub/freshness";
import type { SourceId } from "@/lib/hub/types";
import { pageLoadedAt, useNow } from "./clock";
import { ageLabel, panelState } from "./PanelShell";

/** The price ticker's wrapper: the same freshness state as a panel, with the source and age at its right end. */
export default function FreshStrip(props: {
  source: SourceId;
  sourceLabel: string;
  asOf: number | null;
  renderedAt: number;
  children: ReactNode;
}) {
  const now = useNow();
  const state = panelState(props.source, props.asOf, now ?? props.renderedAt);
  const hidden = state === "expired" || state === "unavailable";
  const updating = state === "expired" && now !== null && awaitingNewCopy(props.renderedAt, pageLoadedAt(), now);
  return (
    <section className="ticker" aria-label="Prices" data-state={state}>
      <div className="tk-scroll" aria-hidden={hidden ? true : undefined}>
        {props.children}
      </div>
      <p className="tk-meta">
        {hidden ? <span className="tk-msg">{updating ? "Updating prices" : "Prices unavailable"}</span> : null}
        <span className="tk-age">
          {props.sourceLabel} · {ageLabel(state, props.asOf, now)}
        </span>
      </p>
    </section>
  );
}
