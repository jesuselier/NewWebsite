// The logo route's fetch (app/(swarm)/swarm/api/hub/logo/[netuid]/route.ts): one subnet's on-chain logo URL, fetched
// on the server with every SSRF guard, checked, and turned into a 64 x 64 WebP. Server only (node:https, node:dns,
// sharp); the checks themselves are pure and tested in lib/hub/bittensorIdentity.ts.
//
// Guards: https on the default port only, no IP-address hosts, and every address the host resolves to must be public
// (checked inside the connection's own DNS lookup, so a host cannot answer one address to a check and another to the
// connection); at most 3 redirects, each URL checked again; 5 s for the whole fetch; at most 1 MB, counted as it
// arrives; only PNG, JPEG, WebP or GIF (by header AND by the bytes), or SVG when sharp can rasterise it and it refers
// to nothing outside itself.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import { isPublicAddress, logoType, safeHttpsUrl, svgSafe, type LogoType } from "./bittensorIdentity.ts";

export const LOGO_TIMEOUT_MS = 5_000;
export const LOGO_MAX_BYTES = 1_048_576;
export const LOGO_REDIRECTS = 3;
export const LOGO_PX = 64;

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

/** One GET, no redirects followed: the status, the Location header and, for a 200, the body (at most 1 MB). */
function getOnce(url: string, signal: AbortSignal): Promise<{ status: number; location: string | null; type: string | null; body: Uint8Array | null }> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        lookup: publicOnlyLookup as never,
        signal,
        headers: { accept: "image/webp,image/png,image/jpeg,image/gif,image/svg+xml;q=0.8", "user-agent": "SwarmHub-logo/1.0" },
      },
      (res: IncomingMessage) => {
        const status = res.statusCode || 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        const type = typeof res.headers["content-type"] === "string" ? res.headers["content-type"] : null;
        if (status !== 200) {
          res.resume();
          resolve({ status, location, type, body: null });
          return;
        }
        const declared = Number(res.headers["content-length"]);
        if (Number.isFinite(declared) && declared > LOGO_MAX_BYTES) {
          res.destroy();
          reject(new LogoError("larger than 1 MB"));
          return;
        }
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > LOGO_MAX_BYTES) {
            res.destroy();
            reject(new LogoError("larger than 1 MB"));
            return;
          }
          parts.push(chunk);
        });
        res.on("end", () => resolve({ status, location, type, body: new Uint8Array(Buffer.concat(parts)) }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** Fetches the logo at a checked URL (following at most 3 checked redirects): its bytes and the type they agree on. */
export async function fetchLogo(url: string): Promise<{ bytes: Uint8Array; type: LogoType }> {
  const signal = AbortSignal.timeout(LOGO_TIMEOUT_MS);
  let next = safeHttpsUrl(url);
  for (let hop = 0; hop <= LOGO_REDIRECTS; hop++) {
    if (!next) throw new LogoError("not an allowed https URL");
    const res = await getOnce(next, signal);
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
    if (res.status !== 200 || !res.body) throw new LogoError(`HTTP ${res.status}`);
    const type = logoType(res.type, res.body);
    if (!type) throw new LogoError(`not an allowed image (${(res.type || "no type").slice(0, 40)})`);
    return { bytes: res.body, type };
  }
  throw new LogoError("too many redirects");
}

type SharpFn = (input: Uint8Array, options?: Record<string, unknown>) => {
  resize: (w: number, h: number, o: Record<string, unknown>) => { webp: (o: Record<string, unknown>) => { toBuffer: () => Promise<Buffer> } };
};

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
 * The image the route sends: with sharp, a 64 x 64 WebP (the logo fitted inside, transparent around it; first frame
 * of a GIF; an SVG rasterised, never passed through); without sharp, the original bytes of a PNG, JPEG, WebP or GIF,
 * and no SVG at all.
 */
export async function logoImage(bytes: Uint8Array, type: LogoType): Promise<{ body: Uint8Array; type: string }> {
  if (type === "image/svg+xml" && !svgSafe(new TextDecoder("utf-8", { fatal: false }).decode(bytes))) throw new LogoError("SVG refers to something outside itself");
  const sharp = await loadSharp();
  if (!sharp) {
    if (type === "image/svg+xml") throw new LogoError("SVG needs sharp");
    return { body: bytes, type };
  }
  const out = await sharp(bytes, { limitInputPixels: 25_000_000, animated: false, failOn: "error", ...(type === "image/svg+xml" ? { density: 144 } : {}) })
    .resize(LOGO_PX, LOGO_PX, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 82 })
    .toBuffer();
  return { body: new Uint8Array(out), type: "image/webp" };
}
