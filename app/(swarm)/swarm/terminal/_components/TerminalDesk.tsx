"use client";

import type { CSSProperties, ReactNode } from "react";
import { layoutOf, type TermView } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Screens from "./Screens";
import { showScreen, useNarrow, useReady, useSaved } from "./store";
import Terminal from "./Terminal";

export default function TerminalDesk({ base, news, help, foot }: { base: string; /** Whether there are posts of the teams to show. */ news: boolean; help: ReactNode; foot: string }) {
  const { data, failed } = useDesk<{ view: TermView; whales: WhaleView }>("terminal");
  return data ? <Terminal view={data.view} whales={data.whales} base={base} newsOn={news} help={help} foot={foot} /> : <Frame failed={failed} news={news} />;
}

/** The member's own screen before its numbers are there: every tile where it will be, so nothing moves when they come. */
function Frame({ failed, news }: { failed: boolean; news: boolean }) {
  const saved = useSaved();
  const ready = useReady();
  const narrow = useNarrow();
  const { tiles } = layoutOf(saved, saved.on, news);
  return (
    <div className="tm" data-on={ready || undefined}>
      <div className="tm-top"><Screens on={saved.on} onPick={showScreen} /></div>
      <p className={failed ? "tm-note" : "sr-only"} role="status">{failed ? "The chain didn\u2019t answer. Trying again." : "Reading the chain"}</p>
      <div className="tm-grid tm-frame" aria-hidden="true">
        {(narrow ? tiles.slice(0, 1) : tiles).map((t) => <div key={t.id} className="tm-tile" style={{ "--w": t.w, "--h": t.h } as CSSProperties} />)}
      </div>
    </div>
  );
}
