// The time frames of the Terminal's chart (Dec 30, 2026; Jesus, whose list had four and stopped at a day: "y can i only
// do this timeframe on fuse subnet / all subnets should have 1m, 30m, 1h, 4h, 1d, 30d, 1w timeframes"): what one candle
// covers, as on any trading chart, and the same seven for every subnet and for TAO. Pure.
import { DAY, HOUR, MINUTE, WEEK } from "./subnetCandles.ts";

export type FrameKey = "1m" | "30m" | "1h" | "4h" | "1D" | "1W" | "30D";
export type Frame = {
  key: FrameKey;
  /** On the button and in its list. */
  label: string;
  step: number;
  /** How far back it opens; the older candles are there to be dragged in. */
  span: number;
  each: string;
  words: string;
  /** The candles of this length that come with the chart's own answer (terminal.ts ChartData): on the screen before anything older is read. */
  set?: "1d" | "7d" | "90d" | "1y";
};
export const FRAMES: readonly Frame[] = [
  { key: "1m", label: "1m", step: MINUTE, span: 45 * MINUTE, each: "1 minute", words: "the last 45 minutes" },
  { key: "30m", label: "30m", step: 30 * MINUTE, span: DAY, each: "30 minutes", words: "the last 24 hours" },
  { key: "1h", label: "1h", step: HOUR, span: 2 * DAY, each: "1 hour", words: "the last 2 days", set: "1d" },
  { key: "4h", label: "4h", step: 4 * HOUR, span: 7 * DAY, each: "4 hours", words: "the last 7 days", set: "7d" },
  { key: "1D", label: "1D", step: DAY, span: 90 * DAY, each: "1 day", words: "the last 90 days", set: "90d" },
  { key: "1W", label: "1W", step: WEEK, span: 52 * WEEK, each: "1 week", words: "the last year", set: "1y" },
  { key: "30D", label: "30D", step: 30 * DAY, span: 720 * DAY, each: "30 days", words: "the last 2 years" },
];
/** The one a chart opens with: its candles are the first to arrive. */
export const FIRST_FRAME: FrameKey = "4h";
export const frameOf = (key: FrameKey): Frame => FRAMES.find((f) => f.key === key)!;

/** So many candles still read well on a phone. */
const MOST_OPEN = 90;
/**
 * How many candles a frame opens with: its own span, or as many as it takes to have a moment `ago` in sight (a signal
 * that was tapped), where that is not too many. Never another frame: a chart stays in the one its member picked (Jesus,
 * Jan 1, 2027: "I want it to stick to the 1m if im on it").
 */
export const opensWith = (key: FrameKey, ago = 0): number => {
  const { span, step } = frameOf(key);
  const [own, need] = [span / step + 1, Math.ceil(ago / step) + 3];
  return need > own && need <= MOST_OPEN ? need : own;
};

/** The ranges a browser may have kept from before, each as the frame nearest to what it showed. */
const WAS: Readonly<Record<string, FrameKey>> = { "1d": "1h", "7d": "4h", "30d": "1D", "90d": "1D", "1y": "1W", all: "1W" };
/** What a kept layout says, as a frame; undefined: nothing we know. */
export const frameKept = (x: unknown): FrameKey | undefined => (typeof x !== "string" ? undefined : (FRAMES.find((f) => f.key === x)?.key ?? (Object.hasOwn(WAS, x) ? WAS[x] : undefined)));
