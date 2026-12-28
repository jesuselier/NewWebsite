"use client";

import type { Fact, Part } from "@/lib/hub/subnetFacts";
import type { ScoreCard } from "@/lib/hub/holdScore";
import Mark, { TONES, ToneKey } from "./Mark";
import { useSay } from "./say";
import Score from "./Score";
import type { Tile } from "./SubnetTiles";
import { useNow } from "./useNow";

/** What someone deciding on a subnet asks: a number, its colour and a picture each. The words are one tap away. */
export default function SubnetFacts({ netuid, name, score, scores, facts, tiles, server }: { netuid: number; name: string; score: ScoreCard | null; /** The scoreboard's address. */ scores: string; facts: Fact[]; tiles: Tile[]; server: { tao: number | null; taoUsd: number | null; at: number } }) {
  // the same live price as the top of the page, so "Now" never disagrees with it
  const live = useNow(netuid, server);
  const { amount, say } = useSay(live.tao && live.usd !== null ? live.usd / live.tao : server.taoUsd);
  return (
    <section className="sf" aria-labelledby="sf-h">
      <header className="sf-top">
        <h2 id="sf-h">{name} at a glance</h2>
        <ToneKey />
      </header>
      <div className="sf-g">
        {score ? <Score card={score} href={scores} /> : null}
        {facts.map((f) => (
          <article key={f.key} data-tone={f.tone}>
            <h3>{f.label}</h3>
            {f.tone ? <Mark tone={f.tone} /> : null}
            <p>
              {say(f.value)}
              {f.tone ? <span className="sr-only">{`, ${TONES.find((t) => t.tone === f.tone)!.word}`}</span> : null}
            </p>
            {f.parts ? <Bar parts={f.parts} /> : null}
            {f.drop ? (
              <Bar
                parts={[{ label: `After ${amount((live.tao ?? f.drop.now) * (1 - f.drop.fall), true)}`, share: 1 - f.drop.fall, c: "g" }, { label: `Now ${amount(live.tao ?? f.drop.now, true)}`, share: f.drop.fall, c: "t" }]}
                ends
              />
            ) : null}
            {f.flows ? <Flows rows={f.flows} amount={amount} /> : null}
            {f.rank !== undefined ? (
              <div className="sf-pic">
                <div className="sf-rank" aria-hidden="true"><i style={{ left: `${Math.min(97, Math.max(3, f.rank * 100))}%` }} /></div>
                <ul className="sf-key ends"><li>Next out</li><li>Safest</li></ul>
              </div>
            ) : null}
          </article>
        ))}
      </div>
      <details className="hr">
        <summary>What these mean</summary>
        <dl className="sf-why">
          {facts.map((f) => (
            <div key={f.key}><dt>{f.label}</dt><dd>{say(f.note)}</dd></div>
          ))}
          {tiles.map((t) => (
            <div key={t.label}><dt>{t.label}</dt><dd>{t.note}.</dd></div>
          ))}
        </dl>
      </details>
    </section>
  );
}

/** A whole and its parts; `ends`: the two labels stand at the bar's two ends and name points on it, not parts. */
function Bar({ parts, ends }: { parts: Part[]; ends?: boolean }) {
  return (
    <div className="sf-pic">
      <div className="sf-bar" aria-hidden="true">
        {parts.map((p) => (p.share > 0.001 ? <i key={p.label} data-c={p.c} style={{ flexGrow: Math.max(p.share, 0.012) }} /> : null))}
      </div>
      <ul className={ends ? "sf-key ends" : "sf-key"}>
        {parts.map((p) => (
          <li key={p.label} data-c={ends ? undefined : p.c}>{p.label}</li>
        ))}
      </ul>
    </div>
  );
}

function Flows({ rows, amount }: { rows: { label: string; tao: number }[]; amount: (tao: number) => string }) {
  const most = Math.max(...rows.map((r) => Math.abs(r.tao)), 1e-9);
  return (
    <dl className="sf-pic sf-flow">
      {rows.map((r) => (
        <div key={r.label} className={r.tao >= 0 ? "up" : "dn"}>
          <dt>{r.label}</dt>
          <dd aria-hidden="true"><i style={{ width: `${Math.max((Math.abs(r.tao) / most) * 100, 2)}%` }} /></dd>
          <dd>{`${r.tao >= 0 ? "+" : "-"}${amount(Math.abs(r.tao))}`}</dd>
        </div>
      ))}
    </dl>
  );
}
