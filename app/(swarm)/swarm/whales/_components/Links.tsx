"use client";

import { useEffect, useState } from "react";
import { compact, utcDate } from "@/lib/hub/format";
import { linksOf, type How, type LinkBook } from "@/lib/hub/walletLinks";
import { calledAs, totalOf } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import Term from "../../subnets/_components/Term";
import { usePrices } from "./bits";
import { useNames } from "./useLook";
import type { PortView } from "./useWhale";

/** How many show before the button for the rest. */
const FIRST = 5;
const DAY = 86_400_000;

let asked: Promise<LinkBook> | null = null;
/** What connects the big wallets, asked once a visit: the whole of it, so nobody learns which wallet was looked at. */
function useLinks(): LinkBook | null {
  const [book, setBook] = useState<LinkBook | null>(null);
  useEffect(() => {
    let on = true;
    asked ??= fetch("/swarm/api/hub/whales/links").then((r) => (r.ok ? (r.json() as Promise<LinkBook>) : Promise.reject(new Error(String(r.status)))));
    asked.then((all) => on && setBook(all), () => void (asked = null));
    return () => {
      on = false;
    };
  }, []);
  return book;
}

/**
 * The wallets this one has something to do with, and what (Jesus, Dec 31, 2026: "tried to find connections to each wallet, who
 * they're from"). Nothing when none was found.
 */
export default function Links({ w, view, onWallet }: { w: string; view: PortView; onWallet: (w: string) => void }) {
  const book = useLinks();
  const names = useNames(true);
  const labels = useLabels();
  const { price, amount } = usePrices(view);
  const [all, setAll] = useState(false);
  const links = book ? linksOf(book, w) : [];
  if (!links.length) return null;
  const known = new Map([...view.movers, ...view.whales].map((x) => [x.w, totalOf(x, price)]));
  const group = links.filter((l) => l.how[0].is === "one").map((l) => l.w);
  const worth = [w, ...group].map((x) => known.get(x));
  const rows = links.map((l) => ({ ...l, tao: known.get(l.w) ?? 0 })).sort((a, b) => +(b.how[0].is === "one") - +(a.how[0].is === "one") || b.tao - a.tao);
  const net = (n: number) => view.nets[n]?.name ?? `Subnet ${n}`;
  const say = (h: How): string => {
    if (h.is === "one") return "Buys and sells with it";
    const day = utcDate(h.day * DAY);
    if (h.is === "got") return `Sent it ${compact(h.tokens)} ${net(h.n)} tokens, ${day}`;
    if (h.is === "gave") return `Got ${compact(h.tokens)} ${net(h.n)} tokens from it, ${day}`;
    return h.is === "from" ? `Sent its first TAO, ${day}` : `Got its first TAO from it, ${day}`;
  };
  return (
    <section className="wl" aria-label="Linked wallets">
      <header>
        <h3><Term label="Linked wallets">What the chain shows: who sent a wallet its first TAO or a big share of its tokens, and which ones buy and sell the same subnets within minutes. It doesn&rsquo;t say who owns them.</Term></h3>
        {group.length && worth.every((x) => x !== undefined) ? <p><b>{amount(worth.reduce<number>((s, x) => s + x!, 0))}</b> across {group.length + 1}</p> : null}
      </header>
      <ul>
        {(all ? rows : rows.slice(0, FIRST)).map((l) => {
          const { name } = calledAs(l.w, view.who[l.w] ?? names?.[l.w], labels[l.w]);
          return (
            <li key={l.w}>
              <button type="button" onClick={() => onWallet(l.w)}>
                <span><b>{name}</b><i>{l.how.slice(0, 2).map(say).join(" · ")}</i></span>
                {l.tao >= 1 ? <strong>{amount(l.tao)}</strong> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > FIRST && !all ? <button type="button" className="btn-out pf-all" onClick={() => setAll(true)}>Show all {rows.length}</button> : null}
    </section>
  );
}
