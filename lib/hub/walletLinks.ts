// What connects the big wallets with one another (Dec 31, 2026; Jesus: "go through top wallets on each subnet & tried to find
// connections to each wallet, who they're from"). Three things the chain itself says: who put the first TAO in a wallet, whose
// subnet tokens it got straight from another one, and which wallets buy and sell the same subnets at the same moments. None
// of that says who owns them, so the pages say what was seen and no more. Pure; the readings are in walletLinksSeed.json
// (how they were made: HUB-NOTES.md), and wallets are told by their place in its list. An exchange's wallets and a bridge's
// are not in it: everybody's TAO comes from those.

export type LinkBook = {
  wallets: readonly string[];
  /** Wallets that trade as one. */
  groups: readonly (readonly number[])[];
  /** Who put the first TAO in it, and the day (since 1970). */
  first: readonly (readonly [to: number, from: number, day: number])[];
  /** Subnet tokens sent straight from one to the other, in one go: how many, and the day. */
  sent: readonly (readonly [from: number, to: number, netuid: number, tokens: number, day: number])[];
};

/** What one wallet has to do with another: the strongest thing first. */
export type How =
  | { is: "one" }
  | { is: "got" | "gave"; n: number; tokens: number; day: number }
  | { is: "from" | "to"; day: number };
export type Link = { w: string; how: How[] };

const ORDER: Record<How["is"], number> = { one: 0, got: 1, gave: 2, from: 3, to: 4 };

/** Every wallet it has something to do with, those it trades as one with first. */
export function linksOf(book: LinkBook, w: string): Link[] {
  const me = book.wallets.indexOf(w);
  if (me < 0) return [];
  const by = new Map<number, How[]>();
  const add = (other: number, how: How) => void (other !== me && (by.get(other)?.push(how) ?? by.set(other, [how])));
  for (const x of groupIn(book, me)) add(x, { is: "one" });
  for (const [from, to, n, tokens, day] of book.sent) {
    if (to === me) add(from, { is: "got", n, tokens, day });
    if (from === me) add(to, { is: "gave", n, tokens, day });
  }
  for (const [to, from, day] of book.first) {
    if (to === me) add(from, { is: "from", day });
    if (from === me) add(to, { is: "to", day });
  }
  return [...by]
    .map(([i, how]): Link => ({ w: book.wallets[i], how: how.sort((a, b) => ORDER[a.is] - ORDER[b.is]) }))
    .sort((a, b) => ORDER[a.how[0].is] - ORDER[b.how[0].is]);
}
const groupIn = (book: LinkBook, me: number): readonly number[] => book.groups.find((g) => g.includes(me)) ?? [];

/** How many wallets each one trades as one with, itself included; those that trade alone are not in it. */
export const groupSizes = (book: LinkBook): ReadonlyMap<string, number> => new Map(book.groups.flatMap((g) => g.map((i): [string, number] => [book.wallets[i], g.length])));
/** Under a wallet's name in the lists. */
export const oneOf = (size: number): string => `1 of ${size} linked wallets`;
