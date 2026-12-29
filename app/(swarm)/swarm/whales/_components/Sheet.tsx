"use client";

import { useCallback, useState } from "react";
import type { NetRow } from "@/lib/hub/terminal";
import { lookOf } from "@/lib/hub/walletLook";
import { KIND_TAG, SPANS, calledAs, flowOf, pastKnown, totalOf, type Whale } from "@/lib/hub/whales";
import LabelForm from "../../_member/LabelForm";
import { useLabels } from "../../_member/labels";
import Window from "../../_member/Window";
import { Change, Net, Star, TaoMark, usePrices } from "./bits";
import { SubnetCard, TopView, warmNet, type Extra, type NetView } from "./SubnetCard";
import { useLook, useNames } from "./useLook";

/** What the window shows: a wallet, a subnet, or (both) that subnet's ten biggest wallets with the wallet lit up. */
export type Look = { w?: string; n?: number };

/**
 * The window over whale watch (Jesus, Dec 28, 2026: "For whale on each subnet I should be able to see top 10 wallets by
 * clicking on it with the whale in question being highlighted"; "if I click on an address it should show me holdings
 * quickly / If I click on the subnet it should show me the subnet quickly"). A wallet that is not in the page's own lists is
 * read from the chain by the browser, and so is one the lists don't know the whole past of, and a pasted one, with its TAO (`whole`). `off`: the page's numbers did not come.
 */
type Props = { view: NetView; rows: readonly NetRow[]; look: Look | null; base: string; onLook: (next: Look | null) => void; whole?: boolean; off?: boolean; /** More about the subnet it shows. */ extra?: Extra };
export default function Sheet({ view: page, rows, look, base, onLook, whole, off, extra }: Props) {
  const [from, setFrom] = useState<Look | null>(null);
  const close = useCallback(() => {
    setFrom(null);
    onLook(null);
  }, [onLook]);
  const w = look?.n === undefined ? look?.w : undefined;
  const listed = w ? (page.whales.find((x) => x.w === w) ?? page.movers.find((x) => x.w === w)) : undefined;
  const known = listed !== undefined && pastKnown(listed, (n) => page.price[n] ?? 0);
  const got = useLook(w && (whole || !known) ? w : undefined);
  const names = useNames(w !== undefined && page.who[w] === undefined);
  const { price } = usePrices(page);
  const view = names ? { ...page, who: { ...names, ...page.who } } : page;
  const priced = Object.keys(page.price).length > 0;
  const looked = w && priced && got !== null && typeof got === "object" ? lookOf(w, got.now, got.was, price, listed) : null;
  // one the lists have opens at once: it doesn't get a line more when its past comes
  const whale = looked && listed && !whole ? { ...looked, tao: undefined } : (looked ?? listed);
  return (
    <Window open={look !== null} label={w ? "Wallet" : look?.w ? "Biggest wallets" : "Subnet"} at={`${look?.w ?? ""}${look?.n ?? ""}`} onClose={close} onBack={from ? () => { onLook(from); setFrom(null); } : undefined}>
      {whale ? (
        <WhaleCard x={whale} view={view} sure={names !== null || page.who[whale.w] !== undefined} wait={(got !== null && typeof got === "object" && got.was === null) || (!known && got === "wait")} onNet={(n) => { setFrom(look); onLook({ w: whale.w, n }); }} />
      ) : w ? (
        <>
          {got === "typo" ? <header className="mw-top"><h2>Not a wallet</h2></header> : <Title w={w} view={view} sure={false} />}
          {got === "typo" ? null : <Address w={w} />}
          <p className="wh-none">{got === "typo" ? "No Bittensor wallet has this address. Please copy it again." : got === "failed" || off ? <>The chain didn&rsquo;t answer. Please try again in a minute.</> : "Reading the chain"}</p>
        </>
      ) : look?.n !== undefined && look.w ? (
        <TopView key={look.n} n={look.n} mark={[look.w]} view={view} base={base} onWhale={(w) => { setFrom(look); onLook({ w }); }} />
      ) : look?.n !== undefined ? (
        <SubnetCard key={look.n} n={look.n} row={rows.find((r) => r.n === look.n)} view={view} base={base} extra={extra} onWhale={(w) => { setFrom(look); onLook({ w }); }} />
      ) : null}
    </Window>
  );
}

/** `sure`: whether anybody has named it is known by now. `wait`: what it held before is still being read. */
function WhaleCard({ x, view, sure, wait, onNet }: { x: Whale; view: NetView; sure: boolean; wait: boolean; onNet: (n: number) => void }) {
  const { price, amount } = usePrices(view);
  const tao = x.tao ?? 0;
  const total = totalOf(x, price);
  const all = total + tao;
  const holds = [...x.holds].sort((a, b) => b[1] * price(b[0]) - a[1] * price(a[0]));
  return (
    <>
      <Title w={x.w} view={view} sure={sure} />
      <Address w={x.w} />
      {x.tao === undefined ? null : <p className="wh-px"><strong>{amount(all)}</strong>in all</p>}
      <dl className="wh-nums">
        <div><dt>In subnets</dt><dd>{amount(total)}</dd></div>
        {SPANS.map((s) => <div key={s.key}><dt>{s.label}</dt><dd>{wait ? <i className="wh-flat">Reading</i> : <Change tao={flowOf(x, s.key, price)} amount={amount} />}</dd></div>)}
      </dl>
      <h3>What it holds</h3>
      {holds.length || tao > 0 ? null : <p className="wh-none">Nothing right now</p>}
      <ul className="wh-holds">
        {tao > 0 ? <li><div className="wh-row"><span className="wh-net"><TaoMark size={32} /><b>TAO</b></span><i>{pctOf(tao, all)}</i><strong>{amount(tao)}</strong></div></li> : null}
        {holds.map((h) => {
          const [n, now, , d7, , place] = h;
          const inside = <><Net n={n} nets={view.nets} /><i>{now > 0 ? (place > 0 && place <= 10 ? `#${place} holder` : pctOf(now * price(n), all)) : "Left"}</i><strong>{amount(now * price(n))}<em>{wait ? null : <><Change tao={d7 === null ? null : d7 * price(n)} amount={amount} none="Same" /> <small>7 days</small></>}</em></strong></>;
          return <li key={n}><button type="button" className="wh-row" onPointerDown={() => warmNet(n)} onClick={() => onNet(n)}>{inside}</button></li>;
        })}
      </ul>
    </>
  );
}

/** Whose it is, with the member's own label for it (Jesus, Dec 28, 2026: "Add the ability to label a whale wallet"). */
function Title({ w, view, sure }: { w: string; view: NetView; sure: boolean }) {
  const who = view.who[w];
  const label = useLabels()[w];
  const [edit, setEdit] = useState(false);
  const known = who?.name ?? (who && who.kind !== "whale" ? KIND_TAG[who.kind] : null);
  const about = label ? known : !known ? (sure ? "Owner not known" : null) : who?.name && who.kind !== "team" ? (who.note ?? KIND_TAG[who.kind]) : null;
  return (
    <>
      <header className="mw-top">
        <div>
          <h2>{calledAs(w, who, label).name}</h2>
          {about ? <p>{about}</p> : null}
        </div>
        <span className="lb-do">
          <button type="button" aria-expanded={edit} onClick={() => setEdit(!edit)}>{label ? "Edit label" : "Label"}</button>
          <Star w={w} name={label ?? who?.name ?? "this wallet"} />
        </span>
      </header>
      {edit ? <LabelForm w={w} onDone={() => setEdit(false)} /> : null}
    </>
  );
}

const pctOf = (part: number, all: number): string => (all <= 0 ? "" : part / all < 0.01 ? "Under 1%" : `${Math.round((part / all) * 100)}% of it`);

function Address({ w }: { w: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="wh-addr" onClick={() => { void navigator.clipboard?.writeText(w).then(() => { setDone(true); setTimeout(() => setDone(false), 1_500); }); }}>
      <span>{w}</span><b>{done ? "Copied" : "Copy"}</b>
    </button>
  );
}
