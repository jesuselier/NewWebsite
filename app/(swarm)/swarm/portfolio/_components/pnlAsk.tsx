"use client";

import dynamic from "next/dynamic";
import { part } from "@/lib/hub/newer";

// A trade's PnL card (PnlCard.tsx), loaded when the first one is asked for, and the button on a row that asks for it.
const load = () => import("./PnlCard");
export const PnlCard = dynamic(() => part(load), { ssr: false });
/** `of`: what PnlCard's dealOf reads; `what`: for who hears the page. */
export const PnlKey = ({ of, what, onCard }: { of: string; what: string; onCard: (of: string) => void }) => (
  <span className="pf-pic">
    <button type="button" title="PnL card" aria-label={`PnL card, ${what}`} onPointerDown={() => void load().catch(() => undefined)} onClick={() => onCard(of)}>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 12.500v-10M6.500 5.500L10 2l3.500 3.500M6 9H4.500v8.500h11V9H14" /></svg>
    </button>
  </span>
);
