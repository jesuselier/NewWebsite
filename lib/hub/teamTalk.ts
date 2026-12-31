// What the subnets' teams write in their channels on Bittensor's Discord, for the news (Jesus, Dec 30, 2026: "add bittensor
// discord webhook to your site"; Dec 29: "We need news flow"). It comes from Ditto (subnet 118), which reads those channels
// and passes on what their owners write (sources-talk.ts). Only what is news is kept: no replies ("leave replies out"), no
// chat, nothing that is in the news from X already, and nobody's name: a post is its subnet's. Pure.
import { BadData, snowflakeTime, talkUrl } from "./discord.ts";
import { blocksLines, parseBlocks } from "./discordText.ts";
import type { NewsPost, Talk } from "./news.ts";

/** A message: its number on Discord, its subnet, its channel, when, and its words. `x`: the posts on X it links to. */
export type TeamPost = { id: string; n: number; ch: string; at: number; text: string; x?: string[] };

const DAY = 86_400_000;
/** As with X: a week of them, and a quiet team's last three for a month. */
const WEEK_MS = 7 * DAY;
const MONTH_MS = 30 * DAY;
const LAST = 3;
export const KEEP_MOST = 400;
/** What a browser gets of them, and what a subnet's page does. */
export const SHOW_MOST = 100;
const NET_MOST = 3;
/** A longer one ends with "…" here, and is whole on Discord. */
const TEXT_MOST = 2_000;
/** Letters and numbers: fewer is chat ("gm", "fixed, thanks"), unless there is a link to go to. */
export const LEAST = 60;
export const LEAST_LINKED = 15;

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null);
const list = (x: unknown): Obj[] => (Array.isArray(x) ? x.flatMap((y): Obj[] => { const o = obj(y); return o ? [o] : []; }) : []);
const ID = /^\d{5,22}$/;

const LINK = /https?:\/\/[^\s<>()]+/g;
const ON_X = /^https?:\/\/(?:\w+\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/\w{1,20}\/status\/(\d{5,25})/i;
/** Links that say nothing by themselves: another message, a moving picture. */
const IDLE = /^https?:\/\/(?:[\w-]+\.)*(?:discord\.com|discordapp\.com|discord\.gg|tenor\.com|giphy\.com)(?:[/:?#]|$)/i;
/** Who was called is no news. */
const calls = (s: string): string => s.replace(/(^|[^\w@])@(?:everyone|here|role)(?!\w)[ \t]*[,:]?[ \t]*/g, "$1");
const said = (s: string): string => s.replace(LINK, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

function shorter(s: string): string {
  if (s.length <= TEXT_MOST) return s;
  const cut = s.slice(0, TEXT_MOST);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), TEXT_MOST - 100)).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}\u2026`;
}

/** One message as news; null: it is none. */
export function teamPostOf(m: Obj, n: number, channel: string, now: number): TeamPost | null {
  const id = typeof m.id === "string" ? m.id : "";
  const at = ID.test(id) ? snowflakeTime(id) : null;
  const ch = typeof m.channel_id === "string" && ID.test(m.channel_id) ? m.channel_id : channel;
  if (at === null || at > now + 60_000 || !ID.test(ch) || typeof m.content !== "string") return null;
  if (m.reply_to || m.reply_to_message || m.thread_id) return null;
  const links = m.content.match(LINK) ?? [];
  const x = links.flatMap((u) => ON_X.exec(u)?.[1] ?? []);
  const goes = links.some((u) => !ON_X.test(u) && !IDLE.test(u));
  const text = calls(blocksLines(parseBlocks(m.content))).split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  if (said(text).length < (goes ? LEAST_LINKED : LEAST)) return null;
  return { id, n, ch, at, text: shorter(text), ...(x.length ? { x: [...new Set(x)] } : {}) };
}

const netOf = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x > 0 && x < 10_000 ? x : null);

/** What Ditto sends when something was written: `ids` are all of its messages, `posts` the ones that are news. `gap`: it
 * missed some before these. Null: only a try, or a channel that is no subnet's. Throws when it is neither. */
export function readBatch(json: unknown, now: number): { n: number; gap: boolean; ids: string[]; posts: TeamPost[] } | null {
  const o = obj(json);
  if (o?.event === "bittensor.discord.test") return null;
  const data = obj(o?.data);
  if (o?.event !== "bittensor.discord.message.batch" || !data) throw new BadData("ditto: not a message of theirs");
  const n = netOf(data.netuid);
  if (n === null) return null;
  const all = list(data.messages);
  const ch = typeof data.channel_id === "string" ? data.channel_id : "";
  return { n, gap: data.has_gap === true, ids: idsOf(all), posts: all.flatMap((m) => teamPostOf(m, n, ch, now) ?? []) };
}
const idsOf = (all: Obj[]): string[] => all.flatMap((m) => (typeof m.id === "string" && ID.test(m.id) ? [m.id] : []));

/** A subnet's channel as Ditto reads it when asked. */
export function readPage(json: unknown, n: number, now: number): { ids: string[]; posts: TeamPost[] } {
  const o = obj(json);
  if (!o || (o.messages !== null && o.messages !== undefined && !Array.isArray(o.messages))) throw new BadData("ditto: not a page of messages");
  const all = list(o.messages);
  const ch = typeof o.channel_id === "string" ? o.channel_id : "";
  return { ids: idsOf(all), posts: all.flatMap((m) => teamPostOf(m, n, ch, now) ?? []) };
}

/** Who wrote on a page of a channel in the past week, by their number on Discord, bots left out: to be counted, and not to be
 * kept. `before`: its oldest message, when the page is full and the week goes on past it. */
export function readWriters(json: unknown, now: number, full: number): { ids: string[]; before: string | null } {
  const o = obj(json);
  if (!o || (o.messages !== null && o.messages !== undefined && !Array.isArray(o.messages))) throw new BadData("ditto: not a page of messages");
  const all = list(o.messages).flatMap((m) => {
    const at = typeof m.id === "string" && ID.test(m.id) ? snowflakeTime(m.id) : null;
    return at === null || at > now + 60_000 ? [] : [{ id: m.id as string, at, by: obj(m.author) }];
  });
  const ids = all.flatMap(({ at, by }) => (now - at < WEEK_MS && by && by.bot !== true && typeof by.id === "string" && ID.test(by.id) ? [by.id] : []));
  const oldest = all.reduce<(typeof all)[number] | null>((a, b) => (a && a.at <= b.at ? a : b), null);
  return { ids: [...new Set(ids)], before: oldest && all.length >= full * 0.9 && now - oldest.at < WEEK_MS ? oldest.id : null };
}

/** The subnets that have a channel there. */
export function readNets(json: unknown): number[] {
  const o = obj(json);
  if (!o || !Array.isArray(o.channels)) throw new BadData("ditto: not a list of channels");
  return [...new Set(list(o.channels).flatMap((c) => netOf(c.netuid) ?? []))].sort((a, b) => a - b);
}

/** Of what is kept of this subnet, what its channel no longer has: as far back as the page goes, one that isn't on it was
 * deleted there, or changed into something that is no news. A page without a message says nothing. */
export function goneFrom(kept: readonly TeamPost[], n: number, page: { ids: readonly string[]; posts: readonly TeamPost[] }): string[] {
  if (!page.ids.length) return [];
  const oldest = page.ids.map(BigInt).reduce((a, b) => (a < b ? a : b));
  const there = new Set(page.posts.map((p) => p.id));
  return kept.filter((p) => p.n === n && BigInt(p.id) >= oldest && !there.has(p.id)).map((p) => p.id);
}

/** The ones that stay, the newest first, each once (the later of two is the newer copy). */
export function keepTalk(posts: readonly TeamPost[], now: number): TeamPost[] {
  const seen = new Map<number, number>();
  return [...new Map(posts.map((p) => [p.id, p])).values()]
    .sort((a, b) => b.at - a.at)
    .filter((p) => {
      const nth = (seen.get(p.n) ?? 0) + 1;
      seen.set(p.n, nth);
      return now - p.at < WEEK_MS || (nth <= LAST && now - p.at < MONTH_MS);
    })
    .slice(0, KEEP_MOST);
}

/** How much of two posts has to be the same for them to be one. */
const SAME = 60;
/** What the news shows: not what its team said on X too, whether it is linked or said in the same words, nor the same twice. */
export function talksOf(posts: readonly TeamPost[], onX: readonly Pick<NewsPost, "id" | "text">[], now: number): Talk[] {
  const ids = new Set(onX.map((p) => p.id));
  const told = new Set(onX.map((p) => said(p.text).slice(0, SAME)).filter((s) => s.length === SAME));
  return keepTalk(posts, now)
    .filter((p) => {
      if (p.x?.some((id) => ids.has(id))) return false;
      const words = said(p.text).slice(0, SAME);
      if (words.length < SAME) return true;
      if (told.has(words)) return false;
      told.add(words);
      return true;
    })
    .map((p) => ({ id: p.id, at: p.at, text: p.text, url: talkUrl(p.ch, p.id), n: p.n }));
}
export const netTalks = (talks: readonly Talk[], n: number): Talk[] => talks.filter((t) => t.n === n).slice(0, NET_MOST);
