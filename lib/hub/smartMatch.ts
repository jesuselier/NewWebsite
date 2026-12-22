// The two-player quiz's rules (joinswarm.ai/smart, Dec 21, 2026): a match between two browsers, kept by the server.
//
// A match is one Redis hash of short strings, gone half an hour after it was opened:
//   t topic · s seed (the questions and their order follow from it) · x questions to leave for last · c opened, ms
//   a, b   the two players, "token|coin id"; b is "x" once a search has left the match
//   z      the start, ms, set when the first player's browser sees the second (they may have been in another app)
//   a0..a4, b0..b4   the answers, "button|ms"; the first one written stays (HSETNX)
//   n      the code of the game after it
//   r      1 once a finished game has been counted for the leaderboard (smartBoard.ts)
// Everything else (which question is on, when the next one opens, who left, the score) is worked out from those and the
// time, so no two writes can disagree and nothing has to tick. All times are the server's.
//
// Strangers meet through one short-lived key per topic (`queue`) that a searching player keeps alive while they wait: a
// search takes one waiting on its own topic, else one on any other. Two who search at once: the later goes to the
// earlier, and closes its own match first, so nobody can be in two.
//
// Pure but for `run`, which sends commands to the store (smartStore.ts; the tests pass their own), and `random`.
import { SMART_CODE, SMART_COIN_ID, SMART_ROUND, SMART_SECONDS, SMART_TOPICS, smartPoints, type SmartGiven, type SmartPast, type SmartPost, type SmartReply, type SmartTopic, type SmartView } from "./smart.ts";
import { SMART_BOARD, boardAdd } from "./smartBoard.ts";
import { SMART_QUESTIONS, type SmartRow } from "./smartQuestions.ts";

export type SmartRun = (commands: (string | number)[][]) => Promise<unknown[]>;
type Match = Record<string, string>;
type Side = "a" | "b";
export type SmartDeps = { run: SmartRun; now: () => number; random: () => number };

/** From both being here to the first question, ms; from a question settling to the next; the slack for a slow network. */
export const COUNTDOWN_MS = 5000;
export const REVEAL_MS = 5000;
export const GRACE_MS = 1200;
/** A match is kept this long from its opening, and can be joined for a little less. */
export const KEEP_S = 1800;
const JOIN_MS = 25 * 60_000;
/** A searching player's place, kept alive by each of its asks (every 2 s). */
export const QUEUE_S = 7;

/** A refusal the page can say in words. */
export class SmartNo extends Error {}

// ---------- the questions ----------

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A repeatable random from a seed (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SmartAsk = { id: string; q: string; answers: string[]; right: number; why: string };

/** How hard each question of a round is: an easy start, then harder. With these, half the points (IQ 100) is about par. */
export const SMART_CLIMB = [1, 2, 2, 3, 3] as const;

function ask(id: string, [q, right, a, b, c, why]: SmartRow, random: () => number): SmartAsk {
  const answers = shuffled([right, a, b, c], random);
  return { id, q, answers, right: answers.indexOf(right), why };
}

/** Five questions of a topic, easy to hard, those not in `seen` first, then the ones seen longest ago (`seen` in order). */
export function smartRound(topic: SmartTopic, seen: ReadonlySet<string>, random: () => number): SmartAsk[] {
  const all = SMART_QUESTIONS[topic].map((row, i) => ({ id: `${topic}-${i}`, row }));
  const when = new Map([...seen].map((id, i) => [id, i + 1]));
  const order = shuffled(all, random).sort((a, b) => (when.get(a.id) ?? 0) - (when.get(b.id) ?? 0));
  return SMART_CLIMB.map((level) => order.splice(order.findIndex((x) => x.row[6] === level), 1)[0]).map(({ id, row }) => ask(id, row, random));
}

const roundOf = (m: Match) => smartRound(m.t as SmartTopic, new Set(m.x ? m.x.split(",") : []), seeded(Number(m.s)));

// ---------- the match, as time has it ----------

const other = (s: Side): Side => (s === "a" ? "b" : "a");
const coinOf = (m: Match, s: Side) => (m[s] && m[s] !== "x" ? m[s].slice(m[s].indexOf("|") + 1) : null);
const tokenOf = (m: Match, s: Side) => (m[s] && m[s] !== "x" ? m[s].slice(0, m[s].indexOf("|")) : null);
const sideOf = (m: Match, token: string | undefined): Side | null => (!token ? null : tokenOf(m, "a") === token ? "a" : tokenOf(m, "b") === token ? "b" : null);

type Turn = { open: number; close: number; end: number; a: { pick: number; at: number } | null; b: { pick: number; at: number } | null; settled: boolean };

/** The questions so far: when each opened, both answers, and whether it is over. Stops at the one still on. */
export function smartTurns(m: Match, now: number): { turns: Turn[]; over: boolean; left: Side | "both" | null } {
  const turns: Turn[] = [];
  let open = Number(m.z) + COUNTDOWN_MS;
  for (let i = 0; i < SMART_ROUND; i++) {
    const close = open + SMART_SECONDS * 1000;
    const given = (s: Side) => {
      const v = m[`${s}${i}`];
      if (!v) return null;
      const [pick, at] = v.split("|").map(Number);
      return at >= open && at <= close + GRACE_MS ? { pick, at } : null;
    };
    const a = given("a");
    const b = given("b");
    const end = a && b ? Math.max(a.at, b.at) : close + GRACE_MS;
    const settled = now >= end;
    turns.push({ open, close, end, a, b, settled });
    if (!settled) return { turns, over: false, left: null };
    // two questions in a row with no answer: that player has gone, and the other need not wait out the rest
    const was = turns[i - 1];
    const goneA = !!was && !was.a && !a;
    const goneB = !!was && !was.b && !b;
    if (goneA || goneB) return { turns, over: true, left: goneA && goneB ? "both" : goneA ? "a" : "b" };
    open = end + REVEAL_MS;
  }
  return { turns, over: true, left: null };
}

/** What the player on side `me` may see of the match (null: someone with only its link). */
export function smartView(m: Match, me: Side | null, now: number): SmartView {
  const you = me ?? "b";
  const view: SmartView = {
    state: !m.a || m.b === "x" ? "gone" : !m.b ? "wait" : !m.z ? "meet" : "play",
    now,
    topic: (m.t as SmartTopic) ?? "crypto",
    host: me === "a",
    you: me ? coinOf(m, me) : null,
    them: coinOf(m, other(you)),
    at: 0,
    cur: null,
    last: null,
    rows: [],
    left: null,
    again: false,
    near: null,
  };
  if (view.state !== "play" || !me) return view;
  const { turns, over, left } = smartTurns(m, now);
  const round = roundOf(m);
  const them = other(me);
  const given = (t: Turn, s: Side, i: number): SmartGiven => {
    const g = t[s];
    const ms = g ? Math.min(SMART_SECONDS * 1000, g.at - t.open) : SMART_SECONDS * 1000;
    const ok = !!g && g.pick === round[i].right;
    return { pick: g ? g.pick : null, ok, ms, points: smartPoints(ok, ms) };
  };
  const settled = turns.filter((t) => t.settled);
  view.rows = settled.map((t, i) => ({ you: given(t, me, i), them: given(t, them, i) }));
  const n = settled.length - 1;
  if (n >= 0) view.last = { n, ...round[n], ...view.rows[n] } satisfies SmartPast;
  if (over) {
    view.state = "done";
    view.at = settled[n].end;
    view.left = left === null ? null : left === "both" ? "both" : left === me ? "you" : "them";
    view.again = !!m.n && m.n[0] === them;
    return view;
  }
  // the one still on, or the next one (sent a few seconds ahead, so both see it at the same moment)
  const i = settled.length;
  const t = turns[i] ?? { open: settled[n].end + REVEAL_MS, close: settled[n].end + REVEAL_MS + SMART_SECONDS * 1000, a: null, b: null };
  const mine = t[me];
  view.cur = { n: i, id: round[i].id, q: round[i].q, answers: round[i].answers, open: t.open, close: t.close, you: mine ? mine.pick : null, them: !!t[them], right: mine ? round[i].right : null, why: mine ? round[i].why : null };
  return view;
}

// ---------- the store ----------

const key = (code: string) => `m:${code}`;
const queue = (topic: SmartTopic) => `q:${topic}`;
const TOPICS = SMART_TOPICS.map((t) => t.id);

/** HGETALL's answer (a flat list over REST) -> the match; null when there is none. */
function hash(raw: unknown): Match | null {
  if (!Array.isArray(raw)) return raw && typeof raw === "object" && Object.keys(raw).length ? (raw as Match) : null;
  if (!raw.length) return null;
  const m: Match = {};
  for (let i = 0; i + 1 < raw.length; i += 2) m[String(raw[i])] = String(raw[i + 1]);
  return m;
}

async function load(d: SmartDeps, code: string): Promise<Match> {
  const [raw] = await d.run([["HGETALL", key(code)]]);
  const m = hash(raw);
  if (!m?.a) throw new SmartNo("gone");
  return m;
}

const LETTERS = "BCDFGHJKMNPQRSTVWXZ23456789";
const newCode = (random: () => number) => Array.from({ length: 6 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join("");
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

async function open(d: SmartDeps, topic: SmartTopic, coin: string, seen: readonly string[], strangers: boolean): Promise<SmartReply> {
  const code = newCode(d.random);
  const token = newToken();
  const now = d.now();
  const m: Match = { t: topic, s: String(Math.floor(d.random() * 2 ** 31)), c: String(now), a: `${token}|${coin}` };
  if (seen.length) m.x = seen.join(",");
  await d.run([["HSET", key(code), ...Object.entries(m).flat()], ["EXPIRE", key(code), KEEP_S], ...(strangers ? [["SET", queue(topic), `${code}|${now}`, "EX", QUEUE_S]] : [])]);
  return { code, token, view: smartView(m, "a", now) };
}

/** Takes the second seat; null when someone else has it, or the match has closed. */
async function sit(d: SmartDeps, code: string, coin: string): Promise<SmartReply | null> {
  const m = await load(d, code).catch(() => null);
  if (!m || m.b || d.now() - Number(m.c) > JOIN_MS) return null;
  const token = newToken();
  const [won] = await d.run([["HSETNX", key(code), "b", `${token}|${coin}`]]);
  if (won !== 1) return null;
  m.b = `${token}|${coin}`;
  return { code, token, view: smartView(m, "b", d.now()) };
}

/**
 * A search's one step, asked again every 2 s by the page while it waits. It joins someone on the same topic; one who waits on
 * another is only named (`near`), and the player goes to them by asking with that topic (their own match is of the old one).
 */
async function find(d: SmartDeps, topic: SmartTopic, coin: string, seen: readonly string[], mine?: { code: string; token: string }): Promise<SmartReply> {
  const [raw, own] = await d.run([["MGET", ...TOPICS.map(queue)], ...(mine ? [["HGETALL", key(mine.code)]] : [])]);
  const m = mine ? hash(own) : null;
  const side = mine && m ? sideOf(m, mine.token) : null;
  if (mine && m && side && (m.b || side === "b")) return { ...mine, view: smartView(m, side, d.now()) };
  const moving = !!m && !!side && m.t !== topic;
  const since = m && side && !moving ? Number(m.c) : Infinity;
  const waiting = (raw as (string | null)[])
    .map((v, i) => ({ topic: TOPICS[i], code: v?.split("|")[0] ?? "", at: Number(v?.split("|")[1]) }))
    .filter((w) => SMART_CODE.test(w.code) && w.code !== mine?.code)
    .sort((a, b) => a.at - b.at);
  const near = waiting.find((w) => w.topic !== topic)?.topic ?? null;
  const still = (r: SmartReply): SmartReply => ({ ...r, view: { ...r.view, near } });
  // of two who search at once, the later one (then the later code) goes to the other
  const them = waiting.find((w) => w.topic === topic && (w.at < since || (w.at === since && w.code < mine!.code)));
  if (mine && m && side && (them || moving)) {
    const [closed] = await d.run([["HSETNX", key(mine.code), "b", "x"], ["DEL", queue(m.t as SmartTopic)]]);
    // someone sat down here first: play them
    if (closed !== 1) return { ...mine, view: smartView(await load(d, mine.code), side, d.now()) };
  }
  if (them) {
    const got = await sit(d, them.code, coin);
    await d.run([["DEL", queue(topic)]]);
    if (got) return got;
  }
  if (them || moving || !mine || !m || !side) return still(await open(d, topic, coin, seen, true));
  await d.run([["SET", queue(topic), `${mine.code}|${m.c}`, "EX", QUEUE_S]]);
  return still({ ...mine, view: smartView(m, side, d.now()) });
}

/** Another game with the same player: whoever asks first opens it, the other's ask joins it. */
async function again(d: SmartDeps, code: string, token: string): Promise<SmartReply> {
  const m = await load(d, code);
  const me = sideOf(m, token);
  if (!me || !m.z || !smartTurns(m, d.now()).over) throw new SmartNo("gone");
  const coin = coinOf(m, me)!;
  const join = async (n: string) => {
    if (n[0] === me) throw new SmartNo("gone");
    const got = await sit(d, n.slice(1), coin);
    if (!got) throw new SmartNo("gone");
    return got;
  };
  if (m.n) return join(m.n);
  // every question of the games so far goes to the back, the latest last
  const past = [...(m.x ? m.x.split(",") : []), ...roundOf(m).map((q) => q.id)];
  const seen = [...new Set(past.reverse())].reverse();
  const next = await open(d, m.t as SmartTopic, coin, seen, false);
  const [first] = await d.run([["HSETNX", key(code), "n", me + next.code]]);
  if (first === 1) return next;
  return join((await load(d, code)).n);
}

/** A game played to its end goes on the leaderboard, once, whoever's ask is first; one that somebody left does not. */
async function count(d: SmartDeps, code: string, m: Match, view: SmartView): Promise<void> {
  if (view.state !== "done" || view.left || m.r) return;
  try {
    const [first] = await d.run([["HSETNX", key(code), "r", "1"]]);
    if (first !== 1) return;
    const adds = (["you", "them"] as const).flatMap((k) => boardAdd(view[k], view.rows.map((r) => r[k])));
    if (adds.length) await d.run(adds.map(([field, n]) => ["HINCRBY", SMART_BOARD, field, n]));
  } catch {
    // the player's own answer matters more than the count
  }
}

/** One post from a player's browser -> the answer it gets. Throws SmartNo for a match that is over, taken or not theirs. */
export async function smartPlay(d: SmartDeps, p: SmartPost): Promise<SmartReply> {
  switch (p.do) {
    case "new":
      return open(d, p.topic, p.coin, p.seen, false);
    case "find":
      return find(d, p.topic, p.coin, p.seen, p.code && p.token ? { code: p.code, token: p.token } : undefined);
    case "join": {
      const got = await sit(d, p.code, p.coin);
      if (!got) throw new SmartNo("taken");
      return got;
    }
    case "again":
      return again(d, p.code, p.token);
    // the first player stops waiting: the seat is closed, so nobody sits down to a player who has gone
    case "quit": {
      const m = await load(d, p.code);
      if (sideOf(m, p.token) !== "a") throw new SmartNo("gone");
      if (!m.b) {
        // and out of the search, whose place another searcher there takes again within 2 s
        const [first] = await d.run([["HSETNX", key(p.code), "b", "x"], ["DEL", queue(m.t as SmartTopic)]]);
        if (first === 1) m.b = "x";
        else return smartPlay(d, { do: "see", code: p.code, token: p.token });
      }
      return { code: p.code, token: p.token, view: smartView(m, "a", d.now()) };
    }
    case "see": {
      const m = await load(d, p.code);
      const me = sideOf(m, p.token);
      if (p.token && !me) throw new SmartNo("gone");
      const view = smartView(m, me, d.now());
      await count(d, p.code, m, view);
      return { code: p.code, token: p.token ?? "", view };
    }
    case "go": {
      const m = await load(d, p.code);
      if (sideOf(m, p.token) !== "a") throw new SmartNo("gone");
      if (m.b && m.b !== "x" && !m.z) {
        const now = String(d.now());
        const [first] = await d.run([["HSETNX", key(p.code), "z", now]]);
        if (first === 1) m.z = now;
        else return smartPlay(d, { do: "see", code: p.code, token: p.token });
      }
      return { code: p.code, token: p.token, view: smartView(m, "a", d.now()) };
    }
    case "answer": {
      const m = await load(d, p.code);
      const me = sideOf(m, p.token);
      if (!me) throw new SmartNo("gone");
      const now = d.now();
      const field = `${me}${p.n}`;
      if (m.z && !m[field]) {
        const t = smartTurns(m, now).turns[p.n];
        // the question that is on, while it is on; anything else changes nothing
        if (t && !t.settled && now >= t.open) {
          const value = `${p.pick}|${now}`;
          const [first] = await d.run([["HSETNX", key(p.code), field, value]]);
          if (first === 1) m[field] = value;
        }
      }
      const view = smartView(m, me, d.now());
      await count(d, p.code, m, view);
      return { code: p.code, token: p.token, view };
    }
  }
}

// ---------- what a browser may post ----------

const TOKEN = /^[0-9a-f]{32}$/;

/** A request's body -> a post, or null for anything else. */
export function parseSmartPost(raw: unknown): SmartPost | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const code = typeof p.code === "string" && SMART_CODE.test(p.code) ? p.code : null;
  const token = typeof p.token === "string" && TOKEN.test(p.token) ? p.token : null;
  const coin = typeof p.coin === "string" && (p.coin === "" || SMART_COIN_ID.test(p.coin)) ? p.coin : null;
  const topic = TOPICS.find((t) => t === p.topic);
  const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < max ? (v as number) : null);
  switch (p.do) {
    case "new":
    case "find": {
      if (!topic || coin === null) return null;
      const known = new Set(SMART_QUESTIONS[topic].map((_, i) => `${topic}-${i}`));
      const seen = Array.isArray(p.seen) ? [...new Set(p.seen)].filter((x): x is string => known.has(x as string)) : [];
      return p.do === "new" ? { do: "new", topic, coin, seen } : { do: "find", topic, coin, seen, ...(code && token ? { code, token } : {}) };
    }
    case "join":
      return code && coin !== null ? { do: "join", code, coin } : null;
    case "see":
      return code ? { do: "see", code, ...(token ? { token } : {}) } : null;
    case "go":
    case "again":
    case "quit":
      return code && token ? { do: p.do, code, token } : null;
    case "answer": {
      const n = int(p.n, SMART_ROUND);
      const pick = int(p.pick, 4);
      return code && token && n !== null && pick !== null ? { do: "answer", code, token, n, pick } : null;
    }
    default:
      return null;
  }
}
