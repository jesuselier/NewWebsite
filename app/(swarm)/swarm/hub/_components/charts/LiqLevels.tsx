"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  LIQ_EXPLAIN,
  LIQ_PHONE_BODY,
  LIQ_TABLE_COLUMNS,
  layoutLiqLadder,
  layoutLiqPrice,
  liqAnswer,
  liqAnswerWords,
  liqFoot,
  liqLedger,
  liqPriceAnswer,
  liqSideWords,
  liqSplit,
  liqTable,
  type LiqCoinInput,
} from "@/lib/hub/charts/liqLevels";
import { usdPrice } from "@/lib/hub/format";
import { ladderWindow, unpackPath, type LiqPath } from "@/lib/hub/liquidation";
import type { Ladder, LiqCoin } from "@/lib/hub/types";
import { emptyModel } from "@/lib/hub/viz/model";
import ChartFigure, { DESIGN } from "./ChartFigure";
import Legend from "./Legend";
import Seg from "./Seg";
import TableView from "./TableView";
import { isGone, useSourceState } from "./useSourceState";
import WhaleWords from "./WhaleWords";

/** One coin as the server sends it: the rounded ladder (null: no tracked account holds the coin) and its 4h path. */
export type LiqCoinData = { coin: LiqCoin; ladder: Ladder | null; path: LiqPath | null };

// The server variants of the two figures (ChartFigure `design`): the full panel's three design widths split as
// charts-whales.css splits the row (desktop at the first two, phone at the third).
const T = DESIGN.full;
const PRICE_DESIGN = [liqSplit(T[0], false), liqSplit(T[1], false), liqSplit(T[2], true)] as const;
const LADDER_DESIGN = [T[0] - PRICE_DESIGN[0], T[1] - PRICE_DESIGN[1], T[2] - PRICE_DESIGN[2]] as const;

/**
 * Whether the chart takes its phone layout: the panel body (the container the CSS split queries) is under 600 px.
 * null until measured (the server variants then carry their own layout).
 */
function useBodyPhone(ref: RefObject<HTMLElement | null>): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const body = ref.current?.closest(".p-body");
    if (!(body instanceof HTMLElement)) return;
    const read = () => {
      const w = body.clientWidth;
      if (w > 0) setPhone(w < LIQ_PHONE_BODY);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(body);
    return () => ro.disconnect();
  }, [ref]);
  return phone;
}

const COINS_LINE = "BTC, ETH, SOL or HYPE";

/**
 * Liquidation levels (BUILD-SPEC 7.1): the answer line, the two side summaries, the legend and coin switch, the two
 * figures on one price axis (price path left, ladder right), the ledger of what the window leaves out, the table view
 * and the footnote. Everything follows the coin switch, so this component renders all of it (ChartPanel gives the
 * frame and the question). The price paths are a secondary source: when they are too old or missing, the left figure
 * says so and the ladder still draws.
 */
export default function LiqLevels({
  coins,
  pathsAsOf,
  renderedAt,
  accounts,
}: {
  coins: LiqCoinData[];
  pathsAsOf: number | null;
  renderedAt: number;
  accounts: { queried: number; answered: number };
}) {
  const [coin, setCoin] = useState<LiqCoin>(() => coins.find((c) => c.ladder)?.coin ?? "BTC");
  const pathsGone = isGone(useSourceState("paths", pathsAsOf, renderedAt));
  const data = coins.find((c) => c.coin === coin);
  const input = useMemo<LiqCoinInput | null>(() => {
    if (!data || !data.ladder) return null;
    const closes = pathsGone ? null : unpackPath(data.path);
    return { coin: data.coin, ladder: data.ladder, window: ladderWindow(data.ladder, closes), closes, closesAsOf: pathsGone ? null : pathsAsOf, accounts };
  }, [data, pathsGone, pathsAsOf, accounts]);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const phone = useBodyPhone(rowRef);
  const [barOn, setBarOn] = useState(false);
  // Before the first measure the layout follows the design width it is asked for (the server variants).
  const layoutPrice = useCallback((w: number) => (input ? layoutLiqPrice(input, w, phone ?? w < 300) : emptyModel(w, 420)), [input, phone]);
  const layoutLadder = useCallback((w: number) => (input ? layoutLiqLadder(input, w, phone ?? w < 200) : emptyModel(w, 420)), [input, phone]);

  if (!input) {
    return <p className="c-a">None of the tracked accounts holds {COINS_LINE} right now, so there are no liquidation levels to show.</p>;
  }
  const question = "Where would the biggest accounts get liquidated?";
  const answer = liqAnswer(input);
  return (
    <>
      <p className="c-a">
        <WhaleWords words={liqAnswerWords(input)} />
        <span className="bt-x">{LIQ_EXPLAIN}</span>
      </p>
      <div className="liq-sides">
        {(["long", "short"] as const).map((side) => (
          <div className="liq-side" key={side}>
            <span className={`lk lk-rect k-${side}`} aria-hidden="true" />
            <p>
              <b>{side === "long" ? "Long" : "Short"}</b> <WhaleWords words={liqSideWords(input.ladder, side)} />
            </p>
          </div>
        ))}
      </div>
      <div className="c-bar">
        <Legend
          items={[
            { label: "Price", key: "price", shape: "line" },
            { label: "Mark", key: "ref", shape: "line", value: usdPrice(input.ladder.mark) },
            { label: "Long liquidations", key: "long" },
            { label: "Short liquidations", key: "short" },
          ]}
        />
        <div className="ctrls">
          <Seg label="Coin" options={coins.map((c) => ({ value: c.coin, label: c.coin, disabled: !c.ladder }))} value={coin} onChange={setCoin} />
        </div>
      </div>
      <div ref={rowRef} className={`liq-row${barOn ? " bar-on" : ""}`}>
        <ChartFigure
          id="liq-price"
          className="liq-pf"
          question={`${input.coin} price, last 30 days`}
          answer={liqPriceAnswer(input)}
          label={`${input.coin} price over the last 30 days, 4h closes.`}
          layout={layoutPrice}
          design={PRICE_DESIGN}
          focusStart="last"
        />
        <ChartFigure
          id="liq-ladder"
          className="liq-lf"
          question={question}
          answer={answer}
          label={`${input.coin} whale liquidations by price band.`}
          layout={layoutLadder}
          design={LADDER_DESIGN}
          onActive={(i) => setBarOn(i !== null)}
        />
      </div>
      <dl className="ledger liq-ledger">
        {liqLedger(input).map((c) => (
          <div key={c.dt}>
            <dt>{c.dt}</dt>
            <dd>
              <WhaleWords words={c.dd} />
            </dd>
          </div>
        ))}
      </dl>
      <TableView caption={`${input.coin} whale liquidations by price band`} columns={LIQ_TABLE_COLUMNS} rows={liqTable(input)} />
      <p className="c-foot liq-foot">{liqFoot(input)}</p>
    </>
  );
}
