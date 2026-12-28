// The subnet finder's list (Finder.tsx, Dec 27, 2026). Pure.

/** One subnet as the names route sends it (api/hub/subnets/route.ts). */
export type NameRow = { n: number; name: string; slug: string; logo: string | null };

/** The subnet a number names first, then names that start with the words, then names that hold them. */
export function findNames(rows: readonly NameRow[], text: string): NameRow[] {
  const q = text.trim().toLowerCase().replace(/^(sn|subnet)\s*#?(?=\d)/, "");
  if (!q) return [...rows];
  const rank = (r: NameRow) => (String(r.n) === q ? 0 : r.name.toLowerCase().startsWith(q) ? 1 : r.name.toLowerCase().includes(q) ? 2 : 3);
  return rows
    .map((r) => [rank(r), r] as const)
    .filter(([k]) => k < 3)
    .sort((x, y) => x[0] - y[0])
    .map(([, r]) => r);
}
