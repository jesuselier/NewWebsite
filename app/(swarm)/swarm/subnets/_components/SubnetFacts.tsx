"use client";

import { levelOf, type ScoreCard, type ScoreKey } from "@/lib/hub/holdScore";
import type { Fact } from "@/lib/hub/subnetFacts";
import { Meter, ToneKey } from "./Mark";
import { useSay } from "./say";
import Score from "./Score";
import type { Tile } from "./SubnetTiles";
import { useNow } from "./useNow";

const SCORED: readonly string[] = ["revenue", "price", "inflation", "team", "holders", "posts", "flow", "pool", "removal"] satisfies ScoreKey[];

/** What someone deciding on a subnet asks: its score, then one line a question: a number and a bar. The words are one tap away. */
export default function SubnetFacts({ netuid, name, score, scores, facts, tiles, server }: { netuid: number; name: string; score: ScoreCard | null; /** The scoreboard's address. */ scores: string; facts: Fact[]; tiles: Tile[]; server: { tao: number | null; taoUsd: number | null; at: number } }) {
  // the same live price as the top of the page
  const live = useNow(netuid, server);
  const { say } = useSay(live.tao && live.usd !== null ? live.usd / live.tao : server.taoUsd);
  const fact = (key: string) => facts.find((f) => f.key === key);
  // who the miners are is one of the page's plain numbers (its tile), not part of the score
  const rows = [
    ...(score?.parts ?? []).filter((p) => p.key !== "posts" || p.tone).map((p) => ({ key: p.key as string, label: p.label, w: fact(p.key)?.value ?? p.w, sub: fact(p.key)?.sub, tone: p.tone, level: p.level })),
    ...facts.filter((f) => f.key !== "miners" && (!score || !SCORED.includes(f.key))).map((f) => ({ key: f.key as string, label: f.label, w: f.value, sub: f.sub, tone: f.tone, level: levelOf(f.tone, null) })),
  ];
  return (
    <section className="sf" aria-labelledby="sf-h">
      <header className="sf-top">
        <h2 id="sf-h">{name} at a glance</h2>
        <ToneKey />
      </header>
      <div className="sf-g">
        {score ? <Score card={score} href={scores} /> : null}
        {rows.length ? <ul className="sf-list">
          {rows.map((r) => (
            <li key={r.key}>
              <span className="sf-l"><b>{r.label}</b>{r.sub ? <i>{say(r.sub)}</i> : null}</span>
              <strong data-hot={(r.key === "posts" && r.tone === "risk") || undefined}>{say(r.w)}</strong>
              <Meter tone={r.tone} level={r.level} />
            </li>
          ))}
        </ul> : null}
      </div>
      <details className="hr">
        <summary>What these mean</summary>
        <dl className="sf-why">
          {facts.map((f) => (
            <div key={f.key}><dt>{f.label}</dt><dd>{say(f.note)}</dd></div>
          ))}
          {facts.some((f) => f.key === "holders") ? <div><dt>Team or whale</dt><dd>A team wallet is tied to the team on the chain: it owns the subnet or its main key, may move the owner&rsquo;s money, or carries the team&rsquo;s name or site. Nothing on the chain ties a whale to the team.</dd></div> : null}
          {tiles.map((t) => (
            <div key={t.label}><dt>{t.label}</dt><dd>{t.note}.</dd></div>
          ))}
        </dl>
      </details>
    </section>
  );
}
