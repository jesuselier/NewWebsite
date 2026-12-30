// Where the quick look card stands (_member/Peek.tsx; Dec 30, 2026), and what whales did with one subnet. Pure.

export type Box = { left: number; top: number; right: number; bottom: number };
/** The row pointed at, the list it is in, where the names of that list end, and the subnet. */
export type Spot = { n: number; row: Box; list: Box; end: number };

const GAP = 8;

/**
 * The card's place: beside the list, never over it (Jesus, Dec 30, 2026: "when i scroll over top on terminal it blocks out
 * the top subnet"). A list as wide as the page has no beside: there it goes right of the names (Whale Watch), under the row
 * pointed at or over it, so that row and every name stay in sight. Null: there is no such place, so it is not shown.
 */
export function placePeek({ row, list, end }: Omit<Spot, "n">, win: { w: number; h: number }, card: { w: number; h: number }): { x: number; y: number } | null {
  const last = win.h - card.h - GAP;
  if (last < GAP) return null;
  const y = Math.min(last, Math.max(GAP, row.top - GAP));
  if (list.right + GAP + card.w + GAP <= win.w) return { x: list.right + GAP, y };
  if (list.left - GAP - card.w - GAP >= 0) return { x: list.left - GAP - card.w, y };
  const x = end + 2 * GAP;
  if (x + card.w + GAP > win.w) return null;
  if (row.bottom + GAP <= last) return { x, y: row.bottom + GAP };
  return row.top - GAP - card.h >= GAP ? { x, y: row.top - GAP - card.h } : null;
}

/** What whales added to one subnet and what they sold of it, in its tokens; null: that day could not be read. */
export function whaleSides(moves: readonly (readonly [w: string, n: number, by: number])[] | null, n: number): [added: number, sold: number] | null {
  if (!moves) return null;
  const by = moves.filter((m) => m[1] === n).map((m) => m[2]);
  return [by.reduce((s, x) => s + Math.max(0, x), 0), by.reduce((s, x) => s + Math.max(0, -x), 0)];
}
