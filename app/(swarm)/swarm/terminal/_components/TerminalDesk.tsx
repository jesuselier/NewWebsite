"use client";

import type { CSSProperties } from "react";
import { START, TABS, type TermView } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import { useUnit } from "../../subnets/_components/unit";
import { useNarrow, useReady, useSaved } from "./store";
import Terminal, { inTabs } from "./Terminal";

export default function TerminalDesk({ base }: { base: string }) {
  const { data, failed } = useDesk<{ view: TermView; whales: WhaleView }>("terminal");
  return data ? <Terminal view={data.view} whales={data.whales} base={base} /> : <Frame failed={failed} />;
}

/** The member's own layout before its numbers are there: every tile where it will be, so nothing moves when they come. */
function Frame({ failed }: { failed: boolean }) {
  const saved = useSaved();
  const ready = useReady();
  const narrow = useNarrow();
  const { tiles } = saved.layout ?? START;
  const unit = useUnit(true);
  const chart = tiles.find((t) => t.kind === "chart")?.id;
  return (
    <div className="tm" data-on={ready || undefined}>
      <p className={failed ? "tm-note" : "sr-only"} role="status">{failed ? "The chain didn\u2019t answer. Trying again." : "Reading the chain"}</p>
      {/* a phone's tabs: without them the whole page hopped as they came (Jan 1, 2027) */}
      <div className="tm-tabs" aria-hidden="true" inert>
        <div>{inTabs(tiles).map((t) => <button key={t.id} type="button" aria-pressed={t.id === chart}>{t.all ? "Subnets" : TABS[t.kind]}</button>)}</div>
        <button type="button" className="tm-unit">{unit === "usd" ? "$" : "TAO"}</button>
      </div>
      <div className="tm-grid tm-frame" aria-hidden="true">
        {(narrow ? tiles.filter((t) => t.kind === "chart").slice(0, 1) : tiles).map((t) => <div key={t.id} className="tm-tile" style={{ "--w": t.w, "--h": t.h } as CSSProperties} />)}
      </div>
    </div>
  );
}
