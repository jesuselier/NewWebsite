// When a subnet's code was last worked on (Dec 28, 2026): the public feed of a GitHub project's newest 20 changes, read for
// their dates only. Pure; the reading is in sources-code.ts.

const DAY = 86_400_000;
/** The feed holds no more than this many. */
export const FEED_MAX = 20;

/** The newest change (seconds), and how many came in the week before the reading (FEED_MAX: that many or more). */
export type CodeSeen = [at: number, week: number];

/** "owner/name" of a link to one project; null: a link to somebody's whole account, or to something else. */
export function repoOf(href: string | undefined): string | null {
  const m = /^https:\/\/(?:www\.)?github\.com\/([a-z0-9-]{1,39})\/([a-z0-9._-]{1,100})(?:[/?#]|$)/i.exec(href ?? "");
  if (!m || /^(?:orgs|users|sponsors|topics|settings)$/i.test(m[1])) return null;
  const name = m[2].replace(/\.git$/i, "");
  return name && !/^\.+$/.test(name) ? `${m[1]}/${name}` : null;
}

/** The dates in a feed; null: it has none, so nothing is known. */
export function readFeed(xml: string, now: number): CodeSeen | null {
  const times = xml
    .split(/<entry[\s>]/)
    .slice(1, FEED_MAX + 1)
    .map((e) => Date.parse(/<updated>([^<]{10,40})<\/updated>/.exec(e)?.[1] ?? ""))
    .filter((t) => t > 0 && t <= now + DAY / 24);
  if (!times.length) return null;
  return [Math.floor(Math.max(...times) / 1000), times.filter((t) => now - t < 7 * DAY).length];
}

/** "Past day", "3 days ago", "5 weeks ago", "4 months ago". */
export function agoDays(at: number, now: number): string {
  const d = Math.floor((now - at * 1000) / DAY);
  if (d < 1) return "Past day";
  const [n, unit] = d < 14 ? [d, "day"] : d < 60 ? [Math.floor(d / 7), "week"] : [Math.floor(d / 30), "month"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}
