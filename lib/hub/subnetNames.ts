// The subnet finder's list (Finder.tsx, Dec 27, 2026) and a subnet page's address, small enough for the browser. Pure.

/** One subnet as the names route sends it (api/hub/subnets/route.ts). */
export type NameRow = { n: number; name: string; slug: string; logo: string | null; /** What it does in two words (subnetTags.ts). */ tag?: string; /** What it does, for the search alone (getSubnetFinder). */ line?: string };

/** The subnet a number names first, then names that start with the words, then names that hold them, then what a subnet says it does. */
export function findNames(rows: readonly NameRow[], text: string): NameRow[] {
  const q = text.trim().toLowerCase().replace(/^(sn|subnet)\s*#?(?=\d)/, "");
  if (!q) return [...rows];
  const rank = (r: NameRow) => (String(r.n) === q ? 0 : r.name.toLowerCase().startsWith(q) ? 1 : r.name.toLowerCase().includes(q) ? 2 : q.length > 2 && r.line?.toLowerCase().includes(q) ? 3 : 4);
  return rows
    .map((r) => [rank(r), r] as const)
    .filter(([k]) => k < 4)
    .sort((x, y) => x[0] - y[0])
    .map(([, r]) => r);
}

/** A page's address after /subnets/: the number, then the name ("64-chutes"); the number alone decides the page. */
export function subnetSlug(netuid: number, name: string): string {
  const words = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return words ? `${netuid}-${words}` : String(netuid);
}
