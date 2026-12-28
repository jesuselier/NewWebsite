// The members' hub in three parts (Jesus, Dec 28, 2026: "Subnet screener should be on top of the hub" / "Priority should
// be on subnets and providing value there" / "On mobile I should have tabs segmented and more easily accessed"): every
// panel's name and anchor, in page order. The sidebar lists them; a phone shows one part at a time (html[data-seg]),
// switched in the top bar, with that part's panels as a row of links under it. Pure: no run-time imports.

export type PartKey = "subnets" | "tao" | "market";
export type HubPart = { key: PartKey; label: string; /** Where the part starts on the page. */ at: string; panels: readonly { id: string; label: string; /** Its name in the phone's row. */ short?: string }[] };

export const PARTS: readonly HubPart[] = [
  {
    key: "subnets",
    label: "Subnets",
    at: "subnets",
    panels: [
      { id: "screener", label: "Subnet screener", short: "Screener" },
      { id: "trending", label: "Trending subnets", short: "Trending" },
      { id: "subnet-heatmap", label: "Subnet heatmap", short: "Heatmap" },
      { id: "sumprices", label: "Sum of subnet prices", short: "Sum of prices" },
      { id: "flows", label: "Stake flow" },
      { id: "shorts", label: "Subnet shorts", short: "Shorts" },
      { id: "subnets30d", label: "Largest subnets", short: "Largest" },
      { id: "emission", label: "Emission share", short: "Emission" },
      { id: "dereg", label: "Deregistration watch", short: "Deregistration" },
    ],
  },
  {
    key: "tao",
    label: "TAO",
    at: "bittensor",
    panels: [
      { id: "tao", label: "TAO price", short: "Price" },
      { id: "supply", label: "Supply and halving", short: "Supply" },
      { id: "staking", label: "Staking" },
      { id: "dca", label: "TAO DCA", short: "DCA" },
    ],
  },
  {
    key: "market",
    label: "Market",
    at: "attention",
    panels: [
      { id: "attention", label: "The Attention Cycle", short: "Attention Cycle" },
      { id: "crypto-heatmap", label: "Crypto heatmap", short: "Crypto" },
      { id: "us-macro", label: "US macro" },
      { id: "exchanges", label: "Exchanges I use", short: "Exchanges" },
    ],
  },
];

/** Anchors no list shows: the parts' own, and old links that still land. */
const ALSO: Record<PartKey, readonly string[]> = {
  subnets: ["top", "sentiment-btc"],
  tao: ["bittensor", "announcements", "taobtc", "taoperp"],
  market: ["sentiment", "ac-cycle", "ac-law", "ac-boom", "ac-proof"],
};

/** Every anchor's part. */
export const PART_OF: Readonly<Record<string, PartKey>> = Object.fromEntries(PARTS.flatMap((p) => [p.at, ...p.panels.map((x) => x.id), ...ALSO[p.key]].map((id) => [id, p.key])));

/**
 * Run at the page's start, before anything is drawn: the part the address names, and from then on the part a link to a
 * panel is in, shown before the browser looks for the panel. Without JavaScript every part shows, one under the other.
 */
export function partsScript(): string {
  return `(function(d){var m=${JSON.stringify(PART_OF)},s=function(h){var p=m[h.slice(1)],n=p&&p!==d.dataset.seg;if(n){d.dataset.seg=p;d.style.scrollBehavior="auto";setTimeout(function(){d.style.scrollBehavior=""},200)}return n};d.dataset.seg="subnets";s(location.hash);addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(a)s(a.getAttribute("href"))},true);addEventListener("hashchange",function(){var e=s(location.hash)&&document.getElementById(location.hash.slice(1));if(e)e.scrollIntoView()})})(document.documentElement)`;
}
