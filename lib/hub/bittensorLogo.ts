// The logo route's fetch (app/(swarm)/swarm/api/hub/logo/[netuid]/route.ts): one subnet's on-chain logo URL, else the
// icon its own website names (Dec 16, 2026), fetched on the server with every SSRF guard, checked, and turned into a
// 96 x 96 WebP. Server only (node:https, node:dns, sharp); the checks themselves are pure and tested in
// lib/hub/bittensorIdentity.ts. scripts/refresh-coin-logos.mjs uses logoImage too (Hyperliquid's coin icons).
//
// Guards: https on the default port only, no IP-address hosts, and every address the host resolves to must be public
// (checked inside the connection's own DNS lookup, so a host cannot answer one address to a check and another to the
// connection); at most 3 redirects, each URL checked again; one 12 s budget for everything a request fetches (the
// route may run 15 s); an image of at most 4 MB, counted as it arrives; only PNG, JPEG, WebP or GIF (by header AND by
// the bytes), or SVG when sharp can rasterise it and it refers to nothing outside itself (svgClean). A website's page
// is read only as text/html, at most its first 512 KB and only up to its </head>, never run or kept; at most 2 of the
// icons it names are fetched, each through the same image fetch.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import type { Readable } from "node:stream";
import {
  DARK_BACKING,
  ICON_TRIES,
  applyLift,
  iconLinks,
  iconSiteOk,
  isPublicAddress,
  logoBacking,
  logoLift,
  logoType,
  mediaType,
  safeHttpsUrl,
  svgClean,
  svgDensity,
  type LogoType,
} from "./bittensorIdentity.ts";

/** Everything one logo request fetches (the on-chain logo, then the website's page and icons) shares this budget. */
export const LOGO_BUDGET_MS = 12_000;
/** An image's cap: 4 MB (SN27's logo is 1,443,083 B; Hyperliquid's HMSTR icon 3,106,172 B). */
export const LOGO_MAX_BYTES = 4_194_304;
/** A website's page: at most this much of it is read (only its head is used). */
export const PAGE_MAX_BYTES = 524_288;
export const LOGO_REDIRECTS = 3;
/** The route's image side (px): 96, so the largest bubbles' logos (about 60 CSS px) stay sharp at 2x. */
export const LOGO_PX = 96;

class LogoError extends Error {
  constructor(message: string) {
    super(`logo: ${message}`);
    this.name = "LogoError";
  }
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * The connection's DNS lookup: the system resolver, then every address must be public, or the connection fails. Node
 * asks for one address or for all (`all`, used by its address family autoselection); both are answered.
 */
export function publicOnlyLookup(hostname: string, options: { all?: boolean; family?: number | string } | number, callback: LookupCallback): void {
  const opts = typeof options === "number" ? { family: options } : options || {};
  const family = opts.family === "IPv4" ? 4 : opts.family === "IPv6" ? 6 : Number(opts.family) || 0;
  dnsLookup(hostname, { all: true, family: family as 0 | 4 | 6 }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      const e = new Error(`logo: ${hostname} resolves to an address that is not public`) as NodeJS.ErrnoException;
      e.code = "ENOTPUBLIC";
      return callback(e, "", 0);
    }
    if (opts.all) callback(null, list);
    else callback(null, list[0].address, list[0].family);
  });
}

export type Want = "image" | "page";
const ACCEPT: Record<Want, string> = { image: "image/webp,image/png,image/jpeg,image/gif,image/svg+xml;q=0.8", page: "text/html" };

/**
 * One GET, no redirects followed: the status, the Location header and, for a 200, the body. An image over 4 MB is an
 * error; a page is cut at 512 KB or at its </head>, whichever comes first (the connection is closed there).
 */
function getOnce(url: string, signal: AbortSignal, want: Want): Promise<{ status: number; location: string | null; type: string | null; body: Uint8Array | null }> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        lookup: publicOnlyLookup as never,
        signal,
        headers: { accept: ACCEPT[want], "user-agent": "SwarmHub-logo/1.0" },
      },
      (res: IncomingMessage) => {
        const status = res.statusCode || 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        const type = typeof res.headers["content-type"] === "string" ? res.headers["content-type"] : null;
        if (status !== 200 || (want === "page" && mediaType(type) !== "text/html")) {
          res.resume();
          resolve({ status, location, type, body: null });
          return;
        }
        const declared = Number(res.headers["content-length"]);
        if (want === "image" && Number.isFinite(declared) && declared > LOGO_MAX_BYTES) {
          res.destroy();
          reject(new LogoError("larger than 4 MB"));
          return;
        }
        readBody(res, want).then((body) => resolve({ status, location, type, body }), reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/**
 * A 200's body as it arrives: an image's whole body, or an error past 4 MB (the connection closed there); a page's
 * bytes up to its </head> or its first 512 KB, whichever comes first (the connection closed there too).
 */
export function readBody(res: Readable, want: Want): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    let done = false;
    let tail = "";
    const finish = () => {
      if (done) return;
      done = true;
      resolve(new Uint8Array(Buffer.concat(parts)));
    };
    res.on("data", (chunk: Buffer) => {
      if (done) return;
      if (want === "image") {
        size += chunk.length;
        if (size > LOGO_MAX_BYTES) {
          done = true;
          res.destroy();
          reject(new LogoError("larger than 4 MB"));
          return;
        }
        parts.push(chunk);
        return;
      }
      const room = PAGE_MAX_BYTES - size;
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
      parts.push(part);
      size += part.length;
      // the head is all that is read: stop at its end (the tail keeps a </head> split across two chunks)
      const text = tail + part.toString("latin1");
      tail = text.slice(-8);
      if (size >= PAGE_MAX_BYTES || /<\/head\s*>/i.test(text)) {
        finish();
        res.destroy();
      }
    });
    res.on("end", finish);
    res.on("error", (e) => {
      if (!done) {
        done = true;
        reject(e);
      }
    });
  });
}

/** A GET at a checked URL, following at most 3 checked redirects: the 200's bytes, type and final URL. */
async function getChecked(url: string, signal: AbortSignal, want: Want): Promise<{ body: Uint8Array; type: string | null; url: string }> {
  let next = safeHttpsUrl(url);
  for (let hop = 0; hop <= LOGO_REDIRECTS; hop++) {
    if (!next) throw new LogoError("not an allowed https URL");
    const res = await getOnce(next, signal, want);
    if (res.status >= 300 && res.status < 400 && res.location) {
      let target: string;
      try {
        target = new URL(res.location, next).href;
      } catch {
        throw new LogoError("bad redirect");
      }
      next = safeHttpsUrl(target);
      continue;
    }
    if (res.status !== 200 || !res.body) throw new LogoError(`HTTP ${res.status}${want === "page" && res.status === 200 ? " not text/html" : ""}`);
    return { body: res.body, type: res.type, url: next };
  }
  throw new LogoError("too many redirects");
}

/** Fetches the logo at a checked URL (following at most 3 checked redirects): its bytes and the type they agree on. */
export async function fetchLogo(url: string, signal: AbortSignal = AbortSignal.timeout(LOGO_BUDGET_MS)): Promise<{ bytes: Uint8Array; type: LogoType }> {
  const res = await getChecked(url, signal, "image");
  const type = logoType(res.type, res.body);
  if (!type) throw new LogoError(`not an allowed image (${(res.type || "no type").slice(0, 40)})`);
  return { bytes: res.body, type };
}

/**
 * The icon a subnet's website names (iconLinks: an apple-touch-icon, else the largest icon, else /apple-touch-icon.png),
 * as the route's image: one GET of the page (text/html, its head only), then at most 2 icons, each fetched and read
 * like a logo; the first that works. None when the website, or the page it redirects to, is on another site or on a
 * platform's host (iconSiteOk): that icon is not the subnet's.
 */
export async function siteIcon(site: string, signal: AbortSignal = AbortSignal.timeout(LOGO_BUDGET_MS), px: number = LOGO_PX): Promise<{ body: Uint8Array; type: string }> {
  if (!iconSiteOk(site, site)) throw new LogoError("a platform's page");
  const page = await getChecked(site, signal, "page");
  // a page that redirected to another site names that site's icon (SN72's goes to GitHub)
  if (!iconSiteOk(site, page.url)) throw new LogoError(`page moved to another site (${new URL(page.url).hostname})`);
  const html = new TextDecoder("utf-8", { fatal: false }).decode(page.body);
  const links = iconLinks(html, page.url).slice(0, ICON_TRIES);
  if (!links.length) throw new LogoError("no icon");
  let last: unknown = null;
  for (const url of links) {
    try {
      const { bytes, type } = await fetchLogo(url, signal);
      return await logoImage(bytes, type, px);
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new LogoError("no icon");
}

type Img = {
  resize: (w: number, h: number, o: Record<string, unknown>) => Img;
  ensureAlpha: () => Img;
  flatten: (o: Record<string, unknown>) => Img;
  raw: () => Img;
  webp: (o: Record<string, unknown>) => Img;
  toBuffer(): Promise<Buffer>;
  toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number; channels: number } }>;
};
type SharpFn = (input: Uint8Array, options?: Record<string, unknown>) => Img;

/** sharp when it is installed (it ships with Next as an optional dependency), else null. */
async function loadSharp(): Promise<SharpFn | null> {
  try {
    const mod = (await import("sharp")) as unknown as { default?: SharpFn };
    return mod.default ?? (mod as unknown as SharpFn);
  } catch {
    return null;
  }
}

/**
 * The image the route sends (and the coin script writes): with sharp, a px x px WebP (the logo fitted inside,
 * transparent around it; first frame of a GIF; an SVG cleaned by svgClean and rasterised at its own density, never
 * passed through), its levels lifted when logoLift finds it dim (a dark mark on black would read as an empty circle on
 * the dark bubble), on a dark square when logoBacking says a light logo would wash out on the light disc every view
 * draws it on; without sharp, the original bytes of a PNG, JPEG, WebP or GIF, and no SVG at all.
 */
export async function logoImage(
  bytes: Uint8Array,
  type: LogoType,
  px: number = LOGO_PX,
): Promise<{ body: Uint8Array; type: string; backing: "dark" | "light"; lifted: boolean }> {
  let input = bytes;
  let density: number | null = null;
  if (type === "image/svg+xml") {
    const svg = svgClean(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
    if (svg === null) throw new LogoError("SVG refers to something outside itself");
    input = new TextEncoder().encode(svg);
    density = svgDensity(svg);
  }
  const sharp = await loadSharp();
  if (!sharp) {
    if (type === "image/svg+xml") throw new LogoError("SVG needs sharp");
    return { body: bytes, type, backing: "light", lifted: false };
  }
  const { data, info } = await sharp(input, { limitInputPixels: 25_000_000, animated: false, failOn: "error", ...(density !== null ? { density } : {}) })
    .resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgba = new Uint8Array(data.buffer, data.byteOffset, data.length);
  const lift = info.channels === 4 ? logoLift(rgba, info.width, info.height) : null;
  if (lift) applyLift(rgba, lift);
  const backing = info.channels === 4 ? logoBacking(rgba, info.width, info.height) : "light";
  let img = sharp(rgba, { raw: { width: info.width, height: info.height, channels: info.channels } });
  if (backing === "dark") img = img.flatten({ background: DARK_BACKING });
  const out = await img.webp({ quality: 82 }).toBuffer();
  return { body: new Uint8Array(out), type: "image/webp", backing, lifted: lift !== null };
}
