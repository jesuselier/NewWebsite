// Bittensor announcements (Jesus, Dec 15, 2026: "is there any way we can get the announce tab from the bittensor discord
// as an automated feed on the site?", then const's Release 505 post: "id like this on the site"). Bittensor's
// #announce channel (guild 799672011265015819, channel 830075335084474390) is followed by #bittensor-feed, a private
// channel in Jesus's server JM Crypto HQ, and the bot "Swarm TAO Updates" reads that channel's last 50 messages.
// New announcements arrive there as crossposts from the follow's webhook; Jesus may also forward a post by hand. Only
// those two kinds are kept, by the original's message id (the follow was added twice, so a post can arrive twice),
// newest first by the original's own time, five at most. Everything else in the channel (chat, follow notices, a
// forward from any other channel) never shows.
//
// Reads go through an injected fetch (the server module lib/hub/sources-discord.ts passes the global one; the tests a
// fake), with the bot token in the Authorization header only: it is never part of a URL, a cache key, an error message
// or anything returned here. Pure: no run-time imports but other pure hub modules.
import { type Block, type Inline, type Names, blocksText, mentionIds, splitPost, etDate, etDateTime } from "./discordText.ts";

export const DISCORD_API = "https://discord.com/api/v10";
/** Bittensor's Discord server and its #announce channel ("📣・announce"). */
export const BT_GUILD = "799672011265015819";
export const ANNOUNCE_CHANNEL = "830075335084474390";
/** #subnet-feed in JM Crypto HQ (Jesus, Dec 30, 2026): what the subnets' teams post on X goes there (sources-feed.ts). */
export const SUBNET_FEED = "1569545587823747182";
/** #bittensor-feed in JM Crypto HQ (private; it follows #announce). */
export const FEED_CHANNEL = "1569545710943076452";
/** One read: the channel's newest messages. */
export const READ_LIMIT = 50;
/** Posts on the panel: the newest in full, then up to four as rows. */
export const MAX_POSTS = 5;
/** A user lookup is skipped past this many different mentioned users in one render (each is cached a day). */
export const MAX_LOOKUPS = 8;
export const FEED_TIMEOUT_MS = 8_000;
export const USER_TIMEOUT_MS = 5_000;

const DISCORD_EPOCH = 1_420_070_400_000;
const TYPE_DEFAULT = 0;
const REF_FORWARD = 1;
const FLAG_IS_CROSSPOST = 1 << 1;
const SNOWFLAKE = /^\d{5,22}$/;

/** A Discord id's creation time (ms), or null for anything that is not a snowflake. */
export function snowflakeTime(id: unknown): number | null {
  if (typeof id !== "string" || !SNOWFLAKE.test(id)) return null;
  const ms = Number(BigInt(id) >> BigInt(22)) + DISCORD_EPOCH;
  return Number.isFinite(ms) ? ms : null;
}

/** The original post in #announce, on Discord. */
export function postUrl(id: string): string {
  return talkUrl(ANNOUNCE_CHANNEL, id);
}
/** A channel of Bittensor's server, and a message in one. */
export const channelUrl = (channel: string): string => `https://discord.com/channels/${BT_GUILD}/${channel}`;
export const talkUrl = (channel: string, id: string): string => `${channelUrl(channel)}/${id}`;

/**
 * What the 10 minute cache entry keeps of a post: the original's id and time (from its id), its text as written, and the
 * names the message itself gives for its mentions (users, and the channels a crosspost lists).
 */
export type RawPost = { id: string; ts: number; text: string; users: Record<string, string>; channels: Record<string, string> };

export class BadData extends Error {
  constructor(what: string) {
    super(what);
    this.name = "BadData";
  }
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null);
const str = (x: unknown): string | null => (typeof x === "string" ? x : null);

/** A user's shown name: the global (display) name, else the username, trimmed, or null. */
export function userName(u: unknown): string | null {
  const o = obj(u);
  if (!o) return null;
  for (const k of ["global_name", "username"]) {
    const v = str(o[k]);
    if (v && v.trim()) return v.trim().slice(0, 64);
  }
  return null;
}

export function namesFrom(list: unknown, pick: (o: Obj) => string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(list)) return out;
  for (const x of list) {
    const o = obj(x);
    const id = o ? str(o.id) : null;
    const name = o ? pick(o) : null;
    if (id && SNOWFLAKE.test(id) && name) out[id] = name;
  }
  return out;
}

export const channelName = (o: Obj) => {
  const v = str(o.name);
  return v && v.trim() ? v.trim().slice(0, 100) : null;
};

/**
 * One message of #bittensor-feed as an announcement, or null. A crosspost: a default message from a webhook, flagged
 * IS_CROSSPOST, whose reference (no type, or type 0) is a message in #announce of Bittensor's server; its own content.
 * A forward: a reference of type 1 to a message in #announce, the text from its first snapshot. The follow notices
 * (type 12) also reference #announce, but come from no webhook and are not default messages.
 */
export function announcementOf(m: unknown): { raw: RawPost; crosspost: boolean } | null {
  const o = obj(m);
  if (!o) return null;
  const ref = obj(o.message_reference);
  if (!ref || ref.channel_id !== ANNOUNCE_CHANNEL) return null;
  if (ref.guild_id !== undefined && ref.guild_id !== BT_GUILD) return null;
  const id = str(ref.message_id);
  const ts = snowflakeTime(id);
  if (!id || ts === null) return null;
  let src: Obj | null = null;
  let crosspost = false;
  if (ref.type === REF_FORWARD) {
    const snaps = Array.isArray(o.message_snapshots) ? o.message_snapshots : [];
    src = obj(obj(snaps[0])?.message);
  } else if ((ref.type === undefined || ref.type === 0) && ref.guild_id === BT_GUILD) {
    const flags = typeof o.flags === "number" ? o.flags : 0;
    if (o.type === TYPE_DEFAULT && str(o.webhook_id) && flags & FLAG_IS_CROSSPOST) {
      src = o;
      crosspost = true;
    }
  }
  const text = src ? str(src.content) : null;
  if (!src || !text || !text.trim()) return null;
  return {
    raw: { id, ts, text, users: namesFrom(src.mentions, userName), channels: namesFrom(o.mention_channels, channelName) },
    crosspost,
  };
}

/**
 * The announcements in a channel read (Discord's array of messages, newest first): one per original post (a crosspost
 * over a forward of the same post: the crosspost follows the original's edits), newest first by the original's time,
 * MAX_POSTS at most. Throws BadData when the answer is not an array.
 */
export function selectAnnouncements(messages: unknown): RawPost[] {
  if (!Array.isArray(messages)) throw new BadData("discord: the channel read is not a list of messages");
  const byId = new Map<string, { raw: RawPost; crosspost: boolean }>();
  for (const m of messages) {
    const a = announcementOf(m);
    if (!a) continue;
    const had = byId.get(a.raw.id);
    if (!had || (a.crosspost && !had.crosspost)) byId.set(a.raw.id, a);
  }
  return [...byId.values()]
    .map((a) => a.raw)
    .sort((a, b) => b.ts - a.ts || (BigInt(b.id) > BigInt(a.id) ? 1 : -1))
    .slice(0, MAX_POSTS);
}

/** What a read needs of fetch (the global fetch fits). */
export type Fetcher = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; method?: "POST" | "DELETE"; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class DiscordHttp extends Error {
  status: number;
  constructor(what: string, status: number) {
    super(`discord ${what}: HTTP ${status}`);
    this.name = status === 429 ? "RateLimited" : "DiscordHttp";
    this.status = status;
  }
}

function headers(token: string): Record<string, string> {
  return { authorization: `Bot ${token}`, accept: "application/json", "user-agent": "DiscordBot (joinswarm.ai, 1.0)" };
}

async function getJson(fetcher: Fetcher, url: string, token: string, timeoutMs: number, what: string, okStatus?: number): Promise<unknown> {
  const res = await fetcher(url, { headers: headers(token), signal: AbortSignal.timeout(timeoutMs) });
  if (okStatus !== undefined && res.status === okStatus) return null;
  if (!res.ok) throw new DiscordHttp(what, res.status);
  try {
    return await res.json();
  } catch {
    throw new BadData(`discord ${what}: the answer is not JSON`);
  }
}

/** A channel's last READ_LIMIT messages, as Discord has them. Throws on any failure (no retry; a 429 included). */
export async function readChannel(fetcher: Fetcher, token: string, channel: string, timeoutMs = FEED_TIMEOUT_MS): Promise<unknown> {
  if (!token) throw new Error("discord: no bot token");
  return getJson(fetcher, `${DISCORD_API}/channels/${channel}/messages?limit=${READ_LIMIT}`, token, timeoutMs, "channel read");
}
/** The feed channel's, as announcements. */
export const readFeed = async (fetcher: Fetcher, token: string, timeoutMs = FEED_TIMEOUT_MS): Promise<RawPost[]> => selectAnnouncements(await readChannel(fetcher, token, FEED_CHANNEL, timeoutMs));

/** Posts a message as the bot, and says its number. `once`: Discord makes no second message of the same number for some minutes. Nobody is pinged. Throws on any failure. */
export async function sendMessage(fetcher: Fetcher, token: string, channel: string, message: { content: string } | { embeds: readonly object[] }, once: string, timeoutMs = FEED_TIMEOUT_MS): Promise<string> {
  if (!token) throw new Error("discord: no bot token");
  const body = JSON.stringify({ ...message, nonce: once, enforce_nonce: true, allowed_mentions: { parse: [] } });
  const res = await fetcher(`${DISCORD_API}/channels/${channel}/messages`, { method: "POST", headers: { ...headers(token), "content-type": "application/json" }, body, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new DiscordHttp("message", res.status);
  // it is up, whatever the answer looks like
  return str(obj(await res.json().catch(() => null))?.id) ?? "";
}

/** Takes down one of the bot's own messages; one that is gone already is fine. Throws on any other failure. */
export async function dropMessage(fetcher: Fetcher, token: string, channel: string, id: string, timeoutMs = FEED_TIMEOUT_MS): Promise<void> {
  if (!SNOWFLAKE.test(id)) return;
  const res = await fetcher(`${DISCORD_API}/channels/${channel}/messages/${id}`, { method: "DELETE", headers: headers(token), signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok && res.status !== 404) throw new DiscordHttp("message", res.status);
}

/** A user's shown name (GET /users/{id}), null for an unknown user (404). Throws on any other failure. */
export async function readUserName(fetcher: Fetcher, token: string, id: string, timeoutMs = USER_TIMEOUT_MS): Promise<string | null> {
  if (!token) throw new Error("discord: no bot token");
  if (!SNOWFLAKE.test(id)) return null;
  const body = await getJson(fetcher, `${DISCORD_API}/users/${id}`, token, timeoutMs, "user read", 404);
  return body === null ? null : userName(body);
}

/** One post as the panel shows it. */
export type Announcement = {
  /** The original message's id in #announce. */
  id: string;
  /** The original's time (ms), from its id. */
  ts: number;
  /** "Dec 15, 2026, 00:40 UTC" */
  when: string;
  /** "Dec 15, 2026" (the rows) */
  day: string;
  /** The post on Discord. */
  url: string;
  /** The signature's name ("@consτ") when the text ends with a user mention, else null. */
  author: string | null;
  /** The first line that is not just a greeting, as plain text. */
  headline: string;
  /** The text after the headline. */
  body: Block[];
  /** How long the body reads, for the clamp: "s" never clamped, "m" clamped on narrow panels only, "l" clamped. */
  size: "s" | "m" | "l";
};

/** Line breaks inside inline nodes. */
function breaks(nodes: Inline[]): number {
  let n = 0;
  for (const x of nodes) n += x.t === "text" || x.t === "code" ? x.v.split("\n").length - 1 : breaks(x.c);
  return n;
}

/**
 * How long a body reads, from its characters and its lines (paragraph lines, list items, code lines, and a blank line
 * between blocks): "s" fits a few lines at any width, "m" at a wide panel only, "l" never.
 */
export function bodySize(body: Block[]): "s" | "m" | "l" {
  const chars = blocksText(body).length;
  let lines = Math.max(0, body.length - 1);
  for (const b of body) {
    if (b.t === "ul") lines += b.items.length;
    else if (b.t === "pre") lines += b.v.split("\n").length;
    else lines += 1 + breaks(b.c);
  }
  if (chars <= 140 && lines <= 3) return "s";
  if (chars <= 300 && lines <= 3) return "m";
  return "l";
}

/** A post with its mentions named (`names`: the message's own names first, then the looked up ones). */
export function toAnnouncement(raw: RawPost, lookedUp: Record<string, string | null>): Announcement {
  const names: Names = {
    user: (id) => raw.users[id] ?? lookedUp[id] ?? null,
    channel: (id) => raw.channels[id] ?? null,
  };
  const { headline, body, author } = splitPost(raw.text, names);
  return { id: raw.id, ts: raw.ts, when: etDateTime(raw.ts), day: etDate(raw.ts), url: postUrl(raw.id), author, headline, body, size: bodySize(body) };
}

/** The user ids these posts mention that their messages do not name themselves, each once, MAX_LOOKUPS at most. */
export function idsToLookUp(raws: RawPost[]): string[] {
  const ids = new Set<string>();
  for (const r of raws) for (const id of mentionIds(r.text)) if (!r.users[id]) ids.add(id);
  return [...ids].slice(0, MAX_LOOKUPS);
}

/**
 * The panel's posts from a channel read and a user lookup, never throwing: [] without a token or on any failure of the
 * channel read (HTTP error, 429, bad JSON, timeout, network); a failed lookup names that user "@someone".
 */
export async function loadAnnouncements(opts: {
  token: string | undefined;
  readFeed: () => Promise<RawPost[]>;
  readUser: (id: string) => Promise<string | null>;
  onError?: (message: string) => void;
}): Promise<Announcement[]> {
  if (!opts.token) return [];
  let raws: RawPost[];
  try {
    raws = await opts.readFeed();
  } catch (error) {
    opts.onError?.(`announcements unavailable: ${safeMessage(error, opts.token)}`);
    return [];
  }
  const ids = idsToLookUp(raws);
  const names = await Promise.all(
    ids.map((id) =>
      opts.readUser(id).catch((error) => {
        opts.onError?.(`user ${id} not named: ${safeMessage(error, opts.token as string)}`);
        return null;
      }),
    ),
  );
  const lookedUp: Record<string, string | null> = Object.fromEntries(ids.map((id, k) => [id, names[k]]));
  try {
    return raws.map((r) => toAnnouncement(r, lookedUp)).filter((a) => a.headline);
  } catch (error) {
    opts.onError?.(`announcements unreadable: ${safeMessage(error, opts.token)}`);
    return [];
  }
}

/** An error's message for the log, the token never in it. */
function safeMessage(error: unknown, token: string): string {
  const m = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return token ? m.split(token).join("[token]") : m;
}
