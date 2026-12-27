"use client";

import { compact } from "@/lib/hub/format";
import type { Fact, Words } from "@/lib/hub/subnetFacts";
import { priceText } from "@/lib/hub/subnetView";
import { useUnit } from "./unit";

/** What someone deciding on a subnet asks, each answered in one line with the bar behind it. */
export default function SubnetFacts({ name, facts, taoUsd }: { name: string; facts: Fact[]; taoUsd: number | null }) {
  const unit = useUnit(taoUsd !== null);
  const amount = (tao: number, px = false) => {
    const v = unit === "usd" ? tao * taoUsd! : tao;
    if (px) return priceText(v, unit);
    return unit === "usd" ? `$${compact(v)}` : `${compact(v)} TAO`;
  };
  const say = (w: Words) => w.map((x) => (typeof x === "string" ? x : amount(x.tao, x.px))).join("");
  return (
    <section className="sf" aria-labelledby="sf-h">
      <h2 id="sf-h">What to know about {name}</h2>
      <div className="sf-g">
        {facts.map((f) => (
          <article key={f.key} data-tone={f.tone}>
            <header>
              <h3>{f.q}</h3>
              {f.tone ? <span className="sf-t">{f.tone === "good" ? "Good sign" : "Watch this"}</span> : null}
            </header>
            <p className="sf-a">{say(f.head)}</p>
            {f.parts ? (
              <>
                <div className="sf-bar" aria-hidden="true">
                  {f.parts.map((p) => (p.share > 0.001 ? <i key={p.label} data-c={p.tone} style={{ flexGrow: Math.max(p.share, 0.006) }} /> : null))}
                </div>
                <ul className="sf-key">
                  {f.parts.map((p) => (
                    <li key={p.label} data-c={p.tone}>{p.label}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {f.flows ? <Flows rows={f.flows} amount={amount} /> : null}
            {f.levels ? <Levels rows={f.levels} price={(t) => amount(t, true)} /> : null}
            <p className="sf-n">{say(f.note)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Flows({ rows, amount }: { rows: { label: string; tao: number }[]; amount: (tao: number) => string }) {
  const most = Math.max(...rows.map((r) => Math.abs(r.tao)), 1e-9);
  return (
    <dl className="sf-flow">
      {rows.map((r) => (
        <div key={r.label} className={r.tao >= 0 ? "up" : "dn"}>
          <dt>{r.label}</dt>
          <dd aria-hidden="true"><i style={{ width: `${(Math.abs(r.tao) / most) * 50}%` }} /></dd>
          <dd>{`${r.tao >= 0 ? "+" : "-"}${amount(Math.abs(r.tao))}`}</dd>
        </div>
      ))}
    </dl>
  );
}

function Levels({ rows, price }: { rows: { label: string; tao: number }[]; price: (tao: number) => string }) {
  const most = Math.max(...rows.map((r) => r.tao), 1e-9);
  return (
    <dl className="sf-lv">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd aria-hidden="true"><i style={{ width: `${(r.tao / most) * 100}%` }} /></dd>
          <dd>{price(r.tao)}</dd>
        </div>
      ))}
    </dl>
  );
}
