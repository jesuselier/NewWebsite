import { createHash } from "node:crypto";

// The newsletter's sign-up (Jesus, Dec 28, 2026: "It's mailchimp"): one email address in, Mailchimp asked to send the
// "is this you?" mail, and nothing kept here. The key and the list are the server's settings; without them the box is not
// on the site at all. Pure but for the `ask` it is given.

export type NewsSettings = { key: string; list: string; /** The part of Mailchimp the account lives on: the end of its key. */ dc: string };

export function newsSettings(env: Record<string, string | undefined>): NewsSettings | null {
  const key = env.MAILCHIMP_API_KEY?.trim() ?? "";
  const list = env.MAILCHIMP_LIST_ID?.trim() ?? "";
  const dc = /^[0-9a-f]{32}-(us[0-9]{1,3})$/i.exec(key)?.[1].toLowerCase();
  return dc && /^[0-9a-z]{6,20}$/i.test(list) ? { key, list, dc } : null;
}

/** An address a mail can be sent to, small letters, or null. Mailchimp has the last word. */
export function mailOf(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return s.length <= 254 && /^[^\s@<>"(),:;\\[\]]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(s) ? s : null;
}

type Ask = (url: string, init: RequestInit) => Promise<Response>;
export type NewsAnswer = "sent" | "bad" | "down";

/**
 * Asks for the confirmation mail. Somebody who is on the list already is left as they are and hears the same answer, so
 * the box tells nobody who is on it; somebody who had left gets the mail again, and is back only by pressing its button.
 */
export async function signUp(ask: Ask, s: NewsSettings, email: string): Promise<NewsAnswer> {
  const base = `https://${s.dc}.api.mailchimp.com/3.0/lists/${s.list}/members`;
  const call = (path: string, method: string, body?: unknown) =>
    ask(`${base}${path}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`swarm:${s.key}`).toString("base64")}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
  const res = await call("?skip_merge_validation=true", "POST", { email_address: email, status: "pending", tags: ["joinswarm.ai"] });
  if (res.ok) return "sent";
  const said = ((await res.json().catch(() => null)) as { title?: unknown } | null)?.title;
  if (res.status === 400 && said === "Member Exists") {
    const one = `/${createHash("md5").update(email).digest("hex")}`;
    const who = (await (await call(`${one}?fields=status`, "GET")).json().catch(() => null)) as { status?: unknown } | null;
    if (who?.status !== "unsubscribed" && who?.status !== "archived") return "sent";
    return (await call(`${one}?skip_merge_validation=true`, "PATCH", { status: "pending" })).ok ? "sent" : "down";
  }
  // an address Mailchimp will not take, or one that has asked it for no more mail
  return res.status === 400 ? "bad" : "down";
}
