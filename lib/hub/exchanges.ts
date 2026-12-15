// "Exchanges I use", the hub's last section (Jesus, Dec 15, 2026: "on the bottom add a 'copytrade me' exchange
// section ... like an exchanges I use section ... don't make it look like a hard shill"). The three exchanges he uses,
// what he uses each for, whether it checks your identity (KYC) and the one offer he gave, as labels in one table; the
// rest is in the footer's Sources and method. Fixed facts: nothing is read at run time.
//
// The links are his referral links, exactly as he gave them. They open in a new tab with rel="sponsored noopener
// noreferrer": each referral code is in its URL, so no Referer header is needed for the credit. The disclosure sits
// under the section's title, before the table, in plain words (FTC Endorsement Guides, 16 CFR 255: a material
// connection must be clear and hard to miss, next to the links).
// Pure: no run-time imports (the tests load it with Node's type stripping).
import type { Definition } from "./definitions";

/** The section's anchor and its name in the nav, the phone menu and Sources and method. */
export const EXCHANGES_SECTION = { id: "exchanges", label: "Exchanges I use" } as const;

/** The referral disclosure under the title: first person, plain words, no jargon ("affiliate" is often not understood). */
export const EXCHANGE_DISCLOSURE = "I may earn from these links";

/** The table's column headers, in order. */
export const EXCHANGE_COLUMNS = ["Exchange", "Used for", "KYC", "Offer"] as const;

export type Exchange = {
  name: string;
  href: string;
  /** what Jesus uses it for, a label of at most 6 words */
  use: string;
  /** "KYC": the exchange checks your identity before you trade; "No KYC": you can trade without it */
  kyc: "KYC" | "No KYC";
  /** an offer Jesus gave, as he gave it; null leaves the cell empty (never n/a) */
  offer: string | null;
};

/** In Jesus's order. No rank: nothing here ranks them. */
export const EXCHANGES: readonly Exchange[] = [
  { name: "BTCC", href: "https://keychain.club/jesusmartinez/JMCryptoxBTCC", use: "Copy trading, copy my trades", kyc: "No KYC", offer: null },
  { name: "Kalshi", href: "https://kalshi.com/p/jm", use: "Prediction markets", kyc: "KYC", offer: "Trade $25, get $55" },
  { name: "Kraken", href: "https://invite.kraken.com/JDNW/ambhlzdo", use: "Offramping, main spot holdings", kyc: "KYC", offer: null },
];

/** What a screen reader hears after each exchange's name (the link's accessible name). */
export const EXCHANGE_LINK_NOTE = " (referral link, opens in a new tab)";

/** The section's lines in the footer's Sources and method. */
export const EXCHANGE_DEFINITIONS: Definition[] = [
  {
    term: "Referral links",
    text: "The BTCC, Kalshi and Kraken links are Jesus Martinez's referral links: he may earn when you sign up or trade through them. Each exchange sets its own offers, terms and where it is available.",
  },
  {
    term: "KYC",
    text: "Know your customer: the exchange checks your identity. Kalshi and Kraken require it before you trade; BTCC lets you trade without it, with a lower daily withdrawal limit until you verify.",
  },
  {
    term: "Offer",
    text: "Kalshi's new-user offer as Jesus Martinez gave it on Dec 15, 2026: trade $25, get $55. Kalshi's terms apply; its referral offers are for eligible US users and may be paid as trading credit.",
  },
  { term: "BTCC link", text: "Opens Jesus Martinez's BTCC sign-up page on Key (keychain.club), which then leads to BTCC." },
];
