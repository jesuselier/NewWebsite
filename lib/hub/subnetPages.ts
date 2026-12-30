// The subnet pages' words (Dec 26, 2026; design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages"): what each
// project does, for a reader who has never heard of it. Every line here was read on the team's own site or GitHub on the
// `checked` day (`from`), and is told in our own words: no price talk, no advice, no number that goes stale. A fact the
// team does not state is left out, never guessed. A subnet without an entry shows the team's own line from the chain, in
// quotes and named as theirs. Pure.
import { safeHttpsUrl } from "./bittensorIdentity.ts";
import { subnetSlug } from "./subnetNames.ts";
import { MORE_STORIES } from "./subnetStories.ts";

export { subnetSlug };

/** One of his YouTube videos: its own title, its length, and where in it this subnet comes up, when it has a chapter. */
export type SubnetVideo = { id: string; title: string; secs: number; at?: number; short?: true; /** When it came out, for a title that speaks of its own day. */ on?: string };

export type SubnetStory = {
  /** The name the team uses; the page's address is made from it, so it stays when the chain's name changes. */
  name: string;
  /** The block its subnet was registered at: a number can pass to another project, and these words must not. */
  reg: number;
  /** One line, under 12 words: what it is. */
  line: string;
  /** What it does, two or three short sentences. */
  what: string;
  /** Who uses it and what they get; left out when the team does not say. */
  who?: string;
  /** What the people behind the machines do, and what they are paid for; left out when the team does not say. */
  earn?: string;
  /** How it makes money; left out when the team does not say. */
  money?: string;
  /** The team or company, as it names itself. */
  team?: string;
  /** Why one wallet may collect for many people here, when it can. */
  shared?: string;
  /** Its own links; the website and code it states on the chain fill in what is missing here. */
  links: { site?: string; docs?: string; github?: string; x?: string };
  /** A site for adults: no links, and not offered to search engines. Told from its own line on the chain, unread. */
  quiet?: true;
  /** JM Crypto's own videos that cover it, the long one first (lib/hub/subnetPages.ts videoHref). */
  videos?: SubnetVideo[];
  checked: string;
  from: string[];
};

export const STORIES: Record<number, SubnetStory> = {
  ...MORE_STORIES,
  4: {
    name: "Targon",
    reg: 1411451,
    line: "Confidential computing: rents out AI chips that keep your data private.",
    what: "Targon rents out powerful AI chips. The machines do confidential computing, which means the data and the AI model stay scrambled while they run, so even the person who owns the machine can't read them. Each machine has to prove it is set up that way.",
    who: "AI startups that need a lot of computing power without a big cloud company's prices.",
    earn: "On Targon, the miners own the machines. Each chip is paid by the hour, up to a cap that Targon sets.",
    money: "Customers pay to use the chips.",
    team: "Manifold Labs",
    videos: [
      { id: "-xLRhA8P5lM", title: "Intel + Bittensor?! Targon Co-Founder Explains EVERYTHING", secs: 2555, at: 121, on: "Mar 25, 2026" },
      { id: "SZp2Qd1T-Mc", title: "Bittensor Is Pumping & Revenue Is SOARING!", secs: 771, at: 341 },
    ],
    links: { site: "https://targon.com", docs: "https://github.com/manifold-inc/targon/tree/main/docs", github: "https://github.com/manifold-inc/targon", x: "https://x.com/TargonCompute" },
    checked: "2026-12-28",
    from: ["https://github.com/manifold-inc/targon", "https://github.com/manifold-inc/targon/blob/main/docs/miner/miner.md", "https://www.youtube.com/watch?v=-xLRhA8P5lM"],
  },
  53: { ...MORE_STORIES[53], videos: [{ id: "nE1gC0wQAUk", title: "This Bittensor Subnet Is Up 400% In 30 Days (ENGY Explained)", secs: 586, on: "Jul 22, 2026" }] },
  8: {
    name: "Vanta",
    reg: 1477264,
    line: "Prop trading: traders prove themselves on practice money, then get paid.",
    what: "Vanta does prop trading, where a trader uses a firm's account instead of their own savings. Here the account is filled with practice money, and the ones who trade well, and stay inside the loss limits, earn real rewards.",
    who: "Traders who want to prove themselves without putting up a big account, and trading firms that run accounts under their own name.",
    earn: "On Vanta the miners are the traders. They send buy and sell orders, every order is checked against live market prices, and an account that breaks a loss limit is closed.",
    money: "Every trader pays a one time sign up fee. It is turned into Vanta's own token and destroyed. Of what an account earns, the trader keeps 80% and whoever recruited them gets 20%.",
    shared: "On Vanta a trading firm can collect for all of its traders, so one wallet can stand for many people.",
    team: "Taoshi",
    links: { site: "https://www.vantanetwork.io", docs: "https://github.com/taoshidev/vanta-network/tree/main/docs", github: "https://github.com/taoshidev/vanta-network", x: "https://x.com/VantaNetworkSN8" },
    checked: "2026-12-27",
    from: ["https://www.vantanetwork.io/rules", "https://www.vantanetwork.io/recruit", "https://github.com/taoshidev/vanta-network", "https://github.com/taoshidev/vanta-network/blob/main/docs/entity_miner.md"],
  },
  51: {
    name: "Lium",
    reg: 3966206,
    line: "Rent the powerful computers AI runs on, and pay by the second.",
    what: "Lium is a rental market for the powerful graphics computers that AI needs. Owners around the world list their machines, and anyone can rent one online.",
    who: "People, companies and AI programs that need a lot of computing power for a while, without buying the machine.",
    earn: "Machine owners get 95% of the rent, plus newly made Lium tokens. Every machine is tested again and again, and only the ones that pass are listed.",
    money: "Lium keeps 5% of every rental. Prices are shown by the hour and billed by the second.",
    team: "Datura AI Corp",
    shared: "Lium lets machine owners earn through Lium's own wallet, so one wallet can stand for many people.",
    videos: [
      { id: "SZp2Qd1T-Mc", title: "Bittensor Is Pumping & Revenue Is SOARING!", secs: 771, at: 176 },
      { id: "vSsflZCKgSs", title: "LIUM VS GREEN COMPUTE: Follow the Miner Rewards", secs: 40, short: true },
    ],
    links: { site: "https://lium.io", docs: "https://docs.lium.io", github: "https://github.com/Datura-ai/lium-io", x: "https://x.com/lium_io" },
    checked: "2026-12-27",
    from: ["https://docs.lium.io/providers/rewards/index.md", "https://docs.lium.io/providers/rewards/payouts.md", "https://docs.lium.io", "https://github.com/Datura-ai/lium-io"],
  },
  64: {
    name: "Chutes",
    reg: 4531295,
    line: "AI inference: runs AI models online, on computers other people lend it.",
    what: "Chutes does AI inference, which means running an AI model each time someone asks it for an answer. A developer uploads an app, and Chutes finds the computers to run it.",
    who: "Developers who want an AI app online without buying or looking after hardware, and anyone who uses the apps already on it.",
    earn: "Miners lend Chutes their computers. They are paid mostly for how much computing time they provide.",
    money: "People add credit and pay for each request, at the rate of the AI model they pick. Running your own app costs a setup fee, then the time it is on.",
    videos: [{ id: "SZp2Qd1T-Mc", title: "Bittensor Is Pumping & Revenue Is SOARING!", secs: 771 }],
    links: { site: "https://chutes.ai", docs: "https://chutes.ai/docs", github: "https://github.com/chutesai/chutes", x: "https://x.com/chutes_ai" },
    checked: "2026-12-27",
    from: ["https://chutes.ai/pricing", "https://chutes.ai/network", "https://github.com/chutesai/chutes", "https://github.com/chutesai/chutes-miner"],
  },
};

/** The story of the project that holds the number now, or null: none written, or the number changed hands since. */
export function storyOf(netuid: number, registeredAt: number): SubnetStory | null {
  const s = STORIES[netuid];
  return s && s.reg === registeredAt ? s : null;
}

const letters = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * A subnet's name as the whole site writes it, from the one the chain holds: "cascade" is Cascade and "lium.io" is Lium,
 * as on their pages (Jesus, Dec 30, 2026: "make sure the capitalizations are correct"). A name that isn't the same
 * project's, or that has no page of ours, stays as the chain has it.
 */
export function spelled(netuid: number, chain: string): string {
  const own = STORIES[netuid]?.name, a = letters(own ?? ""), b = letters(chain);
  return own && a && b && (a.startsWith(b) || b.startsWith(a)) ? own : chain;
}

/** Where a video opens: at this subnet's own chapter when it has one, a Short as a Short. */
export const videoHref = (v: SubnetVideo): string => (v.short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}${v.at ? `&t=${v.at}s` : ""}`);

/** 176: "2:56". */
export const clock = (secs: number): string => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/** The addresses with a story: the ones the sitemap lists. */
export function storyPaths(): string[] {
  return Object.entries(STORIES).filter(([, s]) => !s.quiet).map(([n, s]) => `/subnets/${subnetSlug(Number(n), s.name)}`);
}

/** The subnet number an address names, or null. */
export function slugNetuid(slug: string): number | null {
  const m = /^([1-9]\d{0,4})(?:-[a-z0-9-]*)?$/.exec(slug);
  return m ? Number(m[1]) : null;
}

/** Another project on Bittensor uses the group's own name (subnet 124 on Dec 27, 2026): its page and its share picture say
 * it is not ours. */
export const sameNameAsUs = (name: string): boolean => /^swarm$/i.test(name.trim());

/** The two numbers a side by side address names ("51-vs-64"), or null. */
export function slugPair(slug: string): [number, number] | null {
  const m = /^([1-9]\d{0,4})-vs-([1-9]\d{0,4})$/.exec(slug);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** A story's links, checked as the chain's are (https only), in the order they are shown; `chain`: the ones the team
 * states on the chain, for a website or code the story does not name. */
export function storyLinks(s: SubnetStory, chain: readonly { label: string; href: string }[] = []): { label: string; href: string }[] {
  if (s.quiet) return [];
  const own = (label: string) => chain.find((x) => x.label === label)?.href;
  return [
    ["Website", s.links.site ?? own("Website")],
    ["Guide", s.links.docs],
    ["Code", s.links.github ?? own("Code")],
    ["X", s.links.x ?? own("X")],
    ["Discord", own("Discord")],
  ].flatMap(([label, href]) => {
    const ok = href ? safeHttpsUrl(href) : null;
    return ok && label ? [{ label, href: ok }] : [];
  });
}
