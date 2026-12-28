// What subnets earn (Dec 28, 2026): taopill's table of company revenue (as the teams report it) and subnet revenue (the
// team's buybacks of its own token and the gamma bought with TAO, read from the chain), each at the last 30 days' pace.
// Jesus, Dec 28: "You can take gamma information and taopill". Their page carries its table as data; this reads that
// and checks it. Pure: the fetch is in sources-revenue.ts, the copy to fall back on in revenueSeed.json.
import type { Revenue } from "./holdScore.ts";

export const REVENUE_URL = "https://taopill.ai/";
export type RevenueBook = { /** The last day it counts, as the page says it ("Dec 26"). */ through: string; rows: Revenue[] };

const LEAST = 20;
const MOST_A_YEAR = 1e10;

/** The JSON value that starts at `from` in `s` (an object or a list), found by its brackets. */
function jsonAt(s: string, from: number): unknown {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return JSON.parse(s.slice(from, i + 1));
  }
  throw new Error("revenue: the table does not end");
}

const usd = (x: unknown): number | null => {
  const v = (x as { v?: unknown } | null)?.v;
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > MOST_A_YEAR) throw new Error("revenue: not an amount");
  return Math.round(v * 100) / 100;
};

/** The page's table; throws when it is not the table we know, so a changed page never becomes a wrong number. */
export function parseRevenue(html: string): RevenueBook {
  const pushed = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1]) as string).join("");
  const at = pushed.indexOf('"rows":[{"slug"');
  if (at < 0) throw new Error("revenue: no table on the page");
  const list = jsonAt(pushed, at + 7) as Record<string, unknown>[];
  const rows = list.map((r): Revenue => {
    const n = r.netuid;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 65_535) throw new Error("revenue: not a subnet number");
    const year = usd(r.last30);
    const reg = typeof r.logo === "string" ? /\/sn(\d+)-(\d+)\./.exec(r.logo) : null;
    return { n, reg: reg && Number(reg[1]) === n ? Number(reg[2]) : null, company: usd(r.company), year: year ?? 0, total: usd(r.total) };
  });
  if (rows.length < LEAST || new Set(rows.map((r) => r.n)).size !== rows.length) throw new Error(`revenue: ${rows.length} rows`);
  if (!rows.some((r) => r.year > 0)) throw new Error("revenue: nobody earns");
  const through = /Data through(?:<[^>]*>|\s)*([A-Z][a-z]{2} \d{1,2})\b/.exec(html)?.[1];
  if (!through) throw new Error("revenue: no date");
  return { through, rows };
}
