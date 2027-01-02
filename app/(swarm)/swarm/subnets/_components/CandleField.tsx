"use client";

import { useMemo, useRef, useState } from "react";
import { signedPct } from "@/lib/hub/format";
import { axisTicks, changeNow, priceText, SPANS, type OverviewItem, type SpanKey } from "@/lib/hub/subnetView";
import { hasLine } from "../../_member/line";
import Logo from "./Logo";
import { OPENING } from "./Opening";
import Pick from "./Pick";
import { setUnit, useUnit } from "./unit";
import { useNow } from "./useNow";

const LABEL: Record<SpanKey, { label: string; short: string; ago: string; over: string }> = {
  "1d": { label: "24 hours", short: "24H", ago: "24 hours ago", over: "in the last 24 hours" },
  "7d": { label: "7 days", short: "7D", ago: "a week ago", over: "in the last 7 days" },
  "30d": { label: "30 days", short: "30D", ago: "30 days ago", over: "in the last 30 days" },
};
const UNITS = [
  { key: "usd", label: "$" },
  { key: "tao", label: "TAO" },
] as const;

/** The value a share `q` of the list is under. */
function quantile(list: number[], q: number): number {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** The pointed at subnet's price and change as they are now, as its row under the picture says them. */
function Now({ it, ch, unit, taoUsd, at }: { it: OverviewItem; ch: number; unit: "usd" | "tao"; taoUsd: number | null; at: number }) {
  const now = useNow(it.n, { tao: it.px, taoUsd, at });
  const px = unit === "usd" ? now.usd : now.tao;
  const then = it.px === null ? null : unit === "tao" ? it.px : taoUsd === null ? null : it.px * taoUsd;
  const c = changeNow(ch, then, px) ?? ch;
  return <span className="cf-c2"><b>{px === null ? null : priceText(px, unit)}</b><i className={c >= 0 ? "up" : "dn"}>{signedPct(c, 1)}</i></span>;
}

/**
 * The whole market in one picture: every subnet is one real candle, from its price at the start of the span (the line
 * across the middle) to its price now, its wick from the highest to the lowest in between, the biggest on the left. The
 * scale fits all but the few wildest; one that goes past it dissolves over the edge and its number says how far.
 */
export default function CandleField({ items, base, hasUsd, taoUsd, asOf }: { items: OverviewItem[]; base: string; hasUsd: boolean; taoUsd: number | null; asOf: number }) {
  const unit = useUnit(hasUsd);
  // a span most subnets have no candle for yet is not offered
  const picks = SPANS.filter((_, i) => items.filter((it) => it.tao.sp[i]).length > items.length / 2).map((key) => ({ key, label: LABEL[key].label, short: LABEL[key].short }));
  // the picture opens on the first span that has its candles, never on "0 up 0 down" (Dec 29, 2026)
  const [span, setSpan] = useState<SpanKey>(picks[0]?.key ?? "1d");
  const [at, setAt] = useState<number | null>(null);
  // where the pointed at candle stands in the picture, for its card
  const [{ left, side }, setSpot] = useState({ left: 0, side: false });
  const plot = useRef<HTMLDivElement>(null);
  const k = SPANS.indexOf(span);
  const list = useMemo(() => items.flatMap((it) => (it[unit].sp[k] ? [{ it, c: it[unit].sp[k]! }] : [])), [items, unit, k]);
  const n = list.length;
  const up = list.filter((x) => x.c[2] > 0).length;
  const hi = Math.max(0.04, quantile(list.map((x) => x.c[0]), 0.95) * 1.12);
  const lo = -Math.max(0.04, quantile(list.map((x) => -x.c[1]), 0.97) * 1.12);
  const y = (v: number) => ((hi - Math.min(hi, Math.max(lo, v))) / (hi - lo)) * 100;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const w = 62 / n;
  const ticks = axisTicks(lo, hi, 5).filter((t) => t !== 0);
  // the biggest moves among the larger half are named, where their names have room
  const named = useMemo(() => {
    const out: { i: number; up: boolean }[] = [];
    const order = list.map((q, i) => ({ i, v: q.c[2] })).filter((q) => Math.abs(q.v) > 0.03).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    for (const q of order) {
      if (out.length >= 7) break;
      if (out.some((o) => o.up === q.v > 0 && Math.abs(o.i - q.i) < 13)) continue;
      out.push({ i: q.i, up: q.v > 0 });
    }
    return out;
  }, [list]);
  const sel = at !== null ? list[at] : null;
  const show = (clientX: number): number => {
    const box = plot.current!.getBoundingClientRect();
    const i = Math.min(n - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * n)));
    const wrap = plot.current!.closest(".cf-wrap")!.getBoundingClientRect();
    const px = box.left + ((i + 0.5) / n) * box.width - wrap.left;
    setSpot({ left: px, side: px > wrap.width / 2 });
    setAt(i);
    return i;
  };

  if (!picks.length) return null;
  return (
    <section className="cf" aria-label="Every subnet, one candle">
      <div className="cf-head">
        <p className="cf-count">
          <b className="up">{up} up</b>
          <b className="dn">{n - up} down</b>
          <span>{LABEL[span].over}</span>
        </p>
        <div className="cf-picks">
          <Pick label="Time" value={span} options={picks} onPick={(v) => { setSpan(v); setAt(null); }} />
          {hasUsd ? <Pick label="Prices in" value={unit} options={UNITS} onPick={setUnit} /> : null}
        </div>
      </div>
      <div className="cf-wrap">
        <div className="cf-scroll" tabIndex={0} role="region" aria-label="Candles, biggest subnet first">
          <div
            ref={plot}
            className="cf-plot"
            style={{ "--n": n } as React.CSSProperties}
            onPointerMove={(e) => e.pointerType === "mouse" && n && show(e.clientX)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
            onClick={(e) => {
              if (!n) return;
              const again = at;
              const i = show(e.clientX);
              if ((again !== i && !matchMedia("(hover: hover)").matches) || !hasLine()) return;
              const href = `${base}/${list[i].it.slug}`;
              dispatchEvent(new CustomEvent(OPENING, { detail: [href, list[i].it.name] }));
              location.href = href;
            }}
          >
            <svg width="100%" height="100%" role="img" aria-label={`${up} subnets are up and ${n - up} are down ${LABEL[span].over}`}>
              <defs>
                <linearGradient id="cf-upo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--up)" stopOpacity="0" /><stop offset="1" stopColor="var(--up)" /></linearGradient>
                <linearGradient id="cf-dno" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--dn)" /><stop offset="1" stopColor="var(--dn)" stopOpacity="0" /></linearGradient>
              </defs>
              {ticks.map((t) => (
                <line key={t} className="cf-grid" x1="0" x2="100%" y1={`${y(t)}%`} y2={`${y(t)}%`} />
              ))}
              <g key={`${span}${unit}`} className="cf-in">
                {list.map(({ it, c }, i) => {
                  const u = c[2] >= 0;
                  const a = y(Math.max(0, c[2]));
                  const b = y(Math.min(0, c[2]));
                  return (
                    <g key={it.n} className={`${u ? "up" : "dn"}${at !== null && at !== i ? " off" : ""}`} style={{ "--i": i } as React.CSSProperties}>
                      <line className="cf-w" x1={`${x(i)}%`} x2={`${x(i)}%`} y1={`${y(c[0])}%`} y2={`${y(c[1])}%`} />
                      <rect className="cf-b" x={`${x(i) - w / 2}%`} width={`${w}%`} y={`${a}%`} height={`${Math.max(0.35, b - a)}%`} />
                      {c[2] > hi ? <rect x={`${x(i) - w / 2}%`} width={`${w}%`} y="-6%" height="6.05%" fill="url(#cf-upo)" /> : c[2] < lo ? <rect x={`${x(i) - w / 2}%`} width={`${w}%`} y="99.95%" height="6%" fill="url(#cf-dno)" /> : null}
                    </g>
                  );
                })}
              </g>
              <line className="cf-zero" x1="0" x2="100%" y1={`${y(0)}%`} y2={`${y(0)}%`} />
            </svg>
            {named.map(({ i, up: u }) => (
              <span key={`${span}${unit}${i}`} className={`cf-name ${u ? "up" : "dn"}${i < 4 ? " first" : i > n - 5 ? " last" : ""}${(u ? list[i].c[2] > hi : list[i].c[2] < lo) ? " over" : ""}`} style={{ left: `${x(i)}%`, top: `${y(u ? list[i].c[0] : list[i].c[1])}%` }}>
                <b>{list[i].it.name}</b>
                {signedPct(list[i].c[2], 0)}
              </span>
            ))}
          </div>
        </div>
        <div className="cf-y" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ top: `${y(t)}%` }}>{t > 0 ? "+" : "-"}{Math.abs(Math.round(t * 1000) / 10)}%</span>
          ))}
          <span className="cf-z" style={{ top: `${y(0)}%` }}>0%</span>
        </div>
        {sel && at !== null ? (
          <a className={`cf-card${side ? " left" : ""}`} href={`${base}/${sel.it.slug}`} style={{ "--x": `${left}px` } as React.CSSProperties}>
            <Logo netuid={sel.it.n} name={sel.it.name} logo={sel.it.logo} size={36} eager key={sel.it.n} />
            <span className="cf-c1"><b>{sel.it.name}</b><i>Subnet {sel.it.n}</i></span>
            <Now it={sel.it} ch={sel.c[2]} unit={unit} taoUsd={taoUsd} at={asOf} />
          </a>
        ) : null}
      </div>
      <p className="cf-foot">
        One candle for every subnet, the biggest first. The 0% line is its price {LABEL[span].ago}. <span className="cf-tap">Swipe to see them all, tap one to open it.</span>
      </p>
    </section>
  );
}
