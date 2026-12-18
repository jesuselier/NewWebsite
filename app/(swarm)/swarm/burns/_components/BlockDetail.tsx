"use client";

import { useState, useSyncExternalStore } from "react";
import { blockText, taoOf, tau, tau4 } from "@/lib/hub/burns";
import { BlockReads, MICRO_RAO, polkadotBlockUrl, readBlockBurn, shownOf, type BlockView } from "@/lib/hub/burnsBlock";
import { BURNS_HTTP, rpcBody } from "@/lib/hub/burnsLive";
import ScreenerLogo from "../../hub/_components/ScreenerLogo";
import type { Blk } from "./burnsStore";

/** The subnets a block's detail names, largest first (the rest are one line, its table behind it). */
export const TOP = 5;
const ZERO = BigInt(0);
/** A read's time limit: the exact read is about 75 KB down, under a second on the lite node. */
const ASK_TIMEOUT_MS = 15_000;
/** The new-blocks count shows 99+ past this (a row held open from the server's head, up to a day behind). */
const MAX_NEW = 99;

let rid = 1;

/** One JSON-RPC call to the page's node over HTTP (lib/hub/burnsLive.ts BURNS_HTTP): no cookie, no referrer, a limit. */
async function httpRpc(method: string, params: unknown[]): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ASK_TIMEOUT_MS);
  try {
    const res = await fetch(BURNS_HTTP, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: rpcBody(rid++, method, params),
      signal: ctl.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw new Error(`burns: HTTP ${res.status}`);
    const j = (await res.json()) as { result?: unknown; error?: unknown } | null;
    if (!j || j.error !== undefined || j.result === undefined) throw new Error("burns: no result");
    return j.result;
  } finally {
    clearTimeout(t);
  }
}

/**
 * The ledger's block reads (lib/hub/burnsBlock.ts BlockReads): made once and subscribed to, so the ledger redraws when a
 * read lands. Nothing is read until a row is opened; each read takes its subnets from the block's parent, so a subnet
 * newer than the server's render is counted too.
 */
export function useBlockReads(): BlockReads {
  const [reads] = useState(() => new BlockReads((block) => readBlockBurn(httpRpc, block)));
  useSyncExternalStore(reads.subscribe, reads.version, reads.version);
  return reads;
}

type Name = { name: string; logoV: string };

/** Units of the 6th place (lib/hub/burnsBlock.ts shownOf) as τ to 6 places. */
function six(units: bigint): string {
  return tau(Number(units) / 1e6, 6);
}

/** Rao to the 6th place, rounded half up as shownOf rounds the pool tax. */
function sixOf(rao: bigint): string {
  return six((rao + MICRO_RAO / BigInt(2)) / MICRO_RAO);
}

/** A subnet's logo, name and "SN n", as Pool tax by subnet shows them. */
function SubnetName({ netuid, nm }: { netuid: number; nm: Name | undefined }) {
  const name = nm ? nm.name : "";
  return (
    <>
      <span className="sn-lg">
        <ScreenerLogo netuid={netuid} name={name || `SN${netuid}`} logo={nm && nm.logoV ? nm.logoV : null} />
      </span>
      <span className="sn-name">
        {name ? <span className="sn-nm">{name}</span> : null}
        <span className="sn-id">SN{netuid}</span>
      </span>
    </>
  );
}

/** The full block in Polkadot.js Apps: a plain link, in a new tab. */
export function PolkadotLink({ block, className }: { block: number; className: string }) {
  return (
    <a className={className} href={polkadotBlockUrl(block)} target="_blank" rel="noopener">
      Full block in Polkadot.js<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

type Props = {
  b: Blk;
  view: BlockView;
  names: ReadonlyMap<number, Name>;
  /** Taxed pools at the newest read (the line a failed read shows). */
  pools: number;
  /** Blocks newer than the held list's top (the reader's place is kept while a row is open). */
  pending: number;
  onRetry: () => void;
  onNewest: () => void;
};

/**
 * A block's detail, under its row in Block by block (Dec 18, 2026, Jesus chose "Show it on our page"): labels and
 * numbers only. The block's pool tax and other burns, its top 5 subnets by TAO burned (logo, name, SN n, a bar to the
 * largest, τ to 6 places), one line for the rest with their sum (it opens the table of them), and the full block in
 * Polkadot.js. The shown parts add up to the shown pool tax (shownOf). While the read is out, quiet placeholders at the
 * loaded rows' own height, so the numbers land without a jump; when it fails or the block is too old to read, the
 * row's own numbers at the row's 4 places (the newest pools' model, not the block's), the line for all the pools and
 * the link, with Retry when asking again can help. The "+N new" button keeps its place at the top right (hidden, not
 * removed, at 0), so a block arriving never moves anything.
 */
export default function BlockDetail({ b, view, names, pools, pending, onRetry, onNewest }: Props) {
  const burn = view.kind === "ok" ? view.burn : null;
  const tax = burn ? burn.tax : b.tax;
  const other = b.thisBlock > tax ? b.thisBlock - tax : ZERO;
  const wait = view.kind === "wait";
  const parts = burn ? shownOf(burn, TOP) : null;
  const max = parts && parts.top.length ? Number(parts.top[0][1]) : 0;
  const n = Math.min(pending, MAX_NEW);
  // a read block: its own numbers to 6 places; else the row's, at the row's 4
  const taxText = parts ? six(parts.tax) : tau4(taoOf(tax));
  const otherText = parts ? sixOf(other) : tau4(taoOf(other));
  return (
    <div className="lg-d" data-state={view.kind} aria-busy={wait}>
      <div className="lg-dh">
        <dl className="lg-sum">
          <div>
            <dt>
              <i className="sw lg-sw-p" aria-hidden="true" />
              Pool tax τ
            </dt>
            <dd>{wait ? <i className="lg-ph lg-ph-n" aria-hidden="true" /> : taxText}</dd>
          </div>
          <div>
            <dt>
              <i className="sw lg-sw-o" aria-hidden="true" />
              Other τ
            </dt>
            <dd>{wait ? <i className="lg-ph lg-ph-n" aria-hidden="true" /> : otherText}</dd>
          </div>
        </dl>
        <button type="button" className={pending > 0 ? "btn-out lg-q" : "btn-out lg-q lg-q-off"} onClick={onNewest}>
          <span className="sr-only">Show </span>
          {pending > MAX_NEW ? `${MAX_NEW}+ new` : `+${n} new`}
          <span className="sr-only">{n === 1 ? " block" : " blocks"}</span>
        </button>
      </div>
      {parts ? (
        <>
          <ol className="lg-sn" aria-label="Pool tax by subnet in this block">
            {parts.top.map(([netuid, units]) => (
              <li key={netuid} className="lg-sr">
                <SubnetName netuid={netuid} nm={names.get(netuid)} />
                <span className="lg-tr" aria-hidden="true">
                  <i className="sn-fill" style={{ transform: `scaleX(${Math.max(0.004, max > 0 ? Number(units) / max : 0).toFixed(4)})` }} />
                </span>
                <span className="lg-sv">
                  {six(units)}
                  <span className="sr-only"> τ</span>
                </span>
              </li>
            ))}
          </ol>
          {parts.more > 0 ? (
            <details className="lg-all">
              <summary>
                <span className="lg-rk">{`${parts.more} more ${parts.more === 1 ? "subnet" : "subnets"}`}</span>
                <span className="lg-sv">
                  {six(parts.moreUnits)}
                  <span className="sr-only"> τ</span>
                </span>
              </summary>
              <div className="bs-all-wrap lg-all-wrap" role="region" aria-label={`Block ${blockText(b.block)}, the other subnets`} tabIndex={0}>
                <table className="bs-all lg-all-t">
                  <caption className="sr-only">Other subnets by pool tax</caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Subnet</th>
                      <th scope="col">τ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parts.rest.map(([netuid, units], i) => {
                      const nm = names.get(netuid);
                      return (
                        <tr key={netuid}>
                          <td>{TOP + i + 1}</td>
                          <th scope="row">
                            {nm && nm.name ? `${nm.name} ` : ""}
                            <span className="sn-id">SN{netuid}</span>
                          </th>
                          <td>{six(units)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </>
      ) : wait ? (
        <div className="lg-wait" aria-hidden="true">
          {Array.from({ length: TOP }, (_, i) => (
            <div key={i} className="lg-sr">
              <i className="lg-ph lg-ph-lg" />
              <i className="lg-ph lg-ph-nm" />
              <i className="lg-ph lg-ph-tr" />
              <i className="lg-ph lg-ph-n" />
            </div>
          ))}
          <div className="lg-rest">
            <i className="lg-ph lg-ph-nm" />
            <i className="lg-ph lg-ph-n" />
          </div>
        </div>
      ) : (
        <p className="lg-rest">
          <span className="lg-rk">{`${pools} ${pools === 1 ? "subnet" : "subnets"}`}</span>
          <span className="lg-sv">
            {tau4(taoOf(b.tax))}
            <span className="sr-only"> τ</span>
          </span>
        </p>
      )}
      <div className="lg-ft">
        <PolkadotLink block={b.block} className="btn-out lg-pj" />
        {view.kind === "fail" && view.retry ? (
          <button type="button" className="btn-out lg-retry" onClick={onRetry}>
            Retry
          </button>
        ) : null}
      </div>
    </div>
  );
}
