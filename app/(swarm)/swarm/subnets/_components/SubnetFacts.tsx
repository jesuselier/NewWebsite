"use client";

import { levelOf, ON_TOP, SCORE_PARTS, VERDICTS, type ScoreCard, type ScoreKey } from "@/lib/hub/holdScore";
import type { Fact } from "@/lib/hub/subnetFacts";
import { Meter } from "./Mark";
import { useSay } from "./say";
import { Ring } from "./Score";
import Term from "./Term";
import { useNow } from "./useNow";

const SCORED: readonly string[] = ["revenue", "price", "inflation", "team", "holders", "posts", "code", "flow", "pool", "removal"] satisfies ScoreKey[];

/** What someone deciding on a subnet asks: its score, then one line a question: a number and a bar. What a line means is a tap on its label away. */
export default function SubnetFacts({ netuid, score, scores, facts, server }: { netuid: number; score: ScoreCard | null; /** The scoreboard's address. */ scores: string; facts: Fact[]; server: { tao: number | null; taoUsd: number | null; at: number } }) {
  // the same live price as the top of the page
  const live = useNow(netuid, server);
  const { say } = useSay(live.tao && live.usd !== null ? live.usd / live.tao : server.taoUsd);
  const fact = (key: string) => facts.find((f) => f.key === key);
  const note = (key: string) => (fact(key) ? say(fact(key)!.note) : SCORE_PARTS.find((p) => p.key === key)?.rule);
  // who the miners are is one of the page's plain numbers (its tile), not part of the score
  const rows = [
    ...(score?.parts ?? []).filter((p) => !ON_TOP.includes(p.key) || p.x !== null).map((p) => ({ key: p.key as string, label: p.label, w: fact(p.key)?.value ?? p.w, sub: fact(p.key)?.sub, tone: p.tone, level: p.level })),
    ...facts.filter((f) => f.key !== "miners" && (!score || !SCORED.includes(f.key))).map((f) => ({ key: f.key as string, label: f.label, w: f.value, sub: f.sub, tone: f.tone, level: levelOf(f.tone, null) })),
  ];
  return (
    <>
      {score ? (
        <section className="sf-so" data-room="score" aria-labelledby="sf-s">
          <Ring score={score.score} verdict={score.verdict} />
          <p><span id="sf-s">Trade or Hold</span><strong>{VERDICTS[score.verdict]}</strong>{score.why ? <em>{score.why}</em> : null}<a href={scores}>See every score</a></p>
        </section>
      ) : null}
      {rows.length ? (
        <section className="sf" data-room="score" aria-labelledby="sf-h">
          <h2 id="sf-h">Score breakdown</h2>
          <ul className="sf-list">
            {rows.map((r) => (
              <li key={r.key}>
                <span className="sf-l"><b><Term label={r.label}>{note(r.key)}</Term></b>{r.sub ? <i>{say(r.sub)}</i> : null}</span>
                <strong data-hot={(r.key === "posts" && r.tone === "risk") || undefined}>{say(r.w)}</strong>
                <Meter tone={r.tone} level={r.level} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
