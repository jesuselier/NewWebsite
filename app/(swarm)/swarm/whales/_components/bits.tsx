"use client";

import { compact } from "@/lib/hub/format";
import { KIND_TAG, TAO, money, shortWallet, type WhaleView, type Who } from "@/lib/hub/whales";
import { useLiveChain, useLiveMids } from "../../hub/_components/liveData";
import Logo from "../../subnets/_components/Logo";
import { useUnit } from "../../subnets/_components/unit";
import { toggleFollow, useFollowed } from "./follow";

export type Nets = WhaleView["nets"];

/** Prices now: the page's own until the live feed brings newer ones. TAO, staked or not, is TAO. */
export function usePrices(view: Pick<WhaleView, "price" | "taoUsd" | "at">) {
  const chain = useLiveChain();
  const mids = useLiveMids();
  const usd = mids?.mids.get("TAO") ?? view.taoUsd;
  const unit = useUnit(usd !== null);
  const price = (n: number): number => (n <= 0 ? 1 : (chain?.prices.get(n) ?? view.price[n] ?? 0));
  /** An amount of TAO in the chosen unit. */
  const amount = (tao: number): string => (unit === "usd" ? money(tao * usd!) : `${compact(Math.abs(tao))} TAO`);
  return { price, usd, unit, amount };
}

/** "+$1.2M" in green, "-$300K" in red, "0" in gray; `plain`: in white, where more is neither good nor bad. */
export function Change({ tao, amount, none = "No change", plain }: { tao: number | null; amount: (tao: number) => string; none?: string; plain?: boolean }) {
  if (tao === null) return <i className="wh-flat">Not known</i>;
  if (Math.abs(tao) < 1) return <i className="wh-flat">{none}</i>;
  return <b className={plain ? undefined : tao > 0 ? "up" : "dn"}>{tao > 0 ? "+" : "-"}{amount(tao)}</b>;
}

/** Whose a wallet is: its name, or what it is, with the address; the address alone when nobody knows more. */
export function Owner({ w, who }: { w: string; who: Who | undefined }) {
  const kind = who?.kind ?? "whale";
  return (
    <span className="wh-who" data-kind={kind}>
      <b>{who?.name ?? (kind === "whale" ? shortWallet(w) : KIND_TAG[kind])}</b>
      {who?.name ? <i>{who.of === null && kind !== "team" ? `${KIND_TAG[kind]} · ${shortWallet(w)}` : shortWallet(w)}</i> : kind === "whale" ? null : <i>{shortWallet(w)}</i>}
    </span>
  );
}

export function Net({ n, nets, size = 32 }: { n: number; nets: Nets; size?: number }) {
  const net = nets[n];
  if (n <= 0) return <span className="wh-net"><TaoMark size={size} /><b>{n === TAO ? "TAO" : "Staked TAO"}</b></span>;
  return <span className="wh-net"><Logo netuid={n} name={net?.name ?? `Subnet ${n}`} logo={net?.logo ?? null} size={size} /><b>{net?.name ?? `Subnet ${n}`}</b></span>;
}

export function TaoMark({ size }: { size: number }) {
  return (
    <span className="sn-logo wh-tao" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <svg viewBox="0 0 16 16" width="60%" height="60%" aria-hidden="true"><path d="M3 4h10M8 4v6.5c0 1.6 1 2.3 2.6 1.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
    </span>
  );
}

/** Follow a wallet: the star, lit once it is on. */
export function Star({ w, name }: { w: string; name: string }) {
  const on = useFollowed().includes(w);
  return (
    <button type="button" className="wh-star" aria-pressed={on} onClick={() => toggleFollow(w)}>
      <span className="sr-only">Follow {name}</span>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2.6l2.3 4.7 5.1.7-3.7 3.6.9 5.1L10 14.3l-4.6 2.4.9-5.1L2.6 8l5.1-.7z" /></svg>
    </button>
  );
}
