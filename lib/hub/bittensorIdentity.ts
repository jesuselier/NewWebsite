// Subnet identities (SubtensorModule.SubnetIdentitiesV3, set by each subnet's owner) for the screener: the logo URL and
// the links, checked here, and the checks the logo route (app/(swarm)/swarm/api/hub/logo/[netuid]) applies before and
// after it fetches a logo. Pure: type-only imports, plus the hub's own pure chain-text helper by its .ts path.
//
// Everything in an identity is untrusted text. A URL is kept only when it is https on the default port, has no user
// name or password, names a host (never an IP address) and is at most 512 characters; anything else is dropped (the
// subnet gets the monogram and no link). The logo route fetches ONLY the URL kept here for the netuid it is asked for.
import { chainText } from "./bittensor.ts";
import type { RawIdentity } from "./bittensorReader";

export const URL_MAX = 512;

/** Per netuid: the logo URL, the website and the GitHub link, each only when it passed the checks. */
export type SubnetIdentity = { logo?: string; web?: string; gh?: string };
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

/** The identity fields as text (they are byte lists on chain). */
function field(f: Record<string, unknown>, name: string): string {
  return chainText(f[name]);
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
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return "image/svg+xml";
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

/**
 * An SVG we may rasterise: no DOCTYPE or entities, and every href or url() points inside the document (#id) or at an
 * inline image (data:image/...), so the rasteriser never loads anything else.
 */
export function svgSafe(text: string): boolean {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return false;
  const refs = [
    ...[...text.matchAll(/\bhref\s*=\s*(["'])([\s\S]*?)\1/gi)].map((m) => m[2]),
    ...[...text.matchAll(/\burl\(\s*(["']?)([^"')]*)\1\s*\)/gi)].map((m) => m[2]),
  ];
  if (/@import/i.test(text)) return false;
  return refs.every((r) => {
    const v = r.trim().toLowerCase();
    return v.startsWith("#") || v.startsWith("data:image/");
  });
}
