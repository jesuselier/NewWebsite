// martinezaccess.com's front page, the New Year offer (Jesus, Dec 24, 2026: "a special funnel for SWARM where people sign
// up under our affiliate links for exchange & then deposit $100 / they get the 20% deposit bonus under our link / if they
// deposit it they get 1 month free of SWARM / make it look nice as like a new year new me kinda vibe", then "I want the
// offer to all fit on the landing page nice and sweet so we don't have a bunch of clutter"). Every fact the page states is
// here, so a change of link, amount, bot or screenshots is one edit.

import { EXCHANGES } from "./hub/exchanges.ts";

/** One way to a free month: what to do, what the partner adds, and the button. */
export type Offer = { partner: string; href: string; todo: string; bonus: string; code?: string };

/** The one in the hub's "Exchanges I use" (Jesus, Dec 28, 2026: "You have the btcc and Kalshi links too from the exchanges I use tab"). */
const KALSHI = EXCHANGES.find((x) => x.name === "Kalshi") as (typeof EXCHANGES)[number];

/**
 * Two of them, a month each (Jesus, Dec 28, 2026: "use code "JM" on Kalshi trade $25, get $55 in bonuses & get another free
 * month of swarm", "So that's 2 months free total if you do everything").
 */
export const OFFERS: readonly Offer[] = [
  {
    partner: "BTCC",
    /** his link, as he gave it; the code is in the address, so no Referer header is needed for the credit */
    href: "https://www.btcc.com/en-US/market-events/kol/new-standard?name=JMCRYPTO",
    /** $200, not the $100 he first said: BTCC gives the bonus on a first deposit of 200 USDT or more (Dec 24, 2026) */
    todo: "Deposit $200",
    bonus: "Get a 20% bonus",
  },
  { partner: "Kalshi", href: KALSHI.href, todo: "Trade $25", bonus: "Get $55 in bonuses", code: "JM" },
];

/**
 * How someone gets the free months (Jesus, Dec 27, 2026: "instead of btcc telegram just put dm me with the email you used to
 * signup"). He didn't name the app: this is his X, the one the site links everywhere. Another app is one edit here.
 */
export const DM = {
  href: "https://x.com/JesusMartinez",
  label: "DM me on X",
  rest: "with the email you used to sign up",
} as const;

/** A screenshot; pressed, it opens bigger with `title`, `result` and `line` under it, the P/L in words that stay sharp. */
export type WinShot = { id: string; width: number; height: number; alt: string; title: string; result: string; line: string; post?: Post };

/** One of Jesus's Discord posts, word for word: set as text round its chart, so it's sharp at any size. */
type Post = { sent: string; text: string; tag: string; after?: string };

/** A member's Discord message, word for word, with their name and picture. */
type Member = { name: string; avatar: string; sent: string; said: string };

/**
 * The first win: Jesus's two posts that opened and closed the trade, and the member's own message beside them, with name and
 * picture "so people know it's real" (Dec 24, 2026). The member agreed to be shown here (Jesus, Dec 28, 2026). To take them
 * off, set `by` to null and delete public/media/wins/member.webp.
 */
export const MEMBER_WIN = {
  by: {
    name: "Maitreya",
    avatar: "/media/wins/member.webp",
    sent: "12/22/2026 5:19 PM",
    said: "First trade win from this group. Reax. Got out following JM discretion. From 0.014 to 0.017. I'm gonna follow pumpamental suggestions, for a change lol",
  } as Member | null,
  shots: [
    {
      id: "reax-buy", width: 2178, height: 726, alt: "REAX chart, Dec 14 to 19, the price at 0.014319856", title: "REAX, Dec 19", result: "Bought at 0.0143", line: "The post that opened the trade",
      post: { sent: "12/19/2026 5:05 PM", text: "Buying REAX off recent announcement", tag: "@Swarm Founding", after: "Not going to HODL, will trade" },
    },
    {
      id: "reax-close", width: 2116, height: 1270, alt: "REAX chart, Dec 22, the price at 0.018011522", title: "REAX, Dec 22", result: "Closed at 0.0180", line: "+26% from the buy",
      post: { sent: "12/22/2026 4:31 PM", text: "closing REAX", tag: "@Swarm Member" },
    },
  ] as readonly WinShot[],
};

/**
 * Swarm's other signal wins ("maybe put some screenshots from our signal wins"): the BTCC cards from the screenshots he
 * sent on Dec 24, 2026, cropped so that they show no other person and no invite code. Files are public/media/wins/<id>.webp.
 * His screenshots were 313 to 616 px wide, and he asked for "higher quality" the same day: an upscaler (Real-ESRGAN)
 * cleaned them, and the small type, which it garbles, was set again in the same places, read off the originals. Shrunk back
 * to the original's size each matches it. An original share image from BTCC would still be better: put it in its place.
 * LSK and TAO were still open when their cards were posted.
 */
export const WINS: readonly WinShot[] = [
  { id: "lsk", width: 2000, height: 1125, alt: "BTCC card: LSKUSDT perp, open short, 50x, +121.67%", title: "LSK short, 50x", result: "+121.67%", line: "0.12493 to 0.12189 when posted, Dec 19" },
  { id: "tao", width: 2000, height: 1125, alt: "BTCC card: TAOUSDT perp, open long, 40x, +66.90%", title: "TAO long, 40x", result: "+66.90%", line: "159.61 to 162.28 when posted, Dec 18" },
  { id: "vvv-call", width: 2000, height: 1149, alt: "BTCC card: VVVUSDT perpetual, long, 10x, +15.80%, open price 29.2552, closing price 29.7175", title: "VVV long, 10x", result: "+15.80%", line: "29.2552 to 29.7175, closed, Dec 22" },
];
