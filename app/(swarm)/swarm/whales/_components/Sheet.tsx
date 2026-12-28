"use client";

import { useCallback, useEffect, useState } from "react";
import type { TopTen } from "@/lib/hub/subnetWallets";
import { ACT_WORDS, KIND_TAG, SPANS, actOf, flowOf, shortWallet, totalOf, type Whale, type WhaleView } from "@/lib/hub/whales";
import TopTenList from "../../_member/TopTenList";
import Window from "../../_member/Window";
import { Change, Net, Owner, Star, TaoMark, usePrices } from "./bits";

/** What the window shows: a wallet, or a subnet's ten biggest wallets with one of them lit up. */
export type Look = { w?: string; n?: number };

const got = new Map<number, Promise<TopTen>>();
/** A subnet's ten biggest wallets, from the members' own route; asked once a visit. */
function topTen(n: number): Promise<TopTen> {
  const was = got.get(n);
  if (was) return was;
  const p = fetch(`/swarm/api/hub/whales/${n}`).then((r) => (r.ok ? (r.json() as Promise<TopTen>) : Promise.reject(new Error(String(r.status)))));
  got.set(n, p);
  p.catch(() => got.delete(n));
  return p;
}

/**
 * The window over whale watch (Jesus, Dec 28, 2026: "For whale on each subnet I should be able to see top 10 wallets by
 * clicking on it with the whale in question being highlighted"). 
 */
export default function Sheet({ view, look, base, onLook }: { view: WhaleView; look: Look | null; base: string; onLook: (next: Look | null) => void }) {
  const [from, setFrom] = useState<Look | null>(null);
  const close = useCallback(() => {
    setFrom(null);
    onLook(null);
  }, [onLook]);
  const whale = look?.w && look.n === undefined ? view.whales.find((x) => x.w === look.w) : undefined;
  return (
    <Window open={look !== null} label={whale ? "Wallet" : "Biggest wallets"} at={`${look?.w ?? ""}${look?.n ?? ""}`} onClose={close} onBack={from ? () => { onLook(from); setFrom(null); } : undefined}>
      {whale ? (
        <WhaleCard x={whale} view={view} onNet={(n) => { setFrom(look); onLook({ w: whale.w, n }); }} />
      ) : look?.n !== undefined ? (
        <TopView key={look.n} n={look.n} mark={look.w ? [look.w] : []} view={view} base={base} onWhale={(w) => { setFrom(look); onLook({ w }); }} />
      ) : look?.w ? (
        <MoverCard w={look.w} view={view} />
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
        <div><dt>Worth</dt><dd>{amount(total)}</dd></div>
        {SPANS.map((s) => <div key={s.key}><dt>{s.label}</dt><dd><Change tao={flowOf(x, s.key, price)} amount={amount} /></dd></div>)}
      </dl>
      <h3>What it holds</h3>
      <ul className="wh-holds">
        {x.free >= 5 ? <li><span className="wh-row"><span className="wh-net"><TaoMark size={32} /><b>TAO, not staked</b></span><i>{pctOf(x.free, total)}</i><strong>{amount(x.free)}<em><Change tao={x.was[1] ?? null} amount={amount} none="Same" /> <small>7 days</small></em></strong></span></li> : null}
        {holds.map((h) => {
          const [n, now, , d7, , place] = h;
          const inside = <><Net n={n} nets={view.nets} /><i>{now > 0 ? `${place <= 10 ? `#${place} holder` : pctOf(now * price(n), total)}` : "Left"}</i><strong>{amount(now * price(n))}<em><Change tao={d7 === null ? null : d7 * price(n)} amount={amount} none="Same" /> <small>7 days</small></em></strong></>;
          return <li key={n}>{n === 0 ? <span className="wh-row">{inside}</span> : <button type="button" className="wh-row" onClick={() => onNet(n)}>{inside}</button>}</li>;
        })}
      </ul>
    </>
  );
}

/** A wallet that made a move and is not among the hundred: what it did. */
function MoverCard({ w, view }: { w: string; view: WhaleView }) {
  const { price, amount } = usePrices(view);
  const did = SPANS.flatMap((s) => (view.moves[s.key] ?? []).filter((m) => m[0] === w).map((m) => ({ m, days: s.label })));
  return (
    <>
      <Title w={w} view={view} />
      <Address w={w} />
      <h3>What it did</h3>
      <ul className="wh-holds">
        {did.map(({ m, days }) => (
          <li key={`${days}${m[1]}`}><span className="wh-row"><Net n={m[1]} nets={view.nets} /><i>{ACT_WORDS[actOf(m)]}, past {days}</i><strong>{amount(m[2] * price(m[1]))}</strong></span></li>
        ))}
      </ul>
    </>
  );
}

function Title({ w, view }: { w: string; view: WhaleView }) {
  const who = view.who[w];
  return (
    <header className="mw-top">
      <div>
        <h2>{who?.name ?? (who && who.kind !== "whale" ? KIND_TAG[who.kind] : shortWallet(w))}</h2>
        {!who || who.kind === "whale" ? <p>Nobody has said whose this is</p> : who.name && who.kind !== "team" ? <p>{KIND_TAG[who.kind]}</p> : null}
      </div>
      <Star w={w} name={who?.name ?? "this wallet"} />
    </header>
  );
}

const pctOf = (part: number, all: number): string => (all <= 0 ? "" : part / all < 0.01 ? "Under 1%" : `${Math.round((part / all) * 100)}% of it`);

function TopView({ n, mark, view, base, onWhale }: { n: number; mark: string[]; view: WhaleView; base: string; onWhale: (w: string) => void }) {
  const [top, setTop] = useState<TopTen | "wait" | "failed">("wait");
  const { price, amount } = usePrices(view);
  useEffect(() => {
    let on = true;
    topTen(n).then((t) => on && setTop(t), () => on && setTop("failed"));
    return () => {
      on = false;
    };
  }, [n]);
  const net = view.nets[n];
  const known = new Set(view.whales.map((x) => x.w));
  // a marked wallet outside the ten gets a line of its own, with its place when that is known
  const rows = typeof top === "object" ? top.rows : [];
  const out = rows.length ? mark.filter((w) => !rows.some((r) => r.w === w)) : [];
  return (
    <>
      <header className="mw-top">
        <Net n={n} nets={view.nets} size={48} />
        {net ? <a className="btn-out" href={`${base}/${net.slug}`}>Open page</a> : null}
      </header>
      <h3>The 10 biggest wallets</h3>
      {top === "wait" ? <p className="wh-none">Reading the chain</p> : top === "failed" ? <p className="wh-none">The chain didn&rsquo;t answer. Please try again in a minute.</p> : (
        <>
          <TopTenList rows={rows} mark={mark} value={(tokens) => amount(tokens * price(n))} onWallet={(w) => known.has(w)} onPick={onWhale} />
          {out.map((w) => {
            const h = view.whales.find((x) => x.w === w)?.holds.find((x) => x[0] === n);
            return (
              <div key={w} className="tt-out">
                <span>{h ? `#${h[5]}` : ""}</span>
                <Owner w={w} who={view.who[w]} />
                <strong>{h ? amount(h[1] * price(n)) : "Not in the top 10"}</strong>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

function Address({ w }: { w: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="wh-addr" onClick={() => { void navigator.clipboard?.writeText(w).then(() => { setDone(true); setTimeout(() => setDone(false), 1_500); }); }}>
      <span>{w}</span><b>{done ? "Copied" : "Copy"}</b>
    </button>
  );
}
