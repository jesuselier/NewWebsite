"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { REFER_PERCENT } from "@/lib/hub/affiliate";
import { artSrc, lineOf, lookOf, LOOKS, type Deal, type Mark } from "@/lib/hub/pnl";
import { useMyName } from "../../_member/myName";
import Window from "../../_member/Window";
import { useCharts } from "../../terminal/_components/live";
import { dealWords, drawDeal, H, W } from "./pnlArt";
import { usePriceAt } from "./prices";
import { putLook, useLook } from "./store";
import { wordsOf, type Bagful } from "./useBags";

/** Which one: a sale's block and subnet, or the subnet alone for what is still held. */
function dealOf(b: Bagful, of: string): Deal | null {
  const [n, at] = of.split(" ").map(Number);
  const mine = (from: number, to: number) => b.trades.flatMap((t): Mark[] => (t.n === n && t.t >= from && t.t <= to && t.price !== null ? [{ t: t.t, p: t.price, buy: t.buy }] : []));
  if (at) {
    const t = b.trades.find((x) => x.n === n && x.b === at && !x.buy);
    if (!t?.was || t.by === null || t.gain === null || t.price === null) return null;
    return { n, name: t.row?.name ?? `Subnet ${n}`, logo: t.row?.logo ?? null, open: false, unit: b.unit, by: t.by, gain: t.gain, entry: t.was.entry, exit: t.price, from: t.was.from, to: t.t, marks: mine(t.was.from, t.t) };
  }
  const r = b.rows.find((x) => x.n === n);
  if (!r || r.entry === null || r.since === null || r.by === null || r.gain === null) return null;
  return { n, name: r.row?.name ?? `Subnet ${n}`, logo: r.row?.logo ?? null, open: true, unit: b.unit, by: r.by, gain: r.gain, entry: r.entry, exit: r.worth / r.tokens, from: r.since, to: b.now, marks: mine(r.since, b.now) };
}

const CHARTS_MS = 89 * 86_400_000;
const pictureOf = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, "image/png"));
const fileOf = (blob: Blob, name: string): File => new File([blob], `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "subnet"}-pnl.png`, { type: "image/png" });
const shares = (): boolean => typeof navigator.canShare === "function" && matchMedia("(pointer: coarse)").matches && navigator.canShare({ files: [new File([new Blob()], "a.png", { type: "image/png" })] });
const copies = (): boolean => typeof ClipboardItem === "function" && !!navigator.clipboard?.write;

/**
 * A trade's card, to save or to share (Jesus, Jan 1, 2027: "can you add pnl cards for trades that we make entry and
 * exits"): a sale with what it was bought at, or what is still held with what it is worth now. Percent alone until the
 * member asks for the amount: a card is for others to see. Drawn here in the browser, and sent nowhere by us.
 */
export default function PnlCard({ b, of, onClose }: { b: Bagful; of: string; onClose: () => void }) {
  const d = dealOf(b, of);
  return createPortal(
    <div className="sn wh">
      <Window open label="PnL card" at={of} onClose={onClose}>
        <header className="mw-top"><h2>PnL card</h2></header>
        {d ? <Card d={d} /> : <p className="mw-note">This trade has no known entry.</p>}
      </Window>
    </div>,
    document.body,
  );
}

function Card({ d }: { d: Deal }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const made = useRef<Blob | null>(null);
  /** What the picture says now. */
  const [drawn, setDrawn] = useState("");
  const [withAmount, setWithAmount] = useState(false);
  const [did, setDid] = useState("");
  const [how] = useState(() => (shares() ? "share" : copies() ? "copy" : "save"));
  const ns = useMemo(() => [0, d.n], [d.n]);
  const charts = useCharts(ns);
  const early = d.from < d.to - CHARTS_MS;
  const old = useMemo(() => (early ? [d.n] : null), [early, d.n]);
  const priceAt = usePriceAt(charts, old);
  const amount = withAmount ? wordsOf(d.unit, false).signed(d.gain) : null;
  const words = dealWords(d, amount);
  const picked = useLook();
  const look = picked ?? lookOf(d);
  const { whop, name, keep } = useMyName();
  const [typed, setTyped] = useState<string | null>(null);
  // what it says is its key: the page's prices move with every block, and the picture is drawn when its words change
  const key = `${words} ${d.from} ${d.marks.length} ${look} ${name}`;
  // and its code is the member's own before anyone can share it
  const ready = drawn === key && (whop !== undefined || name !== null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let on = true;
    made.current = null;
    const usd = d.unit === "usd";
    const line = lineOf(d, (t) => {
      const [p, rate] = [priceAt(d.n, t), usd ? priceAt(0, t) : 1];
      return p === null || rate === null ? null : p * rate;
    });
    drawDeal(el, d, line, amount, look, name, () => !on).then(async (done) => {
      if (!done || !on) return;
      setDrawn(key);
      const blob = await pictureOf(el);
      if (on) made.current = blob;
    }, () => undefined);
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, priceAt]);
  useEffect(() => {
    if (!did) return;
    const t = setTimeout(() => setDid(""), 2_000);
    return () => clearTimeout(t);
  }, [did]);

  const save = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileOf(blob, d.name).name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setDid("save");
  };
  const go = async (what: string) => {
    // it is there already, so that the tap still counts when the phone's sheet is asked for
    const blob = made.current ?? (canvas.current ? await pictureOf(canvas.current) : null);
    if (!blob) return;
    if (what === "save") return save(blob);
    try {
      if (what === "share") await navigator.share({ files: [fileOf(blob, d.name)] });
      else {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setDid("copy");
      }
    } catch (e) {
      // closing the sheet is no fault
      if (!(e instanceof DOMException && e.name === "AbortError")) save(blob);
    }
  };
  return (
    <div className="pn">
      <canvas ref={canvas} width={W} height={H} role="img" aria-label={words} data-on={drawn !== "" || undefined} />
      <div className="pn-looks" role="group" aria-label="The card's picture">
        {LOOKS.map((l) => (
          // eslint-disable-next-line @next/next/no-img-element -- a small file of ours
          <button key={l.key} type="button" title={l.label} aria-label={l.label} aria-pressed={l.key === look} onClick={() => putLook(l.key)}><img src={artSrc(l.key, true)} alt="" width={117} height={66} /></button>
        ))}
      </div>
      <button type="button" role="switch" aria-checked={withAmount} className="wh-sw" onClick={() => setWithAmount((was) => !was)}>Show the amount</button>
      {whop === null ? (
        <label className="pn-own">
          For your affiliate link
          <input value={typed ?? name ?? ""} onChange={(e) => { setTyped(e.target.value); keep(e.target.value); }} placeholder="Whop username" maxLength={65} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} />
        </label>
      ) : (
        <p className="pn-own">You get {REFER_PERCENT}% from everyone who joins with the QR code.</p>
      )}
      <div className="pn-do">
        {how === "save" ? null : <button type="button" className="pf-go" disabled={!ready} onClick={() => go(how)}>{how === "share" ? "Share" : did === "copy" ? "Copied" : "Copy picture"}</button>}
        <button type="button" className={how === "save" ? "pf-go" : "btn-out"} disabled={!ready} onClick={() => go("save")}>{did === "save" ? "Saved" : "Save picture"}</button>
      </div>
    </div>
  );
}
