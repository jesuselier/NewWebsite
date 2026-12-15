// The Fear & Greed panel's views (Dec 15, 2026; Jesus: "on fear & greed index part you should have a toggle there to go
// to some other key analytics, but not have people have to scroll down to do so"): the tabs at the top of the panel's
// body switch it in place between Fear & Greed (the server's first view), Hyperliquid's perps (charts/perps.ts) and
// ETH/BTC (charts/ethBtc.ts). The tabs are native radio buttons and the views are shown by CSS
// (charts-sentiment.css, one rule set per id here: the guard test keeps the two in step), so every view works without
// JavaScript and the page stays static. At most five views (the hub's rule), each with at most five tiles.
// Pure: no run-time imports.

export type SntView = {
  /** The radio's and the view's id ("snt-r-perps", data-v="perps"): letters only. */
  id: string;
  /** The tab's label and the panel's title while the view is shown. */
  label: string;
  /** A shorter tab label for the narrowest phones (the full one stays for screen readers). */
  short?: string;
};

export const SNT_VIEWS: readonly SntView[] = [
  { id: "fng", label: "Fear & Greed", short: "F&G" },
  { id: "perps", label: "Perps" },
  { id: "ethbtc", label: "ETH/BTC" },
];
