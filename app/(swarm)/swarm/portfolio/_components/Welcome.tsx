"use client";

import { useMemo } from "react";
import { terminalBeside } from "@/lib/hub/links";
import type { TapeCodes } from "@/lib/hub/tape";
import { changeOf, type TermView } from "@/lib/hub/terminal";
import { totalOf, type Whale, type WhaleView } from "@/lib/hub/whales";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useNows } from "../../terminal/_components/live";
import { usePrices } from "../../whales/_components/bits";
import { useWhale } from "../../whales/_components/useWhale";
import { homeIs } from "./home";
import { useTheirBags, type BagView } from "./useBags";
import { AddWallet } from "./Wallets";
import WorthNow from "./WorthNow";
import "./worth.css";

/** How many of a wallet's subnets the example shows. */
const ROWS = 3;

/**
 * A new member's Portfolio (Jesus, Dec 30, 2026: "Do a better job at explaining and making onboarding nice for swarm members
 * to add wallet / Maybe we should just take them straight to terminal or have a focus on wallet"): what adding it gives, the
 * three steps to the address, the one field, and beside it what the page will look like, from a whale's wallet as it stands
 * now. Whoever would rather trade goes to the Terminal, and joinswarm.ai opens there from then on (home.ts).
 */
export default function Welcome({ data, base, onHand, onLook }: { data: { view: TermView; whales: WhaleView } | null; base: string; onHand: () => void; onLook: (w: string) => void }) {
  return (
    <div className="hi">
      <section className="wh-card hi-add">
        <h2>Add your wallet</h2>
        <p>See the profit on every subnet you hold, your buys and sells on the chart, and get an alert when one moves.</p>
        <ol>
          <li>Open your wallet app</li>
          <li>Tap Receive</li>
          <li>Copy the address</li>
        </ol>
        <AddWallet first paste />
        <div className="hi-or">
          <a className="btn-out" href={terminalBeside(base)} onClick={() => homeIs("terminal")}>Skip to the Terminal</a>
          <button type="button" className="btn-out" onClick={onHand}>Add coins by hand</button>
        </div>
      </section>
      {data ? <Example {...data} onLook={onLook} /> : <div className="wh-card hi-ex" aria-hidden="true" />}
    </div>
  );
}

/** A real wallet with enough subnets in it: the biggest that is a person's, not a team's or an exchange's, and went into one
 * subnet and out of another this week, so its line has buys and sells on it. Nobody did: the biggest. */
const exampleOf = (whales: WhaleView, view: TermView): Whale | undefined => {
  const open = new Set(view.rows.map((r) => r.n));
  const theirs = whales.whales.filter((x) => (whales.who[x.w]?.kind ?? "whale") === "whale" && !whales.who[x.w]?.name && x.holds.filter((h) => open.has(h[0])).length >= ROWS);
  const week = whales.moves["7d"] ?? [];
  return theirs.find((x) => [1, -1].every((way) => week.some(([w, , by]) => w === x.w && by * way > 0))) ?? theirs[0];
};

/** The page as it will be: the wallet's own line over a week with its buys and sells on it, read by the Portfolio's own engine, and what it holds the most of. */
function Example({ view, whales, onLook }: { view: TermView; whales: WhaleView; onLook: (w: string) => void }) {
  const x = useMemo(() => exampleOf(whales, view), [whales, view]);
  return x ? <Shown x={x} view={view} whales={whales} onLook={onLook} /> : null;
}

function Shown({ x, view, whales, onLook }: { x: Whale; view: TermView; whales: WhaleView; onLook: (w: string) => void }) {
  const { live } = useNows(view);
  const { price, usd, unit, amount } = usePrices(whales);
  const { bags, codes } = useWhale({ page: whales, rows: view.rows, w: x.w });
  const about = totalOf(x, price);
  const holds = x.holds
    .flatMap((h) => {
      const row = view.rows.find((r) => r.n === h[0]);
      return row ? [{ row, tao: h[1] * price(h[0]) }] : [];
    })
    .sort((a, b) => b.tao - a.tao);
  return (
    <section className="wh-card hi-ex" aria-label="An example">
      <header><h2>What you&rsquo;ll see</h2><span>A real whale&rsquo;s wallet</span></header>
      {codes ? <Line w={x.w} bags={bags} codes={codes} about={about * (unit === "usd" ? usd! : 1)} /> : <p className="pf-total">{amount(about)}</p>}
      <ul>
        {holds.slice(0, ROWS).map(({ row, tao }) => (
          <li key={row.n}><Mark row={row} size={32} /><b>{row.name}</b><Pct by={changeOf(row, "d7", live(row), view)} /><strong>{amount(tao)}</strong></li>
        ))}
      </ul>
      <button type="button" className="btn-out" onClick={() => onLook(x.w)}>See its profit and trades</button>
    </section>
  );
}

const stay = () => undefined;
function Line({ w, bags, codes, about }: { w: string; bags: BagView; codes: TapeCodes; about: number }) {
  return <WorthNow b={useTheirBags(bags, codes, w, "7d", stay)} about={about} />;
}
