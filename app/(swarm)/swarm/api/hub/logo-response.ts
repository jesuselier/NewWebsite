// The subnet logo route's answers (logo/[netuid]/route.ts). Never sniffed, never scripted. A found logo is cached a day
// at the CDN and, since Dec 16, 2026, a day in the browser too (Vercel's CDN keeps s-maxage and stale-while-revalidate
// to itself, so without max-age a browser asked again on every view; the page's ?v= changes with the logo URL). A "no
// logo" or a 404 is cached an hour at the CDN (the identities are read hourly) and 10 minutes in the browser (Dec 16,
// 2026, review: the tiles, the screener and the bubbles asked for the same missing logo again within one visit). Not a
// route itself (only route.ts files are).
//
// Revalidation (Dec 20, 2026, speed audit): a logo and the "no logo" image carry a strong ETag, a hash of their bytes, so
// Vercel's CDN can answer a visitor back after a day with an empty 304 instead of the image (about 130 logos). The route
// itself never answers 304 (Dec 21 review: how the CDN would treat a function's 304 was not verified). The cache times
// stay exactly as they are, never immutable: ?v= is a hash of the logo's URL on chain, not of the image, so a new image
// at the same URL must still reach the browser within a day.

import { createHash } from "node:crypto";

const HEADERS = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };
const FOUND = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";
const MISSING = "public, max-age=600, s-maxage=3600";
/** A 1 x 1 transparent PNG: "no logo" (the screener and the subnet heatmap show the monogram for an image 1 px wide). */
const NO_LOGO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
/** A logo that failed is not fetched again by this instance for 10 minutes. */
const FAILED_FOR_MS = 600_000;

/** A strong ETag for an answer's bytes: their SHA-256 in base64url, the first 22 characters (132 bits), quoted. */
export function etagOf(bytes: Uint8Array): string {
  return `"${createHash("sha256").update(bytes).digest("base64url").slice(0, 22)}"`;
}
const NO_LOGO_TAG = etagOf(NO_LOGO);

/** Not something this route serves: 404. */
export function missing(): Response {
  return new Response(null, { status: 404, headers: { ...HEADERS, "Cache-Control": MISSING } });
}

/** No logo to show (none, or it could not be fetched or read): 200 with the 1 x 1 PNG and X-Logo: none. */
export function noLogo(): Response {
  return new Response(new Uint8Array(NO_LOGO), {
    status: 200,
    headers: { ...HEADERS, "Content-Type": "image/png", "Cache-Control": MISSING, ETag: NO_LOGO_TAG, "X-Logo": "none" },
  });
}

/** A cached logo (WebP, or PNG, JPEG or GIF without sharp), or the "no logo" answer for anything else. */
export function logoAnswer(img: { type: string; b64: string }): Response {
  if (!img.b64 || (img.type !== "image/webp" && !/^image\/(png|jpeg|gif)$/.test(img.type))) return noLogo();
  const body = new Uint8Array(Buffer.from(img.b64, "base64"));
  return new Response(body, {
    status: 200,
    headers: { ...HEADERS, "Content-Type": img.type, "Cache-Control": FOUND, ETag: etagOf(body) },
  });
}

/** One route's memory of logos that just failed (at most 500, oldest dropped). */
export function failures() {
  const failed = new Map<string, number>();
  return {
    recent(key: string): boolean {
      const until = failed.get(key);
      return until !== undefined && until > Date.now();
    },
    add(key: string): void {
      failed.set(key, Date.now() + FAILED_FOR_MS);
      if (failed.size > 500) failed.delete(failed.keys().next().value as string);
    },
  };
}
