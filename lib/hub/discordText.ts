// The text of a Bittensor announcement (lib/hub/discord.ts) as plain data: a safe subset of Discord's markdown parsed
// into blocks of inline nodes, which the panel renders as React elements (DiscordText.tsx), never as HTML. What is kept:
// paragraphs and line breaks, **bold**, *italic* and _italic_, __underline__, ~~strike~~, `code` and fenced code, "- " and
// "* " bullet lines, "> " quotes, # headings as bold lines, and http(s) links only (bare, <in brackets> or masked
// [text](url) with an http(s) url). Mentions become plain text: <@id> is "@" and the user's global name (else username, else
// "@someone"), roles "@role", channels "#name" when the message names them (else "#channel"), custom emoji ":name:",
// Discord timestamps the hub's UTC date; @everyone and @here stay as written. Anything else (raw HTML, a script tag, a
// javascript: link) stays text, which React escapes. En and em dashes in the text become words or commas
// (normalizeDashes) so the page keeps its no-dash rule; nothing else in the wording changes.
// Pure: no run-time imports but other pure hub modules (the tests load it with Node's type stripping).
import { utcClock, utcDay } from "./format.ts";

export type Inline =
  | { t: "text"; v: string }
  | { t: "b" | "i" | "u" | "s"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "a"; href: string; c: Inline[] };

/** A paragraph ("\n" inside its text is a line break), a heading line, a bullet list, a quote or a code block. */
export type Block =
  | { t: "p"; c: Inline[] }
  | { t: "h"; c: Inline[] }
  | { t: "ul"; items: Inline[][] }
  | { t: "quote"; c: Inline[] }
  | { t: "pre"; v: string };

/** The names a message's mentions take: a user's (global name, else username) and a channel's, or null when unknown. */
export type Names = { user(id: string): string | null; channel(id: string): string | null };

export const NO_NAMES: Names = { user: () => null, channel: () => null };

const DASH = /[ \t]*[\u2013\u2014\u2015][ \t]*/g;
const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";

/**
 * En and em dashes out of quoted text, wording kept: an en dash between digits reads " to " ("10\u201320" is "10 to
 * 20"), an em dash between words ", ", and any other en or em dash (or horizontal bar) ", " too, except that one
 * starting or ending a line is left out, one before closing punctuation is left out and one after a comma or colon
 * leaves a space. Hyphens and minus signs are not touched.
 */
export function normalizeDashes(s: string): string {
  if (!/[\u2013\u2014\u2015]/.test(s)) return s;
  return s.replace(DASH, (m: string, at: number, all: string) => {
    const dash = m.trim();
    const before = all[at - 1];
    const after = all[at + m.length];
    if (dash === "\u2013" && isDigit(before) && isDigit(after)) return " to ";
    if (before === undefined || before === "\n" || after === undefined || after === "\n" || after === "\r") return "";
    if (/[.,;:!?)\]}"'\u201D\u2019]/.test(after)) return "";
    if (/[,;:]/.test(before)) return " ";
    if (/[([{"'\u201C\u2018]/.test(before)) return "";
    return ", ";
  });
}

/** "Dec 15, 2026, 00:40 UTC": the hub's UTC date and time with the year. */
export function utcDateTime(ms: number): string {
  return `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}, ${utcClock(ms)}`;
}

/** "Dec 15, 2026". */
export function utcDate(ms: number): string {
  return `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}`;
}

/** A Discord timestamp (<t:unix:style>) as the hub's UTC date: date styles d and D the date, t and T the time, else both. */
function stamp(sec: number, style: string | undefined): string | null {
  const ms = sec * 1000;
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
  if (style === "d" || style === "D") return utcDate(ms);
  if (style === "t" || style === "T") return utcClock(ms);
  return utcDateTime(ms);
}

/** An absolute http(s) URL as the link's href, or null for anything else (javascript:, data:, relative, malformed). */
export function safeHref(raw: string): string | null {
  if (!/^https?:\/\//i.test(raw) || /[\s<>"'`\\\u0000-\u001F\u007F]/.test(raw)) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

// how deep formatting may nest before markers are read as text (Discord's own markdown never needs more)
const MAX_DEPTH = 6;
const ESCAPABLE = /[\\*_~`|<>[\]()#\-+.!:@/]/;
const TRAILING = /[.,:;!?"'\u201D\u2019]$/;

/** Bare URL: from http(s):// to the next space or "<", its closing punctuation (and an unbalanced ")") left out. */
function bareUrl(src: string, i: number): string | null {
  const m = /https?:\/\/[^\s<]+/iy;
  m.lastIndex = i;
  const hit = m.exec(src);
  if (!hit) return null;
  let url = hit[0];
  for (;;) {
    if (TRAILING.test(url)) url = url.slice(0, -1);
    else if (url.endsWith(")") && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) url = url.slice(0, -1);
    else break;
  }
  return url;
}

/** Where `delim` closes, searching from `from` (escapes and code spans skipped), or -1. */
function closeAt(src: string, from: number, delim: string): number {
  for (let j = from; j < src.length; j++) {
    const c = src[j];
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "`") {
      const end = src.indexOf("`", j + 1);
      if (end > j) {
        j = end;
        continue;
      }
    }
    if (!src.startsWith(delim, j)) continue;
    if (delim === "*" || delim === "_") {
      // a single marker never closes on a double one (**bold** or __underline__ inside *italic*)
      if (src[j + 1] === delim) {
        j++;
        continue;
      }
      if (/\s/.test(src[j - 1] ?? " ")) continue;
      if (delim === "_" && /[\p{L}\p{N}]/u.test(src[j + 1] ?? "")) continue;
    }
    if (j > from) return j;
  }
  return -1;
}

const WRAP: Record<string, "b" | "u" | "s" | "i" | "spoiler"> = { "**": "b", __: "u", "~~": "s", "||": "spoiler", "*": "i", _: "i" };

/** Inline nodes of one paragraph or line (the text may hold "\n", a line break). */
export function parseInline(src: string, names: Names = NO_NAMES, depth = 0, inLink = false): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const text = (v: string) => {
    buf += v;
  };
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  const node = (n: Inline | Inline[]) => {
    flush();
    for (const x of Array.isArray(n) ? n : [n]) out.push(x);
  };
  const at = (re: RegExp, i: number) => {
    re.lastIndex = i;
    return re.exec(src);
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    // an escaped marker is the character itself
    if (c === "\\" && i + 1 < src.length && ESCAPABLE.test(src[i + 1])) {
      text(src[i + 1]);
      i += 2;
      continue;
    }
    // code: verbatim, never parsed further
    if (c === "`") {
      const run = src.startsWith("```", i) ? "```" : src.startsWith("``", i) ? "``" : "`";
      const end = src.indexOf(run, i + run.length);
      if (end >= 0) {
        let v = src.slice(i + run.length, end);
        if (run !== "`" && v.startsWith(" ") && v.endsWith(" ") && v.trim()) v = v.slice(1, -1);
        if (v.length) {
          node({ t: "code", v });
          i = end + run.length;
          continue;
        }
      }
      text(run);
      i += run.length;
      continue;
    }
    if (c === "<") {
      let m: RegExpExecArray | null;
      if ((m = at(/<(https?:\/\/[^\s<>]+)>/iy, i))) {
        const href = inLink ? null : safeHref(m[1]);
        if (href) node({ t: "a", href, c: [{ t: "text", v: m[1] }] });
        else text(m[1]);
      } else if ((m = at(/<@!?(\d{5,22})>/y, i))) {
        text(`@${names.user(m[1]) ?? "someone"}`);
      } else if ((m = at(/<@&\d{5,22}>/y, i))) {
        text("@role");
      } else if ((m = at(/<#(\d{5,22})>/y, i))) {
        text(`#${names.channel(m[1]) ?? "channel"}`);
      } else if ((m = at(/<a?:([A-Za-z0-9_~]{1,64}):\d{5,22}>/y, i))) {
        text(`:${m[1]}:`);
      } else if ((m = at(/<t:(-?\d{1,13})(?::([tTdDfFR]))?>/y, i)) && stamp(Number(m[1]), m[2]) !== null) {
        text(stamp(Number(m[1]), m[2]) as string);
      } else if ((m = at(/<\/([\p{L}\p{N}_ -]{1,64}):\d{5,22}>/uy, i))) {
        text(`/${m[1]}`);
      } else {
        text("<");
        i++;
        continue;
      }
      i += m[0].length;
      continue;
    }
    // a masked link: only an http(s) target; any other target stays as the text it was written as
    if (c === "[" && !inLink) {
      const m = at(/\[((?:\\.|[^[\]\\\n]){1,256})\]\(\s*<?([^\s()<>]{1,2048})>?\s*\)/y, i);
      if (m) {
        const href = safeHref(m[2]);
        if (href && depth < MAX_DEPTH) node({ t: "a", href, c: parseInline(m[1], names, depth + 1, true) });
        else text(m[0]);
        i += m[0].length;
        continue;
      }
    }
    if ((c === "h" || c === "H") && (i === 0 || !/[\p{L}\p{N}]/u.test(src[i - 1]))) {
      const url = bareUrl(src, i);
      if (url) {
        const href = inLink ? null : safeHref(url);
        if (href) node({ t: "a", href, c: [{ t: "text", v: url }] });
        else text(url);
        i += url.length;
        continue;
      }
    }
    // emphasis: ***bold italic***, then the two-character markers, then the single ones
    if (depth < MAX_DEPTH && (c === "*" || c === "_" || c === "~" || c === "|")) {
      if (src.startsWith("***", i) && !src.startsWith("****", i)) {
        const end = closeAt(src, i + 3, "***");
        if (end > 0) {
          node({ t: "b", c: [{ t: "i", c: parseInline(src.slice(i + 3, end), names, depth + 2, inLink) }] });
          i = end + 3;
          continue;
        }
      }
      const two = src.slice(i, i + 2);
      const one = c;
      const delim = two.length === 2 && WRAP[two] ? two : null;
      let done = false;
      for (const d of delim ? [delim, one] : [one]) {
        if (!WRAP[d]) continue;
        // single markers: an opening * or _ is followed by a non-space, and _ starts a word
        if (d.length === 1 && (/\s/.test(src[i + 1] ?? " ") || (d === "_" && i > 0 && /[\p{L}\p{N}]/u.test(src[i - 1])))) continue;
        const end = closeAt(src, i + d.length, d);
        if (end < 0) continue;
        const inner = parseInline(src.slice(i + d.length, end), names, depth + 1, inLink);
        const kind = WRAP[d];
        node(kind === "spoiler" ? inner : { t: kind, c: inner });
        i = end + d.length;
        done = true;
        break;
      }
      if (done) continue;
      text(delim ?? one);
      i += (delim ?? one).length;
      continue;
    }
    text(c);
    i++;
  }
  flush();
  return tidy(out);
}

/** Adjacent text nodes merged, dashes normalised in text and code (never in a link's href). */
function tidy(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.t === "text" && last && last.t === "text") last.v += n.v;
    else out.push(n.t === "text" || n.t === "code" ? { ...n } : n);
  }
  for (const n of out) if (n.t === "text" || n.t === "code") n.v = normalizeDashes(n.v);
  return out.filter((n) => !(n.t === "text" && n.v === ""));
}

/** The text a reader sees in these nodes, line breaks as spaces, runs of space as one. */
export function plainText(nodes: Inline[]): string {
  const walk = (ns: Inline[]): string => ns.map((n) => (n.t === "text" || n.t === "code" ? n.v : walk(n.c))).join("");
  return walk(nodes).replace(/\s+/g, " ").trim();
}

const FENCE = /^\s*```/;

/** Blocks of a message's text (or part of it). */
export function parseBlocks(text: string, names: Names = NO_NAMES): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  // the block being gathered: a paragraph's lines, a list's items or a quote's lines
  let cur: { kind: "p" | "ul" | "quote"; lines: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    if (cur.kind === "ul") blocks.push({ t: "ul", items: cur.lines.map((l) => parseInline(l, names)) });
    else blocks.push({ t: cur.kind, c: parseInline(cur.lines.join("\n"), names) });
    cur = null;
  };
  const add = (kind: "p" | "ul" | "quote", line: string) => {
    if (cur && cur.kind !== kind) flush();
    if (!cur) cur = { kind, lines: [] };
    cur.lines.push(line);
  };
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k];
    // a fenced code block (``` on its own line, an optional language name after it); closed on the same line it is inline
    if (FENCE.test(line) && !/```.*```/.test(line)) {
      let end = -1;
      for (let j = k + 1; j < lines.length; j++) {
        if (lines[j].includes("```")) {
          end = j;
          break;
        }
      }
      if (end > 0) {
        flush();
        const body = lines.slice(k + 1, end);
        const tail = lines[end].slice(0, lines[end].indexOf("```"));
        if (tail.trim()) body.push(tail);
        const v = normalizeDashes(body.join("\n").replace(/^\n+|\s+$/g, ""));
        if (v) blocks.push({ t: "pre", v });
        k = end;
        continue;
      }
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    // ">>> " quotes every line after it
    const rest = /^>>> ?(.*)$/.exec(line);
    if (rest) {
      flush();
      for (const l of [rest[1], ...lines.slice(k + 1)]) add("quote", l);
      break;
    }
    const q = /^> (.*)$|^>$/.exec(line);
    if (q) {
      add("quote", q[1] ?? "");
      continue;
    }
    const h = /^(#{1,3}) +(.*\S.*)$/.exec(line);
    if (h) {
      flush();
      blocks.push({ t: "h", c: parseInline(h[2].trim(), names) });
      continue;
    }
    // Discord's subtext line ("-# small print"): an ordinary line here
    const sub = /^-# +(.*)$/.exec(line);
    const li = sub ? null : /^\s*[-*] +(.*\S.*)$/.exec(line);
    if (li) add("ul", li[1].trim());
    else add("p", sub ? sub[1] : line);
  }
  flush();
  return blocks.filter((b) => (b.t === "ul" ? b.items.length : b.t === "pre" ? b.v : b.c.length));
}

/** The plain text of blocks, for lengths and tests. */
export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.t === "ul" ? b.items.map(plainText).join(" ") : b.t === "pre" ? b.v : plainText(b.c)))
    .join(" ")
    .trim();
}

// A line that is only a greeting ("Hello @everyone", "gm", "Hey all"): these words alone, six at most, once the
// mentions, emoji and punctuation are left out.
const GREETING = new Set(
  (
    "hello hi hey heya hiya howdy yo gm gn good morning afternoon evening day greetings welcome everyone everybody all " +
    "folks friends frens fren fam team community bittensor there yall y'all dear again and miners validators builders " +
    "devs developers holders owners subnet people guys"
  ).split(" "),
);

/** True for a line of a greeting and mentions only (or nothing but mentions and emoji). */
export function isGreeting(line: string): boolean {
  const words = line
    .toLowerCase()
    .replace(/<[^>\s]*>/g, " ")
    .replace(/@\S+/g, " ")
    .replace(/:[a-z0-9_~]+:/g, " ")
    .replace(/[^\p{L}\p{N}'\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return words.length <= 6 && words.every((w) => GREETING.has(w));
}

/** A line's markers that are not its words: a heading's #, a bullet, a quote's >, subtext's -#. */
function bare(line: string): string {
  return line.replace(/^(?:#{1,3} +|-# +|>>> ?|> |\s*[-*] +)/, "");
}

/** A headline over this many characters is cut to its first sentence (the line stays whole in the body). */
export const HEADLINE_MAX = 200;

/** The first sentence of a long line, within HEADLINE_MAX characters, else its first words and "...". */
function firstSentence(s: string): string {
  const m = /^.{20,}?[.!?](?=\s)/.exec(s.slice(0, HEADLINE_MAX));
  if (m) return m[0];
  const cut = s.slice(0, HEADLINE_MAX - 3);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 40 ? cut.slice(0, sp) : cut).replace(/[\s,;:]+$/, "")}...`;
}

/** A post split for the panel: its headline (plain text), the blocks after it, and its signature author, if any. */
export type PostText = { headline: string; body: Block[]; author: string | null };

/**
 * The headline is the first line that is not just a greeting ("Hello @everyone", "gm"), as plain text; the body is the
 * text after it (the greeting before it is left out). A first line over HEADLINE_MAX characters gives its first
 * sentence as the headline and stays whole in the body. The author is the signature's name when the last line is a
 * user mention alone ("<@389189199514959893>", read "@consτ"), else null.
 */
export function splitPost(text: string, names: Names = NO_NAMES): PostText {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let at = -1;
  let first = -1;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k];
    if (!line.trim()) continue;
    if (FENCE.test(line)) break;
    if (first < 0) first = k;
    if (isGreeting(bare(line))) continue;
    at = k;
    break;
  }
  if (at < 0) at = first;
  let headline = at >= 0 ? plainText(parseInline(bare(lines[at]), names)) : "";
  let from = at + 1;
  if (headline.length > HEADLINE_MAX) {
    headline = firstSentence(headline);
    from = at;
  }
  const body = parseBlocks(lines.slice(Math.max(0, from)).join("\n"), names);
  const last = [...lines].reverse().find((l) => l.trim());
  const sig = last ? /^\s*<@!?(\d{5,22})>\s*$/.exec(last) : null;
  const name = sig ? names.user(sig[1]) : null;
  return { headline, body, author: name ? `@${name}` : null };
}

/** The user ids a text mentions (<@id> and <@!id>), each once, in order. */
export function mentionIds(text: string): string[] {
  return [...new Set([...text.matchAll(/<@!?(\d{5,22})>/g)].map((m) => m[1]))];
}
