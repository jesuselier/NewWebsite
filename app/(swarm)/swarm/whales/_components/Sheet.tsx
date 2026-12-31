"use client";

import { useCallback, useState } from "react";
import type { NetRow } from "@/lib/hub/terminal";
import Window from "../../_member/Window";
import { SubnetCard, TopView, type Extra } from "./SubnetCard";
import { useNames } from "./useLook";
import type { PortView } from "./useWhale";
import WhalePort from "./WhalePort";

/** What the window shows: a wallet, a subnet, or (both) that subnet's ten biggest wallets with the wallet lit up. */
export type Look = { w?: string; n?: number };

/**
 * The window over whale watch (Jesus, Dec 28, 2026: "For whale on each subnet I should be able to see top 10 wallets by
 * clicking on it with the whale in question being highlighted"; "if I click on an address it should show me holdings
 * quickly / If I click on the subnet it should show me the subnet quickly"). A wallet opens like a
 * portfolio (WhalePort.tsx). `whole`: a pasted one. `off`: the page's numbers did not come.
 */
type Props = { view: PortView; rows: readonly NetRow[]; look: Look | null; base: string; onLook: (next: Look | null) => void; whole?: boolean; off?: boolean; /** More about the subnet it shows. */ extra?: Extra; /** On the Terminal: brings a subnet to the chart. */ onOpen?: (n: number) => void };
export default function Sheet({ view: page, rows, look, base, onLook, whole, off, extra, onOpen }: Props) {
  const [from, setFrom] = useState<Look | null>(null);
  const close = useCallback(() => {
    setFrom(null);
    onLook(null);
  }, [onLook]);
  const go = (next: Look) => {
    setFrom(look);
    onLook(next);
  };
  const names = useNames(look?.w !== undefined && page.who[look.w] === undefined);
  const view = names ? { ...page, who: { ...names, ...page.who } } : page;
  const wallet = look?.n === undefined ? look?.w : undefined;
  return (
    <Window open={look !== null} wide={wallet !== undefined} label={wallet ? "Wallet" : look?.w ? "Biggest wallets" : "Subnet"} at={`${look?.w ?? ""}${look?.n ?? ""}`} onClose={close} onBack={from ? () => { onLook(from); setFrom(null); } : undefined}>
      {wallet ? (
        <WhalePort key={wallet} w={wallet} page={page} rows={rows} whole={whole} off={off} onNet={(n) => go({ w: wallet, n })} onWallet={(w) => go({ w })} />
      ) : look !== null && !page.at ? (
        <p className="wh-none">{off ? <>The chain didn&rsquo;t answer. Please try again in a minute.</> : "Reading the chain"}</p>
      ) : look?.n !== undefined && look.w ? (
        <TopView key={look.n} n={look.n} mark={[look.w]} view={view} base={base} onOpen={onOpen} onWhale={(w) => go({ w })} />
      ) : look?.n !== undefined ? (
        <SubnetCard key={look.n} n={look.n} row={rows.find((r) => r.n === look.n)} view={view} base={base} extra={extra} onOpen={onOpen} onWhale={(w) => go({ w })} />
      ) : null}
    </Window>
  );
}
