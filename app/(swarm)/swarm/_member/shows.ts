// What Swarm members see, in a few words each, on the free pages that stop short of it (Dec 28, 2026). Names only, never a
// number or a sample of one: these pages hold nothing of the members' pages. Pure.

export type ShowKind = "front" | "hub" | "subnets" | "subnet" | "short";
export type ShowIcon = "score" | "compare" | "wallet" | "whale" | "terminal" | "screener" | "flow" | "shorts" | "map" | "signal" | "news" | "candles" | "coins";
export type Show = { name: string; line: string; icon: ShowIcon };

const SCORES: Show = { name: "Trade or Hold scores", line: "Every subnet, scored out of 100", icon: "score" };
const COMPARE: Show = { name: "Compare subnets", line: "Side by side, the winner checked", icon: "compare" };
const SIGNALS: Show = { name: "What stands out", line: "Whales, inflows and warnings, listed", icon: "flow" };
const WALLETS: Show = { name: "Biggest wallets", line: "Team or whale, and when tokens unlock", icon: "wallet" };
const FLOW: Show = { name: "Stake flow", line: "Where TAO is moving", icon: "flow" };
const SHORTS: Show = { name: "Subnet shorts", line: "Every open short, and who holds it", icon: "shorts" };
const SCREENER: Show = { name: "Subnet screener", line: "Sort all of them by any number", icon: "screener" };
const MAPS: Show = { name: "Heatmaps", line: "Crypto and subnets at a glance", icon: "map" };

const WHALES: Show = { name: "Whale Watch", line: "Every move over $100,000", icon: "whale" };
const TERMINAL: Show = { name: "Your terminal", line: "Build your own screen", icon: "terminal" };

const CALLS: Show = { name: "Signals", line: "Jesus's calls, next to the charts", icon: "signal" };
const NEWS: Show = { name: "News", line: "What the teams post, in one feed", icon: "news" };
const CANDLES: Show = { name: "Candle charts", line: "With your own lines and indicators", icon: "candles" };
const COINS: Show = { name: "Crypto momentum", line: "Trade or hold for the big coins", icon: "coins" };

/** The tiles, for the pages that show what is inside. */
export const TILES: Partial<Record<ShowKind, readonly Show[]>> = {
  // under the front page's pictures, which show the rest (front/page.tsx)
  front: [CALLS, NEWS, CANDLES, COMPARE, SCREENER, MAPS, FLOW, COINS],
  hub: [TERMINAL, WHALES, SCORES, COMPARE, SCREENER, FLOW, SHORTS, MAPS],
  // under the burns, gamma and Venice pages: what most people come for, in one row
  short: [WHALES, SCORES, TERMINAL, SCREENER],
  subnets: [SCORES, SIGNALS, COMPARE, WALLETS],
};

/** The rows, for the pages whose numbers are held back: each reading's own name, as the members' page has it. */
export const ROWS: Partial<Record<ShowKind, readonly string[]>> = {
  subnet: ["Trade or Hold score", "Revenue a year", "Inflation a year", "Token inflows", "Team tokens locked", "Biggest wallets", "Unlock dates", "Removal risk"],
};
