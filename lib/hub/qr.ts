// A QR code for a short address, made in the member's browser (Jesus, Jan 1, 2027: "have the QR generated be linked to
// their affiliate if people do end up joining from it"). Only what such an address needs of the standard (ISO/IEC 18004):
// its letters as bytes, level M (a seventh of it can be unreadable), the sizes 1 to 6, so up to 106 letters. Pure.

/** Of each size at level M: letters in a block, letters that mend it, blocks. */
const SIZES = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]] as const;

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++, x = x & 128 ? (x << 1) ^ 285 : x << 1) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
}

/** The letters that mend a block (Reed and Solomon's). */
function mend(block: Uint8Array, n: number): Uint8Array {
  let by = [1];
  for (let i = 0; i < n; i++) by = [...by, 0].map((v, j) => v ^ (j && by[j - 1] ? EXP[LOG[by[j - 1]] + i] : 0));
  const rest = new Uint8Array(block.length + n);
  rest.set(block);
  for (let i = 0; i < block.length; i++) {
    if (!rest[i]) continue;
    const first = LOG[rest[i]];
    by.forEach((v, j) => (rest[i + j] ^= EXP[LOG[v] + first]));
  }
  return rest.slice(block.length);
}

const MASKS: ((y: number, x: number) => boolean)[] = [
  (y, x) => (y + x) % 2 === 0,
  (y) => y % 2 === 0,
  (_, x) => x % 3 === 0,
  (y, x) => (y + x) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0,
  (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0,
  (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0,
];

/** How hard a code is on a reader: long runs, full squares, what looks like a corner, too dark or too light. */
function strain(rows: readonly (readonly boolean[])[]): number {
  const n = rows.length;
  let sum = 0;
  let dark = 0;
  for (const lines of [rows, rows.map((_, x) => rows.map((row) => row[x]))])
    for (const line of lines) {
      const s = line.map(Number).join("");
      for (const run of s.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
      for (let i = 0; i + 11 <= n; i++) if (/^(?:10111010000|00001011101)/.test(s.slice(i, i + 11))) sum += 40;
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (rows[y][x]) dark++;
      if (y && x && rows[y][x] === rows[y - 1][x] && rows[y][x] === rows[y][x - 1] && rows[y][x] === rows[y - 1][x - 1]) sum += 3;
    }
  return sum + 10 * Math.floor(Math.abs((dark * 20) / (n * n) - 10));
}

/** Its rows, true where a square is dark; null: too long. The light rim a reader needs is for who draws it. */
export function qrOf(text: string): boolean[][] | null {
  const said = new TextEncoder().encode(text);
  const at = SIZES.findIndex(([each, , blocks]) => said.length + 2 <= each * blocks);
  if (at < 0) return null;
  const [each, more, blocks] = SIZES[at];
  const n = 21 + 4 * at;

  // "bytes", how many, and the bytes: half a letter on from each other; then the two that fill it up
  const data = new Uint8Array(each * blocks);
  [4, said.length >> 4, said.length & 15, ...[...said].flatMap((b) => [b >> 4, b & 15]), 0].forEach((half, i) => (data[i >> 1] |= half << (i % 2 ? 0 : 4)));
  for (let i = said.length + 2, k = 0; i < data.length; i++, k++) data[i] = k % 2 ? 17 : 236;
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * each, (i + 1) * each));
  const mends = parts.map((p) => mend(p, more));
  const all = [parts, mends].flatMap((of) => Array.from({ length: of[0].length }, (_, i) => of.map((p) => p[i])).flat());

  // what every code of this size has
  const fixed: (boolean | null)[][] = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null));
  for (let i = 0; i < n; i++) fixed[6][i] = fixed[i][6] = i % 2 === 0;
  const eye = (cy: number, cx: number, r: number) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const far = Math.max(Math.abs(y), Math.abs(x));
        if (fixed[cy + y]?.[cx + x] !== undefined) fixed[cy + y][cx + x] = r === 4 ? far !== 2 && far !== 4 : far !== 1;
      }
  };
  eye(3, 3, 4);
  eye(3, n - 4, 4);
  eye(n - 4, 3, 4);
  if (at) eye(n - 7, n - 7, 2);
  // which mask it has, said twice round the corners
  const say = (rows: (boolean | null)[][], mask: number) => {
    let rest = mask << 10;
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = ((bits >> i) & 1) === 1;
      rows[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = on;
      rows[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = on;
    }
    rows[n - 8][8] = true;
  };
  say(fixed, 0);

  // up and down in pairs of columns, from the right, round what is fixed
  const path: [y: number, x: number][] = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const x of [right, right - 1]) if (fixed[up ? n - 1 - i : i][x] === null) path.push([up ? n - 1 - i : i, x]);
  }
  let best: boolean[][] | null = null;
  let least = Infinity;
  MASKS.forEach((mask, m) => {
    const rows = fixed.map((row) => [...row]);
    path.forEach(([y, x], i) => (rows[y][x] = (((all[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 !== mask(y, x)));
    say(rows, m);
    const whole = rows as boolean[][];
    const hard = strain(whole);
    if (hard < least) [best, least] = [whole, hard];
  });
  return best;
}
