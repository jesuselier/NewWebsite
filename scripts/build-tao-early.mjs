// Builds lib/hub/taoEarly.ts: TAO and BTC daily closes in US dollars for the days before Hyperliquid listed TAO (its
// first daily TAO candle is Feb 19, 2024), so the TAO DCA and TAO vs BTC panels can reach further back on ALL (Jesus,
// Dec 15, 2026: "for TAO DCA can we go further back, 2022 for the ALL", then "same for TAO BTC").
//
// Source: MEXC's public spot API, GET https://api.mexc.com/api/v3/klines (symbols TAOUSDT and BTCUSDT, interval 1d), no
// key. Why MEXC: of the exchanges whose TAO history can be fetched, it listed TAO first (TAO/USDT trading opened on
// 2023-03-03 at 14:00 UTC, per MEXC's listing announcement of Mar 2, 2023; Bitget's first TAO day is Mar 30, 2023 and
// Gate's Sep 5, 2023), it carried most of the TAO volume before Feb 2024, and its closes agree with Gate's and, on the
// overlap from Feb 19, 2024, with Hyperliquid's (design-lab/landing/HUB-NOTES.md, Dec 15, 2026). No real traded TAO
// price that can be fetched exists for 2022, so the seed starts in 2023.
//
// Days: MEXC's 1d klines open at 00:00 UTC (open time in ms) and close at the next 00:00 (close time = open + 1 day), the
// same UTC days as Hyperliquid's daily candles (t at 00:00 UTC, T = t + 1 day - 1 ms). The listing day traded from 14:00
// UTC only, so the seed starts on the day after MEXC's first TAO candle (Mar 4, 2023, the first full trading day) and
// ends on Feb 18, 2024, the day before Hyperliquid's first TAO candle. USDT is taken as $1. A missing day stops the
// script: the module has a close for every day, never a guessed one.
//
// Cross-check before writing: Gate's public spot API (GET https://api.gateio.ws/api/v4/spot/candlesticks, TAO_USDT and
// BTC_USDT, 1d, 00:00 UTC days) from the day after Gate's first TAO candle. The script stops without writing when the
// median daily close difference is over 0.5% for TAO or 0.05% for BTC, or any single day is over 10% for TAO or 1% for
// BTC.
//
// The hub never reads MEXC or Gate at run time: the output is a committed, pure data module (no import, no fetch).
// Usage: node scripts/build-tao-early.mjs           fetch, check, write lib/hub/taoEarly.ts
//        node scripts/build-tao-early.mjs --check   fetch and check, write nothing
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DAY_MS = 86_400_000;
/** Hyperliquid's first daily TAO candle (lib/hub/dca.ts: ALL starts on it). The seed ends the day before. */
const HL_FIRST = Date.UTC(2024, 1, 19);
/** MEXC's first TAO/USDT candle: the listing day, Mar 3, 2023 (trading from 14:00 UTC). Checked, not assumed. */
const MEXC_LISTED = Date.UTC(2023, 2, 3);
/** Ask from a few days before the listing, so a first candle earlier than expected is seen, not cut off. */
const ASK_FROM = Date.UTC(2023, 1, 25);
const OUT = fileURLToPath(new URL("../lib/hub/taoEarly.ts", import.meta.url));
const CHECK_ONLY = process.argv.includes("--check");
const LIMITS = { TAO: { median: 0.5, max: 10 }, BTC: { median: 0.05, max: 1 } };

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

/** MEXC 1d klines [open ms, open, high, low, close, volume, close ms, quote volume] as {t, c}, from..to (ms, open times). */
async function mexcDaily(symbol, from, to) {
  const rows = [];
  // MEXC answers at most 500 klines a call and only with both startTime and endTime
  for (let s = from; s <= to; s += 400 * DAY_MS) {
    const e = Math.min(to + DAY_MS - 1, s + 400 * DAY_MS - 1);
    const k = await getJson(`https://api.mexc.com/api/v3/klines?symbol=${symbol}&interval=1d&startTime=${s}&endTime=${e}&limit=1000`);
    for (const r of k) {
      const t = Number(r[0]);
      if (t % DAY_MS !== 0) throw new Error(`MEXC ${symbol}: a kline opens at ${new Date(t).toISOString()}, not 00:00 UTC`);
      if (Number(r[6]) !== t + DAY_MS) throw new Error(`MEXC ${symbol}: the kline of ${iso(t)} closes at ${r[6]}, not the next 00:00 UTC`);
      rows.push({ t, c: Number(r[4]) });
    }
    await sleep(500);
  }
  return byDay(rows);
}

/** Gate 1d candlesticks [open s, quote volume, close, high, low, open, base volume, closed] as {t, c}. */
async function gateDaily(pair, from, to) {
  const rows = [];
  // Gate answers at most 1,000 points a call
  for (let s = from; s <= to; s += 900 * DAY_MS) {
    const e = Math.min(to, s + 899 * DAY_MS);
    const k = await getJson(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${pair}&interval=1d&from=${s / 1000}&to=${e / 1000}`);
    for (const r of k) {
      const t = Number(r[0]) * 1000;
      if (t % DAY_MS !== 0) throw new Error(`Gate ${pair}: a candle opens at ${new Date(t).toISOString()}, not 00:00 UTC`);
      if (r[7] === "true") rows.push({ t, c: Number(r[2]) });
    }
    await sleep(500);
  }
  return byDay(rows);
}

/** One row per day, oldest first. */
function byDay(rows) {
  const m = new Map();
  for (const r of rows) m.set(r.t, r);
  return new Map([...m].sort((a, b) => a[0] - b[0]));
}

/** The closes of every day from..to (ms), or an error naming the first missing or bad day. */
function closes(name, days, from, to) {
  const out = [];
  for (let t = from; t <= to; t += DAY_MS) {
    const c = days.get(t)?.c;
    if (!(typeof c === "number" && Number.isFinite(c) && c > 0)) throw new Error(`${name}: no close on ${iso(t)}`);
    out.push(c);
  }
  return out;
}

/** Day by day absolute difference of a against b, in percent: count, median, 95th percentile, largest and its day. */
function compare(a, b) {
  const d = [];
  for (const [t, x] of a) {
    const y = b.get(t);
    if (y) d.push({ t, p: Math.abs(x.c / y.c - 1) * 100 });
  }
  if (!d.length) throw new Error("no overlap to compare");
  const s = d.map((x) => x.p).sort((x, y) => x - y);
  const max = d.reduce((m, x) => (x.p > m.p ? x : m));
  return { n: d.length, from: iso(d[0].t), to: iso(d.at(-1).t), median: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)], max: max.p, maxDay: iso(max.t) };
}

/** Numbers as JavaScript writes them, wrapped under 120 columns. */
function numberLines(values) {
  const lines = [];
  let line = "  ";
  for (const v of values) {
    const part = `${String(v)}, `;
    if (line.length + part.length > 119) {
      lines.push(line.trimEnd());
      line = "  ";
    }
    line += part;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines.join("\n");
}

const last = HL_FIRST - DAY_MS;
const taoAll = await mexcDaily("TAOUSDT", ASK_FROM, last);
const btcAll = await mexcDaily("BTCUSDT", ASK_FROM, last);
const firstTao = [...taoAll.keys()][0];
if (firstTao !== MEXC_LISTED) throw new Error(`MEXC's first TAO candle is ${iso(firstTao)}, expected ${iso(MEXC_LISTED)}: check the listing day`);
const first = firstTao + DAY_MS;
const tao = closes("MEXC TAOUSDT", taoAll, first, last);
const btc = closes("MEXC BTCUSDT", btcAll, first, last);
const inSeed = (m) => new Map([...m].filter(([t]) => t >= first && t <= last));

const gateTaoAll = await gateDaily("TAO_USDT", first, last);
const gateFirst = [...gateTaoAll.keys()][0];
const gateTao = new Map([...gateTaoAll].filter(([t]) => t > gateFirst));
const gateBtc = await gateDaily("BTC_USDT", first, last);
const checks = { TAO: compare(inSeed(taoAll), gateTao), BTC: compare(inSeed(btcAll), gateBtc) };
let ok = true;
for (const [k, r] of Object.entries(checks)) {
  console.log(
    `${k} MEXC vs Gate: ${r.n} days ${r.from} to ${r.to}, median ${r.median.toFixed(3)}%, p95 ${r.p95.toFixed(3)}%, max ${r.max.toFixed(2)}% on ${r.maxDay}`,
  );
  if (r.median > LIMITS[k].median || r.max > LIMITS[k].max) {
    console.error(`${k}: over the limit (median ${LIMITS[k].median}%, max ${LIMITS[k].max}%)`);
    ok = false;
  }
}
console.log(`MEXC: ${tao.length} days, ${iso(first)} to ${iso(last)}; TAO ${tao[0]} to ${tao.at(-1)}, BTC ${btc[0]} to ${btc.at(-1)}`);
if (!ok) {
  process.exitCode = 1;
} else if (!CHECK_ONLY) {
  const fetched = iso(Date.now());
  const text = `// GENERATED by scripts/build-tao-early.mjs on ${fetched} from MEXC's public spot API; do not edit by hand (run the
// script again). TAO and BTC daily closes in US dollars, USDT taken as $1, for every UTC day from ${iso(first)} (MEXC's
// first full TAO trading day: TAO/USDT opened there on ${iso(MEXC_LISTED)} at 14:00 UTC) to ${iso(last)} (the day before
// Hyperliquid's first daily TAO candle), with no gaps: index i is UTC day EARLY_D0 + i, and TAO/BTC on a day is
// EARLY_TAO[i] / EARLY_BTC[i] (one exchange, one day). No real traded TAO price that can be fetched exists for 2022.
// Provenance and cross-checks: the script's header and design-lab/landing/HUB-NOTES.md (Dec 15, 2026).
// Pure data: no import, nothing read at run time.

/** Where the closes come from. */
export const EARLY_SOURCE = "MEXC spot TAO/USDT and BTC/USDT daily closes, USDT as $1";
/** The UTC date the closes were fetched. */
export const EARLY_FETCHED = "${fetched}";
/** The UTC day number (ms / DAY_MS) of the first close: ${iso(first)}. */
export const EARLY_D0 = ${first / DAY_MS};

/** TAO's daily close in US dollars on UTC day EARLY_D0 + i (${tao.length} days). */
export const EARLY_TAO: readonly number[] = [
${numberLines(tao)}
];

/** BTC's daily close in US dollars on the same exchange and UTC days. */
export const EARLY_BTC: readonly number[] = [
${numberLines(btc)}
];
`;
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT}`);
}
