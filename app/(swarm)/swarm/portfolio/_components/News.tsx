"use client";

import { useEffect, useMemo, useState } from "react";
import { since } from "@/lib/hub/activity";
import type { News as Item } from "@/lib/hub/bags";
import type { TermRow } from "@/lib/hub/terminal";
import { calledAs, type WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { Mark, Pct } from "../../terminal/_components/bits";
import { warmNet } from "../../whales/_components/SubnetCard";
import { putSeen, useSeen } from "./store";

const FIRST = 5;

/** What happened to what they hold, the newest first; a dot on what they have not seen yet (Jesus, Dec 28, 2026: "With alerts on if things have happened to their bags, major moves"). */
export default function News({ news, rows, view, now, amount, onLook, bare }: { /** The list alone, all of it: a tile has its own name and scrolls. */ bare?: boolean; news: readonly Item[]; rows: readonly TermRow[]; view: WhaleView; now: number; amount: (usd: number) => string; onLook: (look: { n?: number; w?: string }) => void }) {
  const seen = useSeen();
  // as it was when the page opened: a dot stays for the whole visit
  const [before] = useState(() => new Set(seen ?? []));
  const [all, setAll] = useState(false);
  const labels = useLabels();
  const keys = useMemo(() => news.map((x) => x.key).join(), [news]);
  useEffect(() => {
    if (!keys) return;
    const t = setTimeout(() => {
      const now = keys.split(",");
      const was = seen ?? [];
      if (now.some((k) => !was.includes(k))) putSeen([...was.filter((k) => !now.includes(k)), ...now]);
    }, 3_000);
    return () => clearTimeout(t);
  }, [keys, seen]);
  const fresh = news.filter((x) => !before.has(x.key)).length;
  const shown = all || bare ? news : news.slice(0, FIRST);
  const list = news.length ? (
    <ul className="tm-rows tm-feed">
      {shown.map((x) => {
        const row = rows.find((r) => r.n === x.n) ?? null;
        const by = x.is === "whale" ? calledAs(x.w, view.who[x.w], labels[x.w]).name : "";
        const what = x.is === "hour" ? `${x.by > 0 ? "Up" : "Down"} over 5% in an hour` : x.is === "day" ? (x.by > 0 ? "Big day up" : "Big day down") : x.is === "whale" ? `${by} ${x.team ? (x.usd > 0 ? "added" : "moved out") : x.usd > 0 ? "bought" : "sold"}` : "Could be removed from Bittensor";
        const inside = (
          <>
            <Mark row={row} size={32} />
            <span className="tm-what"><b>{row?.name ?? "TAO"}</b><i>{what}</i></span>
            <span className="tm-by">{x.is === "whale" ? <b className={x.usd > 0 ? "up" : "dn"}>{amount(Math.abs(x.usd))}</b> : x.is === "risk" ? <b className="dn">High risk</b> : <Pct by={x.by} />}<i>{x.is === "hour" ? since(now - x.at) : x.is === "risk" ? "Now" : "Past 24h"}</i></span>
          </>
        );
        return <li key={x.key} data-new={!before.has(x.key) || undefined}>{x.n ? <button type="button" data-peek={x.n} onPointerDown={() => warmNet(x.n)} onClick={() => onLook(x.is === "whale" ? { n: x.n, w: x.w } : { n: x.n })}>{inside}</button> : <div>{inside}</div>}</li>;
      })}
    </ul>
  ) : <p className="wh-none">All quiet. Big moves in what you hold show up here.</p>;
  if (bare) return <div className="pf-news">{list}</div>;
  return (
    <section className="wh-card pf-news" aria-labelledby="pf-news-t">
      <header><h2 id="pf-news-t">Alerts</h2>{fresh ? <b>{fresh} new</b> : null}</header>
      {list}
      {news.length > FIRST ? <button type="button" className="btn-out pf-all" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${news.length}`}</button> : null}
    </section>
  );
}
