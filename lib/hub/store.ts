import "server-only";

// The site's small Redis (Upstash, free plan: 500,000 commands a month), which Vercel's Storage page added to the project
// for the quiz (Dec 21 to 30, 2026). It sets KV_REST_API_URL and KV_REST_API_TOKEN. What is kept in it: what Discord was
// told (whaleAlerts.ts), and answers ready to hand out (ready.ts).
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
/** Previews and the live site may share one store: what they keep does not meet. "smart" is the quiz's name; the quiz is gone, but everything kept since is under it, so it stays. */
const PREFIX = `smart:${process.env.VERCEL_ENV || "local"}:`;

export const storeOpen = !!url && !!token;

const KEYS_ONLY = new Set(["MGET", "DEL"]);
const named = (c: (string | number)[]) => [c[0], ...c.slice(1).map((v, i) => (i === 0 || KEYS_ONLY.has(String(c[0])) || (c[0] === "MSET" && i % 2 === 0) ? PREFIX + v : v))];

export type StoreRun = (commands: (string | number)[][]) => Promise<unknown[]>;
/** Commands in one request, their answers in order; throws when the store refuses one or does not answer in 3 s. */
export const storeRun: StoreRun = async (commands) => {
  const res = await fetch(`${url!.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map(named)),
    signal: AbortSignal.timeout(3000),
  });
  const out = (await res.json().catch(() => null)) as { result?: unknown; error?: string }[] | { error?: string } | null;
  if (!res.ok || !Array.isArray(out)) throw new Error(`store ${res.status}: ${(out as { error?: string } | null)?.error ?? "no answer"}`.slice(0, 200));
  const bad = out.find((r) => r.error);
  if (bad) throw new Error(`store: ${bad.error}`.slice(0, 200));
  return out.map((r) => r.result);
};
