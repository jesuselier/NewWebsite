"use client";

import { useState, type ReactNode } from "react";
import { bestWorst } from "@/lib/hub/bags";
import { num, utcClock, utcDay } from "@/lib/hub/format";
import type { TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import Peek from "../../_member/Peek";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import Named from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import Term from "../../subnets/_components/Term";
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
import Trades, { Faces, priceWords, type Face } from "./Trades";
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
  const [look, setLook] = useState<Look | null>(null);
  const [face, setFace] = useState<Face>("holds");
  const b = useBags(view, whales.codes);
  const { wallets, unit, rate, hide, range, spec, now, px, grid, w, total, drawn, sure, seeking, rows, open, closed, money, signed } = b;
  if (b.waiting) return b.lost ? <p className="wh-none">The chain didn&rsquo;t answer. It is asked again in two minutes.</p> : <Waiting failed={false} tall={[512, 512]} />;
  const ends = sure ? bestWorst(grid, w, range === "1d" ? DAY / 24 : DAY) : null;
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
          <WorthNow b={b} />
          {drawn ? (
            <dl className="wh-nums">
              {open.of && wallets.length ? <div><dt><Term label="Open P/L">What the subnets you still hold have made or lost since you bought them, staking rewards included.</Term></dt><dd><Made m={open} of="coin" seeking={seeking} signed={signed}><Pct by={open.by} none="" /></Made></dd></div> : null}
              {wallets.length ? <div><dt><Term label="Closed P/L">What your sales in this range made or lost, against what those tokens had cost you.</Term></dt><dd>{sure ? <Made m={closed} of="sale" seeking={seeking} signed={signed}>{closed.known ? `${closed.known} sale${closed.known > 1 ? "s" : ""}, ${spec.label}` : spec.label}</Made> : <i className="wh-flat">Reading</i>}</dd></div> : null}
              {ends ? <><div><dt>Best {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.best.by >= 0 ? "up" : "dn"}>{signed(ends.best.by)}</b><small>{dayOf(ends.best.t)}</small></dd></div>
              <div><dt>Worst {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.worst.by >= 0 ? "up" : "dn"}>{signed(ends.worst.by)}</b><small>{dayOf(ends.worst.t)}</small></dd></div></> : null}
            </dl>
          ) : null}
        </section>
        <Safe><Side view={view} whales={whales} ns={rows.filter((r) => r.tokens > 0).map((r) => r.n)} part={b.out > 0} now={now} onLook={setLook} /></Safe>
      </div>
      <section className={`wh-card wh-big pf-hold${face === "trades" ? " pf-deals" : ""}`} aria-label="Holdings and trades">
        <Faces on={face} onPick={setFace} />
        {face === "trades" ? <Trades b={b} first={10} onCoin={(n) => () => setLook({ n })} /> : rows.length ? (
          <>
            <div className="pf-cols" aria-hidden="true"><span>Coin</span><span>Price</span><span>Share</span><span>Score</span><span>P/L</span><span>Worth</span></div>
            <ul>{rows.map((r) => <Row key={r.n} r={r} price={(px(r.n) ?? 0) * rate} unit={unit} total={total} span={spec.label} money={money} signed={signed} hide={hide} seeking={seeking} onLook={setLook} />)}</ul>
          </>
        ) : <p className="wh-none">Nothing in this wallet yet.</p>}
      </section>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />
      <Peek desk={{ view, whales }} />
    </div>
  );
}

const toneOf = (words: string): "up" | "dn" | "tm-flat" => (words.startsWith("+") ? "up" : words.startsWith("-") ? "dn" : "tm-flat");

/** What was made in all: only once every entry behind it is known, for half of them would be a wrong number. Those that nobody can know are counted out. */
function Made({ m, of, seeking, signed, children }: { m: { gain: number; known: number; of: number }; of: string; seeking: boolean; signed: (x: number) => string; children: ReactNode }) {
  const part = `${m.known} of ${m.of} ${of}s`;
  if (m.known < m.of && (seeking || !m.known)) return <><i className="wh-flat">{seeking ? "Reading" : "Not known"}</i>{seeking ? <small>{part}</small> : null}</>;
  return <><b className={toneOf(signed(m.gain))}>{signed(m.gain)}</b><small>{m.known < m.of ? part : children}</small></>;
}

/** `span`: said under a gain that is over the chosen range, not since it was bought. */
function Row({ r, price, unit, total, span, money, signed, hide, seeking, onLook }: { r: Bag; price: number; unit: "usd" | "tao"; total: number; span: string; money: (x: number) => string; signed: (x: number) => string; hide: boolean; seeking: boolean; onLook: (look: Look) => void }) {
  const part = total > 0 ? r.worth / total : 0;
  const inside = (
    <>
      <Mark row={r.row} size={40} />
      <span className="pf-name"><Named name={r.row?.name ?? "TAO"} tag={r.row?.tag} /><i>{hide ? "\u2022\u2022\u2022\u2022\u2022" : num(r.tokens, r.tokens < 100 ? 2 : 0)}{r.entry === null ? " tokens" : ` at ${priceWords(r.entry, unit)}`}</i></span>
      <span className="pf-px">{priceWords(price, unit)}</span>
      <span className="pf-part"><i><u style={{ width: `${Math.max(1, part * 100)}%` }} /></i>{part > 0 && part < 0.01 ? "Under 1%" : `${Math.round(part * 100)}%`}</span>
      <span className="pf-score">{r.row?.score != null && r.row.verdict ? <ScoreChip score={r.row.score} verdict={r.row.verdict} /> : null}</span>
      <span className="pf-gain">{r.gain === null ? <i>{seeking ? "Reading" : "Entry not known"}</i> : <><b className={toneOf(signed(r.gain))}>{signed(r.gain)}</b><Pct by={r.by} none="" />{r.entry === null ? <small>{span}</small> : null}</>}</span>
      <strong>{money(r.worth)}</strong>
    </>
  );
  return <li>{r.n ? <button type="button" data-peek={r.n} onPointerDown={() => warmNet(r.n)} onClick={() => onLook({ n: r.n })}>{inside}</button> : <div>{inside}</div>}</li>;
}

/** What happened to them lately, and the bell, which is beside the list: that one starts over when the moves come, and the bell's window stays open. */
function Side({ view, whales, ns, part, now, onLook }: Desk & { ns: readonly number[]; /** Not all of them: a wallet wasn't read yet. */ part: boolean; now: number; onLook: (look: Look) => void }) {
  const { data } = useDesk<TrendPage>("trending");
  return (
    <div className="pf-side">
      <Bell ns={part ? null : ns} />
      <Alerts page={data} view={view} whales={whales} ns={ns} now={now} onLook={onLook} />
    </div>
  );
}
