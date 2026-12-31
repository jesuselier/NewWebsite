"use client";

import Image from "next/image";
import { memo, useState, type CSSProperties } from "react";
import { since } from "@/lib/hub/activity";
import { SIGNALS_URL } from "@/lib/hub/deskAsk";
import { etTime } from "@/lib/hub/format";
import { isFresh, type SignalsView } from "@/lib/hub/signals";
import { changeOf, type TermRow, type TermView } from "@/lib/hub/terminal";
import { useNow } from "../../hub/_components/clock";
import { DISCORD_MARK } from "../../subnets/_components/LinkIcons";
import { useCut } from "../../subnets/_components/cut";
import Icon from "./Icon";
import jesus from "./jesus.webp";
import shizzy from "./shizzy.webp";
import { useNows } from "./live";
import { More, NetGo, TalkRow } from "./News";
import type { Named, Signals as State } from "./signals";

export type Signal = SignalsView["signals"][number];
/** The traders' pictures, in the order of TRADERS (lib/hub/signals.ts). */
const FACES = [jesus, shizzy];
export const TraderFace = ({ who }: { who: number }) => <Image unoptimized src={FACES[who]} alt="" width={32} height={32} />;

/** The charts a signal is about, each a tap away with the moment of the post in sight (Jesus, Dec 31, 2026: "Signals that open the chart makes sense"). */
function Nets({ s, nets, view, onNet }: { s: Signal; nets: readonly (TermRow | null)[]; view: TermView; onNet: (n: number, at: number) => void }) {
  const { live } = useNows(view);
  return <span className="ts-nets">{nets.map((row) => <NetGo key={row?.n ?? 0} row={row} by={row ? changeOf(row, "d1", live(row), view) : undefined} onGo={() => onNet(row?.n ?? 0, s.at)} />)}</span>;
}
/** So many of them stand under a post that is not opened. */
const FEW = 3;

/** One post of the signals channel: its words as they are, and its pictures, each opening whole. A new one is lit green;
 * `just`: it came in while the member was looking. */
const SignalRow = memo(function SignalRow({ s, age, fresh, just, nets, view, onNet }: { s: Signal; age: string; fresh: boolean; just: boolean; nets: readonly (TermRow | null)[]; view: TermView; onNet: (n: number, at: number) => void }) {
  const [open, setOpen] = useState(false);
  const [text, cut] = useCut(open);
  return (
    <li data-hot={fresh || undefined} data-just={(fresh && just) || undefined}>
      <div className="tn-by">
        <span>{s.who !== undefined ? <Image unoptimized className="ts-him" src={FACES[s.who]} alt="" width={32} height={32} /> : <span className="ts-mark"><Icon of="signals" size={16} /></span>}<span><b>{s.by}</b><i>{fresh ? "New signal" : "Signal"}</i></span></span>
        <a className="tn-at" href={s.url} target="_blank" rel="noopener noreferrer">
          <time dateTime={new Date(s.at).toISOString()}>{age}</time>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={DISCORD_MARK} fill="currentColor" /></svg>
          <span className="sr-only">View on Discord</span>
        </a>
      </div>
      {s.text ? <p ref={text} className="tn-text" data-shut={!open || undefined}>{s.text}</p> : null}
      {nets.length || cut || open ? <div className="tn-do">{nets.length ? <Nets s={s} nets={open ? nets : nets.slice(0, FEW)} view={view} onNet={onNet} /> : <span />}{cut || open || nets.length > FEW ? <More open={open} onTap={() => setOpen(!open)} /> : null}</div> : null}
      {s.pics.length ? (
        <div className="ts-pics" data-many={s.pics.length > 1 || undefined}>
          {s.pics.map(([id, w, h]) => {
            const src = `${SIGNALS_URL}/${s.id}/${id}`;
            return <a key={id} href={src} target="_blank" rel="noopener"><Image unoptimized src={src} alt={`Picture posted by ${s.by}`} width={w} height={h} loading="lazy" /></a>;
          })}
        </div>
      ) : null}
    </li>
  );
});

/** What is posted in the Swarm Discord's signals channels, and Bittensor's own announcements, the newest on top. */
export default function Signals({ data, failed, rows, named, view, tao, onNet }: State & { rows: number; named: Named; view: TermView; /** There is a chart for TAO to open on. */ tao: boolean; onNet: (n: number, at: number) => void }) {
  const [opened] = useState(() => Date.now());
  const now = useNow() ?? opened;
  if (!data) return <p className="tm-note">{failed ? "Discord didn\u2019t answer. Trying again." : "Reading Discord"}</p>;
  const all = [...data.signals.map((s) => ({ at: s.at, s, t: null })), ...data.talks.map((t) => ({ at: t.at, s: null, t }))].sort((a, b) => b.at - a.at).slice(0, rows);
  if (!all.length) return <div className="tm-none-yet"><Icon of="signals" size={32} /><p>The next signal shows up here</p></div>;
  const netsOf = (s: Signal) => (named.get(s.id) ?? []).flatMap((n) => (n ? (view.rows.find((r) => r.n === n) ?? []) : tao ? [null] : []));
  return (
    <ul className="tm-feed tn ts">
      {all.map(({ at, s, t }) => (s ? <SignalRow key={s.id} s={s} age={since(now - at)} fresh={isFresh(at, now)} just={at > opened} nets={netsOf(s)} view={view} onNet={onNet} /> : <TalkRow key={t!.id} t={t!} age={since(now - at)} fresh={at > opened} />))}
    </ul>
  );
}

/** A card taller than its chart grows up over the rest of the tile; past that too, each post in it gets the lines there is room for. */
const fit = (card: HTMLElement | null) => {
  const plot = card?.parentElement;
  if (!card || !plot || card.offsetHeight <= plot.clientHeight) return;
  card.dataset.low = "true";
  const room = plot.getBoundingClientRect().bottom - (plot.closest(".tm-body") ?? plot).getBoundingClientRect().top;
  if (card.offsetHeight <= room) return;
  const posts = [...card.querySelectorAll("i")];
  const words = posts.reduce((sum, el) => sum + el.offsetHeight, 0);
  const line = parseFloat(getComputedStyle(posts[0]).lineHeight);
  card.style.setProperty("--most", `${Math.max(2, Math.floor((room - card.offsetHeight + words) / line / posts.length))}`);
};
/** More than this is easier to read in wider lines. */
const LONG = 160;

/** What a trader wrote at the picture on a chart that is pointed at (CandleView.tsx), the newest first, and all of it (Jesus, Dec 31, 2026: "signal text gets cut off a bit when you scroll over bubble"). `x`: where it stands, 0 to 100; `low`: the card goes under it. */
export function SaidCard({ on, x, low }: { on: readonly Signal[]; x: number; low: boolean }) {
  const said = [...on].sort((a, b) => b.at - a.at).slice(0, 2);
  return (
    <div key={said.map((s) => s.id).join()} ref={fit} className="td-tip" data-low={low || undefined} data-one data-said data-long={said.some((s) => s.text.length > LONG) || undefined} style={{ "--x": `${x}%` } as CSSProperties} aria-hidden="true">
      {said.map((s) => <p key={s.id}><TraderFace who={s.who!} /><b>{s.by}</b><i>{s.text}</i><time>{etTime(s.at)}</time></p>)}
    </div>
  );
}
