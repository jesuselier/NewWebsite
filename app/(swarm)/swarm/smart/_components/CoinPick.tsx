"use client";

import { useEffect, useId, useState } from "react";
import { coinMark } from "@/lib/hub/charts/bubbles";
import { CG_SEARCH_URL, SMART_COINS, parseCoinSearch, type SmartCoin } from "@/lib/hub/smart";

/** A coin's own logo file (a WebP of ours), or the first letter of its symbol. */
export function CoinMark({ coin }: { coin: SmartCoin }) {
  const { src, letter } = coinMark(`cg:${coin.id}`, coin.sym);
  if (!src) return <span className="sm-mono" aria-hidden="true">{letter}</span>;
  // a small file with its size set: next/image would add nothing but a loader
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="sm-logo" src={src} alt="" width={32} height={32} />;
}

type Found = { for: string; coins: SmartCoin[] | null };

/**
 * "What do you hold?": eight big coins to tap, and a search over every coin CoinGecko lists, asked by the visitor's own
 * browser once typing pauses. A search that fails, or a coin it does not know, still lets the player use what they typed.
 */
export default function CoinPick({ onPick }: { onPick: (coin: SmartCoin) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found>({ for: "", coins: [] });
  const id = useId();
  const q = text.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(CG_SEARCH_URL + encodeURIComponent(q), { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
        if (!res.ok) throw new Error(String(res.status));
        setFound({ for: q, coins: parseCoinSearch(await res.json()) });
      } catch {
        if (!ctl.signal.aborted) setFound({ for: q, coins: null });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q]);
  const typed: SmartCoin = { id: "", sym: q.toUpperCase().slice(0, 12), name: q.slice(0, 40) };
  const open = q.length >= 2;
  const ready = open && found.for === q;
  const coins = ready ? (found.coins ?? []) : [];
  return (
    <>
      <ul className="sm-coins">
        {SMART_COINS.map((c) => (
          <li key={c.id}>
            <button type="button" className="sm-coin" onClick={() => onPick(c)}>
              <CoinMark coin={c} />
              <b>{c.sym}</b>
              <span>{c.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="sm-find">
        <label className="sr-only" htmlFor={id}>
          Search every coin
        </label>
        <input id={id} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search every coin" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={40} />
        {open ? (
          <ul className="sm-hits">
            {coins.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c)}>
                  <CoinMark coin={c} />
                  <b>{c.sym}</b>
                  <span>{c.name}</span>
                </button>
              </li>
            ))}
            {ready && !coins.length ? (
              <li>
                <button type="button" onClick={() => onPick(typed)}>
                  <CoinMark coin={typed} />
                  <b>{typed.sym}</b>
                  <span>Play for this one</span>
                </button>
              </li>
            ) : null}
            {ready ? null : <li className="sm-wait">Searching</li>}
          </ul>
        ) : null}
        <p className="sr-only" role="status">
          {ready ? (coins.length ? `${coins.length} coins found` : "No coin found by that name") : ""}
        </p>
      </div>
    </>
  );
}
