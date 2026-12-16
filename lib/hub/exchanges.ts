// "Exchanges I use", the hub's last section, right before the Join Swarm CTA (Jesus, Dec 15, 2026: "on the bottom add a
// 'copytrade me' exchange section ... like an exchanges I use section ... don't make it look like a hard shill"). The
// three exchanges he uses, what he uses each for, whether it checks your identity (KYC) and the offers he gave, as
// labels in one table; the rest is in the footer's Sources and method. Fixed facts: nothing is read at run time.
//
// The words are his, as he gave them at the release candidate (Dec 15, 2026): take off "referral links", "just trust
// what im saying", "btcc 20% deposit bonus"; from his first ask, "copytrade me" on BTCC with no KYC and Kalshi's "trade
// $25 get $55". So the section shows no disclosure line and the footer no "Referral links" line. The links are his
// referral links, exactly as he gave them; they open in a new tab with rel="sponsored noopener noreferrer", which no
// visitor sees (Google's rule for paid links). Each referral code is in its URL, so no Referer header is needed for
// the credit.
// Pure: no run-time imports (the tests load it with Node's type stripping).
import type { Definition } from "./definitions";

/** The section's anchor and its name in the nav, the phone menu and Sources and method. */
export const EXCHANGES_SECTION = { id: "exchanges", label: "Exchanges I use" } as const;

/** The table's column headers, in order. */
export const EXCHANGE_COLUMNS = ["Exchange", "Used for", "KYC", "Offer"] as const;

export type Exchange = {
  name: string;
  href: string;
  /** what Jesus uses it for, a label of at most 6 words */
  use: string;
  /** "KYC": the exchange checks your identity before you trade; "No KYC": as Jesus gave it (BTCC, his word) */
  kyc: "KYC" | "No KYC";
  /** an offer Jesus gave, in his words; null leaves the cell empty (never n/a) */
  offer: string | null;
};

/**
 * In Jesus's order. No rank: nothing here ranks them. BTCC is his "copytrade me" ("Copy my trades"), with no KYC and
 * the 20% deposit bonus, as he gave them; Kalshi's offer is his "trade $25 get $55"; Kraken, for offramping and his
 * main spot holdings, has no offer.
 */
export const EXCHANGES: readonly Exchange[] = [
  { name: "BTCC", href: "https://keychain.club/jesusmartinez/JMCryptoxBTCC", use: "Copy my trades", kyc: "No KYC", offer: "20% deposit bonus up to $30,000" },
  { name: "Kalshi", href: "https://kalshi.com/p/jm", use: "Prediction markets", kyc: "KYC", offer: "Trade $25, get $55" },
  { name: "Kraken", href: "https://invite.kraken.com/JDNW/ambhlzdo", use: "Offramping, main spot holdings", kyc: "KYC", offer: null },
];

const BTCC_ROW = EXCHANGES.find((x) => x.name === "BTCC") as Exchange;

/**
 * The hub's one ad: a bubble among the perps in the Crypto heatmap's Bubbles view (Jesus, Dec 16, 2026: "You can also
 * have an Ad bubble for BTCC", "20% deposit bonus up to $30,000"), his words on three lines under a small AD tag and
 * the name. Its link is the BTCC row's (no second copy of it). Never a perp: no number, tile, table or stat counts it,
 * and it is never sized as a move.
 */
export const BTCC_AD = {
  name: BTCC_ROW.name,
  href: BTCC_ROW.href,
  chip: "AD",
  lines: ["20% deposit", "bonus up to", "$30,000"],
  /** the link's accessible name, before EXCHANGE_LINK_NOTE: the words it shows, in order */
  label: "Ad: BTCC, 20% deposit bonus up to $30,000",
} as const;

/** What a screen reader hears after each exchange's name (the link's accessible name). */
export const EXCHANGE_LINK_NOTE = " (opens in a new tab)";

/** The section's lines in the footer's Sources and method. */
export const EXCHANGE_DEFINITIONS: Definition[] = [
  {
    term: "KYC",
    text: "Know your customer: the exchange checks your identity. Kalshi and Kraken require it before you trade. BTCC's No KYC is as Jesus Martinez gave it on Dec 15, 2026; BTCC's own terms set when it asks for verification.",
  },
  {
    term: "Offer",
    text: "As Jesus Martinez gave them: BTCC, a 20% deposit bonus up to $30,000 (Dec 16, 2026); Kalshi, trade $25, get $55 (Dec 15, 2026). Each exchange's own terms apply.",
  },
  {
    term: "BTCC ad",
    text: "In the Crypto heatmap's Bubbles view, as Jesus Martinez gave it on Dec 16, 2026: BTCC, a 20% deposit bonus up to $30,000. Each exchange's own terms apply.",
  },
  { term: "BTCC link", text: "Opens Jesus Martinez's BTCC sign-up page on Key (keychain.club), which asks for an email and a birthday, then leads to BTCC." },
];
