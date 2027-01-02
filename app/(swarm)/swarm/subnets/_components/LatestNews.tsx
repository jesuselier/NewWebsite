"use client";

import { useState } from "react";
import { since } from "@/lib/hub/activity";
import { netNewsUrl } from "@/lib/hub/deskAsk";
import type { LockLine } from "@/lib/hub/locks";
import { accountUrl, pageNews, partsOf, postUrl, type NetNews } from "@/lib/hub/news";
import { monthDay } from "@/lib/hub/subnetView";
import { useNow } from "../../hub/_components/clock";
import { DiscordSwitch, useDiscord } from "../../_member/DiscordNews";
import { useAnswer } from "../../terminal/_components/answer";
import { useCut } from "./cut";
import { DISCORD_MARK } from "./LinkIcons";
import { useHas } from "./NetRooms";

const every = (): number => 60_000;
const X = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.3 4.7H5.5z" fill="currentColor" /></svg>;
const DISCORD = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={DISCORD_MARK} fill="currentColor" /></svg>;

type PostOf = ReturnType<typeof pageNews>[number];
function Post({ p, handle, now }: { p: PostOf; handle: string; now: number | null }) {
  const [open, setOpen] = useState(false);
  const [text, cut] = useCut(open);
  const words = open ? p.text : p.text.replace(/\n\s*\n/g, "\n");
  const talk = "url" in p;
  return (
    <li>
      <a className="nn-at" href={talk ? p.url : postUrl(handle, p.id)} target="_blank" rel="noopener noreferrer">
        <time dateTime={new Date(p.at).toISOString()}>{age(p.at, now)}</time>
        {talk ? DISCORD : X}
        <span className="sr-only">{talk ? "View on Discord" : "View on X"}</span>
      </a>
      <div>
        <p ref={text} data-shut={!open || undefined}>{(talk ? [words] : partsOf(words, p.links)).map((x, i) => (typeof x === "string" ? x : <a key={i} href={x[1]} target="_blank" rel="noopener noreferrer">{x[0]}</a>))}</p>
        {cut || open ? <button type="button" onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button> : null}
      </div>
    </li>
  );
}

const LOCK = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor" /></svg>;
const age = (at: number, now: number | null): string => (now === null ? monthDay(at) : since(now - at));

/** What the subnet's own team posted last (Jesus, Dec 30, 2026: "the latest news for each subnet should be on its subnet
    page"), on X, and on Discord for a member who turned that on: the page comes with the posts it knew when it was made, and one that goes up while it is
    open comes in by itself. The major locks of its token stand between them (locks.ts). */
export default function LatestNews({ n, first, locks }: { n: number; first: NetNews | null; locks: readonly LockLine[] }) {
  const { data } = useAnswer<NetNews>(netNewsUrl(n), true, every);
  const now = useNow();
  const news = data ?? first;
  const discord = useDiscord();
  const shown = [...(news ? pageNews(discord ? news : { ...news, talks: [] }) : []), ...locks].sort((a, b) => b.at - a.at);
  // all of it on Discord: the switch that shows it still stands there
  const talks = !!news?.talks?.length;
  useHas("news", talks || shown.length > 0);
  if (!talks && !shown.length) return null;
  return (
    <section className="nn" data-room="news" aria-labelledby="nn-h">
      <header>
        <h2 id="nn-h">Latest news</h2>
        {news?.handle ? <a href={accountUrl(news.handle)} target="_blank" rel="noopener noreferrer">@{news.handle}</a> : null}
        {talks ? <DiscordSwitch /> : null}
      </header>
      {shown.length ? <ol>
        {shown.map((p) => (p.id.startsWith("l") ? (
          <li key={p.id}><span className="nn-at"><time dateTime={new Date(p.at).toISOString()}>{age(p.at, now)}</time>{LOCK}</span><p>{p.text}</p></li>
        ) : <Post key={p.id} p={p as PostOf} handle={news!.handle} now={now} />))}
      </ol> : null}
    </section>
  );
}
