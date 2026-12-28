// What Swarm members see, in a few words each, on the pages that stop short of it (Dec 28, 2026). Names only, never a
// number or a sample of one: these pages hold nothing of the members' pages. Pure.

export type ShowKind = "hub" | "subnets" | "subnet" | "scores" | "compare" | "whales" | "terminal";
export type ShowIcon = "score" | "compare" | "wallet" | "whale" | "terminal" | "screener" | "flow" | "shorts" | "map";
export type Show = { name: string; line: string; icon: ShowIcon };

const SCORES: Show = { name: "Trade or hold scores", line: "Every subnet, scored out of 100", icon: "score" };
const COMPARE: Show = { name: "Compare subnets", line: "Side by side, the winner checked", icon: "compare" };
const WALLETS: Show = { name: "Biggest wallets", line: "Team or whale, and when tokens unlock", icon: "wallet" };
const FLOW: Show = { name: "Stake flow", line: "Which subnets TAO moves in and out of", icon: "flow" };
const SHORTS: Show = { name: "Subnet shorts", line: "Every open short, and who holds it", icon: "shorts" };
const SCREENER: Show = { name: "Subnet screener", line: "Sort all of them by any number", icon: "screener" };
const MAPS: Show = { name: "Heatmaps", line: "Crypto and subnets at a glance", icon: "map" };

const WHALES: Show = { name: "Whale watch", line: "Every move over $100,000", icon: "whale" };
const TERMINAL: Show = { name: "Your terminal", line: "Build a screen from the numbers you use", icon: "terminal" };
const LIVE: Show = { name: "Live trades", line: "Every subnet trade as it happens", icon: "flow" };

/** The tiles, for the pages that show what is inside. */
export const TILES: Partial<Record<ShowKind, readonly Show[]>> = {
  hub: [TERMINAL, WHALES, SCORES, COMPARE, SCREENER, FLOW, SHORTS, MAPS],
  whales: [
    { name: "Big moves", line: "Who added, who sold, and how much", icon: "whale" },
    LIVE,
    { name: "The 100 biggest wallets", line: "What each one holds right now", icon: "wallet" },
    { name: "Top 10 holders", line: "Of any subnet, with team wallets named", icon: "score" },
  ],
  terminal: [
    { name: "Live charts", line: "Any subnet, or TAO itself", icon: "score" },
    LIVE,
    { name: "Your watchlist", line: "The subnets and numbers you pick", icon: "screener" },
    { name: "Whale moves", line: "Every move over $100,000", icon: "whale" },
  ],
  subnets: [SCORES, COMPARE, WALLETS, SHORTS],
};

/** The rows, for the pages whose numbers are held back: each reading's own name, as the members' page has it. */
export const ROWS: Partial<Record<ShowKind, readonly string[]>> = {
  subnet: ["Trade or hold score", "Revenue a year", "Inflation a year", "Token inflows", "Team tokens locked", "Biggest wallets", "Unlock dates", "Removal risk"],
  scores: ["Revenue a year", "90-day price", "Inflation a year", "Team tokens locked", "Biggest whale", "Token inflows", "Pool liquidity", "Removal risk"],
  compare: ["Trade or hold score", "Revenue a year", "Inflation a year", "90-day price", "Token inflows", "Team tokens locked", "Biggest whale", "Removal risk"],
};
