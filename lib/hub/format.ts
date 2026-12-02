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

/** A coin amount: whole numbers with separators under a million (35,819), compact above (18.96M becomes "19.0M"). */
export function coinAmount(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  return Math.abs(x) >= 1e6 ? compact(x) : num(x, Math.abs(x) >= 100 ? 0 : 2);
}

/** A change, from a fraction: 0.0214 -> "+2.14%", -0.0187 -> "-1.87%", 0 -> "0.00%". */
export function signedPct(x: number | null | undefined, decimals = 2): string {
  if (!ok(x)) return NA;
  const pct = Math.abs(x) * 100;
  // 1,000% and up (a new subnet far above its EMA) drops the decimals and groups thousands, so the cell keeps its width.
  const body = pct >= 1000 ? Math.round(pct).toLocaleString("en-US") : pct.toFixed(decimals);
  if (Number(body) === 0) return `${(0).toFixed(decimals)}%`;
  return `${x < 0 ? "-" : "+"}${body}%`;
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

/**
 * Hourly funding, from a fraction, to three significant digits (at least four decimals, at most six), so the yearly
 * figure beside it (hourly x 24 x 365) can be checked from it: 0.0000125 -> "0.00125%/h", 0.000125 -> "0.0125%/h",
 * 0.00125 -> "0.1250%/h". Negative keeps its minus.
 */
export function fundingHourly(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const pct = Math.abs(x) * 100;
  const decimals = pct > 0 ? Math.min(6, Math.max(4, 2 - Math.floor(Math.log10(pct)))) : 4;
  const body = pct.toFixed(decimals);
  return `${x < 0 && Number(body) !== 0 ? "-" : ""}${body}%/h`;
}

/** Annualized funding (simple), from the hourly fraction: 0.0000125 -> "11.0%/yr". */
export function fundingYearly(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const y = x * 24 * 365 * 100;
  const body = Math.abs(y).toFixed(1);
  return `${y < 0 && Number(body) !== 0 ? "-" : ""}${body}%/yr`;
}

/** "25x cross", "8x isolated". */
export function leverage(value: number | null | undefined, type: string): string {
  if (!ok(value)) return NA;
  return `${num(value, 0)}x ${type}`;
}

/** 0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d -> "0xfc27…9d9d". */
export function shortAddress(address: string): string {
  return /^0x[0-9a-fA-F]{40}$/.test(address) ? `${address.slice(0, 6)}…${address.slice(-4)}` : NA;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 2, 14:32 UTC" (always UTC, so the server's HTML and the browser agree). */
export function utcTime(ms: number): string {
  if (!ok(ms)) return NA;
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${hh}:${mm} UTC`;
}

/** "Dec 2" (UTC day). */
export function utcDay(ms: number): string {
  if (!ok(ms)) return NA;
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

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

/** "Dec 2029" (UTC month). */
export function utcMonthYear(ms: number | null | undefined): string {
  if (!ok(ms)) return NA;
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Whole days, rounded up, for protection left: 48.2 -> "49 days", 0.3 -> "1 day". */
export function daysLeft(x: number | null | undefined): string {
  if (!ok(x)) return NA;
  const d = Math.max(1, Math.ceil(x));
  return `${d} ${d === 1 ? "day" : "days"}`;
}
