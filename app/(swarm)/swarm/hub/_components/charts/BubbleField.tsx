"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { adLogo } from "@/lib/hub/charts/bubbleAd";
import { bubbleTier, type HeatKind } from "@/lib/hub/charts/bubbleView";
import { bubbleAnswer, bubbleSet, bubbleStep, coinMark, ruleWeight, shownMove, sizeRule, type SizeRule } from "@/lib/hub/charts/bubbles";
import { heatHeights, heatLegendNodes, type HeatSteps, type HeatTile } from "@/lib/hub/charts/heatmap";
import { BTCC_AD, EXCHANGE_LINK_NOTE } from "@/lib/hub/exchanges";
import { stepHit, tipText } from "@/lib/hub/viz/model";
import { createBubbleEngine, type BubbleEngine, type BubbleItem, type TipAt } from "./bubbleDraw";
import { SvgNodeView } from "./ChartSvg";
import ChartTip from "./ChartTip";

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const m = window.matchMedia(REDUCED);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const readReduced = () => typeof window.matchMedia === "function" && window.matchMedia(REDUCED).matches;
const NONE: readonly string[] = [];

export type BubbleFieldProps = {
  kind: HeatKind;
  /** the plot's width (CSS px), as the tiles are laid out at */
  width: number;
  title: string;
  /** the treemap's own tiles (the same data, window and order) */
  tiles: HeatTile[];
  steps: HeatSteps;
  /** the legend's caption */
  caption: string;
  /**
   * what the tiles are and what picks the largest ("perps", "24H volume"; "subnets", "market cap"; CoinGecko's
   * "coins", "market cap") and the window ("24H")
   */
  many: string;
  by: string;
  win: string;
  /** the summary's words for the `must` tiles when they are not the panel's Top mover, Gainers and Losers (the coins') */
  moverWords?: string;
  /**
   * the field's own source and time when it is not the panel's (the coins': "CoinGecko, 16:43 UTC", then "CoinGecko"
   * for a narrow legend): right-aligned on the legend's caption line (heatLegendNodes `note`) and, for screen readers,
   * at the end of the canvas's summary
   */
  note?: readonly string[];
  /** the scale is solved again when this changes (the size switch, the window) */
  scaleKey: string;
  /** the tiles always in the field (the panel's Top mover, Gainers and Losers), keys */
  must?: readonly string[];
  /** the open subnet (a ring) */
  selected?: string | null;
  /** the crypto heatmap's BTCC ad bubble */
  ad?: boolean;
  /**
   * the subnets' marks (their logo route, else the monogram); without them the crypto field's perps and coins take
   * their logo files (coinMark: the tiles keep none), and one with no file shows its name only
   */
  marks?: Map<string, { src: string | null; letter: string }>;
  onActivate?: (key: string) => void;
};

/**
 * The Bubbles view (Jesus, Dec 16, 2026): the heatmap's tiles as circles on a dark field, each dark inside with a rim
 * in its tile's colour, sized by its move (lib/hub/charts/bubbles.ts sizeRule), drifting, colliding, and dragged or
 * flung with a mouse, a pen or a finger. Loaded only when a reader picks Bubbles (React.lazy in Heatmap.tsx), never
 * rendered on the server. The plot is one tab stop like the tiles' (arrows step through the bubbles, largest first,
 * with the tooltip and an aria-live line; Enter opens a subnet; Escape lets go), then the ad link (crypto only). On
 * tablets and phones the field and its legend have the tiles' height, so switching views moves nothing below; on
 * desktop the field is taller (bubbleView.ts bubbleHeight, Dec 16, 2026: "it should expand a bit") and holds 100, and
 * charts-heatmap.css holds its height while a stored Bubbles loads. A bubble's weight follows the field's size rule
 * (bubbles.ts sizeRule: small moves scaled up when a few large ones would leave the field empty). The canvas is drawn
 * by the engine (charts/bubbleDraw.ts), never by a React render.
 */
export default function BubbleField(props: BubbleFieldProps) {
  const { kind, width, title, tiles, steps, caption, many, by, win, moverWords, note, scaleKey, selected = null, ad = false, marks, must = NONE } = props;
  const W = Math.max(240, Math.round(width));
  const tier = bubbleTier(W);
  // the field's height: the tiles' on tablets and phones, taller on desktop; the legend under it as the tiles'
  const th = tier.h;
  const lh = heatHeights(W).legend;
  const set = useMemo(() => bubbleSet(tiles, tier.n, must), [tiles, tier.n, must]);
  // the size rule for these moves in this field (the engine then solves the scale for the weights it is handed). A live
  // price keeps the field's rule while it still fills (bubbles.ts keepRule); a new window, size switch or width solves
  // it afresh. The held rule is kept in state, updated during render only when it changed (React's "storing
  // information from previous renders"): sizeRule returns the held object itself when it keeps it, so this settles
  const ruleKey = `${scaleKey}|${W}|${ad ? "ad" : ""}`;
  const [held, setHeld] = useState<{ key: string; rule: SizeRule } | null>(null);
  const prior = held && held.key === ruleKey ? held.rule : null;
  const rule = useMemo(() => {
    const t = bubbleTier(W);
    return sizeRule(
      set.map((x) => (x.text ? 0 : shownMove(x.change))),
      t,
      W,
      t.h,
      ad ? Math.PI * t.adR * t.adR : 0,
      prior,
    );
  }, [set, W, ad, prior]);
  if (!held || held.key !== ruleKey || held.rule !== rule) setHeld({ key: ruleKey, rule });
  const items = useMemo<BubbleItem[]>(
    () =>
      set.map((t) => {
        const coin = !marks && kind === "mkt" ? coinMark(t.key, t.label) : null;
        const m = marks ? marks.get(t.key) : coin && coin.src ? coin : undefined;
        return {
          key: t.key,
          label: t.label,
          name: t.name,
          change: t.change,
          text: t.text,
          weight: t.text ? 0 : ruleWeight(t.change, rule),
          step: bubbleStep(t.change, steps),
          logo: !!m,
          src: m ? m.src : null,
          letter: m ? m.letter : "",
        };
      }),
    [set, rule, steps, marks, kind],
  );
  const answer = useMemo(() => {
    const a = bubbleAnswer(set, { many, by, win, movers: must.length > 0, moverWords });
    return note && note.length ? `${a} Source: ${note[0]}.` : a;
  }, [set, many, by, win, must, moverWords, note]);
  const legend = useMemo(
    () => heatLegendNodes({ w: W, th, lh, caption, steps, anyNa: false, swatch: (i) => `hm-k bb-k bb-s${i}`, note }),
    [W, th, lh, caption, steps, note],
  );
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false);

  const plotRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const adRef = useRef<HTMLAnchorElement>(null);
  const engine = useRef<BubbleEngine | null>(null);
  const act = useRef(props.onActivate);
  const [tip, setTip] = useState<TipAt | null>(null);
  const [live, setLive] = useState("");

  useEffect(() => {
    act.current = props.onActivate;
  });

  // one engine per mounted field (its loop, its listeners); the effects below hand it the data. Layout effects, so the
  // first field is drawn before the browser paints (no empty black frame between the tiles and the bubbles)
  useLayoutEffect(() => {
    const plot = plotRef.current;
    const canvas = cvRef.current;
    if (!plot || !canvas) return;
    const e = createBubbleEngine({
      kind,
      plot,
      canvas,
      ad: adRef.current,
      onTip: (t) => setTip(t),
      onActivate: (key) => {
        if (act.current) act.current(key);
      },
    });
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, [kind]);
  useLayoutEffect(() => {
    if (engine.current) engine.current.setReduced(reduced);
  }, [reduced]);
  useLayoutEffect(() => {
    if (engine.current) engine.current.setSize(W, th);
  }, [W, th]);
  // the engine holds its scale across a live price only under the same key (keepScale): the key names the rule too, so
  // a rule that changes (a live price past the hold, or a new width) is solved afresh for its weights, never kept at a
  // scale solved for the old ones (Dec 16, 2026 review: one bubble grew 1.66 times in a tick, and after a resize the
  // field filled 0.54 to 0.69 of itself instead of 0.6)
  const sizeKey = `${scaleKey}|${rule.p}|${rule.floor}`;
  useLayoutEffect(() => {
    if (engine.current) engine.current.setItems(items, steps, sizeKey);
  }, [items, steps, sizeKey]);
  useLayoutEffect(() => {
    if (engine.current) engine.current.setSelected(selected);
  }, [selected]);

  // the tooltip's numbers are the bubble's current ones (a live price updates them in place; the bubble is held still)
  const tipTile = tip ? set.find((t) => t.key === tip.key) : undefined;

  const keyTo = (i: number) => {
    const e = engine.current;
    const t = set[i];
    if (!e || !t) return;
    const at = e.focusKey(t.key);
    setTip(at);
    if (at) setLive(tipText(t.tip));
  };
  const index = tip && tip.via === "key" ? set.findIndex((t) => t.key === tip.key) : -1;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !set.length) return;
    if (e.key === "Escape") {
      if (tip) {
        e.preventDefault();
        if (engine.current) engine.current.release();
        setTip(null);
      }
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && index >= 0) {
      e.preventDefault();
      if (act.current) act.current(set[index].key);
      return;
    }
    const next = stepHit(index >= 0 ? index : null, e.key, set.length);
    if (next === null) return;
    e.preventDefault();
    keyTo(next);
  };
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || tip || !e.currentTarget.matches(":focus-visible")) return;
    keyTo(0);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !tip || tip.via !== "key") return;
    if (engine.current) engine.current.focusKey(null);
    setTip(null);
  };
  const onAdClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // the click that ends a drag of the ad never opens it; a tap, a click, Enter or a screen reader's activation does
    // (adDragged is true only for a moment after a drag that moved it)
    if (engine.current && engine.current.adDragged()) e.preventDefault();
  };

  const groupLabel =
    kind === "sn"
      ? `${title} as bubbles, ${set.length} subnets. Use the arrow keys to read each value, Enter opens a subnet.`
      : `${title} as bubbles, ${set.length} ${many}. Use the arrow keys to read each value.`;
  const adSide = 2 * tier.adR;
  // BTCC's own logo in place of the typed name (lib/hub/charts/bubbleAd.ts): its 1x, 2x and 3x files for this radius
  const logo = adLogo(tier.adR);
  return (
    <>
      <div
        ref={plotRef}
        className="c-plot bb-plot"
        role="group"
        tabIndex={0}
        aria-label={groupLabel}
        style={{ aspectRatio: `${W} / ${th}` }}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <canvas ref={cvRef} className="bb-cv" role="img" aria-label={answer} />
        {ad ? (
          <a
            ref={adRef}
            className="bb-ad"
            href={BTCC_AD.href}
            target="_blank"
            rel="sponsored noopener noreferrer"
            aria-label={`${BTCC_AD.label}${EXCHANGE_LINK_NOTE}`}
            draggable={false}
            onClick={onAdClick}
            style={{ width: `${adSide}px`, height: `${adSide}px` }}
          >
            <span className="bb-ad-chip" aria-hidden="true">
              {BTCC_AD.chip}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element -- our own small static files in a srcset; next/image adds nothing here */}
            <img className="bb-ad-logo" src={logo.files[0].src} srcSet={logo.srcSet} width={logo.w} height={logo.h} alt="" decoding="async" draggable={false} />
            {/* the name as a word: visually hidden, for screen readers and forced colours (where it shows in the logo's place) */}
            <span className="bb-ad-n">{BTCC_AD.name}</span>
            {BTCC_AD.lines.map((l, i) => (
              <span key={l} className={i === BTCC_AD.lines.length - 1 ? "bb-ad-big" : "bb-ad-l"} aria-hidden="true">
                {l}
              </span>
            ))}
          </a>
        ) : null}
        {tip && tipTile ? (
          <ChartTip tip={tipTile.tip} x={tip.x} y={tip.y} plotW={W} plotH={th} box={{ top: tip.y - tip.r, bottom: tip.y + tip.r }} prefer="vertical" allowLeft={false} />
        ) : null}
        <p className="sr-only" aria-live="polite">
          {live}
        </p>
      </div>
      <svg className="c-svg bb-leg" viewBox={`0 ${th} ${W} ${lh}`} width="100%" aria-hidden="true" focusable="false">
        {legend.map((n, i) => (
          <SvgNodeView key={i} n={n} ids="bb" active={null} />
        ))}
      </svg>
    </>
  );
}
