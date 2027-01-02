// Display rules for every number on the Swarm data hub. Server and browser format the same way (no Intl), so a value
// or a time string never differs between the HTML and the hydrated page. Missing values read "n/a", never a dash.
// Pure: no run-time imports (the tests load it with Node's type stripping).

export const NA = "n/a";

const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** "1234567" -> "1,234,567" (digits only, no sign). */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Fixed decimals with thousands separators: 59479.4 -> "59,479" (0), 1667.2 -> "1,667.20" (2). */
export function num(x: number | null | undefined, decimals = 0): string {
  if (!ok(x)) return NA;
  const neg = x < 0;
  const [int, frac] = Math.abs(x).toFixed(decimals).split(".");
  const out = frac ? `${group(int)}.${frac}` : group(int);
  return neg && /[1-9]/.test(out) ? `-${out}` : out;
}

/** An amount as somebody typed it, 0 for none: "1,000.5" and "1.000,5" are one thing, and "0,5" is a half, for many phones' number keys have a comma and no point. "1,250" is read as a thousand and more, as this site writes it. */
export function typed(text: string): number {
  const x = text.replace(/\s/g, "");
  const [comma, point] = [x.lastIndexOf(","), x.lastIndexOf(".")];
  const plain = comma > point && point >= 0 ? x.replaceAll(".", "").replace(",", ".") : point >= 0 || /^[1-9]\d{0,2}(,\d{3})+$/.test(x) ? x.replaceAll(",", "") : x.replace(",", ".");
  const n = Number(plain);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** n significant digits, never in exponent form: 0.0013921 -> "0.001392", 0.11101 -> "0.1110". */
export function sig(x: number | null | undefined, digits = 4): string {
  if (!ok(x)) return NA;
  if (x === 0) return "0";
  const mag = Math.floor(Math.log10(Math.abs(x)));
  const decimals = Math.max(0, digits - 1 - mag);
  return num(x, Math.min(decimals, 12));
}

/** USD price: $1,000 and up no decimals ($59,479), $1 to $999 two decimals ($184.50), under $1 four significant digits. */
export function usdPrice(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const a = Math.abs(x);
  const body = a >= 999.995 ? num(a, 0) : a >= 1 ? num(a, 2) : sig(a, 4);
  return `${x < 0 ? "-" : ""}$${body}`;
}

/** Plain price without the $ sign, same rounding as usdPrice (for table columns that say USD in the header). */
export function price(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const a = Math.abs(x);
  const body = a >= 999.995 ? num(a, 0) : a >= 1 ? num(a, 2) : sig(a, 4);
  return `${x < 0 ? "-" : ""}${body}`;
}

const UNITS: [number, string][] = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** Three significant digits with a unit: 2130465586 -> "2.13B", 18342454 -> "18.3M", 412e6 -> "412M", 950 -> "950". */
export function compact(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const a = Math.abs(x);
  const sign = x < 0 ? "-" : "";
  for (let i = 0; i < UNITS.length; i++) {
    const [size, unit] = UNITS[i];
    if (a >= size * 0.9995) {
      const v = a / size;
      // 999.6M rounds to "1.00B", not "1000M"
      if (v >= 999.5 && i > 0) return `${sign}${(v / 1000).toFixed(2)}${UNITS[i - 1][1]}`;
      const decimals = v >= 100 ? 0 : v >= 10 ? 1 : 2;
      return `${sign}${v.toFixed(decimals)}${unit}`;
    }
  }
  return `${sign}${num(a, a >= 100 ? 0 : a >= 10 ? 1 : 2)}`;
}

/** A TAO amount that never reads 0 when it is not: compact, but a positive amount under 0.005 reads "<0.01", not
 * "0.00" (the screener's Vol 24H: 0.0037 -> "<0.01", 8619.4 -> "8.62K", 0 -> "0.00"). */
export function compactAmount(x: number | null | undefined): string {
  if (ok(x) && x > 0 && x < 0.005) return "<0.01";
  return compact(x);
}

/** A dollar amount that never reads $0 when it is not: compactUsd, but a positive amount under half a cent reads
 * "<$0.01" (the screener's Vol 24H in dollars). */
export function usdAmount(x: number | null | undefined): string {
  if (ok(x) && x > 0 && x < 0.005) return "<$0.01";
  return compactUsd(x);
}

/**
 * A signed amount, compact, that never reads 0 when it is not (the screener's Flow): "+2.09K", "-365", "+<0.01", "0.00";
 * in dollars (`usd`) "+$52.1K", "-<$0.01", "$0.00". The sign comes from the value, so the text and its colour agree.
 */
export function signedAmount(x: number | null | undefined, usd = false): string {
  if (!ok(x)) return NA;
  const unit = usd ? "$" : "";
  if (x === 0) return `${unit}${compact(0)}`;
  const sign = x < 0 ? "-" : "+";
  const a = Math.abs(x);
  return a < 0.005 ? `${sign}<${unit}0.01` : `${sign}${unit}${compact(a)}`;
}

/** "$2.13B", "-$184K". */
export function compactUsd(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const c = compact(Math.abs(x));
  return `${x < 0 ? "-" : ""}$${c}`;
}

/** Signed USD for profit and loss: "+$2.41M", "-$184K", "$0". */
export function signedCompactUsd(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const c = compact(Math.abs(x));
  if (/^0(\.0+)?$/.test(c)) return "$0";
  return `${x < 0 ? "-" : "+"}$${c}`;
}

/** A change, from a fraction: 0.0214 -> "+2.14%", -0.0187 -> "-1.87%", 0 -> "0.00%". */
export function signedPct(x: number | null | undefined, decimals = 2): string {
  if (!ok(x)) return NA;
  const pct = Math.abs(x) * 100;
  // 1,000% and up (a new subnet far above its EMA) drops the decimals and groups thousands, so the cell keeps its width.
  const body = pct >= 1000 ? num(pct) : pct.toFixed(decimals);
  if (Number(body) === 0) return `${(0).toFixed(decimals)}%`;
  return `${x < 0 ? "-" : "+"}${body}%`;
}

/** The class a change is colored by: "up", "dn", and gray ("tm-flat") for one that rounds to nothing, which is neither. */
export function moveTone(x: number, decimals = 2): "up" | "dn" | "tm-flat" {
  const d = direction(x, decimals);
  return d === "flat" ? "tm-flat" : d === "up" ? "up" : "dn";
}

/** A share, from a fraction: 0.58 -> "58%". */
export function share(x: number | null | undefined, decimals = 0): string {
  if (!ok(x)) return NA;
  return `${(x * 100).toFixed(decimals)}%`;
}

/** Direction of a change for the drawn triangle: "up", "down" or "flat" (rounded the way signedPct shows it). */
export function direction(x: number | null | undefined, decimals = 2): "up" | "down" | "flat" {
  if (!ok(x) || Number((Math.abs(x) * 100).toFixed(decimals)) === 0) return "flat";
  return x > 0 ? "up" : "down";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Every time of day on the site is New York's (Dec 30, 2026; the Portfolio's trades said UTC and the card on its chart ET).
// A day of candles or burns stays Bittensor's own, which turns at 00:00 UTC: utcDay.
// In the browser never toLocaleString for a date: it builds a new writer at every call, and a chart's few dates took 25 ms
// of a fast phone and 100 of a slow one (measured Dec 31, 2026).
/** New York's clock at `ms`, to be read with the getUTC functions: summer time is from the second Sunday of March to the first of November, at 2 in the morning. */
export function newYork(ms: number): Date {
  const y = new Date(ms).getUTCFullYear();
  const sunday = (month: number, nth: number) => Date.UTC(y, month, 7 * nth - ((new Date(Date.UTC(y, month, 1)).getUTCDay() + 6) % 7));
  const summer = ms >= sunday(2, 2) + 7 * 3_600_000 && ms < sunday(10, 1) + 6 * 3_600_000;
  return new Date(ms - (summer ? 4 : 5) * 3_600_000);
}

/** "2:32 PM ET", with `seconds` "2:32:05 PM ET". */
export function etClock(ms: number, seconds = false): string {
  if (!ok(ms)) return NA;
  const d = newYork(ms);
  const h = d.getUTCHours();
  const two = (x: number) => String(x).padStart(2, "0");
  return `${h % 12 || 12}:${two(d.getUTCMinutes())}${seconds ? `:${two(d.getUTCSeconds())}` : ""} ${h < 12 ? "AM" : "PM"} ET`;
}

/** "Dec 2" (New York's day). */
export function etDay(ms: number): string {
  return ok(ms) ? utcDay(newYork(ms).getTime()) : NA;
}

/** "Dec 2, 2:32 PM ET". */
export function etTime(ms: number): string {
  return ok(ms) ? `${etDay(ms)}, ${etClock(ms)}` : NA;
}

/** "Dec 2" (UTC day). */
export function utcDay(ms: number): string {
  if (!ok(ms)) return NA;
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Dec 2, 2026" (UTC day). */
export const utcDate = (ms: number): string => (ok(ms) ? `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}` : NA);

/** "Dec 2026" (UTC month). */
export const utcMonth = (ms: number): string => (ok(ms) ? `${MONTHS[new Date(ms).getUTCMonth()]} ${new Date(ms).getUTCFullYear()}` : NA);

/** How long ago, for the freshness lines: "under 1 min ago", "4 min ago", "2 h ago", "3 days ago". */
export function ageText(ms: number, now: number): string {
  const age = Math.max(0, now - ms);
  const min = Math.floor(age / 60_000);
  if (min < 1) return "under 1 min ago";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** A share of a whole, from a fraction, two decimals: 0.1432 -> "14.32%"; above 0 but under 0.01% -> "<0.01%". */
export function sharePct(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  if (x > 0 && x < 0.0001) return "<0.01%";
  return `${(x * 100).toFixed(2)}%`;
}

/**
 * Days of protection left, one decimal, the same on every view of a subnet (the deregistration chart, its table and
 * the screener): 26.07 -> "26.1", 0.04 -> "0.1" (a protected subnet never reads 0).
 */
export function protectionDays(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  return num(Math.max(0.1, x), 1);
}

// ---------- shorter numbers for the page's data (Dec 20, 2026)

/** Six significant digits: more than any cell or tile shows (at most 6, "2225.24%"), and the client props stay small
 * (8619.428093679 -> 8619.43, 0.13326461403630674 -> 0.133265). null for null or a value that is not finite. */
export function sig6(x: number | null): number | null {
  return x === null || !Number.isFinite(x) ? null : Number(x.toPrecision(6));
}

/**
 * A number for <data value> (machines, never shown): six significant digits, never fewer than its whole part has
 * (32179.767811797876 -> "32179.8", 1234567.89 -> "1234568"); whole numbers as they are. The text beside it is made
 * from the full value, so what a reader sees never changes.
 */
export function dataValue(x: number): string {
  if (Number.isInteger(x) || !Number.isFinite(x) || Math.abs(x) >= 1e21) return String(x);
  const whole = Math.abs(x) >= 1 ? Math.floor(Math.log10(Math.abs(x))) + 1 : 0;
  return String(Number(x.toPrecision(Math.max(6, whole))));
}
