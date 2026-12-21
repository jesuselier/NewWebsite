import { useRef } from "react";
import { clock, dayLabel, midnightOf } from "@/lib/hub/burns";
import { GAMMA_SINCE, gammaUsd, spentPct, type GammaView } from "@/lib/hub/gamma";
import { gammaGlow } from "@/lib/hub/charts/gammaShader";
import GammaField from "./GammaField";

/**
 * The page's headline: every dollar of gamma bought since the count began (GAMMA_SINCE), how much of it is spent (a bar and its two
 * amounts), and today, the last 7 days and the users beside it, with the time the chain was read. One plain sentence
 * says what gamma is: most readers have not met the word. Behind it, the glowing core (GammaField.tsx).
 */
export default function GammaHero({ view }: { view: GammaView }) {
  const { at, users, bought, spent, bars } = view;
  const words = useRef<HTMLDivElement>(null);
  const pct = spentPct(view);
  const today = bars.at(-1);
  const week = bars.length >= 7 && bars.slice(-7).every((b) => b.days === 1) ? bars.slice(-7).reduce((a, b) => a + b.bought, 0) : null;
  const figures = [
    today?.open && today.days === 1 ? { k: "Today", v: gammaUsd(today.bought) } : null,
    week !== null ? { k: "Last 7 days", v: gammaUsd(week) } : null,
    users > 0 ? { k: "Users", v: users.toLocaleString("en-US") } : null,
  ].filter((x) => x !== null);
  return (
    <section className="gh" aria-labelledby="gamma-h1">
      <div className="gh-glow" aria-hidden="true" />
      <GammaField bought={bought} glow={gammaGlow(bars.filter((b) => !b.open).map((b) => b.bought / b.days))} words={words} />
      <div className="gh-in" ref={words}>
        <h1 className="gh-h1" id="gamma-h1">
          Gamma bought on Bittensor
        </h1>
        <p className="gh-n">{gammaUsd(bought)}</p>
        <div className="gh-m">
          <div className="gh-mt" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
          <p className="gh-mk">
            <span>
              <i className="ga-key spent" aria-hidden="true" />
              Spent <b>{gammaUsd(spent)}</b>
            </span>
            <span>
              <i className="ga-key left" aria-hidden="true" />
              Not spent yet <b>{gammaUsd(bought - spent)}</b>
            </span>
          </p>
        </div>
        <dl className="gh-trio">
          {figures.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>{f.v}</dd>
            </div>
          ))}
        </dl>
        <p className="gh-what">Gamma is prepaid credit for a subnet&rsquo;s services. Each $1 is made by burning $1 of that subnet&rsquo;s token.</p>
        <p className="gh-at">
          Counted from {dayLabel(midnightOf(GAMMA_SINCE))}, as of {dayLabel(at)}, {clock(at)} UTC
        </p>
      </div>
    </section>
  );
}
