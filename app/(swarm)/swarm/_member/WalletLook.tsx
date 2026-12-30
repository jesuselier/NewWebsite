"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import type { NetRow } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";
import Sheet, { type Look } from "../whales/_components/Sheet";
import { useDesk } from "./useDesk";
import "../subnets/_components/subnets.css";
import "../whales/_components/whales.css";

const NOTHING = { at: 0, taoUsd: null, price: {}, nets: {}, whales: [], movers: [], who: {} };

/**
 * A pasted wallet's window over any Swarm page (Jesus, Dec 28, 2026: "I should be able to just paste a wallet and get its
 * holding info"): whale watch's own, on the prices and names whale watch has. Loaded once a wallet is pasted
 * (walletAsk.ts). Beside the page, not in its bar: the bar's own rules end there. With `n` it is that subnet's window, for a
 * page that has no prices of its own (Scores).
 */
export default function WalletLook({ w, n, base, onClose }: { w?: string; n?: number; base: string; onClose: () => void }) {
  const { data, failed } = useDesk<{ whales: WhaleView; rows: NetRow[] }>("whales");
  const [look, setLook] = useState<Look>(w === undefined ? { n } : { w });
  return createPortal(
    <div className="sn wh">
      <Sheet whole off={failed && !data} view={data?.whales ?? NOTHING} rows={data?.rows ?? []} look={look} base={base} onLook={(next) => (next ? setLook(next) : onClose())} />
    </div>,
    document.body,
  );
}
