// What someone deciding on a subnet asks (Dec 27, 2026): can the team sell, can one wallet sink the price, is money
// coming in, who gets the new tokens, does one miner take it all, what is left if it is removed. Each answer is one
// number and one picture, in green, amber or red (his words: "simplified so I can quickly glance at info", "color
// coded", "let the progress bar or graphic explain it"); the words wait behind a tap. Pure: worked out on the server from lib/hub/sources-subnet-facts.ts.
// Every sale is priced by the chain's own pool formula (lib/hub/tradeCost.ts), checked against sim_swap_alpha_for_tao.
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
/** From this part of the line on, removal is a long way off. */
export const SAFE = 0.2;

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
/** good, mid, risk: green, amber, red on the page. Left out: a plain fact, with no good or bad side. */
export type Tone = "good" | "mid" | "risk";
/** `c`: "t" wears the finding's own colour, "g" is the rest, the others are three parts of equal standing. */
export type Part = { label: string; share: number; c: "t" | "g" | "1" | "2" | "3" };
/** One finding: a short label, one value and one picture of it. `note` waits behind a tap. */
export type Fact = {
  key: "team" | "holders" | "top10" | "flow" | "new" | "miners" | "removal";
  label: string;
  tone?: Tone;
  value: Words;
  /** The value as a number, for the bar when two subnets are side by side (null: words only). */
  size: number | null;
  /** A whole and its parts. */
  parts?: Part[];
  /** The price now (TAO) and the part of it that would go. */
  drop?: { now: number; fall: number };
  /** Tokens' worth in (plus) or out (minus) over each span, TAO. */
  flows?: { label: string; tao: number }[];
  /** Its place in the line for removal: 0 is the next out, 1 the last. */
  rank?: number;
  note: Words;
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
  /** Others ahead of it in the line for removal (0: it is next); null: protected or not known. */
  ahead: number | null;
  protectedDays: number | null;
  /** How many subnets are in that line (the protected ones are not). */
  line: number;
  /** Why one wallet may collect for many people on this subnet (its story says so). */
  shared: string | null;
};

export function factsOf({ raw, holders, pool, price, flow1d, flow7d, ahead, protectedDays, line, shared }: FactsInput): Fact[] {
  const out: Fact[] = [];
  const { team, split } = raw;

  if (team && raw.held > 0) {
    const cut = split && split.team > 0.0005 ? ` It gets ${pct(split.team)} of all new tokens.` : "";
    if (team.total < 1) out.push({ key: "team", label: "Team tokens locked", value: ["None held"], size: null, note: [`The wallet that owns the subnet holds none of its token.${cut}`] });
    else {
      const lock = Math.min(1, team.locked / team.total);
      const fall = pool ? sale(pool, Math.max(0, team.total - team.locked)).fall : null;
      out.push({
        key: "team",
        label: "Team tokens locked",
        tone: lock >= 0.5 ? "good" : lock < 0.01 && fall !== null && fall >= 0.1 ? "risk" : "mid",
        value: [pct(lock)],
        size: lock,
        parts: [
          { label: "Locked", share: lock, c: "t" },
          { label: "Can sell", share: 1 - lock, c: "g" },
        ],
        note: [`Locked tokens can't be sold. The team holds ${pct(team.total / raw.held)} of all tokens, worth `, { tao: team.total * price }, `.${cut}`],
      });
    }
  }

  const fall = pool && raw.whale !== null ? sale(pool, raw.whale).fall : null;
  if (fall !== null)
    out.push({
      key: "holders",
      label: "If biggest wallet sells",
      tone: fall >= 0.2 ? "risk" : fall >= 0.1 ? "mid" : "good",
      value: [fall < 0.0005 ? "0%" : `-${pct(fall)}`],
      size: fall,
      drop: { now: price, fall },
      note: ["How far the price would fall if the biggest wallet outside the team sold all it can at once, worth ", { tao: raw.whale! * price }, "."],
    });
  else if (holders && holders[2] > 0) {
    const top = Math.min(1, holders[3] / holders[2]);
    out.push({
      key: "top10",
      label: "Top 10 wallets hold",
      value: [pct(top)],
      size: top,
      parts: [
        { label: "Top 10", share: top, c: "t" },
        { label: "Everyone else", share: 1 - top, c: "g" },
      ],
      note: ["The ten biggest wallets' part of all the tokens people hold."],
    });
  }

  const spans = [
    ...(flow1d !== null ? [{ label: "24 hours", tao: flow1d }] : []),
    ...(flow7d !== null ? [{ label: "7 days", tao: flow7d }] : []),
  ];
  if (spans.length) {
    const last = spans[spans.length - 1];
    out.push({
      key: "flow",
      label: "Token inflows",
      tone: last.tao >= 0 ? "good" : "risk",
      value: [last.tao >= 0 ? "+" : "-", { tao: Math.abs(last.tao) }, flow7d === null ? " today" : ""],
      size: last.tao,
      flows: spans,
      note: ["What went into the token, minus what came out."],
    });
  }

  const minted = raw.perBlock * BLOCKS_A_DAY;
  if (split && minted > 0 && raw.held > 0)
    out.push({
      key: "new",
      label: "New tokens a day",
      value: [{ tao: minted * price }],
      size: minted * price,
      parts: ([
        { label: `Team ${pct(split.team)}`, share: split.team, c: "1" },
        { label: `Miners ${pct(split.miners)}`, share: split.miners, c: "2" },
        { label: `Stakers ${pct(split.stakers)}`, share: split.stakers, c: "3" },
      ] satisfies Part[]).filter((p) => p.share > 0.0005),
      note: [`Who gets the ${Math.round(minted).toLocaleString("en-US")} tokens made each day. Miners do the work, stakers hold the token.`],
    });

  if (raw.miners) {
    const { paid, top, burned } = raw.miners;
    if (paid === 0 || burned >= 0.995) out.push({ key: "miners", label: "Miner rewards", tone: "risk", value: ["Nobody paid"], size: null, note: ["Miners do the subnet's work. None of them earned in the latest round."] });
    else {
      const back = burned >= 0.005 ? ` The subnet also held back ${pct(burned)}.` : "";
      out.push({
        key: "miners",
        label: "Top miner's share",
        tone: top > 0.5 ? (shared ? undefined : "risk") : paid >= 10 ? "good" : "mid",
        value: [pct(top)],
        size: top,
        parts: ([
          { label: "Top wallet", share: top, c: "t" },
          { label: `${paid - 1} ${paid === 2 ? "other" : "others"}`, share: 1 - top, c: "g" },
        ] satisfies Part[]).filter((p) => p.share > 0),
        note: [`${top > 0.5 && shared ? shared : "Miners do the subnet's work. The more of them share the pay, the better."}${back}`],
      });
    }
  }

  if (protectedDays !== null || ahead !== null) {
    const back = pool ? payout(pool.taoIn, raw.held, raw.network) : null;
    const days = Math.max(1, Math.round(protectedDays ?? 0));
    const [tone, word]: [Tone, string] =
      protectedDays !== null ? ["good", "None yet"] : ahead === 0 ? ["risk", "Next out"] : ahead! < 5 ? ["risk", "High"] : ahead! >= line - 1 ? ["good", "Lowest"] : ahead! >= line * SAFE ? ["good", "Low"] : ["mid", "Medium"];
    out.push({
      key: "removal",
      label: "Removal risk",
      tone,
      value: [word],
      size: null,
      ...(protectedDays === null ? { rank: Math.min(1, ahead! / Math.max(1, line - 1)) } : {}),
      note: [
        "Bittensor removes the cheapest subnet to make room for a new one. ",
        protectedDays !== null ? `This one is new, so it is safe for ${days} more ${days === 1 ? "day" : "days"}.` : `${ahead} ${ahead === 1 ? "other" : "others"} would go before this one${ahead! >= line - 1 ? ", so it is the last in line" : ""}.`,
        ...(back !== null ? [" If it were removed, each token would pay back about ", { tao: back, px: true }, "."] : []),
      ],
    });
  }
  return out;
}
