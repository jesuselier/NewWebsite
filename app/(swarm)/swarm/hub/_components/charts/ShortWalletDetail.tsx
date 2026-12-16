"use client";

import { useState, type CSSProperties } from "react";
import {
  WALLET_FOLD,
  WALLET_SHORTS_FOLD,
  wallet30Rows,
  walletBar,
  walletDay,
  walletHow,
  walletNowRows,
  walletShortRows,
  walletTiles,
  type NameSn,
  type WalletHolding,
  type WalletSigned,
  type WalletTile,
} from "@/lib/hub/charts/shorts";
import { num } from "@/lib/hub/format";
import { walletView, type ShortersAnswer, type WalletView } from "@/lib/hub/shorters";
import { InfoIcon } from "./Icons";
import Seg from "./Seg";
import StatTiles, { TileUnit, type StatTile } from "./StatTiles";

/**
 * A shorter's wallet, the breakdown under its row (Dec 16, 2026): the lazy part of charts/ShortWallet.tsx, loaded on
 * the first open. At most 5 tiles (lib/hub/charts/shorts.ts walletTiles), the holdings now as a bar and a table, or with
 * the 30D switch each holding at the day block and now (a new wallet, or an answer without its 30D part, has that option
 * disabled), the wallet's open shorts, and How to read this wallet closed at the end (the Subnet limits footnote's look).
 * Every string is the pure layout's, so the tests check exactly what is printed. Phones keep 3 columns, a muted second
 * line under each holding; the tables never scroll sideways (charts-bittensor.css, sh-w classes).
 */

/** A subnet: its name, then its number muted; without a name the number alone (ShortsTable.tsx's Subnet). */
function Subnet({ s }: { s: NameSn }) {
  if (!s.name) return <>{s.sn}</>;
  return (
    <span className="sh-nm">
      {s.name} <span className="sh-sn">{s.sn}</span>
    </span>
  );
}

/** A holding's name: a subnet, or the row's own words; a deregistered subnet's number then "Deregistered" muted. */
function Holding({ h }: { h: WalletHolding }) {
  const label = typeof h.label === "string" ? <>{h.label}</> : <Subnet s={h.label} />;
  return (
    <>
      {label}
      {h.dereg ? <span className="sh-wm"> Deregistered</span> : null}
      {h.sub ? <span className="sh-cp">{h.sub}</span> : null}
    </>
  );
}

/** A signed change in the hub's up and down tones (the tone on a span: .chg is inline-flex). */
function Signed({ x }: { x: WalletSigned | null }) {
  if (!x) return null;
  return x.tone ? <span className={`chg ${x.tone}`}>{x.text}</span> : <>{x.text}</>;
}

const tau = (value: string) => (
  <>
    {value} <TileUnit>τ</TileUnit>
  </>
);

function statTile(t: WalletTile): StatTile {
  if (t.cols) return { label: t.label, value: undefined, cols: t.cols.map((c) => ({ key: c.key, value: tau(c.value), sub: c.sub })) };
  return { label: t.label, short: t.short, value: t.tau && t.value ? tau(t.value) : t.value, sub: t.sub, tone: t.tone };
}

/** "Show all 14" / "Show fewer" under a folded table. */
function More({ open, n, onToggle }: { open: boolean; n: number; onToggle: () => void }) {
  return (
    <button type="button" className="btn-out sh-wmore" aria-expanded={open} onClick={onToggle}>
      {open ? "Show fewer" : `Show all ${num(n)}`}
    </button>
  );
}

function NowPart({ v, names }: { v: WalletView; names: ReadonlyMap<number, string> }) {
  const [all, setAll] = useState(false);
  const bar = walletBar(v);
  const now = walletNowRows(v, names);
  const fold = now.rows.length > WALLET_FOLD;
  return (
    <>
      {bar.length ? (
        <>
          <div className="sh-wbar" aria-hidden="true">
            {bar.map((p) => (
              <span key={p.label} style={{ "--k": `var(${p.token})`, width: `${(p.share * 100).toFixed(2)}%` } as CSSProperties} />
            ))}
          </div>
          <ul className="legend sh-wlg">
            {bar.map((p) => (
              <li key={p.label}>
                <span className="lk lk-rect" style={{ "--k": `var(${p.token})` } as CSSProperties} aria-hidden="true" />
                {p.label} <b>{p.text}</b>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="sh-wt">
        <table className="sh-wx">
          <caption className="sr-only">{`Holdings now, at block ${num(v.now.block)}`}</caption>
          <thead>
            <tr>
              <th scope="col">Holding</th>
              <th scope="col" className="sh-cd">
                Alpha
              </th>
              <th scope="col" className="sh-cd">
                Price τ
              </th>
              <th scope="col">Value τ</th>
              {v.now.usd !== null ? (
                <th scope="col" className="sh-cd">
                  Value $
                </th>
              ) : null}
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {now.rows.map((r, i) => (
              <tr key={r.key} className={fold && !all && i >= WALLET_FOLD ? "sh-wf" : undefined}>
                <th scope="row">
                  <Holding h={r} />
                </th>
                <td className="sh-cd">{r.note ? <span className="sh-mu">{r.note}</span> : r.alpha}</td>
                <td className="sh-cd">{r.price}</td>
                <td>
                  {r.value}
                  {r.usd ? <span className="sh-cp">{r.usd}</span> : null}
                </td>
                {v.now.usd !== null ? <td className="sh-cd">{r.usd}</td> : null}
                <td>{now.shares[i]}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="sh-cd" />
              <td className="sh-cd" />
              <td>
                {now.total.value}
                {now.total.usd ? <span className="sh-cp">{now.total.usd}</span> : null}
              </td>
              {v.now.usd !== null ? <td className="sh-cd">{now.total.usd}</td> : null}
              <td>100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {fold ? <More open={all} n={now.rows.length} onToggle={() => setAll((x) => !x)} /> : null}
    </>
  );
}

function ThirtyPart({ v, d30, day }: { v: WalletView; d30: NonNullable<ReturnType<typeof wallet30Rows>>; day: string }) {
  const [all, setAll] = useState(false);
  const fold = d30.rows.length > WALLET_FOLD;
  return (
    <>
      <div className="sh-wt">
        <table className="sh-wx">
          <caption className="sr-only">{`Holdings on ${day}, block ${num(v.then ? v.then.block : 0)}, and now, block ${num(v.now.block)}`}</caption>
          <thead>
            <tr>
              <th scope="col">Holding</th>
              <th scope="col" className="sh-cd">{`α ${day}`}</th>
              <th scope="col" className="sh-cd">
                α now
              </th>
              <th scope="col" className="sh-cd">{`${day} τ`}</th>
              <th scope="col" className="sh-cd">
                Now τ
              </th>
              <th scope="col">Change τ</th>
              <th scope="col">Price move τ</th>
            </tr>
          </thead>
          <tbody>
            {d30.rows.map((r, i) => (
              <tr key={r.key} className={fold && !all && i >= WALLET_FOLD ? "sh-wf" : undefined}>
                <th scope="row">
                  <Holding h={r} />
                </th>
                <td className="sh-cd">{r.aThen}</td>
                <td className="sh-cd">{r.aNow}</td>
                <td className="sh-cd">{r.then}</td>
                <td className="sh-cd">{r.now}</td>
                <td>
                  <Signed x={r.change} />
                </td>
                <td>
                  <Signed x={r.pm} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                Total<span className="sh-cp">{`${d30.total.then} → ${d30.total.now}`}</span>
              </th>
              <td className="sh-cd" />
              <td className="sh-cd" />
              <td className="sh-cd">{d30.total.then}</td>
              <td className="sh-cd">{d30.total.now}</td>
              <td>
                <Signed x={d30.total.change} />
              </td>
              <td>
                <Signed x={d30.total.pm} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {fold ? <More open={all} n={d30.rows.length} onToggle={() => setAll((x) => !x)} /> : null}
    </>
  );
}

function ShortsPart({ v, names }: { v: WalletView; names: ReadonlyMap<number, string> }) {
  const [all, setAll] = useState(false);
  const sh = walletShortRows(v, names);
  const fold = sh.rows.length > WALLET_SHORTS_FOLD;
  return (
    <section className="sh-wsec" aria-labelledby="sh-wd-s">
      <div className="sh-wsh">
        <h5 className="sh-wh5" id="sh-wd-s">
          Open shorts<span className="sh-wn">{num(sh.rows.length)}</span>
        </h5>
      </div>
      <div className="sh-wt">
        <table className="sh-wx">
          <caption className="sr-only">{`Open shorts of this wallet, at block ${num(v.now.block)}`}</caption>
          <thead>
            <tr>
              <th scope="col">Subnet</th>
              <th scope="col">Value τ</th>
              <th scope="col">P&amp;L τ</th>
              <th scope="col" className="sh-cd">
                Collateral τ
              </th>
              <th scope="col" className="sh-cd">
                Rate
              </th>
              <th scope="col" className="sh-cd">
                Opened
              </th>
              <th scope="col">Ends</th>
            </tr>
          </thead>
          <tbody>
            {sh.rows.map((r, i) => (
              <tr key={r.key} className={fold && !all && i >= WALLET_SHORTS_FOLD ? "sh-wf" : undefined}>
                <th scope="row">
                  <Subnet s={r.subnet} />
                </th>
                <td>{r.value}</td>
                <td className={r.pnl.muted ? "sh-mu" : undefined}>{r.pnl.tone ? <span className={`chg ${r.pnl.tone}`}>{r.pnl.text}</span> : r.pnl.text}</td>
                <td className="sh-cd">{r.collateral}</td>
                <td className="sh-cd">{r.rate}</td>
                <td className="sh-cd">{r.opened}</td>
                <td className={r.ends.overdue ? "sh-od" : undefined}>{r.ends.text}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{sh.total.value}</td>
              <td>
                <Signed x={sh.total.pnl} />
              </td>
              <td className="sh-cd">{sh.total.collateral}</td>
              <td className="sh-cd" />
              <td className="sh-cd" />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {fold ? <More open={all} n={sh.rows.length} onToggle={() => setAll((x) => !x)} /> : null}
    </section>
  );
}

/** How to read this wallet: a native details, closed, in the Subnet limits footnote's look. */
function How({ v }: { v: WalletView }) {
  return (
    <details className="sh-lim sh-whow">
      <summary>
        <span className="sh-lim-in">
          <InfoIcon />
          <span className="sh-lim-t">
            <span className="sh-lim-f">
              How to read this wallet
              <span className="sh-lim-c" aria-hidden="true" />
            </span>
          </span>
        </span>
      </summary>
      <dl>
        {walletHow(v).map((it) => (
          <div key={it.term}>
            <dt>{it.term}</dt>
            <dd>{it.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export default function ShortWalletDetail({ answer, k }: { answer: ShortersAnswer; k: string }) {
  const [view, setView] = useState<"now" | "30d">("now");
  const v = walletView(answer, k);
  if (!v) return null;
  const names = new Map(Object.entries(answer.names).map(([n, x]) => [Number(n), x] as const));
  const day = walletDay(v);
  const d30 = v.has30 ? wallet30Rows(v, names) : null;
  const can30 = v.has30 && !v.isNew && d30 !== null;
  const shown = can30 && d30 && day ? view : "now";
  return (
    <>
      <div className="c-top">
        <StatTiles items={walletTiles(v).map(statTile)} />
      </div>
      <section className="sh-wsec" aria-labelledby="sh-wd-h">
        <div className="sh-wsh">
          <h5 className="sh-wh5" id="sh-wd-h">
            Holdings<span className="sh-wn">{shown === "30d" && day ? `${day} and now` : "now"}</span>
          </h5>
          <Seg
            label="Holdings view"
            options={[
              { value: "now", label: "Now" },
              { value: "30d", label: "30D", disabled: !can30 },
            ]}
            value={shown}
            onChange={setView}
          />
        </div>
        {shown === "30d" && d30 && day ? <ThirtyPart v={v} d30={d30} day={day} /> : <NowPart v={v} names={names} />}
      </section>
      {v.shorts.length ? <ShortsPart v={v} names={names} /> : null}
      <How v={v} />
    </>
  );
}
