// What a member's phone tells them besides their bags (Jesus, Dec 30, 2026: "12.", more phone alerts: his signals, starred
// subnets, and price levels members set). Pure: what a browser may ask for, when a price was reached, and the words. The
// sending is in bagAlerts.ts.
import type { Note } from "./bags.ts";
import type { SignalsView } from "./signals.ts";

/** A price a member wants to hear about: the coin (0: TAO), dollars, whether it lies over the price there was then (1) or under it (0), and when it was set, which is its name. */
export type Level = readonly [n: number, usd: number, up: 0 | 1, at: number];
export const MOST_LEVELS = 20;
const MOST_COINS = 200;
/** What a device asks for. `ns`: what is held; `st`: what is starred; `sg`: the signals. */
export type Wants = { ns: number[]; st: number[]; sg: 0 | 1; lv: Level[] };

const coin = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 10_000;
const coinsIn = (x: unknown): number[] => (Array.isArray(x) ? [...new Set(x.filter(coin))].slice(0, MOST_COINS) : []);
export const isLevel = (x: unknown): x is Level =>
  Array.isArray(x) && x.length === 4 && coin(x[0]) && typeof x[1] === "number" && x[1] > 0 && x[1] < 1e9 && (x[2] === 0 || x[2] === 1) && Number.isSafeInteger(x[3]) && x[3] > 0;
/** What a browser sent, and nothing else of it. */
export function wantsIn(x: Record<string, unknown> | null): Wants {
  return { ns: coinsIn(x?.ns), st: coinsIn(x?.st), sg: x?.sg === 1 ? 1 : 0, lv: Array.isArray(x?.lv) ? x.lv.filter(isLevel).slice(0, MOST_LEVELS) : [] };
}

export const reached = ([n, usd, up]: Level, price: (n: number) => number | null): boolean => {
  const now = price(n);
  return now !== null && now > 0 && (up ? now >= usd : now <= usd);
};
/** "above $10.25", to the last digit that was typed. */
export const levelWords = ([, usd, up]: Level): string => `${up ? "above" : "below"} $${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 8 })}`;

export function levelNote(hit: readonly Level[], name: (n: number) => string, money: (usd: number) => string, price: (n: number) => number | null, page: (n: number) => string): Note | null {
  if (!hit.length) return null;
  const say = (l: Level) => `${name(l[0])} is ${levelWords(l)}`;
  const tag = `l${hit[0][3]}`;
  if (hit.length > 1) return { title: `${hit.length} price alerts`, body: hit.map(say).join("\n"), tag, url: "/terminal" };
  const now = price(hit[0][0]);
  return { title: say(hit[0]), body: now === null ? "The price you set." : `${money(now)} now. You set this alert.`, tag, url: page(hit[0][0]) };
}

/** A signal this old is not news for a phone any more. */
export const SIGNAL_LATE_MS = 3_600_000;
const TEXT_MOST = 240;
export function signalNote(signals: readonly Pick<SignalsView["signals"][number], "id" | "by" | "text">[]): Note | null {
  if (!signals.length) return null;
  const cut = (s: string) => (s.length > TEXT_MOST ? `${s.slice(0, TEXT_MOST - 3).trimEnd()}...` : s);
  // of two people: each with a name before it
  const two = signals.some((s) => s.by !== signals[0].by);
  const words = signals.map((s) => [s.by, s.text.replace(/\s+/g, " ").trim()]).filter((x) => x[1]).map((x) => (two ? x.join(": ") : x[1]));
  return { title: signals.length > 1 ? `${signals.length} new signals` : `New signal from ${signals[0].by}`, body: cut(words.join("\n")) || "Tap to see the picture.", tag: `s${signals[0].id}`, url: "/terminal" };
}
