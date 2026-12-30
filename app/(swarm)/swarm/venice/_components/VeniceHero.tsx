import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { blockText, stamp, usd } from "@/lib/hub/burns";
import { BEFORE, VENICE_SINCE, dateText, parts, short, vvvText, type VeniceView } from "@/lib/hub/venice";
import VeniceField from "./VeniceField";
import type { VeniceNow } from "./useVenice";

/** The total's roll from the old one to the new one, as the burns page's number does. */
const ROLL_MS = 800;

/**
 * The page's headline, set as the burns page's is: the pill with Base's block, the h1, every VVV burned since Venice
 * began to, its dollars, the newest burn, three key numbers, and how much of the new VVV is burned, over the fire on the
 * lagoon (VeniceField.tsx). The server renders the numbers of its own reading, whose block and time the pill names; the
 * browser moves them with the chain (useVenice.ts), a ring on the water for each burn.
 */
export default function VeniceHero({ view, now }: { view: VeniceView; now: VeniceNow }) {
  const total = now.zero - BEFORE;
  const words = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLParagraphElement>(null);
  const int = useRef<HTMLSpanElement>(null);
  const dec = useRef<HTMLSpanElement>(null);
  // the total's text is the server's at first and then written by the roll below, so React never touches it after
  const [first] = useState(() => parts(total));
  const shown = useRef(total);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = total;
    const el = num.current;
    const i = int.current;
    const d = dec.current;
    if (from === total || !el || !i || !d) return;
    const put = (v: number) => {
      const p = parts(v);
      if (i.textContent !== p.int) i.textContent = p.int;
      if (d.textContent !== p.dec) d.textContent = p.dec;
      el.style.setProperty("--n", String(p.len));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      put(total);
      return;
    }
    el.classList.add("hot");
    const t0 = performance.now();
    let raf = requestAnimationFrame(function roll(t: number) {
      const k = Math.min(1, Math.max(0, (t - t0) / ROLL_MS));
      put(from + (total - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(roll);
      else el.classList.remove("hot");
    });
    return () => {
      cancelAnimationFrame(raf);
      put(total);
      el.classList.remove("hot");
    };
  }, [total]);

  const today = now.bars[now.bars.length - 1];
  const share = view.madeADay > 0 ? view.aDay / view.madeADay : 0;
  const fill = Math.min(1, share);
  return (
    <section className="gh" aria-labelledby="venice-h1">
      <div className="gh-glow" aria-hidden="true" />
      <VeniceField drops={now.drops} size={now.drop ? Math.min(1, now.drop.month ? 1 : 0.35 + (now.drop.vvv * now.price) / 12) : 0} words={words} />
      <div className="gh-in" ref={words}>
        <p className="gh-pill">
          {now.on ? (
            <>
              <span className="gh-pip" aria-hidden="true" />
              <span>Live</span>
              <span className="gh-sep" aria-hidden="true" />
            </>
          ) : null}
          <span>
            Block <span className="num">{blockText(now.block)}</span>
          </span>
          {now.on ? null : <span>{` · ${stamp(view.head.ts)}`}</span>}
        </p>
        <h1 className="gh-h1" id="venice-h1">
          VVV Burned by Venice AI
        </h1>
        <p className="gh-n ve-n" ref={num} style={{ "--n": first.len } as CSSProperties}>
          <span className="gh-int" ref={int}>
            {first.int}
          </span>
          <span className="gh-dec" ref={dec}>
            {first.dec}
          </span>
        </p>
        <p className="gh-since">
          <span className="gh-usd">{usd(now.usd)}</span>
          <span>since {dateText(VENICE_SINCE)}</span>
        </p>
        <p className="ve-chip" key={now.drops} data-on={now.drop ? "" : undefined} aria-hidden="true">
          {now.drop ? `+${vvvText(now.drop.vvv, now.drop.vvv < 100 ? 3 : 0)} VVV` : "+0 VVV"}
          <span>{now.drop ? usd(now.drop.vvv * now.price) : ""}</span>
        </p>
        <dl className="gh-trio">
          <div>
            <dt>Burned today</dt>
            <dd>
              {vvvText(today.vvv + today.big)}
              <small> VVV</small>
            </dd>
          </div>
          <div>
            <dt>Burned a day</dt>
            <dd>
              {vvvText(view.aDay)}
              <small> VVV</small>
            </dd>
          </div>
          <div>
            <dt>New a day</dt>
            <dd>
              {vvvText(view.madeADay)}
              <small> VVV</small>
            </dd>
          </div>
        </dl>
        <div className="gh-m">
          <p className="gh-mk">
            <span>
              <b>{Math.round(share * 100)}%</b> of new VVV is burned
            </span>
            <span>{share < 1 ? "Supply shrinks at 100%" : "Supply is shrinking"}</span>
          </p>
          <div className="gh-mt" role="img" aria-label={`${short(view.aDay)} VVV burned for every ${short(view.madeADay)} new`}>
            <i style={{ transform: `scaleX(${fill.toFixed(4)})` }} />
            <span className="gh-ms" style={{ left: `${(fill * 100).toFixed(2)}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
