"use client";

import { useState } from "react";
import { bestWorst, type BagRange } from "@/lib/hub/bags";
import { num, usdPrice, utcClock, utcDay } from "@/lib/hub/format";
import type { TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import Named from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import { setUnit } from "../../subnets/_components/unit";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useReady } from "../../terminal/_components/store";
import Safe from "../../terminal/_components/Safe";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { warmNet } from "../../whales/_components/SubnetCard";
import Alerts from "./Alerts";
import Bell from "./Bell";
import First from "./First";
import { useAny } from "./Tiles";
import { useBags, type Bag } from "./useBags";
import Wallets from "./Wallets";
import WorthNow, { Hide, walletsWord } from "./WorthNow";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
const DAY = 86_400_000;
type Desk = { view: TermView; whales: WhaleView };

/** The members' own coins (Jesus, Dec 28, 2026: "We should have a portfolio tab to track your wallet performance. U can make it the first thing people see on swarm"). */
export default function Portfolio({ base }: { base: string }) {
  const { data, failed } = useDesk<Desk>("terminal");
  const ready = useReady();
  const any = useAny();
  const [open, setOpen] = useState<"all" | "hand" | null>(null);
  if (!ready) return <Waiting failed={false} tall={[512, 512]} />;
  return (
    <>
      {!any ? <First onHand={() => setOpen("hand")} /> : data ? <Bags view={data.view} whales={data.whales} base={base} onEdit={() => setOpen("all")} /> : <Waiting failed={failed} tall={[512, 512]} />}
      <Window open={open !== null} label="What you hold" at="mine" onClose={() => setOpen(null)}>
        <Wallets rows={data?.view.rows ?? null} by={open === "hand"} />
      </Window>
    </>
  );
}

function Bags({ view, whales, base, onEdit }: Desk & { base: string; onEdit: () => void }) {
  const [range, setRange] = useState<BagRange>("7d");
  const [look, setLook] = useState<Look | null>(null);
  const b = useBags(view, range);
  const { wallets, unit, rate, hide, spec, now, px, grid, w, total, drawn, rows, money, signed, past } = b;
  if (b.waiting) return b.lost ? <p className="wh-none">The chain didn&rsquo;t answer. It is asked again in two minutes.</p> : <Waiting failed={false} tall={[512, 512]} />;
  const ends = drawn ? bestWorst(grid, w.made, range === "1d" ? DAY / 24 : DAY) : null;
  const dayOf = (t: number) => (range === "1d" ? utcClock(t) : utcDay(t));
  return (
    <div className="pf">
      <div className="pf-tools">
        <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} />
        <span>
          <Hide on={hide} />
          <button type="button" className="btn-out" onClick={onEdit}>{walletsWord(wallets.length)}</button>
        </span>
      </div>
      <div className="pf-two">
        <section className="wh-card pf-worth" aria-label="Your portfolio">
          <WorthNow b={b} range={range} onRange={setRange} />
          {drawn ? (
            <dl className="wh-nums">
              {ends ? <><div><dt>Best {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.best.by >= 0 ? "up" : "dn"}>{signed(ends.best.by)}</b><small>{dayOf(ends.best.t)}</small></dd></div>
              <div><dt>Worst {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.worst.by >= 0 ? "up" : "dn"}>{signed(ends.worst.by)}</b><small>{dayOf(ends.worst.t)}</small></dd></div></> : null}
              <div><dt>Highest</dt><dd>{money(Math.max(...w.worth))}<small>{dayOf(grid[w.worth.indexOf(Math.max(...w.worth))])}</small></dd></div>
              {wallets.length ? <div><dt>Moved in or out</dt><dd>{signed(w.moved)}<small>With staking rewards</small></dd></div> : null}
            </dl>
          ) : null}
          {past.failed ? <p className="pf-note">Your wallet&rsquo;s past didn&rsquo;t load, so this is what you hold now at past prices.</p> : null}
        </section>
        <Safe><Side view={view} whales={whales} ns={rows.filter((r) => r.tokens > 0).map((r) => r.n)} now={now} onLook={setLook} /></Safe>
      </div>
      <section className="wh-card wh-big pf-hold" aria-labelledby="pf-hold-t">
        <h2 id="pf-hold-t">Holdings</h2>
        {rows.length ? (
          <>
            <div className="pf-cols" aria-hidden="true"><span>Coin</span><span>Price</span><span>Share</span><span>Score</span><span>{spec.label}</span><span>Worth</span></div>
            <ul>{rows.map((r) => <Row key={r.n} r={r} price={(px(r.n) ?? 0) * rate} unit={unit} total={total} money={money} signed={signed} hide={hide} onLook={setLook} />)}</ul>
          </>
        ) : <p className="wh-none">Nothing in this wallet yet.</p>}
      </section>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />
    </div>
  );
}

function Row({ r, price, unit, total, money, signed, hide, onLook }: { r: Bag; price: number; unit: "usd" | "tao"; total: number; money: (x: number) => string; signed: (x: number) => string; hide: boolean; onLook: (look: Look) => void }) {
  const part = total > 0 ? r.worth / total : 0;
  const inside = (
    <>
      <Mark row={r.row} size={40} />
      <span className="pf-name"><Named name={r.row?.name ?? "TAO"} tag={r.row?.tag} /><i>{r.tokens ? (hide ? "\u2022\u2022\u2022\u2022\u2022" : `${num(r.tokens, r.tokens < 100 ? 2 : 0)} tokens`) : "Sold"}</i></span>
      <span className="pf-px">{unit === "usd" ? usdPrice(price) : num(price, 4)}</span>
      <span className="pf-part"><i><u style={{ width: `${Math.max(1, part * 100)}%` }} /></i>{part > 0 && part < 0.01 ? "Under 1%" : `${Math.round(part * 100)}%`}</span>
      <span className="pf-score">{r.row?.score != null && r.row.verdict ? <ScoreChip score={r.row.score} verdict={r.row.verdict} /> : null}</span>
      <span className="pf-gain"><b className={/^[+]/.test(signed(r.gain)) ? "up" : /^-/.test(signed(r.gain)) ? "dn" : "tm-flat"}>{signed(r.gain)}</b><Pct by={r.by} none="" /></span>
      <strong>{r.tokens ? money(r.worth) : ""}</strong>
    </>
  );
  return <li>{r.n ? <button type="button" onPointerDown={() => warmNet(r.n)} onClick={() => onLook({ n: r.n })}>{inside}</button> : <div>{inside}</div>}</li>;
}

/** What happened to them lately, and the bell, which is beside the list: that one starts over when the moves come, and the bell's window stays open. */
function Side({ view, whales, ns, now, onLook }: Desk & { ns: readonly number[]; now: number; onLook: (look: Look) => void }) {
  const { data } = useDesk<TrendPage>("trending");
  return (
    <div className="pf-side">
      <Bell ns={ns} />
      <Alerts page={data} view={view} whales={whales} ns={ns} now={now} onLook={onLook} />
    </div>
  );
}
