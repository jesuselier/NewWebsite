# Swarm data hub: notes

The free data hub that replaces the pitch as joinswarm.ai's home page. Built Dec 2, 2026 on the `hub-dashboard`
worktree (two builders, a three-lens review, then a fix pass), committed as db9fe68 and merged with the Black Friday
pitch update in 20e2491.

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

whaletrades.io gave the structure and density only (sidebar, price strip, a grid of panels that each name their
source and update time, a sale button at the bottom). Its look, words, logo and code were not used.

## What was built

| URL | What |
|---|---|
| joinswarm.ai/ | the hub (ISR page `/swarm/hub`, host rewrite in `next.config.ts`) |
| joinswarm.ai/join | the pitch page with the Black Friday copy (`public/swarm-site/index.html`; canonical and og:url say /join) |
| joinswarm.ai/terms, /privacy, /refunds | unchanged |
| joinswarm.ai/swarm, /swarm/hub, /index.html | 308 to / ; /swarm-site/index.html 308 to /join |
| martinezaccess.com/swarm, /swarm/hub | 307 to joinswarm.ai (the site itself is unchanged) |
| Vercel preview URL /swarm/hub | the hub (previews have no Swarm host); /swarm shows the pitch |

The page:
- **Sidebar** (phones: a top bar with a Menu): the Swarm mark, links to the three sections, **Join Swarm** to /join
  (same tab), JM Crypto on YouTube, @JesusMartinez on X, and the line "Swarm is education and research, not financial
  advice."
- **Price strip and 01 Market pulse**: BTC, ETH, SOL, TAO and HYPE on Hyperliquid (mark price, 24h change, funding per
  hour and per year, open interest in USD and coins), totals for all listed core Hyperliquid perps (open interest, 24h
  volume, market count), and the Crypto Fear and Greed Index with "Data from alternative.me" right beside the number.
- **02 Whale tracker**: long vs short notional per coin and the 25 largest open positions (10 shown, "Show all 25")
  among the 150 largest active accounts on Hyperliquid's public leaderboard (the HLP vaults excluded): coin, side,
  notional, entry, mark, unrealized PnL, leverage, liquidation price, short address linking to Hyperliquid's explorer.
- **03 Bittensor hub**, read from the chain itself: network tiles (TAO price, TAO issued, emission a day and net of
  recycling, next halving as a labelled projection, root vs subnet pools, subnet slots), a deregistration watch (the
  five unprotected subnets with the lowest EMA price, checked against the chain's own `get_subnet_to_prune`), and a
  sortable screener of every subnet (market cap, price in TAO and USD, pool, emission share, price vs EMA, flags,
  protection).
- **Black Friday CTA** at the bottom. Until 2026-12-04T05:00:00Z: "Black Friday", struck "$99/mo", gold "$49.99/mo",
  "until launch day, Dec 4", Join Swarm to the early bird. From that instant: "$99/mo", Join Swarm to Swarm Monthly.
  The visitor's clock flips it exactly (a head script, also in an open tab); readers without JavaScript see the
  server's state; a page rendered after the instant carries only the regular offer. No countdown.
- Every panel names its source and says how old its data is; stale data turns muted with a Refresh button; data past
  its limit, or a source that did not answer, reads "Unavailable" with the numbers hidden. Every metric has a short
  definition under "How these numbers are measured".

Brand rules (docs/swarm-brand.md): gold only on the logo's core cell, one gold button and one gold number per view. The
sidebar or top-bar Join Swarm is gold while the bottom CTA is off screen and turns to the outline style while the CTA's
gold button is on screen (without JavaScript only the CTA button is gold). The only gold number is $49.99/mo. No green
or red; changes carry a sign and a drawn triangle. No em or en dashes in visible copy. The Whop Pixel (once, in head)
and Vercel Analytics load exactly as on the pitch page.

## Sources and licences

| Source | Used for | Licence position (checked Nov 21 and Dec 2, 2026) |
|---|---|---|
| Hyperliquid public API: `api.hyperliquid.xyz/info` (`metaAndAssetCtxs`, `vaultDetails`, `clearinghouseState`) and the leaderboard file on `stats-data.hyperliquid.xyz` | Market pulse, whale tracker, the page's TAO/USD price | Public on-chain data; no licence or restriction on API data was found (its legal pages did not load, so low but not zero risk). Shown with the name only, no Hyperliquid logo. |
| The Bittensor chain, read ourselves over JSON-RPC from Opentensor's public nodes (`entrypoint-finney`, fallback `lite`, archive for net issuance) | Bittensor hub | Public blockchain data read directly; no third-party licence involved. |
| alternative.me Crypto Fear and Greed Index (`api.alternative.me/fng/`) | Fear and greed panel | Allowed: "Commercial use is allowed as long as the attribution is given right next to the display of the data." The attribution sits next to the number. |

Not used, on purpose: Taostats (written consent needed to show its API data), CoinGecko free tier (no commercial use),
DefiLlama (personal, non-commercial), CoinGlass (commercial from $379/mo and written consent), Binance (Vision datasets
ban paid newsletters; the API blocks US servers). `tests/hub-guards.test.mjs` fails if any of them is named in the
hub's code. No API keys are needed.

## Refresh cadence

All reads happen on the server (`lib/hub/sources.ts`), each in one `unstable_cache` entry shared by every visitor; the
page is ISR (`revalidate = 60`, `maxDuration = 60`), so visitors never call a source.

| Data | Cached for | Fresh / stale / Unavailable after | Cost per refresh |
|---|---|---|---|
| Market pulse (one `metaAndAssetCtxs`) | 60 s | 3 min / 15 min | weight 20 |
| Whale positions (150 `clearinghouseState`, 6 at a time, 20 s budget per refresh) | 60 s | 3 min / 15 min | weight 300 (Hyperliquid allows 1,200 a minute per IP) |
| Whale list (leaderboard file with ETag, HLP vault list) | 1 h | list may lag at most 24 h | one 39 MB download a cold hour |
| Bittensor snapshot (3 POSTs pinned to one finalized block) | 5 min | 15 min / 60 min | 1 s between POSTs, 35 s budget |
| Bittensor net issuance (archive node) | 1 h | hidden when older than 6 h | 4 small POSTs |
| Fear and greed | 1 h | 36 h / 72 h (the index is daily) | 1 GET |

Failure handling: a failed refresh keeps the last good entry with its original time, so the panel reads stale and then
"Unavailable"; it never shows a guess. The Bittensor section uses Hyperliquid's TAO price only while the pulse is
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
  pitch, routing table, Hyperliquid and alternative.me parsers on real fixtures, the Bittensor decoder on a recorded
  chain read, screener sorting, and guards (no banned sources, no dashes, pure modules stay pure).
- `HUB_FAIL=pulse,whales,fng,bittensor npx next start` (ignored on Vercel) renders the Unavailable states.
- Launch Chrome with `--no-proxy-server` as well as the host mapping below; through this environment's proxy a mapped
  https URL can still reach the live site. Check redirects that leave the host (martinezaccess.com/swarm) with curl.
- Browser checks must block the Whop Pixel: the review scripts use `scratchpad/hub/test/lib.mjs`, which maps
  www.joinswarm.ai to 127.0.0.1:3476 and blocks t.whop.tw. Never open the live joinswarm.ai or whop.com from a test.
- Data checks: `scratchpad/hub/b1/compare.mjs` (pulse, whales, fear and greed against a direct read) and
  `scratchpad/hub/fixer/compare-bt.mjs` (every Bittensor number against an independent chain read pinned to the page's
  block).
- On production after deploy: `curl -sI https://www.joinswarm.ai/` shows `x-vercel-cache` / `x-nextjs-cache` and
  `s-maxage=60`; `curl -s -H "RSC: 1" https://www.joinswarm.ai/` answers `text/x-component`; the hourly leaderboard
  download (about 140 MB of memory) fits the function.

## Before and at launch (Friday, Dec 4, 12:00 AM ET)

The Whop steps are in `a-core-glow/NOTES.md` ("What Jesus must do", item 2) and `LAUNCH-CHECKLIST.md` item 1: admit
all waitlist entries and check for failed cards, make Swarm Monthly visible, archive the $49.99 plan (not hide it, and
not edit its price), check its direct link logged out, and add Swarm Monthly to affiliates.

Pages rendered after the instant drop the sale row by themselves; nothing needs deploying. At about 12:01 AM ET, load
the hub twice a minute apart so the cached copy regenerates for readers without JavaScript.

## Phase 2 (not in v1)

Needs storage (a Vercel cron writing each 5-minute Bittensor snapshot, about 25 KB, to KV, Blob or Postgres):
- 24 h and 7 d alpha price change and sparklines; 24 h subnet volume (from the lifetime counter); net TAO flows per
  subnet and emission share trends;
- time on the deregistration line, speed of the gap closing, slot fill rate and a projected pruning start; new-subnet
  and deregistration events; a history of the halving projection; chain oracle vs Hyperliquid TAO basis.

Needs a WebSocket worker plus a store: largest recent whale fills; a registration and deregistration alert feed.

No storage needed: slippage quotes per subnet (`sim_swap`, a v1.5 candidate); emission gate distance; HIP-3 builder
market totals; funding history charts.

Needs a licensed source: liquidations, ETF flows, cross-exchange open interest, coin sentiment and heatmaps.

Other: one page per subnet; calculators; a members area behind Whop sign-in (`research/gating.md`); a "Free data hub"
link from the pitch page back to the hub.
