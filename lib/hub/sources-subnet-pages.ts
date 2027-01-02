import "server-only";
import { cache } from "react";
import { logoOf } from "./bittensorScreener";
import { within } from "./cached";
import { flowCells } from "./subnetFlows";
import { getBittensor } from "./sources";
import { getCandleBook, getTaoHours } from "./sources-candles";
import { ownBars, soldOf } from "./halfHours";
import { getEdges, halfFiles } from "./sources-half";
import { getCode } from "./sources-code";
import { getPosts, getWriters, getXNames } from "./sources-posts";
import { getRevenue } from "./sources-revenue";
import { getHolders, getScoreRaw, getSubnetFacts, getTeams } from "./sources-subnet-facts";
import { trendReadings } from "./sources-trend";
import { getNetNews } from "./sources-news";
import { pageLocks, type LockLine } from "./locks";
import { getLocks, majorLocks } from "./sources-locks";
import { getBigWallets, linkedNote, namedWallets, whoOf } from "./sources-whales";
import { levelOf, SCORE_PARTS, scoreOf, type Score, type ScoreCard } from "./holdScore";
import { getShorts, getSubnetIdentities, getSubnetRecent } from "./sources-subnets";
import { getPrice, getTaoDays, getTaoLead } from "./sources-price";
import pastIndex from "./pastIndex.json";
import { packNear, packSince, type Since } from "./pastChart";
import { CANDLE_RANGES, closesBefore, DAY, dayShape, HOUR, inUsd, openAt, taoAt, weekShape, type Point, type TaoRate } from "./subnetCandles";
import { compareRows, type Moves } from "./subnetCompare";
import { discordOf } from "./subnetDiscord";
import { factsOf, type Fact, type HolderRow } from "./subnetFacts";
import { topRows, unlockPlan, walletRows, type TopRow, type TopTen, type Unlock, type WalletRow } from "./subnetWallets";
import { calledAs, type WhaleView, type Who } from "./whales";
import type { NameRow } from "./subnetNames";
import type { NetMore, NetTableView } from "./netTable";
import { HOUR_STEPS, MARKS, STEP_MS, monthsOf, trendOf, type ChartData, type TermView } from "./terminal";
import { TAO_RANGES, type Bar } from "./taoPrice";
import { storyLinks, storyOf, subnetSlug, type SubnetStory } from "./subnetPages";
import { chartOf, monthYear, opensOf, ordinal, overviewUnit, type ChartSet, type Opens, type OverviewItem } from "./subnetView";
import { poolOf } from "./tradeCost";
import { sidesOf, timesUsual, usualDay, usualWords } from "./marketDay";
import { tagOf } from "./subnetTags";
import { trendMoves, type TrendReading } from "./trending";
import { newest, type TrendPage, type TrendRow } from "./trendPage";
import type { NetNews } from "./news";
import { daysCode, repoOf, type CodeSeen } from "./codeFeed";
import { flagsOf, linkRow, whaleSums } from "./glance";
import { BITTENSOR_X, xAccount, xUrl } from "./subnetX";
import { writersOf } from "./social";
import { daysQuiet } from "./xPosts";
import type { SubnetIdentity } from "./bittensorIdentity";
import type { Side } from "@/app/(swarm)/swarm/subnets/_components/Compare";
import type { Tile } from "@/app/(swarm)/swarm/subnets/_components/SubnetTiles";
import type { SubnetRow } from "./types";

// What the subnet pages read (Dec 26, 2026): the hub's own sources, once per page render, and the candle readings
// (sources-candles.ts). Every one of them is cached, so a visit reads no node.

type Read = {
  rows: SubnetRow[];
  book: Awaited<ReturnType<typeof getCandleBook>>;
  ids: Record<string, { logo?: string; web?: string; gh?: string; about?: string }>;
  /** X accounts that have another name by now (sources-posts.ts). */
  names: Record<string, string>;
  asOf: number;
};

const bySize = (rows: readonly SubnetRow[]): SubnetRow[] =>
  rows.filter((r) => r.netuid > 0).sort((a, b) => Number(b.started) - Number(a.started) || (b.marketCapTao ?? -1) - (a.marketCapTao ?? -1) || a.netuid - b.netuid);

const read = cache(async (): Promise<Read | null> => {
  const [snap, book, ids, names] = await Promise.all([getBittensor(), getCandleBook(), getSubnetIdentities(), getXNames()]);
  if (!snap.ok) return null;
  const rows = bySize(snap.data.subnets);
  return { rows, book, ids: ids.ok ? ids.data : {}, names, asOf: snap.asOf };
});

type Link = { label: string; href: string };
/** Where a subnet's own resources are: what its owner wrote on the chain and its X account, ours where a story names a better one. */
function linksOf(r: SubnetRow, { ids, names }: Pick<Read, "ids" | "names">): Link[] {
  const id: SubnetIdentity | undefined = ids[r.netuid];
  const x = xUrl(r.netuid, r.registeredAt, names);
  const chain = [["Website", id?.web], ["Code", id?.gh], ["X", x], ["Discord", discordOf(r.netuid, r.registeredAt, id?.dc)]].flatMap(([label, href]): Link[] => (label && href ? [{ label, href }] : []));
  const story = storyOf(r.netuid, r.registeredAt);
  return story ? storyLinks(story, chain) : chain;
}
const repoIn = (links: readonly Link[]): string | null => repoOf(links.find((l) => l.label === "Code")?.href);

/** Every subnet's code project, for the tick that reads them. */
export async function getRepos(): Promise<string[]> {
  const got = await read();
  return got ? got.rows.flatMap((r) => repoIn(linksOf(r, got)) ?? []) : [];
}

/** Every subnet's X account, for the tick that asks when each last posted, and Bittensor's own as subnet 0's. */
export async function getAccounts(): Promise<[n: number, handle: string, id: string, name: string][]> {
  const got = await read();
  if (!got) return [];
  const teams = got.rows.flatMap((r): [number, string, string, string][] => {
    const x = xAccount(r.netuid, r.registeredAt);
    return x ? [[r.netuid, ...x, nameOf(r)]] : [];
  });
  return [...BITTENSOR_X.map((x): [number, string, string, string] => [0, ...x, "Bittensor"]), ...teams];
}
/** The same as this server read them last, for who asks every few seconds: once in ten minutes, and never none after some. */
let accounts: { at: number; all: ReturnType<typeof getAccounts> } | null = null;
export function accountsNow(): ReturnType<typeof getAccounts> {
  if (accounts && Date.now() - accounts.at < 600_000) return accounts.all;
  const was = accounts?.all;
  const all = getAccounts().then(
    (got) => {
      if (got.length) return got;
      accounts = null;
      return was ?? [];
    },
    (e: unknown) => {
      accounts = null;
      return was ?? Promise.reject(e);
    },
  );
  accounts = { at: Date.now(), all };
  return all;
}

const nameOf = (r: SubnetRow): string => storyOf(r.netuid, r.registeredAt)?.name ?? r.name;
/** `{ tag }` when it has one, so a list's row says nothing where there is nothing to say. */
const tagIn = (r: SubnetRow): { tag?: string } => {
  const tag = tagOf(r.netuid, r.registeredAt);
  return tag ? { tag } : {};
};
type Flows = ReturnType<typeof flowCells>;
const known = (v: Flows["flow1d"]): number | null => (typeof v === "number" ? v : null);
const whole = (v: Flows["flow1d"]): number | null => (typeof v === "number" ? Math.round(v) : null);
/** Its past day next to a normal one, and what people bought and sold in it (marketDay.ts). */
function dayOf(r: SubnetRow, f: Flows, points: Parameters<typeof usualDay>[0], at: number, buys: number | undefined): { busy: number | null; side: [number, number] | null } {
  const s = sidesOf(f.vol24hTao, known(f.flow1d), buys ?? null);
  return { busy: timesUsual(f.vol24hTao, usualDay(points, at)), side: s && [Math.round(s.bought), Math.round(s.sold)] };
}

const dayText = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

/** A subnet has a price history to judge from this many days on. */
const YOUNG_DAYS = 14;

/** This instance's last week of inflows by subnet and the block it registered at: one reading that does not load must not move every score. */
const inflows = new Map<string, number>();

/** What a score is made of, read once; a subnet's page scores its own row only, as all of them take half its time (Dec 30, 2026). */
const scoring = cache(async (): Promise<{ rows: readonly SubnetRow[]; of: (r: SubnetRow) => Score | null; through: string }> => {
  const [got, recent, raw, money, posts, writers, code] = await Promise.all([read(), getSubnetRecent(), getScoreRaw(), getRevenue(), getPosts(), getWriters(), getCode()]);
  if (!got) return { rows: [], of: () => null, through: money.through };
  const line = got.rows.filter((r) => r.deregRank !== null).length;
  const flows = recent.ok ? recent.data.flows : null;
  const earns = new Map(money.rows.map((r) => [r.n, r]));
  const of = (r: SubnetRow): Score | null => {
    const f = flowCells(flows, r.netuid, r.marketCapTao, r.registeredAt).flow7d;
    const slot = `${r.netuid} ${r.registeredAt}`;
    if (typeof f === "number") inflows.set(slot, f);
    else if (flows) inflows.delete(slot);
    const points = inUsd(got.book.points(r.netuid), got.book.rate);
    const first = points[0];
    const from = opensOf(points, got.book.at)["90d"] ?? (first && got.book.at - first[0] >= YOUNG_DAYS * DAY ? first[1] : null);
    const change = from && r.priceTao && got.book.taoUsd !== null ? (r.priceTao * got.book.taoUsd) / from - 1 : null;
    return scoreOf({ row: r, raw: raw.get(r.netuid) ?? null, money: earns.get(r.netuid) ?? null, change, flow7d: inflows.get(slot) ?? null, quiet: daysQuiet(posts[xAccount(r.netuid, r.registeredAt)?.[0].toLowerCase() ?? ""], got.asOf), people: writersOf(writers[r.netuid], got.asOf, first?.[0] ?? null), code: daysCode(code[repoIn(linksOf(r, got)) ?? ""], got.asOf), line, taoUsd: got.book.taoUsd });
  };
  return { rows: got.rows, of, through: money.through };
});

/** Every subnet's score, by number (lib/hub/holdScore.ts); the ones that have not opened trading have none. */
export const getScores = cache(async (): Promise<{ by: Map<number, Score>; through: string }> => {
  const { rows, of, through } = await scoring();
  return { by: new Map(rows.flatMap((r): [number, Score][] => { const s = of(r); return s ? [[r.netuid, s]] : []; })), through };
});

const cardOf = (s: Score | undefined): ScoreCard | null =>
  s ? { score: s.score, verdict: s.verdict, why: s.why, parts: SCORE_PARTS.map(({ key, label }, i) => { const { got, tone, w, x } = s.parts[i]; return { key, label, w, x, level: levelOf(tone, got), ...(tone ? { tone } : {}) }; }) } : null;

export type Overview = { items: OverviewItem[]; hasUsd: boolean; taoUsd: number | null; /** When the prices were read, ms. */ at: number };

/** The list anyone may read: no score in it, not even one that is not shown (Dec 28, 2026: scores are for members). */
export const getSubnetOverview = cache(async (): Promise<Overview> => {
  const [got, code] = await Promise.all([read(), getCode()]);
  if (!got) return { items: [], hasUsd: false, taoUsd: null, at: 0 };
  const { rows, book, ids } = got;
  return {
    hasUsd: book.rate.length > 0 && book.taoUsd !== null,
    taoUsd: book.taoUsd,
    at: book.at,
    items: rows.map((r): OverviewItem => {
      const name = nameOf(r);
      const points = book.points(r.netuid);
      const own = storyOf(r.netuid, r.registeredAt)?.line ?? null;
      const opened = book.opened(r.netuid);
      const links = linksOf(r, got);
      const seen = code[repoIn(links) ?? ""];
      return {
        n: r.netuid,
        name,
        slug: subnetSlug(r.netuid, name),
        logo: logoOf(r.netuid, ids[r.netuid]),
        ...tagIn(r),
        line: own ?? ids[r.netuid]?.about ?? null,
        own: own !== null,
        cap: r.started ? r.marketCapTao : null,
        px: r.started ? r.priceTao : null,
        since: book.since(r.netuid, r.registeredAt),
        young: opened === null || book.at - opened < 30 * DAY,
        open: opened !== null,
        links: linkRow(links),
        ...(seen ? { code: seen } : {}),
        usd: overviewUnit(inUsd(points, book.rate), book.at, r.priceTao && book.taoUsd !== null ? r.priceTao * book.taoUsd : null),
        tao: overviewUnit(points, book.at, r.priceTao),
      };
    }),
  };
});

/** The members' table (netTable.ts): the Terminal's own rows, and beside them the week in candles, the emissions, a week of
 * big moves, the team's code and posts, and every reading of the score. */
export async function getSubnetTable(term: TermView, whales: WhaleView | null): Promise<NetTableView | null> {
  const [got, scores, code] = await Promise.all([read(), getScores(), getCode()]);
  if (!got) return null;
  const { rows, book } = got;
  const sums = whales && whaleSums(whales.moves["7d"], (n) => whales.price[n] ?? 0);
  const size = rows.reduce((a, r) => a + (r.started ? (r.marketCapTao ?? 0) : 0), 0);
  const by = new Map(rows.map((r) => [r.netuid, r]));
  return {
    at: term.at,
    taoUsd: term.taoUsd,
    taoHour: term.taoHour,
    through: scores.through,
    // what it would cost to trade one is the Terminal's own business
    rows: term.rows.map((r) => ({ ...r, marks: null, deep: null })),
    more: term.rows.flatMap((x): NetMore[] => {
      const r = by.get(x.n);
      if (!r) return [];
      const s = scores.by.get(x.n);
      const points = book.points(x.n);
      const seen = code[repoIn(linksOf(r, got)) ?? ""];
      return [{
        n: x.n,
        wk: [weekShape(inUsd(points, book.rate), book.at), weekShape(points, book.at)],
        since: book.since(x.n, r.registeredAt),
        es: r.emissionShare === null ? null : Number(r.emissionShare.toPrecision(4)),
        em: r.emissionShare !== null && r.marketCapTao && size > 0 ? Number((r.emissionShare / (r.marketCapTao / size)).toPrecision(3)) : null,
        wh: sums ? (sums.get(x.n) ?? [0, 0, 0]) : null,
        post: s?.social?.say ?? null,
        ...(seen ? { code: seen } : {}),
        fl: s ? flagsOf(s.parts.map((p, i) => ({ key: SCORE_PARTS[i].key, tone: p.tone })), r.thinPool) : [],
        cells: s ? s.parts.map(({ got, tone, w, x: v }) => ({ tone, w, x: v, level: levelOf(tone, got) })) : null,
      }];
    }),
  };
}

/** Every subnet's name and address, the biggest first: the finder in the Swarm pages' bar. No candles read. */
export async function getSubnetNames(): Promise<NameRow[]> {
  const [snap, ids] = await Promise.all([getBittensor(), getSubnetIdentities()]);
  if (!snap.ok) return [];
  return bySize(snap.data.subnets).map((r) => ({ n: r.netuid, name: nameOf(r), slug: subnetSlug(r.netuid, nameOf(r)), logo: logoOf(r.netuid, ids.ok ? ids.data[r.netuid] : undefined), ...tagIn(r) }));
}

/** The search's list (api/hub/subnets): the names, and in one line what each subnet does, so "inference" finds one too. */
export async function getSubnetFinder(): Promise<NameRow[]> {
  const [names, snap, ids] = await Promise.all([getSubnetNames(), getBittensor(), getSubnetIdentities()]);
  const since = new Map(snap.ok ? snap.data.subnets.map((r) => [r.netuid, r.registeredAt]) : []);
  return names.map((x) => {
    const at = since.get(x.n);
    const line = (at === undefined ? null : storyOf(x.n, at)?.line) ?? (ids.ok ? ids.data[x.n]?.about : null);
    return line ? { ...x, line } : x;
  });
}

/** What anyone may read about a subnet (Dec 28, 2026): its price, its chart, its size and its story. */
export type SubnetPageView = {
  n: number;
  name: string;
  slug: string;
  logo: string | null;
  story: SubnetStory | null;
  about: string | null;
  /** Its website, code, X and Discord, those that are known. */
  links: Link[];
  /** When its code last changed. */
  code: CodeSeen | null;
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
  /** What people bought and sold in the past day, in TAO. */
  side: { bought: number; sold: number } | null;
  facts: Fact[];
  /** The biggest wallets, and when the team's locked tokens unlock. */
  wallets: WalletRow[];
  /** The ten biggest, one by one. */
  top: TopRow[];
  unlock: Unlock | null;
  /** Its team's last posts. */
  news: NetNews | null;
  /** The major locks of its token in the past month. */
  locks: LockLine[];
  /** The chain has not said yet who holds it: the page has the rest, and is made again in a moment. */
  late: boolean;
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
  const links = linksOf(r, got);
  const points = book.points(netuid);
  const since = book.since(netuid, r.registeredAt);
  const opened = book.opened(netuid);
  const usd = book.taoUsd;
  const tiles: Tile[] = [];
  if (r.started && r.marketCapTao !== null) tiles.push({ label: "Market cap", tao: r.marketCapTao, grows: true, note: `The price times every token there is. It is the ${i === 0 ? "" : `${ordinal(i + 1)} `}biggest of ${rows.length} subnets` });
  if (r.started && flows.vol24hTao !== null) {
    const busy = timesUsual(flows.vol24hTao, usualDay(points, book.at));
    tiles.push({ label: "Volume 24H", tao: flows.vol24hTao, ...(busy === null ? {} : { sub: usualWords(busy) }), note: "Everything bought and sold in the past day. A normal day is the middle one of its last 30" });
  }
  if (r.started && holders) tiles.push({ label: "Holders", text: holders[1].toLocaleString("en-US"), size: holders[1], note: "Wallets with at least one token" });
  if (r.started && r.emissionShare !== null) {
    const pct = r.emissionShare * 100;
    tiles.push({ label: "Emissions", text: `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`, size: pct, note: r.emissionOn ? "Its share of the new TAO Bittensor makes for all subnets" : "Rewards are switched off for this one" });
  }
  const opens = { usd: opensOf(inUsd(points, book.rate), book.at), tao: opensOf(points, book.at) };
  const was = opens.usd["1d"] !== null && usd !== null ? opens.usd["1d"] / usd : opens.tao["1d"];
  const near = [i - 1, i + 1].flatMap((k) => (rows[k] ? [{ row: rows[k], place: !rows[k].started ? "Not trading yet" : k === 0 ? "Biggest" : `${ordinal(k + 1)} biggest` }] : []));
  return {
    n: netuid,
    name,
    slug: subnetSlug(netuid, name),
    logo: logoOf(netuid, id),
    story: storyOf(netuid, r.registeredAt),
    about: id?.about ?? null,
    links,
    code: (await getCode())[repoIn(links) ?? ""] ?? null,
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

/** The page waits this long for its news; the browser asks for them too (LatestNews.tsx). */
const NEWS_WAIT_MS = 400;

/** The members' page: the same, then its score, its readings, its latest news and its biggest wallets. */
export const getMemberSubnetPage = cache(async (netuid: number): Promise<MemberSubnetView | null> => {
  const base = subnetBase(netuid);
  const asked = base.then((b) => (b?.r.started ? getSubnetFacts(netuid, b.holders) : null));
  const [got, page, shorts, scored, all, news, raw, locked] = await Promise.all([base, getSubnetPage(netuid), getShorts(), scoring(), getScoreRaw(), within(NEWS_WAIT_MS, getNetNews(netuid).catch(() => null), null), asked, base.then((b) => within(NEWS_WAIT_MS, majorLocks(b?.book.taoUsd ?? 200), []))]);
  if (!got || !page) return null;
  const { rows, r, flows, holders } = got;
  const score = scored.of(r) ?? undefined;
  const tiles = [...page.tiles];
  const pool = r.started ? poolOf(r) : null;
  if (r.started && shorts.ok) {
    const against = shorts.data.shorts.filter((x) => x.netuid === netuid);
    const worth = against.reduce((sum, x) => sum + (x.valueTao ?? 0), 0);
    if (against.length) tiles.push({ label: "Shorts", tao: worth, note: `${against.length} open ${against.length === 1 ? "short, which pays" : "shorts, which pay"} if the price falls` });
    else tiles.push({ label: "Shorts", text: "None", size: 0, note: "No open shorts on Bittensor" });
  }
  const ahead = r.deregRank === null ? null : r.deregRank - 1;
  const facts =
    raw && r.priceTao !== null
      ? factsOf({ raw, holders, pool, price: r.priceTao, cap: r.marketCapTao ?? 0, flow1d: known(flows.flow1d), flow7d: known(flows.flow7d), ahead, protectedDays: r.protectedDaysLeft, line: rows.filter((x) => x.deregRank !== null).length, shared: storyOf(netuid, r.registeredAt)?.shared ?? null, score })
      : [];
  const called = (n: number) => rows.filter((x) => x.netuid === n).map(nameOf)[0] ?? null;
  const nets = new Map(rows.map((x) => [x.netuid, { name: nameOf(x), slug: "", logo: null }]));
  const tokens = r.marketCapTao && r.priceTao ? r.marketCapTao / r.priceTao - (r.alphaInTao ?? 0) : undefined;
  const own = locked.filter((x) => x[2] === netuid);
  const who = own.length ? whoOf(own.map((x) => x[3]), await getTeams(), nets) : {};
  const locks = pageLocks(own, netuid, (w) => calledAs(w, who[w], undefined).name, tokens, got.book.taoUsd ?? 200, Date.now());
  const wallets = raw && pool ? walletRows(raw.wallets, raw.held, pool, called) : [];
  const top = raw?.top && pool ? topRows(raw.top, raw.held, pool, called, page.name, linkedNote) : [];
  return { ...page, tiles, score: cardOf(score), side: r.started ? sidesOf(flows.vol24hTao, known(flows.flow1d), all.get(netuid)?.buys ?? null) : null, facts, wallets, top, unlock: raw?.team ? unlockPlan(raw.team, raw.at, raw.half, r.priceTao ?? 0) : null, news, locks, late: raw === undefined };
});

export type SubnetPairView = { a: Side; b: Side; moves: Moves; size: ReturnType<typeof compareRows>["size"]; know: ReturnType<typeof compareRows>["know"]; taoUsd: number | null };

/** Two subnets side by side, for members: their own pages' readings, and their candles from the overview. Null: one is not there. */
export const getSubnetPair = cache(async (an: number, bn: number): Promise<SubnetPairView | null> => {
  const [a, b, all] = await Promise.all([getMemberSubnetPage(an), getMemberSubnetPage(bn), getSubnetOverview()]);
  if (!a || !b) return null;
  const side = (v: MemberSubnetView): Side => {
    const o = all.items.find((x) => x.n === v.n);
    return { n: v.n, name: v.name, slug: v.slug, logo: v.logo, line: o?.line ?? null, own: o?.own ?? false, ...(o?.tag ? { tag: o.tag } : {}), shape: { usd: o?.usd.shape ?? "", tao: o?.tao.shape ?? "" }, server: v.server, opens: v.opens, score: v.score };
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

/** A subnet's ten biggest wallets, for whale watch's window: the same rows as its own page. `price`: TAO a token. */
export async function getTopTen(netuid: number): Promise<TopTen | null> {
  const got = await subnetBase(netuid);
  const pool = got?.r.started ? poolOf(got.r) : null;
  if (!got || !pool || got.r.priceTao === null) return null;
  const raw = await getSubnetFacts(netuid, got.holders, true);
  if (!raw?.top) return null;
  return { n: netuid, price: got.r.priceTao, rows: topRows(raw.top, raw.held, pool, (n) => got.rows.filter((x) => x.netuid === n).map(nameOf)[0] ?? null, nameOf(got.r), linkedNote) };
}

/** Whale watch, for members: the wallets and the moves, every subnet by the name and logo its own page has. */
export const getWhaleView = cache(async (): Promise<WhaleView | null> => {
  const [names, teams, book] = await Promise.all([getSubnetNames(), getTeams(), getCandleBook()]);
  if (!names.length) return null;
  const nets = new Map(names.map(({ n, name, slug, logo, tag }) => [n, { name, slug, logo, ...(tag ? { tag } : {}) }]));
  const [view, snap] = await Promise.all([getBigWallets(teams, nets, book.taoUsd), getBittensor()]);
  if (!view || !snap.ok) return view;
  const locks = await getLocks((n) => view.price[n] ?? 0, view.taoUsd ?? 200, new Map(snap.data.subnets.flatMap((x): [number, number][] => (x.marketCapTao && x.priceTao ? [[x.netuid, x.marketCapTao / x.priceTao - (x.alphaInTao ?? 0)]] : []))));
  // the page goes without them when the chain did not say
  return locks ? { ...view, locks, who: { ...whoOf([...locks.fresh.map((x) => x[3]), ...locks.top.map((x) => x[1])], teams, nets), ...view.who } } : view;
});

/** Every wallet somebody has put a name to, for members (api/hub/whales/names). */
export async function getWalletNames(): Promise<Record<string, Who>> {
  const [names, teams] = await Promise.all([getSubnetNames(), getTeams()]);
  return namedWallets(teams, new Map(names.map(({ n, name, slug, logo }) => [n, { name, slug, logo }])));
}

/** Every subnet's price at each of `steps`, from Trending's readings, so that an hour is the same hour on both: the last one before it, when it is no more than a quarter of an hour older. */
function pricesAt(readings: readonly TrendReading[], steps: readonly number[]): ReadonlyMap<number, number>[] {
  const by = [...readings].sort((a, b) => a.ts - b.ts);
  return steps.map((t) => {
    const last = by.findLast((r) => r.ts <= t);
    return new Map(last && t - last.ts <= 1.5 * STEP_MS ? last.prices : []);
  });
}

const ownOf = (h: HolderRow | undefined): [number, number] | null => (h && h[1] ? [h[1], h[2] > 0 ? Number((h[3] / h[2]).toPrecision(3)) : 0] : null);

/** The members' terminal: every subnet's numbers in one list, and TAO's own weeks and months. No reading of its own. */
export const getTerminal = cache(async (): Promise<TermView | null> => {
  const [got, scores, recent, days, price, snap, raw, held] = await Promise.all([read(), getScores(), getSubnetRecent(), getTaoDays(), getPrice(), getBittensor(), getScoreRaw(), getHolders()]);
  if (!got || !snap.ok) return null;
  const { rows, book, ids } = got;
  const { at, rate } = book;
  const steps = Array.from({ length: HOUR_STEPS + 1 }, (_, i) => at - (HOUR_STEPS - i) * STEP_MS);
  const hour = pricesAt(await trendReadings(snap, recent.ok ? recent.data : null, book), steps);
  const spans = [1, 7, 30, 90].map((d) => d * DAY);
  const five = (x: number | null) => (x === null ? null : Number(x.toPrecision(5)));
  const flows = recent.ok ? recent.data.flows : null;
  const own = new Map(held.ok ? held.data.map((h) => [h[0], h]) : []);
  const { months, from } = monthsOf(days);
  return {
    at,
    taoUsd: book.taoUsd,
    // a day ago as the exchange counts it, so TAO's 24 hours read the same here as on the front page and the hub
    taoWas: spans.map((s, i) => (i === 0 && price ? price.ago.day : five(taoAt(rate, at - s)))),
    taoHour: steps.map((t) => five(taoAt(rate, t))),
    trend: trendOf(days),
    months,
    from,
    rows: rows.flatMap((r): TermView["rows"] => {
      if (!r.started) return [];
      const name = nameOf(r);
      const points = book.points(r.netuid);
      const usd = inUsd(points, rate);
      const f = flowCells(flows, r.netuid, r.marketCapTao, r.registeredAt);
      const s = scores.by.get(r.netuid);
      return [
        {
          n: r.netuid,
          name,
          slug: subnetSlug(r.netuid, name),
          logo: logoOf(r.netuid, ids[r.netuid]),
          ...tagIn(r),
          px: five(r.priceTao),
          cap: r.marketCapTao === null ? null : Math.round(r.marketCapTao),
          vol: f.vol24hTao === null ? null : Math.round(f.vol24hTao),
          in1: whole(f.flow1d),
          in7: whole(f.flow7d),
          ...dayOf(r, f, points, at, raw.get(r.netuid)?.buys),
          was: { tao: spans.map((x) => five(openAt(points, x, at))), usd: spans.map((x) => five(openAt(usd, x, at))) },
          // a slot that changed hands within the hour had another project's price
          hour: hour.map((px, i) => (steps[i] < book.since(r.netuid, r.registeredAt) ? null : five(px.get(r.netuid) || null))),
          score: s?.score ?? null,
          verdict: s?.verdict ?? null,
          ...(s?.verdict === "high" && s.why ? { why: s.why } : {}),
          marks: s ? MARKS.map((k) => { const p = s.parts[SCORE_PARTS.findIndex((x) => x.key === k)]; return { x: p.x === null ? null : Number(p.x.toPrecision(4)), ...(p.tone ? { tone: p.tone } : {}), text: p.w.map((w) => (typeof w === "string" ? w : "")).join("") }; }) : null,
          pool: Math.round(r.poolTao),
          deep: r.alphaInTao && r.feeRate != null ? [Math.round(r.alphaInTao), r.feeRate] : null,
          own: ownOf(own.get(r.netuid)),
          links: linkRow(linksOf(r, got)),
        },
      ];
    }),
  };
});

/** What moves now and what is new (trendPage.ts): the terminal's rows, the hub's readings, the registrations. */
export const getTrendPage = cache(async (): Promise<TrendPage | null> => {
  const [got, term, snap, recent] = await Promise.all([read(), getTerminal(), getBittensor(), getSubnetRecent()]);
  if (!got || !term || !snap.ok) return null;
  const { rows, book, ids } = got;
  const readings = await trendReadings(snap, recent.ok ? recent.data : null, book);
  const moves = trendMoves(readings, new Map(rows.filter((r) => r.started).map((r) => [r.netuid, r.registeredAt]))).h1;
  const fresh = newest(rows.map((r) => ({ n: r.netuid, at: book.since(r.netuid, r.registeredAt) })), snap.asOf);
  const open = term.rows.map((r): TrendRow => {
    const { n, name, slug, logo, tag, px, cap, vol, busy, side, in1, was, hour, score, verdict, why } = r;
    return { n, name, slug, logo, tag, px, cap, vol, busy, side, in1, was, hour, score, verdict, why, day: dayShape(book.points(n), book.at), dayUsd: dayShape(inUsd(book.points(n), book.rate), book.at, fresh.some((f) => f.n === n) ? 1 : 3) };
  });
  const has = new Set(open.map((r) => r.n));
  const closed = rows.flatMap((r): TrendRow[] => {
    if (has.has(r.netuid) || !fresh.some((f) => f.n === r.netuid)) return [];
    const name = nameOf(r);
    return [{ n: r.netuid, name, slug: subnetSlug(r.netuid, name), logo: logoOf(r.netuid, ids[r.netuid]), ...tagIn(r), px: null, cap: null, vol: null, busy: null, side: null, in1: null, was: { tao: [], usd: [] }, hour: [], score: null, verdict: null, day: "" }];
  });
  return {
    at: term.at,
    taoUsd: term.taoUsd,
    taoHour: term.taoHour,
    readAt: Math.max(...readings.map((r) => r.ts)),
    rows: [...open, ...closed],
    shut: rows.flatMap((r) => (has.has(r.netuid) || closed.some((c) => c.n === r.netuid) ? [] : [r.netuid])),
    moves,
    fresh: fresh.map((f) => {
      const points = book.points(f.n).slice(0, 1);
      return { ...f, from: points[0]?.[1] ?? null, usd: inUsd(points, book.rate)[0]?.[1] ?? null };
    }),
  };
});

const PAST = pastIndex as unknown as { v: string; end: number; tao: number; nets: Record<string, [reg: number, first: number]> };
/** Older candles come from files (public/swarm/past); these are the readings after them, about an hour apart. */
function sinceOf(n: number, registered: number, points: readonly Point[], rate: TaoRate): Since | undefined {
  if (!points.length || !rate.length) return undefined;
  const has = PAST.nets[n];
  // a slot that changed hands since they were made has none of its own in them
  const mine = has && has[0] === registered ? has : null;
  return { v: mine ? PAST.v : null, half: halfFiles(n, registered), first: mine ? mine[1] : points[0][0], ...packSince(points, (t) => taoAt(rate, t), mine ? PAST.end : 0, 50 * 60_000) };
}

/** How far back Trending's readings some ten minutes apart go: what a chart's half hours are made of. */
const NEAR_MS = 28 * HOUR;
/** A chart's averages begin before its first candle: these come with the closes from there. For the other frames the browser reads the older prices first anyway. */
const LED = new Set(["7d", "90d", "1y"]);

/** The candles of one of the terminal's charts: TAO (0) or a subnet; null: there is no such one. The same as on its own page. */
export async function getTermChart(n: number): Promise<ChartData | null> {
  if (n === 0) {
    const p = await getPrice();
    if (!p) throw new Error("terminal chart: no price");
    const hours = (await getTaoHours()).flatMap(([t, o, c, h, l]): Bar[] => (t + HOUR > PAST.end ? [[t, o, h, l, c]] : []));
    return { n, at: p.at, sinceTao: { v: PAST.v, first: PAST.tao, bars: hours }, usd: p.charts, tao: null, opens: { usd: { "1d": p.ago.day, "7d": p.ago.week, "30d": p.ago.month }, tao: {} }, lead: { usd: Object.fromEntries(Object.entries(await getTaoLead(p.charts)).filter(([key]) => LED.has(key))), tao: {} }, ranges: TAO_RANGES.filter((r) => p.charts[r.key]).map(({ key, label, step, each, words, every }) => ({ key, label, step, each, words, every })) };
  }
  const got = await read();
  if (!got) throw new Error("terminal chart: the chain snapshot is not there");
  const row = got.rows.find((r) => r.netuid === n);
  if (!row) return null;
  const points = got.book.points(n);
  // and the last block of every half hour of the past day between them: a candle opens where the one before it closed
  const ends = await getEdges(n).catch(() => null);
  const all = ends ? [...points, ...ends.points].sort((a, b) => a[0] - b[0]).filter((x, i, row) => !i || x[0] - row[i - 1][0] >= 1_000) : points;
  const { usd, tao } = chartOf(all, got.book.rate, got.book.at);
  const sold = soldOf(ends ?? {});
  if (usd["1d"]) usd["1d"] = ownBars(usd["1d"], sold, (t) => taoAt(got.book.rate, t));
  if (tao["1d"]) tao["1d"] = ownBars(tao["1d"], sold, () => 1);
  const dollars = inUsd(points, got.book.rate);
  const leadOf = (of: typeof points, sets: typeof usd) => Object.fromEntries(CANDLE_RANGES.flatMap((r) => { const first = sets[r.key]?.[0][0]; return LED.has(r.key) ? [[r.key, first === undefined ? [] : closesBefore(of, r.step, first)]] : []; }));
  const near = all.filter((x) => x[0] > got.book.at - NEAR_MS);
  return { n, at: got.book.at, since: sinceOf(n, row.registeredAt, points, got.book.rate), ...(near.length ? { near: { ...packNear(near, (t) => taoAt(got.book.rate, t)), ...(ends ? { s0: ends.s0, s: ends.s } : {}) } } : {}), usd, tao, lead: { usd: leadOf(dollars, usd), tao: leadOf(points, tao) }, opens: { usd: opensOf(dollars, got.book.at), tao: opensOf(points, got.book.at) }, ranges: CANDLE_RANGES.filter((r) => tao[r.key]).map(({ key, label, step, each, words }) => ({ key, label, step, each, words, every: EVERY[key] })) };
}
/** A date under every so many candles: 6 hours, 2 days, a week and 3 weeks apart. */
const EVERY = { "1d": 6, "7d": 12, "30d": 14, "90d": 21 } as const;
