import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { blockText, dayLabel, heroParts, midnightOf, stamp, tau } from "@/lib/hub/burns";
import { num as whole } from "@/lib/hub/format";
import { GAMMA_SINCE, gammaUsd, spentPct, type GammaView } from "@/lib/hub/gamma";
import { gammaGlow } from "@/lib/hub/charts/gammaShader";
import GammaField from "./GammaField";
import { useLiveBlock } from "./useLiveBlock";

/** The total's roll from the old one to the new one, as the burns page's number does. */
const ROLL_MS = 800;

/**
 * The page's headline, set as the burns page's is (Jesus, Dec 22, 2026: "put the amount in TAO and replicate the
 * formatting from the burn page, the dollar amount under it", "just put a since", "with the live block on the top", "the
 * bar near the bottom"): the pill with the chain's block, the h1, everything bought since the count began in TAO, its
 * dollars, three key numbers, and how much of it is spent, over the core and its floor (GammaField.tsx). The server
 * renders the numbers of its own reading, whose block and time the pill names; the browser puts the chain's newest block
 * there. When gamma is bought (`buys`, GammaBoard.tsx) a wave runs over the floor; the total rolls up to its new value.
 */
export default function GammaHero({ view, buys }: { view: GammaView; buys: number }) {
  const { users, bought, spent, tao, bars } = view;
  const live = useLiveBlock();
  const block = Math.max(live ?? 0, view.block);
  const words = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLParagraphElement>(null);
  const int = useRef<HTMLSpanElement>(null);
  const dec = useRef<HTMLSpanElement>(null);
  // the total's text is the server's at first and then written by the roll below, so React never touches it after
  const [first] = useState(() => heroParts(tao));
  const shown = useRef(tao);
  // before the paint that shows the new dollars, so the two never disagree on screen
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = tao;
    const el = num.current;
    const i = int.current;
    const d = dec.current;
    if (from === tao || !el || !i || !d) return;
    const put = (v: number) => {
      const p = heroParts(v);
      if (i.textContent !== p.int) i.textContent = p.int;
      if (d.textContent !== p.frac) d.textContent = p.frac;
      el.style.setProperty("--n", String(p.len));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      put(tao);
      return;
    }
    el.classList.add("hot");
    const t0 = performance.now();
    let raf = requestAnimationFrame(function roll(t: number) {
      const k = Math.min(1, Math.max(0, (t - t0) / ROLL_MS));
      put(from + (tao - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(roll);
      else el.classList.remove("hot");
    });
    return () => {
      cancelAnimationFrame(raf);
      put(tao);
      el.classList.remove("hot");
    };
  }, [tao]);
  const pct = spentPct(view);
  const today = bars.at(-1);
  const week = bars.length >= 7 && bars.slice(-7).every((b) => b.days === 1) ? bars.slice(-7).reduce((a, b) => a + b.tao, 0) : null;
  const figures = [
    today?.open && today.days === 1 ? { k: "Bought today", v: tau(today.tao, 1), tau: true } : null,
    week !== null ? { k: "Last 7 days", v: tau(week, 0), tau: true } : null,
    users > 0 ? { k: "Users", v: whole(users), tau: false } : null,
  ].filter((x) => x !== null);
  return (
    <section className="gh" aria-labelledby="gamma-h1">
      <div className="gh-glow" aria-hidden="true" />
      <GammaField buys={buys} glow={gammaGlow(bars.filter((b) => !b.open).map((b) => b.bought / b.days))} words={words} />
      <div className="gh-in" ref={words}>
        <p className="gh-pill">
          {live ? (
            <>
              <span className="gh-pip" aria-hidden="true" />
              <span>Live</span>
              <span className="gh-sep" aria-hidden="true" />
            </>
          ) : null}
          <span>
            Block <span className="num">{blockText(block)}</span>
          </span>
          {live ? null : <span>{` · ${stamp(view.at)}`}</span>}
        </p>
        <h1 className="gh-h1" id="gamma-h1">
          Gamma Bought on Bittensor
        </h1>
        <p className="gh-n" ref={num} style={{ "--n": first.len } as CSSProperties}>
          <span className="gh-int" ref={int}>
            {first.int}
          </span>
          <span className="gh-dec" ref={dec}>
            {first.frac}
          </span>
          <span className="gh-tau">τ</span>
        </p>
        <p className="gh-since">
          <span className="gh-usd">{gammaUsd(bought)}</span>
          <span>since {dayLabel(midnightOf(GAMMA_SINCE))}</span>
        </p>
        <dl className="gh-trio">
          {figures.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>
                {f.v}
                {f.tau ? <small> τ</small> : null}
              </dd>
            </div>
          ))}
        </dl>
        <div className="gh-m">
          <p className="gh-mk">
            <span>
              Spent <b>{gammaUsd(spent)}</b>
            </span>
            <span>
              Not spent yet <b>{gammaUsd(bought - spent)}</b>
            </span>
          </p>
          <div className="gh-mt" aria-hidden="true">
            <i style={{ transform: `scaleX(${pct / 100})` }} />
            <span className="gh-ms" style={{ left: `${pct}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
