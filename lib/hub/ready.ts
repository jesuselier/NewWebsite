import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { storeOpen, storeRun } from "./store";

// Answers ready to hand out (Jesus, Dec 28, 2026: "Terminal takes too long to load" / "When I clicked on reax in all
// subnets it took forever to load"). A server that just woke up knows nothing, and asking the chain takes 2 to 25 seconds;
// here is the last answer any server made, which takes a twentieth of one. Whoever makes a newer one puts it here:
// api/hub/whales/tick by the clock, and a server that handed out an old one, after it answered.

export type Ready = { /** When it was made, ms. */ at: number; body: string };
const KEEP_S = 2 * 86_400;

/** The ready answers under these names, in order; null: none, or the store did not answer. */
export async function takeReady(names: readonly string[]): Promise<(Ready | null)[]> {
  const none = names.map(() => null);
  if (!storeOpen || !names.length) return none;
  try {
    // one command for all of them: the store counts each
    const [got] = (await storeRun([["MGET", ...names.map((n) => `ready:${n}`)]])) as [unknown[]];
    return got.map((raw) => {
      if (typeof raw !== "string") return null;
      const cut = raw.indexOf(" ");
      const at = Number(raw.slice(0, cut));
      return at > 0 ? { at, body: gunzipSync(Buffer.from(raw.slice(cut + 1), "base64")).toString("utf8") } : null;
    });
  } catch (e) {
    console.warn(`[hub] ready: ${(e as Error)?.message}`);
    return none;
  }
}

/** Puts answers there for the next one who asks. Never throws: without them a page is slower, not wrong. */
export async function putReady(rows: readonly (Ready & { name: string })[], keep = KEEP_S): Promise<void> {
  if (!storeOpen || !rows.length) return;
  try {
    await storeRun(rows.map((r) => ["SET", `ready:${r.name}`, `${r.at} ${gzipSync(r.body).toString("base64")}`, "EX", keep]));
  } catch (e) {
    console.warn(`[hub] ready: ${(e as Error)?.message}`);
  }
}
