"use client";

import { useState } from "react";
import { bestWorst } from "@/lib/hub/bags";
import { etClock, etDay, num } from "@/lib/hub/format";
import type { TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { AlertsBell } from "../../_member/Alerts";
import Peek from "../../_member/Peek";
import { useDesk } from "../../_member/useDesk";
import Title from "../../_member/Title";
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
import { useAny } from "./Tiles";
import Trades, { Faces, priceWords, type Face } from "./Trades";
import { useBags, type Bag } from "./useBags";
import Wallets from "./Wallets";
import Welcome from "./Welcome";
import WorthNow, { Hide, Made, toneOf, walletsWord } from "./WorthNow";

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
  const [look, setLook] = useState<Look | null>(null);
  if (!ready) return <><Title name="Portfolio" /><Waiting failed={false} tall={[512, 512]} /></>;
  return (
    <>
      {!any ? <><Title name="Portfolio" /><Welcome data={data} base={base} onHand={() => setOpen("hand")} onLook={(w) => setLook({ w })} /></> : data ? <Bags view={data.view} whales={data.whales} base={base} onEdit={() => setOpen("all")} /> : <><Title name="Portfolio" /><Waiting failed={failed} tall={[512, 512]} /></>}
      <Window open={open !== null} label="What you hold" at="mine" onClose={() => setOpen(null)}>
        <Wallets rows={data?.view.rows ?? null} by={open === "hand"} />
      </Window>
      {!any && data ? <Sheet view={data.whales} rows={data.view.rows} look={look} base={base} onLook={setLook} /> : null}
    </>
  );
}

function Bags({ view, whales, base, onEdit }: Desk & { base: string; onEdit: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [face, setFace] = useState<Face>("holds");
  const b = useBags(view, whales.codes);
  const { wallets, unit, rate, hide, range, spec, now, px, grid, w, total, drawn, sure, seeking, rows, open, closed, extra, money, signed } = b;
  if (b.waiting) return <><Title name="Portfolio" />{b.lost ? <p className="wh-none">The chain didn&rsquo;t answer. It is asked again in two minutes.</p> : <Waiting failed={false} tall={[512, 512]} />}</>;
  const ends = sure ? bestWorst(grid, w, range === "1d" ? DAY / 24 : DAY) : null;
  const dayOf = (t: number) => (range === "1d" ? etClock(t) : etDay(t));
  return (
    <div className="pf">
      <Title name="Portfolio">
        <Hide on={hide} />
        <button type="button" className="btn-out" onClick={onEdit}>{walletsWord(wallets.length)}</button>
        <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} />
      </Title>
      <div className="pf-two">
        <section className="wh-card pf-worth" aria-label="Your portfolio">
          <WorthNow b={b} />
          {drawn ? (
            <dl className="wh-nums">
              {open.of && wallets.length ? <div><dt><Term label="Open P/L">What the subnets you still hold have made or lost since you bought them, staking rewards included.</Term></dt><dd><Made m={open} of="coin" seeking={seeking} signed={signed}><Pct by={open.by} none="" /></Made></dd></div> : null}
              {wallets.length ? <div><dt><Term label="Closed P/L">What your sales in this range made or lost, against what those tokens had cost you.</Term></dt><dd>{sure ? <Made m={closed} of="sale" seeking={seeking} signed={signed}>{closed.known ? `${closed.known} sale${closed.known > 1 ? "s" : ""}, ${spec.label}` : spec.label}</Made> : <i className="wh-flat">Reading</i>}</dd></div> : null}
              {extra.any && wallets.length ? <div><dt><Term label="Staking rewards">Tokens that staking added to each coin since you bought it, at today&rsquo;s prices. What TAO on Root earns waits until you claim it.</Term></dt><dd><Made m={extra} of="coin" seeking={seeking} signed={signed}>{""}</Made></dd></div> : null}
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
            <div className="pf-cols" aria-hidden="true"><span>Coin</span><span>Price</span><span>Share</span><span>Score</span><span>P/L</span><span>Staking</span><span>Worth</span></div>
            <ul>{rows.map((r) => <Row key={r.n} r={r} price={(px(r.n) ?? 0) * rate} unit={unit} total={total} span={spec.label} money={money} signed={signed} hide={hide} seeking={seeking} onLook={setLook} />)}</ul>
          </>
        ) : <p className="wh-none">Nothing in this wallet yet.</p>}
      </section>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />
      <Peek desk={{ view, whales }} />
    </div>
  );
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
      {r.more ? <Staked more={r.more} n={r.n} unit={unit} signed={signed} hide={hide} /> : <span className="pf-more" />}
      <strong>{money(r.worth)}</strong>
    </>
  );
  return <li>{r.n ? <button type="button" data-peek={r.n} onPointerDown={() => warmNet(r.n)} onClick={() => onLook({ n: r.n })}>{inside}</button> : <div>{inside}</div>}</li>;
}

/** What staking added to it (Jesus, Dec 30, 2026: "a tracker next to your holdings that tracks how much extra you've earned from staking rewards"). TAO on Root: what waits to be claimed. */
function Staked({ more: { tokens, worth, owed }, n, unit, signed, hide }: { more: NonNullable<Bag["more"]>; n: number; unit: "usd" | "tao"; signed: (x: number) => string; hide: boolean }) {
  const words = signed(worth);
  const some = (x: number) => (hide ? "\u2022\u2022\u2022\u2022\u2022" : num(x, x < 1 ? 3 : x < 100 ? 2 : 0));
  return <span className="pf-more"><u>Staking</u>{words.startsWith("+") ? <><b className="up">{words}</b><small>{n ? `${some(tokens)} tokens` : owed >= 0.0005 ? `${some(owed)} TAO to claim` : unit === "usd" ? `${some(tokens)} TAO` : null}</small></> : <i>None yet</i>}</span>;
}

/** What happened to them lately, and the bell, which is beside the list: that one starts over when the moves come, and the bell's window stays open. */
function Side({ view, whales, ns, part, now, onLook }: Desk & { ns: readonly number[]; /** Not all of them: a wallet wasn't read yet. */ part: boolean; now: number; onLook: (look: Look) => void }) {
  const { data } = useDesk<TrendPage>("trending");
  return (
    <div className="pf-side">
      <AlertsBell className="pf-bell" coins={part ? null : ns} name={(n) => (n ? (view.rows.find((r) => r.n === n)?.name ?? `Subnet ${n}`) : "TAO")} />
      <Alerts page={data} view={view} whales={whales} ns={ns} now={now} onLook={onLook} />
    </div>
  );
}
