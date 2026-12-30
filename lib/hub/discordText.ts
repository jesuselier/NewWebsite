// The text of a Bittensor announcement (lib/hub/discord.ts) as plain data: a safe subset of Discord's markdown parsed
// into blocks of inline nodes, which the panel renders as React elements (DiscordText.tsx), never as HTML. What is kept:
// paragraphs and line breaks, **bold**, *italic* and _italic_, __underline__, ~~strike~~, `code` and fenced code, "- " and
// "* " bullet lines, "> " quotes, # headings as bold lines, and http(s) links only (bare, <in brackets> or masked
// [text](url) with an http(s) url). Mentions become plain text: <@id> is "@" and the user's global name (else username, else
// "@someone"), roles "@role", channels "#name" when the message names them (else "#channel"), custom emoji ":name:",
// Discord timestamps the hub's UTC date; @everyone and @here stay as written. Anything else (raw HTML, a script tag, a
// javascript: link) stays text, which React escapes. En and em dashes (and the other dash characters) in the text
// become words or commas, read across formatting and links (cleanTree), so the page keeps its no-dash rule; a web
// address shown as a link's text keeps its dash percent-encoded, as the address it is. A masked link whose text reads
// as an address on another host shows its real target. Nothing else in the wording changes.
// Pure: no run-time imports but other pure hub modules (the tests load it with Node's type stripping).
import { etClock, etDay } from "./format.ts";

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

// The dashes the site's no-dash rule covers: en and em dashes, and the characters that read as one (figure dash,
// horizontal bar, two- and three-em dashes, the small and vertical forms). Hyphens and minus signs are not dashes here.
const DASH_CHARS = "\u2012\u2013\u2014\u2015\u2E3A\u2E3B\uFE31\uFE32\uFE58";
const HAS_DASH = new RegExp(`[${DASH_CHARS}]`);
const DASH_ONE = new RegExp(`[${DASH_CHARS}]`, "g");
const DASH = new RegExp(`[ \\t]*[${DASH_CHARS}]+[ \\t]*`, "g");
// controls that reorder text (bidi embeddings, overrides and isolates): left out, so text reads as it is stored
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";

/**
 * What a run of dashes (and the spaces around it) becomes, from the characters on either side of it (undefined at the
 * start or end of the text): an en or figure dash between digits " to " ("10\u201320" is "10 to 20"), nothing at a
 * line's start or end or before closing punctuation, a space after a comma or colon, nothing after an opening bracket
 * or quote, else ", ".
 */
function dashFor(run: string, before: string | undefined, after: string | undefined): string {
  if ((run === "\u2013" || run === "\u2012") && isDigit(before) && isDigit(after)) return " to ";
  if (before === undefined || before === "\n" || after === undefined || after === "\n" || after === "\r") return "";
  if (/[.,;:!?)\]}"'\u201D\u2019]/.test(after)) return "";
  if (/[,;:]/.test(before)) return " ";
  if (/[([{"'\u201C\u2018]/.test(before)) return "";
  return ", ";
}

/**
 * Dashes out of a text, wording kept (dashFor): "Lending \u2014 slowly" is "Lending, slowly", "10\u201320" is "10 to 20".
 * For one string with nothing around it (a code block); inline text goes through cleanTree, which reads a dash's
 * neighbours across formatting and links.
 */
export function normalizeDashes(s: string): string {
  if (!HAS_DASH.test(s)) return s;
  return s.replace(DASH, (m: string, at: number, all: string) => dashFor(m.trim(), all[at - 1], all[at + m.length]));
}

/** A web address's dashes percent-encoded (the same address, no dash character shown). */
const encodeDashes = (s: string) => s.replace(DASH_ONE, (c) => encodeURIComponent(c));

/** "Dec 14, 2026, 7:40 PM ET": the site's date and time with the year. */
export function etDateTime(ms: number): string {
  return `${etDate(ms)}, ${etClock(ms)}`;
}

/** "Dec 14, 2026". */
export function etDate(ms: number): string {
  const day = etDay(ms);
  // the year turns with New York's day, a few hours after UTC's
  const y = new Date(ms).getUTCFullYear();
  return `${day}, ${day === "Dec 31" && new Date(ms).getUTCMonth() === 0 ? y - 1 : y}`;
}

/** A Discord timestamp (<t:unix:style>) as the site's date: date styles d and D the date, t and T the time, else both. */
function stamp(sec: number, style: string | undefined): string | null {
  const ms = sec * 1000;
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
  if (style === "d" || style === "D") return etDate(ms);
  if (style === "t" || style === "T") return etClock(ms);
  return etDateTime(ms);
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

/**
 * Inline nodes of one paragraph or line (the text may hold "\n", a line break), dashes and bidi controls out of its
 * text (cleanTree, over the whole line at once).
 */
export function parseInline(src: string, names: Names = NO_NAMES): Inline[] {
  return cleanTree(inlineNodes(src, names, 0, false));
}

function inlineNodes(src: string, names: Names, depth: number, inLink: boolean): Inline[] {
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
        if (href) node({ t: "a", href, c: [{ t: "text", v: encodeDashes(m[1]) }] });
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
        if (href && depth < MAX_DEPTH) node({ t: "a", href, c: maskedLabel(inlineNodes(m[1], names, depth + 1, true), href) });
        else text(m[0]);
        i += m[0].length;
        continue;
      }
    }
    if ((c === "h" || c === "H") && (i === 0 || !/[\p{L}\p{N}]/u.test(src[i - 1]))) {
      const url = bareUrl(src, i);
      if (url) {
        const href = inLink ? null : safeHref(url);
        if (href) node({ t: "a", href, c: [{ t: "text", v: encodeDashes(url) }] });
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
          node({ t: "b", c: [{ t: "i", c: inlineNodes(src.slice(i + 3, end), names, depth + 2, inLink) }] });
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
        const inner = inlineNodes(src.slice(i + d.length, end), names, depth + 1, inLink);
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

/** Adjacent text nodes merged, empty ones left out. */
function tidy(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.t === "text" && last && last.t === "text") last.v += n.v;
    else out.push(n.t === "text" || n.t === "code" ? { ...n } : n);
  }
  return out.filter((n) => !(n.t === "text" && n.v === ""));
}

/** Every text and code node of these nodes, in reading order (link text included). */
function leaves(nodes: Inline[], out: { v: string }[] = []): { v: string }[] {
  for (const n of nodes) {
    if (n.t === "text" || n.t === "code") out.push(n);
    else leaves(n.c, out);
  }
  return out;
}

/**
 * The dash rule (dashFor) over a whole line or paragraph at once, so a dash's neighbours are read across formatting and
 * links: "**Subnet 64** \u2014 Chutes" is "Subnet 64, Chutes" and "release \u2014 **dTAO**" is "release, dTAO", never
 * "Subnet 64Chutes". The spaces a dash takes with it may sit in the node before or after it; its replacement goes where
 * the dash was. Bidi controls are left out first. The nodes are the parser's own (fresh objects), changed in place.
 */
function cleanTree(nodes: Inline[]): Inline[] {
  const ls = leaves(nodes);
  for (const l of ls) l.v = l.v.replace(BIDI, "");
  const all = ls.map((l) => l.v).join("");
  if (HAS_DASH.test(all)) {
    // what each UTF-16 unit of `all` becomes: itself, nothing (a dash's spaces), or a dash run's replacement
    const put = all.split("");
    for (const m of all.matchAll(DASH)) {
      const at = m.index;
      const end = at + m[0].length;
      for (let k = at; k < end; k++) put[k] = "";
      put[at + m[0].search(HAS_DASH)] = dashFor(m[0].trim(), all[at - 1], all[end]);
    }
    let o = 0;
    for (const l of ls) {
      const len = l.v.length;
      l.v = put.slice(o, o + len).join("");
      o += len;
    }
  }
  return prune(nodes);
}

/** Nodes left empty by cleanTree left out (a link keeps its target as its text), adjacent text merged again. */
function prune(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    if (n.t === "text" || n.t === "code") {
      if (n.v) out.push(n);
      continue;
    }
    const c = prune(n.c);
    if (n.t === "a") out.push({ ...n, c: c.length ? c : [{ t: "text", v: n.href }] });
    else if (c.length) out.push({ ...n, c });
  }
  return tidy(out);
}

// A text that reads as a web address: with http(s):// or www., or a bare domain on a common top-level domain.
const ADDRESS = /^(?:https?:\/\/|www\.)\S+$|^(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|io|ai|xyz|app|dev|co|gg|me|so|sh|info|finance|network|exchange|foundation)(?:[/:?#]\S*)?$/iu;

/** The host a text names when it reads as a web address ("" when it reads as one but does not parse), else null. */
function addressHost(text: string): string | null {
  const t = text.trim();
  if (!ADDRESS.test(t)) return null;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * A masked link's text, unless it reads as a web address: then the address itself (its dashes encoded) when it is on
 * the link's own host, else the link's real target, so a link never shows one address and opens another (Discord asks
 * before following a masked link; the panel shows where it goes instead).
 */
function maskedLabel(label: Inline[], href: string): Inline[] {
  const shown = plainText(label).replace(BIDI, "");
  const host = addressHost(shown);
  if (host === null) return label;
  return [{ t: "text", v: host && host === new URL(href).hostname.replace(/^www\./, "") ? encodeDashes(shown) : href }];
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

/** The same with every block, and every point of a list, on a line of its own: the words alone, for a list of news. */
export const blocksLines = (blocks: Block[]): string => blocks.map((b) => (b.t === "ul" ? b.items.map((x) => `\u2022 ${plainText(x)}`).join("\n") : b.t === "pre" ? b.v : plainText(b.c))).join("\n").trim();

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

/** A headline over this many characters (as read) is cut after its first sentence; the rest of its line opens the body. */
export const HEADLINE_MAX = 200;
/** A sentence shorter than this is not cut off as a headline on its own. */
const HEADLINE_MIN = 20;

// a sentence's end: its punctuation, any closing markers, quotes or brackets after it, then a space
const SENTENCE_END = /[.!?]+/g;
const CLOSERS = /[*_~|"')\]\u201D\u2019]/;
// a "." that ends an abbreviation, not a sentence: "e.g.", "i.e.", "U.S.", an initial, "vs.", "approx.", "No."
const ABBREV = /(?:^|[^\p{L}])(?:\p{L}\.)+$|\b(?:vs|etc|approx|incl|excl|est|no|nos|mr|mrs|ms|dr|st|jr|sr|inc|ltd|cf|fig|vol|ver|min|max)\.$/iu;
// a sign-off line before a signature: "Best,", "Blue Skies,", "Cheers,"
const SIGN_OFF = /^\s*\p{L}[\p{L} ']{1,30},\s*$/u;

/**
 * A long line cut in two in its own markdown, never inside bold, a link, code or a mention: after its first sentence
 * when one ends within HEADLINE_MAX characters (as read), else after its last whole word within them. A place is taken
 * only where the two halves read exactly as the whole line does. Null when there is none.
 */
function cutLine(src: string, names: Names): { head: string; rest: string; sentence: boolean } | null {
  const whole = plainText(parseInline(src, names));
  const cutAt = (end: number) => {
    const head = plainText(parseInline(src.slice(0, end), names));
    const rest = src.slice(end).trim();
    return { head, rest, fits: rest !== "" && `${head} ${plainText(parseInline(rest, names))}` === whole };
  };
  for (const m of src.matchAll(SENTENCE_END)) {
    const stop = m.index + m[0].length;
    let end = stop;
    while (end < src.length && CLOSERS.test(src[end])) end++;
    if (end >= src.length || !/\s/.test(src[end]) || ABBREV.test(src.slice(0, stop))) continue;
    const cut = cutAt(end);
    if (cut.head.length > HEADLINE_MAX) break;
    if (cut.head.length >= HEADLINE_MIN && cut.fits) return { head: cut.head, rest: cut.rest, sentence: true };
  }
  let words: { head: string; rest: string } | null = null;
  for (const m of src.matchAll(/\s+/g)) {
    const cut = cutAt(m.index);
    if (cut.head.length > HEADLINE_MAX - 3) break;
    if (cut.head.length > 40 && cut.fits) words = cut;
  }
  return words && { head: words.head, rest: words.rest, sentence: false };
}

/** A long text's first words within HEADLINE_MAX characters and "...". */
function clipWords(s: string): string {
  const cut = s.slice(0, HEADLINE_MAX - 3);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 40 ? cut.slice(0, sp) : cut).replace(/[\s,;:]+$/, "")}...`;
}

/** A post split for the panel: its headline (plain text), the blocks after it, and its signature author, if any. */
export type PostText = { headline: string; body: Block[]; author: string | null };

/**
 * The headline is the first line that is not just a greeting ("Hello @everyone", "gm"), as plain text; the body is the
 * text after it (the greeting before it is left out), so nothing is said twice. A first line over HEADLINE_MAX
 * characters gives its first sentence as the headline and the rest of the line opens the body (no sentence within
 * reach: its first words and "...", and the body goes on from "..."). The author is the signature's name: a user
 * mention alone on the last line ("<@389189199514959893>", read "@consτ"), or a name written "@consτ" at the start of
 * the last line under a sign-off line ("Best,"); else null.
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
  let headline = "";
  let bodyLines = lines;
  if (at >= 0) {
    const line = bare(lines[at]);
    headline = plainText(parseInline(line, names));
    bodyLines = lines.slice(at + 1);
    if (headline.length > HEADLINE_MAX) {
      const cut = cutLine(line, names);
      if (cut) {
        // the rest of the line opens the body, still in its quote when the line was one
        const quote = /^(?:>>> ?|> )/.exec(lines[at])?.[0] ?? "";
        headline = cut.sentence ? cut.head : `${cut.head.replace(/[\s,;:]+$/, "")}...`;
        bodyLines = [`${quote}${cut.sentence ? "" : "..."}${cut.rest}`, ...bodyLines];
      } else {
        // no clean place to cut (one long run of bold, say): the line stays whole in the body
        headline = clipWords(headline);
        bodyLines = lines.slice(at);
      }
    }
  }
  const body = parseBlocks(bodyLines.join("\n"), names);
  const signed = lines.filter((l) => l.trim());
  const last = signed[signed.length - 1];
  const sig = last ? /^\s*<@!?(\d{5,22})>\s*$/.exec(last) : null;
  let name = sig ? names.user(sig[1]) : null;
  const plain = !sig && signed.length > 2 && SIGN_OFF.test(signed[signed.length - 2]) ? /^\s*@([^\s@<>()[\]]{2,32})/u.exec(last) : null;
  if (plain && !/^(?:everyone|here)$/i.test(plain[1])) name = plain[1].replace(/[.,;:!?]+$/, "");
  const shown = name ? normalizeDashes(name).replace(BIDI, "").trim() : "";
  return { headline, body, author: shown ? `@${shown}` : null };
}

/** The user ids a text mentions (<@id> and <@!id>), each once, in order. */
export function mentionIds(text: string): string[] {
  return [...new Set([...text.matchAll(/<@!?(\d{5,22})>/g)].map((m) => m[1]))];
}
