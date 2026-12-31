"use client";

import { useState } from "react";
import { EVERY_COIN, type CoinsView } from "@/lib/hub/coins";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
import Waiting, { Bar, none, Rows } from "../../_member/Waiting";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import CoinCard from "./CoinCard";
import CoinList, { Chips, SORTS } from "./CoinList";
import Market, { Bitcoin } from "./Market";

/** The market in one line, the coins, Bitcoin over what each day was, and the window of the coin that was tapped. */
export default function CoinDesk() {
  const { data, failed } = useDesk<CoinsView>("crypto");
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <Waits failed={failed} />;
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

function Waits({ failed }: { failed: boolean }) {
  return (
    <Waiting failed={failed} what="market">
      <Title name="Crypto" />
      <section className="wh-card cy-mood"><h2><Bar w={88} h={20} /></h2></section>
      <section className="wh-card cy-coins">
        <div className="cy-head"><h2>Coins</h2><Pick label="Which first" value="size" options={SORTS} onPick={none} /></div>
        <Chips show={EVERY_COIN} onShow={none} />
        <div className="cy-cols">{"\u00a0"}</div>
        <Rows n={10} high={105} wide={57} logo={40} more={5} />
      </section>
    </Waiting>
  );
}
