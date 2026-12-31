"use client";

import { useMemo } from "react";
import { terminalBeside } from "@/lib/hub/links";
import { changeOf, type TermView } from "@/lib/hub/terminal";
import { totalOf, type Whale, type WhaleView } from "@/lib/hub/whales";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useNows } from "../../terminal/_components/live";
import { usePrices } from "../../whales/_components/bits";
import { homeIs } from "./home";
import { AddWallet } from "./Wallets";

/** How many of a wallet's subnets the example shows. */
const ROWS = 5;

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

/** A real wallet with a few subnets in it: the biggest one that is a person's, not a team's or an exchange's. */
const exampleOf = (whales: WhaleView, view: TermView): Whale | undefined => {
  const open = new Set(view.rows.map((r) => r.n));
  return whales.whales.find((x) => (whales.who[x.w]?.kind ?? "whale") === "whale" && !whales.who[x.w]?.name && x.holds.filter((h) => open.has(h[0])).length >= ROWS);
};

function Example({ view, whales, onLook }: { view: TermView; whales: WhaleView; onLook: (w: string) => void }) {
  const { live } = useNows(view);
  const { price, amount } = usePrices(whales);
  const x = useMemo(() => exampleOf(whales, view), [whales, view]);
  if (!x) return null;
  const holds = x.holds
    .flatMap((h) => {
      const row = view.rows.find((r) => r.n === h[0]);
      return row ? [{ row, tao: h[1] * price(h[0]), by: changeOf(row, "d1", live(row), view) }] : [];
    })
    .sort((a, b) => b.tao - a.tao);
  // the whole wallet's day: what it is worth now over what the same tokens were worth a day ago
  const known = holds.filter((h) => h.by !== null);
  const was = known.reduce((sum, h) => sum + h.tao / (1 + h.by!), 0);
  const day = was > 0 ? known.reduce((sum, h) => sum + h.tao, 0) / was - 1 : null;
  return (
    <section className="wh-card hi-ex" aria-label="An example">
      <header><h2>What you&rsquo;ll see</h2><span>A real whale&rsquo;s wallet</span></header>
      <p className="hi-all"><strong>{amount(totalOf(x, price))}</strong>{day === null ? null : <Pct by={day} />}<small>past day</small></p>
      <ul>
        {holds.slice(0, ROWS).map(({ row, tao, by }) => (
          <li key={row.n}><Mark row={row} size={32} /><b>{row.name}</b><Pct by={by} /><strong>{amount(tao)}</strong></li>
        ))}
      </ul>
      <button type="button" className="btn-out" onClick={() => onLook(x.w)}>See its profit and trades</button>
    </section>
  );
}
