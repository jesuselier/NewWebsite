"use client";

import { useMemo, useState, type ReactNode } from "react";
import { BAG_RANGES, bestWorst } from "@/lib/hub/bags";
import { etClock, num, utcDay } from "@/lib/hub/format";
import { changeOf, noChange, type TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { AlertsBell } from "../../_member/Alerts";
import { useBack } from "../../_member/back";
import Peek from "../../_member/Peek";
import { useDesk } from "../../_member/useDesk";
import { useRooms } from "../../_member/useRooms";
import Title from "../../_member/Title";
import Waiting, { Bar, none, Nums, Rows, UnitRoom } from "../../_member/Waiting";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import Named from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import Term from "../../subnets/_components/Term";
import { setUnit } from "../../subnets/_components/unit";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useNows } from "../../terminal/_components/live";
import { useNarrow, useReady } from "../../terminal/_components/store";
import Safe from "../../terminal/_components/Safe";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { warmNet } from "../../whales/_components/SubnetCard";
import Alerts from "./Alerts";
import Blocks from "./Blocks";
import DayMap from "./DayMap";
import { PnlCard, PnlKey } from "./pnlAsk";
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
/** A phone's three lists, one at a time; a wide screen has the alerts beside the chart. */
const ROOMS = [
  { key: "holds", label: "Holdings" },
  { key: "trades", label: "Trades" },
  { key: "alerts", label: "Alerts" },
] as const;
type Room = (typeof ROOMS)[number]["key"];
const KEYS = ROOMS.map((r) => r.key);
const isRoom = (x: unknown): x is Room => KEYS.includes(x as Room);
const DAY = 86_400_000;
type Desk = { view: TermView; whales: WhaleView };

/** The members' own coins (Jesus, Dec 28, 2026: "We should have a portfolio tab to track your wallet performance. U can make it the first thing people see on swarm"). */
export default function Portfolio({ base }: { base: string }) {
  const { data, failed } = useDesk<Desk>("terminal");
  const ready = useReady();
  const any = useAny();
  const [open, setOpen] = useState<"all" | "hand" | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  // until its code is there the page has both in its text, and the browser shows the one that is this member's (deskAsk.ts BAGS)
  return (
    <>
      {ready && any ? null : <Welcome early={!ready} data={data} base={base} onHand={() => setOpen("hand")} onLook={setLook} />}
      {!ready ? <Waits hush /> : !any ? null : data ? <Bags view={data.view} whales={data.whales} base={base} onEdit={() => setOpen("all")} /> : <Waits failed={failed} />}
      <Window open={open !== null} label="What you hold" at="mine" onClose={() => setOpen(null)}>
        <Wallets rows={data?.view.rows ?? null} by={open === "hand"} />
      </Window>
      {ready && !any && data ? <Sheet view={data.whales} rows={data.view.rows} look={look} base={base} onLook={setLook} /> : null}
    </>
  );
}

function Waits({ failed = false, hush }: { failed?: boolean; hush?: boolean }) {
  return (
    <Waiting failed={failed} hush={hush}>
      <div className="pf">
        <Title name="Portfolio"><UnitRoom /></Title>
        <div className="pf-two">
          <section className="wh-card pf-worth">
            <div className="pf-sum"><p className="pf-total"><Bar w={176} /></p></div>
            <p className="pf-by"><Bar w={144} h={24} /></p>
            <div className="pf-read"><Blocks /><p>{"\u00a0"}</p></div>
            <Pick wide label="Range" value="7d" options={BAG_RANGES} onPick={none} />
            <div className="wh-nums"><Nums n={5} /></div>
          </section>
          <div className="pf-side wt-wide"><section className="wh-card pf-map"><h2>{"\u00a0"}</h2><div /></section><div className="pf-al"><section className="wh-card pf-news"><Rows n={4} high={56} /></section></div></div>
        </div>
        <div className="pf-rooms">
          <div className="dk-tabs wt-narrow"><Pick wide label="What it shows" value="holds" options={ROOMS} onPick={none} /></div>
          <section className="wh-card pf-hold"><div className="wt-wide"><Faces on="holds" onPick={none} /><div className="pf-cols">{"\u00a0"}</div></div><Rows n={6} high={62} wide={58} more={5} /></section>
        </div>
      </div>
    </Waiting>
  );
}

function Bags({ view, whales, base, onEdit }: Desk & { base: string; onEdit: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [room, setRoom] = useBack<Room>("pf-room", "holds", isRoom);
  /** The dot on Alerts goes once they were looked at. */
  const [went, setWent] = useState(false);
  const narrow = useNarrow();
  const face: Face = room === "trades" ? "trades" : "holds";
  const { bar, zone, go } = useRooms(KEYS, room, (next) => { setRoom(() => next); if (next === "alerts" || room === "alerts") setWent(true); }, narrow);
  const b = useBags(view, whales.codes);
  const { live, usd } = useNows(view);
  const byN = useMemo(() => new Map(view.rows.map((r) => [r.n, r])), [view]);
  const { wallets, unit, rate, hide, range, spec, now, px, grid, w, total, drawn, sure, seeking, rows, open, closed, extra, money, signed } = b;
  const edit = <button type="button" className="btn-out" onClick={onEdit}>{walletsWord(wallets.length)}</button>;
  if (b.waiting) return b.lost ? <><Title name="Portfolio">{edit}</Title><p className="wh-none">The chain didn&rsquo;t answer. Trying again.</p></> : <Waits />;
  const ends = sure ? bestWorst(grid, w, range === "1d" ? DAY / 24 : DAY) : null;
  const dayOf = (t: number) => (range === "1d" ? etClock(t) : utcDay(t));
  const does = <><Hide on={hide} />{edit}</>;
  const was = view.taoWas[0];
  const dayBy = (n: number): number | null => {
    const r = byN.get(n);
    return r ? changeOf(r, "d1", live(r), view) : n === 0 && unit === "usd" && usd !== null && was ? usd / was - 1 : null;
  };
  const day = (n: number): ReactNode => {
    const r = byN.get(n);
    const by = dayBy(n);
    return r ? <Pct by={by} none={noChange(r, "d1")} /> : by === null ? null : <Pct by={by} none="" />;
  };
  /** The map's: what is too little to see has no tile, and one coin alone is no map. */
  const held = rows.filter((r) => r.worth > total * 0.002);
  const alerts = <Safe><Side view={view} whales={whales} ns={rows.filter((r) => r.tokens > 0).map((r) => r.n)} part={b.out > 0} now={now} off={narrow && room !== "alerts"} onLook={setLook} /></Safe>;
  return (
    <div className="pf">
      <Title name="Portfolio">
        {narrow ? null : does}
        <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} />
      </Title>
      <div className="pf-two">
        <section className="wh-card pf-worth" aria-label="Your portfolio">
          <WorthNow b={b} side={narrow ? <span className="pf-do">{does}</span> : null} />
          {drawn ? (
            <dl className="wh-nums">
              {open.of && wallets.length ? <div><dt><Term label="Open P/L">What the subnets you still hold have made or lost since you bought them, staking rewards included.</Term></dt><dd><Made m={open} of="coin" seeking={seeking} signed={signed}><Pct by={open.by} none="" /></Made></dd></div> : null}
              {wallets.length ? <div><dt><Term label="Closed P/L">What your sales in this range made or lost, against what those tokens had cost you.</Term></dt><dd>{sure ? <Made m={closed} of="sale" seeking={seeking} signed={signed}>{closed.known ? `${closed.known} sale${closed.known > 1 ? "s" : ""}, ${spec.label}` : spec.label}</Made> : <i className="wh-flat">Reading</i>}</dd></div> : null}
              {extra.any && wallets.length ? <div><dt><Term label="Staking rewards">Tokens that staking added to each coin since you bought it, at today&rsquo;s prices. What TAO on Root earns waits until you claim it.</Term></dt><dd><Made m={extra} of="coin" seeking={seeking} signed={signed}>{""}</Made></dd></div> : null}
              {ends ? <><div><dt>Best {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.best.by >= 0 ? "up" : "dn"}>{signed(ends.best.by)}</b><small>{dayOf(ends.best.t)}</small></dd></div>
              <div><dt>Worst {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.worst.by >= 0 ? "up" : "dn"}>{signed(ends.worst.by)}</b><small>{dayOf(ends.worst.t)}</small></dd></div></> : null}
              {/* room for those still to come, or everything under them jumps */}
              {sure || !wallets.length ? null : <Nums n={3 + (open.of ? 0 : 1) - (extra.any ? 1 : 0)} />}
            </dl>
          ) : b.none ? null : <div className="wh-nums" aria-hidden="true"><Nums n={5} /></div>}
        </section>
        {narrow ? null : (
          <div className="pf-side">
            {held.length > 1 ? <DayMap held={held.map((r) => ({ n: r.n, row: r.row ?? null, worth: r.worth, by: dayBy(r.n) }))} onLook={setLook} /> : null}
            {alerts}
          </div>
        )}
      </div>
      <div className="pf-rooms" data-went={went || undefined}>
      {narrow ? <div className="dk-tabs" ref={bar}><Pick wide label="What it shows" value={room} options={ROOMS} onPick={go} /></div> : null}
      <div ref={zone}>
      {narrow ? <div hidden={room !== "alerts"}>{alerts}</div> : null}
      <section className={`wh-card pf-hold${face === "trades" ? " pf-deals" : ""}`} aria-label="Holdings and trades" hidden={narrow && room === "alerts"}>
        {narrow ? null : <Faces on={face} onPick={(next) => setRoom(() => next)} />}
        {face === "trades" ? <Trades b={b} first={10} onCoin={(n) => () => setLook({ n })} onCard={setCard} /> : rows.length ? (
          <>
            <div className="pf-cols" aria-hidden="true" data-pics><span>Coin</span><span>Price</span><span>24H</span><span>Share</span><span>Score</span><span>P/L</span><span>Staking</span><span>Worth</span></div>
            <ul className="pf-pics">{rows.map((r) => <Row key={r.n} r={r} day={day(r.n)} price={(px(r.n) ?? 0) * rate} unit={unit} total={total} span={spec.label} money={money} signed={signed} hide={hide} seeking={seeking} onLook={setLook} onCard={setCard} />)}</ul>
          </>
        ) : <p className="wh-none">Nothing in this wallet yet.</p>}
      </section>
      </div>
      </div>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />
      <Peek desk={{ view, whales }} />
      {card ? <PnlCard b={b} of={card} onClose={() => setCard(null)} /> : null}
    </div>
  );
}

/** `span`: said under a gain that is over the chosen range, not since it was bought. */
function Row({ r, day, price, unit, total, span, money, signed, hide, seeking, onLook, onCard }: { r: Bag; day: ReactNode; price: number; unit: "usd" | "tao"; total: number; span: string; money: (x: number) => string; signed: (x: number) => string; hide: boolean; seeking: boolean; onLook: (look: Look) => void; onCard: (of: string) => void }) {
  const part = total > 0 ? r.worth / total : 0;
  const inside = (
    <>
      <Mark row={r.row} size={36} />
      <span className="pf-name"><Named name={r.row?.name ?? "TAO"} tag={r.row?.tag} /><i>{hide ? "\u2022\u2022\u2022\u2022\u2022" : num(r.tokens, r.tokens < 100 ? 2 : 0)}{r.entry === null ? " tokens" : ` at\u00a0${priceWords(r.entry, unit)}`}</i></span>
      <span className="pf-px">{priceWords(price, unit)}</span>
      <span className="pf-day">{day ? <u>24H</u> : null}{day}</span>
      <span className="pf-part"><i><u style={{ width: `${Math.max(1, part * 100)}%` }} /></i>{part > 0 && part < 0.01 ? "Under 1%" : `${Math.round(part * 100)}%`}</span>
      <span className="pf-score">{r.row?.score != null && r.row.verdict ? <ScoreChip score={r.row.score} verdict={r.row.verdict} /> : null}</span>
      <span className="pf-gain">{r.gain === null ? <i>{seeking ? "Reading" : "Entry not known"}</i> : <><b className={toneOf(signed(r.gain))}>{signed(r.gain)}</b><Pct by={r.by} none="" />{r.entry === null ? <small>{span}</small> : null}</>}</span>
      {r.more ? <Staked more={r.more} n={r.n} unit={unit} signed={signed} hide={hide} /> : <span className="pf-more" />}
      <strong>{money(r.worth)}</strong>
    </>
  );
  return <li>{r.n ? <button type="button" data-peek={r.n} onPointerDown={() => warmNet(r.n)} onClick={() => onLook({ n: r.n })}>{inside}</button> : <div>{inside}</div>}{r.since === null ? null : <PnlKey of={`${r.n}`} what={r.row?.name ?? `Subnet ${r.n}`} onCard={onCard} />}</li>;
}

/** What staking added to it (Jesus, Dec 30, 2026: "a tracker next to your holdings that tracks how much extra you've earned from staking rewards"). TAO on Root: what waits to be claimed. */
function Staked({ more: { tokens, worth, owed }, n, unit, signed, hide }: { more: NonNullable<Bag["more"]>; n: number; unit: "usd" | "tao"; signed: (x: number) => string; hide: boolean }) {
  const words = signed(worth);
  const some = (x: number) => (hide ? "\u2022\u2022\u2022\u2022\u2022" : num(x, x < 1 ? 3 : x < 100 ? 2 : 0));
  return <span className="pf-more"><u>Staking</u>{words.startsWith("+") ? <><b className="up">{words}</b><small>{n ? `${some(tokens)} tokens` : owed >= 0.0005 ? `${some(owed)} TAO to claim` : unit === "usd" ? `${some(tokens)} TAO` : null}</small></> : <i>None yet</i>}</span>;
}

/** What happened to them lately, and the bell, which is beside the list: that one starts over when the moves come, and the bell's window stays open. */
function Side({ view, whales, ns, part, now, off, onLook }: Desk & { /** Behind another list. */ off: boolean; ns: readonly number[]; /** Not all of them: a wallet wasn't read yet. */ part: boolean; now: number; onLook: (look: Look) => void }) {
  const { data } = useDesk<TrendPage>("trending");
  return (
    <div className="pf-al">
      <AlertsBell className="pf-bell" coins={part ? null : ns} name={(n) => (n ? (view.rows.find((r) => r.n === n)?.name ?? `Subnet ${n}`) : "TAO")} />
      <Alerts page={data} view={view} whales={whales} ns={ns} now={now} off={off} onLook={onLook} />
    </div>
  );
}
