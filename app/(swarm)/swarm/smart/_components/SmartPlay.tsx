import { useEffect, useRef, useState } from "react";
import { SMART_ROUND, SMART_SECONDS, smartIq, smartShareText, smartSum, smartTitle, smartWon, topicName, type SmartCoin, type SmartGiven, type SmartNow, type SmartPast, type SmartView } from "@/lib/hub/smart";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { CoinMark } from "./CoinPick";
import { smartCard } from "./smartCard";
import type { Seat, useMatch } from "./useMatch";

const SEEN = "swarm-smart-seen-v1";
function keepSeen(id: string) {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) || "[]");
    const seen = new Set<string>(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
    // the latest last: a question comes round again only after the others of its kind
    seen.delete(id);
    seen.add(id);
    localStorage.setItem(SEEN, JSON.stringify([...seen]));
  } catch {
    // private mode: a question may come round again
  }
}

type Props = { match: ReturnType<typeof useMatch>; seat: Seat; view: SmartView; them: SmartCoin; fresh: () => void };

/** A match with both players in it: who is playing, the five questions, how it ended. The server's clock runs it. */
export default function SmartPlay({ match, seat, view, them, fresh }: Props) {
  const { send, serverNow, lost } = match;
  const [t, setT] = useState(view.now);
  const [tapped, setTapped] = useState<{ q: string; pick: number } | null>(null);
  const on = view.state === "play" || (view.state === "done" && t < view.at + 4000);
  useEffect(() => {
    if (!on) return;
    const tick = () => setT(serverNow());
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [on, serverNow]);
  const { cur, last } = view;
  const live = cur && t >= cur.open ? cur : null;
  const liveId = live?.id;
  useEffect(() => {
    if (liveId) keepSeen(liveId);
  }, [liveId]);

  const answer = async (q: SmartNow, pick: number) => {
    const key = `${seat.code}${q.n}`;
    if (q.you !== null || tapped?.q === key) return;
    setTapped({ q: key, pick });
    // an answer lost on the way is sent again while the question is open
    for (let i = 0; i < 4; i++) {
      try {
        await send({ do: "answer", code: seat.code, token: seat.token, n: q.n, pick });
        return;
      } catch {
        if (serverNow() > q.close) return;
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  };

  // a first player who is not back to start the game: the second one gets a way out
  const held = view.state === "meet" && !view.host;
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setStuck(true), 5000);
    return () => {
      clearTimeout(timer);
      setStuck(false);
    };
  }, [held]);

  const me = seat.coin;
  const same = them.id === me.id;
  const name = !them.id ? "Mystery" : them.sym;
  if (view.state === "done" && !on) return <Result match={match} seat={seat} view={view} them={them} fresh={fresh} />;
  if (view.state === "meet" || (!live && !last)) {
    const left = cur ? Math.max(1, Math.ceil((cur.open - t) / 1000)) : 0;
    return (
      <>
        <p className="sm-n">
          <span>{topicName(view.topic)}</span>
        </p>
        <h2 className="sr-only" data-head="" tabIndex={-1}>
          {me.sym} against {them.sym}
        </h2>
        <div className="sm-vs" aria-hidden="true">
          <Player coin={me} label="You" />
          <span>vs</span>
          <Player coin={them} label={same ? "Them" : "Opponent"} />
        </div>
        <p className="sm-count" role="status">
          {cur ? (left > 3 ? "Get ready" : `Starts in ${left}`) : view.host ? "Get ready" : "Waiting for them to come back"}
        </p>
        {stuck ? (
          <div className="sm-acts">
            <button type="button" className="sm-alt" onClick={fresh}>
              Leave
            </button>
          </div>
        ) : null}
      </>
    );
  }
  const sum = (k: "you" | "them") => smartSum(view.rows.map((r) => r[k])).points;
  const shown: SmartNow | SmartPast = live ?? last!;
  const past = live ? null : last!;
  return (
    <>
      <div className="sm-bar">
        <p>
          <CoinMark coin={me} />
          <b>{sum("you").toLocaleString("en-US")}</b>
          <span>You</span>
        </p>
        <p className="sm-n">
          {shown.n + 1} of {SMART_ROUND}
        </p>
        <p className="them" data-in={live?.them || undefined}>
          <CoinMark coin={them} />
          <b>{sum("them").toLocaleString("en-US")}</b>
          <span>{live?.them ? "Answered" : same ? "Them" : name}</span>
        </p>
      </div>
      <Asked key={`${seat.code}${shown.n}`} q={shown} live={live} past={past} tapped={tapped?.q === `${seat.code}${shown.n}` ? tapped.pick : null} name={same || !them.id ? "Them" : them.sym} now={serverNow} onAnswer={answer}>
        {lost ? "Reconnecting" : live ? (live.you !== null || tapped?.q === `${seat.code}${live.n}` ? `Waiting for ${same ? "them" : them.id ? them.sym : "them"}` : "") : cur ? `Next question in ${Math.max(1, Math.ceil((cur.open - t) / 1000))}` : "The score is next"}
      </Asked>
    </>
  );
}

function Player({ coin, label }: { coin: SmartCoin; label: string }) {
  return (
    <div className="sm-player">
      <CoinMark coin={coin} />
      <b>{coin.id || !coin.sym.includes(" ") ? coin.sym : "Mystery"}</b>
      <small>{label}</small>
    </div>
  );
}

/** One question: open, answered and waiting, or settled with both answers shown. */
function Asked({ q, live, past, tapped, name, now, onAnswer, children }: { q: SmartNow | SmartPast; live: SmartNow | null; past: SmartPast | null; tapped: number | null; name: string; now: () => number; onAnswer: (q: SmartNow, pick: number) => void; children: string }) {
  const head = useRef<HTMLHeadingElement>(null);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  // the clock's bar starts where the server's clock is
  const openAt = live?.open;
  useEffect(() => {
    if (openAt !== undefined && bar.current) bar.current.style.animationDelay = `${Math.min(0, openAt - now())}ms`;
  }, [openAt, now]);
  const mine = past ? past.you.pick : (live!.you ?? tapped);
  const right = past ? past.right : live!.right;
  const done = !!past || mine !== null;
  const ok = right !== null && mine === right;
  const why = past ? past.why : live!.why;
  return (
    <>
      <div className="sm-clock" aria-hidden="true">
        <i ref={bar} style={{ animationDuration: `${SMART_SECONDS}s`, animationPlayState: done ? "paused" : "running" }} />
      </div>
      <h2 className="sm-q" data-head="" tabIndex={-1} ref={head}>
        {q.q}
      </h2>
      <ul className="sm-answers">
        {q.answers.map((a, i) => {
          const who = [mine === i ? "You" : "", past && past.them.pick === i ? name : ""].filter(Boolean);
          return (
            <li key={a}>
              <button type="button" aria-disabled={done} data-is={right !== null ? (i === right ? "right" : i === mine || past?.them.pick === i ? "wrong" : "rest") : mine === i ? "mine" : done ? "rest" : undefined} onClick={() => (live && !done ? onAnswer(live, i) : undefined)}>
                <span>{a}</span>
                {who.length ? <small>{who.join(" and ")}</small> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="sm-why" role="status">
        {right !== null ? (
          <p>
            <b>{ok ? "Right" : mine === null ? "Time ran out" : "Not quite"}.</b> {why}
          </p>
        ) : null}
      </div>
      <p className="sm-next">{children}</p>
    </>
  );
}

const iqOf = (rows: readonly SmartGiven[]) => smartIq(smartSum(rows).points, rows.length);

function Result({ match, seat, view, them, fresh }: { match: Props["match"]; seat: Seat; view: SmartView; them: SmartCoin; fresh: () => void }) {
  const me = seat.coin;
  const won = smartWon(view);
  const you = smartSum(view.rows.map((r) => r.you));
  const other = smartSum(view.rows.map((r) => r.them));
  const [card, setCard] = useState<{ url: string; file: File } | null>(null);
  const [asked, setAsked] = useState(false);
  const { rows, topic } = view;
  const drawn = JSON.stringify([rows.map((r) => [r.you.ok, r.them.ok, r.you.points, r.them.points]), view.left, me, them]);
  const still = useRef({ me, them, topic, view });
  useEffect(() => {
    still.current = { me, them, topic, view };
  });
  useEffect(() => {
    let gone = false;
    let url = "";
    const s = still.current;
    void smartCard(s.topic, smartWon(s.view), { coin: s.me, iq: iqOf(s.view.rows.map((r) => r.you)) }, { coin: s.them, iq: iqOf(s.view.rows.map((r) => r.them)) }).then((blob) => {
      if (!blob || gone) return;
      url = URL.createObjectURL(blob);
      setCard({ url, file: new File([blob], "swarm-smart.png", { type: "image/png" }) });
    });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [drawn]);
  const again = async () => {
    if (asked) return;
    setAsked(true);
    try {
      await match.send({ do: "again", code: seat.code, token: seat.token }, { ...seat, way: "again", since: performance.now() });
    } catch {
      match.leave("gone");
    }
  };
  const text = smartShareText(me, them, view, `${SWARM_ORIGIN}/smart`);
  const onX = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  const withPicture = !!card && !!navigator.canShare?.({ files: [card.file] });
  const name = !them.id || them.id === me.id ? "Your opponent" : them.sym;
  return (
    <>
      <p className="sm-n">
        <span>{topicName(topic)}</span>
      </p>
      <h2 className="sm-score" data-head="" tabIndex={-1}>
        {won === "win" ? "You win" : won === "loss" ? "You lose" : "It's a tie"}
      </h2>
      <p className="sm-iq">
        <b>{smartIq(you.points, rows.length)}</b>
        <span>Your crypto IQ</span>
      </p>
      <p className="sm-grade">
        {view.left === "them" ? `${name} left the game. ` : view.left === "you" ? "You stopped answering. " : ""}
        {you.points.toLocaleString("en-US")} to {other.points.toLocaleString("en-US")} points. {you.right} of {SMART_ROUND} right.
      </p>
      <div className="sm-card">
        {card ? (
          // the picture just drawn in this browser
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.url} alt={`${smartTitle(me, them, won)}. Crypto IQ ${smartIq(you.points, rows.length)} to ${smartIq(other.points, rows.length)}.`} width={1200} height={630} />
        ) : null}
      </div>
      {view.again ? (
        <p className="sm-wait2" role="status">
          {name} wants a rematch.
        </p>
      ) : null}
      <div className="sm-acts">
        {view.left ? null : (
          <button type="button" className="sm-go" onClick={() => void again()}>
            {view.again ? "Accept the rematch" : "Rematch"}
          </button>
        )}
        <a className={view.left ? "sm-go" : "sm-alt"} href={onX} target="_blank" rel="noopener noreferrer">
          Post on X
        </a>
        {withPicture ? (
          <button type="button" className="sm-alt" onClick={() => void navigator.share({ files: [card!.file], text }).catch(() => null)}>
            Share the picture
          </button>
        ) : card ? (
          <a className="sm-alt" href={card.url} download="swarm-smart.png">
            Save the picture
          </a>
        ) : null}
        <button type="button" className="sm-alt" onClick={fresh}>
          New opponent
        </button>
      </div>
    </>
  );
}
