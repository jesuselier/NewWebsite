// Swarm members only (Jesus, Dec 28, 2026: "How can we get the website by our whop subscription? Gate"): who is signed in.
// A signed cookie, no database: the member's Whop user id and when Whop last said they are a member. Everything here is
// signed with a key made from the server's own Whop API key, so there is no extra secret to set and nothing to guess.
// Pure but for node:crypto. The rules for asking Whop again are recheckDue and stillGood below; proxy.ts applies them.
import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";

/** The session: no script can read it, sent over HTTPS only, to this host only (the __Host- prefix). proxy.ts names it again in its matcher, which must be a plain string. */
export const MEMBER_COOKIE = "__Host-swarm-member";
/** The sign-in on its way to Whop and back, 10 minutes. */
export const FLOW_COOKIE = "__Host-swarm-signin";
/** Says only "signed in", for the page's look (locks and Join Swarm buttons go). It opens nothing: MEMBER_COOKIE does. */
export const SHOWN_COOKIE = "swarm_in";

export const DAY_S = 86_400;
/** Whop is asked again once its last answer is this old. */
export const RECHECK_S = DAY_S;
/** When Whop does not answer, the last yes still counts until it is this old. */
export const GRACE_S = 4 * DAY_S;
/** No second try at Whop within this after one that failed. */
export const RETRY_S = 600;
/** A visitor who stays away this long signs in again. */
export const STAY_S = 60 * DAY_S;
export const FLOW_S = 600;

/** `u` the Whop user id, `c` when Whop last said yes, `r` the last time it did not answer (all in seconds). */
export type Session = { u: string; c: number; r?: number };
/** A sign-in on its way: Whop's state, the PKCE verifier, the nonce, the page to come back to, and when it runs out. `a`: nobody pressed the button, proxy.ts sent them. */
export type Flow = { s: string; v: string; n: string; t: string; x: number; a?: 1 };

type Env = Record<string, string | undefined>;

/** The API key in a setting pasted with more than the key: quotes, "Bearer", or Whop's whole "WHOP_API_KEY=..." line. */
export function whopKeyIn(value: string | undefined): string {
  const v = value?.trim() ?? "";
  return /apik_[^\s"'`,;]+/.exec(v)?.[0] ?? v.replace(/^(?:export\s+)?WHOP_API_KEY\s*=\s*/, "").replace(/^Bearer\s+/i, "").replace(/^["'`]|["'`]$/g, "").trim();
}

/**
 * The products on Swarm's own Whop whose members get in, whatever else WHOP_PRODUCT_IDS names: Early Bird Special, Swarm
 * Monthly, and the early bird sold there by the group's second trader. That one was not in the setting, and its members
 * read "That Whop account isn't in Swarm" while Discord let them in (Jesus, Dec 30, 2026: it "should be included there").
 * The ids are in the public pages at whop.com/swarmai. A new product goes here, or in the setting alone.
 */
export const SWARM_PRODUCTS = ["prod_6cmBjMSAZ0Kv3", "prod_dOFRwWQSb3gtf", "prod_AbLFnAQGwecN4"] as const;

/** The Whop settings, or null while they are not all set (the gate then stays shut). `clientSecret` is null for an app Whop holds as "Public": the sign-in then rests on PKCE alone, as in Whop's own guide. */
export type WhopSettings = { clientId: string; clientSecret: string | null; apiKey: string; products: string[] };
export function whopSettings(env: Env): WhopSettings | null {
  const clientId = env.WHOP_CLIENT_ID?.trim();
  const clientSecret = env.WHOP_CLIENT_SECRET?.trim() || null;
  const apiKey = whopKeyIn(env.WHOP_API_KEY);
  const products = (env.WHOP_PRODUCT_IDS ?? "").split(/[\s,]+/).filter((p) => /^prod_[A-Za-z0-9]+$/.test(p));
  return clientId && apiKey && products.length ? { clientId, clientSecret, apiKey, products: [...new Set([...products, ...SWARM_PRODUCTS])] } : null;
}

/** A Vercel preview without the Whop settings opens the member view with one click, so the pages can be looked at. Never in production. */
export const previewSwitch = (env: Env): boolean => env.VERCEL_ENV === "preview" && whopSettings(env) === null;

/** The signing key, or null when there is nothing to sign with (then nobody is a member). */
export function memberKey(env: Env): Buffer | null {
  const set = whopSettings(env);
  if (set) return createHmac("sha256", set.apiKey).update("swarm member key v1").digest();
  return previewSwitch(env) ? createHash("sha256").update("swarm preview, opens nothing in production").digest() : null;
}

const mac = (key: Buffer, use: string, body: string) => createHmac("sha256", key).update(`${use}\n${body}`).digest("base64url");

function seal(key: Buffer, use: string, value: unknown): string {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${body}.${mac(key, use, body)}`;
}

function unseal(key: Buffer, use: string, token: string | undefined): unknown {
  if (!token || token.length > 2048) return null;
  const dot = token.indexOf(".");
  if (dot < 1) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const want = Buffer.from(mac(key, use, body));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export const sealSession = (key: Buffer, s: Session): string => seal(key, "session", s);

/** The session in a cookie, or null: not signed by us, not whole, from the future, or too old to keep. */
export function readSession(key: Buffer | null, token: string | undefined, nowS: number): Session | null {
  if (!key) return null;
  const s = unseal(key, "session", token) as Partial<Session> | null;
  if (!s || typeof s.u !== "string" || !/^(?:user_[A-Za-z0-9]+|preview)$/.test(s.u) || !Number.isInteger(s.c)) return null;
  if (s.c! > nowS + 300 || nowS - s.c! > STAY_S) return null;
  return { u: s.u, c: s.c!, ...(Number.isInteger(s.r) ? { r: s.r } : {}) };
}

/** Whop's last yes is a day old, and it was not asked in vain a moment ago. */
export const recheckDue = (s: Session, nowS: number): boolean => s.u !== "preview" && nowS - s.c > RECHECK_S && !(s.r !== undefined && nowS - s.r < RETRY_S && nowS >= s.r);
/** Whop said yes within the day: nothing that goes wrong now takes it back. */
export const fresh = (s: Session | null, nowS: number): boolean => s !== null && nowS - s.c <= RECHECK_S;
/** Without an answer from Whop: the last yes still counts for a few days. */
export const stillGood = (s: Session, nowS: number): boolean => s.u === "preview" || nowS - s.c <= GRACE_S;

export const sealFlow = (key: Buffer, f: Flow): string => seal(key, "signin", f);

export function readFlow(key: Buffer | null, token: string | undefined, nowS: number): Flow | null {
  if (!key) return null;
  const f = unseal(key, "signin", token) as Partial<Flow> | null;
  if (!f || typeof f.s !== "string" || typeof f.v !== "string" || typeof f.n !== "string" || typeof f.t !== "string" || typeof f.x !== "number") return null;
  return f.x >= nowS ? (f as Flow) : null;
}

export const newFlow = (to: string, nowS: number, again = false): Flow => ({ ...(again && { a: 1 }), s: randomBytes(24).toString("base64url"), v: randomBytes(48).toString("base64url"), n: randomBytes(16).toString("base64url"), t: to, x: nowS + FLOW_S });

/** PKCE's S256 challenge for a verifier. */
export const challengeOf = (verifier: string): string => createHash("sha256").update(verifier).digest("base64url");

/** Two short strings, compared without telling how much of them matched. */
export function same(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

/**
 * The secret part of the member pages' own address (app/(swarm)/swarm/m/[pass]), new with every deployment. Only proxy.ts
 * sends a request there, and it answers 404 to anyone who asks for that address themselves.
 */
export function pagesPass(env: Env): string | null {
  const key = memberKey(env);
  return key && mac(key, "pages", env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 32);
}

const COOKIE = { path: "/", secure: true, sameSite: "lax" } as const;
/** The cookies of a signed-in member, for a response's cookies.set(). */
export const memberCookies = (key: Buffer, s: Session) => [
  { name: MEMBER_COOKIE, value: sealSession(key, s), httpOnly: true, maxAge: STAY_S, ...COOKIE },
  { name: SHOWN_COOKIE, value: "1", httpOnly: false, maxAge: STAY_S, ...COOKIE },
];
export const flowCookie = (key: Buffer, f: Flow) => ({ name: FLOW_COOKIE, value: sealFlow(key, f), httpOnly: true, maxAge: FLOW_S, ...COOKIE });
/** Signs out: every cookie of ours, gone. */
export const goneCookies = () => [
  { name: MEMBER_COOKIE, value: "", httpOnly: true, maxAge: 0, ...COOKIE },
  { name: SHOWN_COOKIE, value: "", httpOnly: false, maxAge: 0, ...COOKIE },
];
export const goneFlow = () => ({ name: FLOW_COOKIE, value: "", httpOnly: true, maxAge: 0, ...COOKIE });
