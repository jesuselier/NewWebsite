// Subnet identities (SubtensorModule.SubnetIdentitiesV3, set by each subnet's owner) for the screener: the logo URL and
// the links, checked here, and the checks the logo route (app/(swarm)/swarm/api/hub/logo/[netuid]) applies before and
// after it fetches a logo. Pure: type-only imports, plus the hub's own pure chain-text helper by its .ts path.
//
// Everything in an identity is untrusted text. A URL is kept only when it is https on the default port, has no user
// name or password, names a host (never an IP address) and is at most 512 characters; anything else is dropped (the
// subnet gets the monogram and no link). The logo route fetches ONLY the URLs kept here for the netuid it is asked for:
// the logo, else (Dec 16, 2026) the icon the subnet's own website names in its page's head.
import { chainText } from "./bittensor.ts";
import type { RawIdentity } from "./bittensorReader";

export const URL_MAX = 512;

/** Per netuid: the logo URL, the website and the GitHub link, each only when it passed the checks. */
/** `about` (Dec 26, 2026, the subnet pages): the team's own line, cleaned (chainLine). */
/** `dc` (Dec 28, 2026): an invitation to its Discord, or its channel in Bittensor's. */
export type SubnetIdentity = { logo?: string; web?: string; gh?: string; dc?: string; about?: string };
export type Identities = Record<string, SubnetIdentity>;

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const BARE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d+)?(?:[/?#]\S*)?$/i;

/** True for a host written as an IP address (IPv4 in any form the URL parser normalises, or a bracketed IPv6). */
export function isIpHost(hostname: string): boolean {
  return hostname.startsWith("[") || hostname.includes(":") || IPV4.test(hostname);
}

/**
 * An https URL that is safe to link to or fetch from, as its normalised href, or null. `bare` also accepts a host
 * without a scheme ("example.ai/path"), read as https.
 */
export function safeHttpsUrl(input: string, bare = false): string | null {
  const s = input.trim();
  if (!s || s.length > URL_MAX || /[\s\u0000-\u001f\u007f]/.test(s)) return null;
  let text = s;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!bare || !BARE.test(s)) return null;
    text = `https://${s}`;
  }
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!host || isIpHost(host) || !host.includes(".") || host.endsWith(".") || host === "localhost" || host.endsWith(".localhost")) return null;
  if (u.href.length > URL_MAX) return null;
  return u.href;
}

/** The GitHub link: a github.com URL, or "owner/repo" read as one. Any other host is dropped. */
export function githubUrl(input: string): string | null {
  const s = input.trim();
  const repo = /^[a-z0-9-]{1,39}\/[a-z0-9._-]{1,100}\/?$/i.test(s) ? `github.com/${s}` : s;
  const href = safeHttpsUrl(repo, true);
  if (!href) return null;
  const host = new URL(href).hostname.toLowerCase();
  return host === "github.com" || host === "www.github.com" ? href : null;
}

/** The Discord link: an invitation or a channel. The field often holds a person's name there, which is no address. */
export function discordUrl(input: string): string | null {
  const href = safeHttpsUrl(input, true);
  if (!href) return null;
  const { hostname, pathname } = new URL(href);
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (host === "discord.gg") return /^\/[\w-]{2,40}\/?$/.test(pathname) ? href : null;
  // an invitation written without its "invite" (subnet 46's, Dec 30, 2026)
  if (host === "discord.com" && /^\/(?=[\w-]*[A-Z\d])[\w-]{8,12}\/?$/.test(pathname)) return Object.assign(new URL(href), { hostname: "discord.gg" }).href;
  return host === "discord.com" && /^\/(?:invite\/[\w-]{2,40}|channels\/\d{17,20}(?:\/\d{17,20}){0,2})\/?$/.test(pathname) ? href : null;
}

/** The identity fields as text (they are byte lists on chain). */
function field(f: Record<string, unknown>, name: string): string {
  return chainText(f[name]);
}

/** The team's own line from the chain, made safe to print: one line, plain text, no link, 160 characters. */
export function chainLine(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length < 12 || /https?:|www\.|<|>/i.test(s)) return null;
  return s.length <= 160 ? s : `${s.slice(0, 157).replace(/\s+\S*$/, "")}...`;
}

/** Every identity's checked logo and links, by netuid (as a string key, JSON-safe). Root (0) is left out. */
export function buildIdentities(raw: RawIdentity[]): Identities {
  const out: Identities = {};
  for (const r of raw) {
    if (!Number.isInteger(r.netuid) || r.netuid <= 0) continue;
    const logo = safeHttpsUrl(field(r.fields, "logo_url"));
    const web = safeHttpsUrl(field(r.fields, "subnet_url"), true);
    const gh = githubUrl(field(r.fields, "github_repo"));
    const id: SubnetIdentity = {};
    if (logo) id.logo = logo;
    if (web) id.web = web;
    if (gh) id.gh = gh;
    const dc = discordUrl(field(r.fields, "discord"));
    if (dc) id.dc = dc;
    const about = chainLine(field(r.fields, "description"));
    if (about) id.about = about;
    out[String(r.netuid)] = id;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// The logo route's checks (server side).

function v4Public(parts: number[]): boolean {
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false; // this network, private, loopback, multicast, reserved
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local (cloud metadata lives here)
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF protocol assignments, TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  return true;
}

function parseV4(s: string): number[] | null {
  if (!IPV4.test(s)) return null;
  const parts = s.split(".").map(Number);
  return parts.every((p) => p >= 0 && p <= 255) ? parts : null;
}

/** IPv6 text to its eight 16-bit groups (an embedded IPv4 tail allowed), or null. */
function parseV6(s: string): number[] | null {
  let t = s.toLowerCase().replace(/^\[|\]$/g, "");
  const zone = t.indexOf("%");
  if (zone >= 0) t = t.slice(0, zone);
  // an IPv4 tail ("::ffff:127.0.0.1") becomes its two groups ("::ffff:7f00:1")
  const lastColon = t.lastIndexOf(":");
  if (lastColon >= 0 && t.slice(lastColon + 1).includes(".")) {
    const v4 = parseV4(t.slice(lastColon + 1));
    if (!v4) return null;
    t = `${t.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = t.split("::");
  if (halves.length > 2) return null;
  const grab = (h: string) => (h ? h.split(":") : []);
  const head = grab(halves[0]);
  const rest = halves.length === 2 ? grab(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array(fill).fill("0"), ...rest];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/**
 * True only for a public unicast address: never loopback, private, link-local, carrier-grade NAT, unspecified,
 * multicast, documentation or benchmarking ranges, unique-local IPv6, or an IPv4 address inside IPv6 (mapped,
 * compatible, NAT64, 6to4) that would be any of those. Anything that does not parse is not public.
 */
export function isPublicAddress(address: string): boolean {
  const v4 = parseV4(address);
  if (v4) return v4Public(v4);
  const g = parseV6(address);
  if (!g) return false;
  const v4of = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255];
  if (g.slice(0, 6).every((x) => x === 0)) return g[6] === 0 && g[7] <= 1 ? false : v4Public(v4of(g[6], g[7])); // ::, ::1, ::a.b.c.d
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4Public(v4of(g[6], g[7])); // ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Public(v4of(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return v4Public(v4of(g[1], g[2])); // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return false; // unique local
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return false; // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false; // discard
  return (g[0] & 0xe000) === 0x2000; // global unicast is 2000::/3
}

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

/** The image type the bytes start with, or null (never trusts the Content-Type header alone). */
export function sniffImage(bytes: Uint8Array): LogoType | null {
  const at = (i: number, s: string) => s.split("").every((ch, k) => bytes[i + k] === ch.charCodeAt(0));
  if (bytes.length >= 8 && bytes[0] === 0x89 && at(1, "PNG\r\n\u001a\n")) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && (at(0, "GIF87a") || at(0, "GIF89a"))) return "image/gif";
  if (bytes.length >= 12 && at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 1024)).replace(/^\uFEFF/, "").trimStart();
  // an XML declaration, comments and at most one DOCTYPE line may come first (svgClean then allows only the plain SVG
  // 1.1 one and drops it)
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>[]*>\s*(?:<!--[\s\S]*?-->\s*)*)?<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

/** The media type a Content-Type header names, lower case, parameters dropped. */
export function mediaType(header: string | null): string {
  return (header || "").split(";")[0].trim().toLowerCase();
}

/**
 * The type the logo is treated as: always the bytes' own type, and only when the header allows it, else null. A
 * raster image (PNG, JPEG, WebP, GIF) needs a raster image header or a missing or generic one (application/octet-stream);
 * a raster image under another raster header is taken as what the bytes are (Dec 3, 2026: SN3's and SN68's logos are
 * JPEG files served as image/png), since it is decoded and re-encoded by its bytes either way. An SVG must say so.
 */
export function logoType(header: string | null, bytes: Uint8Array): LogoType | null {
  const sniffed = sniffImage(bytes);
  if (!sniffed) return null;
  const said = mediaType(header) === "image/jpg" ? "image/jpeg" : mediaType(header);
  if (sniffed === "image/svg+xml") return said === "image/svg+xml" ? sniffed : null;
  if (said === "" || said === "application/octet-stream" || said === "binary/octet-stream") return sniffed;
  return said === "image/png" || said === "image/jpeg" || said === "image/webp" || said === "image/gif" ? sniffed : null;
}

/** The one DOCTYPE an SVG may carry: the plain public SVG 1.1 line (Hyperliquid's BLUR icon has it), no internal subset. */
export const SVG11_DOCTYPE = /<!DOCTYPE\s+svg\s+PUBLIC\s+"-\/\/W3C\/\/DTD SVG 1\.1\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.1\/DTD\/svg11\.dtd"\s*>/gi;

/**
 * An SVG we may rasterise, as the text to rasterise, or null. Refused: any entity, any DOCTYPE but the plain SVG 1.1
 * line (dropped, so the rasteriser never sees a DTD), @import, and any href or url() that does not point inside the
 * document (#id) or at an inline image (data:image/...), so the rasteriser never loads anything else. A link element
 * (<a ...>) becomes a group (<g>): a raster has no links, and Hyperliquid's MOVE icon carries <a xlink:href="100">.
 *
 * Every scan here runs in time linear in the text (up to 4 MB of an owner's file): a tag is read only up to the next
 * < or > (Dec 16, 2026: "<a\b[^>]*>" on 4 MB of "<a " backtracked for minutes), and a url( is judged by what starts
 * its value, read with no backtracking at all; tests/hub-logos.test.mjs times them on adversarial input.
 */
export function svgClean(text: string): string | null {
  if (/<!ENTITY/i.test(text) || /@import/i.test(text)) return null;
  const t = text.replace(SVG11_DOCTYPE, "").replace(/<a\b[^<>]*>/gi, "<g>").replace(/<\/a\s*>/gi, "</g>");
  if (/<!DOCTYPE/i.test(t)) return null;
  const inside = (v: string) => {
    const s = v.trimStart().toLowerCase();
    return s.startsWith("#") || s.startsWith("data:image/");
  };
  for (const m of t.matchAll(/\bhref\s*=\s*(["'])([\s\S]*?)\1/gi)) if (!inside(m[2])) return null;
  // url( then optional space and an optional quote: the value must start inside the file (an unclosed url( too)
  for (const m of t.matchAll(/\burl\(\s*["']?/gi)) {
    const at = (m.index as number) + m[0].length;
    if (!inside(t.slice(at, at + 64))) return null;
  }
  return t;
}

/** svgClean's yes or no. */
export function svgSafe(text: string): boolean {
  return svgClean(text) !== null;
}

/**
 * An SVG's own size in px, as the rasteriser reads it: the root's width and height when both are plain numbers (px or
 * no unit), else its viewBox, else the default 300 by 150.
 */
export function svgSize(text: string): [number, number] {
  // the root tag only up to the next < or > (linear on any text, as in svgClean)
  const root = /<svg\b[^<>]*>/i.exec(text);
  const tag = root ? root[0] : "";
  const attr = (name: string) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, "i").exec(tag);
    const v = m ? Number(m[1]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const w = attr("width");
  const h = attr("height");
  if (w && h) return [w, h];
  const vb = /\sviewBox\s*=\s*["']\s*[-\d.eE]+[\s,]+[-\d.eE]+[\s,]+([\d.eE]+)[\s,]+([\d.eE]+)\s*["']/i.exec(tag);
  if (vb) {
    const vw = Number(vb[1]);
    const vh = Number(vb[2]);
    if (Number.isFinite(vw) && Number.isFinite(vh) && vw > 0 && vh > 0) return [vw, vh];
  }
  return [300, 150];
}

/** The long side an SVG is rasterised at before it is fitted to the logo's square (px). */
export const SVG_RASTER_PX = 256;

/**
 * The density (dpi) that rasterises an SVG at about SVG_RASTER_PX on its long side, whatever its own size: a fixed 144
 * asked for 8,182 px of Hyperliquid's BTC icon (a 4,091 unit viewBox) and tripped the 25M pixel limit. 1 to 2,400.
 */
export function svgDensity(text: string): number {
  const [w, h] = svgSize(text);
  return Math.max(1, Math.min(2400, (72 * SVG_RASTER_PX) / Math.max(w, h)));
}

// ------------------------------------------------------------------------------------------------------------------
// The backing a logo gets (Dec 16, 2026): every logo is drawn on a light disc (#EEEBE4) in the screener, the tiles and
// the bubbles; a light logo on a mostly transparent square would wash out there, so it gets a dark square (#232327)
// baked into its image instead, by the logo route (subnets) and by scripts/refresh-coin-logos.mjs (coins).

/** Rec. 709 luminance, 0 to 255. */
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const LIGHT_DISC = "#EEEBE4";
export const DARK_BACKING = "#232327";
const L_LIGHT = lum(0xee, 0xeb, 0xe4);
const L_DARK = lum(0x23, 0x23, 0x27);

/**
 * How a logo stands out on each backing, over the circle inscribed in its square (the part every view shows): coverage
 * is the mean alpha (0 to 1); onLight and onDark the mean of alpha times the luminance distance to the light disc and
 * to the dark backing. `rgba` is the image's pixels, 4 bytes each, not premultiplied.
 */
export function logoContrast(rgba: Uint8Array, w: number, h: number): { coverage: number; onLight: number; onDark: number } {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const rr = (Math.min(w, h) / 2) ** 2;
  let n = 0;
  let cov = 0;
  let cl = 0;
  let cd = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rr) continue;
      const i = (y * w + x) * 4;
      const a = rgba[i + 3] / 255;
      const l = lum(rgba[i], rgba[i + 1], rgba[i + 2]);
      n++;
      cov += a;
      cl += a * Math.abs(l - L_LIGHT);
      cd += a * Math.abs(l - L_DARK);
    }
  }
  return n ? { coverage: cov / n, onLight: cl / n, onDark: cd / n } : { coverage: 0, onLight: 0, onDark: 0 };
}

/**
 * "dark" when the logo needs the dark backing: mostly transparent (coverage under 0.75), at least twice as visible on
 * dark as on light, and faint on light (under 25). Checked on every subnet logo and website icon and on Hyperliquid's
 * coin icons (PLAN section 4): it picks the light marks (SN27, SN30, SN34, SN77, SN88; HYPE, S, XPL, WLFI, GAS and the
 * like) and leaves dark marks and logos with their own opaque tile on the light disc.
 */
export function logoBacking(rgba: Uint8Array, w: number, h: number): "dark" | "light" {
  const c = logoContrast(rgba, w, h);
  return c.coverage < 0.75 && c.onDark > 2 * c.onLight && c.onLight < 25 ? "dark" : "light";
}

/** A logo whose brightest detail, as drawn on the light disc, stays under this (0 to 255) is "dim" (logoLift). */
export const DIM_MAX = 128;
/** A dim logo's brightest detail is lifted to this. */
export const LIFT_TO = 224;

/**
 * The levels lift a dim logo needs, or null. Dim: an opaque dark mark with no light detail anywhere, so that on the
 * light disc it is all dark, and on the dark bubble core it reads as an empty dark circle (Dec 16, 2026, review:
 * Hyperliquid's FARTCOIN icon is dark grey outlines on black, GOAT dark grey on black). Measured over the circle
 * inscribed in the square, on the image as drawn on the light disc: the 99th percentile of each pixel's brightest
 * channel (so a saturated mark, a blue or purple one, is never dim) under DIM_MAX. The lift keeps black where it is
 * (lo, the 1st percentile) and stretches the rest so that the 99th percentile reaches LIFT_TO, the same factor on
 * every channel, at most 4: out = lo + (v - lo) * k. Checked on every coin file and every subnet logo of Dec 16, 2026: exactly
 * FARTCOIN (79) and GOAT (75) are dim; the next lowest is 182.
 */
export function logoLift(rgba: Uint8Array, w: number, h: number): { lo: number; k: number } | null {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const rr = (Math.min(w, h) / 2) ** 2;
  const hist = new Uint32Array(256);
  let n = 0;
  const disc = [0xee, 0xeb, 0xe4];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rr) continue;
      const i = (y * w + x) * 4;
      const a = rgba[i + 3] / 255;
      let v = 0;
      for (let c = 0; c < 3; c++) v = Math.max(v, rgba[i + c] * a + disc[c] * (1 - a));
      hist[Math.min(255, Math.round(v))]++;
      n++;
    }
  }
  if (!n) return null;
  const pct = (p: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += hist[v];
      if (seen >= p * n) return v;
    }
    return 255;
  };
  const hi = pct(0.99);
  if (hi >= DIM_MAX) return null;
  // black stays at lo; the stretch is at most 4 times (a detail thinner than 1% leaves hi at the black itself)
  const lo = pct(0.01);
  return { lo, k: Math.min(4, (LIFT_TO - lo) / Math.max(48, hi - lo)) };
}

/** Applies logoLift's levels to an RGBA image in place (alpha unchanged). */
export function applyLift(rgba: Uint8Array, lift: { lo: number; k: number }): void {
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 3; c++) rgba[i + c] = Math.max(0, Math.min(255, Math.round(lift.lo + (rgba[i + c] - lift.lo) * lift.k)));
  }
}

// ------------------------------------------------------------------------------------------------------------------
// The website icon (Dec 16, 2026, approved by Jesus): for a subnet whose on-chain logo is missing or cannot be read,
// the icon its own website (the on-chain subnet_url) names in its page's head. Only the head is read, never run.

/**
 * Hosts whose page icon is the platform's own, never a subnet's (Dec 16, 2026: SN72's website redirects to its GitHub
 * organisation, whose head names GitHub's mark): a website there, or a page that ends up there, gives no icon. With the
 * shared hosting domains (vercel.app, pages.dev and the like), where a site's default icon is the host's mark and a
 * neighbour's site sits under the same two labels. (Dec 16, 2026, review: none of the 105 websites on chain is on one.)
 */
export const PLATFORM_HOSTS = [
  "github.com", "github.io", "gitlab.com", "bitbucket.org", "x.com", "twitter.com", "discord.com", "discord.gg", "t.me", "telegram.me",
  "linktr.ee", "medium.com", "substack.com", "youtube.com", "notion.site", "notion.so", "huggingface.co", "hf.space", "google.com", "linkedin.com",
  "bittensor.com", "gitbook.io", "instagram.com", "facebook.com", "reddit.com",
  "vercel.app", "netlify.app", "pages.dev", "webflow.io", "framer.website", "framer.app", "herokuapp.com", "onrender.com", "fly.dev",
  "replit.app", "streamlit.app", "wixsite.com", "carrd.co",
] as const;

/** Second labels that are public suffixes under a two-letter country code: co.uk, com.au, or.jp and the like. */
const CC_SECOND = new Set(["co", "com", "net", "org", "ac", "gov", "edu", "or", "ne", "go"]);

/**
 * The host without "www.", and its registrable part, near enough: the last two labels ("app.desearch.ai" is
 * desearch.ai's), or three under a country code's public second label ("foo.co.uk", never all of co.uk).
 */
function siteOf(host: string): string {
  const labels = host.toLowerCase().replace(/^www\./, "").split(".");
  const n = labels.length;
  const keep = n >= 3 && labels[n - 1].length === 2 && CC_SECOND.has(labels[n - 2]) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/**
 * Whether a page at `final` may name the icon of the website at `site`: both on the same site (a redirect within it,
 * as desearch.ai to www.desearch.ai, is fine; one to another site is not) and neither on a platform's host.
 */
export function iconSiteOk(site: string, final: string): boolean {
  let a: URL;
  let b: URL;
  try {
    a = new URL(site);
    b = new URL(final);
  } catch {
    return false;
  }
  const onPlatform = (h: string) => PLATFORM_HOSTS.some((p) => h === p || h.endsWith(`.${p}`));
  const ha = a.hostname.toLowerCase();
  const hb = b.hostname.toLowerCase();
  return siteOf(ha) === siteOf(hb) && !onPlatform(ha) && !onPlatform(hb);
}

/** The page's head: up to its </head> or <body>, without comments, scripts, styles and templates. */
export function pageHead(html: string): string {
  const end = /<\/head\s*>|<body[\s>]/i.exec(html);
  return (end ? html.slice(0, end.index) : html)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, "");
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
function unescapeAttr(v: string): string {
  return v.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|quot|apos|lt|gt));/gi, (all, d, x, name) => {
    const cp = d ? Number(d) : x ? parseInt(x, 16) : -1;
    if (name) return ENTITIES[name.toLowerCase()];
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : all;
  });
}

/** A tag's attributes, names lower case, values unescaped. */
function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.replace(/^<\w+/, "").matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g)) {
    const k = m[1].toLowerCase();
    if (!(k in out)) out[k] = unescapeAttr(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

/** At most this many icon images are fetched for one website. */
export const ICON_TRIES = 2;

/**
 * The icons a page's head names, best first, at most ICON_TRIES, each resolved against the page's own (final) URL and
 * kept only when safeHttpsUrl keeps it: an apple-touch-icon first, then the largest declared size (an SVG counts as
 * 512), then the page's order. Skipped: .ico files (sharp cannot read them), data: URLs, mask icons (one colour).
 * None in the head: the site's /apple-touch-icon.png.
 */
export function iconLinks(html: string, base: string): string[] {
  const found: { url: string; apple: number; size: number; at: number }[] = [];
  const head = pageHead(html);
  let at = 0;
  // a tag only up to the next < or >: "<link\b[^>]*>" took 18 s on a 512 KB head of "<link " (Dec 16, 2026)
  for (const [tag] of head.matchAll(/<link\b[^<>]*>/gi)) {
    at++;
    const a = attrsOf(tag);
    const rel = (a.rel || "").toLowerCase().split(/\s+/);
    const apple = rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed");
    if (!apple && !rel.includes("icon")) continue;
    const href = (a.href || "").trim();
    const type = (a.type || "").toLowerCase();
    if (!href || /^data:/i.test(href) || /x-icon|vnd\.microsoft\.icon/.test(type)) continue;
    let abs: URL;
    try {
      abs = new URL(href, base);
    } catch {
      continue;
    }
    if (/\.ico$/i.test(abs.pathname)) continue;
    const url = safeHttpsUrl(abs.href);
    if (!url || found.some((f) => f.url === url)) continue;
    const sizes = [...(a.sizes || "").matchAll(/(\d{1,4})x\d{1,4}/gi)].map((m) => Number(m[1]));
    let size = sizes.length ? Math.max(...sizes) : 0;
    if (/\.svg$/i.test(abs.pathname) || type === "image/svg+xml") size = Math.max(size, 512);
    found.push({ url, apple: apple ? 1 : 0, size, at });
  }
  found.sort((x, y) => y.apple - x.apple || y.size - x.size || x.at - y.at);
  if (found.length) return found.slice(0, ICON_TRIES).map((f) => f.url);
  let fallback: string | null = null;
  try {
    fallback = safeHttpsUrl(new URL("/apple-touch-icon.png", base).href);
  } catch {
    fallback = null;
  }
  return fallback ? [fallback] : [];
}
