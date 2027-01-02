import "server-only";
import { after } from "next/server";
import { bagAlerts, type BagsRun } from "./bagAlerts";
import { patiently } from "./cached";
import type { CoinsView } from "./coins";
import { DESK, type DeskPage } from "./deskAsk";
import { putReady, takeReady, type Ready } from "./ready";
import { flowView, type FlowView } from "./rotation";
import { getCoins } from "./sources-coins";
import type { NetTableView } from "./netTable";
import { getSubnetTable, getTerminal, getTrendPage, getWhaleView } from "./sources-subnet-pages";
import { dayShifts } from "./sources-trades";
import { netRow, type NetRow, type TermView } from "./terminal";
import type { TrendDeskPage, TrendPage } from "./trendPage";
import { whaleAlerts, type AlertsRun } from "./whaleAlerts";
import type { WhaleView } from "./whales";

// The numbers of the members' terminal and of whale watch, as one answer to the browser (Dec 28, 2026; api/hub/desk). They
// are not in the pages themselves: a saved page is a write of about 65 KB (terminal) or 40 KB (whale watch) that
// the hosting plan counts every time it is made again, and an answer costs none; each server keeps the text it sent, and
// the store keeps it for the servers that come after (ready.ts), so nobody waits for the chain.

export type TerminalDesk = { view: TermView; whales: WhaleView };
export type WhalesDesk = { whales: WhaleView; rows: NetRow[] };

/** An answer older than this is handed out all the same, and a newer one made right after. */
const FRESH_MS = 300_000;
const readyDesk = (page: DeskPage) => `desk${DESK}:${page}`;
const kept = new Map<DeskPage, Ready>();
const making = new Map<DeskPage, Promise<Ready | null>>();
const old = (r: Ready | null | undefined): boolean => !r || Date.now() - r.at >= FRESH_MS;

/** The terminal and whale watch are made of the same two readings: asked for at the same time, each is made once. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let on: Promise<T> | null = null;
  return () => (on ??= read().finally(() => (on = null)));
}
const whalesNow = once(getWhaleView);
const termNow = once(getTerminal);

async function bodyOf(page: DeskPage): Promise<TerminalDesk | WhalesDesk | TrendDeskPage | NetTableView | CoinsView | FlowView | null> {
  if (page === "crypto") return getCoins();
  if (page === "trending") {
    // the live trades beside it need only whale watch's codes; without them the rest stands
    const [trend, whales] = await Promise.all([getTrendPage(), whalesNow().catch(() => null)]);
    return trend && { ...trend, codes: whales?.codes ?? null };
  }
  if (page === "flow") {
    const [day, view] = await Promise.all([dayShifts(), termNow()]);
    return day && view && flowView(day.shifts, new Map(view.rows.map((r) => [r.n, { n: r.n, name: r.name, logo: r.logo }])), { at: day.at, from: day.from, taoUsd: view.taoUsd });
  }
  if (page === "subnets") {
    // without the big moves the rest of the table stands
    const [whales, view] = await Promise.all([whalesNow().catch(() => null), termNow()]);
    return view && getSubnetTable(view, whales);
  }
  const [whales, view] = await Promise.all([whalesNow(), termNow()]);
  if (!whales) return null;
  if (page === "whales") return { whales, rows: view?.rows.map(netRow) ?? [] };
  return view && { view, whales };
}

async function make(page: DeskPage): Promise<Ready | null> {
  const body = await bodyOf(page);
  if (!body) return null;
  const next = { at: Date.now(), body: JSON.stringify(body) };
  kept.set(page, next);
  await putReady([{ name: readyDesk(page), ...next }]);
  return next;
}
/** `asked`: somebody waits for it. When nobody does, it is made of new readings, not of the ones the answer before it had. */
function again(page: DeskPage, asked = false): Promise<Ready | null> {
  const on = making.get(page);
  if (on) return on;
  const run = (asked ? make(page) : patiently(() => make(page)))
    .catch((e: unknown) => {
      console.warn(`[hub] ${page}: ${(e as Error)?.message}`);
      return null;
    })
    .finally(() => making.delete(page));
  making.set(page, run);
  return run;
}

/** The page's numbers as JSON, and when they were made; null when the chain has never answered. */
export async function deskText(page: DeskPage): Promise<Ready | null> {
  let last = kept.get(page) ?? null;
  if (old(last)) {
    const [ready] = await takeReady([readyDesk(page)]);
    if (ready && ready.at > (last?.at ?? 0)) kept.set(page, (last = ready));
  }
  if (!last) return again(page, true);
  if (old(last)) after(() => again(page));
  return last;
}

/** When this server last did the clock's work: a call right after it finds little left to do. */
let ticked = 0;
/**
 * With the clock (api/hub/whales/tick): the answers made again of new readings, Discord told what is new, and the members' phones what happened to what they hold.
 * Whether an answer was made a moment ago does not count: a visit makes one of the readings that are there, which can be ten
 * minutes old, and the phones were then told of those.
 */
export async function deskTick(): Promise<{ desks: number; alerts: AlertsRun | "no answer from the chain" | "failed"; bags: BagsRun | "failed" }> {
  const pages = ["terminal", "whales", "trending", "crypto", "subnets", "flow"] as const;
  const have = await takeReady(pages.map(readyDesk));
  const all = Date.now() - ticked >= FRESH_MS;
  ticked = Date.now();
  const [view, ...done] = await Promise.all([patiently(whalesNow), ...pages.map((p, i) => (all || old(have[i]) ? again(p) : null))]);
  const text = (i: number): string | null => (done[i] ?? have[i])?.body ?? null;
  const [term, trend] = [text(0), text(2)];
  // one that fails must not stop the other
  const desk = term ? (JSON.parse(term) as TerminalDesk) : null;
  const [bags, alerts] = await Promise.allSettled([
    desk ? bagAlerts(desk, trend ? (JSON.parse(trend) as TrendPage) : null) : ("off" as const),
    // without the pools nobody knows what is big for a subnet: told next time
    view && desk ? whaleAlerts(view, new Map(desk.view.rows.map((r) => [r.n, r.pool]))) : ("no answer from the chain" as const),
  ]);
  if (bags.status === "rejected") console.warn(`[hub] bags: ${(bags.reason as Error)?.message} ${String((bags.reason as Error)?.cause ?? "")}`);
  // nor may it stop what comes after (the teams' posts, their code, the trades): the move is told next time, for only what Discord took counts as told
  if (alerts.status === "rejected") console.warn(`[hub] whales: ${(alerts.reason as Error)?.message}`);
  return { desks: done.filter(Boolean).length, alerts: alerts.status === "fulfilled" ? alerts.value : "failed", bags: bags.status === "fulfilled" ? bags.value : "failed" };
}
