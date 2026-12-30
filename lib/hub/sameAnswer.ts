import "server-only";
import { createHash } from "node:crypto";

// What a tile asks for every few seconds (api/hub/news, api/hub/signals) is nearly always what it has: then the answer is
// 204 and nothing with it. The browser says which one it has by the mark that came with it.
export const HAVE = "X-Have";
const MARK = "X-Mark";

export function answerOnce(request: Request, data: unknown, headers: Record<string, string>): Response {
  const body = JSON.stringify(data);
  const mark = createHash("sha256").update(body).digest("base64url").slice(0, 16);
  if (request.headers.get(HAVE) === mark) return new Response(null, { status: 204, headers: { ...headers, [MARK]: mark } });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json", [MARK]: mark } });
}
