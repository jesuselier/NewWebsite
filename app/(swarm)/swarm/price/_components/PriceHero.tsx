"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { blockText } from "@/lib/hub/burns";
import { moveTone, signedPct, usdPrice } from "@/lib/hub/format";
import { dayRange, dollars, type PriceView } from "@/lib/hub/taoPrice";
import { useLiveBlock } from "../../gamma/_components/useLiveBlock";
import type { Orbit } from "@/lib/hub/charts/taoArt";
import PriceField from "./PriceField";
import { useTao } from "./useTao";

/** The price's roll from the old one to the new one. */
const ROLL_MS = 500;

/** An up or down number, never told by its color alone. */
function Move({ now, then }: { now: number; then: number | null }) {
  if (then === null) return null;
  const x = now / then - 1;
  return <b className={moveTone(x)}>{signedPct(x)}</b>;
}

/**
 * The page's headline, set as the burns and gamma pages' are (Jesus, Dec 28, 2026: "I'd want the Bittensor price watch to
 * look like the gamma, burn pages / Design wise"): the pill with the chain's block, the h1, TAO's price, how it moved,
 * three key numbers, and where the price stands between the last 24 hours' low and high, over TAO's own sign with the
 * subnets in orbit round it (PriceField.tsx). The page takes the day's color. The server renders its own reading; the browser follows the
 * hub's live feed.
 */
export default function PriceHero({ view, orbit, asOf }: { view: PriceView; orbit: Orbit; asOf: string }) {
  const { usd, at: readAt, live, bars } = useTao(view);
  const block = useLiveBlock();
  const words = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLParagraphElement>(null);
  const int = useRef<HTMLSpanElement>(null);
  const dec = useRef<HTMLSpanElement>(null);
  // the price's text is the server's at first and then written by the roll below, so React never touches it after
  const [first] = useState(() => dollars(view.usd));
  const shown = useRef(view.usd);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = usd;
    const el = num.current;
    const i = int.current;
    const d = dec.current;
    if (from === usd || !el || !i || !d) return;
    const put = (v: number) => {
      const p = dollars(v);
      if (i.textContent !== p.int) i.textContent = p.int;
      if (d.textContent !== p.frac) d.textContent = p.frac;
      el.style.setProperty("--n", String(p.len));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      put(usd);
      return;
    }
    el.classList.add("hot");
    const t0 = performance.now();
    let raf = requestAnimationFrame(function roll(t: number) {
      const k = Math.min(1, Math.max(0, (t - t0) / ROLL_MS));
      put(from + (usd - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(roll);
      else el.classList.remove("hot");
    });
    return () => {
      cancelAnimationFrame(raf);
      put(usd);
      el.classList.remove("hot");
    };
  }, [usd]);

  const up = usd >= view.ago.day;
  const { hi, lo } = dayRange(view, bars, { usd, at: readAt });
  const at = hi > lo ? ((usd - lo) / (hi - lo)) * 100 : 50;
  // the page's light follows the day: the panels below it stay as they are
  useEffect(() => {
    document.querySelector(".pr")?.setAttribute("data-day", up ? "up" : "dn");
  }, [up]);
  return (
    <section className="gh" aria-labelledby="price-h1">
      <div className="gh-glow" aria-hidden="true" />
      <PriceField orbit={orbit} usd={usd} up={up} words={words} />
      <div className="gh-in" ref={words}>
        <p className="gh-pill">
          {live && block ? (
            <>
              <span className="gh-pip" aria-hidden="true" />
              <span>Live</span>
              <span className="gh-sep" aria-hidden="true" />
              <span>
                Block <span className="num">{blockText(block)}</span>
              </span>
            </>
          ) : (
            <span>{asOf}</span>
          )}
        </p>
        <h1 className="gh-h1" id="price-h1">
          Bittensor Price Today
        </h1>
        <p className="gh-n" ref={num} style={{ "--n": first.len } as CSSProperties}>
          <span className="pr-usd">$</span>
          <span className="gh-int" ref={int}>
            {first.int}
          </span>
          <span className="gh-dec" ref={dec}>
            {first.frac}
          </span>
        </p>
        <p className="gh-since pr-day">
          <Move now={usd} then={view.ago.day} />
          <span>past 24 hours</span>
        </p>
        <dl className="gh-trio">
          {view.ago.week === null ? null : (
            <div>
              <dt>7 days</dt>
              <dd><Move now={usd} then={view.ago.week} /></dd>
            </div>
          )}
          {view.ago.month === null ? null : (
            <div>
              <dt>30 days</dt>
              <dd><Move now={usd} then={view.ago.month} /></dd>
            </div>
          )}
          {view.issued === null ? null : (
            <div>
              <dt>Market cap</dt>
              <dd>${((usd * view.issued) / 1e9).toFixed(2)}B</dd>
            </div>
          )}
        </dl>
        <div className="gh-m">
          <p className="gh-mk">
            <span>
              24h low <b>{usdPrice(lo)}</b>
            </span>
            <span>
              24h high <b>{usdPrice(hi)}</b>
            </span>
          </p>
          <div className="gh-mt" aria-hidden="true">
            <i style={{ transform: `scaleX(${at / 100})` }} />
            <span className="gh-ms" style={{ left: `${at}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
