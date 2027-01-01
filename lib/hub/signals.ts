// The signals posted in the Swarm Discord, for the Terminal's Signals tile (Jesus, Dec 30, 2026: "there should be a spot
// there where they can get alerts from my signals tab on discord automatically sent there once I publish them" / "it should
// publish bittensor feed too there", which News does since Jan 1, 2027: "Bittensor announcement went onto signals tab" /
// "Should be on news"). The bot that reads #bittensor-feed (discord.ts) reads his channel too: everything
// posted in it shows, the newest on top, and what is changed or deleted there is changed or gone here. So is the
// second trader's channel, Shizzy's (Jesus, the same day). Members only. Pure; the reading is in sources-signals.ts.
import { BadData, announcementOf, channelName, namesFrom, snowflakeTime, userName } from "./discord.ts";
import { blocksLines, parseBlocks } from "./discordText.ts";
import type { Talk } from "./news.ts";

/** Whose channels they are: a person's post in one is the trader's own, whatever Discord calls them. */
export const TRADERS = ["Jesus Martinez", "Shizzy"] as const;
/** Their channels, by the link Discord's own Copy Link gives (discord.com/channels/server/channel). */
export const SIGNAL_LINKS: readonly string[] = ["https://discord.com/channels/1569540853716877322/1574455603969925120", "https://discord.com/channels/1569540853716877322/1574248293968384070"];
/** Its number, out of that link. */
export const channelOf = (link: string | null): string | null => /^https:\/\/discord\.com\/channels\/\d{5,22}\/(\d{5,22})$/.exec(link ?? "")?.[1] ?? null;

export type Pic = { id: string; w: number; h: number; url: string };
/** `by`: who posted it. `who`: which of TRADERS that is; not there for a bot's, which keeps the bot's name. `ch`: which of SIGNAL_LINKS it is in, when not the first. `pics`: Discord's own signed links, which end after a day and never leave our server. */
export type Signal = { id: string; at: number; by: string; who?: number; ch?: number; text: string; pics: Pic[] };
/** What is kept: when Discord was last asked, the posts, and Bittensor's announcements, which the News tile shows. */
export type SignalsBook = { at: number; signals: Signal[]; talks: Talk[] };
/** What a member's browser gets: `url` is the post on Discord; a picture is its number and its size, asked for from our own route. */
export type SignalsView = { at: number; signals: (Omit<Signal, "pics" | "ch"> & { url: string; pics: [id: string, w: number, h: number][] })[] };
export const signalsView = (b: SignalsBook, links = SIGNAL_LINKS): SignalsView => ({ at: b.at, signals: b.signals.map(({ pics, ch = 0, ...s }) => ({ ...s, url: `${links[ch]}/${s.id}`, pics: pics.map((x) => [x.id, x.w, x.h]) })) });
/** What is up now: every channel's own posts as it gave them just now, or as they were when it did not answer (null); the newest first. */
export const together = (now: readonly (Signal[] | null)[], was: readonly Signal[]): Signal[] => now.flatMap((x, ch) => x ?? was.filter((s) => (s.ch ?? 0) === ch)).sort((a, b) => b.at - a.at);

/** A browser that shows them looks this often (Jesus, Dec 30, 2026, of X's posts: "ideally we get the posts as they go
 * live"), and Discord is asked for whoever comes first after a little less. */
export const POLL_MS = 20_000;
export const ASK_MS = 15_000;
/** Of each channel, so that one with many posts leaves the other's. */
export const MOST = 30;
/** A signal is lit this long (Jesus, Dec 30, 2026: "give a little green color alert like a highlight or something once I do one"). */
export const FRESH_MS = 600_000;
export const isFresh = (at: number, now: number): boolean => now - at < FRESH_MS;
const KEEP_MS = 30 * 86_400_000;
const PICS = 4;
/** A larger picture stays on Discord. */
export const PIC_MOST = 8_000_000;
const TEXT_MOST = 4_000;

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null);
const list = (x: unknown): Obj[] => (Array.isArray(x) ? x.flatMap((y): Obj[] => { const o = obj(y); return o ? [o] : []; }) : []);
const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

const PIC_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
/** Whether a link is a file somebody posted on Discord: the only addresses our picture route ever opens. */
export function isPic(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && PIC_HOSTS.has(u.hostname) && u.pathname.startsWith("/attachments/");
  } catch {
    return false;
  }
}
const picsOf = (m: Obj): Pic[] =>
  list(m.attachments).flatMap((a): Pic[] => {
    const [id, url, w, h] = [str(a.id), str(a.url), Number(a.width), Number(a.height)];
    const fits = /^image\/(png|jpeg|webp|gif)\b/.test(str(a.content_type)) && Number(a.size) <= PIC_MOST;
    return fits && w > 0 && h > 0 && snowflakeTime(id) !== null && isPic(url) ? [{ id, w, h, url }] : [];
  }).slice(0, PICS);

/** What a bot's card says (many signals are posted by one): its title, its text and its fields, a line each. */
const cardText = (e: Obj): string => [str(e.title) && `**${str(e.title)}**`, str(e.description), ...list(e.fields).map((f) => [str(f.name), str(f.value)].filter(Boolean).join(": "))].filter(Boolean).join("\n");

/** Every line he wrote stays a line of its own (an entry, a stop, a target); code as it is. */
const linesApart = (raw: string): string => raw.split(/(```[\s\S]*?```)/).map((x, i) => (i % 2 ? x : x.replace(/\n/g, "\n\n"))).join("");

/** One message as a signal; null: a notice of Discord's own, what Bittensor announced (that is news), or nothing to show. A post forwarded there counts as one. */
export function signalOf(m: Obj, ch = 0): Signal | null {
  const [id, at] = [str(m.id), snowflakeTime(m.id)];
  if (at === null || (m.type !== 0 && m.type !== 19) || announcementOf(m)) return null;
  const forward = obj(m.message_reference)?.type === 1 ? obj(list(m.message_snapshots)[0]?.message) : null;
  const src = forward ?? m;
  const users = namesFrom(src.mentions, userName);
  const channels = namesFrom(m.mention_channels, channelName);
  // a link's own preview card is not what he wrote
  const raw = [str(src.content), ...list(src.embeds).filter((e) => e.type === "rich").map(cardText)].filter(Boolean).join("\n");
  const text = raw ? blocksLines(parseBlocks(linesApart(raw), { user: (x) => users[x] ?? null, channel: (x) => channels[x] ?? null })).slice(0, TEXT_MOST) : "";
  const pics = picsOf(src);
  const who = m.webhook_id || obj(m.author)?.bot === true ? { by: userName(m.author) ?? "Swarm" } : { by: TRADERS[ch], who: ch };
  return text || pics.length ? { id, at, ...who, ...(ch ? { ch } : {}), text, pics } : null;
}

/** A channel as Discord sends it (the newest first), as the signals of the past month. Throws when it is not a list. */
export function selectSignals(messages: unknown, now: number, ch = 0): Signal[] {
  if (!Array.isArray(messages)) throw new BadData("discord: the signals read is not a list of messages");
  return list(messages).flatMap((m) => signalOf(m, ch) ?? []).filter((s) => now - s.at < KEEP_MS).sort((a, b) => b.at - a.at).slice(0, MOST);
}
