"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SMART_ROUND,
  SMART_SECONDS,
  SMART_TOPICS,
  smartRound,
  smartScore,
  smartShareText,
  smartTally,
  type SmartAnswer,
  type SmartAsk,
  type SmartCoin,
  type SmartTopic,
} from "@/lib/hub/smart";
import { SWARM_ORIGIN } from "@/lib/swarm";
import CoinPick, { CoinMark } from "./CoinPick";
import { smartCard } from "./smartCard";

const SEEN = "swarm-smart-seen-v1";
const SHARE_URL = `${SWARM_ORIGIN}/smart`;

function readSeen(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) || "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function keepSeen(round: readonly SmartAsk[], topic: SmartTopic) {
  try {
    const seen = readSeen();
    // a topic played right through starts again
    if (round.some((a) => seen.has(a.id))) for (const id of [...seen]) if (id.startsWith(`${topic}-`)) seen.delete(id);
    for (const a of round) seen.add(a.id);
    localStorage.setItem(SEEN, JSON.stringify([...seen]));
  } catch {
    // private mode: a second round may repeat a question
  }
}

type Play = { topic: SmartTopic; round: SmartAsk[]; at: number; given: SmartAnswer[] };

/**
 * The quiz: what do you hold, a topic, five questions of 15 seconds, the score. All of it runs in the browser: nobody
 * signs up, and no answer or coin is sent anywhere (the coin search asks CoinGecko, and says no more than what is typed).
 */
export default function SmartGame() {
  const [coin, setCoin] = useState<SmartCoin | null>(null);
  const [play, setPlay] = useState<Play | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const step = !coin ? "hold" : !play ? "topic" : play.at < SMART_ROUND ? `q${play.at}` : "done";
  // each step starts at its heading, for the eye and for a screen reader (not the first one, on load)
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    const h = top.current?.querySelector<HTMLElement>("[data-head]");
    h?.focus({ preventScroll: true });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  }, [step]);

  const start = (topic: SmartTopic) => {
    const round = smartRound(topic, readSeen(), Math.random);
    keepSeen(round, topic);
    setPlay({ topic, round, at: 0, given: [] });
  };
  const answer = useCallback((a: SmartAnswer) => setPlay((p) => (p && p.given.length === p.at ? { ...p, given: [...p.given, a] } : p)), []);
  const next = () => setPlay((p) => p && { ...p, at: p.at + 1 });

  return (
    <div className="sm-panel" ref={top}>
      {!coin ? (
        <>
          <h2 className="sm-h" data-head="" tabIndex={-1}>
            What do you hold?
          </h2>
          <CoinPick onPick={setCoin} />
        </>
      ) : !play ? (
        <>
          <h2 className="sm-h" data-head="" tabIndex={-1}>
            Pick a topic
          </h2>
          <ul className="sm-topics">
            {SMART_TOPICS.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => start(t.id)}>
                  <b>{t.name}</b>
                  <span>{t.line}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="sm-for">
            <CoinMark coin={coin} />
            <span>Playing for {coin.sym}</span>
            <button type="button" className="sm-link" onClick={() => setCoin(null)}>
              Change
            </button>
          </p>
        </>
      ) : play.at < SMART_ROUND ? (
        <Question key={play.at} ask={play.round[play.at]} n={play.at} given={play.given[play.at]} onAnswer={answer} onNext={next} />
      ) : (
        <Result coin={coin} play={play} again={() => start(play.topic)} topics={() => setPlay(null)} />
      )}
    </div>
  );
}

function Question({ ask, n, given, onAnswer, onNext }: { ask: SmartAsk; n: number; given?: SmartAnswer; onAnswer: (a: SmartAnswer) => void; onNext: () => void }) {
  const from = useRef(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const open = !given;
  useEffect(() => {
    if (!open) {
      nextRef.current?.focus({ preventScroll: true });
      return;
    }
    from.current = performance.now();
    const bell = setTimeout(() => onAnswer({ pick: null, ms: SMART_SECONDS * 1000 }), SMART_SECONDS * 1000);
    return () => clearTimeout(bell);
  }, [open, onAnswer]);
  // an event's own time is on performance.now()'s clock
  const pick = (i: number, at: number) => {
    if (open) onAnswer({ pick: i, ms: at - from.current });
  };
  const verdict = given ? (given.pick === ask.right ? "Right" : given.pick === null ? "Time ran out" : "Not quite") : "";
  return (
    <>
      <p className="sm-n">
        <span>
          Question {n + 1} of {SMART_ROUND}
        </span>
      </p>
      <div className="sm-clock" aria-hidden="true">
        <i style={{ animationDuration: `${SMART_SECONDS}s`, animationPlayState: open ? "running" : "paused" }} />
      </div>
      <h2 className="sm-q" data-head="" tabIndex={-1}>
        {ask.q}
      </h2>
      <ul className="sm-answers">
        {ask.answers.map((a, i) => (
          <li key={a}>
            <button type="button" aria-disabled={!open} data-is={given ? (i === ask.right ? "right" : i === given.pick ? "wrong" : "rest") : undefined} onClick={(e) => pick(i, e.timeStamp)}>
              {a}
            </button>
          </li>
        ))}
      </ul>
      <div className="sm-why" role="status">
        {given ? (
          <p>
            <b>{verdict}.</b> {ask.why}
          </p>
        ) : null}
      </div>
      {given ? (
        <button type="button" className="sm-go" ref={nextRef} onClick={onNext}>
          {n + 1 < SMART_ROUND ? "Next question" : "See my score"}
        </button>
      ) : null}
    </>
  );
}

function Result({ coin, play, again, topics }: { coin: SmartCoin; play: Play; again: () => void; topics: () => void }) {
  const { topic, round, given } = play;
  const score = smartScore(round, given);
  const right = round.map((a, i) => given[i]?.pick === a.right);
  const [card, setCard] = useState<{ url: string; file: File } | null>(null);
  const marks = right.join();
  useEffect(() => {
    let gone = false;
    let url = "";
    void smartCard(coin, topic, smartScore(round, given), marks.split(",").map((m) => m === "true")).then((blob) => {
      if (!blob || gone) return;
      url = URL.createObjectURL(blob);
      setCard({ url, file: new File([blob], "swarm-smart.png", { type: "image/png" }) });
    });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [coin, topic, round, given, marks]);
  const text = smartShareText(coin, topic, score);
  const onX = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(SHARE_URL)}`;
  const withPicture = !!card && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [card.file] });
  return (
    <>
      <p className="sm-n">
        <span>{SMART_TOPICS.find((t) => t.id === topic)!.name}</span>
      </p>
      <h2 className="sm-score" data-head="" tabIndex={-1}>
        {score.right} of {SMART_ROUND}
      </h2>
      <p className="sm-grade">
        {score.grade}. {smartTally(score)}.
      </p>
      <div className="sm-card">
        {card ? (
          // the picture just drawn in this browser
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.url} alt={`${coin.sym} holder, ${score.right} of ${SMART_ROUND} right`} width={1200} height={630} />
        ) : null}
      </div>
      <div className="sm-acts">
        {withPicture ? (
          <button type="button" className="sm-go" onClick={() => void navigator.share({ files: [card!.file], text: `${text} ${SHARE_URL}` }).catch(() => null)}>
            Share my score
          </button>
        ) : null}
        <a className={withPicture ? "sm-alt" : "sm-go"} href={onX} target="_blank" rel="noopener noreferrer">
          Post on X
        </a>
        {card && !withPicture ? (
          <a className="sm-alt" href={card.url} download="swarm-smart.png">
            Save the picture
          </a>
        ) : null}
        <button type="button" className="sm-alt" onClick={again}>
          Play again
        </button>
        <button type="button" className="sm-alt" onClick={topics}>
          New topic
        </button>
      </div>
    </>
  );
}
