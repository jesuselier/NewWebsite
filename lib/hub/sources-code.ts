import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { readFeed, type CodeSeen } from "./codeFeed";
import { putReady, sureReady, takeReady } from "./ready";

// When each subnet's code was last worked on (Dec 28, 2026; codeFeed.ts). GitHub is asked by the clock's tick only
// (api/hub/whales/tick), twice a day for each project, a few at a time; a page reads what the tick put in the store and
// never waits for GitHub, or makes a request to it.

const FEED = (repo: string) => `https://github.com/${repo}/commits.atom`;
const FRESH_MS = 12 * 3_600_000;
/** After a round that mostly failed: not again at the next tick. */
const RETRY_MS = 2 * 3_600_000;
const AT_ONCE = 8;
const BUDGET_MS = 6_000;
const MAX_CHARS = 600_000;

export type CodeBook = Record<string, CodeSeen>;

async function readOne(repo: string): Promise<CodeSeen | null> {
  const res = await fetch(FEED(repo), { signal: AbortSignal.timeout(BUDGET_MS), headers: { accept: "application/atom+xml" } });
  // a project that moved is followed to its new address, never off GitHub
  if (!res.ok || new URL(res.url || FEED(repo)).hostname !== "github.com") throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  return xml.length > MAX_CHARS ? null : readFeed(xml, Date.now());
}

/** The feeds read again when they are due; how many answered (0: not due). One that does not answer keeps what was known. */
export async function codeTick(repos: readonly string[], until: number): Promise<number> {
  const [was] = await sureReady(["code"]);
  if (!repos.length || (was && Date.now() - was.at < FRESH_MS)) return 0;
  const book = (was ? JSON.parse(was.body) : {}) as CodeBook;
  const next: CodeBook = {};
  const due = [...new Set(repos)];
  let good = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let repo = due.shift(); repo !== undefined; repo = due.shift()) {
        const seen = Date.now() < until ? await readOne(repo).catch(() => undefined) : undefined;
        if (seen !== undefined) good++;
        const keep = seen ?? book[repo];
        if (keep) next[repo] = keep;
      }
    }),
  );
  const most = good * 2 >= new Set(repos).size;
  if (!most) console.warn(`[hub] code: ${good} of ${new Set(repos).size} feeds answered`);
  await putReady([{ name: "code", at: Date.now() - (most ? 0 : FRESH_MS - RETRY_MS), body: JSON.stringify(next) }]);
  return good;
}

const bookCached = cached(
  async (): Promise<CodeBook> => {
    const [ready] = await takeReady(["code"]);
    if (!ready) throw new Error("code: nothing read yet");
    return JSON.parse(ready.body) as CodeBook;
  },
  ["hub-code-v1"],
  { revalidate: 3600, tags: ["hub-code"] },
);

/** Every project's newest change; empty until the first round. */
export const getCode = cache(async (): Promise<CodeBook> => bookCached().catch(() => ({})));
