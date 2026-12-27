import "server-only";
import { cache } from "react";
import { logoVersion } from "./bittensorScreener";
import { flowCells } from "./subnetFlows";
import { getBittensor } from "./sources";
import { getCandleBook } from "./sources-candles";
import { getHolders, getSubnetFacts } from "./sources-subnet-facts";
import { getShorts, getSubnetIdentities, getSubnetRecent } from "./sources-subnets";
import { DAY, inUsd } from "./subnetCandles";
import { factsOf, type Fact } from "./subnetFacts";
import { storyOf, subnetSlug, type SubnetStory } from "./subnetPages";
import { chartOf, monthYear, opensOf, ordinal, overviewUnit, type ChartSet, type Opens, type OverviewItem } from "./subnetView";
import { buyCost, poolOf } from "./tradeCost";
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

const read = cache(async (): Promise<Read | null> => {
  const [snap, book, ids] = await Promise.all([getBittensor(), getCandleBook(), getSubnetIdentities()]);
  if (!snap.ok) return null;
  const rows = snap.data.subnets.filter((r) => r.netuid > 0).sort((a, b) => Number(b.started) - Number(a.started) || (b.marketCapTao ?? -1) - (a.marketCapTao ?? -1) || a.netuid - b.netuid);
  return { rows, book, ids: ids.ok ? ids.data : {}, asOf: snap.asOf };
});

const logoOf = (id: { logo?: string; web?: string } | undefined): string | null => (id && (id.logo || id.web) ? logoVersion(id.logo ?? id.web ?? "") : null);

const nameOf = (r: SubnetRow): string => storyOf(r.netuid, r.registeredAt)?.name ?? r.name;

const dayText = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

export type Overview = { items: OverviewItem[]; hasUsd: boolean; taoUsd: number | null };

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
        logo: logoOf(ids[r.netuid]),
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
  facts: Fact[];
  near: { n: number; name: string; slug: string; logo: string | null; place: string }[];
};

export const getSubnetPage = cache(async (netuid: number): Promise<SubnetPageView | null> => {
  const [got, recent, held, shorts] = await Promise.all([read(), getSubnetRecent(), getHolders(), getShorts()]);
  if (!got) throw new Error("subnet page: the chain snapshot is not there");
  const { rows, book, ids } = got;
  const i = rows.findIndex((r) => r.netuid === netuid);
  if (i < 0) return null;
  const r = rows[i];
  const name = nameOf(r);
  const id = ids[netuid];
  const points = book.points(netuid);
  const since = book.since(netuid, r.registeredAt);
  const opened = book.opened(netuid);
  const flows = flowCells(recent.ok ? recent.data.flows : null, netuid, r.marketCapTao, r.registeredAt);
  const usd = book.taoUsd;
  const holders = (held.ok && held.data.find((h) => h[0] === netuid)) || null;
  const raw = r.started ? await getSubnetFacts(netuid, holders) : null;
  const tiles: Tile[] = [];
  if (r.started && r.marketCapTao !== null) tiles.push({ label: "Market size", tao: r.marketCapTao, note: i === 0 ? `The biggest of ${rows.length}` : `${ordinal(i + 1)} biggest of ${rows.length}` });
  if (r.started && flows.vol24hTao !== null) tiles.push({ label: "Traded in 24 hours", tao: flows.vol24hTao, note: "Everything bought and sold" });
  if (r.started && holders) tiles.push({ label: "Wallets holding it", text: holders[1].toLocaleString("en-US"), note: "With at least one token" });
  if (r.started && r.emissionShare !== null) {
    const pct = r.emissionShare * 100;
    tiles.push({ label: "Share of new TAO", text: `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`, note: r.emissionOn ? "Of the TAO Bittensor makes for all subnets" : "Rewards are switched off for this one" });
  }
  const pool = r.started ? poolOf(r) : null;
  const cost = pool && usd ? buyCost(pool, 1000 / usd) : null;
  if (cost !== null) tiles.push({ label: "Cost to buy $1,000", text: `$${(cost * 1000).toFixed(cost * 1000 < 10 ? 2 : 0)}`, note: "Fee and price movement together" });
  if (r.started && shorts.ok) {
    const against = shorts.data.shorts.filter((x) => x.netuid === netuid);
    const worth = against.reduce((sum, x) => sum + (x.valueTao ?? 0), 0);
    if (against.length) tiles.push({ label: "Bets against it", tao: worth, note: `${against.length} open ${against.length === 1 ? "short, which pays" : "shorts, which pay"} if the price falls` });
    else tiles.push({ label: "Bets against it", text: "None", note: "No open shorts on Bittensor" });
  }
  const flow = (v: number | "new" | "out" | null) => (typeof v === "number" ? v : null);
  const ahead = r.deregRank === null ? null : r.deregRank - 1;
  const facts =
    raw && r.priceTao !== null
      ? factsOf({ raw, holders, pool, price: r.priceTao, flow1d: flow(flows.flow1d), flow7d: flow(flows.flow7d), vol24h: flows.vol24hTao, ahead, protectedDays: r.protectedDaysLeft, total: rows.length, shared: storyOf(netuid, r.registeredAt)?.shared ?? null })
      : [];
  const opens = { usd: opensOf(inUsd(points, book.rate), book.at), tao: opensOf(points, book.at) };
  const was = opens.usd["1d"] !== null && usd !== null ? opens.usd["1d"] / usd : opens.tao["1d"];
  const near = [i - 1, i + 1].flatMap((k) => (rows[k] ? [{ row: rows[k], place: k === 0 ? "Biggest" : `${ordinal(k + 1)} biggest` }] : []));
  return {
    n: netuid,
    name,
    slug: subnetSlug(netuid, name),
    logo: logoOf(id),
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
    facts,
    near: near.map(({ row, place }) => {
      const nm = nameOf(row);
      return { n: row.netuid, name: nm, slug: subnetSlug(row.netuid, nm), logo: logoOf(ids[row.netuid]), place };
    }),
  };
});
