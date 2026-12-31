"use client";

import { useState } from "react";
import type { CoinsView } from "@/lib/hub/coins";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting from "../../_member/Waiting";
import Window from "../../_member/Window";
import CoinCard from "./CoinCard";
import CoinList from "./CoinList";
import Market, { Bitcoin } from "./Market";

/** The market in one line, the coins, Bitcoin over what each day was, and the window of the coin that was tapped. */
export default function CoinDesk() {
  const { data, failed } = useDesk<CoinsView>("crypto");
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <><Title name="Crypto" /><Waiting failed={failed} tall={[88, 560]} what="market" /></>;
  const row = data.rows.find((r) => r.s === open);
  return (
    <>
      <Title name="Crypto" />
      <Market view={data} />
      <CoinList view={data} onOpen={setOpen} />
      <Bitcoin view={data} />
      <Window open={!!row} label={row?.name ?? ""} at={open ?? ""} onClose={() => setOpen(null)}>
        {row ? <CoinCard key={row.s} row={row} at={data.at} /> : null}
      </Window>
    </>
  );
}
