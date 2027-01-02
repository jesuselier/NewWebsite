"use client";

import Image from "next/image";
import { memo, useMemo, useState } from "react";
import { inRuns, orders, since, type Act } from "@/lib/hub/activity";
import { MAJOR_USD } from "@/lib/hub/locks";
import { accountUrl, faceUrl, partsOf, postUrl, type NewsView, type Talk } from "@/lib/hub/news";
import { rawOfAddress } from "@/lib/hub/tape";
import { changeOf, noChange, type TermRow, type TermView } from "@/lib/hub/terminal";
import { BIG_TAO, tradeOf } from "@/lib/hub/tradeBook";
import type { NewNet } from "@/lib/hub/trendPage";
import { whaleBar, type WhaleView } from "@/lib/hub/whales";
import { useNow } from "../../hub/_components/clock";
import { useCut } from "../../subnets/_components/cut";
import { DISCORD_MARK } from "../../subnets/_components/LinkIcons";
import Logo from "../../subnets/_components/Logo";
import { DiscordSwitch, useDiscord } from "../../_member/DiscordNews";
import Pick from "../../subnets/_components/Pick";
import { TaoMark, usePrices } from "../../whales/_components/bits";
import { useFollowed, useSubnets } from "../../whales/_components/follow";
import { useNames } from "../../whales/_components/names";
import { warmNet } from "../../whales/_components/SubnetCard";
import { useTape } from "../../whales/_components/tapeStore";
import { Pct } from "./bits";
import { ActRow } from "./Feed";
import Icon from "./Icon";
import { useNows } from "./live";

type Post = NewsView["posts"][number];
type Lock = Extract<Act, { is: "lock" }>;

export const More = ({ open, onTap }: { open: boolean; onTap: () => void }) => <button type="button" className="tn-more" onClick={onTap}>{open ? "Show less" : "Show more"}</button>;

/** An account's picture on X, through our own image route, so X hears nothing from a member; its subnet's logo, or Bittensor's, when it has changed since. */
function Face({ pic, row }: { pic: string; row: TermRow | null }) {
  const [broken, setBroken] = useState(false);
  if (!pic || broken) return row ? <Logo netuid={row.n} name={row.name} logo={row.logo} size={24} /> : <TaoMark size={24} />;
  return <Image className="tn-face" src={faceUrl(pic)} alt="" width={24} height={24} onError={() => setBroken(true)} />;
}

/** The way from a post to its subnet's chart, or to TAO's: its name and its day. */
export const NetGo = ({ row, by, onGo }: { row: TermRow | null; /** Its change over the day; left out where it is not known. */ by?: number | null; onGo: () => void }) => (
  <button type="button" className="tn-net" data-peek={row?.n} onPointerDown={() => row && warmNet(row.n)} onClick={onGo}>{row ? <Logo netuid={row.n} name={row.name} logo={row.logo} size={20} /> : <TaoMark size={20} />}<b>{row?.name ?? "TAO"}</b>{by === undefined ? null : <Pct by={by} none={row ? noChange(row, "d1") : ""} />}</button>
);

/** One post as X wants it shown: who, when, its words as they are, and the way to it on X. Under it its subnet and that one's day. */
const Row = memo(function Row({ p, who, row, by, age, fresh, one, onNet }: { p: Post; who: NewsView["who"][string]; row: TermRow | null; /** The subnet's change over the day. */ by: number | null; age: string; fresh: boolean; one: boolean; onNet: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const [text, cut] = useCut(open);
  const [name, handle, pic] = who;
  // cut short, its empty lines are left out too
  const words = open ? p.text : p.text.replace(/\n\s*\n/g, "\n");
  return (
    <li data-new={fresh || undefined}>
      <div className="tn-by">
        <a href={accountUrl(handle)} target="_blank" rel="noopener noreferrer"><Face pic={pic} row={row} /><span><b>{name}</b><i>@{handle}</i></span></a>
        <a className="tn-at" href={postUrl(handle, p.id)} target="_blank" rel="noopener noreferrer">
          <time dateTime={new Date(p.at).toISOString()}>{age}</time>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.3 4.7H5.5z" fill="currentColor" /></svg>
          <span className="sr-only">View on X</span>
        </a>
      </div>
      <p ref={text} className="tn-text" data-shut={!open || undefined}>{partsOf(words, p.links).map((x, i) => (typeof x === "string" ? x : <a key={i} href={x[1]} target="_blank" rel="noopener noreferrer">{x[0]}</a>))}</p>
      {(row && !one) || cut || open ? (
        <div className="tn-do">
          {row && !one ? <NetGo row={row} by={by} onGo={() => onNet(row.n)} /> : <span />}
          {cut || open ? <More open={open} onTap={() => setOpen(!open)} /> : null}
        </div>
      ) : null}
    </li>
  );
});

/** Longer than this a first line is no title. */
const TITLE = 90;
/** What Bittensor announced on its Discord, or a subnet's team wrote there (`row`): its first line, then the rest. */
const TalkRow = memo(function TalkRow({ t, age, fresh, row, by = null, onNet }: { t: Talk; age: string; fresh: boolean; row?: TermRow; /** The subnet's change over the day. */ by?: number | null; /** Left out where the subnet is open already. */ onNet?: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const [text, cut] = useCut(open);
  const [head, ...rest] = t.text.split("\n");
  const title = !row || (rest.length > 0 && head.length <= TITLE);
  const who = row ? <><Logo netuid={row.n} name={row.name} logo={row.logo} size={24} /><span><b>{row.name}</b><Pct by={by} none={noChange(row, "d1")} /></span></> : null;
  return (
    <li data-new={fresh || undefined}>
      <div className="tn-by">
        {!row ? <span><TaoMark size={24} /><span><b>Bittensor</b><i>Announcement</i></span></span> : onNet ? <button type="button" data-peek={row.n} onPointerDown={() => warmNet(row.n)} onClick={() => onNet(row.n)}>{who}</button> : <span>{who}</span>}
        <a className="tn-at" href={t.url} target="_blank" rel="noopener noreferrer">
          <time dateTime={new Date(t.at).toISOString()}>{age}</time>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={DISCORD_MARK} fill="currentColor" /></svg>
          <span className="sr-only">View on Discord</span>
        </a>
      </div>
      <p ref={text} className="tn-text" data-shut={!open || undefined}>{title ? <b>{head}</b> : head}{rest.length ? `\n${rest.join("\n")}` : ""}</p>
      {cut || open ? <div className="tn-do"><span /><More open={open} onTap={() => setOpen(!open)} /></div> : null}
    </li>
  );
});

const SHOW = [
  { key: "all", label: "All" },
  { key: "posts", label: "Posts" },
  { key: "trades", label: "Trades" },
] as const;
type Show = (typeof SHOW)[number]["key"];
/** A trade is news from this much, in dollars; a team's own, or a starred wallet's, from the least our server keeps. On a big
    subnet it takes more (whales.ts whaleBar), only a starred wallet's does not. */
const BIG_USD = 20_000;
/** A subnet is new for this long, and a lock is news. */
const NEW_MS = 7 * 86_400_000;
const NONE: readonly NewNet[] = [];

type Item = { key: string; at: number } & ({ p: Post; net: number } | { t: Talk } | { a: Act });

/**
 * The news in one list, the newest on top (Jesus, Dec 29, 2026: "a consistent news feed of x news onto the terminal", then
 * "I'd much rather a news flow than watchlist"): what the teams post on X, what Bittensor announces, what the
 * teams write on its Discord (both only for a member who turned Discord on), the big trades, the major locks (locks.ts) and the new subnets. Of every subnet, of the starred ones, or of the one on the chart.
 */
export default function News({ view, whales, fresh = NONE, data, failed, n, stars, posts, rows, onNet, onStars }: { view: TermView; whales: WhaleView; /** The subnets registered last. */ fresh?: readonly NewNet[]; data: NewsView | null; failed: boolean; n?: number; stars?: true; /** The posts first: the screen has the trades already. */ posts: boolean; rows: number; onNet: (n: number) => void; onStars: () => void }) {
  const starred = useSubnets();
  const wallets = useFollowed();
  const { live } = useNows(view);
  const { usd, amount } = usePrices(whales);
  const name = useNames(whales);
  const tape = useTape(whales.codes);
  const [opened] = useState(() => Date.now());
  const [show, setShow] = useState<Show>(posts ? "posts" : "all");
  const discord = useDiscord();
  const [more, setMore] = useState(1);
  const now = Math.max(tape.at ?? 0, useNow() ?? view.at);
  const teams = useMemo(() => new Set(Object.entries(whales.who).flatMap(([w, x]) => (x.kind === "team" ? [rawOfAddress(w)] : []))), [whales.who]);
  const big = data?.big;
  const desk = whales.locks?.fresh;
  // the page's own list and what was heard since, each lock once
  const locks = useMemo(() => {
    const min = MAJOR_USD / (usd ?? 200);
    const had = (desk ?? []).map(([block, at, n, w, , tao]): Lock => ({ is: "lock", key: `l${block} ${n} ${rawOfAddress(w)}`, at: at * 1_000, n, tao, w: rawOfAddress(w) }));
    // one made in several goes is one in the list, at the time of the last
    const told = new Map([...had].reverse().map((x) => [`${x.n} ${x.w}`, x.at]));
    const heard = tape.locks.map(({ block, ts, n, w, tokens }): Lock => ({ is: "lock", key: `l${block} ${n} ${w}`, at: ts, n, tao: tokens * (whales.price[n] ?? 0), w }));
    return [...heard.filter((x) => x.tao >= min && x.at > (told.get(`${x.n} ${x.w}`) ?? 0) + 60_000), ...had];
  }, [desk, tape.locks, whales.price, usd]);
  const acts = useMemo(() => {
    const heard = new Set(tape.trades.map((t) => t.id));
    const all = [...tape.trades, ...(big ?? []).map(([net, ...t]) => tradeOf(t, net)).filter((t) => !heard.has(t.id))].sort((a, b) => b.ts - a.ts);
    const min = BIG_USD / (usd ?? 200);
    const followed = new Set(wallets.map(rawOfAddress));
    const bar = new Map(view.rows.map((r) => [r.n, whaleBar(r.pool)]));
    // the bar is for all a wallet did in one go: one that sells 3,000 TAO in tens is as big as one that does it at once
    return inRuns(orders(all).filter((o) => o.tao >= min || (o.tao >= BIG_TAO && (teams.has(o.w) || followed.has(o.w)))))
      .filter((o) => followed.has(o.w) || o.tao >= (bar.get(o.n) ?? 0));
  }, [tape.trades, big, usd, teams, wallets, view.rows]);
  if (stars && !starred?.length) return <div className="tm-none-yet"><Icon of="star" size={32} /><p>Star a subnet to see its news here</p><button type="button" className="btn-out sg-all" onClick={onStars}>Add subnets</button></div>;

  const mine = (net: number) => (n ? net === n : stars ? starred!.includes(net) : true);
  const items: Item[] = [];
  if (show !== "trades") {
    for (const p of data?.posts ?? []) {
      const net = data!.who[p.by]?.[3].find(mine);
      if (net !== undefined) items.push({ key: p.id, at: p.at, p, net });
    }
    // Bittensor's own are about no one subnet
    if (discord) for (const t of data?.talks ?? []) if (t.n ? mine(t.n) && view.rows.some((r) => r.n === t.n) : !n && !stars) items.push({ key: `d${t.id}`, at: t.at, t });
  }
  if (show !== "posts") for (const a of acts) if (mine(a.n)) items.push({ key: a.key, at: a.at, a });
  if (show === "all") for (const f of fresh) if (now - f.at < NEW_MS && mine(f.n)) items.push({ key: `n${f.n}`, at: f.at, a: { is: "new", key: `n${f.n}`, at: f.at, n: f.n } });
  if (show === "all") for (const x of locks) if (now - x.at < NEW_MS && mine(x.n)) items.push({ key: x.key, at: x.at, a: x });
  // the new subnets alone are not the news: until it is here, the list says so
  if (!data && show !== "trades") items.length = 0;
  items.sort((a, b) => b.at - a.at);
  const shown = items.slice(0, rows * more);
  return (
    <>
      <div className="wh-bar"><Pick label="What to show" value={show} options={SHOW} onPick={setShow} />{show === "trades" ? null : <DiscordSwitch />}</div>
      {shown.length ? (
        <ul className="tm-feed tn">
          {shown.map((x) => {
            if ("a" in x) return <ActRow key={x.key} a={x.a} view={whales} name={name} amount={amount} now={now} fresh={x.at > opened} onNet={onNet} />;
            const net = "t" in x ? x.t.n : x.net;
            const row = view.rows.find((r) => r.n === net) ?? null;
            const at = row ? live(row) : null;
            if ("t" in x) return <TalkRow key={x.key} t={x.t} age={since(now - x.at)} fresh={x.at > opened} row={row ?? undefined} by={row && at ? changeOf(row, "d1", at, view) : null} onNet={n === undefined ? onNet : undefined} />;
            return <Row key={x.key} p={x.p} who={data!.who[x.p.by]} row={row} by={row && at ? changeOf(row, "d1", at, view) : null} age={since(now - x.at)} fresh={x.at > opened} one={n !== undefined} onNet={onNet} />;
          })}
        </ul>
      ) : <p className="tm-note">{data ? (show === "posts" ? "No posts yet." : "Nothing in the past day.") : failed ? "The news didn\u2019t load. Trying again." : "Reading the news"}</p>}
      {shown.length < items.length ? <button type="button" className="btn-out sg-all" onClick={() => setMore(more + 1)}>Show older</button> : null}
    </>
  );
}
