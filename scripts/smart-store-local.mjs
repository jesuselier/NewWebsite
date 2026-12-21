// The quiz's store on this machine: a real Redis behind the same REST calls Upstash answers (POST /pipeline, a list of
// commands; [{ result }] or [{ error }]). For playing the quiz locally; nothing on the site uses it.
// Usage: redis-server --port 6390 --save "" & node scripts/smart-store-local.mjs [port 6391] [redis port 6390]
//        KV_REST_API_URL=http://localhost:6391 KV_REST_API_TOKEN=local npx next start
import { createServer } from "node:http";
import { connect } from "node:net";

export function redis(port) {
  const sock = connect(port, "127.0.0.1");
  const waiting = [];
  let buf = Buffer.alloc(0);
  const line = (at) => {
    const end = buf.indexOf("\r\n", at);
    return end < 0 ? null : [buf.toString("utf8", at, end), end + 2];
  };
  const parse = (at) => {
    const l = line(at);
    if (!l) return null;
    const [text, next] = l;
    const kind = text[0];
    const rest = text.slice(1);
    if (kind === "+") return [{ result: rest }, next];
    if (kind === "-") return [{ error: rest }, next];
    if (kind === ":") return [{ result: Number(rest) }, next];
    const n = Number(rest);
    if (n < 0) return [{ result: null }, next];
    if (kind === "$") return buf.length < next + n + 2 ? null : [{ result: buf.toString("utf8", next, next + n) }, next + n + 2];
    const list = [];
    let pos = next;
    for (let i = 0; i < n; i++) {
      const got = parse(pos);
      if (!got) return null;
      list.push(got[0].result ?? null);
      pos = got[1];
    }
    return [{ result: list }, pos];
  };
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (let got; waiting.length && (got = parse(0)); ) {
      buf = buf.subarray(got[1]);
      waiting.shift()(got[0]);
    }
  });
  return {
    send: (command) =>
      new Promise((done) => {
        waiting.push(done);
        sock.write(`*${command.length}\r\n${command.map((c) => `$${Buffer.byteLength(String(c))}\r\n${c}\r\n`).join("")}`);
      }),
    end: () => sock.destroy(),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const db = redis(Number(process.argv[3] || 6390));
  let commands = 0;
  createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    if (req.url === "/count") return res.end(String(commands));
    const list = JSON.parse(body);
    commands += list.length;
    const out = await Promise.all(list.map((c) => db.send(c)));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(out));
  }).listen(Number(process.argv[2] || 6391), "127.0.0.1");
}
