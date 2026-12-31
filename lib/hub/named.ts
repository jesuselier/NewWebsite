// Which subnets a signal is about, from its words alone (Jesus, Dec 31, 2026: "Signals that open the chart makes sense"):
// "SN64", "subnet 64", "$CHUTES", "Chutes". A subnet left out costs a member one tap; a wrong one puts a trader's picture
// on a chart they never spoke of. So a name that is also an everyday word counts only where it can be nothing else. Pure.

type Net = { n: number; name: string };

/** Words of the trade, and Swarm's own name (SN124 is another project): only the subnet's number says these. */
const NEVER = new Set("swarm liquidity layer1 actual claims ur target signal signals entry stop long short market trade price volume momentum trend support resistance leverage position breakout alpha beta gamma delta burn bull bear moon risk profit yield stake staking root halving update news watch tao bittensor iota beam".split(" "));
/** Subnets' names today, and likely ones, that are everyday words. */
const EVERYDAY = new Set("almanac apex atlas attune autonomy bolt bridge carbon cascade cathedral chaininsights compass core cortex datauniverse dojo echo edge elo endure enigma flow forge fuse gradients harbor herald hone horde ingot instant matrix nexus noah nova oracle orbit oro pocket prism pulse quasar ralph refinery scout sentinel signet spark synth thor vault vector vision weir witness zenith zeus".split(" "));
/** Before an everyday word these make it a name, however they are written. */
const TRADES = new Set("long short buy buying bought sell selling sold add adding added enter entering entered exit exiting exited hold holding watch watching".split(" "));

type Word = { low: string; from: number; to: number };
const wordsOf = (text: string): Word[] => [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ low: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }));
/** Some write their t as Bittensor's own. */
const plain = (x: string): string => x.replace(/\u03c4/g, "t");

/** After "subnet 10": it is a time or an amount, not its number. */
const UNITS = /^(x|k|m|d|h|days?|hours?|hrs?|weeks?|months?|mins?|minutes?|times|tao)$/;

/**
 * Reads posts for the subnets there are: their numbers in the order they are named, each once; [0], TAO's own chart, for
 * one that speaks of TAO or Bittensor and of no subnet; [] for the rest.
 */
export function namer(nets: readonly Net[]): (text: string) => number[] {
  const known = new Set(nets.map((x) => x.n));
  /** By the first word of a name: the words it is, the longest first. */
  const names = new Map<string, { n: number; name: string; parts: string[]; key: string }[]>();
  for (const { n, name } of nets) {
    const as = plain(name);
    const parts = wordsOf(as).map((w) => w.low);
    const key = parts.join("");
    if (key.length < 3 || NEVER.has(key) || /^(sn|subnet)?\d*$/.test(key)) continue;
    const site = parts.length === 2 && /\.(ai|io|xyz)$/i.test(as) && parts[0].length > 4 ? [[parts[0]]] : [];
    for (const p of [parts, ...(parts.length > 1 ? [[key]] : []), ...site]) names.set(p[0], [...(names.get(p[0]) ?? []), { n, name: as, parts: p, key }].sort((a, b) => b.parts.length - a.parts.length));
  }

  return (raw) => {
    const text = plain(raw).replace(/https?:\/\/\S+/g, (x) => " ".repeat(x.length));
    const found = new Map<number, number>();
    const add = (n: number, at: number) => known.has(n) && n > 0 && found.set(n, Math.min(at, found.get(n) ?? Infinity));
    const words = wordsOf(text);
    const gap = (i: number) => text.slice(words[i]?.to ?? text.length, words[i + 1]?.from);
    for (let i = 0; i < words.length; i++) {
      // "SN64", "SN 64", "subnet #64"
      const one = /^(sn|subnet|netuid)(\d{0,3})$/.exec(words[i].low);
      const at = one && !one[2] && /^\s?[#-]?\s?$/.test(gap(i)) ? i + 1 : i;
      const num = one && (one[2] || /^\d{1,3}$/.exec(words[at]?.low ?? "")?.[0]);
      if (num && !/^[.,]\d/.test(text.slice(words[at].to)) && (one[1] === "sn" || !(/^\s*%/.test(gap(at)) || (/^\s*$/.test(gap(at)) && UNITS.test(words[at + 1]?.low ?? ""))))) {
        add(Number(num), words[i].from);
        i = at;
        continue;
      }
      const hit = names.get(words[i].low)?.find(({ parts }) => parts.every((p, k) => words[i + k]?.low === p && (k === 0 || /^[\s._-]{1,2}$/.test(gap(i + k - 1)))));
      if (!hit) continue;
      const [first, last] = [words[i], words[i + hit.parts.length - 1]];
      const [before, after] = [text[first.from - 1] ?? "", text[last.to] ?? ""];
      // somebody's handle, or a part of an address
      if (/[@/_]/.test(before) || after === "_") continue;
      const said = text.slice(first.from, last.to);
      const caps = said === said.toUpperCase();
      const written = said === hit.name || caps;
      const [was, next] = [words[i - 1], words[i + hit.parts.length]];
      const alone = /(^|\n)[^\p{L}\p{N}\n]*$/u.test(text.slice(0, first.from)) && /^[^\p{L}\p{N}\n]*(\n|$)/u.test(text.slice(last.to));
      // in the middle of a sentence only a name has a capital
      const mid = was !== undefined && gap(i - 1) === " " && (TRADES.has(was.low) || (!caps && /^\p{Ll}/u.test(text[was.from])));
      const sure = before === "$" || (written && ((was?.low === "subnet" && gap(i - 1) === " ") || (next?.low === "subnet" && gap(i + hit.parts.length - 1) === " ") || alone || mid));
      if (sure || (!EVERYDAY.has(hit.key) && (written || hit.key.length > 3))) add(hit.n, first.from);
      i += hit.parts.length - 1;
    }
    if (found.size) return [...found].sort((a, b) => a[1] - b[1]).map(([n]) => n);
    // an amount in TAO is not about TAO
    const tao = words.some(({ low, from, to }, i) => (low === "tao" || low === "bittensor") && !/[@/_]/.test(text[from - 1] ?? "") && text[to] !== "_" && !(/^[\d]+[kmb]?$/.test(words[i - 1]?.low ?? "") && /^\s?\$?$/.test(gap(i - 1))));
    return tao ? [0] : [];
  };
}
