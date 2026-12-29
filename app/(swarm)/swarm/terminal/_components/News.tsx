"use client";

import Image from "next/image";
import { memo, useEffect, useRef, useState } from "react";
import { since } from "@/lib/hub/activity";
import { accountUrl, faceUrl, partsOf, postUrl, type NewsView } from "@/lib/hub/news";
import { changeOf, noChange, type TermRow, type TermView } from "@/lib/hub/terminal";
import { useNow } from "../../hub/_components/clock";
import Logo from "../../subnets/_components/Logo";
import { useSubnets } from "../../whales/_components/follow";
import { warmNet } from "../../whales/_components/SubnetCard";
import { Pct } from "./bits";
import Icon from "./Icon";
import { useNows } from "./live";

type Post = NewsView["posts"][number];

/** An account's picture on X, through our own image route, so X hears nothing from a member; its subnet's logo when it has changed since. */
function Face({ pic, row, name }: { pic: string; row: TermRow | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!pic || broken) return <Logo netuid={row?.n ?? 0} name={row?.name ?? name} logo={row?.logo ?? null} size={24} />;
  return <Image className="tn-face" src={faceUrl(pic)} alt="" width={24} height={24} onError={() => setBroken(true)} />;
}

/** One post as X wants it shown: who, when, its words as they are, and the way to it on X. Under it its subnet and that one's day. */
const Row = memo(function Row({ p, who, row, by, age, fresh, one, onNet }: { p: Post; who: NewsView["who"][string]; row: TermRow | null; /** The subnet's change over the day. */ by: number | null; age: string; fresh: boolean; one: boolean; onNet: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  /** Whether its tile cuts it short: how much fits is the tile's width. */
  const [cut, setCut] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = text.current;
    if (!el || open) return;
    const seen = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 2));
    seen.observe(el);
    return () => seen.disconnect();
  }, [open]);
  const [name, handle, pic] = who;
  // cut short, its empty lines are left out too
  const words = open ? p.text : p.text.replace(/\n\s*\n/g, "\n");
  return (
    <li data-new={fresh || undefined}>
      <div className="tn-by">
        <a href={accountUrl(handle)} target="_blank" rel="noopener noreferrer"><Face pic={pic} row={row} name={name} /><span><b>{name}</b><i>@{handle}</i></span></a>
        <a className="tn-at" href={postUrl(handle, p.id)} target="_blank" rel="noopener noreferrer">
          <time dateTime={new Date(p.at).toISOString()}>{age}</time>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.3 4.7H5.5z" fill="currentColor" /></svg>
          <span className="sr-only">View on X</span>
        </a>
      </div>
      <p ref={text} className="tn-text" data-shut={!open || undefined}>{partsOf(words, p.links).map((x, i) => (typeof x === "string" ? x : <a key={i} href={x[1]} target="_blank" rel="noopener noreferrer">{x[0]}</a>))}</p>
      {(row && !one) || cut || open ? (
        <div className="tn-do">
          {row && !one ? <button type="button" className="tn-net" onPointerDown={() => warmNet(row.n)} onClick={() => onNet(row.n)}><Logo netuid={row.n} name={row.name} logo={row.logo} size={20} /><b>{row.name}</b><Pct by={by} none={noChange(row, "d1")} /></button> : <span />}
          {cut || open ? <button type="button" className="tn-more" onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button> : null}
        </div>
      ) : null}
    </li>
  );
});

/** What the teams post on X (Jesus, Dec 29, 2026), the newest on top: of every subnet, of the starred ones, or of the one on the chart. */
export default function News({ view, data, failed, n, stars, rows, onNet, onStars }: { view: TermView; data: NewsView | null; failed: boolean; n?: number; stars?: true; rows: number; onNet: (n: number) => void; onStars: () => void }) {
  const starred = useSubnets();
  const { live } = useNows(view);
  const [opened] = useState(() => Date.now());
  const [more, setMore] = useState(1);
  const now = useNow() ?? view.at;
  if (stars && !starred?.length) return <div className="tm-none-yet"><Icon of="star" size={32} /><p>Star a subnet to see its news here</p><button type="button" className="btn-out sg-all" onClick={onStars}>Add subnets</button></div>;
  if (!data?.at) return <p className="tm-note">{failed ? "The posts didn\u2019t load. Trying again." : "Reading the posts"}</p>;
  const netOf = (p: Post): number | undefined => {
    const nets = data.who[p.by]?.[3] ?? [];
    return n ? nets.find((x) => x === n) : stars ? nets.find((x) => starred!.includes(x)) : nets[0];
  };
  const all = data.posts.flatMap((p) => {
    const net = netOf(p);
    return net === undefined ? [] : [{ p, net }];
  });
  if (!all.length) return <p className="tm-note">No posts lately.</p>;
  const shown = all.slice(0, rows * more);
  return (
    <>
      <ul className="tn">
        {shown.map(({ p, net }) => {
          const row = view.rows.find((r) => r.n === net) ?? null;
          const at = row ? live(row) : null;
          return <Row key={p.id} p={p} who={data.who[p.by]} row={row} by={row && at ? changeOf(row, "d1", at, view) : null} age={since(now - p.at)} fresh={p.at > opened} one={n !== undefined} onNet={onNet} />;
        })}
      </ul>
      {shown.length < all.length ? <button type="button" className="btn-out sg-all" onClick={() => setMore(more + 1)}>Show older</button> : null}
    </>
  );
}
