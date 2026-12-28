import "server-only";
import { cache } from "react";
import { logoOf } from "./bittensorScreener";
import { flowCells } from "./subnetFlows";
import { getBittensor } from "./sources";
import { getCandleBook } from "./sources-candles";
import { getRevenue } from "./sources-revenue";
import { getHolders, getScoreRaw, getSubnetFacts } from "./sources-subnet-facts";
import { levelOf, SCORE_PARTS, scoreOf, type BoardRow, type Score, type ScoreCard } from "./holdScore";
import { getShorts, getSubnetIdentities, getSubnetRecent } from "./sources-subnets";
import { CANDLE_RANGES, DAY, inUsd } from "./subnetCandles";
import { compareRows, type Moves } from "./subnetCompare";
import { factsOf, type Fact } from "./subnetFacts";
import { unlockPlan, walletRows, type Unlock, type WalletRow } from "./subnetWallets";
import type { NameRow } from "./subnetNames";
import { storyOf, subnetSlug, type SubnetStory } from "./subnetPages";
import { chartOf, monthYear, opensOf, ordinal, overviewUnit, type ChartSet, type Opens, type OverviewItem } from "./subnetView";
import { poolOf } from "./tradeCost";
import type { Side } from "@/app/(swarm)/swarm/subnets/_components/Compare";
import type { Tile } from "@/app/(swarm)/swarm/subnets/_components/SubnetTiles";
import type { SubnetRow } from "./types";

// What the subnet pages read (Dec 26, 2026): the hub's own sources, once per page render, and the candle readings
// (sources-candles.ts). Every one of them is cached, so a visit reads no node.

type Read = {
  rows: SubnetRow[];
  book: Awaited<ReturnType<typeof getCandleBook>>;
  ids: Record<string, { logo?: string; web?: string; gh?: string; about?: string }>;
  asOf: number;
};

const bySize = (rows: readonly SubnetRow[]): SubnetRow[] =>
  rows.filter((r) => r.netuid > 0).sort((a, b) => Number(b.started) - Number(a.started) || (b.marketCapTao ?? -1) - (a.marketCapTao ?? -1) || a.netuid - b.netuid);

const read = cache(async (): Promise<Read | null> => {
  const [snap, book, ids] = await Promise.all([getBittensor(), getCandleBook(), getSubnetIdentities()]);
  if (!snap.ok) return null;
  const rows = bySize(snap.data.subnets);
  return { rows, book, ids: ids.ok ? ids.data : {}, asOf: snap.asOf };
});

const nameOf = (r: SubnetRow): string => storyOf(r.netuid, r.registeredAt)?.name ?? r.name;

const dayText = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

/** A subnet has a price history to judge from this many days on. */
const YOUNG_DAYS = 14;

/** This instance's last week of inflows by subnet and the block it registered at: one reading that does not load must not move every score. */
const inflows = new Map<string, number>();

/** Every subnet's score, by number (lib/hub/holdScore.ts); the ones that have not opened trading have none. */
export const getScores = cache(async (): Promise<{ by: Map<number, Score>; through: string }> => {
  const [got, recent, raw, money] = await Promise.all([read(), getSubnetRecent(), getScoreRaw(), getRevenue()]);
  const by = new Map<number, Score>();
  if (!got) return { by, through: money.through };
  const line = got.rows.filter((r) => r.deregRank !== null).length;
  const flows = recent.ok ? recent.data.flows : null;
  const earns = new Map(money.rows.map((r) => [r.n, r]));
  for (const r of got.rows) {
    const f = flowCells(flows, r.netuid, r.marketCapTao, r.registeredAt).flow7d;
    const slot = `${r.netuid} ${r.registeredAt}`;
    if (typeof f === "number") inflows.set(slot, f);
    else if (flows) inflows.delete(slot);
    const points = inUsd(got.book.points(r.netuid), got.book.rate);
    const first = points[0];
    const from = opensOf(points, got.book.at)["90d"] ?? (first && got.book.at - first[0] >= YOUNG_DAYS * DAY ? first[1] : null);
    const change = from && r.priceTao && got.book.taoUsd !== null ? (r.priceTao * got.book.taoUsd) / from - 1 : null;
    const s = scoreOf({ row: r, raw: raw.get(r.netuid) ?? null, money: earns.get(r.netuid) ?? null, change, flow7d: inflows.get(slot) ?? null, line, taoUsd: got.book.taoUsd });
    if (s) by.set(r.netuid, s);
  }
  return { by, through: money.through };
});

/** The scoreboard, the best score first. */
export const getScoreboard = cache(async (): Promise<{ rows: BoardRow[]; through: string; taoUsd: number | null }> => {
  const [names, scores, book] = await Promise.all([getSubnetNames(), getScores(), getCandleBook()]);
  const rows = names.flatMap((x): BoardRow[] => {
    const s = scores.by.get(x.n);
    return s ? [{ ...x, score: s.score, verdict: s.verdict, why: s.why, cells: s.parts.map(({ got, tone, w, x: by }) => ({ tone, w, x: by, level: levelOf(tone, got) })) }] : [];
  });
  return { rows: rows.sort((a, b) => b.score - a.score), through: scores.through, taoUsd: book.taoUsd };
});

const cardOf = (s: Score | undefined): ScoreCard | null =>
  s ? { score: s.score, verdict: s.verdict, why: s.why, parts: SCORE_PARTS.map(({ key, label }, i) => { const { got, tone, w, x } = s.parts[i]; return { key, label, w, x, level: levelOf(tone, got), ...(tone ? { tone } : {}) }; }) } : null;

export type Overview = { items: OverviewItem[]; hasUsd: boolean; taoUsd: number | null };

/** The list anyone may read: no score in it, not even one that is not shown (Dec 28, 2026: scores are for members). */
export const getSubnetOverview = cache(async (): Promise<Overview> => {
  const got = await read();
  if (!got) return { items: [], hasUsd: false, taoUsd: null };
  const { rows, book, ids } = got;
  return {
    hasUsd: book.rate.length > 0 && book.taoUsd !== null,
    taoUsd: book.taoUsd,
    items: rows.map((r): OverviewItem => {
      const name = nameOf(r);
      const points = book.points(r.netuid);
      const own = storyOf(r.netuid, r.registeredAt)?.line ?? null;
      const opened = book.opened(r.netuid);
      return {
        n: r.netuid,
        name,
        slug: subnetSlug(r.netuid, name),
        logo: logoOf(r.netuid, ids[r.netuid]),
        line: own ?? ids[r.netuid]?.about ?? null,
        own: own !== null,
        cap: r.started ? r.marketCapTao : null,
        px: r.started ? r.priceTao : null,
        since: book.since(r.netuid, r.registeredAt),
        young: opened === null || book.at - opened < 30 * DAY,
        open: opened !== null,
        usd: overviewUnit(inUsd(points, book.rate), book.at),
        tao: overviewUnit(points, book.at),
      };
    }),
  };
});

/** The members' list: the same, with every score. */
export async function getMemberOverview(): Promise<Overview> {
  const [all, scores] = await Promise.all([getSubnetOverview(), getScores()]);
  return { ...all, items: all.items.map((x) => { const s = scores.by.get(x.n); return s ? { ...x, score: [s.score, s.verdict] } : x; }) };
}

/** Every subnet's name and address, the biggest first: the finder in the Swarm pages' bar. No candles read. */
export async function getSubnetNames(): Promise<NameRow[]> {
  const [snap, ids] = await Promise.all([getBittensor(), getSubnetIdentities()]);
  if (!snap.ok) return [];
  return bySize(snap.data.subnets).map((r) => ({ n: r.netuid, name: nameOf(r), slug: subnetSlug(r.netuid, nameOf(r)), logo: logoOf(r.netuid, ids.ok ? ids.data[r.netuid] : undefined) }));
}

/** What anyone may read about a subnet (Dec 28, 2026): its price, its chart, its size and its story. */
export type SubnetPageView = {
  n: number;
  name: string;
  slug: string;
  logo: string | null;
  story: SubnetStory | null;
  about: string | null;
  links: { label: string; href: string }[];
  sinceText: string;
  sinceDay: string;
  /** The day its trading opened, when that is less than the longest chart ago; null: it has not opened. */
  openDay: string | null | undefined;
  server: { tao: number | null; taoUsd: number | null; at: number };
  opens: { usd: Opens; tao: Opens };
  /** Whether its price is up over the past day. */
  up: boolean;
  chart: { usd: ChartSet; tao: ChartSet };
  tiles: Tile[];
  near: { n: number; name: string; slug: string; logo: string | null; place: string }[];
};
/** And what Swarm members read on top: the score, what could move the price, and who could sell. */
export type MemberSubnetView = SubnetPageView & {
  score: ScoreCard | null;
  facts: Fact[];
  /** The biggest wallets, and when the team's locked tokens unlock. */
  wallets: WalletRow[];
  unlock: Unlock | null;
};

/** One subnet's readings that both versions of its page start from. */
const subnetBase = cache(async (netuid: number) => {
  const [got, recent, held] = await Promise.all([read(), getSubnetRecent(), getHolders()]);
  if (!got) throw new Error("subnet page: the chain snapshot is not there");
  const i = got.rows.findIndex((r) => r.netuid === netuid);
  if (i < 0) return null;
  const r = got.rows[i];
  const flows = flowCells(recent.ok ? recent.data.flows : null, netuid, r.marketCapTao, r.registeredAt);
  const holders = (held.ok && held.data.find((h) => h[0] === netuid)) || null;
  return { ...got, i, r, flows, holders };
});

/** The page anyone may read. Nothing for members is even looked up here, so none of it can reach a visitor's browser. */
export const getSubnetPage = cache(async (netuid: number): Promise<SubnetPageView | null> => {
  const got = await subnetBase(netuid);
  if (!got) return null;
  const { rows, book, ids, i, r, flows, holders } = got;
  const name = nameOf(r);
  const id = ids[netuid];
  const points = book.points(netuid);
  const since = book.since(netuid, r.registeredAt);
  const opened = book.opened(netuid);
  const usd = book.taoUsd;
  const tiles: Tile[] = [];
  if (r.started && r.marketCapTao !== null) tiles.push({ label: "Market cap", tao: r.marketCapTao, note: i === 0 ? `The biggest of ${rows.length}` : `${ordinal(i + 1)} biggest of ${rows.length}` });
  if (r.started && flows.vol24hTao !== null) tiles.push({ label: "24h volume", tao: flows.vol24hTao, note: "Everything bought and sold" });
  if (r.started && holders) tiles.push({ label: "Holders", text: holders[1].toLocaleString("en-US"), size: holders[1], note: "Wallets with at least one token" });
  if (r.started && r.emissionShare !== null) {
    const pct = r.emissionShare * 100;
    tiles.push({ label: "Emissions", text: `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`, size: pct, note: r.emissionOn ? "Its share of the new TAO Bittensor makes for all subnets" : "Rewards are switched off for this one" });
  }
  const opens = { usd: opensOf(inUsd(points, book.rate), book.at), tao: opensOf(points, book.at) };
  const was = opens.usd["1d"] !== null && usd !== null ? opens.usd["1d"] / usd : opens.tao["1d"];
  const near = [i - 1, i + 1].flatMap((k) => (rows[k] ? [{ row: rows[k], place: k === 0 ? "Biggest" : `${ordinal(k + 1)} biggest` }] : []));
  return {
    n: netuid,
    name,
    slug: subnetSlug(netuid, name),
    logo: logoOf(netuid, id),
    story: storyOf(netuid, r.registeredAt),
    about: id?.about ?? null,
    links: [
      ...(id?.web ? [{ label: "Website", href: id.web }] : []),
      ...(id?.gh ? [{ label: "Code", href: id.gh }] : []),
    ],
    sinceText: monthYear(since),
    sinceDay: dayText(since),
    openDay: opened === null ? null : got.asOf - opened < 85 * DAY ? dayText(opened) : undefined,
    server: { tao: r.started ? r.priceTao : null, taoUsd: usd, at: got.asOf },
    opens,
    up: was === null || r.priceTao === null || r.priceTao >= was,
    chart: chartOf(points, book.rate, book.at),
    tiles,
    near: near.map(({ row, place }) => {
      const nm = nameOf(row);
      return { n: row.netuid, name: nm, slug: subnetSlug(row.netuid, nm), logo: logoOf(row.netuid, ids[row.netuid]), place };
    }),
  };
});

/** The members' page: the same, then its score, its readings and its biggest wallets. */
export const getMemberSubnetPage = cache(async (netuid: number): Promise<MemberSubnetView | null> => {
  const [got, page, shorts, scores] = await Promise.all([subnetBase(netuid), getSubnetPage(netuid), getShorts(), getScores()]);
  if (!got || !page) return null;
  const { rows, r, flows, holders } = got;
  const raw = r.started ? await getSubnetFacts(netuid, holders) : null;
  const score = scores.by.get(netuid);
  const tiles = [...page.tiles];
  const pool = r.started ? poolOf(r) : null;
  if (r.started && shorts.ok) {
    const against = shorts.data.shorts.filter((x) => x.netuid === netuid);
    const worth = against.reduce((sum, x) => sum + (x.valueTao ?? 0), 0);
    if (against.length) tiles.push({ label: "Shorts", tao: worth, note: `${against.length} open ${against.length === 1 ? "short, which pays" : "shorts, which pay"} if the price falls` });
    else tiles.push({ label: "Shorts", text: "None", size: 0, note: "No open shorts on Bittensor" });
  }
  const flow = (v: number | "new" | "out" | null) => (typeof v === "number" ? v : null);
  const ahead = r.deregRank === null ? null : r.deregRank - 1;
  const facts =
    raw && r.priceTao !== null
      ? factsOf({ raw, holders, pool, price: r.priceTao, cap: r.marketCapTao ?? 0, flow1d: flow(flows.flow1d), flow7d: flow(flows.flow7d), ahead, protectedDays: r.protectedDaysLeft, line: rows.filter((x) => x.deregRank !== null).length, shared: storyOf(netuid, r.registeredAt)?.shared ?? null, score })
      : [];
  const called = (n: number) => rows.filter((x) => x.netuid === n).map(nameOf)[0] ?? null;
  const wallets = raw && pool ? walletRows(raw.wallets, raw.held, pool, called) : [];
  return { ...page, tiles, score: cardOf(score), facts, wallets, unlock: raw?.team ? unlockPlan(raw.team, raw.at, raw.half, r.priceTao ?? 0) : null };
});

export type SubnetPairView = { a: Side; b: Side; moves: Moves; size: ReturnType<typeof compareRows>["size"]; know: ReturnType<typeof compareRows>["know"]; taoUsd: number | null };

/** Two subnets side by side, for members: their own pages' readings, and their candles from the overview. Null: one is not there. */
export const getSubnetPair = cache(async (an: number, bn: number): Promise<SubnetPairView | null> => {
  const [a, b, all] = await Promise.all([getMemberSubnetPage(an), getMemberSubnetPage(bn), getSubnetOverview()]);
  if (!a || !b) return null;
  const side = (v: MemberSubnetView): Side => {
    const o = all.items.find((x) => x.n === v.n);
    return { n: v.n, name: v.name, slug: v.slug, logo: v.logo, line: o?.line ?? null, own: o?.own ?? false, shape: { usd: o?.usd.shape ?? "", tao: o?.tao.shape ?? "" }, server: v.server, opens: v.opens, score: v.score };
  };
  const move = (v: SubnetPageView, unit: "usd" | "tao", key: keyof SubnetPageView["opens"]["usd"]): number | null => {
    const open = v.opens[unit][key];
    const now = v.server.tao === null ? null : unit === "tao" ? v.server.tao : v.server.taoUsd === null ? null : v.server.tao * v.server.taoUsd;
    return open === null || now === null ? null : now / open - 1;
  };
  // its 90 days are one of the readings already
  const in_ = (unit: "usd" | "tao") => CANDLE_RANGES.filter((r) => r.key !== "90d").map((r) => ({ label: r.words.replace(/^t/, "T"), a: move(a, unit, r.key), b: move(b, unit, r.key) })).filter((m) => m.a !== null || m.b !== null);
  return { a: side(a), b: side(b), moves: { usd: in_("usd"), tao: in_("tao") }, ...compareRows(a, b), taoUsd: a.server.taoUsd };
});
