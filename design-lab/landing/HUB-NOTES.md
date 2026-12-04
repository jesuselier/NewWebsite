# Swarm data hub: notes

The free data hub that replaces the pitch as joinswarm.ai's home page. Built Dec 2, 2026 on the `hub-dashboard`
worktree (two builders, a three-lens review, then a fix pass), committed as db9fe68 and merged with the Black Friday
pitch update in 20e2491.

**v2, the chart-led page (Dec 2, 2026).** Jesus on v1: "market pulse is really messy and unnecessary" / "we need more
graphics, charts" / "real ones" / "make sure it has clarity work". v2 drops the price strip, Market pulse and the fear
and greed card (alternative.me leaves the page and the code) and the Bittensor network panel, and becomes two
chart-led sections: 7 hand-built SVG charts (no chart library) and 2 tables, every chart answering one plain question
with a one-line answer computed from the data, hover, keyboard focus and a table view. The build spec is
`scratchpad/hub2/BUILD-SPEC.md`; the chart palette is `app/(swarm)/swarm/hub/viz-tokens.css` (validated, rules in
`scratchpad/hub2/palette/PALETTE.md`). Built in three stages: a shared foundation (loaders, chart layer, page skeleton),
then the whale and Bittensor sections in parallel.

## What Jesus asked for

> "I was thinking of converting the main page into an analytics dashboard of things I'm ionterested in, like
> https://whaletrades.io/ and then having a CTA at the bottom for the black friday sale that just has the slash 99 a
> month to 49 a month. join swarm button on left hand side that take u to a page that doe sa pitch like it and a data
> hub that's free to use"

His answers to the follow-up questions:
- Version 1 shows **Market pulse**, **Hyperliquid whale tracker** and **Bittensor hub** (no trading tools).
- The Vercel project is on Pro ("Pro already").
- The sale: $99/mo struck, **$49.99/mo** (Whop's early bird plan `plan_s0q2KX44Mir3X`,
  https://whop.com/swarmai/earlybirdvip/) "until launch day, Dec 4". From Dec 4, 12:00 AM ET
  (2026-12-04T05:00:00Z): $99/mo, https://whop.com/swarmai/swarm-monthly/ ("Swarm Monthly", $99 every 30 days, hidden
  on Whop until he makes it visible). Members who join at $49.99 keep it while subscribed.
- **Dec 3, 2026: extended.** "were gonna extend the black friday sale as more of a year end sale so december 31st itll
  end": the Year End Sale, $49.99/mo "through Dec 31" on the same early bird link; $99/mo on Swarm Monthly from Fri
  Jan 1, 2027, 12:00 AM ET (2027-01-01T05:00:00Z). Launch day stays Dec 4 but changes nothing on the hub.

whaletrades.io gave the structure and density only (sidebar, price strip, a grid of panels that each name their
source and update time, a sale button at the bottom). Its look, words, logo and code were not used.

## What was built

| URL | What |
|---|---|
| joinswarm.ai/ | the hub (ISR page `/swarm/hub`, host rewrite in `next.config.ts`) |
| joinswarm.ai/join | the pitch page with the Year End Sale copy (`public/swarm-site/index.html`; canonical and og:url say /join) |
| joinswarm.ai/terms, /privacy, /refunds | unchanged |
| joinswarm.ai/swarm, /swarm/hub, /index.html | 308 to / ; /swarm-site/index.html 308 to /join |
| martinezaccess.com/swarm, /swarm/hub | 307 to joinswarm.ai (the site itself is unchanged) |
| Vercel preview URL /swarm/hub | the hub (previews have no Swarm host); /swarm shows the pitch |

The page:
- **Sidebar** (phones: a top bar with a Menu): the Swarm mark, links to the two sections, **Join Swarm** to the pitch at the
  top, /join (same tab; Jesus, December 3, 2026: readers see what Swarm is first, then the pitch's buttons lead to its checkout), JM Crypto on YouTube, @JesusMartinez on X, and the line "Swarm is education and research, not financial
  advice."
- **01 Whale tracker** (the 150 largest active accounts on Hyperliquid's public leaderboard, HLP excluded):
  Liquidation levels (whale notional per band of liquidation price, BTC / ETH / SOL / HYPE, with the 30-day price path
  on the same price axis), Long vs short by coin (diverging bars), Top traders over 30 days (ranked PnL bars and what
  each holds now), and the 25 largest open positions (v1 table).
- **02 Bittensor hub**: TAO price (Hyperliquid daily candles and volume, 30D / 90D / 1Y / ALL, the first halving
  marked), Largest subnets over 30 days (ten small multiples on one % scale, from the archive node), Emission share (top
  15 plus Other), Deregistration watch (a dot plot of EMA price from the next-out line, checked against the chain's own
  `get_subnet_to_prune`), and the sortable Subnet screener (v1 plus 7D, 30D and a 30-day line).
- **Year End Sale CTA** at the bottom (Black Friday until Dec 3). Until 2027-01-01T05:00:00Z: "Year End Sale", struck
  "$99/mo", gold "$49.99/mo", "through Dec 31", Join Swarm to /join. From that instant (the same one as the
  pitch page's ENDED state, when the checkout there moves to Swarm Monthly): "$99/mo", the same link.
  The hub's Join Swarm links carry the hub URL's own `utm_*` and `?a=` parameters (`withCampaign` in
  `lib/hub/links.ts`, applied by HubClient after load), so a campaign or affiliate link to joinswarm.ai/ still reaches
  the checkout's attribution and affiliate code: /?a=partner1 makes the buttons /join?a=partner1.
  The visitor's clock flips it exactly (a head script, also in an open tab); readers without JavaScript see the
  server's state; a page rendered after the instant carries only the regular offer. No countdown.
- Every panel names its source and says how old its data is; stale data turns muted with a Refresh button; data past
  its limit, or a source that did not answer, reads "Unavailable" with the numbers hidden. Every metric has a short
  definition under "How these numbers are measured".

Brand rules (docs/swarm-brand.md): gold only on the logo's core cell, one gold button and one gold number per view. The
sidebar or top-bar Join Swarm is gold while the bottom CTA is off screen and turns to the outline style while the CTA's
gold button is on screen (without JavaScript only the CTA button is gold). One gold number per view: the TAO price "Now"
in the Bittensor view (muted while stale), $49.99/mo in the CTA's; gold is never a chart mark, fill, line or key.
Chart marks use the validated teal / brick coral pair for long / short and up / down (v1 said "no green or red"; v2
allows the pair for marks only); text never wears a data colour, and changes in text carry a sign and a drawn
triangle. Top traders' PnL bars are blue (--viz-cat-1, the page's single-series colour), not teal: in the review a
first-time reader took teal bars beside the long vs short chart to mean "top traders are long" when they were all
short (the spec had accepted teal as a deviation; flagged here for Jesus). No dashed lines. No em or en dashes in visible copy. The Whop Pixel (once, in head)
and Vercel Analytics load exactly as on the pitch page.

Review fixes after the five-lens review (Dec 2, 2026), the decisions worth knowing:
- Every chart's answer names what is drawn: the TAO tiles and answer say "highest / lowest trade" (wicks), and the
  chart labels both at every width (on the close line, a dot at the wick joined to that day's close); the jargon line
  and footnote follow candles or line and the range (the halving sentence only at 1Y and ALL).
- Liquidation answer: nearest band on each side with its size, plus the biggest band on each side; the ladder labels
  those first (on phones too), then the rest by size.
- Scope said wherever whale totals appear: crypto perps on Hyperliquid's main market only. The same 150 accounts hold
  about $1.2B more on builder-deployed (HIP-3) markets such as xyz:SP500, which are not read. Reading the xyz dex too
  would cost about 150 more `clearinghouseState` calls a minute (about 56% of the 1,200 weight limit, over the 50%
  rule in section 7 of DATA.md): Jesus's call.
- Touch: nothing is selected while a finger is down; a tap shows the tooltip, a sideways drag scrubs, a scroll that
  starts on a chart changes nothing. On touch and narrow plots the card sits above or below the tapped row.
- Server variants: three design widths (full 1,000 / 760 / 324, half 700 / 520 / 324; the spec named two). Panel
  widths fall in three groups (side by side at 1,440, stacked on tablets and 1,024 to 1,366 px laptops, phones); with
  two, a chart drawn far from its width scales its text and height until hydration. 324 is the plot on a 390 phone,
  700 keeps the half-panel middle variant stacked like the hydrated chart on tablets. Cost measured Dec 3: the middle
  variants are 62 KB of the 948 KB page HTML (7 KB of 146 KB gzipped); without them the liquidation chart at a 1,024
  px laptop would first paint 275 px tall against 420 px once laid out (361 px with them). The page HTML is still over
  the spec's 400 KB line: 397 KB of it is the inline RSC payload and about 200 KB the screener's 132 server rendered
  rows; that is the open page weight item, not the variants. Dec 4 (v4, after the two heatmaps and The Attention Cycle):
  the page HTML is 1.29 MB (227 KB gzipped) and the RSC payload 460 KB; the crypto heatmap is 76 KB of the HTML (three
  server variants of up to 179 tiles and its 179-row table), its props (about 17 KB) travel once.
- One rounding per number: screener and multiples props carry the chain's values exactly (rounding to 4 significant
  digits first made about 1 in 20 changes read 0.1 point off). The crypto heatmap's props carry the 24H change as
  computed too (6 digits made KAS -2.62499% read -2.63%). Protection days read with one decimal everywhere.
- Each panel header's age is "22:52 UTC" in the server HTML (no longer than the relative "under 1 min ago" that
  replaces it), with that width reserved on phones, so hydration no longer shifts the first panel.
- Deregistration watch: the right-hand columns carry headers in the chart ("EMA VS SN40", and on wide plots
  "PROTECTION LEFT"); the table view lists the protected subnets the chart draws before the line itself.
- The TAO chart's highest and lowest trade labels and the volume caption sit on a surface plate, so a gridline or
  the halving line never shows between their words.

## Sources and licences

| Source | Used for | Licence position (checked Nov 21, Dec 2 and Dec 4, 2026) |
|---|---|---|
| Hyperliquid public API: `api.hyperliquid.xyz/info` (`metaAndAssetCtxs`, `vaultDetails`, `clearinghouseState`, `candleSnapshot`) and the leaderboard file on `stats-data.hyperliquid.xyz` | Whale tracker, TAO price chart, the page's TAO/USD price, the Crypto heatmap (every listed perp on the main market with 24h volume, from one `metaAndAssetCtxs` a minute, by Hyperliquid's own names; k perps such as kPEPE are 1,000 units) and The Attention Cycle's AXS and GALA round trips (the same read's AXS and GALA marks, timed to it) | Public on-chain data; no licence or restriction on API data was found (its legal pages did not load, so low but not zero risk). Shown with the name only, no Hyperliquid logo; the heatmap shows no coin logos. |
| The Bittensor chain, read ourselves over JSON-RPC from Opentensor's public nodes (`entrypoint-finney`, fallback `lite`, `archive` for the 30-day alpha price history) | Bittensor hub | Public blockchain data read directly; no third-party licence involved. |
| alternative.me Crypto Fear & Greed Index: `api.alternative.me/fng` (every reading, hourly; `lib/hub/fng.ts`, `sources-sentiment.ts`) | Bitcoin sentiment (back since v3) | Its terms allow use "as long as the attribution is given right next to the display of the data": the panel's header names alternative.me and the info disclosure links its index page. |

Not used, on purpose: Taostats (written consent needed to show its API data), CoinGecko free tier (no commercial use),
CoinPaprika (the free plan is for personal use only; showing its data to customers needs its Enterprise plan; removed on
Dec 4, 2026, the heatmap and the round trips moved to Hyperliquid), DefiLlama (personal, non-commercial), CoinGlass
(commercial from $379/mo and written consent) and Binance (Vision datasets ban paid newsletters; the API blocks US
servers). `tests/hub-guards.test.mjs` fails if any of them is named in the hub's code (`app/(swarm)/`, `lib/hub/`), and
only allows the data hosts above. No API keys are needed. One CoinGecko read of Dec 4, 2026
(`tests/fixtures/hub/ac-coingecko-2026-12-04.json`) is a test-only cross-check of the thesis's AXS and GALA lows and
peaks (`tests/hub-attention.test.mjs`): it is never shown, and the page's figures are the thesis's own.

## Refresh cadence

All reads happen on the server (`lib/hub/sources.ts`), each in one `unstable_cache` entry shared by every visitor; the
page is ISR (`revalidate = 60`, `maxDuration = 60`), so visitors never call a source.

| Cache key | Data | Cached for | Fresh / stale / Unavailable after | Cost per refresh |
|---|---|---|---|---|
| `hub-marks-v3` | every listed perp on the main market with a mark: name, mark, mark 24h ago, 24h volume and open interest (each null when unreadable, so one bad field never takes a mark away), and how many perps are listed (one `metaAndAssetCtxs`; about 19 KB, 179 of 179 on Dec 4, 2026); read by the TAO "Now", the Crypto heatmap and The Attention Cycle's AXS and GALA round trips | 60 s | 3 min / 15 min | weight 20 |
| `hub-whale-candidates-v2` | whale list and top 15 traders by 30-day PnL (leaderboard file with ETag, HLP vault list) | 1 h | list may lag at most 24 h | weight 20; one 39 MB download a cold hour |
| `hub-whales-v2` | positions, long vs short, four liquidation ladders, top traders' holdings (`clearinghouseState` for the 150 plus up to 15 traders, 6 at a time, 20 s budget) | 60 s | 3 min / 15 min | weight up to 330 |
| `hub-hl-tao-1d-v1` | TAO daily candles since listing (1 `candleSnapshot`) | 5 min | 15 min / 6 h | weight about 37 |
| `hub-bittensor-v2` | Bittensor snapshot (3 POSTs pinned to one finalized block) | 5 min | 15 min / 60 min | 1 s between POSTs, 35 s budget |
| `hub-bt-history-v2` | the 30-day alpha price history's head: the archive head (20 blocks behind its finalized tip) and the 30D, 7D and 1D anchor prices (about 7 POSTs, about 12 KB; tag `hub-bt-history`, so a `hub-bittensor` revalidation never forces it) | 1 h | 3 h / 30 h | 30 s budget |
| `hub-bt-day-v1` | one day block's alpha prices (a multiple of 7,200; about 3 KB each, 30 in use, one new a day), joined with the head at render time | never (a finalized block never changes) | with the history | 2 POSTs when cold, 25 s budget; a render waits 15 s at most for missing days (gaps meanwhile), a failed day is asked again after 5 min. Read at the top level, outside the hourly entry: an `unstable_cache` called inside another one skips the Data Cache, so every day would be read again every hour |

The sentiment, subnet screener and top trader entries are listed in the headers of `lib/hub/sources-sentiment.ts`,
`sources-subnets.ts` and `sources-traders.ts`.

Hyperliquid in steady state: about 358 weight a minute per IP from this table (20 + 330 + 7.4 + 0.3), 30% of the 1,200
limit (kept under 50% because Vercel egress IPs are shared); the BTC daily candles add about 1 a minute, and the top
traders' reads at most 400 a minute per server instance (`sources-traders.ts`). Every entry is checked against 1.8 MB
before it is cached (Next refuses Data Cache items over 2 MB). Largest measured in the local Data Cache on Dec 4, 2026:
a top trader's funding part (`hub-trader-fund-v1`, up to about 190 KB), then the TAO daily candles (about 54 KB), the
chain snapshot (about 43 KB) and the whale positions (about 40 KB); the marks entry is about 19 KB.

Failure handling: a failed refresh keeps the last good entry with its original time, so the panel reads stale and then
"Unavailable"; it never shows a guess. The Bittensor section uses Hyperliquid's TAO price only while the marks are
fresh; otherwise the chain's own TAO/USD oracle (labelled), otherwise n/a. When the CDN hands a visitor an old copy of
the page (after a quiet spell), the browser asks for a newer one at 4, 10, 20, 35 and 60 s and too-old panels read
"Updating" meanwhile, then "Unavailable" if nothing newer came.

## Files

New:
- `app/(swarm)/layout.tsx`, `app/(swarm)/swarm.css`: the Swarm root layout (clock script, Whop Pixel, analytics, fonts).
- `app/(swarm)/swarm/hub/page.tsx`, `hub.css`, `_components/` (Sidebar, Pulse, Whales, BittensorSection, Screener,
  SaleCta, Footer, Section, Num, PanelShell, FreshStrip, RefreshButton, ShowMore, HubClient, clock).
- `lib/hub/`: `sources.ts` (server only: every fetch and cache), `chain.ts` (Bittensor JSON-RPC reader), and pure
  modules `hyperliquid.ts`, `bittensor.ts`, `screener.ts`, `fng.ts`, `sale.ts`, `pixel.ts`, `links.ts`, `format.ts`,
  `freshness.ts`, `definitions.ts`, `types.ts`.
- `tests/hub-*.test.mjs` and `tests/fixtures/hub/` (trimmed real answers; `bt-rpc.json.gz` is a recorded chain read).
- This file.

v2 (Dec 2, 2026): `Pulse.tsx`, `FreshStrip.tsx`, `lib/hub/fng.ts` and its test and fixture are deleted. New: the chart
layer `lib/hub/viz/` (`scale.ts`, `marks.ts`, `model.ts`) and `_components/charts/` (`ChartPanel`, `ChartFigure`,
`ChartSvg`, `ChartTip`, `Legend`, `Seg`, `TableView`, `ChartSlot`, `useChartWidth`, `useSourceState`, and one component
per chart), one pure layout per chart in `lib/hub/charts/`, the loaders' transforms `lib/hub/liquidation.ts`,
`topTraders.ts`, `candles.ts`, `btHistory.ts`, `readAlphaHistory` in `chain.ts`, `viz-tokens.css` (the palette, verbatim)
and per-section chart styles `charts-whales.css`, `charts-bittensor.css`; the Dec 2 fixtures in `tests/fixtures/hub/`
(`*-2026-12-02.*`, `bt-alpha-prices-9636512.hex`). `tsconfig.json` allows `.ts` import paths so pure modules can import
each other and still load in the Node tests.

Changed: `next.config.ts` (host rewrites and redirects for / and /join, catch-all exclusion), `app/(swarm)/swarm/sitemap.xml/route.ts`,
`scripts/build-swarm-site.mjs` line 22 (index.html now maps to /join), `design-lab/landing/a-core-glow/index.html`
line 22 (og:url, head only), `design-lab/landing/swarm-site/structured-data.json` lines 37 and 38, the regenerated
`public/swarm-site/index.html` and `lib/swarm-pages.json`, `README.md`, `package.json` and `package-lock.json` (two
exact server-only packages: `@polkadot-api/substrate-bindings@0.21.2`, `@polkadot-api/metadata-builders@0.15.2`, MIT).

The merge with the pitch page's own changes (20e2491) conflicted only in the generated `lib/swarm-pages.json`; the
generated files were rebuilt with `node scripts/build-swarm-site.mjs`.

## How to run the checks

```sh
node scripts/build-swarm-site.mjs && npm run lint && npm test && npm run build
nohup npx next start -p 3475 > next3475.log 2>&1 &     # stop: fuser 3475/tcp, then kill that PID
```

- Unit tests (`npm test`): formatters, freshness bands, sale switch and clock script, Pixel and analytics match the
  pitch, routing table, Hyperliquid parsers on real fixtures, the loaders' transforms on the Dec 2 reads
  (`hub-loaders`), the chart geometry (`hub-viz-geometry`), each chart's layout, the Bittensor decoder on a recorded
  chain read, screener sorting, and guards (no banned sources, no dashes, no dashed lines, no gold in charts, pure
  modules stay pure).
- `HUB_FAIL=marks,whales,tao,bittensor,bthist,sentiment npx next start` (ignored on Vercel) renders the Unavailable states.
- Launch Chrome with `--no-proxy-server` as well as the host mapping below; through this environment's proxy a mapped
  https URL can still reach the live site. Check redirects that leave the host (martinezaccess.com/swarm) with curl.
- Browser checks must block the Whop Pixel: the review scripts use `scratchpad/hub/test/lib.mjs`, which maps
  www.joinswarm.ai to 127.0.0.1:3476 and blocks t.whop.tw. Never open the live joinswarm.ai or whop.com from a test.
- Data checks (v1; v2 extends them per BUILD-SPEC section 10): `scratchpad/hub/b1/compare.mjs` (whales against a direct read) and
  `scratchpad/hub/fixer/compare-bt.mjs` (every Bittensor number against an independent chain read pinned to the page's
  block).
- On production after deploy: `curl -sI https://www.joinswarm.ai/` shows `x-vercel-cache` / `x-nextjs-cache` and
  `s-maxage=60`; `curl -s -H "RSC: 1" https://www.joinswarm.ai/` answers `text/x-component`; the hourly leaderboard
  download (about 140 MB of memory) fits the function.

## At launch (Fri Dec 4) and at the end of the Year End Sale (Fri Jan 1, 2027, 12:00 AM ET)

The Whop steps are in `a-core-glow/NOTES.md` ("What Jesus must do") and `LAUNCH-CHECKLIST.md` item 1. Dec 4: admit
all waitlist entries and check for failed cards, turn the waitlist off on the $49.99 plan, check its link logged out;
don't archive it, keep Swarm Monthly hidden. Jan 1: make Swarm Monthly visible, archive the $49.99 plan (not hide it,
and never edit its price), check both links logged out, and add Swarm Monthly to affiliates.

The hub changes only on Jan 1. Pages rendered after that instant drop the sale row by themselves; nothing needs
deploying. At about 12:01 AM ET on Jan 1, load the hub twice a minute apart so the cached copy regenerates for readers
without JavaScript.

## Phase 2 (not in v1)

Needs storage (a Vercel cron writing each 5-minute Bittensor snapshot, about 25 KB, to KV, Blob or Postgres):
- 24 h and 7 d alpha price change and sparklines; 24 h subnet volume (from the lifetime counter); net TAO flows per
  subnet and emission share trends;
- time on the deregistration line, speed of the gap closing, slot fill rate and a projected pruning start; new-subnet
  and deregistration events; a history of the halving projection; chain oracle vs Hyperliquid TAO basis.

Needs a WebSocket worker plus a store: largest recent whale fills; a registration and deregistration alert feed.

No storage needed: slippage quotes per subnet (`sim_swap`, a v1.5 candidate); emission gate distance; HIP-3 builder
market totals.

The 500-account liquidation map (BUILD-SPEC 6.1, Open question 1, not built): ranks 151 to 500 read in five slices of
70, one a minute, each under its own rolling cache key, which needs a peek-capable store (an AsyncLocalStorage flag or
Vercel KV / Blob) so that reading the other slices never refetches. v2 ships the 150-account map.

Needs a licensed source: liquidations, ETF flows, cross-exchange open interest, coin sentiment, and a spot market heatmap
or coin logos (the Crypto heatmap shows Hyperliquid perps by name only).

Other: one page per subnet; calculators; a members area behind Whop sign-in (`research/gating.md`); a "Free data hub"
link from the pitch page back to the hub.
