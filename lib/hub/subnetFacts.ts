// What someone deciding on a subnet asks (Dec 27, 2026): can the team sell, can one wallet sink the price, is money
// coming in, who gets the new tokens, does one miner take it all, what is left if it is removed. Each answer is one
// finding in plain words with the bar behind it. Pure: worked out on the server from lib/hub/sources-subnet-facts.ts.
// Every sale is priced by the chain's own pool formula (lib/hub/tradeCost.ts), checked against sim_swap_alpha_for_tao.
import { compact } from "./format.ts";
import type { Pool } from "./tradeCost.ts";

/** Everyone who holds one subnet's token: wallets with at least one, all they hold, the ten biggest's part, the top. */
export type HolderRow = [netuid: number, wallets: number, held: number, top10: number, top: [wallet: string, tokens: number][]];

/** One subnet's readings from the chain; amounts in tokens. */
export type FactsRaw = {
  at: number;
  /** Tokens people hold, and those the network itself owns (it gets no payout, but it counts in the split). */
  held: number;
  network: number;
  /** New tokens a block, and how they are split: team, stakers, miners (fractions of all new tokens). */
  perBlock: number;
  split: { team: number; stakers: number; miners: number } | null;
  /** The owner wallet: all it holds, the part that is locked, and whether that lock has no end date. */
  team: { total: number; locked: number; endless: boolean } | null;
  /** The most any other big wallet could sell right now. */
  whale: number | null;
  /** The latest round of miner rewards: wallets paid, the top one's share, the share held back from miners. */
  miners: { paid: number; top: number; burned: number } | null;
};

const BLOCKS_A_DAY = 7_200;
const TOP = 8;

/** Every wallet's tokens per subnet, from each validator's list of who stakes with it. */
export function foldHolders(lists: Iterable<Iterable<[wallet: string, stakes: [netuid: number, rao: bigint | number][]]>>): HolderRow[] {
  const by = new Map<number, Map<string, number>>();
  for (const list of lists)
    for (const [wallet, stakes] of list)
      for (const [n, rao] of stakes) {
        if (n === 0) continue;
        let m = by.get(n);
        if (!m) by.set(n, (m = new Map()));
        m.set(wallet, (m.get(wallet) ?? 0) + Number(rao) / 1e9);
      }
  return [...by]
    .sort((a, b) => a[0] - b[0])
    .map(([n, m]): HolderRow => {
      const all = [...m].sort((a, b) => b[1] - a[1]);
      const sum = (xs: [string, number][]) => Math.round(xs.reduce((s, x) => s + x[1], 0));
      return [n, all.filter((x) => x[1] >= 1).length, sum(all), sum(all.slice(0, 10)), all.slice(0, TOP).map(([w, a]) => [w, Math.round(a)])];
    });
}

/** The latest round's miner rewards by wallet; the owner's own are left out when the chain held them back. */
export function minersOf(incentives: readonly number[], wallets: readonly string[], owner: string, burned: number): FactsRaw["miners"] {
  const by = new Map<string, number>();
  incentives.forEach((v, i) => {
    if (v > 0 && !(burned > 0 && wallets[i] === owner)) by.set(wallets[i], (by.get(wallets[i]) ?? 0) + v);
  });
  const all = [...by.values()];
  const sum = all.reduce((s, v) => s + v, 0);
  return { paid: all.length, top: sum > 0 ? Math.max(...all) / sum : 0, burned };
}

/** How far the price falls when `tokens` are sold into the pool at once (a fraction), and the TAO that sale returns. */
export function sale(pool: Pool, tokens: number): { fall: number; tao: number } {
  const { alphaIn: x, taoIn: y, price: p, fee } = pool;
  const k = (p * x) / y;
  const left = x / (x + tokens * (1 - fee));
  return { fall: 1 - left ** (1 + k), tao: y * (1 - left ** k) };
}

/** What each token would be paid if the subnet were removed now: the pool's TAO over every token that counts. */
export function payout(poolTao: number, held: number, network: number): number | null {
  return held + network > 0 ? poolTao / (held + network) : null;
}

/** A finding's words: text, or an amount of TAO shown in the visitor's unit (`px`: as a price). */
export type Words = (string | { tao: number; px?: boolean })[];
export type Part = { label: string; share: number; tone: "a" | "b" | "c" };
export type Fact = {
  key: "team" | "holders" | "flow" | "new" | "miners" | "removal";
  q: string;
  /** good: a good sign. watch: worth knowing first. Absent: just a fact. */
  tone?: "good" | "watch";
  head: Words;
  parts?: Part[];
  /** Money in (plus) or out (minus) over each span, TAO. */
  flows?: { label: string; tao: number }[];
  /** Two prices next to each other, TAO a token. */
  levels?: { label: string; tao: number }[];
  note: Words;
  /** The finding as one short value, for two subnets side by side, and its size for the bar (null: words only). */
  cell: { w: Words; x: number | null };
};

/** A share in words: "12%", "0.4%", "under 0.1%". */
export function pct(x: number): string {
  const p = x * 100;
  if (p <= 0) return "0%";
  if (p < 0.1) return "under 0.1%";
  if (p < 1 || (p > 99 && p < 100)) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}

export type FactsInput = {
  raw: FactsRaw;
  holders: HolderRow | null;
  pool: Pool | null;
  price: number;
  flow1d: number | null;
  flow7d: number | null;
  vol24h: number | null;
  /** Others ahead of it in the line for removal (0: it is next); null: protected or not known. */
  ahead: number | null;
  protectedDays: number | null;
  total: number;
  /** Why one wallet may collect for many people on this subnet (its story says so). */
  shared: string | null;
};

export function factsOf({ raw, holders, pool, price, flow1d, flow7d, vol24h, ahead, protectedDays, total, shared }: FactsInput): Fact[] {
  const out: Fact[] = [];
  const { team, split } = raw;

  if (team && raw.held > 0) {
    const cut = split ? (split.team > 0.0005 ? ` It gets ${pct(split.team)} of all new tokens.` : " It takes no cut of new tokens.") : "";
    if (team.total < 1) out.push({ key: "team", q: "Can the team sell?", head: ["The team's main wallet holds none of its own token"], cell: { w: ["Holds none"], x: null }, note: [`Only the wallet that owns the subnet is counted.${cut}`] });
    else {
      const lock = Math.min(1, team.locked / team.total);
      const free = Math.max(0, team.total - team.locked);
      const fall = pool ? sale(pool, free).fall : null;
      out.push({
        key: "team",
        q: "Can the team sell?",
        tone: lock >= 0.5 ? "good" : lock < 0.01 && fall !== null && fall >= 0.1 ? "watch" : undefined,
        cell: { w: [pct(lock)], x: lock },
        head: [lock < 0.005 ? "The team's wallet has no tokens locked" : `The team has locked ${pct(lock)} of its tokens`],
        parts: [
          { label: `Locked ${compact(team.locked)}`, share: lock, tone: "a" },
          { label: `Free to sell ${compact(free)}`, share: 1 - lock, tone: "b" },
        ],
        note: [
          `The team's wallet holds ${pct(team.total / raw.held)} of all the tokens people own, worth `,
          { tao: team.total * price },
          `.${lock >= 0.005 ? ` Locked tokens can't be sold${team.endless ? ", and this lock has no end date set" : "; they unlock slowly over months"}.` : ""}${fall !== null ? ` Selling the free ones would push the price down about ${pct(fall)}.` : ""}${cut}`,
        ],
      });
    }
  }

  if (holders && holders[2] > 0) {
    const [, wallets, held, top10] = holders;
    const own = team ? Math.min(1, team.total / held) : 0;
    const others = Math.max(0, Math.min(1 - own, top10 / held - own));
    const fall = pool && raw.whale !== null ? sale(pool, raw.whale).fall : null;
    out.push({
      key: "holders",
      q: "Can one wallet sink the price?",
      tone: fall === null ? undefined : fall >= 0.2 ? "watch" : fall < 0.1 ? "good" : undefined,
      cell: fall !== null ? { w: [pct(fall)], x: fall } : { w: ["Not known"], x: null },
      head: fall !== null ? [`The biggest outside wallet could push the price down ${pct(fall)}`] : [`The ten biggest wallets hold ${pct(top10 / held)}`],
      parts: [
        { label: `Team ${pct(own)}`, share: own, tone: "a" },
        { label: `Next biggest wallets ${pct(others)}`, share: others, tone: "b" },
        { label: `Everyone else ${pct(1 - own - others)}`, share: 1 - own - others, tone: "c" },
      ],
      note: [
        ...(fall !== null && raw.whale ? [`It could sell ${compact(raw.whale)} tokens today, worth `, { tao: raw.whale * price }, ". "] : []),
        `${wallets.toLocaleString("en-US")} wallets hold at least one token.`,
      ],
    });
  }

  const minted = raw.perBlock * BLOCKS_A_DAY;
  const spans = [
    ...(flow1d !== null ? [{ label: "Past day", tao: flow1d }] : []),
    ...(flow7d !== null ? [{ label: "Past 7 days", tao: flow7d }] : []),
  ];
  if (spans.length) {
    const last = spans[spans.length - 1];
    out.push({
      key: "flow",
      q: "Is money coming in?",
      cell: { w: [last.tao >= 0 ? "+" : "-", { tao: Math.abs(last.tao) }, last.label === "Past day" ? " today" : ""], x: last.tao },
      head: [{ tao: Math.abs(last.tao) }, last.tao >= 0 ? ` more was put in than taken out ${last.label === "Past day" ? "today" : "this week"}` : ` more was taken out than put in ${last.label === "Past day" ? "today" : "this week"}`],
      ...(spans.length > 1 ? { flows: spans } : {}),
      note: vol24h !== null ? [{ tao: vol24h }, " changed hands in the past day, counting every trade both ways."] : ["Everything people put in, minus everything they took out."],
    });
  }

  if (split && minted > 0 && raw.held > 0) {
    out.push({
      key: "new",
      q: "How many new tokens are made?",
      cell: { w: [{ tao: minted * price }], x: minted * price },
      head: ["About ", { tao: minted * price }, " of new tokens a day"],
      parts: [
        { label: `Team ${pct(split.team)}`, share: split.team, tone: "a" },
        { label: `Miners ${pct(split.miners)}`, share: split.miners, tone: "b" },
        { label: `Stakers ${pct(split.stakers)}`, share: split.stakers, tone: "c" },
      ].filter((p) => p.share > 0.0005) as Part[],
      note: [`${Math.round(minted).toLocaleString("en-US")} a day, which adds ${pct(minted / raw.held)} to what people own. Miners do the subnet's work. Stakers are the people holding the token. When either sells, someone has to take the other side for the price to hold.`],
    });
  }

  if (raw.miners) {
    const { paid, top, burned } = raw.miners;
    if (paid === 0 || burned >= 0.995) {
      out.push({ key: "miners", q: "Who earns the miner rewards?", tone: "watch", cell: { w: ["Nobody paid"], x: null }, head: ["No miners are being paid right now"], note: ["Miners do the subnet's work. In the latest round none of them earned, so there may be little being produced."] });
    } else {
      const back = burned >= 0.005 ? ` The subnet also held back ${pct(burned)} of miner rewards.` : "";
      out.push({
        key: "miners",
        q: "Who earns the miner rewards?",
        tone: top > 0.5 ? (shared ? undefined : "watch") : paid >= 10 ? "good" : undefined,
        cell: { w: [pct(top)], x: top },
        head: [paid === 1 ? "One wallet gets all of the miner rewards" : top > 0.5 ? `One wallet gets ${pct(top)} of the miner rewards` : `${paid} wallets share the miner rewards`],
        parts: [
          { label: `Top wallet ${pct(top)}`, share: top, tone: "b" },
          { label: `${paid - 1} ${paid === 2 ? "other" : "others"} ${pct(1 - top)}`, share: 1 - top, tone: "c" },
        ].filter((p) => p.share > 0) as Part[],
        note: [`Miners do the subnet's work and get paid in its token. ${paid === 1 ? "Only one wallet was" : `${paid} wallets were`} paid in the latest round.${top > 0.5 ? ` ${shared ?? "When one takes most of it, it is worth finding out who that is."}` : ""}${back}`],
      });
    }
  }

  const back = pool ? payout(pool.taoIn, raw.held, raw.network) : null;
  if (protectedDays !== null || ahead !== null) {
    const off = back !== null && price > 0 ? back / price - 1 : null;
    const low = ahead !== null && ahead >= total * 0.2;
    const days = Math.max(1, Math.round(protectedDays ?? 0));
    out.push({
      key: "removal",
      q: "Could it be removed?",
      cell: protectedDays !== null ? { w: [`Safe for ${days} ${days === 1 ? "day" : "days"}`], x: null } : { w: [String(ahead)], x: ahead },
      tone: protectedDays !== null ? undefined : low ? "good" : ahead! < 5 ? "watch" : undefined,
      head: [
        protectedDays !== null
          ? `Not yet. It is new, so it is safe for ${days} more ${days === 1 ? "day" : "days"}`
          : ahead === 0
            ? "It is the next to go when a new subnet joins"
            : low
              ? `Unlikely for now. ${ahead} others would go first`
              : `Only ${ahead} ${ahead === 1 ? "other" : "others"} would go before it`,
      ],
      ...(back !== null && off !== null
        ? { levels: [{ label: "Price now", tao: price }, { label: "If removed", tao: back }] }
        : {}),
      note: [
        `When Bittensor needs a place for a new subnet it removes the cheapest one, and splits the TAO in its pool between all the tokens.${off === null ? "" : ` Today that would pay back ${off < -0.005 ? `${pct(-off)} less than` : off > 0.005 ? `${pct(off)} more than` : "about the same as"} the price.`}`,
      ],
    });
  }
  return out;
}
