// What each coin of joinswarm.ai/crypto does against inflation (Jesus, Dec 29, 2026: "measures to combat inflation"): the
// four things that hold a supply back, and which of them are at work today. Read by hand from each project's own pages and
// from news of 2026; every line's source is in HUB-NOTES.md ("Dec 29, 2026: Inflation in Crypto's score"). These are rules
// that change a few times a year, not prices: look them over once a quarter. Pure.

export const MEASURES = [
  { key: "cap", label: "Supply cap", rule: "There is a most there can ever be, and no more can be made." },
  { key: "cuts", label: "Cuts to new coins", rule: "Fewer new coins are made over time, by a schedule or a cut in the past two years." },
  { key: "burns", label: "Burns", rule: "Coins are destroyed for good as part of how it works, at least 0.1% of the supply a year." },
  { key: "buybacks", label: "Buybacks", rule: "The project uses what it earns to buy its own coin." },
] as const;
export type Measure = (typeof MEASURES)[number]["key"];
/** `on`: at work and large enough to matter. Off with words: something close to it, that does not count. Left out: no. */
export type Against = Partial<Record<Measure, { on: boolean; w: string }>>;

const yes = (w: string) => ({ on: true, w });
const no = (w: string) => ({ on: false, w });

/** The day these were read. */
export const AGAINST_AT = "2026-12-29";
export const AGAINST: Readonly<Record<string, Against>> = {
  BTC: { cap: yes("21 million"), cuts: yes("Halving about Apr 2028") },
  ETH: { cuts: no("Last one in 2022"), burns: no("Tiny, 0.02% a year") },
  XRP: { cap: yes("100 billion"), cuts: no("All made already"), burns: no("Too small to count") },
  BNB: { cap: yes("200 million at the start"), cuts: no("All made already"), burns: yes("Every quarter") },
  SOL: { cuts: yes("15% less a year"), burns: no("Tiny, 0.04% a year") },
  TRX: { cuts: yes("Cut in Jun 2025"), burns: yes("Fees, about 1% a year") },
  DOGE: { cuts: no("Same number every year") },
  HYPE: { cap: yes("1 billion"), burns: yes("All it buys back"), buybacks: yes("99% of fees") },
  ADA: { cap: yes("45 billion"), cuts: yes("Fewer every 5 days") },
  LINK: { cap: yes("1 billion"), cuts: no("All made already"), buybacks: yes("Every week, from revenue") },
  ZEC: { cap: yes("21 million"), cuts: yes("Halvings"), burns: no("Fees come back in 2031") },
  XMR: { cuts: no("Same number every year") },
  XLM: { cap: yes("50 billion"), cuts: no("All made already"), burns: no("Once, in 2019") },
  BCH: { cap: yes("21 million"), cuts: yes("Halving about Apr 2028") },
  LTC: { cap: yes("84 million"), cuts: yes("Halving about Jul 2027") },
  SUI: { cap: yes("10 billion"), cuts: yes("10% less every 90 days"), buybacks: no("Too small to count") },
  AVAX: { cap: yes("720 million"), cuts: yes("Cut in Sep 2026"), burns: no("Tiny, 0.05% a year") },
  HBAR: { cap: yes("50 billion"), cuts: no("All made already") },
  TAO: { cap: yes("21 million"), cuts: yes("Halved in Dec 2025"), burns: yes("Since Dec 16, 2026") },
  SHIB: { cap: yes("All made at the start"), cuts: no("All made already"), burns: no("Paused since Aug 2025") },
  UNI: { cap: no("Can make 2% a year"), cuts: no("None made so far"), burns: yes("1.8% in 2026, from fees"), buybacks: yes("Fees pay for the burns") },
  NEAR: { cuts: yes("Halved in Oct 2025"), burns: no("Tiny, 0.03% a year"), buybacks: yes("From NEAR Intents\u2019 fees") },
  AAVE: { cap: yes("16 million"), cuts: no("All made already"), buybacks: no("Paused since Apr 2026") },
  DOT: { cap: yes("2.1 billion"), cuts: yes("Halved in Mar 2026"), burns: no("Ended in 2026") },
  PEPE: { cap: yes("All made at the start"), cuts: no("All made already"), burns: no("Once, in 2023") },
  ONDO: { cap: no("More can be made"), cuts: no("None made so far") },
  ICP: { cuts: yes("Cut in Apr 2026"), burns: yes("About 0.1% a year") },
  ENA: { cap: no("Can make 10% a year"), buybacks: no("Approved, not started") },
  WLD: { cap: no("10 billion until 2038"), cuts: no("None made until 2038") },
  RENDER: { cap: no("Voted, not in the code"), cuts: yes("Fewer every year"), burns: yes("About 0.2% a year"), buybacks: yes("95% of what users pay") },
  ATOM: { cuts: yes("Cut 22% in Dec 2026"), burns: no("Too small to count") },
  ARB: { cap: no("Can make 2% a year"), cuts: no("None made so far") },
  ALGO: { cap: yes("10 billion"), cuts: no("All made already") },
  FIL: { cap: yes("2 billion"), cuts: yes("Halves every 6 years"), burns: yes("About 0.2% a year") },
  APT: { cap: no("Voted, not in the code yet"), cuts: yes("Halved in 2026"), burns: yes("All fees, 0.17% a year") },
  INJ: { cuts: yes("Cut in Jan 2026"), burns: yes("Every month"), buybacks: yes("Every month, from fees") },
  FET: { cap: no("More can be made"), burns: no("Too small to count") },
  PUMP: { cap: yes("1 trillion"), cuts: no("All made already"), burns: yes("All it buys back"), buybacks: yes("50% of revenue") },
  VVV: { cuts: yes("Halves again by Mar 2027"), burns: yes("All it buys back"), buybacks: yes("From revenue") },
  JUP: { cap: yes("No more can be made"), cuts: no("All made already"), burns: no("Last one in 2025"), buybacks: yes("50% of revenue") },
};
