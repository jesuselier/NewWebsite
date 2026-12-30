// Swarm members only (Dec 28, 2026): the questions this site asks Whop, on the server only. Whop's own docs:
// docs.whop.com/developer/guides/oauth ("Sign in with Whop") and docs.whop.com/api-reference/users/check-user-access.
// Nothing but the member's Whop user id is kept: not their name, their email or any token. Their username is asked for
// when they open Affiliate (Dec 30, 2026), shown to them in their own link, and kept nowhere.

export const WHOP_API = "https://api.whop.com";
const VERSION = "2026-12-23";

type Fetch = typeof fetch;

/** The address of Whop's own sign-in page for one sign-in. */
export function authorizeUrl(p: { clientId: string; redirectUri: string; state: string; nonce: string; challenge: string }): string {
  const u = new URL("/oauth/authorize", WHOP_API);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    scope: "openid",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

const opts = (ms: number): RequestInit => ({ cache: "no-store", redirect: "error", signal: AbortSignal.timeout(ms) });

/** The Whop user id behind a finished sign-in, and the token to ask Whop about them with (memberNow); it is kept nowhere. Throws when Whop refuses the code, does not answer, or answers for another sign-in. */
export async function whoSignedIn(
  p: { clientId: string; clientSecret: string | null; redirectUri: string; code: string; verifier: string; nonce: string },
  get: Fetch = fetch,
): Promise<{ user: string; token: string }> {
  const res = await get(`${WHOP_API}/oauth/token`, {
    ...opts(8_000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri, client_id: p.clientId, ...(p.clientSecret && { client_secret: p.clientSecret }), code_verifier: p.verifier }),
  });
  if (!res.ok) throw new Error(`whop token: ${res.status} ${await reason(res)}`);
  const token = (await res.json()) as { access_token?: unknown; id_token?: unknown };
  if (typeof token.access_token !== "string") throw new Error("whop token: no access token");
  if (typeof token.id_token === "string" && nonceOf(token.id_token) !== p.nonce) throw new Error("whop token: another sign-in's answer");
  const me = await get(`${WHOP_API}/oauth/userinfo`, { ...opts(8_000), headers: { Authorization: `Bearer ${token.access_token}` } });
  if (!me.ok) throw new Error(`whop userinfo: ${me.status}`);
  const { sub } = (await me.json()) as { sub?: unknown };
  if (typeof sub !== "string" || !/^user_[A-Za-z0-9]+$/.test(sub)) throw new Error("whop userinfo: no user id");
  return { user: sub, token: token.access_token };
}

/** Whop's own error word ("invalid_client"), never a whole answer: it goes to the log. With it, the one permission its description can name. */
async function reason(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: unknown; error_description?: unknown } | null;
  const word = typeof j?.error === "string" && /^[a-z_]{1,40}$/.test(j.error) ? j.error : "";
  return typeof j?.error_description === "string" && j.error_description.includes("oauth:token_exchange") ? `${word} oauth:token_exchange` : word;
}

/**
 * What the locked page shows for a sign-in Whop did not finish (Dec 28, 2026: its log is out of our reach, a screenshot
 * is not): 1, the app lacks oauth:token_exchange (its Permissions tab); 2, WHOP_CLIENT_SECRET is not the app's; 3,
 * WHOP_API_KEY is not a key of the account; 4, that key lacks a permission; 5, anything else, mostly Whop not answering.
 */
export function errorNumber(what: unknown): 1 | 2 | 3 | 4 | 5 {
  if (what === "key") return 3;
  if (what === "scope") return 4;
  const m = what instanceof Error ? what.message : "";
  return m.includes("oauth:token_exchange") ? 1 : m.includes("invalid_client") ? 2 : 5;
}

/** The nonce inside an id token. Its signature is not checked: it came straight from Whop over HTTPS, never through the browser. */
function nonceOf(idToken: string): string | null {
  try {
    const n = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")).nonce;
    return typeof n === "string" ? n : null;
  } catch {
    return null;
  }
}

/** "down": no answer to go by, which is never taken for a no; "key" and "scope" are the same, when Whop refused our API key (401) or what it may read (403). */
export type Access = "yes" | "no" | "down" | "key" | "scope";

/** Is this person a member now? Yes with any one of the products; Whop follows renewals, cancellations and refunds itself. */
export async function hasAccess(user: string, products: readonly string[], apiKey: string, get: Fetch = fetch, ms = 6_000): Promise<Access> {
  const one = async (product: string): Promise<Access> => {
    try {
      const res = await get(`${WHOP_API}/api/v1/users/${encodeURIComponent(user)}/access/${encodeURIComponent(product)}`, {
        ...opts(ms),
        headers: { Authorization: `Bearer ${apiKey}`, "Api-Version-Date": VERSION },
      });
      if (!res.ok) {
        console.error(`[member] whop access ${product}: ${res.status}`);
        return res.status === 401 ? "key" : res.status === 403 ? "scope" : "down";
      }
      const j = (await res.json()) as { has_access?: unknown };
      return j.has_access === true ? "yes" : j.has_access === false ? "no" : "down";
    } catch (error) {
      console.error(`[member] whop access ${product}: ${(error as Error)?.message}`);
      return "down";
    }
  };
  const all = await Promise.all(products.map(one));
  if (all.includes("yes")) return "yes";
  return all.length && all.every((a) => a === "no") ? "no" : (all.find((a) => a === "key" || a === "scope") ?? "down");
}

/**
 * At a sign-in: Whop answers this question for the member's own token too, so a refused API key keeps nobody out. A yes
 * to either is a yes. Otherwise our key's answer stands, and the member's own where our key got none.
 */
export async function memberNow(p: { user: string; token: string; products: readonly string[]; apiKey: string }, get: Fetch = fetch): Promise<Access> {
  const own = await hasAccess(p.user, p.products, p.token, get);
  if (own === "yes") return "yes";
  const ours = await hasAccess(p.user, p.products, p.apiKey, get);
  return ours === "yes" || ours === "no" ? ours : own === "no" ? "no" : ours;
}

/** A member's Whop username (docs.whop.com/api-reference/users/retrieve-user), or null when Whop does not say. */
export async function usernameOf(user: string, apiKey: string, get: Fetch = fetch): Promise<string | null> {
  try {
    const res = await get(`${WHOP_API}/api/v1/users/${encodeURIComponent(user)}`, { ...opts(6_000), headers: { Authorization: `Bearer ${apiKey}`, "Api-Version-Date": VERSION } });
    if (!res.ok) {
      console.error(`[member] whop user: ${res.status}`);
      return null;
    }
    const { username } = (await res.json()) as { username?: unknown };
    return typeof username === "string" ? username : null;
  } catch (error) {
    console.error(`[member] whop user: ${(error as Error)?.message}`);
    return null;
  }
}

/** One page of memberships, as our key may read them (docs.whop.com/api-reference/memberships/list-memberships). */
async function membershipsAt(query: string, apiKey: string, get: Fetch): Promise<{ status: number; rows: { external_accounts?: unknown }[] }> {
  const res = await get(`${WHOP_API}/api/v1/memberships?${query}`, { ...opts(6_000), headers: { Authorization: `Bearer ${apiKey}`, "Api-Version-Date": VERSION } });
  const rows = res.ok ? ((await res.json()) as { data?: unknown }).data : null;
  return { status: res.status, rows: Array.isArray(rows) ? rows : [] };
}

/**
 * Is a Discord account connected to this member's Whop? Whop gives the Swarm role only then.
 * Only yes or no is taken from the answer; null: Whop does not say, which is never taken for a no.
 */
export async function discordLinked(user: string, apiKey: string, get: Fetch = fetch): Promise<boolean | null> {
  try {
    const { status, rows } = await membershipsAt(`user_id=${encodeURIComponent(user)}`, apiKey, get);
    if (status !== 200) console.error(`[member] whop memberships: ${status}`);
    const lists = rows.map((r) => r.external_accounts);
    if (lists.some((l) => Array.isArray(l) && l.some((x) => (x as { platform?: unknown } | null)?.platform === "discord"))) return true;
    return lists.length && lists.every(Array.isArray) ? false : null;
  } catch (error) {
    console.error(`[member] whop memberships: ${(error as Error)?.message}`);
    return null;
  }
}
/** May our key read that at all? In a word; nothing of whoever's membership is on top leaves here. */
export async function discordReads(apiKey: string, get: Fetch = fetch): Promise<"ok" | "no permission" | "no answer"> {
  try {
    const { status, rows } = await membershipsAt("first=1", apiKey, get);
    return status === 200 ? (rows.some((r) => Array.isArray(r.external_accounts)) ? "ok" : "no permission") : status === 401 || status === 403 ? "no permission" : "no answer";
  } catch {
    return "no answer";
  }
}

/** Does Whop take our API key? Asked about a user there is none of, so the answer holds nobody's data. */
export async function keyWorks(product: string, apiKey: string, get: Fetch = fetch): Promise<"ok" | "refused" | "no permission" | "no answer"> {
  try {
    const res = await get(`${WHOP_API}/api/v1/users/user_0000000000000/access/${encodeURIComponent(product)}`, { ...opts(6_000), headers: { Authorization: `Bearer ${apiKey}`, "Api-Version-Date": VERSION } });
    return res.status === 401 ? "refused" : res.status === 403 ? "no permission" : res.status >= 500 || res.status === 429 ? "no answer" : "ok";
  } catch {
    return "no answer";
  }
}
/** What was pasted as the API key, by its first letters only: enough to say "that is the wrong one", never the key. */
export function keyKind(key: string): "api key" | "hidden key" | "client id" | "product id" | "account id" | "webhook secret" | "something else" {
  if (/[*\u2022\u2026]|x{8}/i.test(key)) return "hidden key";
  if (key.startsWith("apik_")) return "api key";
  if (key.startsWith("app_")) return "client id";
  if (key.startsWith("prod_")) return "product id";
  if (key.startsWith("biz_")) return "account id";
  return /^(?:whsec|ws)_/.test(key) ? "webhook secret" : "something else";
}
