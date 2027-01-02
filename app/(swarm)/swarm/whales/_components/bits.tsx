"use client";

import { compact } from "@/lib/hub/format";
import { calledAs, money, shortWallet, type WhaleView, type Who } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { useLiveChain, useLiveTao } from "../../hub/_components/liveData";
import Logo from "../../subnets/_components/Logo";
import Named from "../../subnets/_components/Named";
import { useUnit } from "../../subnets/_components/unit";
import { toggleFollow, toggleSubnet, useFollowed, useSubnets } from "./follow";

export type Nets = WhaleView["nets"];

/** Prices now: the page's own until the live feed brings newer ones. */
export function usePrices(view: Pick<WhaleView, "price" | "taoUsd" | "at">) {
  const chain = useLiveChain();
  const usd = useLiveTao() ?? view.taoUsd;
  const unit = useUnit(usd !== null);
  const price = (n: number): number => (n <= 0 ? 1 : (chain?.prices.get(n) ?? view.price[n] ?? 0));
  /** An amount of TAO in the chosen unit. */
  const amount = (tao: number): string => (unit === "usd" ? money(tao * usd!) : `${compact(Math.abs(tao))} TAO`);
  return { price, usd, unit, amount };
}

/** An amount or a price as it is written. Where a narrow place has no room for it the word "TAO" goes (.u-tao), never a digit: the switch says which money it is. */
export const Amount = ({ says }: { says: string }) => (says.endsWith(" TAO") ? <>{says.slice(0, -4)}<span className="u-tao"> TAO</span></> : <>{says}</>);

/** "+$1.2M" in green, "-$300K" in red, `none` in gray. */
export function Change({ tao, amount, none = "No change" }: { tao: number | null; amount: (tao: number) => string; none?: string }) {
  if (tao === null) return <i className="wh-flat">Not known</i>;
  if (Math.abs(tao) < 1) return <i className="wh-flat">{none}</i>;
  return <b className={tao > 0 ? "up" : "dn"}>{tao > 0 ? "+" : "-"}<Amount says={amount(tao)} /></b>;
}

/** Whose a wallet is: the member's own label, its name, or what it is, with the address; the address alone when nobody knows more. `short`: no address after a name, which only that wallet has. */
export function Owner({ w, who, short }: { w: string; who: Who | undefined; short?: boolean }) {
  const label = useLabels()[w];
  const { name, sub: all } = calledAs(w, who, label);
  const sub = short && (label || who?.name) ? (all ?? "").split(" · ").filter((x) => x !== shortWallet(w)).join(" · ") : all;
  return (
    <span className="wh-who" data-kind={who?.kind ?? "whale"}>
      <b>{name}</b>
      {sub ? <i>{sub}</i> : null}
    </span>
  );
}

export function Net({ n, nets, size = 32 }: { n: number; nets: Nets; size?: number }) {
  const net = nets[n];
  return <span className="wh-net"><Logo netuid={n} name={net?.name ?? `Subnet ${n}`} logo={net?.logo ?? null} size={size} /><Named name={net?.name ?? `Subnet ${n}`} tag={net?.tag} /></span>;
}

export function TaoMark({ size }: { size: number }) {
  return (
    <span className="sn-logo wh-tao" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      <svg viewBox="0 0 16 16" width="60%" height="60%" aria-hidden="true"><path d="M3 4h10M8 4v6.5c0 1.6 1 2.3 2.6 1.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
    </span>
  );
}

/** A wallet's star: whale watch and the Terminal's watchlist keep it in sight from then on. */
export function Star({ w, name }: { w: string; name: string }) {
  return <StarButton on={useFollowed().includes(w)} say={`Track ${name}`} onTap={() => toggleFollow(w)} />;
}
/** A subnet's star: it is on the member's watchlist, in the Terminal, from then on. */
export function NetStar({ n, name }: { n: number; name: string }) {
  return <StarButton on={useSubnets()?.includes(n) ?? false} say={watchWords(name)} onTap={() => toggleSubnet(n)} />;
}
export const watchWords = (name: string) => `${name} on my watchlist`;
export function StarButton({ on, say, onTap }: { on: boolean; say: string; onTap: () => void }) {
  return (
    <button type="button" className="wh-star" aria-pressed={on} onClick={onTap}>
      <span className="sr-only">{say}</span>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2.6l2.3 4.7 5.1.7-3.7 3.6.9 5.1L10 14.3l-4.6 2.4.9-5.1L2.6 8l5.1-.7z" /></svg>
    </button>
  );
}
