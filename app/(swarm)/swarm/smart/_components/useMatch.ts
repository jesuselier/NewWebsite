import { useCallback, useEffect, useRef, useState } from "react";
import { SMART_API, type SmartCoin, type SmartPost, type SmartReply, type SmartTopic, type SmartView } from "@/lib/hub/smart";

// The browser's side of a match (smartMatch.ts holds the rules, on the server): it posts what the player does, asks how
// the match stands while there is something to wait for, and keeps the server's clock. Nothing is asked before the
// player has chosen to play, nor once a match is over and nobody wants another.

/** How this player came to the match: by searching, by a link of theirs or a friend's, or by asking for another game. */
export type Way = "find" | "link" | "guest" | "again";
export type Seat = { code: string; token: string; way: Way; coin: SmartCoin; topic: SmartTopic; seen: string[]; since: number };
/** gone: over; taken: by someone else; alone: the other player took no rematch, or left it; closed: the quiz cannot run now. */
export type Trouble = "gone" | "taken" | "alone" | "closed" | null;

const KEEP = "swarm-smart-seat-v1";
/** A search says that it has found nobody after this long, ms, and gives up after this long; a rematch nobody takes, too. */
export const SLOW_MS = 30_000;
export const SEARCH_MS = 120_000;
const AGAIN_MS = 30_000;
/** A stranger who was there and does not start within this long has left: search again. */
const NO_SHOW_MS = 9000;
/** Someone who asked for a rematch gets a little longer to be back for it. */
const AGAIN_SHOW_MS = 15_000;

export class SmartError extends Error {
  constructor(
    readonly no: string,
    readonly status: number,
  ) {
    super(no);
  }
}

export async function smartPost(post: SmartPost): Promise<SmartReply> {
  const res = await fetch(SMART_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(post), credentials: "omit", signal: AbortSignal.timeout(8000) });
  const body = (await res.json().catch(() => null)) as (SmartReply & { no?: string }) | null;
  if (!res.ok || !body?.view) throw new SmartError(body?.no ?? "store", res.status);
  return body;
}

/** The seat kept through a reload of this tab (a phone may drop the page while the player sends the link). */
export function keptSeat(): Seat | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEEP) || "null") as Seat | null;
    return s?.code && s.token && s.coin && s.topic ? s : null;
  } catch {
    return null;
  }
}
function keep(seat: Seat | null) {
  try {
    if (seat) sessionStorage.setItem(KEEP, JSON.stringify(seat));
    else sessionStorage.removeItem(KEEP);
  } catch {
    // private mode: a reload leaves the match
  }
}

/** ms until the next ask, as the match stands at `t` (the server's clock); null when there is nothing to wait for. */
function wait(v: SmartView, seat: Seat, t: number, here: number): number | null {
  const been = here - seat.since;
  switch (v.state) {
    case "wait":
      // a player going to another topic is not kept waiting
      if (seat.way === "find") return v.topic !== seat.topic ? 0 : been > SEARCH_MS ? null : 2000;
      if (seat.way === "again") return 2000;
      return been < 60_000 ? 2000 : been < 300_000 ? 3000 : been < 1_500_000 ? 6000 : null;
    case "meet":
      return v.host ? 0 : 1200;
    case "play": {
      const c = v.cur!;
      const bell = c.close + 1400 - t;
      if (c.you !== null) return Math.min(1000, Math.max(300, bell));
      return t < c.open ? c.open - t + 2500 : Math.min(2500, Math.max(300, bell));
    }
    case "done":
      return v.left || v.again || t - v.at > 60_000 ? null : 3000;
    default:
      return null;
  }
}

export function useMatch() {
  const [seat, setSeat] = useState<Seat | null>(null);
  const [view, setView] = useState<SmartView | null>(null);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const [lost, setLost] = useState(false);
  // the server's clock less this page's: from the quickest answer so far, which says it best
  const clock = useRef({ skew: 0, trip: Infinity });
  const serverNow = useCallback(() => performance.now() + clock.current.skew, []);
  const seatNow = useRef<Seat | null>(null);
  const newest = useRef(0);
  const waits = useRef(false);

  const leave = useCallback((why: Trouble = null) => {
    seatNow.current = null;
    keep(null);
    setSeat(null);
    setView(null);
    setLost(false);
    setTrouble(why);
  }, []);
  /** Leaves on the player's own wish. A first seat still waiting for its second player is closed on the server too. */
  const quit = useCallback((why: Trouble = null) => {
    const s = seatNow.current;
    if (s && waits.current) void smartPost({ do: "quit", code: s.code, token: s.token }).catch(() => null);
    leave(why);
  }, [leave]);

  /** Posts, and takes in the answer: a new view, and maybe a new match. */
  const send = useCallback(async (post: SmartPost, next?: Omit<Seat, "code" | "token">): Promise<SmartView | null> => {
    const from = seatNow.current;
    const t0 = performance.now();
    const r = await smartPost(post);
    const t1 = performance.now();
    if (t1 - t0 < clock.current.trip) clock.current = { trip: t1 - t0, skew: r.view.now - (t0 + t1) / 2 };
    // the player has moved on while this was on its way
    if (from !== seatNow.current) return null;
    if (r.view.state === "gone") {
      leave("gone");
      return null;
    }
    const moved = !from || from.code !== r.code;
    if (moved) {
      const s = { ...(next ?? from!), code: r.code, token: r.token };
      seatNow.current = s;
      keep(s);
      setSeat(s);
    } else if (r.view.now < newest.current) return null;
    newest.current = r.view.now;
    waits.current = r.view.state === "wait";
    setLost(false);
    setTrouble(null);
    setView(r.view);
    return r.view;
  }, [leave]);

  /** A search goes on in another topic: the next ask, at once, closes the old place and takes one there. */
  const move = useCallback((topic: SmartTopic, seen: string[]) => {
    const s = seatNow.current;
    if (s?.way !== "find" || !waits.current) return;
    seatNow.current = { ...s, topic, seen, since: performance.now() };
    setSeat(seatNow.current);
  }, []);

  // when the other player turned up, on this page's clock
  const met = useRef(0);
  const state = view?.state;
  useEffect(() => {
    if (state !== "meet") return;
    met.current = performance.now();
    if (!document.hidden) return;
    const title = document.title;
    document.title = "Your opponent is here";
    return () => {
      document.title = title;
    };
  }, [state, seat?.code]);

  // the next ask, planned after every answer
  useEffect(() => {
    if (!seat || !view) return;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    let busy = false;
    let over = false;
    const at = { code: seat.code, token: seat.token };
    const plan = (ms: number | null) => {
      clearTimeout(timer);
      if (ms !== null) timer = setTimeout(ask, ms);
    };
    const ask = async () => {
      if (busy || over || seatNow.current !== seat) return;
      // it starts once its first player is looking; until then the tab's title calls them
      if (view.state === "meet" && view.host && document.hidden) return;
      const alone = seat.way !== "again" ? false : view.state === "wait" ? performance.now() - seat.since > AGAIN_MS : view.state === "meet" && !view.host && performance.now() - met.current > AGAIN_SHOW_MS;
      if (alone) return quit("alone");
      busy = true;
      const noShow = view.state === "meet" && !view.host && seat.way === "find" && performance.now() - met.current > NO_SHOW_MS;
      const search = { do: "find", topic: seat.topic, coin: seat.coin.id, seen: seat.seen } as const;
      try {
        const v = await send(noShow ? search : view.state === "wait" && seat.way === "find" ? { ...search, ...at } : view.state === "meet" && view.host ? { do: "go", ...at } : { do: "see", ...at });
        // a new view plans the next ask itself (it runs this effect again); one that came too late to use does not
        busy = false;
        if (!v && !over) plan(1000);
      } catch (e) {
        if (over || seatNow.current !== seat) return;
        if (e instanceof SmartError && e.status === 410) return leave("gone");
        if (e instanceof SmartError && e.no === "closed") return leave("closed");
        tries++;
        if (tries > 1) setLost(true);
        if (tries > 8) return leave("closed");
        busy = false;
        plan(Math.min(8000, 700 * 2 ** (tries - 1)));
      }
    };
    plan(wait(view, seat, serverNow(), performance.now()));
    const back = () => {
      if (!document.hidden && view.state !== "done" && view.state !== "gone") plan(0);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [seat, view, send, leave, quit, serverNow]);

  /**
   * Back to a kept seat after a reload. Only a game that is on, or a friend's link still waiting for its friend: a search
   * and a rematch nobody has taken end with the reload (Jesus, Dec 22, 2026: "it doesn't let me refresh the page I get stuck").
   */
  const resume = useCallback(
    async (s: Seat) => {
      seatNow.current = { ...s, since: performance.now() };
      const mine = seatNow.current;
      setSeat(mine);
      try {
        const v = await send({ do: "see", code: s.code, token: s.token });
        const alone = v?.state === "wait" || (v?.state === "meet" && !v.host);
        if (v?.state === "done" || v?.state === "gone" || (alone && (s.way === "find" || s.way === "again"))) quit();
      } catch {
        if (seatNow.current === mine) leave();
      }
    },
    [send, leave, quit],
  );
  return { seat, view, trouble, lost, send, leave, quit, move, resume, serverNow, setTrouble };
}
