import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type JsonWebKey } from "node:crypto";

// A notification to one browser, as the Web Push standards say (Dec 28, 2026): the message sealed for that browser alone
// (RFC 8291, aes128gcm of RFC 8188) and signed with the site's own key (RFC 8292, VAPID). No package does it: this is all
// of it. Node's own cryptography; tests/hub-push.test.mjs holds it to the example in RFC 8291.

/** Where a browser takes notifications, and the two keys only it and we know. */
export type PushSub = { /** Endpoint. */ e: string; /** p256dh. */ p: string; /** auth. */ a: string };
export type PushKeys = { d: string; x: string; y: string };

/** The push services of Chrome, Firefox, Safari and Edge. The site sends a request to what a browser names here, so it names nothing else. */
const HOSTS = /^(?:fcm\.googleapis\.com|jmt\d+\.google\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]{1,40}\.notify\.windows\.com)$/;
const from64 = (s: string): Buffer => Buffer.from(s, "base64url");

export function endpointIn(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 1_000) return null;
  try {
    const u = new URL(x);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}
/** A subscription as a browser gives it (PushSubscription.toJSON()), or null when it is not one. */
export function subIn(x: unknown): PushSub | null {
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const e = endpointIn(s?.endpoint);
  const [p, a] = [s?.keys?.p256dh, s?.keys?.auth];
  if (!e || typeof p !== "string" || typeof a !== "string") return null;
  return from64(p).length === 65 && from64(p)[0] === 4 && from64(a).length === 16 ? { e, p, a } : null;
}

export function newPushKeys(): PushKeys {
  const { d, x, y } = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }) as Required<Pick<JsonWebKey, "d" | "x" | "y">>;
  return { d, x, y };
}
/** The public half, as a browser asks for it when it subscribes. */
export const publicKeyOf = (k: PushKeys): string => Buffer.concat([Buffer.from([4]), from64(k.x), from64(k.y)]).toString("base64url");

const hkdf = (key: Buffer, salt: Buffer, info: Buffer, size: number): Buffer => Buffer.from(hkdfSync("sha256", key, salt, info, size));
/** The message for one browser. `own`: the example's salt and key, for the test alone; a real one is new every time. */
export function sealed(text: string, sub: PushSub, own?: { salt: Buffer; key: Buffer }): Buffer {
  const theirs = from64(sub.p);
  const ecdh = createECDH("prime256v1");
  if (own) ecdh.setPrivateKey(own.key);
  else ecdh.generateKeys();
  const ours = ecdh.getPublicKey();
  const salt = own?.salt ?? randomBytes(16);
  const secret = hkdf(ecdh.computeSecret(theirs), from64(sub.a), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]), 32);
  const cipher = createCipheriv("aes-128-gcm", hkdf(secret, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(secret, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const head = Buffer.concat([salt, Buffer.from([0, 0, 16, 0, ours.length]), ours]);
  return Buffer.concat([head, cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
}

/** Who sends it: the site, signed, for this push service only, good for 12 hours. */
export function signedBy(k: PushKeys, endpoint: string, site: string, nowS: number): string {
  const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: nowS + 43_200, sub: site })}`;
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", ...k }, format: "jwk" });
  return `vapid t=${text}.${sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${publicKeyOf(k)}`;
}

/** "gone": that browser takes no more of them, so it can be forgotten. */
export async function sendPush(sub: PushSub, text: string, k: PushKeys, site: string, ask: typeof fetch = fetch): Promise<"sent" | "gone" | "failed"> {
  try {
    const res = await ask(sub.e, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: "14400", Urgency: "normal", Authorization: signedBy(k, sub.e, site, Math.floor(Date.now() / 1000)) },
      body: new Uint8Array(sealed(text, sub)),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    return res.ok ? "sent" : res.status === 404 || res.status === 410 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
