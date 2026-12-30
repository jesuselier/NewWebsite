"use client";

import Image from "next/image";
import { memo, useState } from "react";
import { since } from "@/lib/hub/activity";
import { SIGNALS_URL } from "@/lib/hub/deskAsk";
import { isFresh, type SignalsView } from "@/lib/hub/signals";
import { useNow } from "../../hub/_components/clock";
import { DISCORD_MARK } from "../../subnets/_components/LinkIcons";
import { useCut } from "../../subnets/_components/cut";
import Icon from "./Icon";
import jesus from "./jesus.webp";
import shizzy from "./shizzy.webp";
import { More, TalkRow } from "./News";
import type { Signals as State } from "./signals";

type Signal = SignalsView["signals"][number];
/** The traders' pictures, in the order of TRADERS (lib/hub/signals.ts). */
const FACES = [jesus, shizzy];

/** One post of the signals channel: its words as they are, and its pictures, each opening whole. A new one is lit green;
 * `just`: it came in while the member was looking. */
const SignalRow = memo(function SignalRow({ s, age, fresh, just }: { s: Signal; age: string; fresh: boolean; just: boolean }) {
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
      {cut || open ? <div className="tn-do"><span /><More open={open} onTap={() => setOpen(!open)} /></div> : null}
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
export default function Signals({ data, failed, rows }: State & { rows: number }) {
  const [opened] = useState(() => Date.now());
  const now = useNow() ?? opened;
  if (!data) return <p className="tm-note">{failed ? "Discord didn\u2019t answer. Trying again." : "Reading Discord"}</p>;
  const all = [...data.signals.map((s) => ({ at: s.at, s, t: null })), ...data.talks.map((t) => ({ at: t.at, s: null, t }))].sort((a, b) => b.at - a.at).slice(0, rows);
  if (!all.length) return <div className="tm-none-yet"><Icon of="signals" size={32} /><p>The next signal shows up here</p></div>;
  return (
    <ul className="tm-feed tn ts">
      {all.map(({ at, s, t }) => (s ? <SignalRow key={s.id} s={s} age={since(now - at)} fresh={isFresh(at, now)} just={at > opened} /> : <TalkRow key={t!.id} t={t!} age={since(now - at)} fresh={at > opened} />))}
    </ul>
  );
}
