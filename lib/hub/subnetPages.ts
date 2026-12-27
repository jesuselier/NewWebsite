// The subnet pages' words (Dec 26, 2026; design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages"): what each
// project does, for a reader who has never heard of it. Every line here was read on the team's own site or GitHub on the
// `checked` day (`from`), and is told in our own words: no price talk, no advice, no number that goes stale. A fact the
// team does not state is left out, never guessed. A subnet without an entry shows the team's own line from the chain, in
// quotes and named as theirs. Pure.
import { safeHttpsUrl } from "./bittensorIdentity.ts";

export type SubnetStory = {
  /** The name the team uses; the page's address is made from it, so it stays when the chain's name changes. */
  name: string;
  /** The block its subnet was registered at: a number can pass to another project, and these words must not. */
  reg: number;
  /** One line, under 12 words: what it is. */
  line: string;
  /** What it does, two or three short sentences. */
  what: string;
  /** Who uses it and what they get. */
  who: string;
  /** What the people behind the machines do, and what they are paid for. */
  earn: string;
  /** How it makes money; left out when the team does not say. */
  money?: string;
  /** The team or company, as it names itself. */
  team?: string;
  links: { site?: string; docs?: string; github?: string; x?: string };
  checked: string;
  from: string[];
};

export const STORIES: Record<number, SubnetStory> = {
  8: {
    name: "Vanta",
    reg: 1477264,
    line: "Prop trading: traders prove themselves on practice money, then get paid.",
    what: "Vanta does prop trading, where a trader uses a firm's account instead of their own savings. Here the account is filled with practice money, and the ones who trade well, and stay inside the loss limits, earn real rewards.",
    who: "Traders who want to prove themselves without putting up a big account, and trading firms that run accounts under their own name.",
    earn: "On Vanta the miners are the traders. They send buy and sell orders, every order is checked against live market prices, and an account that breaks a loss limit is closed.",
    money: "A trading firm that joins pays a sign up fee in Vanta's own token, and those tokens are destroyed.",
    team: "Taoshi",
    links: { site: "https://www.vantanetwork.io", docs: "https://github.com/taoshidev/vanta-network/tree/main/docs", github: "https://github.com/taoshidev/vanta-network", x: "https://x.com/VantaNetworkSN8" },
    checked: "2026-12-26",
    from: ["https://github.com/taoshidev/vanta-network", "https://github.com/taoshidev/vanta-network/blob/main/docs/entity_miner.md"],
  },
  51: {
    name: "Lium",
    reg: 3966206,
    line: "Rent the powerful computers AI runs on, by the hour.",
    what: "Lium is a rental market for the powerful graphics computers that AI needs. Owners around the world list their machines, and anyone can rent one online.",
    who: "People, companies and AI programs that need a lot of computing power for a while, without buying the machine.",
    earn: "Machine owners get a share of the rent, plus newly made Lium tokens. Every machine is tested again and again, and only the ones that pass are listed.",
    money: "Renters pay for the hours they use, and the owner of the machine gets a share of it.",
    links: { site: "https://lium.io", docs: "https://docs.lium.io", github: "https://github.com/Datura-ai/lium-io", x: "https://x.com/lium_io" },
    checked: "2026-12-26",
    from: ["https://github.com/Datura-ai/lium-io"],
  },
  64: {
    name: "Chutes",
    reg: 4531295,
    line: "AI inference: runs AI models online, on computers other people lend it.",
    what: "Chutes does AI inference, which means running an AI model each time someone asks it for an answer. A developer uploads an app, and Chutes finds the computers to run it.",
    who: "Developers who want an AI app online without buying or looking after hardware, and anyone who uses the apps already on it.",
    earn: "Miners lend Chutes their computers. They are paid mostly for how much computing time they provide.",
    money: "Developers pay a one time setup fee for each app, then for the time it is running.",
    links: { site: "https://chutes.ai", docs: "https://chutes.ai/docs", github: "https://github.com/chutesai/chutes", x: "https://x.com/chutes_ai" },
    checked: "2026-12-26",
    from: ["https://github.com/chutesai/chutes", "https://github.com/chutesai/chutes-miner"],
  },
};

/** The story of the project that holds the number now, or null: none written, or the number changed hands since. */
export function storyOf(netuid: number, registeredAt: number): SubnetStory | null {
  const s = STORIES[netuid];
  return s && s.reg === registeredAt ? s : null;
}

/** The addresses with a story: the ones the sitemap lists. */
export function storyPaths(): string[] {
  return Object.entries(STORIES).map(([n, s]) => `/subnets/${subnetSlug(Number(n), s.name)}`);
}

/** A page's address after /subnets/: the number, then the name ("64-chutes"); the number alone decides the page. */
export function subnetSlug(netuid: number, name: string): string {
  const words = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return words ? `${netuid}-${words}` : String(netuid);
}

/** The subnet number an address names, or null. */
export function slugNetuid(slug: string): number | null {
  const m = /^([1-9]\d{0,4})(?:-[a-z0-9-]*)?$/.exec(slug);
  return m ? Number(m[1]) : null;
}

/** A story's links, checked as the chain's are (https only), in the order they are shown. */
export function storyLinks(s: SubnetStory): { label: string; href: string }[] {
  return [
    ["Website", s.links.site],
    ["Guide", s.links.docs],
    ["Code", s.links.github],
    ["X", s.links.x],
  ].flatMap(([label, href]) => {
    const ok = href ? safeHttpsUrl(href) : null;
    return ok && label ? [{ label, href: ok }] : [];
  });
}
