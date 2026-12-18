// The burns page's fire without WebGL (Dec 17, 2026): the Ember prototype's heat field (scratchpad design-ember,
// src/fx.js), a classic demo fire on typed arrays. Pure: it fills a Uint32Array of RGBA pixels, and the engine
// (app/(swarm)/swarm/burns/_components/FireField.tsx) puts it on the fire canvas with putImageData into a backing store
// of one pixel per cell (5 CSS px on a phone, 6 on a desktop) that CSS stretches over the fire's box, so the browser's
// bilinear upscale is the blur.
// - The bottom two rows are the source: heat from the burn rate (the same envelope as the shader's uHeat), a slow wave
//   along the bed and noise; a flare adds heat around its x, decaying like the shader's (0.85 s), so a block reads the
//   same with or without WebGL (the same flare API: flare(amount, x)).
// - Each row above takes the heat of the row under it, drifting with a wind, less a cooling texture (smoothed noise
//   scrolled up one row a step), so tongues form and rise.
// - A 1-2-1 blur each way, then the palette: FIRE_RAMP (lib/hub/charts/fireShader.ts rampAt) with an alpha ramp, so
//   the fallback's colours are the shader's, never gold.
// Little-endian pixels (every phone and desktop the page serves): 0xAABBGGRR in the Uint32Array.
import { rampAt } from "./fireShader.ts";
import { FLARE_DECAY_S } from "./fireGovernor.ts";

/** Cell size, CSS px: 5 on a phone and 6 on a desktop. */
export const heatCell = (phone: boolean): number => (phone ? 5 : 6);

/** The cooling texture's rows (it repeats). */
const COOL_ROWS = 48;

export type HeatField = {
  /** the grid, in cells, with one hidden column on each side */
  gw: number;
  gh: number;
  cell: number;
  /** the first row that can hold heat (the rows above stay clear) */
  y0: number;
  heat: Float32Array;
  sm: Float32Array;
  cool: Float32Array;
  coolOff: number;
  /** the pixels, 0xAABBGGRR, gw × gh (draw it from x = -1 so the hidden columns fall outside) */
  px: Uint32Array;
  rgba: Uint8ClampedArray;
  /** the source's strength from the burn rate (fireHeat) */
  heatK: number;
  flare: number;
  flareX: number;
  seed: number;
};

/** A xorshift step: the field's own seeded noise, so a still frame is the same every time. */
function rnd(f: { seed: number }): number {
  let s = f.seed | 0;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  f.seed = s;
  return (s >>> 0) / 4294967296;
}

/** The palette: heat 0 to 255 to a pixel. */
export function heatPalette(): Uint32Array {
  const pal = new Uint32Array(256);
  // where the heat crosses into flame, and the alpha along it (Ember's: clear, then quickly solid)
  const A = [
    [0, 0],
    [0.1, 0],
    [0.2, 0.36],
    [0.34, 0.64],
    [0.48, 0.82],
    [0.62, 0.93],
    [0.76, 0.98],
    [0.88, 1],
    [1, 1],
  ];
  for (let i = 0; i < 256; i++) {
    const h = i / 255;
    let k = 0;
    while (k < A.length - 2 && h > A[k + 1][0]) k++;
    const t = (h - A[k][0]) / (A[k + 1][0] - A[k][0]);
    const a = A[k][1] + (A[k + 1][1] - A[k][1]) * t;
    // the heat maps onto the ramp from its first stop, so a faint flame is deep ember, not black
    const c = rampAt(h <= 0.1 ? 0.13 : 0.13 + ((h - 0.1) / 0.9) * 0.87);
    pal[i] = ((Math.round(a * 255) & 255) << 24 | (Math.round(c[2]) & 255) << 16 | (Math.round(c[1]) & 255) << 8 | (Math.round(c[0]) & 255)) >>> 0;
  }
  return pal;
}

let PAL: Uint32Array | null = null;

/** The flames' resting height (CSS px) for a fire box `fh` CSS px tall: 0.4 of it, at least 90 and at most 300. */
export function heatFloor(fh: number): number {
  return Math.max(90, Math.min(300, (Number.isFinite(fh) ? fh : 0) * 0.4));
}

/**
 * A field for a fire box `w` × `h` CSS px. `floor` sets the flames' height in CSS px (heatFloor; the simulation runs
 * 2.6 times it deep, and the tips stand about half of it high); `seed` makes it repeatable.
 */
export function heatField(w: number, h: number, cell: number, floor: number, seed = 0x2545f491): HeatField {
  const c = Math.max(2, Math.round(cell));
  const gw = Math.max(4, Math.ceil(Math.max(1, w) / c) + 2);
  const gh = Math.max(4, Math.ceil(Math.max(1, h) / c) + 1);
  const rows = Math.max(4, floor / c);
  const f: HeatField = {
    gw,
    gh,
    cell: c,
    y0: Math.max(0, gh - Math.ceil(rows * 2.6)),
    heat: new Float32Array(gw * gh),
    sm: new Float32Array(gw * gh),
    cool: new Float32Array(gw * COOL_ROWS),
    coolOff: 0,
    px: new Uint32Array(gw * gh),
    rgba: new Uint8ClampedArray(0),
    heatK: 1,
    flare: 0,
    flareX: 0.5,
    seed: seed | 0 || 1,
  };
  f.rgba = new Uint8ClampedArray(f.px.buffer);
  // the cooling texture: smoothed noise (three passes), squared, so tongues of flame form and scroll up
  let raw = new Float32Array(gw * COOL_ROWS);
  for (let i = 0; i < raw.length; i++) raw[i] = rnd(f);
  for (let pass = 0; pass < 3; pass++) {
    const nx = new Float32Array(raw.length);
    for (let y = 0; y < COOL_ROWS; y++) {
      for (let x = 0; x < gw; x++) {
        const xl = (x - 1 + gw) % gw;
        const xr = (x + 1) % gw;
        const yu = ((y - 1 + COOL_ROWS) % COOL_ROWS) * gw;
        const yd = ((y + 1) % COOL_ROWS) * gw;
        const yc = y * gw;
        nx[yc + x] = (raw[yc + x] * 2 + raw[yc + xl] + raw[yc + xr] + raw[yu + x] + raw[yd + x]) / 6;
      }
    }
    raw = nx;
  }
  let lo = 1;
  let hi = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] < lo) lo = raw[i];
    if (raw[i] > hi) hi = raw[i];
  }
  const base = 0.95 / (rows * 0.92);
  for (let i = 0; i < raw.length; i++) {
    const n = (raw[i] - lo) / (hi - lo || 1);
    f.cool[i] = base * (0.35 + 1.7 * n * n);
  }
  return f;
}

/** A block's flare: `amount` as the shader's (flareAmount, up to 1.25) at `x` (0 to 1 across the box). */
export function heatFlare(f: HeatField, amount: number, x: number): void {
  f.flare = Math.max(f.flare, Math.min(1.25, Math.max(0, Number.isFinite(amount) ? amount : 0)));
  f.flareX = Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0.5));
}

/**
 * One step of the simulation at time `t` (s), `dt` (s) since the last (the flare decays by it): the source rows, the
 * rise, the blur and the palette into `px`.
 */
export function heatStep(f: HeatField, t: number, dt: number): void {
  const { gw, gh, heat, sm, cool, y0, px } = f;
  const pal = PAL || (PAL = heatPalette());
  // Ember's floor was 0.5 + 0.2 × heat (a low hearth); as Inferno's fallback the flames stand taller
  const src = Math.min(1.35, 0.7 + 0.35 * f.heatK);
  const bot = (gh - 1) * gw;
  const bot2 = (gh - 2) * gw;
  const fx = f.flareX * (gw - 2) + 1;
  const fw = Math.max(3, gw * 0.18);
  for (let x = 0; x < gw; x++) {
    const n = 0.6 + 0.22 * Math.sin(x * 0.23 + t * 0.9) * Math.sin(x * 0.071 - t * 0.37) + 0.12 * Math.sin(x * 0.53 - t * 2.3);
    const d = (x - fx) / fw;
    const v = (src + 0.46 * f.flare * Math.exp(-d * d)) * (n + (rnd(f) - 0.5) * 0.42);
    heat[bot + x] = v;
    heat[bot2 + x] = v * 0.7 + heat[bot2 + x] * 0.3;
  }
  f.coolOff = (f.coolOff + 1) % COOL_ROWS;
  const wind = Math.sin(t * 0.27) * 0.55 + Math.sin(t * 0.71) * 0.25;
  for (let y = y0; y < gh - 2; y++) {
    const r0 = y * gw;
    const r1 = r0 + gw;
    const r2 = r1 + gw;
    const rc = ((y + f.coolOff) % COOL_ROWS) * gw;
    for (let x = 1; x < gw - 1; x++) {
      let sx = x + Math.floor(rnd(f) * 2.4 - 0.7 + wind * 0.5);
      sx = sx < 1 ? 1 : sx > gw - 2 ? gw - 2 : sx;
      const h = (heat[r1 + sx - 1] + heat[r1 + sx] + heat[r1 + sx + 1] + heat[r2 + sx]) * 0.25 - cool[rc + x];
      heat[r0 + x] = h > 0 ? h : 0;
    }
  }
  for (let y = y0; y < gh; y++) {
    const r = y * gw;
    sm[r] = heat[r];
    sm[r + gw - 1] = heat[r + gw - 1];
    for (let x = 1; x < gw - 1; x++) sm[r + x] = (heat[r + x - 1] + 2 * heat[r + x] + heat[r + x + 1]) * 0.25;
  }
  for (let y = y0; y < gh; y++) {
    const r = y * gw;
    const ru = y > y0 ? r - gw : r;
    const rd = y < gh - 1 ? r + gw : r;
    for (let x = 0; x < gw; x++) {
      const k = ((sm[ru + x] + 2 * sm[r + x] + sm[rd + x]) * 54) | 0;
      px[r + x] = pal[k > 255 ? 255 : k];
    }
  }
  if (dt > 0) {
    const v = f.flare * Math.exp(-dt / FLARE_DECAY_S);
    f.flare = v < 0.002 ? 0 : v;
  }
}

/** The fallback's still frame (reduced motion): `steps` steps from a cold start, at a fixed time, no flare. */
export function heatStill(f: HeatField, steps: number): void {
  f.heat.fill(0);
  f.flare = 0;
  for (let s = 0; s < steps; s++) heatStep(f, 4 + s / 30, 0);
}
