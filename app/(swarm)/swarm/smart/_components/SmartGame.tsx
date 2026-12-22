"use client";

import { useEffect, useRef, useState } from "react";
import { SMART_CODE, SMART_COIN_ID, SMART_TOPICS, smartIq, smartSum, smartWon, topicName, type SmartCoin, type SmartTopic, type SmartView } from "@/lib/hub/smart";
import CoinPick, { CoinMark } from "./CoinPick";
import SmartBoard from "./SmartBoard";
import SmartCurve from "./SmartCurve";
import SmartPlay from "./SmartPlay";
import { useCoin } from "./useCoin";
import { SEARCH_MS, SLOW_MS, SmartError, keptSeat, smartPost, useMatch, type Seat, type Way } from "./useMatch";

const SEEN = "swarm-smart-seen-v1";
function readSeen(topic: SmartTopic): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.startsWith(`${topic}-`)) : [];
  } catch {
    return [];
  }
}

const TROUBLE = {
  gone: "That game is over. Start a new one.",
  taken: "That game already has two players. Start your own.",
  alone: "No rematch this time. Find someone new.",
  closed: "The quiz is taking a break. Try again later.",
} as const;

/**
 * The quiz: what do you hold, a topic, then a second player, found among those searching or invited with a link; five
 * questions together, and who won. Nobody can play alone (Jesus, Dec 21, 2026). `open`: whether the server has the store
 * the matches live in.
 */
export default function SmartGame({ open }: { open: boolean }) {
  const match = useMatch();
  const { seat, view, send, leave, quit, move, resume, setTrouble } = match;
  const [coin, setCoin] = useState<SmartCoin | null>(null);
  const [topic, setTopic] = useState<SmartTopic>("crypto");
  const [invite, setInvite] = useState<{ code: string; view: SmartView } | null>(null);
  const [busy, setBusy] = useState(false);
  const rival = useCoin(invite ? invite.view.them : (view?.them ?? null));

  // a friend's link, or a match this tab was in before a reload
  const first = useRef(true);
  useEffect(() => {
    if (!first.current || !open) return;
    first.current = false;
    const code = location.hash.slice(1).toUpperCase();
    const kept = keptSeat();
    if (kept && (!SMART_CODE.test(code) || code === kept.code)) {
      void resume(kept).then(() => setCoin((c) => c ?? kept.coin));
      return;
    }
    if (!SMART_CODE.test(code)) return;
    smartPost({ do: "see", code })
      .then((r) => (r.view.state === "wait" ? setInvite({ code, view: r.view }) : setTrouble(r.view.state === "gone" ? "gone" : "taken")))
      .catch((e) => setTrouble(e instanceof SmartError && e.status === 410 ? "gone" : "closed"));
  }, [open, resume, setTrouble]);

  // a link pasted into this same tab changes only the address: start over with it
  const idle = open && !seat;
  useEffect(() => {
    if (!idle) return;
    const changed = () => {
      if (SMART_CODE.test(location.hash.slice(1).toUpperCase())) location.reload();
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, [idle]);

  const enter = async (way: Way, c: SmartCoin, t: SmartTopic, code?: string) => {
    if (busy) return;
    setBusy(true);
    const id = SMART_COIN_ID.test(c.id) ? c.id : "";
    const seen = readSeen(t);
    const next: Omit<Seat, "code" | "token"> = { way, coin: { ...c, id }, topic: t, seen, since: performance.now() };
    try {
      await send(code ? { do: "join", code, coin: id } : { do: way === "find" ? "find" : "new", topic: t, coin: id, seen }, next);
    } catch (e) {
      leave(e instanceof SmartError && e.status === 410 ? "taken" : "closed");
    }
    setInvite(null);
    if (location.hash) history.replaceState(null, "", location.pathname);
    setBusy(false);
  };
  const pick = (c: SmartCoin) => {
    setCoin(c);
    setTrouble(null);
    if (invite) void enter("guest", c, invite.view.topic, invite.code);
  };

  const top = useRef<HTMLDivElement>(null);
  const step = seat && view ? `${seat.code}-${view.state === "wait" ? "wait" : "on"}` : !coin ? "hold" : "topic";
  // each step starts at its heading, for the eye and for a screen reader (not the first one, on load)
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    top.current?.querySelector<HTMLElement>("[data-head]")?.focus({ preventScroll: true });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  }, [step]);

  const say = open ? match.trouble : "closed";
  const playing = !!seat && !!view && view.state !== "wait" && view.state !== "gone";
  const mine = seat?.coin ?? coin;
  const iq = (k: "you" | "them") => (playing ? smartIq(smartSum(view.rows.map((r) => r[k])).points, view.rows.length) : 100);
  return (
    <>
      <SmartCurve
        you={mine && !busy ? { coin: mine, iq: iq("you") } : null}
        them={playing ? { coin: rival, iq: iq("them") } : null}
        waiting={!!seat && !playing}
        on={playing}
        won={playing && view.state === "done" && smartWon(view) === "win"}
      />
      <div className="sm-panel" ref={top}>
        {say && !seat ? (
          <p className="sm-note" role="status">
            {TROUBLE[say]}
          </p>
        ) : null}
        {playing ? (
          <SmartPlay match={match} seat={seat} view={view} them={rival} fresh={() => quit()} />
        ) : seat && view ? (
          <Waiting key={seat.code} seat={seat} near={view.near} lost={match.lost} go={(t) => { setTopic(t); move(t, readSeen(t)); }} stop={() => quit()} friend={() => { quit(); void enter("link", seat.coin, seat.topic); }} />
        ) : !coin || busy ? (
          <>
            {invite ? (
              <p className="sm-for sm-dare">
                <CoinMark coin={rival} />
                <span>
                  {rival.id ? `A ${rival.sym} holder` : "Someone"} challenges you on {topicName(invite.view.topic)}
                </span>
              </p>
            ) : null}
            <h2 className="sm-h" data-head="" tabIndex={-1}>
              What do you hold?
            </h2>
            <CoinPick onPick={pick} />
          </>
        ) : (
          <>
            <h2 className="sm-h" data-head="" tabIndex={-1} id="sm-topic">
              Pick a topic
            </h2>
            <ul className="sm-topics" aria-labelledby="sm-topic">
              {SMART_TOPICS.map((t) => (
                <li key={t.id}>
                  <button type="button" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}>
                    <b>{t.name}</b>
                  </button>
                </li>
              ))}
            </ul>
            <div className="sm-acts">
              <button type="button" className="sm-go" disabled={!open} onClick={() => void enter("find", coin, topic)}>
                Find an opponent
              </button>
              <button type="button" className="sm-alt" disabled={!open} onClick={() => void enter("link", coin, topic)}>
                Challenge a friend
              </button>
            </div>
            <p className="sm-for">
              <CoinMark coin={coin} />
              <span>Playing for {coin.sym}</span>
              <button type="button" className="sm-link" onClick={() => setCoin(null)}>
                Change
              </button>
            </p>
          </>
        )}
      </div>
      {open && (!playing || view.state === "done") ? <SmartBoard after={playing ? seat.code : ""} mine={mine?.id || null} /> : null}
    </>
  );
}

/** Nobody has joined yet: the link to send, or the search. */
function Waiting({ seat, near, lost, go, stop, friend }: { seat: Seat; near: SmartTopic | null; lost: boolean; go: (t: SmartTopic) => void; stop: () => void; friend: () => void }) {
  const [copied, setCopied] = useState(false);
  const [slow, setSlow] = useState<"" | "slow" | "none">("");
  const search = seat.way === "find";
  const again = seat.way === "again";
  // someone searching on another topic: said once this one has had its 30 seconds (Jesus, Dec 22, 2026)
  const other = search && slow === "slow" && near !== seat.topic ? near : null;
  useEffect(() => {
    if (!search) return;
    const been = performance.now() - seat.since;
    const a = setTimeout(() => setSlow("slow"), SLOW_MS - been);
    const b = setTimeout(() => setSlow("none"), SEARCH_MS - been);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [search, seat.since]);
  const url = `${location.origin}${location.pathname}#${seat.code}`;
  const text = `I hold ${seat.coin.sym}. Think your bag is smarter?\n\n1v1 me on ${topicName(seat.topic)}:`;
  const share = typeof navigator.share === "function";
  const copy = () =>
    navigator.clipboard
      ?.writeText(url)
      .then(() => setCopied(true))
      .catch(() => null);
  return (
    <>
      <p className="sm-n">
        <span>{topicName(seat.topic)}</span>
      </p>
      <h2 className="sm-h" data-head="" tabIndex={-1}>
        {search ? (slow ? `Nobody on ${topicName(seat.topic)} right now` : "Looking for an opponent") : again ? "Waiting for your opponent" : "Send your friend this link"}
      </h2>
      {search || again ? null : <input className="sm-url" readOnly aria-label="The link to your game" value={url.replace(/^https?:\/\/(www\.)?/, "")} onFocus={(e) => e.target.select()} />}
      {slow === "none" ? null : (
        <div className="sm-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      )}
      <p className="sm-wait2" role="status">
        {lost ? "Reconnecting" : search ? (other ? `Someone is waiting on ${topicName(other)}.` : slow === "slow" ? "Still looking. You can also challenge a friend." : slow ? "Challenge a friend, or try again later." : "The game starts when someone joins.") : again ? "The rematch starts when they accept." : "The game starts when they join. Keep this page open."}
      </p>
      <div className="sm-acts">
        {search ? (
          slow ? (
            <>
              {other ? (
                <button type="button" className="sm-go" onClick={() => go(other)}>
                  Play {topicName(other)}
                </button>
              ) : null}
              <button type="button" className={other ? "sm-alt" : "sm-go"} onClick={friend}>
                Challenge a friend
              </button>
            </>
          ) : null
        ) : again ? null : (
          <>
            {share ? (
              <button type="button" className="sm-go" onClick={() => void navigator.share({ text, url }).catch(() => null)}>
                Send the link
              </button>
            ) : null}
            <button type="button" className={share ? "sm-alt" : "sm-go"} onClick={copy}>
              {copied ? "Copied" : "Copy the link"}
            </button>
          </>
        )}
        <button type="button" className="sm-alt" onClick={stop}>
          {slow === "none" ? "Back" : "Cancel"}
        </button>
      </div>
    </>
  );
}
