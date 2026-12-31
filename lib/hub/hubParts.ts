// The members' hub, the Terminal's Analytics side since Dec 31, 2026, in three parts (Jesus, Dec 28, 2026: "Subnet screener should be on top of the hub" / "Priority should
// be on subnets and providing value there" / "On mobile I should have tabs segmented and more easily accessed"): every
// panel's name and anchor, in page order. One part shows (html[data-seg]), chosen in the switch at the top, and of it one
// panel at a time (html[data-panel]), chosen in the row under it, as an app's screens: on phones since Dec 28, 2026, on
// every screen since Dec 29 ("bittensor hub needs to be segmented I reckon"; it was one page of eleven thousand pixels
// with a list of its panels in the sidebar). What Trade and the pages beside it say as well is not here twice (Dec 31): the
// screener is the one subnet table (subnets/_views/SubnetsView.tsx), trending subnets are the Trending page, and their old
// addresses open the first panel. Pure: no run-time imports.

export type PartKey = "subnets" | "tao" | "market";
export type HubPart = { key: PartKey; label: string; /** Where the part starts on the page. */ at: string; panels: readonly { id: string; label: string; /** Its name in the row of panels. */ short?: string }[] };

export const PARTS: readonly HubPart[] = [
  {
    key: "subnets",
    label: "Subnets",
    at: "subnets",
    panels: [
      { id: "rotation", label: "Where the money is moving", short: "Money flow" },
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

/** Anchors no list shows, and the panel each is about: the parts' own (their first panel), and old links that still land. */
const ALSO: Readonly<Record<string, string>> = {
  top: "rotation",
  subnets: "rotation",
  screener: "rotation",
  trending: "rotation",
  "sentiment-btc": "rotation",
  bittensor: "tao",
  announcements: "tao",
  taobtc: "tao",
  taoperp: "tao",
  sentiment: "crypto-heatmap",
  "ac-cycle": "attention",
  "ac-law": "attention",
  "ac-boom": "attention",
  "ac-proof": "attention",
};
const PART_AT: Readonly<Record<string, PartKey>> = Object.fromEntries(PARTS.flatMap((p) => p.panels.map((x) => [x.id, p.key])));

/** Every anchor's panel, and its part. */
export const PANEL_OF: Readonly<Record<string, string>> = { ...Object.fromEntries(Object.keys(PART_AT).map((id) => [id, id])), ...ALSO };
export const PART_OF: Readonly<Record<string, PartKey>> = Object.fromEntries(Object.entries(PANEL_OF).map(([id, panel]) => [id, PART_AT[panel]]));

/**
 * Run at the page's start, before anything is drawn: the panel the address names and its part (html[data-panel],
 * html[data-seg]), and from then on the one a link is about, shown before the browser looks for it. That panel is the only
 * one on screen (parts.css), so the change is never animated. It runs in the Terminal's layout, so going from Trade to
 * Analytics finds its panel named, the one last looked at.
 */
export function partsScript(): string {
  return `(function(d){var m=${JSON.stringify(PANEL_OF)},r=${JSON.stringify(PART_AT)},s=function(h){var x=m[h.slice(1)||"top"],n=x&&x!==d.dataset.panel;if(n){d.dataset.panel=x;d.dataset.seg=r[x];d.style.scrollBehavior="auto";setTimeout(function(){d.style.scrollBehavior=""},200)}return n};s("");s(location.hash);addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(a)s(a.getAttribute("href"))},true);addEventListener("hashchange",function(){var e=s(location.hash)&&document.getElementById(location.hash.slice(1)||"top");if(e)e.scrollIntoView()})})(document.documentElement)`;
}
