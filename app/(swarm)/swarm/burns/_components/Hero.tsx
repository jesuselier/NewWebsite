"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  COUNTER_START,
  blockText,
  etaText,
  heroParts,
  milestone,
  pct,
  rateWindow,
  sinceStart,
  stamp,
  taoOf,
  tau,
  tau4,
  today,
  usd,
} from "@/lib/hub/burns";
import FireField from "./FireField";
import { atOf, useBurns } from "./burnsStore";

const REDUCED = "(prefers-reduced-motion: reduce)";
/** The number's roll from the old block's value to the new one's (never through values between blocks). */
const ROLL_MS = 800;

/**
 * The hero (Inferno's furnace): the pill with the block, the h1, TotalTaoBurned in big digits, its dollars since the
 * counter began, the newest block's burn, three key numbers and the fuse to the next round number, over the fire.
 * The server renders the head entry's numbers; the browser moves them with the chain (burnsStore.ts), staged: the
 * number, the pill and the chip with the block (frame 1), the fuse a frame later, the three numbers when idle.
 * Without JavaScript the pill names the head's block and time; the $, the chip and the time to the next round number
 * need the browser and are hidden (burns.css).
 */
export default function Hero() {
  const init = useBurns((s) => s.init);
  const hero = useBurns((s) => s.hero);
  const mid = useBurns((s) => s.mid);
  const rest = useBurns((s) => s.rest);
  const on = useBurns((s) => s.on);
  const flare = useBurns((s) => s.flare);
  const price = useBurns((s) => s.price);
  const days = useBurns((s) => s.days);
  const shield = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLParagraphElement>(null);
  const intRef = useRef<HTMLSpanElement>(null);
  const decRef = useRef<HTMLSpanElement>(null);

  const rates = useMemo(() => rateWindow(days.rows, atOf(rest)), [days, rest]);
  // "Today, UTC" once the chain is live here; the date in the server's HTML, which may be read the next day
  const day = useMemo(() => today(days.rows, atOf(rest), on), [days, rest, on]);
  const ofMinted = rates && rates.ofMinted !== null ? rates.ofMinted : sinceStart(atOf(rest)).ofMinted;
  const total = taoOf(hero.burned);
  const since = sinceStart(atOf(hero));
  const midTotal = taoOf(mid.burned);
  const fuse = milestone(midTotal);
  const eta = on && rates ? etaText(fuse.next - midTotal, rates.perBlock) : null;

  // The number's text is the server's at first and then written by the roll below, so React never touches it after.
  const [first] = useState(() => heroParts(total));
  const shownVal = useRef(total);
  useEffect(() => {
    const from = shownVal.current;
    const to = total;
    shownVal.current = to;
    const el = numRef.current;
    const i = intRef.current;
    const d = decRef.current;
    if (to === from || !el || !i || !d) return;
    const put = (v: number) => {
      const p = heroParts(v);
      if (i.textContent !== p.int) i.textContent = p.int;
      if (d.textContent !== p.frac) d.textContent = p.frac;
      if (el.style.getPropertyValue("--n") !== String(p.len)) el.style.setProperty("--n", String(p.len));
    };
    if (matchMedia(REDUCED).matches) {
      put(to);
      return;
    }
    el.classList.add("hot");
    const t0 = performance.now();
    let raf = requestAnimationFrame(function roll(t: number) {
      const k = Math.min(1, Math.max(0, (t - t0) / ROLL_MS));
      put(from + (to - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(roll);
      else {
        put(to);
        el.classList.remove("hot");
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      put(to);
      el.classList.remove("hot");
    };
  }, [total]);

  const next = tau(fuse.next, 0);
  return (
    <section className="bh" aria-labelledby="burns-h1">
      <FireField rate={rates ? rates.perBlock : 0} shieldRef={shield} />
      <div className="bh-in">
        {/* the server's pill names the head's block and its time; the browser's, the chain's newest block */}
        <p className="bh-pill" data-on={on ? "" : undefined}>
          {on ? (
            <>
              <span className="bh-pip" aria-hidden="true" />
              <span>Live</span>
              <span className="bh-sep" aria-hidden="true" />
            </>
          ) : null}
          <span>
            Block <span className="num">{blockText(hero.block)}</span>
          </span>
          {on ? null : <span>{` · ${stamp(init.head.ts)}`}</span>}
        </p>
        <h1 className="bh-h1" id="burns-h1">
          TAO burned on Bittensor
        </h1>
        <div className="bh-core" ref={shield}>
          <p className="bh-n" ref={numRef} style={{ "--n": first.len } as CSSProperties}>
            <span className="bh-int" ref={intRef}>
              {first.int}
            </span>
            <span className="bh-dec" ref={decRef}>
              {first.frac}
            </span>
            <span className="bh-tau">τ</span>
          </p>
          {/* the dollars need the browser's price; the line keeps its height without them */}
          <p className="bh-since">
            {price ? <span className="bh-usd num">{usd(since.tao * price)}</span> : null}
            <span className="bh-from">
              {price ? "since " : "Since "}
              {stamp(COUNTER_START.ts)}
            </span>
          </p>
          <p className="bh-chip" key={flare} data-on={on ? "" : undefined} aria-hidden={on ? undefined : true}>
            +{tau4(taoOf(hero.thisBlock))} τ <span className="bh-chip-m">in block {blockText(hero.block)}</span>
          </p>
          <dl className="bh-trio">
            {day ? (
              <div>
                <dt>{day.label}</dt>
                <dd>
                  {tau(day.tao, 1)} <small>τ</small>
                </dd>
              </div>
            ) : null}
            {rates ? (
              <div>
                <dt>A day</dt>
                <dd>
                  {tau(rates.aDay, 0)} <small>τ</small>
                </dd>
              </div>
            ) : null}
            {ofMinted !== null ? (
              <div>
                <dt>Of TAO minted</dt>
                <dd>{pct(ofMinted)}</dd>
              </div>
            ) : null}
          </dl>
          <div className="bh-fuse">
            <p className="bh-fk">
              <span>
                Next <b>{next} τ</b>
              </span>
              <span className="bh-eta">{eta ?? ""}</span>
            </p>
            <div
              className="bh-ft"
              role="progressbar"
              aria-label={`To ${next} τ`}
              aria-valuemin={fuse.from}
              aria-valuemax={fuse.next}
              aria-valuenow={Math.round(midTotal * 100) / 100}
              aria-valuetext={`${tau(midTotal, 0)} of ${next} τ${eta ? `, ${eta}` : ""}`}
            >
              <i style={{ transform: `scaleX(${fuse.progress.toFixed(4)})` }} />
              <span className="bh-fs" style={{ transform: `translateX(${(fuse.progress * 100).toFixed(2)}%)` }} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
