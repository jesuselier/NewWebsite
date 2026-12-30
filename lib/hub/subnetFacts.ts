// What someone deciding on a subnet asks (Dec 27, 2026): can the team sell, can one wallet sink the price, is money
// coming in, who gets the new tokens, does one miner take it all, what is left if it is removed. Each answer is one
// number, in green, orange or red (his words: "simplified so I can quickly glance at info", "color coded", "let the
// progress bar or graphic explain it", "3 colors max"); the words wait behind a tap. Pure: worked out on the server from lib/hub/sources-subnet-facts.ts.
// Every sale is priced by the chain's own pool formula (lib/hub/tradeCost.ts), checked against sim_swap_alpha_for_tao.
import { CODE_MONTH, CODE_POINTS, CODE_SOME, CODE_WEEK, codePoints, codeWords, daysAgo } from "./codeFeed.ts";
import { poolTone, poolWords, type Liquidity } from "./poolLiquidity.ts";
import type { BigWallet, TopWallet } from "./subnetWallets.ts";
import { taoOut, type Pool } from "./tradeCost.ts";
import { ACTIVE_POINTS, GONE_FROM, GONE_POINTS, pointWords, postTone, postWords, QUIET_FROM, SILENT_FROM, SILENT_POINTS } from "./xPosts.ts";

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
  /** The team's wallets (lib/hub/subnetWallets.ts): all they hold, the part that is locked, and the part of that which is
   * unlocking bit by bit (the rest has no unlock date). */
  team: { total: number; locked: number; fades: number } | null;
  /** All that the biggest whale holds, one that could sell it all right now; 0: none of the ten biggest is one. */
  whale: number | null;
  /** The ten biggest wallets one by one, `name` as the chain has it; absent in readings made before Dec 28, 2026. */
  top?: TopWallet[];
  /** The biggest wallets, and how many days it takes half of an unlocking lock to come free. */
  wallets: BigWallet[];
  half: number;
  /** Whether the team's new tokens lock themselves. */
  auto: boolean;
  /** The latest round of miner rewards: wallets paid, the top one's share, the share held back from miners. */
  miners: { paid: number; top: number; burned: number } | null;
};

const BLOCKS_A_DAY = 7_200;
const TOP = 10;
/** From this part of the line on, removal is a long way off. */
export const SAFE = 0.2;

/** Each subnet's holders, from every wallet's stakes (whales.ts foldStakes). */
export function foldHolders(stakes: ReadonlyMap<string, ReadonlyMap<number, number>>): HolderRow[] {
  const by = new Map<number, Map<string, number>>();
  for (const [wallet, held] of stakes)
    for (const [n, tokens] of held) {
      if (n === 0) continue;
      let m = by.get(n);
      if (!m) by.set(n, (m = new Map()));
      m.set(wallet, tokens);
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
  return { fall: 1 - left ** (1 + k), tao: taoOut(pool, tokens) };
}

/** What each token would be paid if the subnet were removed now: the pool's TAO over every token that counts. */
export function payout(poolTao: number, held: number, network: number): number | null {
  return held + network > 0 ? poolTao / (held + network) : null;
}

/** A finding's words: text, or an amount of TAO shown in the visitor's unit (`px`: as a price). */
export type Words = (string | { tao: number; px?: boolean })[];
/** good, mid, risk: green, orange, red on the page. Left out: a plain fact, with no good or bad side. */
export type Tone = "good" | "mid" | "risk";
/** One finding: a short label, one value, and a few words under the label where they help. `note` waits behind a tap. */
export type Fact = {
  key: "revenue" | "inflation" | "team" | "holders" | "top10" | "posts" | "code" | "flow" | "pool" | "new" | "miners" | "removal";
  label: string;
  tone?: Tone;
  value: Words;
  /** The value as a number, for the bar when two subnets are side by side (null: words only). */
  size: number | null;
  sub?: Words;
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

/** The part of the team's tokens still locked in three months: half of what is unlocking comes free every 90 days. */
export const lockedSoon = (total: number, locked: number, fades: number): number => (total > 0 ? Math.max(0, Math.min(1, (locked - fades / 2) / total)) : 0);
/** The colours, one rule each: the tiles, the score and the comparison all wear the same one. */
export const teamTone = (lock: number, fall: number | null): Tone => (lock >= 0.5 ? "good" : lock < 0.01 && fall !== null && fall >= 0.1 ? "risk" : "mid");
/** What is left of the price if a whale with this many tokens sold them all. */
export const fallWords = (whale: number, fall: number): string => (whale === 0 ? "None" : fall < 0.0005 ? "0%" : `-${pct(fall)}`);
export const fallTone = (fall: number): Tone => (fall >= 0.2 ? "risk" : fall >= 0.1 ? "mid" : "good");
/** Money leaving is a warning from half a percent of the token's market cap on. */
export const flowTone = (tao: number, cap: number): Tone => (tao >= 0 ? "good" : tao > -0.005 * cap ? "mid" : "risk");
/** Its place in the line for removal in a word (`rank`: 0 is next, 1 the last; null: too new to be in it). */
export function removalOf(ahead: number | null, protectedDays: number | null, line: number): { tone: Tone; word: string; rank: number | null } | null {
  if (protectedDays !== null) return { tone: "good", word: "None yet", rank: null };
  if (ahead === null) return null;
  const rank = Math.min(1, ahead / Math.max(1, line - 1));
  if (ahead === 0) return { tone: "risk", word: "Next out", rank };
  if (ahead < 5) return { tone: "risk", word: "High", rank };
  if (ahead >= line - 1) return { tone: "good", word: "Lowest", rank };
  return ahead >= line * SAFE ? { tone: "good", word: "Low", rank } : { tone: "mid", word: "Medium", rank };
}

/** Dollars, short: "$14.2M", "$640K", "$310". */
export function dollars(x: number): string {
  if (x >= 999_500_000) return `$${(x / 1e9).toFixed(1)}B`;
  if (x >= 999_500) return `$${(x / 1e6).toFixed(1)}M`;
  if (x >= 1_000) return `$${Math.round(x / 1_000)}K`;
  return `$${Math.round(x)}`;
}

export type FactsInput = {
  raw: FactsRaw;
  holders: HolderRow | null;
  pool: Pool | null;
  price: number;
  /** Its market cap, TAO. */
  cap: number;
  flow1d: number | null;
  flow7d: number | null;
  /** Others ahead of it in the line for removal (0: it is next); null: protected or not known. */
  ahead: number | null;
  protectedDays: number | null;
  /** How many subnets are in that line (the protected ones are not). */
  line: number;
  /** Why one wallet may collect for many people on this subnet (its story says so). */
  shared: string | null;
  /** Its revenue and inflation, as its score has them. */
  score?: Money | null;
};

/** The money side of a subnet's score (lib/hub/holdScore.ts Score), in dollars a year and fractions. */
export type Money = { inflation: number; cover: number; revenue: number; gamma: number; idle: number; company: number | null; fresh: boolean; quiet: number | null; code: number | null; liquidity: Liquidity | null; parts: readonly { tone?: Tone; w: Words; x: number | null }[] };

/** Revenue, and the inflation it pays for. */
function moneyFacts(m: Money, split: FactsRaw["split"]): Fact[] {
  const back = m.revenue - m.gamma;
  const idle = m.idle >= 1 ? ` Not counted: ${dollars(m.idle)} a year of gamma that was bought and not used.` : "";
  const says = m.company ? ` The company says it earns ${dollars(m.company)} a year.` : "";
  const covered = Math.min(1, m.cover);
  const [rev, , inf] = m.parts;
  return [
    {
      key: "revenue",
      label: "Revenue a year",
      ...(rev.tone ? { tone: rev.tone } : {}),
      value: rev.w,
      size: m.revenue,
      ...(m.revenue >= 1 ? { sub: [back < 1 ? "All from gamma" : m.gamma < 1 ? "All from buybacks" : `Buybacks ${dollars(back)}, gamma ${dollars(m.gamma)}`] } : m.idle >= 1 ? { sub: [`${dollars(m.idle)} of gamma, none used`] } : {}),
      note: [m.revenue >= 1 ? `Money that bought the token: the team's own buybacks, and gamma, the prepaid credit its customers use. The last 30 days as a yearly pace.${m.fresh ? " It only began last month." : ""}${idle}${says}` : `No buybacks and no gamma used in the last 30 days.${idle}${says}`],
    },
    {
      key: "inflation",
      label: "Inflation a year",
      ...(inf.tone ? { tone: inf.tone } : {}),
      value: inf.w,
      size: m.inflation,
      sub: [`${pct(covered)} covered by revenue`],
      note: [`New tokens made in a year at today's pace, next to all that exist now.${split ? ` The team gets ${pct(split.team)} of them, stakers ${pct(split.stakers)} and miners ${pct(split.miners)}.` : ""} Revenue buys back ${pct(covered)} of them.`],
    },
  ];
}

export function factsOf({ raw, holders, pool, price, cap, flow1d, flow7d, ahead, protectedDays, line, shared, score }: FactsInput): Fact[] {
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
        tone: teamTone(lockedSoon(team.total, team.locked, team.fades), fall),
        value: [pct(lock)],
        size: lock,
        ...(lock < 0.005 ? {} : { sub: [team.fades / team.locked > 0.5 ? `Half unlocks every ${Math.round(raw.half)} days` : "No unlock date"] }),
        note: [`Locked tokens can't be sold.${lock < 0.005 ? "" : ` A lock with no unlock date stays until the team ends it; from then on half of it unlocks every ${Math.round(raw.half)} days.`}${raw.auto ? " The team's new tokens lock by themselves." : ""} The team holds ${pct(team.total / raw.held)} of all tokens, worth `, { tao: team.total * price }, `.${cut}`],
      });
    }
  }

  const fall = pool && raw.whale !== null ? sale(pool, raw.whale).fall : null;
  if (fall !== null)
    out.push({
      key: "holders",
      label: "If biggest whale sells",
      tone: fallTone(fall),
      value: [fallWords(raw.whale!, fall)],
      size: fall,
      ...(fall < 0.0005 ? {} : { sub: ["Price falls to ", { tao: price * (1 - fall), px: true }] }),
      note: raw.whale === 0 ? ["None of the ten biggest wallets is a whale that could sell it all: each one is the team's, one we know, or has tokens locked."] : ["How far the price would fall if the biggest whale sold everything at once, worth ", { tao: raw.whale! * price }, ". Only a wallet with nothing locked counts, and never the team's or one we know."],
    });
  else if (holders && holders[2] > 0) {
    const top = Math.min(1, holders[3] / holders[2]);
    out.push({
      key: "top10",
      label: "Top 10 wallets hold",
      value: [pct(top)],
      size: top,
      note: ["The ten biggest wallets' part of all the tokens people hold."],
    });
  }

  const quiet = score?.quiet ?? null;
  if (quiet !== null)
    out.push({
      key: "posts",
      label: "Social score",
      tone: postTone(quiet),
      value: [pointWords(quiet)],
      sub: [postWords(quiet)],
      size: quiet,
      note: [`When the team's own account last posted on X. Under ${QUIET_FROM} days adds ${ACTIVE_POINTS} points to the score. ${SILENT_FROM} days or more is a red flag and takes ${-SILENT_POINTS} off, ${GONE_FROM} or more takes ${-GONE_POINTS}.`],
    });

  const code = score?.code ?? null;
  if (code !== null)
    out.push({
      key: "code",
      label: "Code updates",
      ...(codePoints(code) ? { tone: "good" as const } : {}),
      value: [codeWords(code)],
      sub: [daysAgo(code)],
      size: code,
      note: [`When the team last changed the public code it lists. Under ${CODE_WEEK} days adds ${CODE_POINTS} points to the score, under ${CODE_MONTH} adds ${CODE_SOME}. An older date takes nothing off, as teams also work where nobody can see.`],
    });

  const last = flow7d ?? flow1d;
  if (last !== null) {
    out.push({
      key: "flow",
      label: "Token inflows",
      tone: flowTone(last, cap),
      value: [last >= 0 ? "+" : "-", { tao: Math.abs(last) }, flow7d === null ? " today" : ""],
      size: last,
      ...(flow7d !== null && flow1d !== null ? { sub: [flow1d >= 0 ? "+" : "-", { tao: Math.abs(flow1d) }, " in 24 hours"] } : {}),
      note: ["What went into the token, minus what came out."],
    });
  }

  const pooled = score?.liquidity;
  if (pooled)
    out.push({
      key: "pool",
      label: "Pool liquidity a year",
      tone: poolTone(pooled),
      value: [poolWords(pooled.year)],
      size: pooled.year,
      sub: ["+", { tao: pooled.emitted }, " emissions, -", { tao: pooled.taxed }, " tax a day"],
      note: [`Bittensor's pool tax burns ${pct(pooled.rate)} of every pool a year, and emissions put new TAO in. This is the two together at today's pace, without anyone's trades. A pool that shrinks makes every sale move the price more.`],
    });

  const minted = raw.perBlock * BLOCKS_A_DAY;
  if (score) {
    out.unshift(...moneyFacts(score, split));
  } else if (split && minted > 0 && raw.held > 0)
    out.push({
      key: "new",
      label: "New tokens a day",
      value: [{ tao: minted * price }],
      size: minted * price,
      note: [`${Math.round(minted).toLocaleString("en-US")} tokens are made each day: ${pct(split.team)} for the team, ${pct(split.miners)} for miners and ${pct(split.stakers)} for stakers. Miners do the work, stakers hold the token.`],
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
        note: [`${top > 0.5 && shared ? shared : "Miners do the subnet's work. The more of them share the pay, the better."}${back}`],
      });
    }
  }

  const removal = removalOf(ahead, protectedDays, line);
  if (removal) {
    const back = pool ? payout(pool.taoIn, raw.held, raw.network) : null;
    const days = Math.max(1, Math.round(protectedDays ?? 0));
    out.push({
      key: "removal",
      label: "Removal risk",
      tone: removal.tone,
      value: [removal.word],
      size: null,
      ...(removal.rank !== null ? { rank: removal.rank } : {}),
      note: [
        "Bittensor removes the cheapest subnet to make room for a new one. ",
        removal.rank === null ? `This one is new, so it is safe for ${days} more ${days === 1 ? "day" : "days"}.` : `${ahead} ${ahead === 1 ? "other" : "others"} would go before this one${ahead! >= line - 1 ? ", so it is the last in line" : ""}.`,
        ...(back !== null ? [" If it were removed, each token would pay back about ", { tao: back, px: true }, "."] : []),
      ],
    });
  }
  return out;
}
