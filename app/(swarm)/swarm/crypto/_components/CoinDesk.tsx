"use client";

import { useState } from "react";
import type { CoinsView } from "@/lib/hub/coins";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import Window from "../../_member/Window";
import CoinCard from "./CoinCard";
import CoinList from "./CoinList";
import Market from "./Market";

/** The market, the coins, and the window of the coin that was tapped. */
export default function CoinDesk() {
  const { data, failed } = useDesk<CoinsView>("crypto");
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <Waiting failed={failed} tall={[560, 560]} what="market" />;
  const row = data.rows.find((r) => r.s === open);
  return (
    <>
      <Market view={data} />
      <CoinList view={data} onOpen={setOpen} />
      <Window open={!!row} label={row?.name ?? ""} at={open ?? ""} onClose={() => setOpen(null)}>
        {row ? <CoinCard key={row.s} row={row} at={data.at} /> : null}
      </Window>
    </>
  );
}
