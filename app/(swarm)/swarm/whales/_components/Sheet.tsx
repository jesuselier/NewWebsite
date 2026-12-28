"use client";

import { useCallback, useState } from "react";
import type { NetRow } from "@/lib/hub/terminal";
import { KIND_TAG, SPANS, calledAs, flowOf, totalOf, type Whale, type WhaleView } from "@/lib/hub/whales";
import LabelForm from "../../_member/LabelForm";
import { useLabels } from "../../_member/labels";
import Window from "../../_member/Window";
import { Change, Net, Star, usePrices } from "./bits";
import { SubnetCard, TopView, warmNet } from "./SubnetCard";

/** What the window shows: a wallet, a subnet, or (both) that subnet's ten biggest wallets with the wallet lit up. */
export type Look = { w?: string; n?: number };

/**
 * The window over whale watch (Jesus, Dec 28, 2026: "For whale on each subnet I should be able to see top 10 wallets by
 * clicking on it with the whale in question being highlighted"; "if I click on an address it should show me holdings
 * quickly / If I click on the subnet it should show me the subnet quickly").
 */
export default function Sheet({ view, rows, look, base, onLook }: { view: WhaleView; rows: readonly NetRow[]; look: Look | null; base: string; onLook: (next: Look | null) => void }) {
  const [from, setFrom] = useState<Look | null>(null);
  const close = useCallback(() => {
    setFrom(null);
    onLook(null);
  }, [onLook]);
  const whale = look?.w && look.n === undefined ? (view.whales.find((x) => x.w === look.w) ?? view.movers.find((x) => x.w === look.w)) : undefined;
  return (
    <Window open={look !== null} label={whale ? "Wallet" : look?.w ? "Biggest wallets" : "Subnet"} at={`${look?.w ?? ""}${look?.n ?? ""}`} onClose={close} onBack={from ? () => { onLook(from); setFrom(null); } : undefined}>
      {whale ? (
        <WhaleCard x={whale} view={view} onNet={(n) => { setFrom(look); onLook({ w: whale.w, n }); }} />
      ) : look?.n !== undefined && look.w ? (
        <TopView key={look.n} n={look.n} mark={[look.w]} view={view} base={base} onWhale={(w) => { setFrom(look); onLook({ w }); }} />
      ) : look?.n !== undefined ? (
        <SubnetCard key={look.n} n={look.n} row={rows.find((r) => r.n === look.n)} view={view} base={base} onWhale={(w) => { setFrom(look); onLook({ w }); }} />
      ) : null}
    </Window>
  );
}

function WhaleCard({ x, view, onNet }: { x: Whale; view: WhaleView; onNet: (n: number) => void }) {
  const { price, amount } = usePrices(view);
  const total = totalOf(x, price);
  const holds = [...x.holds].sort((a, b) => b[1] * price(b[0]) - a[1] * price(a[0]));
  return (
    <>
      <Title w={x.w} view={view} />
      <Address w={x.w} />
      <dl className="wh-nums">
        <div><dt>In subnets</dt><dd>{amount(total)}</dd></div>
        {SPANS.map((s) => <div key={s.key}><dt>{s.label}</dt><dd><Change tao={flowOf(x, s.key, price)} amount={amount} /></dd></div>)}
      </dl>
      <h3>What it holds</h3>
      <ul className="wh-holds">
        {holds.map((h) => {
          const [n, now, , d7, , place] = h;
          const inside = <><Net n={n} nets={view.nets} /><i>{now > 0 ? `${place <= 10 ? `#${place} holder` : pctOf(now * price(n), total)}` : "Left"}</i><strong>{amount(now * price(n))}<em><Change tao={d7 === null ? null : d7 * price(n)} amount={amount} none="Same" /> <small>7 days</small></em></strong></>;
          return <li key={n}><button type="button" className="wh-row" onPointerDown={() => warmNet(n)} onClick={() => onNet(n)}>{inside}</button></li>;
        })}
      </ul>
    </>
  );
}

/** Whose it is, with the member's own label for it (Jesus, Dec 28, 2026: "Add the ability to label a whale wallet"). */
function Title({ w, view }: { w: string; view: WhaleView }) {
  const who = view.who[w];
  const label = useLabels()[w];
  const [edit, setEdit] = useState(false);
  const known = who?.name ?? (who && who.kind !== "whale" ? KIND_TAG[who.kind] : null);
  const about = label ? known : !known ? "Nobody has said whose this is" : who?.name && who.kind !== "team" ? (who.note ?? KIND_TAG[who.kind]) : null;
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
