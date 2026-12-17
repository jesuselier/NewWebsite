// The BTCC ad bubble's logo (Dec 16, 2026, Jesus: "make sure ur using the actual btcc logo if ur putting it on the
// bubbles", then "dark bubble is ok"): BTCC's own white lockup, the four-petal X symbol and "BTCC", in place of the
// typed name on the dark ad bubble, 0.55 of the circle's width, pure white, never tinted.
// Source: BTCC's own post on X of Dec 15, 2026 (@BTCCexchange, status 2132777691992719572), the lockup lifted off its
// flat dark ground (white, its alpha the pixel's place between the ground and white), cross-checked with the symbol of
// BTCC's App Store and Google Play icons (identical in both, IoU 0.998) and the lockup on its X and YouTube banners;
// downscaled (never up) to each width at 1x, 2x and 3x. The files ship in public/swarm/coins/btcc-v1, beside the coin
// logos' version folder, and load from our own origin (no third-party request). That prefix's rules in next.config.ts
// cover them as they stand: a year in every cache on joinswarm.ai, and on the main site's host the redirect to
// joinswarm.ai that /swarm/coins already had (Dec 17, 2026 review: no new route on the main site). A changed file
// gets a new folder (btcc-v2), never new bytes under this one. scripts/refresh-coin-logos.mjs removes only the coins'
// own v<N> folders. HUB-NOTES, Dec 16 and 17, 2026.
// Pure: the link's <img> (BubbleField.tsx) and the canvas's ad sprite (bubbleDraw.ts) both take their files here.

/** Where the files are served (public/swarm/coins/btcc-v1). */
export const AD_LOGO_DIR = "/swarm/coins/btcc-v1";

/** The logo's width (CSS px) for each ad radius (bubbleView.ts BUBBLE_TIERS adR): 0.55 of the diameter, rounded. */
export const AD_LOGO_W: Readonly<Record<number, number>> = { 60: 66, 56: 62, 52: 57 };

/** Each width's files as shipped, [width, height] in pixels at 1x, 2x and 3x. */
export const AD_LOGO_PX: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  66: [[66, 16], [132, 32], [198, 49]],
  62: [[62, 15], [124, 31], [186, 46]],
  57: [[57, 14], [114, 28], [171, 42]],
};

export type AdLogoFile = { src: string; d: number; w: number; h: number };
export type AdLogo = {
  /** the logo's width and its 1x file's height (CSS px), for the <img>'s width and height */
  w: number;
  h: number;
  /** the files, 1x first */
  files: AdLogoFile[];
  /** the <img>'s srcset: the 1x, 2x and 3x files */
  srcSet: string;
};

/** The logo for an ad radius (CSS px): the shipped width for the nearest radius. */
export function adLogo(adR: number): AdLogo {
  const radii = Object.keys(AD_LOGO_W).map(Number);
  const r = radii.reduce((a, b) => (Math.abs(b - adR) < Math.abs(a - adR) ? b : a));
  const w = AD_LOGO_W[r];
  const files = AD_LOGO_PX[w].map(([pw, ph], i) => ({ src: `${AD_LOGO_DIR}/btcc-lockup-white-${w}w@${i + 1}x.png`, d: i + 1, w: pw, h: ph }));
  return { w, h: files[0].h, files, srcSet: files.map((f) => `${f.src} ${f.d}x`).join(", ") };
}

/**
 * The file a canvas at `dpr` pixels per CSS px draws the logo from: the smallest at least the logo's width times the
 * DPR (a DPR 3 screen's 3x, 1.25 and 1.5 the 2x drawn smaller), never one that would be drawn larger than its own
 * pixels; past 3x, the 3x.
 */
export function adLogoFile(logo: AdLogo, dpr: number): AdLogoFile {
  const need = logo.w * (Number.isFinite(dpr) && dpr > 0 ? dpr : 1) - 0.01;
  return logo.files.find((f) => f.w >= need) ?? logo.files[logo.files.length - 1];
}
