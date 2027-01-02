"use client";

import { useState, type ReactNode } from "react";
import { BAG_RANGES, type BagRange } from "@/lib/hub/bags";
import type { TapeCodes } from "@/lib/hub/tape";
import type { NetRow } from "@/lib/hub/terminal";
import { KIND_TAG, SPANS, calledAs, flowOf, shortWallet, totalOf, type SpanKey, type Whale } from "@/lib/hub/whales";
import LabelForm from "../../_member/LabelForm";
import { copied } from "../../_member/copy";
import { useLabels } from "../../_member/labels";
import Trades, { Faces, priceWords, type Face } from "../../portfolio/_components/Trades";
import { useTheirBags, wordsOf, type BagView, type Bagful } from "../../portfolio/_components/useBags";
import WorthNow, { Made } from "../../portfolio/_components/WorthNow";
import "../../portfolio/_components/worth.css";
import Logo from "../../subnets/_components/Logo";
import Named from "../../subnets/_components/Named";
import Pick from "../../subnets/_components/Pick";
import { useSpan } from "../../subnets/_components/span";
import Term from "../../subnets/_components/Term";
import { Change, Star, usePrices } from "./bits";
import Links from "./Links";
import { warmNet } from "./SubnetCard";
import { useWhale, type PortView } from "./useWhale";

/** A month back: a quarter of a busy wallet is minutes of asking the chain. */
const RANGES = BAG_RANGES.slice(0, 3).map((r) => ({ key: r.key, label: r.short }));
/** How many holdings and trades show before the button for the rest. */
const FIRST = 10;
/** A holding shows from this much (TAO), or from a hundredth of a small wallet: a big one has a hundred crumbs. */
const LEAST = 5;

type Props = { w: string; page: PortView; rows: readonly NetRow[]; /** Pasted: read from the chain whatever the lists say. */ whole?: boolean; /** The page's numbers did not come. */ off?: boolean; onNet: (n: number) => void; /** One of its linked wallets was tapped. */ onWallet: (w: string) => void };

/**
 * A whale, pulled up like a portfolio (Jesus, Dec 30, 2026: "easier to get to what the whales are holding, showcase it in an
 * easy to understand manner / pull it up like their portfolio"): what it has in subnets, what that made, each subnet it
 * holds with its share, and every trade. On whale watch beside the list, everywhere else in the window (Sheet.tsx).
 * What the page's lists know shows at once; the line and the profit come as the browser reads the wallet's past.
 */
export default function WhalePort({ w, page, rows, whole, off, onNet, onWallet }: Props) {
  const { x, view, bags, codes, sure, wait, not } = useWhale({ page, rows, w, whole });
  if (not === "typo") return <><header className="mw-top"><h2>Not a wallet</h2></header><p className="wh-none">No Bittensor wallet has this address. Please copy it again.</p></>;
  return (
    <>
      <Title w={w} view={view} sure={sure && x !== undefined} />
      <div className="wp">
        {!x ? <p className="wh-none" role="status">{not === "failed" || off ? <>The chain didn&rsquo;t answer. Please try again in a minute.</> : "Reading the chain"}</p>
          : codes ? <Read x={x} view={view} bags={bags} codes={codes} wait={wait} onNet={onNet} />
          : <Body x={x} view={view} range="30d" wait={wait} onNet={onNet} />}
        {x ? <Links w={w} view={view} onWallet={onWallet} /> : null}
      </div>
    </>
  );
}

type BodyProps = { x: Whale; view: PortView; wait: boolean; onNet: (n: number) => void };
/** With its past: read by the Portfolio's own engine, as long as this is open. */
function Read({ bags, codes, ...p }: BodyProps & { bags: BagView; codes: TapeCodes }) {
  const [range, setRange] = useSpan<BagRange>("whale", "30d", RANGES.map((r) => r.key));
  const b = useTheirBags(bags, codes, p.x.w, range, setRange);
  return <Body {...p} b={b} range={range} />;
}

function Body({ x, view, b, range, wait, onNet }: BodyProps & { b?: Bagful; range: BagRange }) {
  const [face, setFace] = useState<Face>("holds");
  const { price, usd, unit, amount } = usePrices(view);
  const { money } = wordsOf(unit, false);
  const rate = unit === "usd" ? usd! : 1;
  const about = totalOf(x, price) * rate;
  const span = SPANS.find((s) => s.key === range)?.key ?? "30d";
  const flow = flowOf(x, span, price);
  const tao = b?.tao ?? x.tao ?? 0;
  return (
    <>
      <p className="wp-in">In subnets</p>
      {b ? <WorthNow b={b} about={about} /> : <p className="pf-total">{money(about, true)}</p>}
      <dl className="wh-nums">
        <div><dt><Term label="Net added">What it has more or less of than before, at today&rsquo;s prices: bought, sold, earned or moved to another wallet.</Term></dt><dd>{wait ? <i className="wh-flat">Reading</i> : <Change tao={flow} amount={amount} none="Nothing" />}</dd></div>
        {b && !b.none ? (
          <>
            <div><dt><Term label="Open P/L">What the subnets it still holds have made or lost since it bought them, staking rewards included.</Term></dt><dd>{b.out ? <i className="wh-flat">Reading</i> : <Made m={b.open} of="subnet" seeking={b.seeking} signed={b.signed}>{b.open.by === null ? "" : `${b.open.by >= 0 ? "Up" : "Down"} ${pct(Math.abs(b.open.by))}`}</Made>}</dd></div>
            <div><dt><Term label="Closed P/L">What its sales in this range made or lost, against what those tokens had cost it.</Term></dt><dd>{b.sure ? <Made m={b.closed} of="sale" seeking={b.seeking} signed={b.signed}>{b.closed.known ? `${b.closed.known} sale${b.closed.known > 1 ? "s" : ""}` : "No sales"}</Made> : <i className="wh-flat">Reading</i>}</dd></div>
          </>
        ) : null}
        {tao >= 1 ? <div><dt>In TAO</dt><dd>{amount(tao)}</dd></div> : null}
      </dl>
      {b ? <div className="wp-bar"><Faces on={face} onPick={setFace} /><Pick label="Range" value={range} options={RANGES} onPick={b.onRange} /></div> : null}
      {b && face === "trades" ? <section className="pf-hold pf-deals" aria-label="Recent trades"><Trades b={b} first={FIRST} onCoin={(n) => () => onNet(n)} /></section>
        : <Holds x={x} view={view} b={b} rate={rate} span={span} money={money} amount={amount} price={price} onNet={onNet} />}
    </>
  );
}

const pct = (x: number): string => (x > 0 && x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);

type HoldsProps = { x: Whale; view: PortView; b?: Bagful; rate: number; span: SpanKey; money: (x: number) => string; amount: (tao: number) => string; price: (n: number) => number; onNet: (n: number) => void };
/** Every subnet it holds, the most first: its share, what it is up or down, and how much more or less of it there is than before. */
function Holds({ x, view, b, rate, span, money, amount, price, onNet }: HoldsProps) {
  const [all, setAll] = useState(false);
  const read = b && !b.out ? new Map(b.rows.filter((r) => r.n !== 0).map((r) => [r.n, r])) : null;
  const was = new Map(x.holds.map((h) => [h[0], h]));
  const i = SPANS.findIndex((s) => s.key === span) + 2;
  const list = [...new Set([...(read?.keys() ?? []), ...was.keys()])].map((n) => {
    const h = was.get(n);
    const by = h?.[i] ?? null;
    return { n, r: read?.get(n), worth: read ? (read.get(n)?.worth ?? 0) : h![1] * price(n) * rate, by: by === null ? null : by * price(n), fresh: h !== undefined && by !== null && by > 0 && by >= h[1] * 0.99, place: h?.[5] ?? 0 };
  });
  const total = list.reduce((s, h) => s + h.worth, 0);
  const least = Math.min(LEAST * rate, total / 100);
  // what it sold all of comes last
  const rows = list.filter((h) => (h.worth > 0 && h.worth >= least) || (h.by ?? 0) <= -LEAST).sort((a, c) => c.worth - a.worth || (a.by ?? 0) - (c.by ?? 0));
  if (!rows.length) return <p className="wh-none">No subnet tokens right now</p>;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <>
      <p className="wp-cols" aria-hidden="true"><span>Subnet</span><span>Share</span><span>{shown.some((h) => h.r?.entry != null) ? "Profit" : ""}</span><span>{SPANS.find((s) => s.key === span)!.label}</span><span>Worth</span></p>
      <ul className="wp-rows">
        {shown.map((h) => {
          const net = view.nets[h.n];
          const name = net?.name ?? `Subnet ${h.n}`;
          const part = total > 0 ? h.worth / total : 0;
          return (
            <li key={h.n}>
              <button type="button" data-peek={h.n} onPointerDown={() => warmNet(h.n)} onClick={() => onNet(h.n)}>
                <Logo netuid={h.n} name={name} logo={net?.logo ?? null} size={40} />
                <span className="wp-name"><Named name={name} tag={net?.tag} />{h.worth > 0 && h.place > 0 && h.place <= 10 ? <i>#{h.place} holder</i> : null}</span>
                <strong>{money(h.worth)}</strong>
                <span className="wp-part"><i><u style={{ width: `${Math.max(2, part * 100)}%` }} /></i>{h.worth > 0 ? pct(part).replace("under", "Under") : "Left"}</span>
                <span className="wp-up">{h.r?.entry != null && h.r.by !== null ? <><b className={h.r.by >= 0 ? "up" : "dn"}>{h.r.by >= 0 ? "Up" : "Down"} {pct(Math.abs(h.r.by))}</b><i>in at {priceWords(h.r.entry, b!.unit)}</i></> : null}</span>
                <span className="wp-by">{h.fresh ? <b className="up">New</b> : <More tao={h.by} amount={amount} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > shown.length ? <button type="button" className="btn-out pf-all" onClick={() => setAll(true)}>Show all {rows.length}</button> : null}
    </>
  );
}
/** "$18K more", "$4K less": whether it was bought, earned or came from another wallet, nobody said. */
function More({ tao, amount }: { tao: number | null; amount: (tao: number) => string }): ReactNode {
  if (tao === null || Math.abs(tao) < 1) return null;
  return <b className={tao > 0 ? "up" : "dn"}>{amount(tao)} {tao > 0 ? "more" : "less"}</b>;
}

/** Whose it is, with the member's own label for it (Jesus, Dec 28, 2026: "Add the ability to label a whale wallet"), and its address. */
function Title({ w, view, sure }: { w: string; view: PortView; sure: boolean }) {
  const who = view.who[w];
  const label = useLabels()[w];
  const [edit, setEdit] = useState(false);
  const known = who?.name ?? (who && who.kind !== "whale" ? KIND_TAG[who.kind] : null);
  const about = label ? known : !known ? (who?.note ?? (sure ? "Owner not known" : null)) : who?.name && who.kind !== "team" && who.kind !== "likely" ? (who.note ?? KIND_TAG[who.kind]) : null;
  const { name } = calledAs(w, who, label);
  return (
    <>
      <header className="mw-top">
        <div>
          <h2>{name}</h2>
          <p className="wp-who">
            {about ? <span>{about}</span> : null}
            {who?.kind === "likely" ? <Term label="Why likely?">Its first TAO or most of its tokens came straight from the team&rsquo;s own wallet. Nobody has confirmed whose it is.</Term> : null}
            <Address w={w} said={name === shortWallet(w)} />
          </p>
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

/** Its address, a tap copies the whole of it. `said`: it is the name above already. */
function Address({ w, said }: { w: string; said: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="wp-copy" onClick={() => void copied(w).then((ok) => { setDone(ok); if (ok) setTimeout(() => setDone(false), 1_500); })}>
      {said ? null : <span>{shortWallet(w)}</span>}<b>{done ? "Copied" : said ? "Copy address" : "Copy"}</b>
    </button>
  );
}
