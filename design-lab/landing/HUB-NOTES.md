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
  Long vs short by coin (diverging bars), one panel. v2 also had Liquidation levels (whale notional per band of
  liquidation price; Market sentiment replaced it in v3) and v3 had Top traders and the largest open positions
  (removed Dec 4, 2026, see "Dec 4, 2026" below).
- **02 Bittensor hub**: TAO price (Hyperliquid daily candles and volume, 30D / 90D / 1Y / ALL, the first halving
  marked), Largest subnets over 30 days (ten small multiples on one % scale, from the archive node), Emission share (top
  5 bars scaled to the largest subnet, Other as a text row, since Dec 14, 2026), Deregistration watch (a dot plot of EMA price from the next-out line, checked against the chain's own
  `get_subnet_to_prune`), and the sortable Subnet screener (v1 plus 7D, 30D and a 30-day line; compact, with Vol 24h, Vol/Cap,
  Liquidity and Root Prop, since Dec 4, 2026).
- **Year End Sale CTA** at the bottom (Black Friday until Dec 3). Until 2027-01-01T05:00:00Z: "Year End Sale", struck
  "$99/mo", gold "$49.99/mo", "through Dec 31", Join Swarm to /join. From that instant (the same one as the
  pitch page's ENDED state, when the checkout there moves to Swarm Monthly): "$99/mo", the same link.
  The hub's Join Swarm links carry the hub URL's own `utm_*` and `?a=` parameters (`withCampaign` in
  `lib/hub/links.ts`, applied by HubClient after load), so a campaign or affiliate link to joinswarm.ai/ still reaches
  the checkout's attribution and affiliate code: /?a=partner1 makes the buttons /join?a=partner1.
  The visitor's clock flips it exactly (a head script, also in an open tab); readers without JavaScript see the
  server's state; a page rendered after the instant carries only the regular offer. No countdown.
- Every panel names its source. Its numbers keep their colours whatever their age, and a panel whose data is clearly
  old says so in one small muted note in its header ("updated 12 min ago"); "Unavailable" only for a source the server
  has never had an answer from (Dec 7, 2026, below). Every metric has a short definition under "How these numbers are
  measured".

Brand rules (docs/swarm-brand.md): gold only on the logo's core cell, one gold button and one gold number per view. The
sidebar or top-bar Join Swarm is gold while the bottom CTA is off screen and turns to the outline style while the CTA's
gold button is on screen (without JavaScript only the CTA button is gold). One gold number per view: the TAO price "Now"
in the Bittensor view, $49.99/mo in the CTA's; gold is never a chart mark, fill, line or key.
Chart marks use the validated teal / brick coral pair for long / short and up / down (v1 said "no green or red"; v2
allows the pair for marks only); text never wears a data colour, and changes in text carry a sign and a drawn
triangle. No dashed lines. No em or en dashes in visible copy. The Whop Pixel (once, in head)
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
  server variants of up to 179 tiles and its 179-row table), its props (about 17 KB) travel once. Dec 4, after The
  Attention Cycle's multiples-only rework (local build, live heatmap data): 1.31 MB (230 KB gzipped).
- One rounding per number: screener and multiples props carry the chain's values exactly (rounding to 4 significant
  digits first made about 1 in 20 changes read 0.1 point off). The crypto heatmap's props carry the 24H change as
  computed too (6 digits made KAS -2.62499% read -2.63%). Protection days read with one decimal everywhere.
- Each panel header's age is "22:52 UTC" in the server HTML (no longer than the relative "under 1 min ago" that
  replaces it), with that width reserved on phones, so hydration no longer shifts the first panel.
- Deregistration watch: the right-hand columns carry headers in the chart ("EMA VS SN40", and on wide plots
  "PROTECTION LEFT"); the table view lists the protected subnets the chart draws before the line itself.
- The TAO chart's highest and lowest trade labels and the volume caption sit on a surface plate, so a gridline or
  the halving line never shows between their words.

## The Attention Cycle: multiples only (Jesus, Dec 4, 2026)

Jesus's instruction, verbatim (Fri Dec 4, 2026):

> Don't include the round trip in the attention cycle thesis
> Also explain how activision and gaming stocks had a big boom from the pandemic attention
> U can just explain the multiples

This overrides the canon's "both halves" rule (attention-cycle-canon: never state the upside without the round trip)
for this section only. Nothing in it shows what came after a peak.

Removed: the cycle's step 6 "The round trip" and its coral node (the cycle is five steps, arrows 1 to 5 and back to
1, step 4 still teal, "Where it goes next" in the middle); the proof's round trip chips, the round trip bars and their
axis, the live AXS and GALA round trips (`liveRuns`, the Hyperliquid marks, the read time and the panel's freshness and
"Unavailable" state), Microsoft's $95.00 cash price and its SEC 8-K source. `page.tsx` no longer passes the marks read
to the section (`<AttentionSection />`), so **the Attention section no longer reads Hyperliquid** or anything else at
run time; the Hyperliquid row and the `hub-marks-v3` cache row above say so. The other sections still read the marks.

The section now (four panels, every figure a PERMANENT vault fact, cited on the page to the thesis):
- **The cycle** (full): five steps, labels unchanged. Its list view numbers only the five steps; "Where it goes next"
  sits after the list on its own line, so nothing reads as a sixth step.
- **The Law** (half): unchanged.
- **The pandemic gaming boom** (half, new, beside the Law; header source "Thesis, Newzoo"): steps 1 to 3 in numbers.
  Tiles: "Activision, Feb 2019" about $42 (roughly 800 laid off, record profits); "Games market, 2020" +$18.5B
  (Newzoo's forecast raised in 5 months); "Activision, Feb 2021" 2.46x (peak close $103.81; the day, Feb 12 2021, is
  in the info and table), so the boom leads with its multiple. A small chart under the unit "Games market forecast": Newzoo's 2019 forecast cut mid-year ($152.1B to
  $148.8B, coral) against its 2020 forecast raised in five months ($159.3B to $177.8B, teal). The info and table add
  the 52-week low ($39.85), Take-Two's two-year low ($84.41, Feb 2019), League of Legends Worlds 2020 (set a record on
  Riot's own average minute audience metric, 23.0M, record at the time), Unity's peak (4.04x its IPO price, computed)
  and Roblox's listing ($45 reference, Mar 10 2021) and peak ($141.60, Nov 22 2021), with no multiple. Placed before
  the proof because it is the thesis's order (steps 1 to 3, then the money's choice in step 4), and as a half beside
  the Law so the Law no longer stands alone in its row.
- **The 2021 proof** (full; header source "Thesis"): multiples only. Tiles in two captioned groups, "Stocks, the safe
  expression" (Activision 2.46x, Unity 4.04x) and "Tokens, the levered expression" (SAND 290x, AXS 1,333x, GALA
  6,123x), each with its start and peak as the second line; one log scale bar chart of all five (1x to 10,000x),
  stocks in categorical blue and tokens in violet, the groups also named in words. Four multiples are the vault's own
  (Activision's 2.46x is within the range "about $42" allows). Unity's 4.04x (210.00 / 52) is computed from the
  vault's prices and is marked so in its tooltip ("computed multiple"), the table ("4.04x, computed") and the info.

**For Jesus: a provenance choice (final pass, Dec 4, 2026).** The vault states no multiple for Roblox or Unity. A
multiple is shown only where the start is a price buyers paid: Unity's $52 IPO price qualifies (computed, marked).
Roblox's $45 was its direct listing's reference price, set before trading opened and not a price public buyers paid
on the exchange, so 141.60 / 45 = 3.15x would overstate what a buyer made. Roblox has no multiple anywhere (its
listing and peak are in the boom panel's info and table). To bring it back, add it to `RUNS` in
`lib/hub/attention.ts` and say so here.

Sources on the page: the info disclosures say every number is the thesis's verified data (Aug 7, 2026), the forecasts
are Newzoo's as reported there, and each start and peak is as the thesis states it: Activision's Feb 2019 price and
peak close, Unity's IPO price and peak, the tokens' 2020 lows and 2021 highs.

[DATA NEEDED] Take-Two's and EA's 2021 peaks are not in the vault, so they have no multiple (Take-Two shows only its
2019 low; EA's 2018 figure is a decline and is left out).

Files: `lib/hub/attention.ts` (rewritten), `lib/hub/charts/runUp.ts` and `forecast.ts` (new pure layouts),
`_components/AttentionSection.tsx` (rewritten), `_components/charts/AttentionRunUp.tsx` and `AttentionForecast.tsx`
(new), `StatTiles.tsx` and `stat-tiles.css` (an optional second line on a tile), `hub.css` and `lib/hub/viz/model.ts`
(the `cat2` key), `charts-attention.css`, `page.tsx`, `lib/hub/definitions.ts`, comments in `sources.ts`,
`hyperliquid.ts`, `types.ts`, `tests/hub-heatmap-market.test.mjs` and `tests/hub-hyperliquid.test.mjs`, and
`tests/hub-attention.test.mjs` (new guards: no round trip text or drawdown figure in any wording, "dropped",
"declined", "percent" and the like included; every number token anything displays is on an allowlist of the vault's
figures, its dates' days and years and the axis ticks; every string literal, template text and JSX text in the
section, its two clients and its two layouts meets the same checks; five steps; no marks dependency; both layouts
from 240 to 1,000 px). Final pass: the proof's table keeps its prices and dates whole (it fits from 390 px and scrolls
inside its own box at 320 px); in forced colours the proof's tokens and their key squares are GrayText, the stocks CanvasText.

## Dec 4, 2026: whales, heatmap colours, 1M, emission USD, compact screener

Six fixes merged on `hub-v5`, then the screener's new columns. Jesus's asks: remove Top traders and Largest open
positions; many subnet heatmap tiles were grey; 1M read n/a on every screener row; a USD amount next to the emission
TAO figures; "the subnet tracker needs to be more compact like this one is"; "also add vol 24h and root prop if you
can".

**Whale tracker.** Top traders and Largest open positions are removed; the section is Long vs short only (per-coin
long and short notional of the 150 largest accounts by account value, the HLP vault family excluded).
- `hub-whale-candidates-v3` (1 h): the leaderboard file (ETag memo) plus `vaultDetails` for the HLP exclusions; only
  the 150 addresses and account values, about 13 KB.
- `hub-whales-v3` (60 s): `clearinghouseState` for those 150 (weight 300). A position counts with a coin, a non-zero
  signed size and a positive notional; answers from accounts outside the list are ignored. Stored as `{ byCoin,
  accountsQueried, accountsAnswered, accountsWithPositions, positionsTotal }`, about 16 KB (v2 was 40,928 bytes).
- The whole hub is about 328 weight a minute (27% of 1,200). Worst case for the whale path in one regeneration:
  `vaultDetails` 10 s, the leaderboard 30 s (only when the hourly list is due), the accounts 20 s.
- Deleted: `sources-traders.ts`, `topTraders.ts`, `positions.ts`, their chart modules, ShowMore and TraderDetail.
  There is no `traders` fail switch; old v2 and trader cache entries are never read and expire.
- Guards (`hub-whale-longshort`, `hub-guards`): no market number written into the whale components, tiles from
  `longShortTiles`, the figure titled "Long vs short", the empty state "No open whale positions", no liquidation
  panel, and the five removed lib files stay gone.

**Heatmap colours.** `heatStep` gave each change the nearest of 7 step values, so every move under half the smallest
step was grey: 82 of 133 subnet tiles on 1D in production (15:26 UTC).
- Now direction first, at the one decimal the tile shows: grey only at 0.0%, otherwise the side's darkest shade (coral
  down, teal up), lighter from the first edge, lightest from the second. Edges: crypto 3% and 8%; subnets 1H 0.4% and
  1%, 1D 3% and 8%, 1W 8% and 20%. The clamp is gone.
- Subnet 1D tiles per class, same data: before 1/4/18/82/16/6/5/1, after 3/6/58/9/39/7/10/1 (s0 to s6, n/a).
- Legend labels sit under the joins between swatches; n/a is a smaller outlined swatch. A narrow tile shows a whole
  number only when it takes the same shade as the fill (no more "0%" on coloured tiles).
- How to read this: "Shades" replaces "Clamps"; the subnet panel says what Up counts ("+0.01% or more"). The crypto
  "Heatmap tile" footer line no longer names the clamp.
- 1H stays mostly grey (91 of 133 read 0.0%). Two decimals on 1H would cut that to about 52: Jesus's call.

**1M n/a on every row.** For whole hours production showed 1M n/a on all 133 rows (also the small multiples' 30D and
the Sum of subnet prices' 30D and 1D), then fine an hour later. The 30D block (head minus 216,000) is not a kept day
block, so the hourly read asked the archive for it each hour with a 20 s limit; cold calls took 2.4 to 23 s, and a
timed-out block was cached as a gap for the hour.
- A history call may now use what is left of its read's budget (30 s hourly, 25 s per block); the wait for a
  connection slot counts against it (`limitedPost` countWait in `chain.ts`).
- `getBtHistory` reads a missed 30D, 7D or 1D block again at render time (`missingAnchors` in `btHistory.ts`) into
  `hub-bt-anchor-v1` (by block, 2 days), inside the existing 15 s wait, retried after 1 minute. At most 55 s, under
  the page's 60 s.
- After deploy: grep the logs for "missed by the hourly read" (fix at work) and "anchor block ... not read".

**Emission share in USD.** Every TAO amount in the panel has its USD at the section's one TAO price (Hyperliquid's
mark while under 3 minutes old, else the chain oracle, else none; `taoUsdFor`): the Top 5 tile, each bar's tip
("13.85% $81.6K", in tick colour), the tooltips and a "USD a day" table column. How to read this gives per block, per
day and the TAO price with its source. With no price there is no USD anywhere. The table fits its box from 320 px.

**Compact screener.** Rows 32 px at 1,440 (49 before), header 30 px (44), 11 px headers, figures in JetBrains Mono
12 px (`hub.css` line 10 now says so), 16 px logos with the name over a muted SN, 6 px cell padding.
- Columns: Cap #, Subnet, Emission, Price τ, 1H, 4H, 1D, 1W, 1M, MCap τ, Vol 24h τ, Vol/Cap, Liquidity τ, Root Prop,
  Last 7 days. Shorter headers; the Sort by select keeps the full words.
- Last 7 days: an inline line from the daily archive prices, 1W block to now, coloured as 1W (`weekSpark`); a gap
  breaks the line. Hidden on phones, not a sort column.
- Liquidity τ: the pool's TAO (`poolTao`).
- 1W and 1M headers have a hover title with their comparison block and time ("vs block 9,599,690, Nov 27, 17:25
  UTC"), as 1H, 4H and 1D do.
- Phones keep Subnet, Price τ and 1D with 45 px rows and 44 px touch targets; sorting by another column shows it
  (data-phone). The open detail row spans only the columns on screen.
- Fit: the table needs a 1,060 px panel body (a window of about 1,420 px). At 1,440 the 1,078 px table fits with
  Subnet 146 px (long names end in an ellipsis, the full name is the title); at 1,920 Subnet is 275 px. At 1,366,
  1,280 and 768 the 1,140 px table scrolls inside its box with Subnet pinned, and the box's right 28 px fade out
  (`mask-image`) as the cue that more columns follow, since a Mac hides the scrollbar. Where the browser ties an
  animation to the scroll (`animation-timeline`, Chrome and Safari) the fade goes once the end is reached; elsewhere it
  stays over the Last 7 days padding. No sideways page scroll at any width.
- Every sortable header shows a faint caret (40%) pointing the way its first press sorts; the sorted one is full
  strength. Labels and carets end in line with the figures under them. Without JavaScript only the default order's
  caret shows.
- A figure wider than its cell ("2225.24%", "0.00075", "+156.86%") spills into the cell's left padding, so right edges
  stay in line (each figure is a flex box set to the end).
- A nonzero Vol 24h under 0.005 τ reads "<0.01" (`compactAmount`), as Vol/Cap reads "<0.01%"; SN109 on Dec 4 had
  0.0037 τ. The three values go to the page at six significant digits (about 7.9 KB of the hub HTML instead of 11.8).
- "Show top 30" at the foot of all 133 rows brings itself back into view after the rows fold away.

**Vol 24h, Vol/Cap, Root Prop.** Read with the screener's 5-minute archive read, now `hub-bt-recent-v2` (about
14.5 KB; `lib/hub/subnetFlows.ts`, `bittensorReader.ts`, `bittensorRecent.ts`).
- Vol 24h τ: the chain's cumulative `SubtensorModule.SubnetVolume` at the archive head minus the same at the 1D block.
  It counts every swap through the pool: user buys and sells, the per-block buyback (about 1 to 15% of 24h volume,
  sampled), registration burns, basket and gamma swaps, and the full TAO offered by a partly filled limit buy.
- Vol/Cap: Vol 24h over market cap (price times alpha in plus alpha out; `BalancerAlphaReservoir` left out).
- Root Prop: the chain's `RootProp` at the head; n/a for a subnet the chain does not emit to.
- n/a when the read failed or is older than its limit (all three, with 1H, 4H and 1D). Vol 24h and Vol/Cap are also
  n/a when the subnet registered after the 1D block; its Root Prop stays. Sorting puts n/a last. On Dec 4 (block
  9,650,090): 132 values and 1 n/a in each column (SN133 signet has no volume yet; SN109 has no Root Prop).
- The window ends 4 to 32 minutes before the snapshot (the archive head lags), and the 1D block may be 0.5 to 1.5
  days back (in practice the block nearest 24 h); How to read this names the two blocks.
- How to read this: "Vol 24h: archive blocks A to B", "Root Prop: archive block B". Footer: Vol 24h, Vol/Cap and Root
  Prop definitions.
- The detail under a row (and in the subnet heatmap) has eight tiles: Price, Market cap, the range's change, Emission
  share with the subnet's TAO a day and its USD (TAO only with no price), Vol 24h, Vol/Cap, Liquidity and Root Prop.
  SN51 on Dec 4: 498.7 TAO a day, $81.4K, as in the Emission table.

## Dec 7, 2026: no overcast, always data, the page keeps itself current

> "for the website the colors seem like they have a dark overcast while they're updating or something"
> "and also they should always have data, it can update live as it updates in the market"

The overcast: a panel whose data passed its fresh band (3 minutes for the marks and the whales) turned muted (numbers,
chips, chart marks and lines at reduced opacity or `--viz-stale` grey) with a Refresh button, and past its limit read
"Updating" and then "Unavailable" over hidden numbers. The CDN hands the first visitor after a quiet spell a copy
rendered minutes earlier, so a first visit often opened dimmed and then recoloured itself.

**Superseded by Jesus on Dec 7, 2026:** the v2 rule "Data never changes in front of the reader"
(`scratchpad/hub2/BUILD-SPEC.md`). The page now updates in front of the reader; nothing else in that spec changes.

- **No overcast.** The age of the data never dims, greys, blurs, hides or covers a number. No stale band, no expiry,
  no Refresh button, no "Updating": every `data-state="stale"` and `"expired"` style and `--viz-stale` are gone. A
  panel whose data is clearly old for its source says so in one small muted note in its header, "updated 12 min ago",
  with no colour change (`AGE_NOTE_AFTER` in `lib/hub/freshness.ts`: marks and whales 10 min, TAO candles and the chain
  snapshot 30 min, the archive history and sentiment 3 h, several times each cache window, so a page that keeps itself
  current never shows it in normal running). On an old CDN copy the note waits 60 s after load, since the copy is
  replaced within seconds, unless the data was already that old when the copy was rendered.
- **Always data.** "Unavailable" only when the server has never had an answer for that source (`asOf` null). Each
  server instance keeps the last good answer of every source (`settle(..., memo)` and `lastGood` in
  `lib/hub/sources.ts`) and serves it when a read fails or a cache entry is cold; the screener's recent archive read
  and the subnet names fall back to it after their 8 s render cap (`screenerData.ts`). The whale positions' cache key
  is stable (`hub-whales-v4`; v3 held the hourly address list, so every hour began with a cold entry that failed when
  its 20 s budget ran out), and a whale list over 24 h old is used with a warning instead of failing. The Bittensor
  section's TAO/USD price is Hyperliquid's mark under 3 minutes old, else the chain's oracle, else Hyperliquid's last
  mark (`pageTaoMark`), so USD figures never read n/a while a price exists. The screener and heatmap drop a column only
  when its data is missing, never for its age. The deregistration panel's integrity guard (snapshot and history from
  different chain states) still reads Unavailable.
- **The page keeps itself current** (`HubClient.tsx`, timing in `nextAskIn`): `router.refresh()` fetches the cached ISR
  page's RSC payload (about 100 KB brotli; no data host is called from the browser) about once a minute while the tab
  is visible, 15 s after its copy turns a minute old (`STALE_MARGIN_MS`: revalidate counts from the copy's store, the
  render's end, about 8 s after `renderedAt` on Vercel, so an ask at 61 s found the copy still fresh and downloaded it
  again); at once on return to the tab when an ask was due meanwhile; and, for a
  copy rendered more than a minute before load, 1.5 s after load and then 3, 5, 10, 15, 20 and 30 s apart until a copy
  rendered under 2 minutes ago arrives. Each ask is a HEAD to the page first: offline or no answer, nothing is
  refreshed (a refresh whose request fails makes Next load the whole page again); when the CDN answers STALE it has
  just started a new copy (about 8 s, measured below), so the minute's refresh waits 10 s and fetches the new one; when
  the HEAD's `Age` shows the CDN still holds the very copy on screen (`sameCopy`: stored within 30 s of its render),
  nothing is downloaded and the page asks again later (`next start` sends no `Age`, so locally it refreshes as before). The
  HEAD's Date plus Age also corrects a browser clock 10 s or more off (`setClockSkew` in `clock.ts`). React keeps all
  client state across a refresh: the screener's sort and open row, the heatmaps' 1H/1D/1W and size toggles, open
  tables and How to read this, tooltips, the scroll position, the phone menu.
- **Live numbers seam.** `_components/liveStore.ts` (`publishLive`, `readLive`, `useLive`, `useLiveAsOf`,
  `useLiveSelect`) is a `useSyncExternalStore` store that survives `router.refresh()`; `PanelShell` uses the newer of
  `useLiveAsOf(source)` and the server's `asOf` for its age note. The live prices below go through it.
- Measured on the live site with curl, Dec 7, 2026: HEAD answered STALE (age 313 s), STALE again 6 s later (age 319 s),
  then HIT (age 4 s) about 12 s after the first: a HEAD starts the regeneration and it takes about 8 s. A request's
  `Cache-Control: no-cache` or `Pragma: no-cache` never bypasses the CDN copy (STALE, age 92 s, both). The RSC payload
  and the HTML share one copy and one age.
- Checked in Chrome against a local `next start` of this build, Dec 7, 2026 (Whop, `/_vercel/*` and every other host
  blocked): with the browser's clock 20 minutes ahead (the copy looks 20 minutes old), nothing dimmed, no "Updating",
  no age note; the HEAD went out 2.6 s after navigation start (1.2 s after load) and the refresh right after it (the
  RSC payload 102 KB gzip, 392 KB raw); the HEAD's Date corrected the clock, so no catch-up retries followed. Across a
  regular refresh (a STALE HEAD, the 10 s wait, a new copy) the screener's sort and open row, five toggles, two open
  disclosures, the scroll position and the phone menu stayed as they were. Hidden for 80 s: no request; visible again:
  the HEAD at once and the refresh 21 ms later.

### Live prices every 5 seconds (Dec 7, 2026)

The fast-moving numbers move with the market while the tab is visible; the rest keeps the minute's refresh above.

- **The endpoint.** `GET /swarm/api/hub/live` (`app/(swarm)/swarm/api/hub/live/route.ts`, reads in
  `lib/hub/sources-live.ts`): `{v: 1, hl: {t, mids}, bt: {t, block, p}}`, Hyperliquid's mid of every perp on the main
  market (one `allMids`, 235 perps on Dec 7, 2026; spot pairs such as `@107` and `PURR/USDC` are left out) and every
  subnet's alpha price at the finalized chain head, as whole rao per alpha so the browser gets the exact TAO price the
  server decodes. `Cache-Control: public, s-maxage=5, stale-while-revalidate=30` (503 with `s-maxage=5` only when the
  server has never had either part). Each part is one Data Cache entry (`hub-live-mids-v1` 5 s, `hub-live-alpha-v1`
  12 s, one block), and each server instance asks each entry through a gate (`lib/hub/liveReads.ts`, pure, tested with
  fakes): at most once per window, one ask at a time, every request in between gets the instance's last good read.
  `unstable_cache` has no cross-request dedupe (every request that finds an entry past its revalidate starts its own
  refresh), so without the gate the source calls grew with the request rate wherever the CDN did not answer (a deploy
  purges it; each region misses on its own): 10 parallel clients on `next start` made 105 `allMids` and 40 chain reads
  in a minute. The endpoint answers by 5.5 s (`ANSWER_BY_MS`, under the browser's 8 s) with whatever part is ready, so
  a hanging source never costs the other part; the slow read carries on and serves the next request. Mids over 20 s old
  (an entry left from a quiet spell) are read again directly once; a cold entry whose read failed is not read twice. A
  failed read keeps the last good one. The main site never serves it: `next.config.ts` sends `/swarm/api/*` on
  martinezaccess.com to joinswarm.ai (307, checked).
- **The chain read** (`readLiveHead` in `bittensorReader.ts`): POST 1 `chain_getFinalizedHead` and
  `state_getRuntimeVersion`; POST 2, pinned to that block, `chain_getHeader`, the block's `Timestamp.Now` and
  `SwapRuntimeApi_current_alpha_price_all`. The runtime's codecs are kept per version, so only an instance's first read
  adds the metadata POST (about 916 KB). They are kept under the version the metadata itself names (its
  `System.Version` constant, `readMetadata` in `chain.ts`), never the one asked for: the version comes from the best
  block and the read is at the finalized head, about 3 blocks behind, so right after a runtime upgrade the old runtime's
  codecs would otherwise have been stored as the new one's and decoded every later read wrongly until the instance
  restarted. During that window (about 36 s) a read may fetch the metadata again. Opentensor's public node `entrypoint-finney`, `lite` when it is busy, one POST
  a second at most.
- **The browser** (`_components/livePoll.ts`, started by `HubClient`): asks our own path only, every 5 s while the tab
  is visible, one request at a time with an 8 s timeout; nothing while hidden or offline, at once on return when an
  ask was due. After failures in a row it waits 10, 20, 40 and then 60 s, and the numbers it has stay. An answer
  (or a part) is used only when it is newer than what the page shows (`mergeLive`: a newer mids read, a newer block),
  so an old CDN copy after a quiet spell never moves a number back.
- **Same numbers, same formulas** (`lib/hub/live.ts`, pure). Each panel recomputes from the live price with the
  server's own formula, so the server's price gives the server's number exactly (tested on real fixtures):
  - Crypto heatmap: price and 24H change (`change24h(mid, mark 24 h ago)`), the tile colour from `heatStep` and
    `MARKET_STEPS`, the Up 24H, Vol weighted and Top mover tiles (and since Dec 14, 2026 the Gainers and Losers 24H
    rows, whose members and order wait for the refresh). The tile areas (volume, open interest) and order are
    the server's until the minute's refresh. The server also shows the mid (`shownPx` in `market.ts`; the mark when a
    perp has no mid), so the first live answer never moves a price the market did not move (the mark and the mid
    differed in the second decimal on 122 of 179 perps on Dec 4, colour steps on none). Open interest in USD stays
    at the mark.
  - TAO price: Now and its 24H chip at the mid (the page's TAO price is the mid too), today's open candle (close,
    high, low) and the 90D change with it. The chip's number keeps the width of "+00.00%" (an invisible copy in the same
    grid cell, `StatDelta.room`), so a live change never widens, wraps or moves it: measured at 19 widths from 300 to
    1440 px with six live values, the tile's height never changed (before: 340, 360 and 1280 px changed by 9 to 26 px).
  - Bitcoin sentiment: today's BTC dot at the BTC mid.
  - Subnet screener: Price, 1H 4H 1D (against the same archive blocks, sent as rao anchors), 1W 1M (against the same
    daily history), MCap (the same alpha supply) and Vol/Cap. Cap #, the row order of the current sort, and the
    volume, liquidity and root proportion stay the server's. The server measures 1H 4H 1D from the row's own price (the
    snapshot's, the Price column), no longer the archive head's (another block, up to 5 minutes apart), so the first
    live answer never jumps a change. A change whose anchor is too old for its label at the price's time (outside half
    to one and a half spans, the archive read's own check: `spanFits`) reads n/a, on the server and live, so a failing
    archive read never shows a 3 hour move under 1H. A live price of zero leaves the row as served.
  - Subnet heatmap: colours, changes and tooltips from the live rows; areas and order the server's.
  - Sum of subnet prices: Now, 1D and 30D (`sumOfPrices`, `sumChange`), the chart's live point replaced.
  - Emission share: the USD amounts at the live TAO mid (6 significant digits, like the server's price); shares and
    TAO a day stay the snapshot's. A bar's TAO a day travels at 6 significant digits (it was 0.1 TAO), exactly the
    table's, so a bar's USD and its table row's USD agree at any price. The USD figures in a screener row's details follow it too.
  - Unchanged, on the minute's refresh: whales and Long vs short, volumes and open interest, root proportion,
    liquidity, Fear and Greed, Deregistration watch and Largest subnets 30D (these two and Emission share keep their own
    age note, `liveAge={false}`).
- **No movement.** Only text and fill colours change: no tile, row, panel or line moves (measured below), no
  animation, no flash, nothing for `prefers-reduced-motion` to stop. Without JavaScript the server HTML shows every
  number as before. The age note of the crypto heatmap and the sentiment chart sits over the chart's top edge on
  desktop (beside the source line, absolutely placed), so its arrival moves nothing; on a phone (a panel under 600 px)
  it still takes one line in the header.

Measured Dec 7, 2026 (local `next start` of this build, and Opentensor's node from this container):

| What | Measured |
|---|---|
| Endpoint size | 5,455 bytes of JSON (235 mids, 134 prices); 2,730 gzip, 2,269 brotli (Vercel compresses at the edge) |
| Server time | cold 3.5 s (a new instance: both reads, the chain's metadata POST included); warm 6 ms (Data Cache) |
| Cache-Control (production build) | `public, s-maxage=5, stale-while-revalidate=30`, `X-Content-Type-Options: nosniff` |
| Chain read | warm 2 POSTs, 2.1 s (1 s of it the spacing), 0.7 KB up, 4.4 KB down; cold 3 POSTs, 4.5 s, 916 KB of metadata |
| Hyperliquid weight | `allMids` is weight 2: at most 12 reads a minute per server instance (24 weight, one more read after a quiet spell); about 352 of the 1,200 a minute in all with one instance (29%) |
| Function invocations | at most one per CDN region every 5 s (`s-maxage=5`, `stale-while-revalidate=30`), whatever the number of tabs; each one asks the sources at most once per window per instance (the gate) |
| Browser, tab visible (re-measured after the review fixes) | 720 polls an hour at about 2.7 KB each with headers on Vercel (brotli 2,267 bytes; `next start` sends it uncompressed, 5.8 KB) = about 1.9 MB, plus about 48 refreshes an hour (one every 75 s) at about 72 KB brotli to 105 KB gzip (RSC payload 349 KB raw) = 3.5 to 5 MB, plus 48 HEADs at about 0.4 KB: about 5.5 to 7 MB an hour (it was about 8 MB: 60 refreshes, many of them the same copy again); hidden: nothing |

Checked in Chrome (Whop, `/_vercel/*` and every other host blocked; `page.route` answering
`/swarm/api/hub/live` with BTC 8% up, TAO 6% down and SN51 15% up at a newer block): the BTC tile went from +1.6% in
step 4 to +9.8% in step 6, exactly `heatStep` of its change; TAO Now read the injected mid and its 24H chip moved to
match the same mark 24 hours ago; the SN51 row's price, 1H to 1M (each `(new / old) x (1 + change) - 1` of the row
before, to 1e-9) and MCap (times the same ratio) moved, the subnet heatmap's SN51 tile showed the row's 1D change in its
colour step, the Sum read the injected prices' sum, and the Emission share USD the TAO a day times the new mid. Tile
areas, the screener's row order, every panel's box and the page height were unchanged, with no layout-shift entry.
Answering 500: asks 4, 14 and 34 s later (5, then 10, then 20 s), every number kept, nothing Unavailable. Hidden for
30 s: no ask; visible again: the ask 5 ms later; visible: one every 5.0 s. Without JavaScript every panel had its
numbers. The browser asked no host but the page's own.

Re-checked after the review fixes (Dec 7, 2026, local `next start` of this build, the same blocking): an old copy (458 s
at 1440 px, 514 s at 390 px) showed every panel ok, no dimmed element, no Updating or Unavailable, no age note, and
caught up with one refresh per ask (HEAD and refresh 2.2 s after load). Left open for 260 s: asks at 17, 92, 167 and
242 s (75 s apart), each a STALE HEAD and one refresh 10 s later, except once when the local render took over 10 s and
a second refresh followed 15 s later (Vercel renders in about 8 s); one document load in all (no full reload); the
screener's sort, the subnet heatmap's 1W and the scroll position kept across 6 refreshes; 52 polls in 260 s. Live
numbers fed in (BTC +8%, TAO -6%, SN51 +15%, SN64 -9%): BTC's tile went from step 4 to step 6, 57 market and 2 subnet
tile fills changed, SN51's and SN64's rows and the TAO tile followed, and no panel, tile or svg moved (one layout-shift
entry of 0.000003). The TAO tile's height at 19 widths from 300 to 1440 px for six live values (+57% to -26%): the same
at every width. An old copy whose marks turned 10 minutes old on desktop: the heatmap's age note appeared over the
chart's top edge and only its source line moved up 8 px; nothing else moved. Without JavaScript at 1440 and 390 px:
35 tile values, 134 screener rows, no Unavailable. `/swarm/api/hub/live` on martinezaccess.com: 307 to joinswarm.ai.

## Dec 14, 2026: Fear & Greed on a phone's first screen, BTC cycle tiles, macro calendar

> "yes have them hidden for now and build them out"

Four approved upgrade items (F1, F2, M3, M1), designed together as the Fear & Greed panel, plus the TAO price panel's
share of F1 and M3. Built on the `up-m` branch and committed there only: not pushed, no PR, nothing live, no run-time
switch (merging the branch is what would show them).

- **F1, the chart on a phone's first screen.** Phones: the h1 at 22 px (the section titles' size) and 24 px between it
  and the first section; the panel's source line sits under its title inside the header's height ("BTC price" gives way
  below 600 px: "alternative.me · Hyperliquid"); tiles a little closer below 440 px, where the BTC tiles' second lines
  are left to How to read this; the range toggle moved from the tiles' row to the keys' row at every width, beside the
  unit "BTC price, USD"; the class keys in short words ("Ext fear") below 740 px. Top of the plot (local `next start`,
  Dec 14, 2026): 390 x 844 from 622 to 466 px, 375 from 622 to 466, 320 from 611 to 483 (the keys take two lines),
  768 from 432 to 556 (five tiles take two rows from 600 to 879 px; re-measured by the review, the first figure was 532), 1440 from 352 to 395. TAO price: on phones only its
  range buttons moved, under the chart at the right (one of two copies shows, by the panel's width); its plot top at
  390 px stayed at 2,631 px with the new fourth tile.
- **F2.** The Now tile shows the reading's own UTC day at the right of its label ("Dec 14", from alternative.me's
  timestamp; `StatTile.aside`).
- **M3, three BTC cycle numbers, inside the 5-tile cap.** Now; Earlier readings (1D, 1W and 1M ago in one split tile,
  `StatTile.cols`, each value read with its key); Since halving (whole UTC days since block 840,000 on Apr 20, 2024,
  day 0); From record close (BTC now against the highest UTC daily close in `hub-hl-btc-1d-v3`, the BTC perp's traded
  days from Feb 26, 2023, today's open day left out: $124,711 on Oct 6, 2025); This month (BTC now against the open of
  this UTC month's 00:00 candle). BTC now is Hyperliquid's BTC mid: the marks read's (`shownPx`, 60 s), then the live
  mid every 5 s once newer, whose read time picks the day and the month (`livePrice` in `lib/hub/live.ts`). The maths
  are pure (`lib/hub/cycle.ts`). The month opens are the candles' own opens, kept in the cache entry: Hyperliquid's
  daily open is the day's first trade, not the day before's close (31 of 46 BTC month opens differ; Dec 1, 2026 opened
  at 59,588 after a 59,587 close). TAO's This month (the TAO price panel's fourth tile, four in a row, two by two below
  600 px): the TAO price the Now tile shows against this month's open from the TAO daily candles the panel already has
  (`hub-hl-tao-1d-v1`). No Mayer multiple and no 200-week average, as asked. When the month turns (00:00 UTC on the
  1st), This month reads n/a until the daily read holds the new month's first candle: about a minute for BTC (since the
  review fixes the hourly `hub-hl-btc-1d-v3` entry is keyed by the UTC month, so a month's first render reads anew; it
  was up to 1 h; since the B2 review it is keyed by the UTC day), up to 5 min for TAO.
- **M1, the macro calendar, right under the chart (never above it).** "US macro", its sources linked in its head (Fed,
  BLS), then a three-column table, Event, When (UTC), In: the next FOMC rate decision (the statement's time, the press
  conference's on the same row) and the next US CPI release, soonest first (`_components/charts/MacroTable.tsx`). Fixed
  facts, nothing read (`lib/hub/macro.ts`, every event a UTC instant): 9 FOMC decisions (Dec 9, 2026 and all 8 of
  2027: Jan 27, Mar 17, Apr 28, Jun 9, Jul 28, Sep 15, Oct 27, Nov 17) from the Fed's meeting calendar, and 13 CPI
  releases (Dec 10, 2026 and all 12 of 2027) from the BLS release schedule, both read Dec 14, 2026. Statements at
  2:00 p.m. ET and press conferences at 2:30 p.m. ET (the Fed's December 2026 calendar lists both; its 2027 monthly
  calendars were not published yet, 404), CPI at 8:30 a.m. ET; daylight time (Mar 14 to Nov 7, 2027) moves them to
  18:00 and 12:30 UTC. In counts down on the shared clock (`clock.ts` `useNow`, every 30 s; the server HTML and
  hydration count from the page's render time); a passed event gives its row to the next of its kind; with none left
  there is no table. Its In column keeps a fixed width (8.5ch), so a countdown never moves a column. No forecasts, no
  previous values. It makes way for the table view, as the chart does. Renew the list before it runs dry:
  `tests/hub-macro.test.mjs` fails once fewer than 2 future events of either kind remain (from Oct 27, 2027, 18:00 UTC
  with this list).
- **Cache.** `hub-hl-btc-1d-v2` became `hub-hl-btc-1d-v3`: the entry keeps each month's open beside the closes (46
  opens, about 0.7 KB more: 20,351 bytes on the Dec 14, 2026 read). No new read, no new Hyperliquid weight, no
  per-request call. The footer's Sources and method gains the cycle tiles' lines, the macro calendar's and "TAO this
  month".
- **Checked** (local `next start` of this build on port 3551; Whop, `/_vercel/*` and every other host blocked): no
  horizontal scroll from 320 to 1440 px; live mids fed in through `page.route` on `/swarm/api/hub/live` (BTC 130,000,
  1,000.5 and 47,911.5, then a Jan 1, 2027 00:00:30 UTC read at 50,000; TAO 1,234.56, 0.5, 149.295, 150): From record
  close +4.2%, -99.2%, -61.6%, -59.9%; This month +118.2%, -98.3%, -19.6%, then n/a with Since halving at 986 days; TAO
  This month +573.5%, -99.7%, -18.6%, then n/a; at 390 and 1440 px no tile, key row, plot or table moved and the page
  height stayed the same. Without JavaScript at 390 and 1440 px: every tile and both macro rows render, no Unavailable.

## Dec 14, 2026: Top mover at $10M+ vol, Gainers and Losers 24H (D3)

> "build them out"

Approved upgrade D3, on the Crypto heatmap. Built on the `up-m` branch after the Fear & Greed work above and committed
there only: not pushed, no PR, nothing live.

- **The floor.** `MOVER_MIN_VOL_USD = 10_000_000` (24h volume, USD) next to `TOP_MOVER_MIN_TAO` in
  `lib/hub/charts/heatmap.ts`. The Top mover tile reads **"Top mover, $10M+ vol"** (no-break spaces: on a phone it
  breaks only after "mover,") and counts only perps at or above the floor, in both size views: the floor is on volume,
  never on the tiles' size (`heatSummary`'s `minSize` would have turned it into an open interest floor in the OI view,
  which on the Dec 14 read would have let MON through, -5.04% on $5.6M of volume). Thin perps took the tile before:
  STABLE +32.92% on $1.9M on the read of Dec 4, 05:28 UTC (STRK +30.78% on $109M at the floor), TNSR -26.28% on $1.1M
  on the read of Dec 14, 01:12 UTC (HYPE +3.21% on $158M at the floor). That read: 8 of 179 perps at the floor, 130
  under $1M a day (a quiet Sunday night; 24 qualified on Dec 4). How to read this names the count ("the 8 perps with
  $10M or more of 24H volume").
- **Gainers 24H and Losers 24H**, two tables right under the treemap's legend (`MoverList` in
  `charts/Heatmap.tsx`): Coin, 24H %, Vol 24H $; the 5 largest rises and the 5 largest falls among the same perps,
  "$10M+ vol" muted in each head (a `.c-src` line). Each side counts only what reads on that side at the table's 2
  decimals (`direction`), so a short side gives a short list and a faller is never listed as a gainer; a side with no
  member at the refresh is left out, and with neither there is no block (a live tick never takes a box away: review
  fixes below). Ties go to the larger volume. 24H % is teal or coral with its
  sign; the volume is neutral and compact (`compact`, "158M", as the table view writes it). Side by side in the macro
  table's 640 px at 600 px and wider (two 312 px tables at 1440, columns 142, 84 and 84 px), and since the review fixes
  side by side on phones too (two 156 px tables at 390, Coin and 24H %; Vol 24H $ shows from a 440 px panel body; they
  were stacked, 324 px wide).
- **Live.** The rows' 24H % follow the live mids like the treemap (`change24h(mid, prevDayPx)` through
  `liveMarketCoins`); the volume is the minute's. The members and their order are fixed when the served coins arrive
  (the first render, from the server's prices, so the server HTML and hydration agree; then each minute's refresh,
  from the prices on screen at that moment) and never reorder in between (`moverLists`, held in state in
  `MarketHeatmapBody`). A member whose live change no longer reads on its side (a gainer at 0.00% or below) leaves its
  row until the next refresh (`moverRows`). Fixed row heights (30 px head, 32 px rows), fixed column widths
  (`table-layout: fixed`) and each list's box at the height of 5 rows (192 px) whatever the rows, so a live change or a
  row leaving moves nothing. The lists make way for the table view, as the figure does.
- **Legend.** The midpoint under the grey swatch reads "0%" (was "0.0%"), in both heatmaps' legends (one
  `heatLegend`); a grey tile still reads 0.0%.
- **Words.** How to read this: Top mover and Gainers lines (the floor, the count, the refresh order). Footer: "Top
  mover" and "Gainers, Losers 24H" under the heatmap's lines (`MARKET_DEFINITIONS`). The svg's summary names the
  floor.
- **Data.** No new read, no new cache key: the floor and the lists use the marks entry's existing fields
  (`dayNtlVlm`, `prevDayPx`, the mid); `hub-marks-v3` keeps its shape. No new Hyperliquid weight.
- **Checked** (local `next start` of this build on port 3552; Whop, `/_vercel/*` and every other host blocked): at
  1440, 768, 390 and 320 px no horizontal scroll; the page grew by the lists (8,719 to 8,953 px at 1440, 10,627 to
  11,104 at 390). Live mids fed in through `page.route` on `/swarm/api/hub/live` at 390 and 1440 (HYPE x0.95, ETH
  x1.05, BTC x1.02, XRP x2.5669, ZEC x0.0001, then NEAR x1.5, ZEC x0.5, XMR x0.7): HYPE left Gainers, BTC left Losers,
  ETH kept its row at +5.7%, XRP read +158.19% and ZEC -99.99% inside their cells (no overflow), the Top mover tile
  went HYPE, XRP +158.2%, NEAR +51.3%; the tiles, the figure, both list boxes, their head cells and the page height
  never moved. The minute's refresh (a GET `?_rsc`, 16 s after the injection at 1440) then reordered both lists from
  the prices on screen: Gainers NEAR, HYPE, ETH, XRP, SOL; Losers ZEC, XMR, BTC. Without JavaScript at 390 and 1440
  px both lists render with the server's rows.

## Dec 14, 2026: whale entries and uPnL, honest totals (D4, F4)

> "build them out"

Approved upgrades D4 and the Long vs short part of F4, on the Whale tracker's Long vs short panel. Built on the `up-m`
branch after D3 and committed there only: not pushed, no PR, nothing live.

- **Entry and uPnL (D4).** `parseWhales` keeps two more fields of each position it already reads (`entryPx`,
  `unrealizedPnl`) and folds them per coin and side: the size weighted average entry, sum(|szi| x entryPx) / sum(|szi|),
  and the summed uPnL (`CoinSplit.longEntry`, `shortEntry`, `longPnl`, `shortPnl`). A side with no position has no
  entry (null) and a uPnL of 0; a side where any position's entry or uPnL is unreadable gets null (n/a), never an
  average or a sum over part of its positions. Still aggregated per coin and side: no address, no leaderboard, no
  liquidation price, leverage or funding is read (`tests/hub-guards` unchanged). The uPnL is Hyperliquid's own, at its
  mark when the minute's read was made; the page never recomputes it from the live prices.
- **The plot.** From a plot of 840 px (`LONG_SHORT_COLS`, a panel body of 880 px or more: the wide server variant)
  each row goes on after Net with four right aligned 84 px columns, short before long as the bars are drawn: Avg entry
  S, Avg entry L (label colour), uPnL S, uPnL L (signed, teal up, coral down, "$0" and n/a neutral); the bars give up
  the room (on the 1038 px plot at 1440 each half of the bars is 221 px instead of 389). Narrower plots (1024 px and down)
  keep the bars as they were and give every figure in the row's tooltip (long notional, Long avg entry, Long uPnL, the
  short side's three, Long share) and in the table view, whose columns are Coin, Long, Short, Net, Long share,
  Accounts, Avg entry L, Avg entry S, uPnL L, uPnL S (no wrapped cell; on a phone the table scrolls in its box).
- **The tiles (D4, F4).** Four, over every coin the accounts hold, not only the 10 drawn (`longShortTotals`): one
  split tile "Longs | Shorts" (36% | 64%, the dots in their colours), Total notional with its Net short chip (its
  width reserved for "Net short 00%", so a new share moves nothing), Longs uPnL and Shorts uPnL (teal or coral by sign;
  n/a when any coin's is unknown). Before, Longs, Shorts and Total notional summed the top 10 only: $1.30B, 35%, Net
  short 30% on the read of Dec 14, 01:29 UTC, where the 176 coins hold $1.42B (the other 166 coins $116M), 36% long,
  Net short 28%. One row of four at 1440 (78 px, the same height as the three before); two by two under a panel body of
  880 px.
- **The source line (F4).** "Hyperliquid · 150 largest accounts · top 10 of 176 coins" (`longShortSource`: the
  answered accounts, the drawn rows and the coins held, each read from the entry); it breaks only between its parts
  (at 320 px on two lines).
- **Words.** How to read this: All coins (the count, long and short), Top 10 (the drawn coins' long and short),
  Accounts, "Avg entry: size weighted, per side of 3+ positions" (review fixes), "uPnL: at Hyperliquid's mark when read, not live",
  Biggest gap. Footer: Tiles, Avg entry and uPnL under the whale lines (`WHALE_DEFINITIONS`). The table's caption names
  the entries and uPnL.
- **Data.** No new request and no new weight: the same `clearinghouseState` answers. The cache key is
  `hub-whales-v5` (a v4 entry has neither field, so it is never read); the entry is about 34 KB (34,113 bytes on the
  Dec 14 read, 176 coins; v4 was about 16 KB). The figures stay on the minute's refresh, like the notional: the live
  prices change nothing in this panel.
- **The Dec 14 read** (01:29 UTC, `tests/fixtures/hub/hl-whale-states-2026-12-14.json.gz`, 150 of 150 accounts
  answered, 84 with positions, 1,080 positions, 176 coins): longs $504.9M, shorts $911.7M; Longs uPnL -$27.9M, Shorts
  uPnL +$220.3M. BTC: shorts $331M from $58,528 at +$75.9M, longs $182M from $48,364 at -$2.87M.
- **Checked** (local `next start` of this build on port 3553; Whop, `/_vercel/*` and every other host blocked): from
  320 to 1440 px no horizontal scroll, `data-state` ok, no dash, no svg text outside its box or over another; the page
  height at 1440 unchanged (8,953 px), at 390 68 px more (11,104 to 11,172: the tiles' second row). Live mids fed in
  through `page.route` on `/swarm/api/hub/live` (BTC x1.25, ETH x0.8, HYPE x1.5) changed no text and moved nothing in
  the panel at any width. Without JavaScript at 390 and 1440 px: the 4 tiles, the plot (1000 px variant with the
  columns at 1440, 324 px at 390) and the 10 table rows, no Unavailable. A direct read a second after the page's
  (Dec 14, 01:48:59 UTC): every drawn entry within 0.15% (the display's rounding), the totals $503M and $909M against
  $503.3M and $909.2M, the uPnL tiles -$29.2M and +$223M against -$29.28M and +$223.16M.

## Dec 14, 2026: Flow 1D, τ or $, 1H never blank

Jesus on Dec 14, 2026, on the ranked upgrade list: "build them out", and keep them hidden for now. These three are
built on branch `up-t` only (not pushed, no pull request, nothing live); there is no feature flag, so going live is a
merge. Every figure below was read on Dec 14.

**Flow 1D τ (B1).** A sortable screener column after Vol 24h: stake in minus stake out over the day.
- Source: the chain's cumulative `SubtensorModule.SubnetTaoFlow` (i64 rao: TAO staked into the pool less TAO unstaked)
  at the archive head minus the same at the 1D block. The chain books its own emission, buybacks and root claims apart
  in `SubnetProtocolFlow`; they are never counted (`lib/hub/subnetFlows.ts`).
- Integrity check: for every subnet the change in `SubnetTAO` must equal the change in SubnetTaoFlow plus
  SubnetProtocolFlow within 0.05 τ (`FLOW_CHECK_RAO`). One subnet missing it hides that window for all (the column, or
  the detail's 7D tile) with a server warning naming the subnet. Dec 14, head 9,717,171: 137 subnets over 1D, worst
  miss 0 rao; 134 over 7D, worst 0.000028 τ (SN9).
- No new request: the three maps ride the screener's existing `state_queryStorageAt` calls at the head and the 1D block
  (the Dec 4 fixture's read is still 15 POSTs). The 7D block is found like the 1H to 1D anchors (head minus 50,400
  blocks, refined from its measured time), but its refinement only rides along when those anchors need one, so it can
  sit a few blocks off 7 days (Dec 14: 9,666,781, 50,390 blocks back); How to read this names the blocks.
- Cells: signed, compact ("+2.10K", "-322"), teal in, coral out, "new" for a subnet registered after the window's first
  block (SN138 over 1D; SN135 to SN138 over 7D), n/a when the read failed; n/a and new sort last. The header's tooltip
  names the blocks. Phones: "Flow 1D" in Sort by; the third column follows the sort.
- The detail (screener row and subnet heatmap) adds Flow 1D and Flow 7D, τ only (the verifier dropped USD from them).
  It had ten tiles; since the review fixes it has five split tiles (below).
- Footer definition "Flow" (167 characters since the review fixes; the storage names and the 0.05 τ check are here
  only); How to read this: "Flow 1D: stake in minus stake out, archive blocks A to B" and
  "Flow 7D: in a subnet's detail, archive blocks A to B".
- Dec 14, 01:12 UTC (blocks 9,709,975 to 9,717,171, 7D from 9,666,781), checked against an independent plain JSON-RPC
  read of the same blocks with keys built by hand: all 138 subnets equal. 1D in: SN9 +2,095.9, SN44 +491.5, SN61
  +341.9 τ; out: SN64 -364.0, SN80 -348.3, SN28 -338.7 τ; 68 of 137 positive, net -247.1 τ. 7D in: SN39 +1,845.6,
  SN9 +1,601.6; out: SN51 -4,682.3, SN64 -3,889.2, SN95 -2,098.7 τ.

**τ or $ (N4).** A two-button switch at the right end of the screener's tools row (it needs JavaScript; the row is
hidden without); from 1,024 px, since the review fixes, in the panel's header left of the info button. In $: Price, MCap, Vol 24h, Liquidity and Flow 1D in dollars at the live TAO price
(`liveTaoUsd`: the live store's TAO mid while fresh, else the page's price, a separate `taoUsd` prop), headers "Price
$", "MCap $"; the change columns keep their labels. The detail shows τ with $ under it (Price, Market cap, Vol 24h,
Liquidity). The choice is kept in `localStorage` "swarm-hub-unit-v1" (inside try/catch); default τ, the server always
renders τ (a $ reader sees τ until the page hydrates); $ is disabled when the page has no TAO price.
- Widths are fixed for the wider $ figures: switching moved nothing (0 px on every header at 1,440). Since the review
  fixes the columns are 1,064 px in all (Subnet 128, then 57 to 80 px each, sized to their widest $ figure and head) and
  the table fits whole at 1,440; at 1,366, 1,280, 1,024 and 768 it scrolls inside its panel with Subnet pinned (208 px);
  the page never scrolls sideways. (It was 1,136 px, cut at 1,440.)
- Phones and tablets: Sort by, the select (156 px) and the switch (two 44 px buttons under 1,024 px) share one line
  from 390 px; below that the switch wraps to a second line.
- Dec 14, about 01:11 UTC in the browser (the page's TAO price $148.31, the live one about $148.4): SN9 Price 0.0259 τ
  and $3.84, Market cap 176K τ and $26.1M, Liquidity 56.5K τ and $8.39M, Flow 1D +2.10K τ; sorted by Flow 1D in $:
  SN9 +$311K, SN44 +$73.0K, SN61 +$50.8K.

**1H never blank (E1).** The 1H and 4H columns never show n/a on every row.
- A failed anchor price call is asked once more on its own (one more POST) before the anchor counts as missing.
- Still missing: the previous good anchor is kept (`keepAnchors`, marked `kept`, with a server warning) while it still
  answers its label (0.5 to 1.5 spans before the head).
- Otherwise, or once a kept anchor would pass 1.5 spans within 10 minutes (`LAPSE_AHEAD_MS`, so a cached page never
  shows a 2 hour move under "1H"), the 1H (or 4H) column and the subnet heatmap's 1H window are hidden; the live
  prices do the same in the browser when their rows all turn n/a. Sorting by a hidden column falls back to market
  cap.

**Browser checks** (local `next start` on port 3554, Chrome blocking every other host): 1,440, 1,512, 1,920, 1,280,
1,024, 768, 390, 360 and 320 px, no sideways page scroll anywhere, no cell overflow, the choice kept after a reload,
no page errors. Chrome needs `--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable` here, or it upgrades
the mapped http URL and fails.

## Dec 14, 2026: Emission share bars and honest chart labels

Jesus on Dec 14, 2026, on the ranked upgrade list: "build them out", hidden for now. The Bittensor half of F4 (honest
labels), on branch `up-t` only (not pushed, no pull request, nothing live). The whale half of F4 is not in this branch.

- **Emission share bars.** The bars were scaled to Other (66.09% on Dec 14), so the top subnet's bar filled under a
  fifth of the plot. They now scale to the largest single subnet: the top earner fills the plot and the other four are
  in proportion to it (`layoutEmission` in `lib/hub/charts/emission.ts`). Still 5 bars at every width.
- **Labels.** Each bar reads "12.35% · 444 τ · $66.1K": the share in label colour, then its TAO a day (three
  significant digits) and that in USD in tick colour, middle dots between them (`emissionLabel`, `emissionTail`). No
  TAO price: "12.35% · 444 τ"; no TAO (Other when fewer than 5 subnets earn): the share alone.
- **Other** is a muted text row with no bar, 10 px under the bars: "Other, 133 subnets" in the name column, then
  "66.09% · 2.38K τ · $354K" where a bar would start (class `t-oth`, `--viz-tick`). Its card keeps the TAO and USD a day
  and how many earn nothing; it draws no key, as there is no mark. The baseline stops at the bars.
- **Unit line** "Emission share, TAO and USD a day" ("Emission share, TAO a day" without a TAO price; `emissionUnit`,
  rendered by `EmissionUnit` in `charts/EmissionLive.tsx`, so it follows the live price like the figures). It said
  "Daily TAO share".
- **Live price.** The bars keep room for the widest USD a day (six characters, "$80.4K", "$1.00M") with or without a
  price, so a live TAO price rewrites only the dollars. Checked in Chrome with an injected TAO mid 7% higher: 0 bars, 0
  labels and 0 px of panel height moved at 1,440, 390 and 320 px. The bars' USD and the table's USD a day multiply the
  same TAO a day (six significant digits) by the same rounded price, served or live.
- **Largest subnets, 30 days**: the unit line says "Price in TAO, % change" (it said "Price in TAO" over a % axis).
- **Every other Bittensor chart checked** (Dec 14, about 01:25 UTC, 1,440 px): TAO price (dollar axis, volume tick "300K
  TAO", table "prices in US dollars and volume in TAO"), Sum of subnet prices ("Sum in TAO" over TAO ticks), Subnet
  heatmap ("Area: market cap", legend "1D change" following the window), Deregistration watch ("EMA vs SN49" under a %
  axis of EMA against the next out), the screener detail ("Price in TAO" over TAO ticks; "· UTC" on the hour ranges).
  Each names what its axis shows; nothing else changed.
- Dec 14, 2026, page rendered 01:26 UTC from block 9,717,259, TAO $148.69 (Hyperliquid): 3,600 TAO a day to subnets, 111 of 138 earning. SN51
  lium.io 12.35% · 444 τ · $66.1K, SN64 Chutes 6.70% · 241 τ · $35.9K, SN4 Targon 6.03% · 217 τ · $32.3K, SN120 Affine
  4.53% · 163 τ · $24.2K, SN8 Vanta 4.30% · 155 τ · $23.0K; Other, 133 subnets, 66.09% · 2.38K τ · $354K. At 1,440 the
  top bar is 702 px (it would have been about 19% of its room scaled to Other); at 390 px 160 of a 324 px plot, at 320
  px 90 of 254.
- Sources and cache: no new request and no cached shape changed (the bars come from `hub-bittensor-v2`, the multiples
  from `hub-bt-history-v2`, both as before), so no key is bumped.

## Dec 14, 2026: the two lanes together

Jesus's "build them out" (hidden for now) was built in two lanes: `up-m` (the Fear & Greed panel, the TAO price's This
month, the crypto heatmap's floor and lists, the whales' entries and uPnL) and `up-t` (the screener's Flow 1D, τ or $
and 1H never blank, the emission bars and the chart units). `up-t` is merged into `up-m`, so every Dec 14 section above
is on `up-m` (the whale half of F4 included); still not pushed, no pull request, nothing live.

- Conflicts: this file only (the five Dec 14 sections kept, the Hyperliquid and Bittensor source rows both updated, the
  cache paragraph naming `hub-hl-btc-1d-v3` and `hub-bt-recent-v3`, the tests paragraph listing both lanes). Code merged
  without conflicts: both lanes touched `BittensorSection.tsx`, `charts/Heatmap.tsx`, `lib/hub/charts/heatmap.ts`,
  `lib/hub/definitions.ts`, `hub.css`, `charts-bittensor.css`, `hub-live` and `hub-shell`, in different places. The
  PURE list is `up-m`'s (`cycle`, `macro`; `up-t` adds no pure module); `lib/hub/live.ts` is `up-m`'s (`livePrice`).
  Cache keys after the merge: `hub-hl-btc-1d-v3`, `hub-whales-v5`, `hub-bt-recent-v3`; every other key as before.
- Checked on the merged build (local `next start` on port 3556, every other host blocked, Dec 14, 2026, about 01:55
  UTC), 1,440 and 390 px, with and without JavaScript: the 8 changed panels (Fear & Greed with the macro table, Crypto
  heatmap, Long vs short, TAO price, Subnet heatmap, Subnet screener with a row's detail and the $ view, Emission share,
  Largest subnets 30 days) all `data-state="ok"`, no Unavailable, no dash, no sideways page scroll. Page height 9,008 px
  at 1,440 and 11,180 at 390. Live mids fed in (BTC x1.05, TAO x1.07, HYPE x0.9, ETH x1.1): the cycle tiles, TAO This
  month, the Top mover and the lists, the emission dollars and the screener's $ figures followed; the uPnL tiles did not
  (by design). At 1,440 nothing moved but the lists' rows inside their fixed boxes. Open then: at 390 the Top mover tile's
  chip wrapped under a four letter coin (HYPE) and not under a three letter one (ETH), so when the live top mover went
  from HYPE to ETH its tile row went from 97 to 74 px and everything under it moved up 23 px. Fixed in the review fixes
  below.

## Dec 14, 2026: review fixes on the merged build

> "build them out"

The review of the merged `up-m` build (20 findings) checked against a local `next start` of that build on port 3560,
each finding reproduced first, then fixed on `up-m` only: not pushed, no pull request, nothing live.

- **Gainers and Losers never vanish on a tick (high).** A box was dropped as soon as no live row was left on its side:
  with BTC and ZEC (the only Losers) fed just over zero, the Crypto heatmap went from 1,264 to 1,033 px at 390 and the
  page moved up 231 px; at 1440 the Losers box disappeared. Presence now follows the members fixed at the minute's
  refresh (`MoverList` takes `members`), so a side whose rows all cross zero keeps its head over an empty box of the
  same height until the next refresh. Same feed after the fix: panel 1,048 px and page 10,964 px at 390, 829 and 8,953
  at 1440, before and after.
- **Top mover keeps its height (high).** The coin and the chip now keep room for their widest text (`StatTile.room`:
  every coin that can lead, the perps at the $10M floor, and "+000.0%" for the chip; the subnet tile keeps "SN" and
  the widest netuid), and below a 600 px panel body the chip always takes its own line. Tile row over seven coin and
  chip pairs (ZEC -1.8% to HYPE +130.5%): 92 px at 320, 97 from 340 to 460, 101 from 480 to 600, 75 from 640 to 1024,
  78 at 1280 and 1440, the same for every pair (it was 74 or 97 at 390, 75 or 101 at 480 to 540). The TAO price's Now
  value keeps room for its price as well.
- **A subnet's detail has five tiles, not ten (high, medium).** Split tiles (`StatTile.cols`, each value read with its
  key, its USD under it in `sub`): Price and the range's change; Market cap and Liquidity; Emission and Root Prop with
  the subnet's TAO a day and its USD; Vol 24h and Vol/Cap; Flow 1D and Flow 7D ("Stake flow"; one plain tile when only
  one window passed its check). Five in a row from a 1,040 px panel (1440: 166 px tiles, detail 454 px, was 560), three
  over two below it (1280, 1024, 768), two by two with the flows across on phones (390: 597 px, was 772), one a row
  under a 300 px panel; no clipped label or value from 320 to 1,920 px, in the screener and in the subnet heatmap.
- **The screener fits at 1440 again (medium).** Columns resized to their widest figure (1,064 px in all, was 1,136):
  at 1,440 nothing is hidden (138 px were: Last 7 days and half of Root Prop); 1,366 and 1,280 scroll 140 and 226 px
  inside the panel, Subnet pinned.
- **Phones: the lists side by side (medium).** Two columns at every width, Coin and 24H % on phones (Vol 24H $ from a
  440 px panel body), so the pair adds about 250 px at 390 (the boxes 231 px tall) instead of
  about 450.
- **τ or $ in the header (low).** From 1,024 px the switch sits in the panel's header, left of the info button (1440:
  10 px between them, the title untouched), so there is no tools row of its own; under 1,024 px it stays in the tools
  row with 44 px buttons beside the 44 px select.
- **One BTC price without JavaScript (low).** The server builds today's in-progress close from the same marks mid the
  cycle tiles use (`liveBtcDays` on the server). Checked: the chart's "Latest: BTC $47,326 on Dec 14", From record
  close -62.1% and This month -20.6% all from $47,326.
- **This month after the month turns (low).** BTC: about a minute instead of up to 1 h (`hub-hl-btc-1d-v3` keyed by
  the UTC month, one more read a month; by the UTC day since the B2 review, one more read a day). TAO stays up to 5 min.
- **Whale sides of one or two positions (low).** `MIN_SIDE_N = 3`: a side with fewer positions shows n/a for its
  average entry and uPnL (its notional still counts; the totals over every coin are sums and stay whole), so no single
  account's entry and uPnL are published. On the Dec 14 read the drawn coins' smallest side holds 5 positions, so
  nothing on today's page changes. Footer "Avg entry" and How to read this say so.
- **Flow definition (low).** 397 characters to 167; the storage names stay in this file. A test caps every footer
  definition at 244 characters (the longest before Dec 14).
- **This file (low).** The 768 px plot top is 556 px (it said 532). The screener's 5-minute archive read now moves
  more per read, at the same POST count (measured by the review): 14 POSTs, 18 to 21 JSON-RPC calls, 973 to 2,224
  storage keys, 72 to 162 KB up and 117 to 234 KB down, about 450 keys a minute against Opentensor's public archive
  node instead of about 195; a failed price anchor or a failed 1D or 7D map adds one retry POST. The Fed's calendar
  marks Oct 26 to 27, 2027 as a "Monetary Policy Strategy Meeting" (the hub lists its decision like the others):
  recheck that row before Sep 15, 2027, when it becomes the next one shown. The Jan 27, 2027 times (19:00 and 19:30
  UTC) follow the Fed's standing 2:00 and 2:30 p.m. ET schedule; its January 2027 calendar page still answered 404
  on Dec 14.
- **Left as they are, with the reason.** The kept 1H or 4H anchor's 1.5 span limit (a trade-off for Jesus; a fresh
  anchor already spans up to about 1.5 h because the archive head lags 4 to 32 min); the lists' order fixed between
  refreshes (by design, so rows never jump; the footer says so); the macro table's move at hydration at 768 and 1440
  (the Fear & Greed chart's server variant, CLS 0.0043 and 0.0005, as before this run); 320 px macro column widths
  (In keeps a fixed width so a countdown never moves); the hub-shell copy rules for units and source lines (a
  reviewer or Jesus signs off); the macro list's renewal test that fails from Oct 27, 2027 (it is there to force the
  renewal); n/a in the uPnL tiles when one coin's uPnL is unreadable (never a sum over part of the coins).
- **Checked** (local `next start` on port 3560, every other host blocked, Dec 14, 2026, 03:20 to 03:40 UTC): 320, 375,
  390, 768, 1024 and 1440 px with and without JavaScript, no sideways scroll, every changed panel `data-state="ok"`, no
  dash, no banned word, at most 5 tiles in any panel. Live mids fed through `page.route` (BTC x1.05 and x3, TAO x1.07,
  x10 and x0.1, HYPE, ETH, NEAR, XRP as top movers): no panel, tile row or list box moved and the page height stayed
  the same at all six widths; only the list tables' own rows changed inside their boxes. Values at 03:36 UTC: Fear &
  Greed 6 (Extreme fear), 7, 6 and 13 a day, a week and a month ago, 968 days since the halving, -62.0% from the
  record close, -20.5% this month from $59,588; US CPI (Dec) Wed Jan 13, 13:30 UTC, FOMC Wed Jan 27, 19:00, press
  19:30; TAO $148.32, This month -19.1%; Top mover BTC -1.4% (92 of 179 up), Gainers XMR +1.28%, NEAR +1.13%, HYPE
  +0.58%, XRP +0.16%, Losers BTC -1.38%, ZEC -1.16%, SOL -0.23%, ETH -0.10%; whales 37% long, $1.44B, Net short 26%,
  Longs uPnL -$34.1M, Shorts uPnL +$224M; SN51 lium.io 0.1040 τ ($15.43), 689K τ ($102M), Flow 1D -614 τ (-$91.0K),
  Flow 7D -5.11K τ, 444.0 TAO a day ($65.9K).

## Dec 14, 2026: final review fixes before going live (PR 14)

> "yeah" (Jesus, to putting the hub upgrades live)

An independent review of the whole pull request, aimed at the review fixes commit (84932dc) that nobody had reviewed,
with a second agent trying to refute each finding. Nothing blocking; seven confirmed findings, all fixed:

- **A not started subnet's detail (medium).** The Emission value "not started" ran over Root Prop in the split tile
  (4 of 138 subnets on Dec 14: SN109, SN134, SN137, SN138). A subnet switched off or not started now reads "0%" with
  "off" or "not started" on the muted line under it. The table keeps its "not started" cell.
- **Cut keys in the five-across detail (medium).** From a 1,040 px panel body the split columns are 61 px, where
  "Market cap" (66 px) and "1M change" (63 px) were cut, by 1 px even at 1,440. The keys are now the screener's own
  headers, "MCap" and the range ("1D", "1W", "1M"); the tiles' screen reader labels keep the long words. Found while
  checking the fix: two shares at 18 px ("12.15%" and "13.34%") touched at a 1,040 px body and sat 3 px apart at 1,440,
  so five across the split values are 16 px (closest pair over all 138 subnets: 7.4 px at 1,040, 11.2 px at 1,440).
- **Change columns (low).** 1H, 4H and 1D were 57 px, so a "+138.27%" ran into the figure before it. Every change
  column is 60 px: the table is 1,073 px (Subnet 133 px in a 1,440 px window) and the scroll rules start under 1,073.
- **320 px phones (low).** The side by side lists cut "TRUMP" to "TRU...". Under a 300 px body the 24H % column is
  62 px and the name gets 8 px more; a longer name ends in an ellipsis with the full name in its title.
- **First read of a month (low).** The BTC daily read is keyed by UTC month, and an empty key has no stale entry, so a
  failed first read on the 1st left a fresh instance with no plot. It now falls back to last month's entry (normally a
  Data Cache hit, no upstream read): the plot and the record close stay, This month reads n/a until a later read.
  (Since the B2 review the key is the UTC day and the fallback yesterday's entry, the same way.)
- **Whale source line (low).** It counted the 150 accounts asked; a read may keep up to a fifth unanswered. The
  source line and How to read this now count the accounts that answered.
- **Two guard tests that could not fail (low).** The width test compared two literals; it now reads the table's
  minimum from the CSS, checks it fits the measured 1,078 px body at 1,440, that both scroll rules start one pixel
  under it and that no change column is under 60 px. The movers test missed an early return on empty rows and a pair
  hung on the live lists; it now rejects both (each mutation checked to fail).

## Dec 14, 2026: TAO DCA

> "TAO DCA calculator, how much would you have if you had dca'd would be nice" (Jesus)

Built on branch `dca` only (not pushed, no pull request, nothing live until Jesus approves the screenshots). A "TAO DCA"
panel right after TAO price in the Bittensor section: what a fixed buy of TAO every day, week or month is worth now.

- **Inputs.** Amount per buy in USD: default $100, 1 to 1,000,000, `inputmode="decimal"` so phones show the number
  pad; "$1,250.50" reads 1,250.50, and a decimal comma reads as one ("12,50", "1.250,50", "1 250,50": the iOS pad in
  es-ES, pt-BR, de-DE and fr-FR has only a comma), rounded half up to whole cents (99.995 is 100). The bounds are
  checked on what was typed, so 0.995 is under $1. Every: Day, Week (default), Month. Over: 3M, 6M, 1Y (default), 2Y,
  ALL (since Hyperliquid listed TAO, Feb 19, 2024). A range that would start before the listing is disabled; a stored
  one falls back to 1Y, then the longest left. While the box holds something invalid (empty, letters, under 1, over
  1,000,000) its label reads "1 to 1,000,000" in coral and the tiles keep the last valid result, never NaN; leaving
  the box with something invalid in it puts back the amount it had when it gained focus. The box is 11ch wide and
  takes 10 characters, so "999,999.99" shows whole. The choice is kept in `localStorage` "swarm-hub-dca-v1" (inside
  try/catch, like the τ or $ switch); the default is never written.
- **Data.** The TAO price panel's own daily candles (`hub-hl-tao-1d-v1`): no new upstream request, no new cache key.
  The server passes a compact series (the first UTC day and the closes, about 7 KB) and the price now: the marks' mid,
  the same price as TAO price's Now tile, whenever it was read on the candles' UTC day or later, else the latest close.
  In the browser the live TAO mid replaces it (the same basis as TAO price's Now).
- **Method** (`lib/hub/dca.ts`, pure). Window: the last 3, 6, 12 or 24 calendar months up to and including today
  (UTC), today its last day the way TAO price counts today as day 1: it starts on tomorrow's date that many months
  back, so 1Y on Dec 14 runs Dec 15, 2025 to Dec 14, 2026, the same 365 days as TAO price's 1Y; ALL from the first
  candle. Buys on the window's first day, then every 1 or 7 days, or monthly on tomorrow's day of the month, clamped
  to the month's last day (Jan 31, Feb 28, Mar 31), so an N month window has exactly N monthly buys ($100 a month over
  1Y is $1,200, at month ends too). Each buy pays that UTC day's close; a buy that falls on today pays the
  price now (live). A buy day with no candle is skipped and counted ("No candle" in How to read this; there are none on
  Dec 14). No fees, no slippage. Lump sum: the whole amount invested, bought at the first buy's price.
- **Tiles** (five): Invested (buys under it), TAO held (average cost under it), Value now, Profit ($ in teal or coral,
  with a % chip), Lump sum (its value now, a % chip, "All on" the first day). Money to the cent under $1,000 invested,
  whole dollars under $100,000, then compact. Under $100,000 Profit is the shown Value less the shown Invested, so the
  three add up exactly; compact figures (3 significant digits) are each rounded on their own ($27.0M, $18.9M,
  -$8.11M). The live tiles reserve the width of a price 10% either way, so a tick never moves anything.
- **Chart.** Value (2 px cream line, end dot) against the amount invested (1.5 px stepped line in tick colour, a step at
  each buy), with a faint teal or coral wash between them, split where they cross. The lines differ by shape as well as
  colour, and the legend draws a line and a step. No gold, no dashes. One crosshair point a day: value, invested, the
  change against invested, TAO held, that day's close (the live price today). Date labels about one per 72 px (4 to
  12), the first always with its year.
- **Table and How to read this.** Week and Month: a row per buy (Day, Price, TAO bought, Invested, TAO held, Value),
  newest first; each τ column at one precision set by its largest value (4 significant digits under 1, 2 decimals
  from 1, compact from 1,000), never "1.63" over "0.8095". Day: a row per UTC month (Buys, Avg price, TAO bought, Invested, TAO held, Value at the month's last
  close), as the caption says. How to read this: Schedule, First buy, Last buy, Buy price, Now, Lump sum, Fees. Footer
  definitions: TAO DCA, DCA value, Lump sum.
- **Without JavaScript** the default scenario renders whole (tiles, chart, table, How to read this); the controls are
  replaced by their values ($100, Week, 1Y).
- **Phones.** Under 640 px the amount box is 52 px with 17 px type (no iOS zoom) and every button is 44 px. Tiles
  three over two at every width under an 880 px body (Invested, TAO held, Value now; Profit and Lump sum with their
  chips beside them), 18 px values under a 320 px body; nothing overflows at 320 px.
- **Unavailable.** With no candles the panel shows the standard Hyperliquid Unavailable state (checked with
  `HUB_FAIL=tao`).

Dec 14, 2026, 17:42 UTC, Hyperliquid read by curl (1,030 daily candles from Feb 19, 2024, no gaps; TAO mid $151.295),
checked against an independent count in Python and against the page with the same mid fed to its live prices (390 and
1,440 px, every figure the same): $100 every week over 1Y, Dec 15, 2025 to Dec 14, 2026 (the 53rd buy today at the
live price), is 53 buys, $5,300 invested, 23.31 τ at an average $227.38, worth $3,527, -$1,773 (-33.5%). The same
$5,300 all on Dec 15, 2025 (at $269.19) would be worth $2,979 (-43.8%). $100 every month over 1Y: 12 buys, $1,200 in,
$772 now (-35.6%). $250 every month over 2Y: 24 buys, $6,000 in, $3,184 now (-46.9%). $50 every day since the
listing: 1,030 buys, $51,500 in, $25,807 now (-49.9%).

**Browser checks** (local `next start` on ports 3581 and 3582, Chrome blocking every other host): 320, 390, 768, 1,024
and 1,440 px with and without JavaScript; every control at every width (each Every and Over; amounts 250, empty,
"abc", 0.5, 1,000,001, 12.50, $1,000,000 and 99.995; a blur after an invalid one; a reload keeps the choice); live mids
fed through `/swarm/api/hub/live` at 1.08, 0.85 and 1.6 times on Week (no buy today) and Day (a buy today): the value
tiles change, TAO held only on Day, and the page height, the panel's box and every tile's box stay the same (0 px); no
page errors.

**Review fixes (Dec 14).** Two independent reviews (a method check against an independent calculator, and a page
review at nine widths), each finding reproduced on a local `next start` (port 3585) before the fix:

- **1Y meant 366 days (medium; N1, F5).** The window counted both its first day and today, so 1Y was 366 days with
  13 monthly buys ($1,300 for "$100 a month over a year"), while TAO price's 1Y just above is 365 days. Now today is
  the window's last day and the monthly day comes from tomorrow's date: 3 buys for 3M, 6, 12 and 24, at month ends too
  (May 31 less 3M starts Mar 1 and buys on the 1st). The default's first buy moved from Dec 14, 2025 ($279.94) to
  Dec 15, 2025 ($269.19), and its 53rd buy is today at the live price.
- **"12,50" read as $1,250 (high; F1).** Every comma was taken as a thousands mark. Comma decimals now read as such
  (above); "1,00,0" and "0,995" are invalid and show the coral hint.
- **The amount box cut large amounts (medium; F2).** 9ch showed "999999.99" as "$ 99999.99" while typing and
  "$ 999999.9" after. 11ch with 4 px sides fits any 10 characters (maxLength 10; 0 px over for "9999999999" at 320,
  390 and 1,440), and the row stays one line at 390.
- **Phones: three rows of tiles above a small chart (medium; F3).** At 390 the plot started 578 px into an 815 px
  panel. Three over two, chips beside their values (both keep their room, so a tick cannot move a chip under its
  value): the plot starts 462 px into a 699 px panel at 390 (544 to 582 into 781 to 819 at 320), the second lines
  kept.
- **Server price beside TAO price's Now (low; N2).** Prerendered, the DCA used the candle's close ($154.01) beside a
  Now of $153.97; it now uses the marks' mid whenever it is from the candles' UTC day (Dec 14 17:30 prerender: both
  $150.38).
- **0.995 became $1.00 (low; N5)**, **a typed prefix became the saved amount (low; F7)**, **mixed τ decimals in the
  table (low; F4)**: fixed as above. **Screen readers (low; F6):** the range group is named "Over" like its label
  (TAO price's group is "Time range"), and the "US dollars, 1 to 1,000,000" hint is `hidden`, read as the box's
  description only.
- **Compact tiles did not add up (low; N4).** At $27.0M invested and $18.9M value the profit reads -$8.11M: from
  $100,000 each figure is rounded on its own, and the notes no longer claim they add up there.
- **Tests that could not fail (low; N3).** `hub-dca` now checks the add-up rule on whole dollars with cents in the
  amount invested (365 x $12.34), the Lump sum chip against an independent count, a past row's Value at that day's
  close, a month's Avg price as spent over TAO, and a profit that rounds to $0.00 staying muted. Each of the five
  reviewer mutations to `lib/hub/charts/dca.ts`, and one per fix above, now fails a test.

Checked after the fixes (port 3585, Chrome blocking every other host): 320, 360, 390, 430, 768, 1,024 and 1,440 px,
with JavaScript in eleven scenarios each ($1 to $1,000,000; Day, Week and Month; 3M to ALL) and without: no overflow,
overlap, clipped text, NaN or dash, every phone control 44 px or more, no page errors. Live ticks at 1.05, 0.95, 1.099
and 0.901 times at 320, 390 and 1,440 in four scenarios: 48 ticks, the panel, every tile, chip and second line and the
page height moved 0 px.

## Dec 14, 2026: TAO hub, chain track B1 (jump bar, Staking, registration cost)

Built on branch `taohub-chain` (from the DCA branch, eded0e6) only: not pushed, no pull request, nothing live until
Jesus approves the screenshots. The first batch of the chain track in the TAO hub plan: the snapshot reads more of the
chain in the same three POSTs, a new Staking panel, a fourth tile on the Deregistration watch and a jump bar for the
Bittensor section. Nothing above the Bittensor section changes (checked below).

- **Jump bar** (`BtJump.tsx`). The section's first row: one word per group, Price (TAO price), Staking and Subnets (Sum
  of subnet prices, the first panel of the subnet group); Supply joins when its panel lands (a chip shows only when its
  panel is on the page). 44 px tall, its chips 44 px touch targets, one row that scrolls sideways if it ever does not
  fit. Sticky while the section is in view: at the top from 1,024 px, under the 56 px phone bar below that; it leaves
  with the section's last panel, before The Attention Cycle. A sticky grid item sticks across its whole grid, checked in
  Chrome, so `Section.tsx` is untouched. The current group (the last whose first panel's top is at or above 140 px,
  HubClient's own rule) gets `aria-current="true"`: text colour and a 2 px underline, never gold. It uses its own
  `data-bt-jump` attribute, so the Sidebar's section highlight (its `data-spy` links) is unchanged. A chip, or any link
  to a Bittensor panel, lands with the panel's top 12 px under the bar (`scroll-margin-top` 56 px, 112 px under
  1,024 px). Without JavaScript the chips are plain anchors and land the same way. A shared link opened cold (a full
  load of `/#staking`) is landed again once the page has loaded (the load event, then two frames, an instant
  `scrollIntoView`; since the merge with the market track this runs in `HashLanding.tsx`, one component for the whole
  section, not in the bar), only for a target inside the section and never after the reader has scrolled, touched or
  pressed a key: with smooth scrolling the browser's own landing ran while hydration still changed the layout above
  and stopped up to 124 px off at 1,440 px (on main too, for the panels it had). Every chip is at least 44 px wide.
- **Staking** (`StakingPanel.tsx`, after TAO DCA). Five tiles: Root yield (a split tile whose visible keys are "Root
  yield", "Root" under a 300 px panel body, and "18% take"; "a year, alpha at spot"), After inflation (teal or coral),
  Root gate (Open or Closed, "EMA 1.15 > 1" under it: the EMA sum against the 1 it must pass, narrow no-break spaces
  around the sign so it stays one line at 320 px), Staked (total stake over TAO issued, the τ under it) and Hold half of
  root ("3 of 64" over "root UIDs": 48 of the 64 hold a validator permit, so they are not all validators). Without the
  hourly root read Hold half of root is left out (four tiles, two by two below 880 px), never n/a. Every sub sits at
  the foot of its row, one line at every width from 320 px. The tiles' text and order come from `stakingTiles`
  (pure). Then "Daily emission by role": one bar per role, τ a day with its share, Root stakers in the one accent
  colour (`m-cat1`), the rest neutral; recycled alpha only when it is above 0; on phones each name sits over its bar
  10 px right of the axis line, as in Emission share. How to read this: Block, Root τ, TaoWeight, Take range, Gate
  subnets (with the EMA sum at three decimals), Minted vs alpha, Root UIDs, Top 1, 5, 10, Root read. The table view
  lists every role and the total. No validator is named anywhere: the root read keeps counts and shares only.
- **Method** (`lib/hub/staking.ts`, pure, in PURE). Over the subnets the chain emits to (first emission block set,
  subtoken enabled, registration allowed; 135 on Dec 14): each subnet's alpha out emission a block at its spot price,
  times 7,200, split by its five emission weights and its gamma share; root's share is min(V, V0 x / (x + A)) with
  V0 = (1 - 11,796 / 65,535) / 2, x = root τ times TaoWeight and A = the subnet's alpha in, out and reservoir, matching
  the chain's own `root_share` to under 1e-8 on five subnets in the recording. The root gate is open while the EMA
  prices of those subnets add up to more than 1; closed, root gets 0 and its share is counted as recycled. The sum uses
  each subnet's stored moving price; the chain's `get_moving_alpha_price` counts 1 for a stable subnet
  (`SubnetMechanism` 0) instead. Every subnet the chain emits to is dynamic today (the two sums are equal at blocks
  9,722,443 and 9,722,532), so the snapshot does not read the mechanism; a stable subnet in the emit-to set would need
  it (an assumption, Dec 14, 2026). Root yield
  is root's τ a day times 365 over root τ; after the take it is times (1 - the largest take); inflation is 7,200 times
  the block emission times 365 over TAO issued; After inflation is (1 + gross) / (1 + inflation) - 1. All or nothing:
  if any emit-to subnet lacks a number, or a subnet's weights and gamma do not add up to 1 (1e-6), the bars and the
  yields read n/a instead of a partial sum.
- **Deregistration watch.** A fourth tile, Registration cost (the chain's own `get_network_registration_cost`, 2 dp),
  "1 τ floor in 70 h" (or "at the 1 τ floor") under it; Open slots gains "16 new in 30D" (subnets registered in the
  last 216,000 blocks). How to read this adds Next window (the last registration plus `NetworkRateLimit`), Cost decay,
  Decay interval, Floor and Last registered. The cost is also rebuilt from the lock values with bigints (the last lock
  doubled, less the last lock over the decay interval for each block since); when that does not equal the runtime's
  answer to the rao, the tile keeps the chain's cost and the floor time, Cost decay, Decay interval and Floor are left
  out. The tile's and the lines' text comes from `registrationText` (pure, `lib/hub/charts/staking.ts`), tested at the
  fixture's block. Four tiles in a row, two by two under 600 px.
- **Reads.** `hub-bittensor-v3`: POST 2 grows from 12 to 23 calls (TotalStake, TaoWeight, MaxDelegateTake,
  MinDelegateTake, BetaIndexSnapshot, the registration cost runtime call, NetworkLastLockCost, NetworkMinLockCost,
  NetworkLockReductionInterval, NetworkRateLimit, LastRateLimitedBlock for the last registration) and POST 3 from three
  maps to nine (SubnetEmissionWeights, Swap.BalancerAlphaReservoir, SubnetGammaEmission, SubtokenEnabled,
  NetworkRegistrationAllowed, Swap.FeeRate): 1,251 keys for 139 netuids instead of 417, still one block, still 3 POSTs
  warm. The new items are soft: one missing from the runtime's metadata is not asked for, and one that errors or does
  not decode makes only its own numbers null (a server warning), never the snapshot. About 52 KB per entry at 138
  subnets (0.7 KB of staking totals, 6.1 KB of each subnet's alpha in and fee rate for B4). `hub-bt-root-v1` (new,
  hourly, tag `hub-bt-root`): the root metagraph (`get_metagraph(0)`, 2 POSTs, 1.9 s live), kept as block, UIDs,
  permits, total and the top 1, 5 and 10 shares and the half count only, a few hundred bytes; source `btroot`, age
  note after 3 h. The yield and the tiles are worked out at render from the stored totals.

Dec 14, 2026, 18:32 UTC, block 9,722,402 (TAO $149.84 on the page, Hyperliquid mid $149.525 at 18:38): Root yield
6.66% gross, 5.46% after the 18% take, After inflation -4.01% (inflation 11.11%), Root gate Open (EMA sum 1.148 over
135 subnets), Staked 63.82% (7,550,511 τ), Hold half of root 3 of 64 (48 with a validator permit; top 1, 5 and 10:
18.0%, 63.4% and 78.4%, root read at block 9,722,347). A day: Miners 3,477.8 τ (41.8%), Subnet stakers 2,282.2 τ
(27.4%), Owners 1,387.9 τ (16.7%), Root stakers 1,035.5 τ (12.5%), Gamma 68.3 τ (0.8%), Burned alpha 64.5 τ (0.8%),
8,316.1 τ in all against 3,600 τ minted. Deregistration watch: 22 open slots (138 of 160), 16 new in 30D, Registration
cost 267.33 τ, falling 0.0126 τ a block (interval 14,400 blocks) to the 1 τ floor at block 9,743,516 (70.4 h), next
window at block 9,725,595 (10.6 h), last registration at block 9,714,795. Checked by curl against Opentensor's archive
at the same block: TotalIssuance 11,830,185.845 τ, TotalStake 7,550,510.881 τ (63.824%), SubnetTAO of root
5,677,580.698 τ, TaoWeight 0.18, MaxDelegateTake absent (the default, 11,796 / 65,535), the runtime's registration
cost 267.326049408 τ, the last lock 181.639932498 τ (doubled, less 7,607 blocks at 0.012613884 τ: 267.326 τ).

**Browser checks** (local `next start` on port 3601 and the DCA build eded0e6 on 3602 as the baseline, Chrome blocking
every other host, live answers fed through `/swarm/api/hub/live` from the local server with TAO's mid 1.37% up): 320,
390, 768, 1,024 and 1,440 px with and without JavaScript. Every section above Bittensor (Sentiment, its BTC and
heatmap panels, Whales, Long vs short) has the same top and height as the baseline at every width, with and without
JavaScript (Sentiment 121 and 1,676, Whales 1,852 and 601 at 1,440; 127 and 1,848, 2,016 and 638 at 390). The bar
sits at 0 (1,024 and up) or 56 px (below) through Staking and the Deregistration watch; each chip lands its panel's
head 13 px under the bar and moves `aria-current` to itself, the Sidebar keeps Bittensor current, and above the
section the Sidebar shows Whales and no chip is current. A live tick moved the TAO tile ($149.97 to $152.02 at 1,440)
and no panel (0 px); the only layout shifts are the Sentiment macro table's at load (0.0002 to 0.0089), the same on
the baseline. No horizontal scroll, no clipped tile text, no gold in the new panels, no page errors. The page's HTML
is 1,390,128 bytes against the baseline's 1,364,589 (+25,539, +1.9%; gzip +4,318), both read the same minute.

**Review fixes** (Dec 14, 2026, two reviews of the batch, each reproduced first on a local `next start`). The Hold half
of root sub said "validators on root" for 64 root UIDs of which 48 hold a permit, and broke over two lines at 320 to
390 px: now "root UIDs" ("root UID" for one). The root yield split showed only "Gross" and "18% take" (its label is
for screen readers): its first key is now "Root yield". The gate's "EMA sum 1.147" broke at 320 and 360 px and gave
no threshold: now "EMA 1.15 > 1", the precise sum in How. The split tile's sub sat 7 px above its neighbours' at
1,440 px (3 at 390): every sub now sits at the foot of its row. The role names on phones touched the axis line: 10 px
in. The Price chip was 43 px wide at 320 px: every chip is at least 44. A missing root read showed n/a: the tile is
left out (checked with the read forced to fail: four tiles, one row at 1,440 px, two by two from 768 down, no n/a).
Cost decay and Decay interval showed even when root.rs's formula missed the chain's cost: now only when it matches. A
shared link to a panel landed under the bar on desktop with smooth scrolling (the Deregistration watch's head 124 px
under it at 1,440 px): it is landed again after load, and every panel's top now lands 12 px under the bar (its title
28 px) at 390 and 1,440 px with and without JavaScript and reduced motion, and at 768 and 1,024 px with JavaScript. The Deregistration watch's registration text moved to a
pure function with tests, and new tests guard TaoWeight in the roles, each of the three emit-to maps on its own, the
How lines Gate subnets and Root read, the singular, and a root UID with no stake. Each new test fails with its finding
put back (23 of 23).

Dec 14, 2026, 19:48 UTC, block 9,722,782 (TAO $149.42 on the page, Hyperliquid mid $149.505 at 19:53): Root yield
6.62% (Root yield) and 5.43% (18% take), After inflation -4.04% (gross vs 11.11%), Root gate Open (EMA 1.15 > 1; How:
135 subnets, EMA sum 1.147), Staked 63.82% (7,550,187 τ), Hold half of root 3 of 64 root UIDs (root read at block
9,722,656: 48 with a validator permit, top 1, 5 and 10 18.0%, 63.4% and 78.5%). A day: Miners 3,474.4 τ (41.8%),
Subnet stakers 2,283.7 τ (27.5%), Owners 1,385.4 τ (16.7%), Root stakers 1,029.3 τ (12.4%), Gamma 67.0 τ (0.8%),
Burned alpha 64.4 τ (0.8%), 8,304.2 τ in all. Deregistration watch: 22 open slots, 16 new in 30D, Registration cost
262.53 τ (1 τ floor in 69 h), Next window 9.4 h (block 9,725,595), Cost decay 0.0126 τ a block, Decay interval 14,400
blocks, Floor 1 τ at block 9,743,516 (69.1 h), last registered at block 9,714,795. Rechecked on port 3604: every
section above Bittensor has the same top and height as main at 320, 360, 390, 430, 768, 1,024, 1,280, 1,440 and 1,920
px, with and without JavaScript; the Staking panel is 14 px shorter on phones (no sub wraps); three live TAO ticks at
each of those widths moved no panel or tile (0 px); no horizontal scroll and no page errors.

## Dec 14, 2026: TAO price averages and record close, TAO vs BTC, /tao

Built on branch `taohub-mkt` only (not pushed, no pull request, nothing live until Jesus approves the screenshots).
Batch B2 of the TAO hub plan: a fifth tile and two average lines on TAO price, a "TAO vs BTC" panel right after TAO
DCA, and the short link joinswarm.ai/tao. No new upstream request and no new cache key.

- **From record close** (TAO price's fifth tile). TAO now, the same price as Now (the live mid), against the highest
  completed UTC daily close since Hyperliquid listed TAO (Feb 19, 2024), that close and its date under it. Closes, not
  wicks: the record is $731.62 on Mar 7, 2024, not that day's $786.61 high; today's open candle never counts, and on a
  tie the earlier day stays the record. The tile reserves the width of the served value, so a tick never moves it.
  Under the value "close $731.62, Mar 7, 2024" at every width (the date never splits). Five tiles in one row from a
  640 px panel body (880 px before the B2 review), three over two under it, phones included (it was four, two by two on
  phones); under an 880 px body the tiles show their short labels ("From record", on ALL "All change" and "All high").
- **50D and 200D averages.** The mean of the last 50 and 200 completed daily closes (`movingAverage` in
  `lib/hub/candles.ts`; worked out from the server's candles, since a live tick moves only today's open candle, which
  neither counts), drawn on 90D, 1Y and ALL, never on 30D. Solid lines told apart by weight, never dashed: 50D avg
  2 px in tick colour (`--viz-tick`), 200D avg a 1 px reference line (`--viz-ref`), both 5.47:1 on the panel, under
  the cream price line; no gold; keys in whole pixels. Their key ("50D avg", "200D avg") has its own row above the chart with the range toggle
  at its right from a 600 px panel; the row keeps its height on 30D, where the key is empty. The crosshair adds both
  averages for the day, the table two columns (8 on 90D, 1Y and ALL, 6 on 30D; "new" before TAO's 50th or 200th close,
  said in the ALL caption), How to read this five lines: Record close, 50D avg, 200D avg, 50D vs 200D (the last cross:
  "under since Nov 26, 2026") and Now vs 200D.
- **TAO vs BTC, data.** TAO's daily candles (`hub-hl-tao-1d-v1`), the Bitcoin sentiment panel's BTC daily closes
  (`hub-hl-btc-1d-v3`) and the marks' TAO and BTC mids: three reads the page already makes. The ratio is the TAO close
  over the BTC close of each completed UTC day both have (`taoBtcSeries` in `lib/hub/charts/taoBtc.ts`: a TAO day once
  its candle closed before the candles' read, a BTC day once it ended before its read); today it is the live TAO mid
  over the live BTC mid, both from the same live read (`liveTaoBtc` in `lib/hub/live.ts`). The 24H chip is TAO over
  its mark 24 hours ago, over BTC over its mark 24 hours ago, less 1 (the marks' own `prevDayPx`).
- **TAO vs BTC, tiles** (five). TAO/BTC (4 significant digits, a 24H chip, sats under it); Ratio change, a split tile
  of 7D, 30D and YTD (now against the close 7 or 30 UTC days before today, or on Dec 31 of last year; a missing day
  reads n/a); vs 200D avg (now against the mean of the last 200 completed daily ratios, that mean under it);
  Correlation 30D (Pearson, of the daily log returns of the last 30 completed days both have, consecutive days only;
  beta under it); Volatility 30D (TAO's, the sample SD times the square root of 365; BTC's under it). One row from an
  880 px body, Ratio change wider for its three values; from 440 px TAO/BTC and Ratio change over the other three;
  under 440 px two rows as well (TAO/BTC, vs 200D avg and Correlation, then Ratio change across two columns beside
  Volatility; three rows before the B2 review). Every live value reserves the width of the served one.
- **TAO vs BTC, chart.** The daily ratio (the 1.5 px cream price line, a ring on the live point) and its 200D average
  (a 1 px reference line, TAO price's own `.tao-a200`), one right axis in BTC; 90D, 1Y and ALL, default 1Y, the last
  point today at the live mids. Crosshair: the ratio, sats, vs previous day, the TAO and BTC closes in dollars, the
  200D average. Under a 600 px panel the plot is 240 px tall and the toggle sits under it.
- **Table, How to read this, footer.** Table: Day (UTC), TAO, BTC, TAO/BTC and 200D avg over the selected range,
  newest first, today's row marked live; "new" in 200D avg before 200 days of ratios, said in the caption. How to read this: Ratio, Now, 7D vs, 30D vs, YTD vs, 200D avg, Correlation and
  Beta (30D, 90D, 1Y), Volatility (the same three), 30D returns, Method, High, Low, Days, Prices. Footer definitions:
  TAO record close, 50D and 200D avg, TAO/BTC, Ratio change, TAO/BTC 200D avg, Correlation 30D, Volatility 30D.
- **Without JavaScript** both panels render the server's numbers whole (tiles, the default range's chart, the table
  and How to read this). Without TAO or BTC candles TAO vs BTC shows "Unavailable. Hyperliquid did not answer, so no
  TAO/BTC ratio is shown." Its age note follows whichever read turns clearly old first (`taoBtcAge`: TAO's candles
  after 30 min, BTC's closes after 3 h) and says that read's time; it sits in the header's corner on desktop, so it
  moves nothing.
- **joinswarm.ai/tao.** A redirect in `next.config.ts` (joinswarm.ai hosts only, like the site's other host rules) to
  `/#bittensor`, temporary (307), so the section can move or get its own page later. The browser keeps the fragment
  from the Location header; a query is kept (`/tao?x=1` goes to `/?x=1#bittensor`); `/TAO` matches too (Next matches
  paths without case). martinezaccess.com is unchanged (its /tao is still its 404). Since the B2 review the section's
  heading lands at its scroll margin at every width (`HashLanding.tsx`, below).

Dec 14, 2026, 18:54 UTC, Hyperliquid read by curl (1,030 TAO daily candles from Feb 19, 2024, the BTC daily candles,
`metaAndAssetCtxs` and `allMids`: TAO $149.125, BTC $46,765.5), checked against an independent count from the raw
answers and against the page with the same mids fed to its live prices (320 to 1,440 px, every figure the same; a read
at 18:16 matched as well). TAO price: record close $731.62 (Mar 7, 2024), From record close -79.6%; 50D avg $196.29,
200D avg $224.72, 50D under 200D since Nov 26, 2026; Now vs 200D -33.6%. TAO vs BTC: 0.003189 (318,878 sats); 24H
+2.81% against the curl's marks (TAO $148.78, BTC $47,967 a day before; the page's own later marks read gave +2.77%);
7D -0.9% (from 0.0032180 on Dec 7), 30D +11.4% (0.0028636, Nov 14), YTD +27.5% (0.0025008, Dec 31, 2025); 200D avg
0.0032191, vs 200D avg -0.94%; correlation 30D 0.78, beta 0.95 (90D 0.74 and 1.18, 1Y 0.66 and 1.20); volatility 30D
TAO 104%, BTC 86% (90D 95% and 59%, 1Y 89% and 49%); high 0.012372 (Feb 19, 2024), low 0.0021736 (Feb 11, 2026);
1,029 shared completed days.

**Browser checks** (local `next start` on port 3611, Chrome blocking every other host): 320, 390, 768, 1,024 and
1,440 px with and without JavaScript; every range on both panels, the crosshair, How to read this and the table; live
mids fed through `/swarm/api/hub/live` (the real mids, then a higher ratio at TAO $171.42 and BTC $45,012, a lower one
at $118.07 and $52,987, then a small move): TAO price, TAO DCA, TAO vs BTC and Sum of subnet prices, every tile, chip
and the plot moved 0 px; no page errors. The age note forced on at 768, 1,024 and 1,440 px (pointer and touch) moves
nothing; at 390 it takes the header's next line, as on the other panels. curl: joinswarm.ai/tao answers 307 with
`location: /#bittensor`; every other path on both hosts answers as before.

**Design calls.** Volatility 30D is one tile (TAO's value, BTC's under it), not a split tile: split, it showed only the
keys "TAO" and "BTC" with no label. Ratio change stays split (its three windows, "TAO/BTC change" under them). The
averages and the record close count completed closes only, so they never move on a tick. Correlation pairs only
consecutive days both coins have, so a gap never makes a two day return. The TAO vs BTC section adds about 89 KB of
HTML (three chart widths and the 1Y table's 365 rows); the hub page is 1.48 MB, 290 KB gzipped.

**B2 review fixes (Dec 14, 2026).** Each reproduced on a local `next start` first (port 3614, Chrome blocking every
other host); before and after measured the same way.

- **TAO vs BTC had three tile rows on phones (high).** At 320 and 390 the plot started 365 and 372 px into the panel.
  Now two rows at 320 to 430 (three columns, 1.5, 1.3 and 1 fr: TAO/BTC, vs 200D avg and Correlation, then Ratio
  change across two beside Volatility; its three values at 16 px under a 320 px body): the plot at 323 and 326 px, the
  panel 644 and 647 px tall (686 and 693 before). Nothing leaves its tile from 320 to 1,440 px; "104% TAO" and
  "0.0032191 BTC" wrap at their space on the narrowest phones.
- **TAO price tiles in two rows at 768 and 1,024 (medium).** One row from a 640 px panel body now, with the short
  labels under 880 px: the plot at 241 px instead of 308, the panel 724 px instead of 791.
- **n/a in the ALL tables (medium).** 248 cells in TAO price, 199 in TAO vs BTC. An average that does not exist yet
  now reads "new" (the screener's word for a subnet newer than a column), and the ALL captions say so; 0 n/a.
- **BTC closes a day late after 00:00 UTC (medium).** The `hub-hl-btc-1d-v3` entry was keyed by the UTC month, so for
  up to an hour after midnight TAO vs BTC lacked yesterday's BTC close. It is keyed by the UTC day ("2026-12-14") and
  falls back to yesterday's entry when the day's first read fails: one more read a day, same shape, no key bump.
- **A price read on the last completed day (low).** `rangePoints` dropped that day's close for an older price; it now
  keeps the close and adds no point.
- **The age note ignored the BTC read (low).** It follows whichever read turns clearly old first (`taoBtcAge`).
- **The 50D line at 2.04:1 (low).** Now `--viz-tick` at 2 px, the 200D `--viz-ref` at 1 px (5.47:1 each); the keys were
  2.5 and 1.5 px in CSS but drew 2 and 1, now whole pixels.
- **The record's basis on phones (low).** The sub says "close $731.62, Mar 7, 2024" at every width.
- **ALL made TAO price 14 px taller at 320 (low).** ALL's tiles read "All change" and "All high" in a narrow panel; the
  panel keeps one height on every range (685 px at 320, 672 at 390, 724 at 768, 716 at 1,440).
- **/tao landed with the heading out of view (low).** The browser's smooth scroll to the fragment ended where the
  section was before the panels above settled: `#bittensor` at -28 px at 1,440 (158 at 1,280, 179 at 1,024). Once the
  page runs, and again when its fonts are in, `HashLanding.tsx` puts an anchor inside the Bittensor section at its
  scroll margin at once (never after the reader scrolls, clicks or presses a key, never after 5 s; renders nothing).
  Now 16 px at 1,024 to 1,440 and 72 px at 390 and 768, still there at 3 s; a wheel after landing is never pulled back.
- **Not changed.** The page HTML (low): 1.48 MB (1,483,325 and 1,484,573 bytes on two reads); TAO vs BTC is about 89 KB of it (the 1Y table about 55 KB,
  the three chart widths about 29 KB), TAO price about 74 KB. Left for Jesus: a shorter table or one chart width would
  trim it, at a cost to the no-JS page. The 30D volume tick ("99.3K TAO") cut by 1 px on phones: the same on the live
  page before this batch (its geometry is unchanged), so left for a later pass.

Checked Dec 14, 2026 at 20:57:20 UTC with the live mids (TAO $147.485, BTC $46,555.5; a direct `allMids` at 20:57:27
gave $147.26 and $46,529.5): TAO price Now $147.49 (-0.93% 24H), 90D change -32.3%, 90D high $341.48, This month
-19.5%, From record close -79.8% (147.485 / 731.62 - 1); TAO vs BTC 0.003168 (316,794 sats, +1.99% 24H), 7D -1.6%, 30D
+10.6%, YTD +26.7%, vs 200D avg -1.59% (0.0032191), correlation 30D 0.78 (beta 0.95), volatility 30D TAO 104%, BTC
86%. Live mids fed at TAO $152.31, $143.07 and $147.80 (BTC $47,100.2, $45,900.9, $46,000.1): no tile, key, plot or
panel moved at 390 or 1,440 px.

## Dec 14, 2026: TAO hub, chain track B3 and B6 (Supply and halving, Stake flow)

Built on branch `taohub-chain` (on bc9a5d7, round 1 of the TAO hub merged) only: not pushed, no pull request, nothing
live until Jesus approves the screenshots. Two new panels and one How line, all from one new archive entry per day
block. Nothing above the Bittensor section changes, and the round 1 panels keep their place and height (checked below).

- **Supply and halving** (`SupplyPanel.tsx`, id `supply`, between the Price group and Staking; the jump bar's Supply
  chip now shows). Five tiles: TAO issued ("56.34% of 21M"), Next halving (the date, "in 1,089 days"), Yearly inflation
  ("3,600 τ minted a day"), Net issued 30D (TAO issued now less at the first 30D day block, normalised to 30 days by
  block time, "τ a day" under it) and Market cap (TAO issued times the page's TAO price, live with Hyperliquid's TAO
  mid, FDV under it; it keeps the served text's width, so a tick never widens the tile). One row from an 880 px panel
  body; TAO issued and Next halving over the other three below that, phones included (fix round below). Then the line:
  TAO issued every 216,000 blocks from Sep 17, 2023 (block 1,296,000), the snapshot as its end dot, on a 0 to 16M axis,
  with 1 px reference lines at 10.5M and 15.75M labelled "Halving 1 at 10.5M" and "Halving 2 at 15.75M" at the left 8 px
  over their lines (the first under its line on phones), and the first halving's block (7,103,975) as a ring on the
  10.5M line with a 1 px drop to the time axis. A monthly point not read yet is a break in the line, never filled in;
  nothing is drawn after the snapshot (no projection). The table lists the read points only: an entry not in yet has no
  block time of its own, so it gets no row rather than an estimated date. How to read this: Block, Block emission, To
  go, Date at 12 s a block, At the 30D net pace, Net issued window, Minted over the same 30 days, Monthly points (how
  many are in), then the four steps that are not emission (Late 2023, May 2024, Jul 2025 and Sep 2026, recomputed from
  the entries with the runtime versions at their ends), each shown only once its blocks are in.
- **Stake flow** (`StakeFlowPanel.tsx`, id `flows`, after Staking, in the Staking group). A 1D, 7D, 30D and 90D toggle
  (1D first) at the right of the tiles' row, under them on phones. Four tiles: Net flow (τ, its dollars at the page's
  TAO price, live with Hyperliquid's mid, under it), In and out (a split tile, keys Stake in and Stake out, In and Out
  on the narrowest phones, each with its subnet count; under a 300 px panel body Net flow and In and out each take the
  whole row, Chain flow and Root TAO side by side under them), Chain flow ("Pools" under it: net flow plus chain flow,
  the pools' own change) and Root TAO (the change in root's pool over the window, root's share of stake under it). 1D
  and 7D come from the screener's 5 minute archive read (the same rows as its Flow 1D and 7D columns, so the two always
  agree) and draw diverging bars, the largest 8 inflows then the largest 8 outflows, each with its signed τ; on phones
  each name sits over its own bar, 5 px above it and 13 px clear of the bar before. 30D and 90D come from the day
  blocks: one column a day pair, its net subnet flow (teal above zero, coral below) and root's daily change as a line in
  the first categorical colour; a day pair that is not in or failed its checks is a gap band ("No data"), and root's
  line breaks there, never interpolated. The totals of a 30D or 90D window show only when every day block is in and
  no day is a gap; until then the window cannot be chosen (fix round below). The table lists every compared subnet
  (1D and 7D: Flow 1D, Flow 7D, Pool; 30D and 90D: Flow, Chain flow, Days, Pool). How to read this: Window (its blocks),
  Times, Flow, Subnets compared, then for 1D and 7D New, left out (registered after the window began) and Pool check,
  for 30D and 90D Day blocks in, Days compared, Pool check, New in window (counted from their registration), Replaced
  in window and Root gaps, then Root TAO to now (root's pool now less at the first 30D day block, which runs to the
  snapshot, so it is not the 30D tile) and Root share (now and at that block).
- **Staking.** How to read this gains Basket index 30D: the basket index's change since the first 30D day block
  (BetaIndexSnapshot's stake level now over then, less 1) ("block 9,511,200 not read yet" until that entry is in).
- **Method** (`lib/hub/supply.ts`, pure, in PURE, and `lib/hub/charts/supply.ts` and `lib/hub/charts/stakeFlow.ts`,
  pure). Net issued 30D, the Basket index 30D and root's share then follow the hub's own day-block convention
  (`historyBlocks`): the 30D anchor is the snapshot's block less 216,000, and the day blocks are the multiples of 7,200
  strictly after it. Stake flow's 30D and 90D are the 30 and 90 day pairs (31 and 91 day blocks) ending at the newest
  day block at least 20 blocks behind the snapshot (fix round below). The monthly blocks are every multiple of 216,000
  from 1,296,000; one more block (9,079,200) gives the Sep 2026 step its runtime. 127 blocks in all at block 9,723,980.
  A netuid counts in a day pair only when NetworkRegisteredAt has the same value at both blocks and its pool agrees with
  the two flow counters (`FLOW_CHECK_RAO`, 0.05 τ); a netuid that misses is left out of that day, and a day where more
  netuids miss than agree is a gap. Root is apart: its pool also grows by root claims that neither counter books, and a
  day where that growth passes 10,000 τ (Sep 15 to 16, 2026: 172,163.8 τ, a runtime reconciliation) is a gap on root's
  line only. The flow counters were reset every block until Jun 30, 2026, so nothing before that day is charted.
  Halving: the next threshold of 21M x (1 - 2^-n) above TAO issued (10.5M, 15.75M, 18.375M), its date at the runtime's
  block emission and 12 s a block from the snapshot's block time; At the 30D net pace uses Net issued 30D instead.
  Inflation is the block emission times 7,200 times 365 over TAO issued.
- **Reads.** `hub-bt-net-day-v1` (new, tag `hub-bt-net-day`): one entry per block, read once from Opentensor's archive
  node and kept (a finalized block never changes): Timestamp.Now, TotalIssuance, TotalStake, root's SubnetTAO,
  BetaIndexSnapshot and the runtime version, plus, from block 9,072,000 on, SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO
  and NetworkRegisteredAt for netuids 0 to 160, in one `state_queryStorageAt` (2 POSTs: the hash, then about 650 keys).
  About 9 KB with the per-subnet keys and 0.3 KB without in the local Data Cache. The archive refuses historical work
  (-32004) after about 21 blocks in a burst, then allows about 6 a minute (probe P2), so new blocks are read one at a
  time, at most 6 a minute per instance, and none for 15 minutes after any archive read of the instance saw a -32004
  (now the named `HistoricalBudget` error), so the screener's 5 minute read keeps priority; a block held back that way
  is never cached and is asked again on a later render, and a render waits 15 s at most for the entries, the reads going
  on after the response. A cold fill is about 127 blocks, about 25 minutes of renders, then one new block a day.
  `hub-bt-recent-v4` (was v3): each window of the screener's read also keeps its chain flow and root change, from the
  keys it already reads (0 new POSTs, 19,206 bytes on Dec 14). Source `btnet`, age note after 26 h.

Dec 14, 2026, 22:00 UTC, block 9,723,442 (TAO $145.84 on the page; Hyperliquid mid $145.975 at 22:06, fed to the
browser): TAO issued 11,830,703 τ (56.34% of 21M), Next halving Dec 7, 2029 (in 1,089 days; 3,919,297 τ to 15,750,000,
7,838,594 blocks; Jan 28, 2030 at the 30D net pace), Yearly inflation 11.11% (3,600 τ minted a day), Net issued 30D
+103,065 τ (3,436 τ a day; block 9,511,200 to 9,723,442, 29.48 days, +101,295 τ, against 107,976 τ minted over the same
30 days), Market cap $1.73B (FDV $3.07B). Monthly points 40 of 40; the steps: Late 2023 up to +278,640 τ a month above
emission, May 2024 -743,400.7 τ (runtime 144 to 150), Jul 2025 +369,527 τ above emission (runtime 277 to 292), Sep 2026
+169,585.7 τ above emission (runtime 458 to 459). Staking's Basket index 30D +0.0147% since block 9,511,200. Stake flow,
1D (block 9,716,229 to 9,723,428, Dec 13, 21:57 to Dec 14, 21:57 UTC, 138 subnets compared, every pool within 0.05 τ):
Net flow -13,866 τ (-$2.02M), in +7.36K τ over 42 subnets, out -21.2K τ over 96, Chain flow +2,570 τ (Pools -11,295 τ),
Root TAO +15,199 τ (75.2% of stake); 7D: -41,141 τ, +9.62K over 43, -50.8K over 91, +21,910 τ (Pools -19,231 τ), root
+63,508 τ; 30D (block 9,511,200 to 9,720,000, 29 days): -155,442 τ (-$23.0M), +17.2K over 33, -173K over 109, +92,459 τ
(Pools -62,983 τ), root +149,113 τ; 90D (block 9,079,200 to 9,720,000, Sep 16, 09:05 UTC to Dec 14, 10:31 UTC, 89 days,
90 of 90 day blocks in, 89 of 89 days passed, 137 subnets compared, 29 new in the window, no root gap): -395,713 τ
(-$57.8M), +28.2K over 42, -424K over 113, +283,656 τ (Pools -112,057 τ), root +195,082 τ. Root TAO to now +168,843 τ
since block 9,511,200; root's share of stake 75.24% now, 73.83% then. Checked: TotalIssuance at block 9,723,386 from
Opentensor's public node by curl, 11,830,675.229 τ at 21:49:12 UTC, the tile's 11,830,675 at that block; the 30D window
recomputed from probe P3's recorded day blocks (read separately, Dec 14, 10:31 UTC) gives the same -155,441.6 τ, in
+17,215.9 τ over 33, out -172,657.6 τ over 109, chain flow +92,459.1 τ and root +149,113.3 τ.

**Browser checks** (local `next start` on port 3631 with every day block in, Chrome blocking every other host, live
answers fed through `/swarm/api/hub/live` from a local copy of Hyperliquid's mids): 320, 390, 768, 1,024 and 1,440 px
with JavaScript, 390 and 1,440 px without. The jump bar shows Price, Supply, Staking and Subnets; the panels run TAO
price, TAO DCA, TAO vs BTC, Supply and halving, Staking, Stake flow, then the subnet panels. Every section above
Bittensor has round 1's top and height (Sentiment 121 and 1,676, Whales 1,852 and 601 at 1,440 px; 127 and 1,848, 2,016
and 638 at 390 px). No tile text clipped or past its tile at any width, no horizontal scroll, no page errors. Each
window of the toggle switches tiles, key, unit, chart, table and How; 90D shows the daily bars and root's line from Sep
16. A live tick 1.37% up moved Market cap from $1.73B to $1.75B (FDV $3.07B to $3.11B) and no panel or tile (0 px, at
390 and 1,440 px). The supply table has 41 rows (40 monthly points and the snapshot), none n/a.

**Review fixes before the commit** (from the screenshots). Market cap kept two copies of its width; now the served text
only. The supply table listed unread months with estimated dates; now read points only. "Root TAO 30D" in How (to the
snapshot) differed from the 30D tile (to the last day block); renamed Root TAO to now. The split tile's keys "In" and
"Out" are now "Stake in" and "Stake out" (In and Out on the narrowest phones), and its two subnet counts ran together at
320 px: the tile takes the whole row there. On phones a bar's name sat as near the bar above as its own: now 5 px over
its own bar, 13 px from the one above. The threshold labels' halo cut a notch in their own line: now 8 px over it.

**Fix round** (Dec 14, 2026, from the two reviews of B3 and B6; every finding reproduced first on a local `next start`
on port 3634, then fixed and guarded by a test that fails on the code before it).

- **30D summed 29 days, 90D 89.** The day blocks after the 30D anchor (H - 216,000) are 29 or 30 pairs, depending on
  where the anchor falls. Stake flow's windows are now the last 30 and 90 day pairs (`FLOW_PAIRS`, `flowBlocks`): 31
  and 91 day blocks ending at the newest day block at least 20 blocks behind the snapshot. How reads "block 9,504,000 to
  9,720,000, 30 days" and "block 9,072,000 to 9,720,000, 90 days". The per-subnet keys start at block 9,072,000 (was
  9,079,200), the first block of the 90 day pairs at build, so one entry (block 9,072,000, a monthly block read
  earlier without them) was read again locally; production never had the old entry. Net issued 30D, the Basket index
  30D and Root TAO to now keep the 30D anchor's first day block (9,511,200).
- **One subnet off its counters blanked the window.** A netuid whose pool misses its two counters by more than 0.05 τ
  is now left out of that day only ("N subnet days over 0.05 τ, left out" in Pool check), and a day is a gap only when
  more netuids miss than agree (a runtime change). While the newest day block waits for the archive, the panel shows
  the whole window one day earlier (`latestFlowWindow`), How naming the block not read yet ("Newest day block").
- **n/a while the cache fills, and partial sums.** A 30D or 90D window that is not whole cannot be chosen (its toggle
  button disabled, 1D first, else the first whole window), its table has no rows and How gives only Day blocks in and
  Days compared, so no tile, cell or count is a partial sum. 1D and 7D's How say "30D and 90D: N of 91 day blocks in"
  meanwhile. Supply leaves Net issued 30D and its two How lines out until its day block is in (four tiles, never n/a),
  and Staking's Basket index 30D reads "block 9,511,200 not read yet" (no line once read without a basket index).
- **Cold cache.** `getBtNet` no longer fails when no day block is in yet: it hands the plan and no entries (a server
  warning instead), so How says "0 of 91" rather than "0 of 0", and the supply line keeps its time axis from Sep 2023
  with the snapshot's dot (was a lone dot with no dates).
- **The tables.** n/a cells are gone: in 1D and 7D a subnet registered after the other window began reads "new" there, a
  value the read did not have is empty, and the other window's column is left out when that window failed its check; in
  30D and 90D a replaced subnet ("SN7, registered 2,627,691") shows its pool at the last day block it was compared at.
  Subnet names stay on one line (`.bt-flow .tv tbody th`, as the screener's): rows 30 px at 320 px (were 46 to 92 px,
  names broken mid-word), the table scrolling in its own box.
- **Counts that add up.** Subnets compared is the window's subnets (143 for 30D, 35 in plus 108 out), with "1 with no
  flow" when a subnet's flow is exactly 0 (SN86's old subnet over 90D: 41 plus 114 plus 1 is 156). Replaced in window
  and Root gaps ("1 day over 10,000 τ unbooked, Sep 16 +168,020 τ" for 90D) are named in How; the 90D Root TAO tile
  still counts that day (first to last block).
- **Tiles.** Chain flow has its tone like the others; In and out carry τ. Supply keeps two rows of tiles on phones
  (was three under 600 px): Net 30D shows "+103K" under a 440 px body and TAO issued "11.8M" under 300 px, the full
  value kept for screen readers.
- **The supply chart.** No gridline at 16M (the 15.75M line ran 3 px under it, a double rule); the thresholds read
  "Halving 1 at 10.5M" and "Halving 2 at 15.75M"; under a 480 px chart the first label sits under its line, clear of
  the 12M gridline.
- **Archive pacing** is one pure function, `takeNetRead` in `lib/hub/supply.ts` (6 new reads in any minute, none for 15
  minutes after a -32004, a held read takes no place), with tests of its edges; `sources.ts` calls it.

Dec 14, 2026, 23:48 UTC, block 9,723,980 (TAO $145.84 on the page; Hyperliquid mid $145.835 fed to the browser): TAO
issued 11,830,970 τ (56.34% of 21M), Next halving Dec 7, 2029 (in 1,089 days; 3,919,030 τ to 15,750,000, 7,838,061
blocks; Jan 28, 2030 at the 30D net pace), Yearly inflation 11.11%, Net issued 30D +103,076 τ (3,436 τ a day; block
9,511,200 to 9,723,980, 29.56 days, +101,562 τ, against 107,976 τ minted), Market cap $1.73B (FDV $3.06B). Stake flow
1D (block 9,716,761 to 9,723,960, 138 subnets compared): -14,300 τ (-$2.09M), in +4.48K τ over 40, out -18.8K τ over
98, Chain flow +2,586 τ (Pools -11,714 τ), Root TAO +13,729 τ (75.2% of stake); 7D (135 compared, 3 new): -38,633 τ
(-$5.63M), +10.5K over 47, -49.1K over 88, +22,035 τ (Pools -16,598 τ), root +62,134 τ; 30D (block 9,504,000 to
9,720,000, 30 days, 143 compared, 10 new, 6 replaced, no root gap): -166,220 τ (-$24.2M), +16.6K over 35, -183K over
108, +96,346 τ (Pools -69,874 τ), root +159,326 τ; 90D (block 9,072,000 to 9,720,000, Sep 15, 08:59 UTC to Dec 14, 10:31
UTC, 90 days, 156 compared, 1 with no flow, 10 new, 19 replaced, one root gap): -399,209 τ (-$58.2M), +29.0K over 41,
-428K over 114, +287,094 τ (Pools -112,116 τ), root +363,102 τ (+168,020 τ of it on Sep 16). Root TAO to now +167,612
τ since block 9,511,200; root's share 75.21% now, 73.83% then; Basket index 30D +0.0147%. The 30D window equals probe
P3's recorded day blocks to the rao (net -166,220.04 τ, in +16,602.68 τ over 35, out -182,822.72 τ over 108, chain
flow +96,345.93 τ, root +159,326.23 τ), and the 90D window probe P3's sums (net -399,209.4 τ, chain flow +287,093.9 τ,
root +363,101.6 τ).

Browser checks (port 3634, every day block in, every other host blocked, live answers from a local copy of Hyperliquid's
mids): 320, 390, 768, 1,024 and 1,440 px, with and without JavaScript. No n/a in any Stake flow table (138, 135, 143 and
156 rows); table rows 30 to 31 px at every width; no horizontal page scroll; no page errors; Supply on two tile rows at
320 and 390 px (its panel 65 to 71 px shorter there, everything below moving up by as much), one row at 1,440 px.
Sentiment 121 and 1,676, Whales 1,852 and 601 at 1,440 px; 127 and 1,848, 2,016 and 638 at 390 px, as before; nothing at
1,440 px moved. A live tick 1.37% up moved Market cap $1.73B to $1.75B, FDV $3.06B to $3.10B and Net flow's dollars, and
no panel or tile (0 px at 390 and 1,440 px). With the archive entries failing (`HUB_FAIL=btnet`): four supply tiles, "0
of 40" monthly points, the time axis with the snapshot's dot, 30D and 90D disabled and 1D kept after a click on 90D, no
n/a.

## Dec 14, 2026: TAO perp (market track B5)

Built on branch `taohub-mkt` only (not pushed, no pull request, nothing live until Jesus approves the screenshots).
Batch B5 of the TAO hub plan: a "TAO perp" panel (`#taoperp`), last in the Price group right after TAO vs BTC, on
Hyperliquid's TAO perpetual. One new read, TAO's hourly funding history (since the B5 review in two entries: the last
7 days once an hour, the last 90 days once a day); funding now, open interest and volume come from the marks read the
page already makes every minute. The B5 review fixes at the end of this section change the whale guard, the tile
lines, the number formats and the key row; where a line here and that list differ, the list holds.

- **Tiles** (five). Funding now: the marks' TAO `funding` (the hour being accrued, paid at the next hour) times 8,760
  as % a year ("-7.04% a year", the unit muted beside the number), the hourly rate under it ("-0.00080% an hour").
  Funding 7D avg: the mean of the hourly rates paid in the last 168 hours of the funding history, as % a year, the 30D
  mean (720 hours) under it ("30D avg +0.24%"). Open interest: contracts times the mark (the heatmap's own formula,
  `marketCoins`), the TAO count under it ("95,330 TAO"; Hyperliquid is named once, at the key row's right). Volume
  24h: `dayNtlVlm`, Vol/OI under it. Whales net: the TAO row of the whale read, long notional less short, its account
  count under it. The funding tiles are uncoloured (a rate, not a side); Whales net takes its side's colour. Five in one row
  from an 880 px panel body, three over two under it, and on phones (a body under 440 px) two, two and Whales net
  across the row, with the short labels ("Funding 7D", "OI", "Vol 24h").
- **Whale guard** (as built; the B5 review changed it to the brief's rule, see below). The net showed with 3 or more
  accounts on TAO and no single account at 50% or more of TAO's notional, both sides together (an account holds one
  position per coin on Hyperliquid); otherwise the tile read "Guarded" with its reason, or "None". A side's own
  notional and accounts appeared in How to read this only when both sides passed the same test. The largest single account's notional per coin
  and side is the only new whale figure (`hub-whales-v6` `largest`, whole dollars rounded up, never an address): the
  server uses it for the guard and never shows it or sends it to the browser. The Whale tracker's rows, tiles, table,
  How lines and chart layouts and the crypto heatmap's coins, tiles, movers, table and answers are exactly the base
  commit's on all four fixtures (hashes pinned in `tests/hub-hyperliquid.test.mjs`).
- **Chart "Funding, % a year".** Columns from a zero line: up in the long token when longs pay, down in the short token
  when shorts pay, each column its rate a year; a thin neutral 1 px line (`--viz-ref`) at Hyperliquid's resting rate,
  0.00125% an hour, 10.95% a year (its interest rate, the funding when the premium is zero); a right axis of signed %
  a year. 7D (the default): 168 hourly columns; 30D and 90D: one column a UTC day, the mean of that day's hourly rates,
  today so far. Crosshair: % a year, the time, the rate an hour, who pays, and for a day its number of hours. Key
  "Longs pay", "Shorts pay", "Resting rate" after the unit line "Funding, % a year", the source "Hyperliquid" and the
  range toggle at its right; under a 600 px panel the unit and the source share the first line, the key takes the
  next, the plot is 200 px tall (260 above) and the toggle sits under it. No gold.
- **Table, How to read this, footer.** Table: Time (UTC) or Day (UTC), Rate an hour (Mean an hour on 30D and 90D), %
  a year, newest first; today's day reads "Dec 14, 22 h so far". How to read this (label and number lines only since
  the B5 review): Now (when it is paid), 7D, 30D and 90D avg with their hour counts and spans, Hours positive, Resting
  rate, Open interest (TAO x mark), Volume 24h (dollars and TAO), Mark, oracle, Max leverage, Read, Whales, and Long
  side and Short side when the net shows. Footer definitions (`PERP_DEFINITIONS`): TAO perp source, Funding, Funding averages, Resting
  rate, TAO open interest, Whales net.
- **Data.** `hub-marks-v4`: the marks entry keeps TAO's `funding`, `premium`, `oraclePx`, `dayBaseVlm` and the
  universe's `maxLeverage` as a small `taoPerp` object, found by TAO's name (null when TAO is missing, delisted or
  listed twice; 113 bytes on the Dec 4 fixture); no new request. `hub-whales-v6`: `largest` per coin and side (40,397
  bytes on the Dec 2 fixture, 33,162 in v5). `hub-hl-tao-funding-v1` (new): `fundingHistory` for TAO over the last 90
  days in pages of 500 rows (5 pages, about 208 weight), kept as [hour, rate] pairs (2,160 rows, about 58 KB); once a
  day since the B5 review, with `hub-hl-tao-funding-7d-v1` (1 page, about 28 weight) once an hour, merged by hour; a
  page that is not a list, a read with no TAO row, or one that stops short of the newest hour fails, and the last good
  entry stays. The browser gets the
  last 168 hourly rates and the 90 daily means only (about 3.4 KB). The panel's numbers are the server's, so a live tick
  moves nothing in it (`liveAge` false); its age note follows whichever read turns clearly old first (`perpAge`: the
  marks and the whale read after 10 min, the funding history after 3 h) and sits in the header's corner on desktop.
- **Without JavaScript** the panel renders the server's numbers whole: the tiles, the 7D chart at the three design
  widths, the table and How to read this. Without both the marks and the funding history it reads "Unavailable.
  Hyperliquid did not answer, so no TAO perp figures are shown."; without one of them, or the whale read, its own
  figures read n/a in place.

Checked Dec 14, 2026 at 21:35:30 UTC against a direct read of Hyperliquid (`metaAndAssetCtxs` and the paged
`fundingHistory`, by a separate script that imports nothing from `lib/hub`): Funding 7D avg 4.94% (168 of 168 hours,
Dec 7, 22:00 to Dec 14, 21:00 UTC), 30D 0.15% (720 hours), 90D 9.59% (2,160 hours), 81%, 66% and 87% of the hours
positive, the same on the page; funding now -1.97% a year (-0.00022% an hour) from the page's marks read of 21:34:36,
which held -0.0000022445 an hour (x 8,760 = -1.97%); the direct read a minute later gave -0.0000025364 (-2.22%), the
predicted rate moving within the hour. Open interest $14.0M (95,485 TAO on the page, 95,475 TAO x $146.662 direct),
volume 24h $11.7M and Vol/OI 0.83 on both. Whales net -$595K, 15 accounts (5 long, 10 short): the server's
`hub-whales-v6` TAO row, long less short, is -$594,513; its largest account holds 40% of TAO's notional, so the net
shows, and one side fails the side test, so the sides do not. The fixtures' own figures (Dec 14, the funding history of
21:13 UTC and the marks of 01:12 UTC): funding now 10.95% (0.00125% an hour, the resting rate), open interest $12.7M
(85,704 TAO x $148.32), volume $1.96M, Vol/OI 0.15; whales net -$405K with 13 accounts (the largest 37% of the notional;
the long side 96% one account, so no sides).

**Browser checks** (local `next start` on port 3641, Chrome blocking every other host): 320, 390, 768, 1,024 and 1,440
px with and without JavaScript; 7D, 30D and 90D, the crosshair by pointer and by keyboard, How to read this and the
table; live mids fed through `/swarm/api/hub/live` (the real mids of 21:28 UTC, TAO $146.895, then TAO $171.42, $118.07
and $149.40 with BTC moved too): TAO vs BTC, this panel, its five tiles, key row and plot, and the Staking panel after
it moved 0 px; the tiles' text changed only with the page's own minute refresh (new marks), never on a tick. No page
errors, nothing past its tile, no page wider than the window, no gold. A link to `/#taoperp` lands at the panel's
scroll margin (56 px at 1,440). The server log has no error and no archive -32004.

**Design calls.** Funding now is the hour being accrued (the context's `funding`), not the last paid hour, which is the
newest 7D column. The averages count the rows paid; a missing hour is left out, never filled in, and How to read this
says how many of the window's hours there were. The tile's 30D is a mean over 720 hours; the chart's 30D columns are
each day's own mean, so the svg summary says "the columns average" for its own figure. The optional 7D hourly TAO
price range was skipped (the plan's option).

**B5 review fixes (Dec 14, 2026).** Two reviews of the batch (N1 to N5, P1 to P11), each finding reproduced first on a
local `next start` (port 3644, Chrome blocking every other host) or on the pure code, then fixed and measured the same
way.

- **Whale guard to the brief's rule (N1, P4, medium).** The build tested the largest account against both sides
  together, so on the live read of 22:5x UTC (long side 5 accounts, the largest 87% of it; short side 10 accounts, the
  largest 61% of it; together the largest 40%) the tile showed -$596K. The brief says "the largest single account at
  50% or more of the side's gross": now each side that holds TAO needs 3 or more accounts and no account at 50% or
  more of that side's notional, or the tile reads "Guarded", "concentrated side". With the net shown, How to read this
  adds Long side and Short side (total and accounts). PLAN section 1 had written the combined test ("largest < 50% of
  the gross", "Today the net shows"); the brief was followed and the choice is left to Jesus. The Dec 14 fixture and the
  live reads are both guarded now.
- **Funding reads (N2, medium).** The review's request log put 643 weight into the minute of 22:27 UTC (the 90 day
  `fundingHistory` 208, `clearinghouseState` 300, candles 95, `metaAndAssetCtxs` 20, `vaultDetails` 20), 54% of the
  1,200 limit. The read is two entries now: `hub-hl-tao-funding-v1`, the last 90 days, once a day (5 pages, about
  208), and `hub-hl-tao-funding-7d-v1`, the last 7 days, once an hour (1 page of 168 rows, about 28), merged by hour,
  the hourly read winning (`mergeFunding`), so the newest hours are never more than an hour old. The same minute
  carries about 463 (39%); the daily read adds about 208 to one minute a day.
- **Paging and short reads (N3, medium).** The paging is `readFundingPages` (pure, `lib/hub/hyperliquid.ts`): each
  page from 1 ms after the last row before it, 8 pages at most, and a read whose newest row is more than 2 hours old
  (`FUNDING_FRESH_MS`) or whose answer is not a list fails, so a page cut short never stands in for the newest hours
  (the last good entry stays). Tested on the 5 page fixture: 5 requests, each from the right time, 2,160 rows.
- **Weak tests (N4, N5, low).** The chart is checked against its own axis (each column's length, base and centre, a
  one hour gap drawn as nothing, zero always in the domain, an all negative week drawn down); a max leverage of 5.5
  or 0 reads null; a zero rate counts for neither side.
- **Small rates read zero (P1, high).** `hourPct(-4.57e-9)` read "0.00000%" beside "-0.004%" a year. A rate that
  rounds to zero keeps one significant digit ("-0.00000046%"); only an exact zero reads "0.00%".
- **No unit in sight (P2, high).** "a year" was only in a hidden title. The funding tiles read "-7.04% a year" (the
  unit muted) and the key row starts with "Funding, % a year", at every width.
- **Sub lines in two on phones (P3, medium).** At 390 px "-0.00057% an hour" and "95,417 TAO, Hyperliquid" took two
  lines, at 320 four subs did. Phones lay the tiles two, two and one; "an hour" never breaks; the OI sub is the TAO
  count ("Hyperliquid" sits once at the key row's right); the guard sub is "concentrated side". Every value and sub
  is one line at 320, 390, 768, 1,024, 1,280 and 1,440 px (tiles 124, 158, 215, 213, 169 and 201 px wide).
- **Formats (P5, P6, low).** % a year always has 2 decimals (3 under 0.1% before) and every rate is signed
  ("+4.73%", "-11.34%").
- **Keys in colour only (P7, low).** The Longs pay swatch is a column above a line, Shorts pay one below it; hatched
  under more contrast, system colours under forced colours.
- **n/a (P8, low).** The empty chart reads "No readings" ("No funding" before). A tile's n/a stays: it is the hub's
  word for a figure whose first read failed on a cold instance.
- **Sentences in How to read this (P9, low).** The Funding, 30D and 90D, Guard, Venue and Sides lines are gone: label
  and number lines only; the footer definitions keep the words.
- **"so far" twice (P10, low).** A day's tooltip row reads "Mean of 22 hours"; the time keeps "22 h so far".
- **Funding now vs the newest column (P11, low, not changed).** "accruing" does not fit on the tile at 320, 390 or
  1,280 px; How to read this ("Now: ... accruing, paid 00:00 UTC") and the footer's Funding line say it.

Each fixed defect was put back one at a time on a scratch copy of the tree: 29 of 29 make `tests/hub-bt-perp.test.mjs`
fail. Live mids fed through `/swarm/api/hub/live` (TAO $143.785, $171.42, $118.07 and $149.40 with BTC moved): the
panel's tiles, key row and plot and the Staking panel after it moved 0 px at 390 and 1,440 px, and its text did not
change while TAO price's Now went from $143.78 to $149.40; no page errors.

Checked Dec 14, 2026 at 23:18 UTC against a direct read of Hyperliquid (`metaAndAssetCtxs` and the paged
`fundingHistory`: the 7 day read in 1 request of 168 rows, the 90 day read in 5 requests of 500, 500, 500, 500 and 160
rows, each from 1 ms after the last row before it). The page at 23:18:43: Funding now -14.15% a year (-0.00162% an
hour, its marks read of that minute; the direct read at 23:18:40 held -0.0000170674, -14.95% a year, the predicted
rate moving within the hour); Funding 7D avg +4.73% (168 of 168 hours, Dec 8, 00:00 to Dec 14, 23:00 UTC), 30D
+0.24% (720 hours), 90D +9.57% (2,160 hours), the same direct; Open interest $13.7M (94,955 TAO on the page, 94,936 x
$144.08 = $13.68M direct); Volume 24h $12.8M, Vol/OI 0.94 on both; Whales net Guarded, 15 accounts of 150 tracked.

## Dec 15, 2026: subnet extras (subnets track B4)

Built on branch `taohub-chain` only (not pushed, no pull request, nothing live until Jesus approves the screenshots).
Batch B4 of the TAO hub plan, the subnets track: three additions to the subnet panels, every figure from reads the
page already makes (0 new reads, no cache key bump: `hub-bittensor-v3` holds each pool's alpha, TAO, price and
`Swap.FeeRate` since the chain track's B1, and `hub-bt-recent-v4` the screener's Vol 24h).

- **Subnet heatmap: Gainers and Losers.** Under the treemap, two lists of 5 rows, "Gainers 1D" and "Losers 1D", their
  window following the heatmap's 1H, 1D and 1W switch: the window's largest rises and falls among subnets of 10,000 τ
  market cap or more (`TOP_MOVER_MIN_TAO`, the Top mover tile's floor; "10K τ+ cap" in each list's head). Columns:
  Subnet (the SN, then its name, muted, cut with an ellipsis when narrow and whole in the row's title), the window's %
  and MCap τ. Each list is the screener sorted by that window with the same floor, its first 5 rows
  (`subnetMoverLists` sorts with the screener's own `sortItems`, ties by netuid, low first); a 0.00% change is on
  neither list, "new" and n/a on none, and a window whose source is gone has no lists. The members are set at each
  minute's refresh from the server's rows; the numbers move with the live alpha prices, the members and their order do
  not (the crypto lists' rule: a row whose live change crosses zero, or whose live market cap falls under the 10K τ
  floor, leaves until the next refresh, and the box keeps its 5 row height). It is the crypto heatmap's `MoverList`
  with two new props, `floor` and `heads`, whose defaults keep the crypto lists as they were (rendered with the base
  commit's and the new component on the Dec 4 and Dec 14 fixtures: 8 of 8 identical). Side by side from a 600 px
  heatmap body, stacked under it, three columns at 320 px.
- **Screener detail: Cost 100τ.** The split tile "Market cap and liquidity" gains a third column, Cost 100τ: what a
  100 τ buy loses against the spot price, the swap fee included, from the snapshot's own pool. `lib/hub/tradeCost.ts`
  (new, pure, in PURE) is the chain's balancer swap: with x the pool's alpha, y its TAO, p the spot price and f =
  `Swap.FeeRate` / 65,535 (33 on every subnet, 0.0504%), a buy of S τ gives alpha out = x (1 - (y / (y + S (1 -
  f)))^(y / (p x))), and the cost is 1 - p x alpha out / S, written with expm1 and log1p so a deep pool keeps its
  digits. Shown at 2 decimals ("0.11%"). The detail keeps five tiles and the split tile three columns (at most 4). A
  pool that cannot be priced (root, no alpha in or fee read, a zero price) leaves the column out, never n/a, and the
  detail then keeps its old layout. With the column (`scr-d3`): five across from a 1,040 px screener body, the split
  tile 1.5 times as wide and the range switch under the tiles; from 600 px a six column grid, the price tile 2 wide,
  the split tile 4, the other three 2 each; under 600 px the first two tiles take the whole row; one column at 320 px.
  The heatmap's own detail follows the same rules. How to read this under the screener adds "Cost 100τ: 100 τ buy
  against spot, fee in, block 9,724,501" (one line from 390 px; "block" and its number joined by a no-break space)
  and, while a row is open, that subnet's 10, 100 and 1,000 τ costs ("SN51 cost 1,000 τ: 0.63%"), from a small store
  (`costStore.ts`) the table sets when a row opens and clears when it closes.
- **Sum of subnet prices: Subnet vol 24h.** A fourth tile: the screener's Vol 24h column added up (`subnetVolume` in
  `lib/hub/charts/sumPrices.ts`, over the same cached screener computation, `screenerData`, so the tile always equals
  the column's sum; a subnet younger than the 1D block reads "new" there and is not counted), "120,679 τ" with its $
  under it at the page's TAO price ("$17.4M"), live with the TAO mid. Left out, never n/a, when no row has a volume.
  Two and two on phones, four across from 768 px. How to read this adds "Subnet vol 24h: the screener's Vol 24h added
  up, 138 subnets, archive blocks 9,716,975 to 9,724,174; $ at the TAO price, live".
- **Footer definitions** (`SUBNET_EXTRA_DEFINITIONS`, each placed with its panel by `subnetExtra`): Subnet vol 24h
  after Sum of prices; Subnet gainers, losers after Subnet heatmap; Cost 100τ after Root Prop (186 to 233 characters,
  under the 244 limit).

Checked Dec 15, 2026, 00:38 UTC against the chain's own simulator (`SwapRuntimeApi_sim_swap_tao_for_alpha`, one
historical block on the archive node, 2 POSTs) at the page's snapshot block 9,724,194 (00:30:48 UTC, spec 502): the
page's costs are SN51 at 10, 100 and 1,000 τ 0.0562%, 0.1085% and 0.6283%, SN64 0.1039%, SN4 0.1246%, SN90 1.9148%,
SN138 35.4009% and SN16 46.6430% at 100 τ; every one equals the chain's within 2.3e-7 (absolute), the same at the 2
decimals shown. The fixture's 6 pools at block 9,721,897 give the chain's 18 buys within 1e-6 relative and its 6
sells equal the buys to 4 decimals. The Subnet vol 24h tile on the same render: 138 subnets, 120,679.4334 τ, the sum
of the 138 rows' Vol 24h in the page's data, $17.4M at the page's TAO price. The lists equal the screener's 138 rows
sorted by 1H, 1D and 1W with the 10K τ floor on all 6 sides (the edge: SN69 at 10.0K in, SN31 at 9.95K out). 1D:
Gainers SN118 HeyDitto +12.33%, SN74 Gittensor +8.32%, SN10 Pareton +7.39%, SN61 RedTeam +7.30%, SN120 Affine +4.57%;
Losers SN50 Synth -12.68%, SN95 Actual -12.12%, SN90 KubeTEE -11.06%, SN110 Green Compute -10.83%, SN51 lium.io
-9.71%. SN51's detail: MCap 626K τ ($90.4M), Liquidity 172K τ ($24.8M), Cost 100τ 0.11%.

**Browser checks** (local `next start` on port 3661, Chrome blocking every other host): 320, 390, 768, 1,024 and 1,440
px with and without JavaScript, live mids fed through `/swarm/api/hub/live` from a saved read (TAO $144.565 at 00:32
UTC, alpha prices at block 9,724,077), then TAO x 1.06: the vol tile's $ went from $17.4M to $18.5M and nothing on the
page moved (0 px at every width). The lists, the 1H, 1D and 1W switch, the screener detail (SN51) and its How lines
(gone when the row closes), and the heatmap's detail. No page errors (only the two blocked requests), no element past
its tile, no page wider than the window, and no gold token in any added line. Without JavaScript the lists and the
fourth tile render; the screener detail opens only with JavaScript, as before.

**Design calls.** The column shows a buy; a sell of alpha worth the same costs the same while every pool's weights
are 0.5 (they all were on Dec 14), so one number. The cost is the snapshot's (5 min), not the live price's: the
pool's depth does not move with a price tick. The lists' members take the floor on the server's market cap; between
refreshes a member whose live cap falls under 10,000 τ leaves its row, and a subnet that climbs over it joins at the
next refresh, so no row ever shows a cap under its head's "10K τ+ cap" (SN69 sat at 10.0K).

**Review fixes (Dec 15, 2026).** Two reviews of the build above; each finding reproduced on a local `next start`
(port 3664) before the fix, each fix guarded by a test that fails on the code before it (checked on a scratch copy).

- **A list row under its own floor.** With a crafted live answer (SN118's alpha price at 0.92 times the read, block
  9,724,509, through `route.fulfill`), Gainers 1D read "SN118 HeyDitto +5.18% 9.77K" under "10K τ+ cap" while the Top
  mover tile had moved to SN95. `subnetMoverRows` now skips a member whose live cap is under `TOP_MOVER_MIN_TAO` (the
  same `aboveFloor` rule as `subnetMoverLists`): the same tick on the fixed build (block 9,724,544) leaves SN74 to
  SN120 in Gainers, the box at 192 px. Test: hub-heatmap-movers, a member at 9,999.99 τ, 9,770 τ, null, NaN and 0
  leaves its row; at 10,000 τ it stays.
- **1H and 1W rows untested.** Every row assertion used 1D, so a window key fixed to `d1` in `subnetMoverRows` passed.
  The test now pins the 1H and 1W rows of the Dec 4 fixture and checks every row of every window against
  `signedPct` of that window's own number; the `d1` mutant fails it.
- **The heatmap's detail opened under the lists.** A tapped tile's detail sat 478 px under the treemap on a 390 px
  phone (251 px at 1,440), the treemap scrolled off screen. The lists now follow the open detail: 16 px from the
  legend at 390 and 1,440 px, the tapped tile still on screen. Test: the panel source puts `hm-d` before `mv-sn`.
- **A lone block number in How to read this.** "a 100 τ buy against spot, swap fee in, pool at block" then
  "9,724,349" alone, at 390 and 1,440 px. Now "100 τ buy against spot, fee in, block 9,724,501": one line at 390 and
  1,440 px, two at 320 px ("block 9,724,501" together). Test: hub-bt-tradecost, 48 characters or fewer with a 10
  digit block, the number bound to "block".
- **Merge with the integration track.** `git merge-tree` against `taohub-mkt` conflicted in `lib/hub/definitions.ts`:
  B4's spread sat after the TAO perp's lines, which that track reorders into page order. The spread now sits right
  after the screener's Liquidity, a line neither track edits: `git merge-file` of the three versions is clean and puts
  the three lines inside its subnet panels block. At the merge (Dec 15, 2026, branch `taohub`) the integration track's I5
  test asked for page order, so each line now sits with its panel (`subnetExtra` in `bittensorDefinitions`); test:
  hub-bt-sum, each line once, after its panel's line. HUB-NOTES still meets the integration track's notes at the same two places (its Dec 15 section and its Files paragraph, both
  appended after B5's): keep both blocks.
- **Kept as built.** Subnet vol 24h is the column's six significant digit cells added up, by design (the tile equals
  the column): 0.018 τ under the chain's exact sum at the review's read, the same whole τ shown. The cost is within
  1e-6 relative in alpha out and about 5e-7 absolute in cost (the price is read in rao), now said in `tradeCost.ts`.

Checked on the final build, Dec 15, 2026, 01:36 UTC (snapshot block 9,724,501, live mids at block
9,724,514, TAO $142.705): Subnet vol 24h 122,441 τ ($17.5M), the 138 cells of the Vol 24h column adding up
to 122,441.107 τ (archive blocks 9,717,282 to 9,724,481); SN51's detail 5 tiles, the split tile MCap 631K
τ, Liquidity 173K τ, Cost 100τ 0.11%, its How lines 0.06%, 0.11% and 0.63% at 10, 100 and 1,000 τ; Gainers
1D SN118 +14.33% (10.6K), SN74 +8.69%, SN61 +7.25%, SN10 +7.02%, SN120 +4.34%; Losers 1D SN92 -13.58%,
SN95 -12.08%, SN50 -11.74%, SN90 -11.21%, SN116 -9.09%; the same lists without JavaScript; no page wider
than the window at 390 and 1,440 px, no page error.

## Dec 15, 2026: TAO hub integration fixes (I1 to I6)

Built on branch `taohub-mkt` only (not pushed, no pull request, nothing live until Jesus approves the screenshots).
Integration batch on the merged round 2 (a6a06ba): Stake flow, Supply, TAO perp and the footer's Bittensor
definitions. No new read, no new cache key, no new source: Refresh cadence and Sources and licences do not change.

- **I1, Stake flow's Root TAO left out the root gap days only on its line.** The 90D tile read +363,102 τ, root's
  SubnetTAO from the first block to the last, while the line leaves out a day whose unbooked growth passes 10,000 τ.
  `flowWindow` (`lib/hub/supply.ts`) now takes each root gap day's change out of the window total, so the tile is the
  line's days added up. The 90D window of Dec 14 (block 9,072,000 to 9,720,000, Sep 15, 08:59 UTC to Dec 14, 10:31
  UTC): root held 5,302,686.45 τ, 5,470,706.46 τ a day later and 5,665,788.04 τ at the end; Sep 16's day, +168,020.01 τ,
  is the one gap; the tile reads +195,082 τ (363,101.59 less 168,020.01, the sum of the line's 89 daily changes).
  How to read this names each day left out with its τ: "Root gaps: 1 day over 10,000 τ unbooked, left out: Sep 16
  +168,020 τ" (30D: "0 days over 10,000 τ unbooked", its tile +159,326 τ as before). A gap day's tooltip reads its
  change as "+168,020 τ, Root gap, left out" (no Root TAO row and no n/a); all 90 day tooltips of the 90D window were
  stepped through with the arrow keys, none reads n/a. The footer's Root TAO line says it (229 characters). At day
  block 9,727,200 (about Dec 15, 10:31 UTC) the window moves to 9,079,200 to 9,727,200 and Sep 16 leaves it: the test
  runs that day on the fixture with a made up day block (no gap, the window's Root TAO its first to last block), the
  day block not read yet ("Newest day block 9,727,200, not read yet"), two gap days and a window with a hole (Root TAO
  null, as before).
- **I2, TAO perp 7D showed one date on a phone.** With at most 3 ticks under a 600 px plot, a 7 day axis holding 4
  even days made `timeTicks` fall to one tick a week: "Dec 10" alone at 320 to 430 px. That was every other UTC day
  at any hour, not only a read at 00:0x UTC (a6a06ba's code: 48 of the 96 end hours from Dec 12, 00:00 to Dec 15,
  23:00, all of Dec 13 and Dec 15). Phones now take up to 4 (`FUNDING_PHONE_TICKS`; 5 since the fix round below), and
  `fundingTicks` (`lib/hub/charts/funding.ts`)
  keeps the most ticks whose labels all fit 8 px apart inside the plot; only an end label pushed in from the plot's
  edge may be left out (the browser check found "Dec 10" alone again at 320 px before that rule: Dec 15 at the right
  edge touched Dec 13), any other misfit takes a wider step, never a hole in the run (the TAO DCA's `dateMarks`
  rule). Read of Dec 15, 00:06 UTC (newest hour Dec 15, 00:00): 7D at 320 px "Dec 9, Dec 11, Dec 13", at 360, 390 and
  430 px "Dec 9, Dec 11, Dec 13, Dec 15", at 768 to 1,440 px the 7 days Dec 9 to Dec 15 as before; 30D "Nov 19, Nov
  26, Dec 3, Dec 10" at every width; 90D "Oct 2026, Nov, Dec" on phones and "Sep 24" to "Dec 3" every two weeks from
  768 px. The test ends the 168 hours at each of 48 hours (both parities of the 2 day step) at the 254, 294, 324 and
  364 px plots of 320, 360, 390 and 430 px phones: at least 3 dates, 2 days apart, 8 px or more between labels,
  inside the plot; 7 dates at 760 and 1,000 px.
- **I3, "so far" on a day that was over.** At 00:02 UTC the newest day, Dec 14 with all 24 hours paid, read "Dec 14,
  24 h so far". The series now carries the read's time (`FundingSeries.at`): only the read's own UTC day with fewer
  than 24 hours paid reads "so far"; a day that is over reads its plain date, in the table, the tooltip and the answer.
  On the page at 00:32 UTC: 90D table "Dec 15, 1 h so far -0.00208% -18.25%", "Dec 14 +0.00108% +9.49%", "Dec 13
  +0.00118% +10.35%"; tooltips "Dec 15, 1 h so far ... Mean of 1 hour" and "Dec 14 ... Mean of 24 hours".
- **I4, Supply subs in two lines on phones.** Inflation's sub "3,600 τ minted a day" reads "3,600 τ a day" under a 440
  px panel body (`subCompact` in `lib/hub/charts/supply.ts`), the full sub kept for screen readers as the compact
  values are (`phoneText` in `charts/SupplyLive.tsx`; a tile's `sub` may now be a node, `charts/StatTiles.tsx`). Every
  Supply sub is one line at 320, 360, 390 and 430 px (small tiles 81, 93, 103 and 116 px wide) and at 768, 1,024 and
  1,440 px with the full text: "56.34% of 21M", "in 1,088 days", "3,600 τ a day", "3,436 τ a day", "FDV $3.03B".
- **I5, the footer's Bittensor definitions in page order.** TAO price, TAO DCA, TAO vs BTC, TAO perp, Supply and
  halving, Staking, Stake flow, then the subnet panels: Source to 50D and 200D avg, TAO DCA to Lump sum, TAO/BTC to
  Volatility 30D, TAO perp source to Whales net, TAO issued to Supply line, Root yield to Emission by role, Stake flow
  to Root TAO, Sum of prices, Subnet heatmap, the screener's Alpha price to EMA, Registration cost last (47 lines,
  texts unchanged but Root TAO's). `SUPPLY_FLOW_DEFINITIONS` is split into `SUPPLY_DEFINITIONS` and
  `FLOW_DEFINITIONS`, and Registration cost moves from `STAKING_DEFINITIONS` to `REGISTRATION_DEFINITIONS`.
- **I6, page weight (measured, nothing changed).** Every gzip figure here is gzip -9 (the fix round's render: 327,794
  bytes at -9, 334,754 at -6). The prerendered page is 1,734,439 bytes (327,683 gzip). The brief's 1.39 MB is the chain
  track's B1 page (1,390,128 bytes, Dec 14, above); round 2 brought the rest: a6a06ba served 1,734,259 bytes in the
  review's baseline build, and this batch adds a few hundred bytes (the phone sub's spans), within one render's data
  noise. The Bittensor section's markup is 952,848 bytes (142,680 gzip) and the RSC payload in the page's scripts
  496,475 bytes (139,464 gzip, 560,915 bytes as script tags). Per panel, HTML raw and gzip, then its share of the RSC
  payload raw and gzip: tao 74,164 and 13,705, 40,805 and 17,862; dca 61,688 and 14,792, 7,544 and 3,549; taobtc 88,776
  and 19,224, 14,008 and 6,672; taoperp 79,139 and 11,904, 5,108 and 1,509; supply 15,425 and 3,580, 16,490 and 3,460;
  staking 10,122 and 2,412, 8,257 and 1,876; flows 32,157 and 6,326, 54,674 and 14,564; sumprices 11,910 and 2,561,
  3,269 and 1,030; subnet heatmap 140,055 and 17,026, 115,057 and 44,346 (its `items`, shared with the screener);
  screener 279,471 and 33,986, 3,965 and 1,213; subnets30d 95,736 and 10,194, 34,441 and 5,492; emission 25,491 and
  4,351, 7,678 and 2,964; dereg 38,252 and 6,515, 50,199 and 6,121. The biggest parts: the server's chart svgs at the
  three design widths, 346,024 bytes (63,032 gzip; TAO price 25,518 at 1,000 px against 12,066 at 760 and 11,538 at 324,
  TAO perp about 19,000 at each width, the heatmap 20,681, 29,850 and 33,889, the largest subnets' 30 small multiples
  about 78,000); the tables, 464,653 bytes (59,966 gzip; the screener's 139 rows 276,141, TAO vs BTC's 366 rows 55,039);
  client props (the heatmap's 138 items 113,646, Stake flow's views 54,129, TAO price's 1,031 days 40,194); server
  rendered tables inside a client panel go twice, as markup and again in the RSC payload (dereg's 117 rows about 43,000
  there). Trims that change nothing on screen: numbers in the RSC payload to 8 significant digits (the heatmap's items
  carry full doubles such as -6.3646773137415735e-06), 13,910 bytes (6,694 gzip; heatmap 8,516, Stake flow 2,784); the
  screener's `<data value>` to 8 significant digits, 8,731 bytes (5,019 gzip; 6 digits 11,120 and 6,231), the sort order
  the same; Stake flow's days without `from`, `fromTs` and `net` (the day before's `to` and `ts`, inflow plus outflow),
  the first day keeping its `from` and `fromTs` (its tooltip "Sep 15 to Sep 16" and a no data day's "block X to Y" read
  them), about 7,100 bytes (30D 1,794, 90D 5,365 less the first day's two fields); `class="num"` on the 1,916 `<data>`
  tags styled through the tag, 1,916 times 12, 22,992 bytes (640 to 680 gzip, by render). Chart paths already use one
  decimal.

Each new test fails on the code before it (checked on a scratch copy, one fix put back at a time):
`tests/hub-bt-integration.test.mjs` (new, 10 tests) with the fixture `bt-flow-90d-root-2026-12-14.json.gz` (the 91 day
blocks 9,072,000 to 9,720,000 of the Dec 14 90D window as the hub read them from Opentensor's archive node, the network
keys and the rows of root and netuids 1 to 3, 13,256 bytes); `hub-bt-supply`, `hub-bt-perp` and `hub-bt-staking` follow
the new rules (the window total, the read time, the split definitions).

Browser check on the final build (port 3671, Dec 15, 2026, 00:32 UTC render, live mids fed through
`/swarm/api/hub/live` with TAO at $144.515): 320, 360, 390, 430, 768, 1,024 and 1,440 px with and without
JavaScript; no page errors, no horizontal scroll, no text cut or overlapping in Supply, TAO perp or Stake flow, every
screenshot under 7,500 px. The sections above Bittensor sit where they did (Sentiment at 121 px, 1,676 px tall, and
Whales at 1,852 px, 601 tall, at 1,440 px; 127 and 1,848, 2,016 and 638 at 390 px). Supply at the render: TAO issued
11,831,054 τ (56.34% of 21M), next halving Dec 7, 2029 (in 1,088 days), inflation 11.11%, Net 30D +103K τ, market cap
$1.71B (FDV $3.03B). Stake flow 90D: Net flow -399,209 τ (-$57.7M), Stake in +29.0K τ (41 subnets), Stake out -428K τ
(114 subnets), Chain flow +287,094 τ (Pools -112,116 τ), Root TAO +195,082 τ (75.2% of stake); 30D: -166,220 τ, Chain
flow +96,346 τ, Root TAO +159,326 τ. TAO perp: Funding now -18.71% a year, Funding 7D avg +4.55%, OI $13.6M, Vol 24h
$13.0M, Whales net Guarded.

**Fix round** (Dec 15, 2026, on the review of 8530876; each finding reproduced first, on a local `next start` on port
3674, a scratch three way merge or the pure functions on a scratch copy):

- **R1, the merge with the subnets track.** A three way merge of a6a06ba, this branch and `taohub-chain` (1cc5ca0)
  conflicts once in `lib/hub/definitions.ts`: B4 appends `...SUBNET_EXTRA_DEFINITIONS` after `...PERP_DEFINITIONS`,
  the old tail this batch moved. `charts-bittensor.css` merges clean; `HUB-NOTES.md` has two conflicts, both appends
  at the same place (the Dec 15 sections and the Files list): keep both. The I5 test pinned 47 lines, so a naive
  resolution (the three lines after Registration cost) failed 50 against 47, and even a right one needed the test
  edited. The test now lists B4's three lines at their panels, taken when present: "Subnet vol 24h" after Sum of
  prices, "Subnet gainers, losers" after Subnet heatmap, "Cost 100τ" after Root Prop. Checked on scratch copies with
  B4's `BittensorSection.tsx`: the naive resolution fails (line 37 is "Subnet heatmap" where "Subnet vol 24h"
  belongs), the placed one passes with no test change. At the merge: put each of the three lines after its
  panel's line inside `bittensorDefinitions()` (split `SUBNET_EXTRA_DEFINITIONS` or spread its entries in place).
- **R2, Inflation's sub wrapped from 474 to 494 px wide windows.** The 440 px body rule left a three tile row whose
  tiles were 131 to 137 px wide with the full "3,600 τ minted a day", which needs 138 (bodies 440 to 460 px). The
  short sub now shows under a 520 px body (`subCompact.under` 520, `.bt-v520`), and with four tiles in one row (Net
  30D waiting for its day block) from 600 to 679 px of body, where the same wrap showed at 636 to 680 px windows.
  Sweeps every 2 px from 320 to 1,100 px, with and without JavaScript and with four tiles: every Supply sub on one
  line but at a 334 px window (open issue below). Phones and 768 px and up look as before (0 px moved at 320 to
  1,440 px against the batch's own check).
- **R3, TAO perp 30D on phones fell to 2 dates on 52 days of 2026.** With 4 ticks at most, a 30 day axis holding 5
  weekly days went to two weeks a tick (the window ending Jan 8: "Dec 18, Jan 1"). `FUNDING_PHONE_TICKS` is 5: every
  day of 2026 now has 3 to 5 dates at the 254 to 364 px plots (the window ending Jan 8: "Dec 11, Dec 18, Dec 25, Jan
  1, Jan 8" at 390 px, "Dec 18, Dec 25, Jan 1" at 320), never closer than 8.7 px. 7D keeps its 2 day step (3 or 4
  dates) and 90D its months (2 to 4), the same as with 4.
- **R4, "so far" missed a day the 90 day read brought first.** The open day was the hourly read's UTC day only; the 90
  day entry, served apart, can be the newer one (its refresh in the hour after 00:00 UTC, the hourly one still from
  23:40), and then the new day's first hour read its plain date. `fundingPoints` takes the later of the read's day and
  the newest row's day; a day of 24 hours still reads plain. Reproduced on the fixture (rows to Dec 14, 00:00 UTC, read
  time Dec 13, 23:40: "Dec 14" for 1 hour; now "Dec 14, 1 h so far").
- **R5, no test held the wider step rule.** Leaving out a middle date (`continue` for `fits = false`) passed every
  test. A unit case on `fundingTicks` with a made up x scale now puts a 7 day axis's Dec 13 20 px from Dec 11 (one
  tick a week, "Dec 10", not "Dec 9, Dec 11, Dec 15") and a 30 day axis's Dec 3 30 px from Nov 26 ("Nov 19, Dec 3",
  not "Nov 19, Nov 26, Dec 10"); that mutation now fails it.
- **R6, the notes.** I2's cause and I6's gzip level, `class="num"` trim, Stake flow trim and 1.39 MB are corrected
  above.

Each new test fails on 8530876's code or the mutation it guards (R2, R3, R4 on 8530876; R5 on the mutation; R1 on the
naive merge). Open: at a 334 px window (a 300.0 px panel body) Inflation's and Net 30D's short subs ("3,600 τ a day",
"3,436 τ a day", 64.2 px) wrap in a 64.0 px content box, where the tiles' padding steps from 8 to 10 px
(`stat-tiles.css`); 333 and 335 px are one line, as are 320, 360, 390 and 430. It was the same at 8530876 and is left
for a later round.

Fix round browser check (port 3674, render of Dec 15, 01:39:53 UTC, live mids fed from a local JSON: TAO $142.725,
BTC $45,621.5, chain block 9,724,528): 320, 360, 390, 430, 768, 1,024 and 1,440 px with and without JavaScript, no
page errors, no horizontal scroll, every panel and section at the same top and height as the batch's own check. Stake
flow 90D: Net flow -399,209 τ (-$57.0M), Root TAO +195,082 τ, Root gaps "1 day over 10,000 τ unbooked, left out: Sep
16 +168,020 τ", 90 tooltips without n/a; 30D Root TAO +159,326 τ. TAO perp: 7D "Dec 9, Dec 11, Dec 13" at 320 px,
"Dec 9, Dec 11, Dec 13, Dec 15" at 360 to 430 px; 30D "Nov 19, Nov 26, Dec 3, Dec 10"; 90D "Oct 2026, Nov, Dec" on
phones; 90D table "Dec 15, 2 h so far -0.00248% -21.77%", "Dec 14 +0.00108% +9.49%". Supply: "3,600 τ a day" under a
520 px body, "3,600 τ minted a day" from 768 px.

## Dec 15, 2026: final review fixes

Built on branch `taohub-mkt` only (not pushed, no pull request, nothing live until Jesus approves the screenshots).
Fixes from the final full page review of the merged tree (5b17239): its market, chain and visitor lenses. No new read,
no new cache key, no new source: Refresh cadence and Sources and licences do not change. Each fixed defect is guarded
in `tests/hub-bt-final.test.mjs` (13 tests; all 13 fail on 5b17239's code, run in a copy of that tree with the file
added). Checked on a local build (port 3691, render of Dec 15, 03:00 UTC, block 9,724,937, live answers fed from a
local JSON).

- **V1, TAO perp without its funding history.** With the funding read down the panel showed Funding 7D avg as n/a and
  an empty plot under its key, its desc "No TAO funding in this range", which reads as a zero rate. `perpTiles`
  (`lib/hub/charts/funding.ts`) now leaves out a tile whose read is missing, never n/a: four tiles then, one row from a
  600 px body and two a row under it (`.tp-p .tiles[data-n="4"]` in `charts-bittensor.css`); without the marks,
  Funding 7D avg and Whales net side by side. The key and the chart give way to one line, `FUNDING_DOWN`:
  "Unavailable. Hyperliquid's funding history did not answer, so no funding chart is shown." (`TaoPerp.tsx`, `down`
  from `TaoPerpPanel.tsx`). "No TAO funding in this range" stays for a read that answers with no rows. At 1,440 px:
  Funding now -14.44% a year, Open interest $13.3M (93,170 τ), Volume 24h $13.6M, Whales net Guarded, then the line;
  the panel is 345 px tall at 390 px.
- **MKT-1, the funding desc's average had the opposite sign.** The svg's hidden summary took the plain mean of the 30D
  and 90D columns, so 2 hours of the open UTC day weighed as much as a full day: 30D read -0.45% a year beside the
  tile's 30D avg +0.29%. `fundingAnswer` now weights each column by its hours and names them: "the 699 hours shown
  average +0.24% a year" (30D, the 30 UTC days to 03:00 UTC), "the 2,139 hours shown average +9.51% a year" (90D; How's
  90D avg +9.53% over 2,160 hours), "the 168 hours shown average +4.11% a year" (7D, as the tile).
- **V2, TAO vs BTC's Volatility tile on phones.** At 390 px "Volatility 30D" took two lines and "TAO" a line of its
  own, so the second row was 114 px beside 100. The tile has a phone label, "Vol 30D", and under a 440 px panel its
  unit is for screen readers only (`.tb-p .tile-v .tile-u`): "Vol 30D", "90%", "BTC 84%", both tiles of the row 77 px.
- **V6 (part), the 200D avg's digits.** Its sub takes the ratio tile's 4 significant digits, 0.003217 BTC (was
  0.0032172). Left as they are: Ratio change's 1 dp (2 dp does not fit its 48 px columns at 320 px), the heatmap lists'
  2 dp (the screener's), Stake flow's formats.
- **V3, unavailable panels.** When Hyperliquid's TAO candles failed, TAO price, TAO DCA and TAO vs BTC kept their chart
  heights empty (about 1,900 px at 390 px) under "Hyperliquid did not answer", while TAO perp below showed Hyperliquid's
  marks. An unavailable panel is now its title and its one line (`#bittensor .panel[data-state="unavailable"] > .p-body`
  is not displayed; the state is the server's and never changes on the page, so nothing moves), and the lines name the
  read: "Unavailable. Hyperliquid's TAO candles did not answer, so no TAO price is shown." (TAO DCA: "so no DCA is
  shown"); TAO vs BTC's (`taoBtcDown` in `lib/hub/charts/taoBtc.ts`) names TAO's, BTC's or both candles. The fixed
  `minHeight` frames behind TAO vs BTC and TAO perp are gone. The section's Updated line falls back to the marks when
  the chain and the candles are both down (it was missing). With HUB_FAIL=bittensor,bthist,btroot,btnet,funding,tao: 12
  panels unavailable, 157 px each at 390 px, TAO perp 345 px with its four tiles and its line; the section 2,519 px at
  390, 2,801 at 320 and 2,100 at 1,440; no n/a, no overflow, no horizontal scroll and no page errors at 320, 390, 768
  and 1,440 px with and without JavaScript; "Updated 03:09 UTC".
- **V4 and chain-2, Supply's 30 day window.** Net issued 30D's tile scaled the window to 30 days (+103,092 τ beside the
  window line's measured TAO), and How's "Minted over the same 30 days" was scaled too, so the two lines' difference
  overstated what was not issued. The window is 29 to 30 days (the first day block after the block 216,000 back). The
  tile is now the window's own TAO, the window line's number, with the pace a day under it, and How's "Minted in
  window" is the same blocks at 0.5 τ (`supplyView`, `supplyTiles`, `supplyHow` in `lib/hub/charts/supply.ts`); the
  footer line no longer says "times 30". Block 9,724,937: tile +102,037 τ, "block 9,511,200 to 9,724,937, 29.69 days,
  +102,037 τ", "Minted in window 106,869 τ", 3,436 τ a day.
- **MKT-2 and chain-3, the footer.** Funding averages adds "90D in the last 2,160"; Correlation 30D and Volatility 30D
  add "How to read this adds 90D and 1Y (90 and 365 returns)."; Emission by role uses the panel's names (owners, miners,
  subnet stakers: validators and their stakers, root stakers, burned alpha, recycled alpha, gamma). Every Bittensor
  footer line stays at 244 characters or fewer.
- **chain-5 and V16, Root Prop's n/a, the section's only one.** The three subnets not started (SN138, SN134, SN109) read
  n/a. `rootPropCell` (`lib/hub/screener.ts`) leaves the cell blank for a subnet not started or switched off whose value
  is not read; n/a only for a subnet the chain emits to whose value is missing. The detail leaves Root Prop out then.
  The footer: "Blank, never n/a, for a subnet not started or switched off whose value is not read; its Emission cell
  says which."
- **V5 (part), τ after TAO amounts in the new panels.** "Cost 100 τ" with its space (the detail's key, with a no-break
  space, the screener's How and the footer), TAO perp's Open interest sub "93,304 τ" and How "93,304.232 τ x mark
  $141.62, $13.2M" and "$13.6M, 89,626 τ, rolling 24 hours", Sum of prices' tooltip "1.1359 τ", the detail's emission
  sub "τ a day". Left as on live: the Emission, Dereg and multiples tooltips and TAO price's volume axis and tooltip
  ("300K TAO"), a sweep of panels that were live before this build.
- **V10, switches without JavaScript.** The range and window switches (TAO price, TAO DCA, TAO vs BTC, TAO perp, Stake
  flow, the subnet heatmap, the screener's τ or $) showed every option and did nothing. Under `html:not([data-js])`
  each shows its selected option only and takes no pointer (11 switches, 390 and 1,440 px), the way TAO DCA shows its
  defaults. `html[data-js]` is set before the first paint, so with JavaScript nothing moves.
- **V15, TAO price's This month.** Its sub is the open it is measured from, "open $183.30", as Bitcoin sentiment's This
  month. Tile rows at 390 px 83, 83, 83 and 77, 77 px; 104 px each at 1,440 px.
- **V16, "of 138" at 320 px.** Once 100 or more subnets are up, "138" wrapped alone. The unit is "of" and the count
  joined by a no-break space: with live prices 8% up (122 of 138) the tile reads "122" over "of 138", 92 px as with 40
  up; the old plain space put back in the page splits the unit over 2 lines.
- **V14 (part), the subnet heatmap's lists line.** How's Gainers line is now "Gainers, Losers: 5 each by 1D, 10.0K τ
  market cap or more" (the footer's Subnet gainers, losers says the rest). Left: the Open, Phones and Sum Source lines
  and the Unavailable notices, which keep the wording every section above uses; TAO vs BTC's Method line is MKT-3, a
  decision.

Not changed: V11 (with Cost on, the detail's range switch sits on its own row from 1,040 px) is shippable per the
review, and moving it onto the unit row would change the detail at every width; the screener's names truncate at
1,440 px ("Green Com...") as they always have, the full name in the row's title.

Decisions for Jesus (not built):
- MKT-3: TAO vs BTC's How keeps Ratio, Method and Prices and TAO DCA's How keeps Buy price and Fees, lines with no
  number (the TAO perp review took the same kind out); the footer already holds them. Drop them, or count them as labels.
- chain-1: Root yield 6.49% a year sits beside How's Basket index 30D +0.0147% (the chain's BetaIndexSnapshot, about
  0.18% a year) and no footer line defines the index; root dividends are accruing as deferred entitlements
  (DeferredBasketRates, PendingBasketDeposits), and "why did my root rewards stop" is the loudest staker question.
- chain-4 and V12: Next halving Dec 7, 2029 assumes no recycling; at the 30D net pace (3,436 τ a day against 3,600
  minted, TotalIssuance at two blocks) it is Jan 28, 2030, shown only in How. Keep the gross date with "earliest", or
  lead with the net date.
- V7: Staking, Stake flow and Dereg tiles a phone visitor cannot read without the info icon ("Root gate Open", "Hold
  half of root 3 of 64", "Chain flow", "#2 margin", "Gamma"); the review proposes trader words.
- V8: two or three rows of tiles above a chart on phones (TAO price 3 and 2, TAO perp 2, 2 and 1, Supply 2 and 3); a
  hub wide call (accept, at most 4 tiles on phones, or a tile scroller).
- V9: Gainers and Losers rows do not open the subnet detail, though its tiles do (Jesus, Dec 3: "i shld be able to see
  their chart on clicking them"); a new control.
- V13: the Root stakers bar and the Root TAO line are blue, the accent Emission share and Dereg already use; keep it as
  the hub's one neutral highlight or switch to grey.
- M1: a subnet's owner, miner and burned split in its detail, from the chain reads Staking already sums.
- M2: a subnet's chain buys over 30 days in its detail, from the archive reads Stake flow already makes.
- M3: Cost at a chosen size (10, 100 or 1,000 τ), from the pool reserves the sim_swap figure already uses.
- M4: recycled TAO in the window as a Net 30D sub (106,869 τ minted against +102,037 τ net, about 4,832 τ), from
  TotalIssuance at two blocks, already read.
- M5: the stake weighted validator take, as an aggregate, in place of the fixed 18% under Root yield, from the
  Delegates take on the public node.

Tests: `tests/hub-bt-final.test.mjs` is new; `hub-bt-perp`, `hub-bt-supply`, `hub-bt-sum`, `hub-bt-blank`,
`hub-bt-integration` and `hub-bt-tradecost` take the new texts; `hub-bt-jump` allows the section's no-JS selectors
(`html:not([data-js]) #bittensor`) and `hub-shell` allows `tp-msg` as an Unavailable line.

Harness (`check.mjs` against the baseline, port 3691): 5 FAILS, all known: tap targets under 32 px at 320, 375 and 390
px (the 3 inline Fed calendar links and TAO DCA's "Amount per buy" label, the same 4 in every run since Dec 14), and
live moves in the market heatmap's tile and lists and TAO vs BTC's live digits. Nothing above the Bittensor section
changed: every file touched is the section's (the subnet heatmap's body in `Heatmap.tsx` only, the market heatmap
untouched) and every new CSS selector is under `#bittensor`, `.tp-p`, `.tb-p` or `.tp-msg`.

Open: SN35 (Emission "0% off") shows Root Prop 76.55%. The flow reads take a subnet the chain emits to by its first
emission block, subtoken and registration flags, while the Emission cell follows EmissionEnabled; whether that stored
value is current was not checked.

## Dec 15, 2026: TAO and BTC daily closes before Hyperliquid (seed, track P)

Jesus: "for TAO DCA can we go further back, 2022 for the ALL", then "same for TAO BTC". This adds the data only: no
panel reads it yet, and nothing on the page changes.

2022: no. No real traded TAO price that can be fetched exists for 2022. Bittensor ran on Nakamoto from Nov 2021 and
Finney from Mar 20, 2023. The first exchange listing with an announcement is MEXC's: TAO/USDT trading from Mar 3, 2023,
14:00 UTC (announced Mar 2, 2023). CoinMarketCap's TAO history starts on Mar 5, 2023 (that day's $0.126 is a
placeholder; Mar 6 closes at $87.78). Messari's asset page lists a "first trade" on Aug 16, 2022 on BitMart: no BitMart
announcement was found and BitMart's API is not reachable from this container, so it is unverified and not used.
Earliest daily candles that can be fetched: MEXC Mar 3, 2023 (the listing day, 10 hours of trading), Bitget Mar 30, 2023,
Gate Sep 5, 2023; BingX listed Nov 7, 2023; LBank's history starts Aug 2024; KuCoin and OKX had nothing before Nov 2023,
Kraken starts Dec 2024. So ALL can start on Mar 4, 2023, MEXC's first full trading day: 352 more days than Hyperliquid.

The seed: `lib/hub/taoEarly.ts` (`EARLY_SOURCE`, `EARLY_FETCHED` "2026-12-15", `EARLY_D0` 19420 = Mar 4, 2023,
`EARLY_TAO`, `EARLY_BTC`), written by `scripts/build-tao-early.mjs` from MEXC's public spot klines (TAOUSDT and
BTCUSDT, 1d, no key) and checked against Gate's before it writes. 352 closes each, Mar 4, 2023 to Feb 18, 2024 (the day
before Hyperliquid's first TAO candle), no gaps; index i is UTC day `EARLY_D0 + i`. TAO: 101 on the first day, low 33.88
(May 15, 2023), high 670.1 (Feb 15, 2024), 637.31 on the last. BTC: 22,346.70 to 52,136.55. USDT is taken as $1.
`tests/hub-tao-early.test.mjs` checks the shape, no gaps, the seam with the TAO fixture (`EARLY_D0 + 352` is its first
day), spot closes, and MEXC's BTC against Hyperliquid's BTC fixture.

Why MEXC: most history, most volume before Feb 19, 2024 (base volume times close, roughly: MEXC $830M, Gate $234M from
Sep 2023, Bitget $186M), and the best agreement:

| Daily closes compared | Days | Median | p95 | Largest |
|---|---|---|---|---|
| TAO, MEXC vs Gate (from Gate's first full day) | 166, Sep 6, 2023 to Feb 18, 2024 | 0.23% | 0.97% | 2.99% (Nov 18, 2023) |
| TAO, MEXC vs Bitget | 326, Mar 30, 2023 to Feb 18, 2024 | 0.29% | 1.75% | 10.57% (Jun 14, 2023) |
| TAO, Bitget vs Gate | 167 | 0.25% | 1.46% | 7.19% (Jan 10, 2024) |
| TAO, MEXC vs CoinMarketCap's average | 350, Mar 6, 2023 to Feb 18, 2024 | 0.29% | 2.05% | 7.22% (Jun 13, 2023) |
| BTC, MEXC vs Gate / Bitget | 352 | 0.006% / 0.003% | 0.02% / 0.01% | 0.21% / 0.03% |
| BTC, MEXC vs Hyperliquid (the seed's days) | 352 | 0.045% | 0.13% | 0.23% |
| TAO, MEXC vs Hyperliquid, Feb 19, 2024 to Dec 14, 2026 | 1,030 | 0.070% | 0.34% | 1.90% (Feb 22, 2024) |
| TAO, Bitget / Gate vs Hyperliquid, same days | 1,030 | 0.076% / 0.069% | 0.29% / 0.25% | 1.89% / 8.12% (Mar 21, 2024) |
| TAO/BTC, MEXC vs Hyperliquid, same days | 1,030 | 0.064% | 0.31% | 1.89% |

The mid 2023 gaps are a thin, split market, not a bad feed: on Jun 14, 2023 MEXC closed at 59.81, Bitget 54.09 and
CoinMarketCap's average 56.84. On Jan 10, 2024 Bitget alone was off (222.83 against MEXC 238.77 and Gate 240.10). The
seam: MEXC Feb 18, 2024 637.31, MEXC Feb 19 639.32, Hyperliquid Feb 19 641.11 (TAO); BTC 52,136.55 against
Hyperliquid's 52,193 on Feb 18. USDT: Coinbase's USDT-USD daily closes over the seed's days were 0.03% from $1 at the
median, at most 0.78% (Mar 12, 2023, the USDC depeg weekend; range 0.9985 to 1.0078).

Day labels: MEXC, Gate, Hyperliquid, CoinMarketCap and Coinbase all label a daily candle by its 00:00 UTC open (MEXC's
close time is the next 00:00, Hyperliquid's `T` is 1 ms before it, CoinMarketCap's `timeClose` 23:59:59.999). Bitget's
`1day` candles are UTC+8 days (they open at 16:00 UTC the day before); only its `1Dutc` candles are UTC days, which is
what the checks used. Gate marks finished candles with `closed`.

Licence: neither MEXC's nor Gate's public terms that could be found say anything about showing their market data: the
same position as Hyperliquid (nothing found, low but not zero risk). The Sources table gets a row when a panel shows it
(it has one since the wiring below).
The module names no host and no excluded source (`hub-guards`).

Not changed: the TAO price panel. Extending its ALL is not clean with this seed: it draws daily candles (open, high,
low, close) and a volume pane, so it would need MEXC's full candles (the script could write them) and a choice for the
volume pane (MEXC spot volume before Feb 19, 2024 against Hyperliquid perp volume after is a step at the seam, not a
market change). Its 50D and 200D lines would gain 352 earlier closes; its record close stays Hyperliquid's 731.62 (Mar 7,
2024; the seed's high is 670.1). Hyperliquid's own BTC daily candles reach back to Feb 26, 2023 with trades, but the seed
keeps MEXC's BTC so that TAO/BTC before the seam is one exchange's two closes on one day.

## Dec 15, 2026: TAO DCA and TAO vs BTC reach back to Mar 4, 2023 (track P, wiring)

Jesus: "for TAO DCA can we go further back, 2022 for the ALL", then "same for TAO BTC". The answer on 2022 is in the
section above: no real traded TAO price that can be fetched exists for 2022 (Finney launched Mar 20, 2023; MEXC opened
TAO/USDT on Mar 3, 2023 at 14:00 UTC), so ALL now starts on Mar 4, 2023, MEXC's first full trading day, 352 days before
Hyperliquid's first TAO candle (Feb 19, 2024). No new read, no new cache key, no new host: the seed is the committed
`lib/hub/taoEarly.ts`.

- **Join.** `withEarly` in `lib/hub/dca.ts` and `taoBtcSeries(..., early)` in `lib/hub/charts/taoBtc.ts` put the
  seed's days before Hyperliquid's first TAO day in front of Hyperliquid's series; from that day on only Hyperliquid's
  candles are used (Hyperliquid wins on any overlap; a Hyperliquid day without a candle stays without one). Each day
  once, no gap at the joint: MEXC's Feb 18, 2024 close (637.31) is followed by Hyperliquid's Feb 19 close (641.11). The
  series carry `h0`, Hyperliquid's first day, so the words can say where each close is from. The join runs on the
  server (`DcaPanel` in `BittensorSection.tsx`, `TaoBtcPanel.tsx`): the browser's modules never import the seed, so
  it ships once, inside each panel's series, and is not also in the script bundle.
- **TAO DCA.** A buy on a day pays that day's close from whichever source covers it (MEXC spot TAO/USDT, USDT as $1,
  before Feb 19, 2024; Hyperliquid's TAO perp from it; today's live). ALL starts on Mar 4, 2023 and buys monthly on
  the 4th. 3M, 6M, 1Y and 2Y are exactly as before (all start after Feb 19, 2024; a test compares every result with
  and without the seed). No 3Y range was added: Jesus asked for ALL; history now covers 3Y (Dec 16, 2023 to today), so
  it could be offered if he wants it. On ALL the source line reads "MEXC spot, then Hyperliquid perp" (Hyperliquid's
  otherwise), How adds "Hyperliquid: TAO perp daily closes from Feb 19, 2024" and "MEXC spot: TAO/USDT daily closes to
  Feb 18, 2024", the table caption ends "MEXC spot closes to Feb 18, 2024, Hyperliquid's from Feb 19, 2024", and the
  crosshair names a seed day "MEXC close (UTC day)".
- **TAO vs BTC.** Before Feb 19, 2024 the ratio is MEXC's TAO/USDT over MEXC's BTC/USDT on the same UTC day (one
  exchange, never Hyperliquid's BTC beside MEXC's TAO). The 200D average and every stat run on the joined days: the
  average now starts on Sep 19, 2023 (was Sep 5, 2024) and is continuous across the joint (0.0048397 on Feb 18, 2024,
  0.0048901 on Feb 19, 2024); the tiles (now, 7D, 30D, YTD, vs 200D avg, correlation, beta, volatility) read the
  latest days only and are unchanged; ALL's High and Low are now seed days and say so. ALL's span is "since Mar 4,
  2023"; How's Prices line becomes "Hyperliquid: TAO and BTC perps, UTC daily closes from Feb 19, 2024" and "MEXC spot:
  TAO/USDT and BTC/USDT daily closes to Feb 18, 2024"; the caption and crosshair as the DCA's. 90D and 1Y are unchanged.
- **Footer.** The TAO DCA and TAO/BTC lines in `lib/hub/definitions.ts` add "(MEXC spot before Feb 19, 2024)".

**Checked on a local `next start`** (port 3692, built and served with the whale, funding and chain reads switched off,
`HUB_FAIL=whales,bittensor,bthist,btroot,btnet,funding`; the browser blocked every other host and `/swarm/api/hub/*`, so
the page kept the server's prices), Dec 15, 2026, page rendered 16:55 UTC with Hyperliquid's TAO mid at $144.415 and
BTC at $45,044.50, at 390 and 1,440 px, no page errors, no tile overflow, no horizontal scroll. Every figure matched an
independent count over raw candles fetched the same minute (Hyperliquid `candleSnapshot` TAO and BTC 1d, MEXC
`klines` TAOUSDT and BTCUSDT 1d, not the seed):

| ALL, from Mar 4, 2023 | Buys | Invested | TAO held (avg) | Value now | Profit | Same total on Mar 4, 2023 at $101.00 |
|---|---|---|---|---|---|---|
| $100 every week (last buy Dec 12, 2026) | 198 | $19,800 | 116.77 τ ($169.57) | $16,863 | -$2,937 (-14.8%) | $28,311 (+43.0%) |
| $100 every month (the 4th; last Dec 4, 2026) | 46 | $4,600 | 27.81 τ ($165.38) | $4,017 | -$583 (-12.7%) | $6,577 (+43.0%) |
| $100 every day (today's at the live price) | 1,383 | $138K | 814.29 τ ($169.84) | $118K ($117,595) | -$20.7K (-15.0%) | $198K ($197,748, +43.0%) |

TAO vs BTC on ALL: 1,382 completed days plus today's live point. First point Mar 4, 2023, 0.0045197 (MEXC 101 over
22,346.70); Feb 18, 2024 0.012224 (MEXC 637.31 over 52,136.55); Feb 19, 2024 0.012372 (Hyperliquid 641.11 over
51,821); last completed day Dec 14, 2026 0.0031601; now 0.0032061 (320,605 sats), down 29.1% since Mar 4, 2023; 200D
average 0.0032172, now -0.35% against it; High 0.012916 (Feb 15, 2024, MEXC), Low 0.0012473 (May 15, 2023, MEXC).
Screenshots: `pxhist/dca-all-week-390.png`, `dca-all-week-1440.png`, `dca-all-day-390.png`, `dca-all-day-1440.png`,
`taobtc-all-390.png`, `taobtc-all-1440.png` in the session's scratch folder (`taohub/v6/pxhist/`).

**Page weight.** The two series gain 352 days each (the DCA's 1,383 closes, TAO vs BTC's 1,382 TAO and BTC closes):
the hub's HTML goes from 626,879 to 634,167 characters (+7,288), from 146,924 to 149,411 bytes gzipped (+2,487) and
from 93,098 to 95,210 bytes with brotli (+2,112), measured on that page by taking the seed's days out of the two series.
The How lines and footer words add about 300 characters more.

**Files.** `lib/hub/dca.ts` (`withEarly`, `DcaSeries.h0`, `DcaResult.h0`), `lib/hub/charts/dca.ts` (`DCA_SOURCE_EARLY`,
`dcaSource`, How, caption, crosshair), `lib/hub/charts/taoBtc.ts` (`EarlyPair`, `taoBtcSeries`' `early`,
`RatioDay.early`, ALL's span, How's price lines, High and Low, caption, crosshair), `_components/BittensorSection.tsx`
and `_components/TaoBtcPanel.tsx` (the seed passed in), `_components/charts/TaoDca.tsx` (the source line),
`lib/hub/definitions.ts`, `tests/hub-pxhist.test.mjs` (new: the join, overlap and gaps, ALL's three DCA schedules
against a count by hand, the windows unchanged, TAO/BTC's first and last points and 200D average across the joint by
hand, the words, the wiring and the footer), `tests/hub-dca.test.mjs` (the wiring lines).

**Not changed: the TAO price panel.** Extending its ALL the same way is not clean: it draws daily candles (open, high,
low, close) and a volume pane, while the seed holds closes only, so it needs a second seed of MEXC's full candles and a
decision on volume (MEXC spot before Feb 19, 2024 against Hyperliquid perp after would show a step at the joint that is
not a market move). Its footer lines (record close, 50D and 200D averages) are defined on Hyperliquid's closes and would
change meaning; its record close would stay Hyperliquid's 731.62 (Mar 7, 2024). Jesus decides.

## Dec 15, 2026: review of track P (TAO DCA and TAO vs BTC before Hyperliquid)

Adversarial review of `hub-pxhist` (98a8391 and afb7a40) against main 93a6f31. No code on the page changed in the
review; one test was strengthened and this section added.

- **Seed.** `node scripts/build-tao-early.mjs` run again on Dec 15, 2026 rewrote `lib/hub/taoEarly.ts` byte for byte (Gate
  check: TAO 166 days, median 0.234%, largest 2.99% on Nov 18, 2023; BTC 352 days, median 0.006%). A separate fetch of
  MEXC's 1d klines matched all 352 TAO and 352 BTC closes exactly. MEXC's 60m klines confirm the first TAO/USDT hour is
  Mar 3, 2023 14:00 UTC (open 80, high 119); Bitget's first `1day` candle is Mar 30, 2023; LBank's TAO history starts
  Aug 2024; XT and Poloniex return nothing before Apr 2023; CoinPaprika's first TAO data is Nov 3, 2023; BitMart's API
  is still not reachable from this container (proxy 502).
- **2022, one addition.** On chain, wrapped TAO traded before MEXC: GeckoTerminal lists a wTAO/WETH 1% Uniswap v3 pool
  (`0x433a...1bbc`) created Jan 31, 2023 01:07 UTC, wTAO/USDC 1% on Feb 7, 2023 and wTAO/WETH 0.3% on Feb 9, 2023. No
  2022 pool is listed. Its daily history older than 180 days is paid only on GeckoTerminal, and the public Ethereum
  node that answered wants a token for archive logs, so those trades were not checked and are not used. The answer to
  Jesus stands (no 2022), with one nuance: a wrapped TAO pool on Uniswap existed about a month before MEXC, a DEX
  price in ETH, not a fetchable exchange candle.
- **Numbers, recounted** from raw Hyperliquid `candleSnapshot` TAO and BTC 1d (fetched 17:31 UTC) and raw MEXC klines,
  not the seed or the hub's code, at the page's own prices (rendered 17:30:40 UTC: TAO $143.825, BTC $44,904.50). Every
  figure on the page matched at 320, 390 and 1,440 px:
  - DCA $100 a week on ALL: 198 buys, $19,800, 116.77 TAO (avg $169.57), $16,794, -$3,006 (-15.2%), lump sum $28,195
    (+42.4%), last buy Dec 12, 2026 at $147.72.
  - $100 a month: 46 buys, $4,600, 27.81 TAO (avg $165.38), $4,000, -$600 (-13.0%), lump sum $6,550.
  - $100 a day: 1,383 buys, $138K, 814.29 TAO (avg $169.84), $117K ($117,115), -$21.2K (-15.3%), lump sum $197K
    ($196,941).
  - TAO vs BTC on ALL: now 0.0032029 (320,291 sats), down 29.1% from 0.0045197 on Mar 4, 2023; 1,382 completed days,
    the last Dec 14, 2026 at 0.0031601; switch 0.012224 (Feb 18, 2024, MEXC) then 0.012372 (Feb 19, Hyperliquid),
    200D average 0.0048397 then 0.0048901; 200D average now 0.0032172 (-0.44%), first on Sep 19, 2023; High 0.012916
    (Feb 15, 2024, MEXC), Low 0.0012473 (May 15, 2023, MEXC).
- **Page.** No page errors, no horizontal scroll, no overlap of the key and the source line at 320, 390 and 1,440 px;
  no-JS renders 1Y as before. The seed's closes are in the page's data only, not in `.next/static`. At 320 px the
  TAO DCA panel grows 17 px (781 to 798) going from 1Y to ALL on Week: the Profit and Lump sum tiles take a second line
  for five digit values ($28,195). This is the panel's existing behaviour for any choice with longer numbers (Day on 1Y
  is 819 px at 320 on the same code as main), after a click, so it is not counted as layout shift; at 360 px and wider
  ALL Week keeps 1Y's height. A reader whose stored choice is ALL sees that 17 px change once on load at 320 px, as one
  whose stored choice is Day sees 38 px today. Not changed.
- **Tests.** Mutations of the new code (Hyperliquid's first day off by one, Hyperliquid's BTC beside MEXC's TAO, the
  seed winning on overlap in the DCA join, the labels, the MEXC end date, the DCA source on every range) each fail a
  test, except one: dropping the cut at Hyperliquid's first day in `taoBtcSeries` passed, because Hyperliquid's rows
  overwrite the seed on days both have. `tests/hub-pxhist.test.mjs` now drops a Hyperliquid BTC day inside an
  overlapping seed and checks that day stays empty (f818bff).
- **Hyperliquid and archive use in the review:** 2 `candleSnapshot` calls plus two short `next start` sessions on port
  3692 with the chain, whale and funding reads off and the browser's live updates blocked; no archive reads.

## Dec 15, 2026: Supply and halving, a whole line from genesis, the schedule, τ or $ (track S)

Jesus: "on the supply and halving chart what's this bump down?", and before it that the line was cut off and should be
a full steady line, a supply growth chart like the token unlock charts he named, with a way to see the inflation in
dollars. Built in worktree `NewWebsite-sup` on branch `hub-supply` (on 93a6f31, the live build, plus track P's seed
commit cherry-picked as a1276e0): not pushed, no pull request, nothing live until Jesus approves.

**The bump down.** The monthly line fell from 7,592,260 τ (Apr 22, 2024, block 2,808,000) to 6,848,860 τ (May 24, 2024,
block 3,024,000), -743,400.7 τ. It is one block: at block 2,848,979 (Apr 29, 2024, 16:08:00 UTC), the first block of
runtime 146, `migration5_total_issuance` (subtensor PR 254) set TotalIssuance from 7,638,610.898 τ to 6,695,558.493 τ,
-943,052.406 τ: the counter recounted as balances plus stake plus subnet locks. No TAO was burned or moved; before that
runtime, staking and unstaking moved the counter, so it had drifted up. The two monthly points are 216,000 blocks apart,
so the drop between them also holds the month's issuance: +46,350.4 τ from Apr 22 to the step, +153,301.3 τ after it
(-943,052.4 + 46,350.4 + 153,301.3 = -743,400.7). Two more one-block steps are not emission: Jul 7,
2025, block 5,947,549 (runtime 277 to 290, `migrate_init_total_issuance`, another recount), +387,347.6 τ; Sep 15, 2026,
block 9,075,799 (runtime 458 to 459, `migrate_fix_root_pot_shortfall`, TAO minted into root's pool to match root's
stakes), +172,001.9 τ. The chart now marks all three at their own block (a ring each, "Recount" and "Root mint"
labelled from 600 px, the first from 480 px), and How to read this lists them to the tenth of a TAO with the block and
runtime, then "Before Apr 29, 2024: staking and unstaking moved the count". They replace the month-span lines of Dec 14
(Late 2023, May 2024, Jul 2025, Sep 2026).

**Why it was cut.** A cold cache (any deploy, any eviction) read 37 monthly blocks (Sep 2023 to Aug 2026) plus the Sep
2026 step's day block before the rest of the 90D window, at 6 a minute per instance, so the line stayed partial for
minutes after a deploy, and a -32004 from the archive (its budget is per IP and shared by everything an instance reads
there, the screener's history route included) paused all reads for 15 minutes with the line cut. Fixed in our code:
the points that never change are now a committed seed, and a cold fill reads only the moving day blocks (91 at block
9,722,045: the 30D and 90D windows; the 30D window whole after 31 reads, about 5 minutes). A monthly block after the seed
is read like a day block (one new a month); a monthly point not read yet is left out and the line runs from the point
before to the point after, never cut. The -32004 trigger itself (other archive readers bursting) is not in this track.

**The seed.** `lib/hub/supplySeed.ts` (`SEED_SOURCE`, `SEED_FETCHED` "2026-12-15", `SEED_LAST_MONTHLY` 9,720,000,
`SUPPLY_SEED`: 52 entries of [block, block time, TotalIssuance in rao, runtime, block hash]), written by
`scripts/build-supply-seed.mjs` from Opentensor's archive node (already a data host: nothing new is read at run time).
Blocks: block 1 (Finney genesis, Mar 20, 2023 18:48:00 UTC, 4,181,329.662 τ; block 0 has the same TotalIssuance and no
block time, read only to check that), every multiple of 216,000 from 216,000 to 9,720,000 (45), and each step's two
blocks (the last of the old runtime, the first of the new). One block every 12 s (5 a minute), stopping at the first
error. Checks before it writes: block times increase, each step pair has a runtime change and its second block within
10 minutes (block 2,848,979 came 108 s after 2,848,978, the runtime 146 upgrade block; the others 24 s and 12 s: the
first run's 30 s limit failed on it and wrote nothing, the limit was widened and the run repeated with a read journal
so a failed check never spends the budget twice), block 0 equals block 1, and every cached `hub-bt-net-day-v1` entry
for a seeded block (40 in this worktree's Data Cache and 40 in `NewWebsite-v6`'s) has the same time, TotalIssuance and
runtime. The two runs (16:48 and 17:00 UTC) gave the same 53 values; `--check --sample 6` at 17:15 re-read blocks 1,
1,728,000, 3,024,000, 4,752,000, 6,048,000 and 7,776,000, all equal. `tests/hub-bt-supply` checks the seed against
probe P2's 40 entries of Dec 14 to the rao.

**The chart** (`lib/hub/charts/supply.ts`, `charts/SupplyLive.tsx`; `SupplyPanel.tsx` passes the TAO daily candles).
τ: TAO issued from genesis as a 1.5 px line over a 10% wash, 53 points (genesis, 45 months, the six step blocks, the
snapshot), on 0 to 21M with the thresholds as 1 px reference lines labelled at the left ("Halving 1 at 10.5M", "Halving
2 at 15.75M", "Halving 3 at 18.375M" from 480 px, "Max 21M") and their values at the right; no gridlines. A Today rule,
then the schedule as a fainter 1 px line (never dashed; its key is the line's at 55%): the runtime's block emission at
12 s a block from the snapshot, halving at 15.75M (Dec 7, 2029) and 18.375M (Dec 4, 2033, 10,500,000 blocks later), to
Jan 1, 2034 (Jan 1, 2031 under 480 px, Halving 2 only). Rings where the line meets each threshold (Halving 1 on the
history, Dec 2025). $: the TAO minted by block emission valued at each day's close, summed from genesis, then the
schedule at the live TAO price; dollar gridlines, no thresholds and no steps (they are counts, not minting). One hit
per point in both units, a step's two blocks as one hit with two dots; the keyboard starts on Today's point (new
`ChartModel.start`). Tiles, five at most in both units: τ TAO issued, Next halving, Yearly inflation, Net issued 30D,
Market cap; $ Minted since Mar 2023, Next halving, Yearly inflation in $ (live), Net issued 30D in $ (at the window's
average daily close; "at $170.46" on phones, where "$170.46 avg close" wrapped at 320 and 390 px), Market cap. The τ or
$ switch is the Bittensor section's one choice (the screener's `unitStore`), at the right of the tiles' row; without
JavaScript τ only (the $ button hidden by the existing rule). Four new footer lines (Recount, Root mint, Schedule,
Minted value) and three changed (Yearly inflation, Net issued 30D, Supply line).

**The $ method.** Each period between two non-step points: the TAO minted at 1 τ a block to block 7,103,975 and 0.5
after (`mintedBetween`; the halving's period in its two parts at the halving block's time), spread evenly over the
period's time, each UTC day at that day's close: MEXC TAO/USDT (track P's seed) to Feb 18, 2024, Hyperliquid's TAO
daily candles from Feb 19, 2024 (the last is today's, in progress). A day without a close takes the close before and
is counted in How ("Days without a close", shown only when above 0; 0 on the server). Net issued 30D in $ is the
window's measured TAO times the window's time-weighted close.

**Seen on the local production server** (port 3691, Dec 15, 2026, snapshot block 9,729,200, 17:12:12 UTC, TAO $143.97
live). τ: TAO issued 11,833,563 τ (56.35% of 21M), Next halving Dec 7, 2029 (in 1,088 days; 3,916,437 τ to go,
7,832,875 blocks; Jan 11, 2030 at the 30D net pace), Yearly inflation 11.10% (3,600 τ minted a day), Net issued 30D
+102,105 τ (block 9,518,400 to 9,729,200, 29.28 days, 3,487 τ a day; 105,400 τ minted in the window), Market cap $1.70B
(FDV $3.02B); Points every 216,000 blocks, 46 of 46; the table 53 rows plus Dec 7, 2029 (block 17,562,075) and Dec 4,
2033 (block 28,062,075). $: Minted since Mar 2023 $2.52B (8,416,587 τ), Yearly inflation $189M ($518K a day), Net
issued 30D +$17.4M at $170.46, the peak 30 days $140M (Feb 16 to Mar 19, 2024, 216,000 τ at $646.93), the latest 30
days $18.7M (108,000 τ at $172.95), to Halving 2 +$564M ($3.09B in all), Halving 3 $3.46B. Checked apart from the hub's
code: TotalIssuance and the block time at 9,729,200 from the public node (11,833,562.681 τ), block 9,518,400 from the
archive (+102,104.636 τ over 29.2846 days, $170.4594 time-weighted from Hyperliquid's candles), and the $ line by a
block-by-block count (each block's TAO at the close of the UTC day of its time): $2,522,126,508 in all, every whole
period's average close to the cent; the snapshot's part period $144.28 on the page against $144.20 from candles read a
few minutes later (today's candle moves). No page scroll at 320, 390 or 1440 px, no console error but the two blocked
requests, no "n/a", no dash.

## Dec 15, 2026: Supply and halving review (track S)

An adversarial review of `hub-supply` (93a6f31..7c7edf9) in the same worktree, with every number the panel shows
recomputed apart from the hub's code. Seven fix commits on the branch after 7c7edf9; nothing pushed, nothing live.

**The bump down, read again from the archive** (21 block reads in all, 14 s apart, one `state_queryStorageAt` each for
Timestamp.Now, SubtensorModule.TotalIssuance and System.LastRuntimeUpgrade, storage keys hashed here by our own
twox128): block 2,848,977 7,638,610.718 τ (runtime 145), 2,848,978 7,638,610.898 τ (145), 2,848,979 6,695,558.493 τ
(146, Apr 29, 2024 16:08:00 UTC), 2,848,980 6,695,563.370 τ (146). The drop is one block, -943,052.406 τ, at the first
block of runtime 146, as track S found. The seed is equal to the archive for blocks 1, 2,808,000, 2,848,978, 2,848,979,
3,024,000, 5,947,548, 5,947,549, 9,075,798, 9,075,799 and 9,720,000 (time, TotalIssuance, runtime and hash).

**Not the only recounts (fixed in the copy).** Subtensor's runtime kept `migrate_init_total_issuance` in its
Migrations from about Aug 2024 ("Leave this migration in the runtime, so every runtime upgrade tiny rounding errors
... are cleaned up") until its body was turned off in Apr 2026, so every upgrade in that time counted TotalIssuance
again. Seven archive reads 27,000 blocks apart (blocks 6,075,000 to 6,237,000, Jul and Aug 2025, 1 τ a block then)
show the issuance over block emission near 0 inside one runtime (-127.1 τ) and steps across upgrades: runtime 292 to
297 +2,604.9 τ, 297 to 298 +27,724.3 τ, 298 to 301 +58,403.3 τ, 301 to 302 -4,459.3 τ. The panel and footer said there
were two recounts. The chart still marks the two large ones and the root mint; How adds "Other recounts: each runtime
upgrade, mid 2024 into 2026, not marked" and the footer's Recount says "Marked: Apr 29, 2024 and Jul 7, 2025. Upgrades
from mid 2024 into 2026 did it too, unmarked (Aug 2025: +27.7K, +58.4K τ)" (239 characters).

**Numbers checked apart from the code.** Public node and archive: block 9,729,289 (17:30:00 UTC) 11,833,606.978 τ
(56.351%, 11.104% a year at 3,600 τ a day), block 9,518,400 11,731,458.045 τ, so +102,148.933 τ over 29.2969 days,
3,486.68 τ a day, the page's numbers at its own block. $: MEXC's TAO/USDT daily klines (352 days, Mar 4, 2023 to Feb
18, 2024) equal `EARLY_TAO` for every day; Hyperliquid's TAO daily candles read once; an hourly count of block
emission at each UTC day's close gave $2,522,132,349 and 8,416,631 τ through 17:30 UTC, 0 days without a close, every
whole period's average close and total to the cent (Mar 19, 2024 $646.93 $139.736M; Apr 22, 2024 $551.46; Dec 14,
2026 $172.95 $18.679M), the 30D window's time-weighted close $170.4421 (page $170.45; the snapshot's part period
$144.06 against $144.19 on the page, today's candle moving). No new data host and no new Hyperliquid request (the $
view uses the hub's existing TAO 1d candles); the archive reads stay in `netPlan` at 6 a minute.

**Fixed** (each its own commit, tests in `tests/hub-bt-supply` and `tests/hub-bt-final`):
- Threshold labels: at 320 px "Halving 1 at 10.5M" and its halo covered the now point, the schedule's start and the
  Today rule, and "Halving 2 at 15.75M" cut the rule. A label that would reach 6 px before Today (halo included) is
  now "Halving 1", "Halving 2"; the value stays at the right. At 6 px over its line the halo under "g" notched each
  threshold line; labels now sit 8 px over it.
- Step words: at 1440 px the Jul 2025 "Recount" sat on the 10.5M line (its step ends 13 px under it). A word that
  would sit on a threshold line goes under its ring, to the right, on the wash, with no halo.
- The key row: at 390 px the $ key took two lines and the τ key one, so τ to $ grew the panel from 568 to 589 px and
  moved the chart 21 px (a shift on the click, so not counted as CLS, but the chart jumped). Both keys now share one
  grid cell, the other hidden (`.bt-sup-keys`); the panel is the same height in both units at 320, 360, 375, 390,
  430, 480, 600, 760, 1000 and 1440 px.
- n/a: Next halving with no runtime emission and Market cap with no TAO price were passed as a null value, which
  StatTiles prints as n/a; they are now left out.
- "Peak 30 days" and "Latest 30 days" in the $ How: a period is 216,000 blocks (the latest whole one 31.6 days, its
  tooltip "in 32 days"); now "Peak period" and "Latest period".
- "46 of 47": the line wanted every monthly block below the head, `netPlan` reads to head minus 20, so for the 20
  blocks after each new monthly block How counted a block that could not be read yet. `lineBlocks` now takes the
  plan's own top.

**Seen on the local production server after the fixes** (port 3691, block 9,729,352, Dec 15, 17:42 UTC, TAO $144.00
live). τ: 11,833,638 τ (56.35% of 21M), Dec 7, 2029 (1,088 days, 3,916,362 τ and 7,832,724 blocks to go, Jan 11,
2030 at the 30D net pace), 11.10%, Net issued 30D +102,180 τ (29.31 days, 3,487 τ a day, 105,476 τ minted), Market
cap $1.70B (FDV $3.02B), 46 of 46 points, the table 55 rows. $: $2.52B minted (8,416,663 τ), $189M a year ($518K a
day), +$17.4M at $170.44, Peak period $140M (Feb 16 to Mar 19, 2024), Latest period $18.7M (108,000 τ at $172.95),
To Halving 2 +$564M. No page scroll, no svg text over text, a line, a ring or the Today rule at any of the ten widths;
no console error but the two blocked requests; without JavaScript τ only, the $ button hidden. The only layout shift
on load is the existing one in `#sentiment-btc` (0.0005 to 0.02), not this panel.

**Left as is.** The τ or $ choice is shared with the screener (one store, by design). Root's Sep 2026 mint is not in
the $ line (How says "recounts and root mint not in $"). MEXC's klines are a public endpoint; whether their terms
allow showing them is track P's open question.

## Sources and licences

| Source | Used for | Licence position (checked Nov 21, Dec 2 and Dec 4, 2026) |
|---|---|---|
| Hyperliquid public API: `api.hyperliquid.xyz/info` (`metaAndAssetCtxs`, `candleSnapshot`, `allMids`; until Dec 15, 2026 also ~~`vaultDetails`, `clearinghouseState`, `fundingHistory`~~ and ~~the leaderboard file on `stats-data.hyperliquid.xyz`~~, removed in rel7) | **Since Dec 15, 2026 (rel7):** the TAO price chart, TAO vs BTC, the page's TAO/USD price, the live mids and the Crypto heatmap; the Whale tracker and the TAO perp panel are gone with their reads. Before that: Whale tracker (per coin and side: notional, accounts and positions; since Dec 14, 2026 also the size weighted average entry and the unrealized PnL, from the same `clearinghouseState` answers, shown only for a side of 3 or more positions), TAO price chart, the page's TAO/USD price, the Crypto heatmap (every listed perp on the main market with 24h volume, from one `metaAndAssetCtxs` a minute, by Hyperliquid's own names; k perps such as kPEPE are 1,000 units; since Dec 14, 2026 its Top mover tile and Gainers and Losers 24H lists count only perps with $10M or more of 24h volume, from the same read; since Dec 14, 2026 also TAO price's 50D and 200D averages and record close and the TAO vs BTC panel, from the TAO and BTC daily candles and the marks and live mids already read; since Dec 14, 2026, market track B5, the TAO perp panel: TAO's funding, open interest and volume from the same marks read, its hourly `fundingHistory` (since the B5 review the last 7 days once an hour and the last 90 days once a day), and the whales' TAO net behind a concentration guard (per side since the B5 review), from the same `clearinghouseState` answers, no address kept) | Public on-chain data; no licence or restriction on API data was found (its legal pages did not load, so low but not zero risk). Shown with the name only, no Hyperliquid logo; the heatmap shows no coin logos. |
| The Bittensor chain, read ourselves over JSON-RPC from Opentensor's public nodes (`entrypoint-finney`, fallback `lite`, `archive` for the 30-day alpha price history and the screener's 1H to 1D changes, Vol 24h (`SubnetVolume`), Root Prop (`RootProp`) and, since Dec 14, 2026, Flow 1D and 7D (`SubnetTaoFlow`, checked against `SubnetProtocolFlow` and `SubnetTAO`)) | Bittensor hub (Emission share's TAO a day on each bar since Dec 14, 2026: the subnet's share of the block's subnet emission times 7,200 blocks, from the same snapshot; since the chain track's B1, Dec 14, 2026, also the Staking panel and the registration cost, from the same snapshot, and the root metagraph's stake shares, from the public node hourly (`entrypoint-finney`, fallback `lite`), counts and shares only, no hotkey or coldkey kept; since the chain track's B3 and B6, Dec 14, 2026, the Supply and halving panel and Stake flow's 30D and 90D, from one archive entry per day block (`archive`: Timestamp.Now, TotalIssuance, TotalStake, root's SubnetTAO, BetaIndexSnapshot, the runtime version and, from block 9,072,000, every netuid's SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO and NetworkRegisteredAt), and Stake flow's 1D and 7D from the screener's archive read; since the subnets track's B4, Dec 15, 2026, the screener detail's Cost 100τ from the same snapshot's pools (SubnetAlphaIn, SubnetTAO, the alpha price and `Swap.FeeRate`), and the subnet heatmap's Gainers and Losers and Sum of subnet prices' Subnet vol 24h from the screener's rows, no new read; since Dec 15, 2026, track S, the supply line's points that never change, read once from `archive` by `scripts/build-supply-seed.mjs` into the committed seed `lib/hub/supplySeed.ts`) | Public blockchain data read directly; no third-party licence involved. |
| MEXC's public spot klines (TAOUSDT, 1d, `api.mexc.com`, no key), read once on Dec 15, 2026 by `scripts/build-tao-early.mjs` into the committed seed `lib/hub/taoEarly.ts` (track P); nothing is read at run time and the hub names no MEXC host | Supply and halving's $ view (since Dec 15, 2026, track S): TAO's daily closes from Mar 4, 2023 to Feb 18, 2024, before Hyperliquid's first TAO candle; named in its How to read this ("MEXC TAO/USDT before") and its footer line | No terms about showing its market data were found: the same position as Hyperliquid (low but not zero risk). |
| alternative.me Crypto Fear & Greed Index: `api.alternative.me/fng` (every reading, hourly; `lib/hub/fng.ts`, `sources-sentiment.ts`) | Bitcoin sentiment (back since v3) | Its terms allow use "as long as the attribution is given right next to the display of the data": the panel's header names alternative.me and the info disclosure links its index page. |
| MEXC public spot API (`api.mexc.com/api/v3/klines`, TAOUSDT and BTCUSDT, 1d), read once on Dec 15, 2026 by `scripts/build-tao-early.mjs` and committed as `lib/hub/taoEarly.ts`; Gate's public spot candles (`api.gateio.ws`) only as that script's cross-check | TAO DCA and TAO vs BTC before Feb 19, 2024, when Hyperliquid listed TAO (Mar 4, 2023 to Feb 18, 2024; ALL only). Nothing is read at run time; not a data host | No term about showing market data was found in MEXC's or Gate's public terms: the same position as Hyperliquid (low but not zero risk). Named on the page as "MEXC spot" (source line, How, captions, footer); no logo. |
| Jesus Martinez, THE ATTENTION CYCLE (his pinned X Article, Aug 7, 2026): the figures from the canon data vault's PERMANENT section (verified Aug 7, 2026), and Newzoo's global games market forecasts as the thesis reports them | The Attention Cycle (all four panels; fixed facts in `lib/hub/attention.ts`, nothing read at run time) | Jesus's own published work. Newzoo is named as the source of the forecast figures the thesis quotes; no Newzoo report or feed is read or reproduced. The vault is an internal file and is never named on the page. |
| The Federal Reserve's FOMC meeting calendar (`www.federalreserve.gov/monetarypolicy/fomccalendars.htm`) and the BLS CPI release schedule (`www.bls.gov/schedule/news_release/cpi.htm`), read Dec 14, 2026 | The macro calendar under the Fear & Greed chart (fixed dates and times in `lib/hub/macro.ts`; nothing is read at run time; both pages linked in its head, in `LINK_HOSTS`) | US government schedules, public; the page shows the dates and times only (no forecasts, no previous values) and links the sources. |

Not used, on purpose: Taostats (written consent needed to show its API data), CoinGecko free tier (no commercial use),
CoinPaprika (the free plan is for personal use only; showing its data to customers needs its Enterprise plan; removed on
Dec 4, 2026, the heatmap moved to Hyperliquid), DefiLlama (personal, non-commercial), CoinGlass
(commercial from $379/mo and written consent) and Binance (Vision datasets ban paid newsletters; the API blocks US
servers). `tests/hub-guards.test.mjs` fails if any of them is named in the hub's code (`app/(swarm)/`, `lib/hub/`), and
only allows the data hosts above. No API keys are needed. One CoinGecko read of Dec 4, 2026
(`tests/fixtures/hub/ac-coingecko-2026-12-04.json`) is a test-only cross-check of the thesis's AXS and GALA lows and
peaks (`tests/hub-attention.test.mjs`): it is never shown, and the page's figures are the thesis's own.

## Refresh cadence

All reads happen on the server (`lib/hub/sources.ts`), each in one `unstable_cache` entry shared by every visitor; the
page is ISR (`revalidate = 600` since Dec 15, 2026, 60 before; `maxDuration = 60`), so visitors never call a source.
No entry the page's render reads may be kept for less than the page's revalidate: Next lowers the page's revalidate to
the shortest one (see the Dec 15, 2026 section at the end).

| Cache key | Data | Cached for | Age note after (Dec 7, 2026; Dec 15 for the marks) | Cost per refresh |
|---|---|---|---|---|
| `hub-marks-v5` | (v5 since Dec 16, 2026, the 10 minute re-save in the release candidate, `lib/hub/sources.ts`: no `taoPerp`, the field went with the TAO perp panel on Dec 15, and with `perps`, each listed perp's funding rate for the Fear & Greed panel's Perps view, 25,482 bytes in all on the Dec 14 fixture, 3,624 of them the rates; v4 entries written by main have neither change, see the Dec 16 section at the end) every listed perp on the main market with a mark: name, mark, mark 24h ago, 24h volume and open interest (each null when unreadable, so one bad field never takes a mark away), and how many perps are listed (one `metaAndAssetCtxs`; about 19 KB, 179 of 179 on Dec 4, 2026); read by the TAO "Now" and the Crypto heatmap, its Top mover tile and Gainers and Losers 24H lists included (same shape since Dec 14, 2026: the $10M volume floor uses the existing 24h volume, so no key change; The Attention Cycle reads nothing; v4, Dec 14, 2026, market track B5: also TAO's funding, premium, oracle price, 24h base volume and max leverage as `taoPerp`, by name, 113 bytes on the Dec 4 fixture) | 10 min (60 s until Dec 15, 2026) | 30 min (10 min until Dec 15, 2026) | weight 20 |
| ~~`hub-whale-candidates-v3`~~ | **Not read since Dec 15, 2026 (rel7, Whale tracker removed).** The 150 whale addresses and account values (leaderboard file with ETag, `vaultDetails` for the HLP exclusions; about 13 KB) | 1 h | none (a list over 24 h old is used with a server warning) | weight 20; one 39 MB download a cold hour |
| ~~`hub-whales-v6`~~ | **Not read since Dec 15, 2026 (rel7, Whale tracker removed).** Per-coin long and short sums for Long vs short (`clearinghouseState` for the 150, 6 at a time, 20 s budget; v2 was 40,928 bytes; v4, Dec 7, 2026: the key no longer holds the address list, which started a cold entry every hour, about 16 KB; v5, Dec 14, 2026: each side also keeps its size weighted average entry and its uPnL, about 34 KB, 34,113 bytes on the Dec 14 read of 176 coins; v6, Dec 14, 2026, market track B5: also each coin's largest single account's notional per side, whole dollars, no address, for the TAO perp panel's guard only, about 41 KB) | 60 s | 10 min | weight 300 |
| ~~`hub-hl-tao-funding-v1`~~ | **Not read since Dec 15, 2026 (TAO perp panel removed).** TAO's hourly funding over the last 90 days as [hour, rate] (`fundingHistory`, pages of 500 rows from 90 days back, 20 s budget; 2,160 rows, about 58 KB; tag `hub-tao-funding`; Dec 14, 2026, market track B5; once a day since the B5 review, merged by hour with the 7 day entry below) | 1 day | 3 h (the 7 day entry's time) | 5 requests, about 208 weight |
| ~~`hub-hl-tao-funding-7d-v1`~~ | **Not read since Dec 15, 2026 (TAO perp panel removed).** TAO's hourly funding over the last 7 days as [hour, rate] (`fundingHistory`, 1 page, 168 rows, about 4.5 KB; tag `hub-tao-funding`; a read whose newest row is over 2 hours old fails; Dec 14, 2026, B5 review) | 1 h | 3 h | 1 request, about 28 weight |
| `hub-hl-tao-1d-v1` | TAO daily candles since listing (1 `candleSnapshot`) | 10 min (5 min until Dec 15, 2026) | 30 min | weight about 37 |
| `hub-bittensor-v3` | Bittensor snapshot (3 POSTs pinned to one finalized block; v3, Dec 14, 2026, chain track B1: POST 2 is 23 calls instead of 12 and POST 3 nine per-subnet maps instead of three, 1,251 keys for 139 netuids; the eleven new items are soft, null on their own when missing; about 52 KB at 138 subnets) | 10 min (5 min until Dec 15, 2026) | 30 min | 1 s between POSTs, 35 s budget |
| `hub-bt-root-v1` | the root metagraph's stake concentration: block, UIDs, validator permits, total, top 1, 5 and 10 shares and how many UIDs hold half (one `get_metagraph(0)`; a few hundred bytes; no hotkey or coldkey; tag `hub-bt-root`; Dec 14, 2026, chain track B1) | 1 h | 3 h | 2 POSTs, 20 s budget |
| `hub-bt-history-v2` | the 30-day alpha price history's head: the archive head (20 blocks behind its finalized tip) and the 30D, 7D and 1D anchor prices (about 7 POSTs, about 12 KB; tag `hub-bt-history`, so a `hub-bittensor` revalidation never forces it) | 1 h | 3 h | 30 s budget |
| `hub-bt-day-v1` | one day block's alpha prices (a multiple of 7,200; about 3 KB each, 30 in use, one new a day), joined with the head at render time | never (a finalized block never changes) | with the history | 2 POSTs when cold, 25 s budget; a render waits 15 s at most for missing days (gaps meanwhile), a failed day is asked again after 5 min. Read at the top level, outside the hourly entry: an `unstable_cache` called inside another one skips the Data Cache, so every day would be read again every hour |
| `hub-bt-net-day-v1` | one block's supply, stake, root, basket index and runtime version, plus every netuid's flow counters, pool and registration from block 9,072,000 (one `state_queryStorageAt` of about 650 keys; about 9 KB with the per-subnet keys, 0.3 KB without; 127 blocks at block 9,723,980: the 30D anchor's day blocks, Stake flow's 31 and 91 day blocks, every 216,000th block since Sep 2023 and one step block, then one new a day; since Dec 15, 2026, track S, 91 at block 9,722,045, the 30D and 90D windows only: the supply line's points to block 9,720,000 are the committed seed `lib/hub/supplySeed.ts`, and a monthly block after it is read like a day block; tag `hub-bt-net-day`; Dec 14, 2026, chain track B3 and B6) | never (a finalized block never changes) | 26 h (source `btnet`) | 2 POSTs when cold; new blocks one at a time, at most 6 a minute per instance, none for 15 min after a -32004 from the archive (`takeNetRead`); a render waits 15 s at most, the reads go on after the response; a cold fill is about 25 minutes of renders (about 15 since the supply seed, Dec 15, 2026), the panels showing what is in meanwhile (a window not whole cannot be chosen). Read at the top level, outside any other entry, like `hub-bt-day-v1` |
| `hub-live-mids-v1` | every perp's mid on the main market (one `allMids`; about 3.5 KB kept of the 25 KB answer), for the live endpoint (Dec 7, 2026) | 5 s | (the page's own) | weight 2; each instance asks the entry at most once per 5 s, one ask at a time (`liveReads.ts`); an entry over 20 s old (after a quiet spell) is read again once at once |
| `hub-live-alpha-v1` | the finalized head's block, time and every subnet's alpha price, for the live endpoint (Dec 7, 2026) | 12 s (one block) | (the page's own) | 2 POSTs (3 on an instance's first), 8 s budget; each instance asks the entry at most once per 12 s |

The sentiment and subnet screener entries are listed in the headers of `lib/hub/sources-sentiment.ts` (the BTC daily
read is `hub-hl-btc-1d-v3` since Dec 14, 2026: the closes and each month's open, 46 opens, about 0.7 KB more; since
the review fixes of that day the entry is keyed by the UTC month, "2026-12", so a new month starts with a fresh read;
since the B2 review by the UTC day, "2026-12-14", so TAO vs BTC has yesterday's BTC close within about 10 minutes of 00:00 UTC (a minute until Dec 15, 2026),
falling back to yesterday's entry when the day's first read fails: one more read a day, same shape, no key bump) and
`sources-subnets.ts` (the screener's archive read, every 5 minutes then and every 10 since Dec 15, 2026, is
`hub-bt-recent-v3` since Dec 14, 2026, 18,719 bytes on
Dec 14 with the 1D and 7D flows and the 7D block; v2 of Dec 4 was about 14.5 KB with the 24h volume and root
proportion; the read itself is 14 POSTs as before but 2,224 storage keys instead of 973, 162 KB up and 234 KB down
instead of 72 and 117, measured by the Dec 14 review; `hub-bt-recent-v4` since the chain track's B3 and B6, Dec 14,
2026: each window also keeps its chain flow and root change from the keys it already reads, 0 new POSTs, 19,206 bytes
in the local Data Cache on Dec 14; `hub-bt-recent-v5` since Dec 16, 2026: each window also keeps the subnets its pool
check left out, same reads, see "Dec 16, 2026: Stake flow after shorting"). A comparison block the hourly history read missed is kept as `hub-bt-anchor-v1`
(by block, 2 days, about 3 KB each). The Dec 14, 2026 emission bars and unit lines change no cache key (they are laid
out at render from `hub-bittensor-v2` and `hub-bt-history-v2` as before). TAO price's 50D and 200D averages and record close and the
TAO vs BTC panel (Dec 14, 2026) add no read and no cache key: they are worked out at render and in the browser from
`hub-hl-tao-1d-v1`, `hub-hl-btc-1d-v3`, `hub-marks-v3` and `hub-live-mids-v1`, which the page already reads. The TAO
perp panel (Dec 14, 2026, market track B5) bumps `hub-marks-v4` and `hub-whales-v6` (same reads, a few more fields)
and adds `hub-hl-tao-funding-v1` (daily since the B5 review) and `hub-hl-tao-funding-7d-v1` (hourly, B5 review). The
subnets track's B4 (Dec 15, 2026) adds no read and no cache key: the screener detail's Cost 100τ is worked out at
render from `hub-bittensor-v3` (the snapshot's pools, every 5 minutes then, 10 since Dec 15), Subnet vol 24h adds up
the screener's Vol 24h from `hub-bt-recent-v4` (every 5 minutes then, 10 since Dec 15; its $ live with the TAO mid),
and the subnet heatmap's Gainers and Losers take their members at each page refresh (each minute then, every 10
minutes since Dec 15) and their numbers from `hub-live-alpha-v1` (live).

Since Dec 15, 2026 (rel7), with the struck rows gone: about 52 weight a minute in steady state and about 140 the minute
after a deploy (the rel7 section below, measured; `lib/hub/sources.ts` keeps the current table). With the Fear & Greed
tabs merged into rel7 (the hourly ETH daily candles, `hub-hl-eth-1d-v1`, about 43 an hour): about 53 and about 183
(the section "release candidate rel7 plus Fear & Greed tabs" below). With the 10 minute re-save (hub-tenmin, merged
into rel7 on Dec 16, 2026): about 31 a minute in steady state (the marks 2 and TAO's candles 3.7 a minute instead of
20 and 7.4), the minute after a deploy unchanged at about 183. On hub-tenmin itself (main, the whale read still in):
about 61 (2 + 30 + 3.7 + 0.3 + 0.6, and 24 for the live mids), 5%, about 353 (29%) before it. Before that:
Hyperliquid in steady state: about 353 weight a minute per IP from this table (20 + 300 + 7.4 + 0.3 + 0.6, the last for
TAO's funding history since the B5 review of Dec 14, 2026, 28 an hour and 208 a day, 3.5 before it, and 24 for the live
mids since Dec 7, 2026), 29% of the 1,200 limit (kept under 50% because Vercel egress IPs are shared); the BTC
daily candles add about 1 a minute. Peaks: the hourly entries refresh in the same minute after a deploy, about 463
that minute (39%) by the B5 review's request log with the 7 day read in place of the 90 day one (643, 54%, when the 90
day read was hourly); once a day the 90 day read adds about 208 to one minute. The live mids' 24 is per server instance (at most 12 `allMids` a minute each, one
more after a quiet spell, when the entry is old), whatever the number of open tabs. The live endpoint's chain
read adds at most 10 POSTs a minute per instance to Opentensor's public node. Every entry is
checked against 1.8 MB before it is cached (Next refuses Data Cache items over 2 MB). Largest measured in the local
Data Cache on Dec 4, 2026: the TAO daily candles (about 54 KB), the chain snapshot (about 43 KB), the marks entry
(about 19 KB) and the whale positions (about 16 KB since v3; about 34 KB since v5, Dec 14, 2026).

Failure handling (since Dec 7, 2026): a failed refresh keeps the last good entry with its original time, and the panel
keeps showing those numbers in their colours (with the age note once they are clearly old); it never shows a guess. A
cold entry whose read fails, or a read past its render cap, falls back to the last good answer this server instance
has had (`lastGood`); "Unavailable" only when there has never been one. The Bittensor section's TAO/USD price is
Hyperliquid's mark while it is under 3 minutes old, otherwise the chain's own oracle (labelled), otherwise
Hyperliquid's last mark. When the CDN hands a visitor an old copy of the page (after a quiet spell), the browser asks
for a newer one 1.5 s after load and then a few seconds apart until a recent copy arrives; nothing on the page changes
colour meanwhile.

## Files

New:
- `app/(swarm)/layout.tsx`, `app/(swarm)/swarm.css`: the Swarm root layout (clock script, Whop Pixel, analytics, fonts).
- `app/(swarm)/swarm/hub/page.tsx`, `hub.css`, `_components/` (Sidebar, Pulse, Whales, BittensorSection, Screener,
  SaleCta, Footer, Section, Num, PanelShell, FreshStrip, RefreshButton, ShowMore (deleted Dec 4, 2026), HubClient,
  clock).
- `lib/hub/`: `sources.ts` (server only: every fetch and cache), `chain.ts` (Bittensor JSON-RPC reader), and pure
  modules `hyperliquid.ts`, `bittensor.ts`, `screener.ts`, `fng.ts`, `sale.ts`, `pixel.ts`, `links.ts`, `format.ts`,
  `freshness.ts`, `definitions.ts`, `types.ts`.
- `tests/hub-*.test.mjs` and `tests/fixtures/hub/` (trimmed real answers; `bt-rpc.json.gz` is a recorded chain read).
- This file.

Dec 7, 2026: `_components/RefreshButton.tsx` and `_components/charts/useSourceState.ts` are deleted;
`_components/liveStore.ts` is new (the live numbers' store). For the live prices: `app/(swarm)/swarm/api/hub/live/route.ts`,
`lib/hub/sources-live.ts` (server only), `lib/hub/live.ts` (pure: the wire format and every derivation),
`_components/livePoll.ts`, `liveData.ts`, `LiveClock.tsx`, `charts/SumLive.tsx`, `charts/EmissionLive.tsx`;
`readLiveHead` in `bittensorReader.ts`, `parseAllMids` in `hyperliquid.ts`; `tests/hub-live.test.mjs` and the fixture
`hl-allmids-2026-12-07.json.gz` (Hyperliquid's whole `allMids` answer).

Dec 14, 2026: `lib/hub/cycle.ts` (pure: the BTC cycle numbers and month opens), `lib/hub/macro.ts` (pure: the macro
calendar's events and words), `_components/charts/MacroTable.tsx`, `tests/hub-cycle.test.mjs` and
`tests/hub-macro.test.mjs` are new; `StatTiles` gains `short`, `aside` and `cols` (the split tile); `livePrice` in
`lib/hub/live.ts`; `lib/hub/fng.ts` (`BtcDaily.opens`, the short class words) and `sources-sentiment.ts` (v3). D3:
`MOVER_MIN_VOL_USD`, `MOVER_FLOOR`, `MOVER_ROWS`, `moverPool`, `moverLists` and `moverRows` in
`lib/hub/charts/heatmap.ts` (`marketStats` gains the floor and `pool`, `heatLegend` writes "0%"), `MoverList` in
`charts/Heatmap.tsx`, the `.mv` rules in `charts-heatmap.css`, two footer lines in `lib/hub/definitions.ts`,
`tests/hub-heatmap-movers.test.mjs` and the fixture `hl-meta-ctxs-2026-12-14.json.gz` (Hyperliquid's whole
`metaAndAssetCtxs` answer, Dec 14, 2026, 01:12 UTC) are new or changed. D4 and F4: `parseWhales` in
`lib/hub/hyperliquid.ts` (entries and uPnL), `CoinSplit` in `lib/hub/types.ts`, `hub-whales-v5` in `lib/hub/sources.ts`,
`LONG_SHORT_COLS`, `longShortTotals`, `roundSplit`, `entryText`, `pnlParts`, `longShortSource` and the new tiles in
`lib/hub/charts/longShort.ts`, `Tile.cols` and `delta.room` in `lib/hub/charts/tiles.ts`, `_components/Whales.tsx`
(`WhoLine`), `charts/WhaleWords.tsx`, the `.ls-p` rules in `charts-whales.css`, three footer lines in
`lib/hub/definitions.ts`; the tests `hub-loaders`, `hub-hyperliquid`, `hub-whale-longshort` and `hub-shell` (its
source-line guard also reads a line given in parts: at most 3 parts of at most 5 words) and the fixture
`hl-whale-states-2026-12-14.json.gz` (the 150 accounts' `clearinghouseState` answers of Dec 14, 2026, 01:29 UTC,
addresses replaced by placeholders, each position cut to coin, szi, positionValue, entryPx and unrealizedPnl).
Screener (B1, N4, E1): `_components/unitStore.ts` (new: the τ or $ choice, `swarm-hub-unit-v1` in localStorage),
`ScreenerTable.tsx`, `Screener.tsx`, `screenerData.ts`, `SubnetDetail.tsx` (Flow 1D and 7D, τ with $ under);
`lib/hub/subnetFlows.ts` (`FLOW_CHECK_RAO`), `bittensorReader.ts`, `bittensorRecent.ts` (`keepAnchors`),
`bittensorScreener.ts` (`hiddenCols`, `LAPSE_AHEAD_MS`, `MONEY_COLS`, `moneyText`, `colLabel`), `sources-subnets.ts`
(`hub-bt-recent-v3`), `format.ts`; `tests/hub-bt-blank.test.mjs` is new and the fixture `bt-flows-2026-12-04.json.gz`
re-recorded. Emission and units: `layoutEmission`, `emissionLabel`, `emissionTail`, `emissionUnit` in
`lib/hub/charts/emission.ts`, `EmissionUnit` in `charts/EmissionLive.tsx`, `MULTIPLES_UNIT` in
`lib/hub/charts/multiples.ts`. Review fixes (Dec 14): `StatTile.room` and the split tile's `sub` in
`charts/StatTiles.tsx` and `stat-tiles.css`; `MoverList` presence and the tiles' room in `charts/Heatmap.tsx` and
the `.mv` phone rules in `charts-heatmap.css`; `charts/TaoPrice.tsx` (Now's room); `SubnetDetail.tsx` (five split
tiles) with the `.scr-d` and column width rules in `charts-bittensor.css`; the switch in the header in `hub.css`;
`SentimentSection.tsx` (`liveBtcDays` on the server); `sources-sentiment.ts` (month key); `MIN_SIDE_N` and
`roundSplit` in `lib/hub/charts/longShort.ts`; the Flow and Avg entry lines in `lib/hub/definitions.ts`; the tests
`hub-bt-blank`, `hub-heatmap-movers` and `hub-whale-longshort`. TAO DCA (Dec 14): `lib/hub/dca.ts` and `lib/hub/charts/dca.ts`
(pure, both in PURE), `_components/dcaStore.ts` (the choice, `swarm-hub-dca-v1`), `_components/charts/TaoDca.tsx`,
`DcaPanel` in `BittensorSection.tsx`, the step key (`charts/Legend.tsx`, `.lk-step` in `hub.css`), the `.dca-` rules in
`charts-bittensor.css`, three footer lines in `lib/hub/definitions.ts`, `tests/hub-dca.test.mjs`. TAO price averages
and record close, TAO vs BTC, /tao (Dec 14): `highestClose`, `movingAverage`, `closeAverages` and `lastCross` in
`lib/hub/candles.ts`; `AVG_RANGES`, `AVG_LABELS`, `taoAverages`, `recordTile`, `averagesNow` and the average paths in
`lib/hub/charts/taoPrice.ts`; `charts/TaoPrice.tsx` (the fifth tile, the key's row); `lib/hub/charts/taoBtc.ts` (new,
pure, in PURE); `PairNow`, `liveTaoBtc` and `pairRatio` in `lib/hub/live.ts`; `_components/TaoBtcPanel.tsx` and
`_components/charts/TaoBtc.tsx` (new); `TaoBtcPanel` in `BittensorSection.tsx` (its `btc` prop from `page.tsx`); the
`.tao-p` and `.tb-` rules in `charts-bittensor.css`; seven footer lines in `lib/hub/definitions.ts`; the `/tao`
redirect in `next.config.ts`; `tests/hub-bt-taobtc.test.mjs` (new) and the tests `hub-bt-candles`, `hub-live` and
`hub-routing`. B2 review fixes (Dec 14): `AVG_NEW` and `RANGE_WORDS` short labels in `lib/hub/charts/taoPrice.ts`;
`rangePoints`, `taoBtcTable` and `taoBtcAge` in `lib/hub/charts/taoBtc.ts`; `charts/TaoPrice.tsx`, `charts/TaoBtc.tsx`
and `TaoBtcPanel.tsx`; the `.tao-p` and `.tb-p` rules in `charts-bittensor.css`; `sources-sentiment.ts` (day key);
`_components/HashLanding.tsx` (new) and its line in `BittensorSection.tsx`; the tests `hub-bt-taobtc`,
`hub-bt-candles`, `hub-live`, `hub-routing` and `hub-cycle`.

Chain track, B1 (Dec 14, 2026): `lib/hub/staking.ts` and `lib/hub/charts/staking.ts` (pure, both in PURE),
`_components/StakingPanel.tsx`, `_components/charts/StakingRoles.tsx` and `_components/BtJump.tsx` are new;
`readSnapshot` (`PER_SUBNET_MAPS`, `SOFT_ITEMS`) and the new `readRootMetagraph` in `lib/hub/chain.ts`,
`buildStaking` and `buildRegistration` in `lib/hub/bittensor.ts`, the `Bt*` types and `btroot` in `lib/hub/types.ts`,
`hub-bittensor-v3` and `hub-bt-root-v1` (`getRootConcentration`) in `lib/hub/sources.ts`, `btroot` in
`lib/hub/freshness.ts`, `StakingPanel`, `BtJump` and the Deregistration watch's tile and How lines in
`BittensorSection.tsx`, `btroot` passed in `page.tsx`, a block at the end of `charts-bittensor.css` and
`STAKING_DEFINITIONS` (seven footer lines) in `lib/hub/definitions.ts`; the tests `hub-bt-staking`, `hub-bt-root`
and `hub-bt-jump` are new and `hub-bittensor`, `hub-bt-dereg`, `hub-bt-fixtures`, `hub-freshness`, `hub-guards`,
`hub-live` and `hub-loaders` gain B1 checks; the fixtures `bt-snapshot-v3-2026-12-14.json.gz` (the v3 read at block
9,722,076, with the chain's own `get_subnet_emission_weights_v2` answer to check root's share against) and
`bt-root-2026-12-14.json.gz` (the root metagraph's stakes and permits at block 9,722,080, no keys). Its review fixes
(Dec 14, 2026) add `stakingTiles`' tile list, `gateSub`, `blockHours` and `registrationText` to
`lib/hub/charts/staking.ts` (the Deregistration watch's registration text moved there from `BittensorSection.tsx`),
the deep-link landing to `BtJump.tsx`, and tests to `hub-bt-staking`, `hub-bt-dereg` and `hub-bt-jump`.

Chain track, B3 and B6 (Dec 14, 2026): `lib/hub/supply.ts`, `lib/hub/charts/supply.ts` and
`lib/hub/charts/stakeFlow.ts` (pure; `supply.ts` in PURE), `_components/SupplyPanel.tsx`,
`_components/charts/SupplyLive.tsx`, `_components/StakeFlowPanel.tsx` and `_components/charts/StakeFlow.tsx` are new;
`HistoricalBudget` and `historicalBudgetAt` in `lib/hub/chain.ts`, `readNetAt` and `NET_SUBNET_ITEMS` in
`lib/hub/bittensorReader.ts`, the window sums in `lib/hub/subnetFlows.ts` and `bittensorRecent.ts`,
`hub-bt-recent-v4` in `sources-subnets.ts`, `hub-bt-net-day-v1` (`getBtNet`) in `lib/hub/sources.ts`, `btnet` in
`lib/hub/types.ts` and `lib/hub/freshness.ts`, `btnet` passed in `page.tsx`, the two panels' lines and the Supply chip
in `BittensorSection.tsx`, Basket index 30D in `StakingPanel.tsx` and `stakingHow` (`lib/hub/charts/staking.ts`), a
block at the end of `charts-bittensor.css` and `SUPPLY_FLOW_DEFINITIONS` (nine footer lines) in
`lib/hub/definitions.ts`; `tests/hub-bt-supply.test.mjs` is new, `hub-bt-flows`, `hub-bt-blank`, `hub-freshness` and
`hub-guards` gain checks; the fixtures `bt-net-days-2026-12-14.json.gz` (probe P2: the network keys at every 216,000th
block since Sep 17, 2023, the 30D day block, H - 216,000 and the head), `bt-flow-days-2026-12-14.json.gz` (31 day
blocks' per-subnet keys, probe P3) and `bt-net-day-9720000.json.gz` (one recorded `state_queryStorageAt` answer at
block 9,720,000). Fix round (Dec 14, 2026): `FLOW_PAIRS`, `flowBlocks`, `windowBefore`, `latestFlowWindow` and the
pacing (`takeNetRead`) in `lib/hub/supply.ts`; `firstFlowWindow` and the disabled toggle buttons in
`lib/hub/charts/stakeFlow.ts` and `charts/StakeFlow.tsx`; `compactTao` in `lib/hub/charts/supply.ts` and the compact
values in `charts/SupplyLive.tsx`; the B3 and B6 block of `charts-bittensor.css`; the Stake flow footer line in
`SUPPLY_FLOW_DEFINITIONS`; tests in `hub-bt-supply` and `hub-bt-flows`.

Market track, B5 (Dec 14, 2026): `lib/hub/charts/funding.ts` (new, pure, in PURE with the other chart modules),
`_components/TaoPerpPanel.tsx` and `_components/charts/TaoPerp.tsx` (new); `TAO_PERP`, `taoPerpCtx`, `parseFunding`,
`FUNDING_PAGE_ROWS` and the `largest` sums in `parseWhales` in `lib/hub/hyperliquid.ts` (since the B5 review also
`readFundingPages`, `FUNDING_FRESH_MS` and `mergeFunding`); `TaoPerpCtx`, `CoinLargest`,
`FundingRow`, `FundingData` and the `funding` source in `lib/hub/types.ts`; `hub-marks-v4`, `hub-whales-v6` and
`getTaoFunding` (`hub-hl-tao-funding-v1`, and since the B5 review `hub-hl-tao-funding-7d-v1`) in `lib/hub/sources.ts`; `funding` in `lib/hub/freshness.ts`; one line in
`BittensorSection.tsx` (its `perp` prop from `page.tsx`); a `.tp-` block at the end of `charts-bittensor.css`;
`PERP_DEFINITIONS` (six footer lines) in `lib/hub/definitions.ts`; `tests/hub-bt-perp.test.mjs` (new) and the fixture
`hl-tao-funding-2026-12-14.json.gz` (the 90 day `fundingHistory` read in its 5 pages as they came, Dec 14, 2026, 21:13
UTC); the tests `hub-hyperliquid`, `hub-heatmap-market`, `hub-loaders` and `hub-freshness`.

Subnets track, B4 (Dec 15, 2026): `lib/hub/tradeCost.ts` (new, pure, in PURE), `_components/costStore.ts` (the open
row's costs) and `_components/ScreenerHowLive.tsx` (new); `tc` on `ScreenerItem` and the pool fields of its rows in
`lib/hub/bittensorScreener.ts`, and `screenerRow` in `lib/hub/btHistory.ts`; the third column in `SubnetDetail.tsx`;
the open row in `ScreenerTable.tsx`; the Cost line in `Screener.tsx` (`ScreenerHow`); `SUBNET_MOVER_FLOOR`,
`subnetMoverLists` and `subnetMoverRows` (members and live rows on the same floor) in `lib/hub/charts/heatmap.ts`;
`MoverList`'s `floor` and `heads` and the subnet lists, after the open subnet's detail, in `charts/Heatmap.tsx`;
`subnetVolume` in `lib/hub/charts/sumPrices.ts`; the fourth tile and its How line in `charts/SumLive.tsx`; `SumPanel`
(the screener's rows) and `ScreenerHow`'s block in `BittensorSection.tsx`; a B4 block at the end of
`charts-bittensor.css` and of `charts-heatmap.css`; `SUBNET_EXTRA_DEFINITIONS` (three footer lines, each placed
with its panel by `subnetExtra`) in `lib/hub/definitions.ts`; `tests/hub-bt-tradecost.test.mjs` (new) and the fixture
`bt-slip-2026-12-14.json` (6 pools at block 9,721,897 with the chain's own `sim_swap_tao_for_alpha` and
`sim_swap_alpha_for_tao` answers, no keys); the tests `hub-heatmap-movers`, `hub-bt-blank`, `hub-bt-sum` and
`hub-guards`.

Integration fixes (Dec 15, 2026): the root gap rule of `flowWindow` and `FlowDay.rootGap` in `lib/hub/supply.ts`;
the Root gaps line and the gap day's tooltip row in `lib/hub/charts/stakeFlow.ts`; `FundingSeries.at`, the "so far"
rule, `FUNDING_PHONE_TICKS` and `fundingTicks` in `lib/hub/charts/funding.ts` (the read time passed in
`_components/TaoPerpPanel.tsx`); `subCompact` in `lib/hub/charts/supply.ts`, `phoneText` in
`_components/charts/SupplyLive.tsx`, a node `sub` in `_components/charts/StatTiles.tsx` and the Supply comment in
`charts-bittensor.css`; `bittensorDefinitions` in page order with `SUPPLY_DEFINITIONS`, `FLOW_DEFINITIONS` and
`REGISTRATION_DEFINITIONS` in `lib/hub/definitions.ts`; `tests/hub-bt-integration.test.mjs` and the fixture
`bt-flow-90d-root-2026-12-14.json.gz` (new); the tests `hub-bt-supply`, `hub-bt-perp` and `hub-bt-staking`. Fix round:
`FUNDING_PHONE_TICKS` 5 and the open day of `fundingPoints` in `lib/hub/charts/funding.ts`; `subCompact.under` 520 in
`lib/hub/charts/supply.ts` and `charts/SupplyLive.tsx`, the `.bt-v520` rules in `charts-bittensor.css`; the R1 to R5
cases in `tests/hub-bt-integration.test.mjs` (12 tests). Final review fixes (Dec 15, 2026): `perpTiles`,
`fundingAnswer` and `FUNDING_DOWN` in `lib/hub/charts/funding.ts`, `taoBtcDown` in `lib/hub/charts/taoBtc.ts`, the
window's own Net issued and minted TAO in `lib/hub/charts/supply.ts`, `rootPropCell` in `lib/hub/screener.ts`, the
tooltip unit in `lib/hub/charts/sumPrices.ts`, five footer lines in `lib/hub/definitions.ts`; `_components/`
`BittensorSection.tsx`, `TaoBtcPanel.tsx`, `TaoPerpPanel.tsx`, `ScreenerTable.tsx`, `SubnetDetail.tsx`, `Screener.tsx`,
`charts/TaoPerp.tsx`, `charts/TaoBtc.tsx`, `charts/TaoPrice.tsx` and the subnet heatmap's body in `charts/Heatmap.tsx`;
the unavailable, no-JS, `.tb-p` and `.tp-p` rules in `charts-bittensor.css`; `tests/hub-bt-final.test.mjs` (new) and
the tests `hub-bt-perp`, `hub-bt-supply`, `hub-bt-sum`, `hub-bt-blank`, `hub-bt-integration`, `hub-bt-tradecost`,
`hub-bt-jump` and `hub-shell`. Track P (Dec 15, 2026): `lib/hub/taoEarly.ts` and `scripts/build-tao-early.mjs` (new),
`tests/hub-tao-early.test.mjs`. Track S (Dec 15, 2026): `lib/hub/supplySeed.ts` and `scripts/build-supply-seed.mjs`
(new; `supplySeed` in PURE), the seed, line, steps and schedule in `lib/hub/supply.ts`, the τ and $ views in
`lib/hub/charts/supply.ts`, `start` in `lib/hub/viz/model.ts` and `charts/ChartFigure.tsx`, `faint` in
`charts/Legend.tsx` (`.lk-faint` in `hub.css`), `charts/SupplyLive.tsx`, `SupplyPanel.tsx` and its line in
`BittensorSection.tsx`, the `.bt-sup-*` rules in `charts-bittensor.css`, seven footer lines in `lib/hub/definitions.ts`;
the tests `hub-bt-supply`, `hub-bt-integration` and `hub-guards`.

v2 (Dec 2, 2026): `Pulse.tsx`, `FreshStrip.tsx`, `lib/hub/fng.ts` and its test and fixture are deleted. New: the chart
layer `lib/hub/viz/` (`scale.ts`, `marks.ts`, `model.ts`) and `_components/charts/` (`ChartPanel`, `ChartFigure`,
`ChartSvg`, `ChartTip`, `Legend`, `Seg`, `TableView`, `ChartSlot`, `useChartWidth`, `useSourceState`, and one component
per chart), one pure layout per chart in `lib/hub/charts/`, the loaders' transforms `lib/hub/liquidation.ts` (deleted in v3),
`topTraders.ts` (deleted Dec 4, 2026, with `positions.ts`, `sources-traders.ts` and their chart modules), `candles.ts`, `btHistory.ts`, `readAlphaHistory` in `chain.ts`, `viz-tokens.css` (the palette, verbatim)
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

- Unit tests (`npm test`): formatters, age-note thresholds and the refresh plan, sale switch and clock script, Pixel and analytics match the
  pitch, routing table, Hyperliquid parsers on real fixtures, the loaders' transforms on the Dec 2 reads
  (`hub-loaders`), the chart geometry (`hub-viz-geometry`), each chart's layout, the Bittensor decoder on a recorded
  chain read, screener sorting, and guards (no banned sources, no dashes, no dashed lines, no gold in charts, pure
  modules stay pure). Since Dec 14, 2026 also the BTC cycle maths on the real BTC and TAO reads (the month turning at
  00:00 UTC in a UTC+14 process, leap days, the record close without today's open day; `hub-cycle`) and the macro
  calendar (every instant against America/New_York with Intl, all of 2027, the countdown's width, and a check that
  fails once fewer than 2 future FOMC decisions or CPI releases remain; `hub-macro`), and the crypto heatmap's $10M
  volume floor on two real reads where a thin perp tops the unfiltered list (STABLE on Dec 4, TNSR on Dec 14), in both
  size views, the Gainers and Losers lists (each side only, a short side short, ties, the floor exactly), and the lists
  at live mids (numbers move, order fixed, a row that crosses zero leaves; `hub-heatmap-movers`), and the whales'
  size weighted entries and uPnL on the Dec 2 and Dec 14 reads, checked against an independent sum of the raw
  answers, with unreadable fields giving n/a, the four tiles over every coin, the source line, and the plot's four
  columns from 840 px (`hub-loaders`, `hub-whale-longshort`). Also since Dec 14, 2026: `hub-bt-flows` reads the flows from the Dec 4 fixture, re-recorded with
  SubnetTaoFlow, SubnetProtocolFlow and SubnetTAO at the head, the 1D and the 7D block (and checks the integrity rule,
  "new", the retries and the POST count), and `hub-bt-blank` covers 1H and 4H never blank (every row n/a, a kept
  anchor, the look-ahead), the τ or $ switch and its formats. Also Dec 14 (honest labels): `hub-bt-emission` checks the
  bars against the largest subnet, Other as a muted text row with no bar, the "12.35% · 444 τ · $66.1K" labels and the
  unit line, that a live TAO price never moves a bar at any width or price, and that a bar's USD is its table row's;
  `hub-bt-history` checks the multiples' unit against their % ticks; `hub-shell` allows a unit of at most 7 words with
  one comma (what is shown, then its measure), still never a sentence. Review fixes (Dec 14): `hub-heatmap-movers`
  checks that the lists' presence follows the refresh's members, never the live rows, and the Top mover's room;
  `hub-bt-blank` that a subnet's detail has at most five tiles (four split tiles and one flow tile), the screener's 15
  column widths plus Subnet fit its 1,073 px (and that fits the 1,078 px body of a 1,440 px window), no change column is
  under 60 px, and every footer definition is at most 244 characters;
  `hub-whale-longshort` that a side of 1 or 2 positions has no entry or uPnL (n/a) and 3 keep theirs. (Since Dec 15,
  2026, rel7: `hub-whale-longshort` and the whale tests of `hub-loaders` and `hub-hyperliquid` are gone with the Whale
  tracker; `hub-no-whale-tracker` keeps it gone.)
  Also Dec 14: `hub-dca` checks the TAO DCA method on the Dec 2 TAO candles against an independent count (weekly and
  monthly schedules, month-end clamping, a range longer than the history, today's buy at the live price, a missing
  candle, rounding and tiles that add up, empty or invalid amounts), the table, the chart's date labels and the wiring;
  since the review fixes also the 1Y window against TAO price's `sliceRange`, N monthly buys in N months at month ends,
  decimal commas, the bounds before rounding, the Lump sum chip, a past row's Value, a month's Avg price, one
  precision per τ column, the box's width and blur rule, and the phone tile grid.
- `HUB_FAIL=marks,tao,bittensor,bthist,sentiment npx next start` (ignored on Vercel; `whales` left with the Whale
  tracker on Dec 15, 2026, and `btroot` and `btnet` also work) renders the Unavailable states
  (a forced failure skips the last good answer).
- Launch Chrome with `--no-proxy-server` as well as the host mapping below; through this environment's proxy a mapped
  https URL can still reach the live site. Check redirects that leave the host (martinezaccess.com/swarm) with curl.
- Browser checks must block the Whop Pixel: the review scripts use `scratchpad/hub/test/lib.mjs`, which maps
  www.joinswarm.ai to 127.0.0.1:3476 and blocks t.whop.tw. Never open the live joinswarm.ai or whop.com from a test.
- Data checks (v1; v2 extends them per BUILD-SPEC section 10): `scratchpad/hub/b1/compare.mjs` (whales against a direct read; retired with the Whale tracker, Dec 15, 2026) and
  `scratchpad/hub/fixer/compare-bt.mjs` (every Bittensor number against an independent chain read pinned to the page's
  block).
- On production after deploy: `curl -sI https://www.joinswarm.ai/` shows `x-vercel-cache` / `x-nextjs-cache` and
  `s-maxage=600` (60 until Dec 15, 2026); `curl -s -H "RSC: 1" https://www.joinswarm.ai/` answers `text/x-component`;
  the hourly leaderboard download (about 140 MB of memory) fits the function (until Dec 15, 2026: rel7 removed that
  download).

## At launch (Fri Dec 4) and at the end of the Year End Sale (Fri Jan 1, 2027, 12:00 AM ET)

The Whop steps are in `a-core-glow/NOTES.md` ("What Jesus must do") and `LAUNCH-CHECKLIST.md` item 1. Dec 4: admit
all waitlist entries and check for failed cards, turn the waitlist off on the $49.99 plan, check its link logged out;
don't archive it, keep Swarm Monthly hidden. Jan 1: make Swarm Monthly visible, archive the $49.99 plan (not hide it,
and never edit its price), check both links logged out, and add Swarm Monthly to affiliates.

The hub changes only on Jan 1. Pages rendered after that instant drop the sale row by themselves; nothing needs
deploying. At about 12:11 AM ET on Jan 1 (the copy stored before midnight is past its 10 minutes by then; 12:01 AM
until the Dec 15, 2026 change), load the hub twice a minute apart so the cached copy regenerates for readers without
JavaScript.

## Phase 2 (not in v1)

Needs storage (a Vercel cron writing each 5-minute Bittensor snapshot, about 25 KB, to KV, Blob or Postgres):
- net TAO flows per subnet and emission share trends. (Built since without storage, from the archive node: the
  screener's 1D and 1W changes and its Last 7 days line, and on Dec 4, 2026 its Vol 24h from the chain's cumulative
  SubnetVolume counter read at two blocks.)
- time on the deregistration line, speed of the gap closing, slot fill rate and a projected pruning start; new-subnet
  and deregistration events; a history of the halving projection; chain oracle vs Hyperliquid TAO basis.

Needs a WebSocket worker plus a store: largest recent whale fills; a registration and deregistration alert feed.

No storage needed: slippage quotes per subnet (`sim_swap`, a v1.5 candidate); emission gate distance; HIP-3 builder
market totals.

The 500-account liquidation map (BUILD-SPEC 6.1, Open question 1, not built): ranks 151 to 500 read in five slices of
70, one a minute, each under its own rolling cache key, which needs a peek-capable store (an AsyncLocalStorage flag or
Vercel KV / Blob) so that reading the other slices never refetches. v2 shipped the 150-account map; v3 replaced it
with Market sentiment.

Needs a licensed source: liquidations, ETF flows, cross-exchange open interest, coin sentiment, and a spot market heatmap
or coin logos (the Crypto heatmap shows Hyperliquid perps by name only).

Other: one page per subnet; calculators; a members area behind Whop sign-in (`research/gating.md`); a "Free data hub"
link from the pitch page back to the hub.

## Dec 15, 2026: Next out by name, and the hub's own share card

- Deregistration watch's Next out tile (Jesus: "for next out in full you should put the subnets name & its subnet
  number after"): the value is the subnet's name in full, then SN<n> as the muted unit ("Ralph SN40"; BittensorSection
  `NextOut`). A subnet without a chain name is already named SN<n> (lib/hub/bittensor.ts), so it shows its number once.
  A long name wraps at its spaces (or anywhere, for one word wider than the tile) and the number stays on one line
  (`.bt-dereg .dr-next`): checked at 320, 390 and 1440 px with "True Performance Network" and a 34 letter word, no
  overflow. Tests: tests/hub-bt-nextout.test.mjs.
- Share card (Jesus, with a screenshot of X's composer showing the small card with an empty image and the old pitch
  title: "can u fix the little icon that its supposed to pop up with / Swarm Data Hub would be good"). The live page's
  tags were already right (summary_large_image, the hub's title, the image answering 200 to Twitterbot): X had kept the
  card it fetched before Dec 3, when / was the pre-launch pitch. Now / has its own card,
  public/brand/swarm/social/swarm-hub-og-1200x630.png (143 KB, the old one 814 KB), at a new file name so caches fetch it
  fresh: "Swarm Data Hub" in Unbounded 600 96 px, a "Free crypto charts" pill, three mono lines (BTC sentiment and
  heatmap, Hyperliquid whales, TAO and Bittensor subnets), the Hive Core mark on the honeycomb (its core the only gold).
  Source design-lab/landing/hub-og/share-og.html, rendered by its render.mjs in Chrome at 1200x630 (no image model).
  Measured: the copy block's ink centre y 315.0 and the mark's 314.5 on a 630 px card; copy margins 117 and 116 px.
  /join keeps the pitch's card. Tests: tests/hub-og.test.mjs. To make X show it right away, post the link with a
  harmless query (https://www.joinswarm.ai/?hub): X caches a card per URL.

## Dec 15, 2026: the drop says why (integration, hub-v6)

Jesus, looking at the live line: "on the supply and halving chart what's this bump down?", then "if the dip is real I'd
like a small explanation on why it dipped so people can see it quickly". It is real: block 2,848,979 (Apr 29, 2024,
16:08 UTC, the first block of runtime 146) reset TotalIssuance from 7,638,610.898 τ to 6,695,558.493 τ (-943,052.4 τ),
a recount of balances plus stake plus subnet locks (subtensor migration5_total_issuance, PR 254); no TAO moved (track
S's research, re-read by its review).

Merged into hub-v6 after track P (e146dc1) and track S (8429fb3); the only conflict was this file (both sides kept).
Then the drop's words, which the tracks had as "Recount" from 480 px and nothing on phones:
- Every width labels the drop, under its ring on the wash (no halo), the first that fits of "Recount, no TAO burned"
  (one line, from 760 px with the fixture), "Recount" over "no TAO burned" (540 to 759 px), "Recount" over "no burn"
  (under 540 px, and every phone); over the step with a halo only where under does not fit. A place counts only when it
  clears every other label, every threshold line, the Today rule and the line itself (centred over the step at 1344
  and 760 px, the line climbing back after the drop ran through "burned"). `DROP_WORDS` in lib/hub/charts/supply.ts.
- The tooltip of each step leads with why: "supply counted again, no TAO moved" (recounts), "TAO minted into root's
  pool" (Sep 2026), then the block and the runtimes (`STEP_WHY`).
- Tests: the step words per width, and every width from 272 to 1400 px in 8 px steps: the drop is labelled, says no
  burn, overlaps no other label, sits before Today and off every threshold and off the line.
Gates on the merged tree: lint, build (/swarm/hub static, 1m), tsc, 609 of 609 tests.

## Dec 15, 2026: the release check's findings, fixed (hub-v6)

The integration check (workflow wa79fofep, two agents) recomputed every number in the changed panels from the archive,
MEXC and Hyperliquid and found none wrong. It found two phone blockers and a few smaller things in the Supply chart:

- **Root mint tooltip out of reach on phones.** The Sep 15, 2026 step sits 12.7 hours after the 9,072,000 monthly
  point, about 0.05 px on a phone chart, and the pointer picks the nearest x (the monthly point won ties). The other
  steps' tap zones were 1 to 2 px wide. Now a hit can carry `snap` (lib/hub/viz/model.ts): inside that many px of its
  x it wins over every hit without one, the nearest snapping hit first. The steps, Today and the schedule's halvings
  snap 8 px under 480 px and 5 px from there (supplySnap). Tested at 11 widths from 240 to 1,304 px.
- **No words on the drop at a 320 px phone.** The chart is 254 px wide there and "Recount" 8 px right of the ring
  reached the Today rule. The drop's words now search from 8 px right of the ring leftward in 2 px steps to centred
  under it, then over the step; each place must clear every label, threshold line, the line itself and Today. The
  sweep test now starts at 240 px and includes 254. A side effect: from 480 px the two lines read "no TAO burned".
- **The why first.** A step's tooltip name is now its date and reason ("Apr 29, 2024, recount, no TAO moved";
  "Sep 15, 2026, root mint, TAO minted into root's pool"), the block and runtime under it.
- **Contrast.** Under a step the words sit on the 10% wash, where the tick colour reads 4.34:1. They use a new
  `--viz-tick-wash` (#A09C92, 5.44:1 on the wash, 6.88:1 on the panel).
- **Thresholds read alike.** Every threshold takes its short label when any full one would reach Today (at 390 px it
  was "Halving 1 at 10.5M" over a plain "Halving 2").
- **Recount definition.** The Apr 29, 2024 recount summed balances, stake and subnet locks (exact to the rao), so the
  definition says so (237 characters).

Left as they are: the $ view's "Minted" is schedule emission (the How says so); the $ table scrolls sideways inside
its own box on phones (the page never does); at 320 px only, TAO DCA's ALL range is 17 px taller than 1Y because
"$28,739" pushes its chip under it. The range is the reader's own choice, not a live change.

## Dec 15, 2026: the browser re-check of those fixes (hub-v6)

A browser check of d2f9334 at 320, 360, 390, 430, 768, 1,024 and 1,440 px matched pickHit on every tap, hover and
sweep (508 to 1,620 positions a width), the drop's words at 301 widths, the contrast and the thresholds. Fixed after it:

- **The root mint card ran past its panel on phones.** Neither side of the ring has room there and above needs 41 px
  over the plot, so the card went under and its three-line name took it 7 to 8 px past the panel, which clips. The
  reason is now "TAO minted into root's pool" ("Sep 15, 2026, TAO minted into root's pool"), and ChartTip, when
  neither above nor below fits, takes the side that spills less and holds the card inside the plot.
- **Halving 1's ring had no tooltip.** Only the schedule's halvings had hits; a tap on the ring on the history read
  the next monthly point, and at 320 px its left half read the Jul 2025 recount (9.8 px away, snap 8). It now has a
  hit with snap: "Dec 15, 2025, Halving 1", 10,500,000 τ, block 7,103,975, 0.5 τ a block after.
- **The $ view's Today and halvings** snap as in τ (2 px left of Today read the month before).

Known and left: on phones a marked hit's snap covers the monthly points within 8 px of it (17 of 46 at 390 px); the
keyboard, the table and every other point still reach them, and the step or Today a finger lands on there is the
reading it was aiming at. From 760 px the drop reads one line, "Recount, no TAO burned", and two lines only between
about 548 and 732 px viewports (the earlier note's "from 480 px" was the phone chart's 480). At a few widths between
the checked ones (336 to 340, 948, 1,212 px) a τ tile's sub wraps where the $ one does not, so the switch moves the
panel by 16 to 23 px; it depends on the live numbers and predates these changes.

## Dec 15, 2026: sections centered on wide screens

Jesus: "can u make all the sections more centered on the site?" Above 1920 px the main column stopped at 1672 px
(1560 of content) pinned next to the sidebar, and all the extra width piled up on the right. From 1280 px the hub is
now three columns, the sidebar, the main column and an empty spacer at most as wide as the sidebar, capped at 2168 px
and centred (hub.css, `--side` and `--main-max` are the one source for the widths). The main column's width (hubmain)
is the same at every width, so no panel changes size; the guard is tests/hub-center.test.mjs.

Measured on the build (gaps are sidebar's rule to content / content to the right edge; offset is the content's centre
against the screen's):

| Width | Before | After |
| --- | --- | --- |
| 1,920 | 56 / 56, offset +124 | the same (nothing moves up to 2,168) |
| 2,560 | 56 / 696, offset -196 | 56 / 500, offset 0, 196 px of ground left of the sidebar |
| 3,440 | 56 / 1,576, offset -636 | 56 / 940, offset 0, 636 px of ground left of the sidebar |

Up to 2,168 px the page renders exactly as before: to 1,920 the spacer is 0, and from 1,920 to 2,168 it takes exactly
the old right gap (offset +124 shrinking to 0, +60 at 2,048). Above 2,168 the sections move left by half the width
minus 1,084 px and sit exactly on the screen's centre: 36 px at 2,240 (the 24 inch iMac), 116 at 2,400, 196 at 2,560,
292 at 2,752 (3,440 at 125%) and 636 at 3,440. Why this option:

- **D (chosen):** the only one that puts the sections themselves on the screen's centre, with the nav staying 56 px
  from them; no 100vw, so it centres on the visible width with a classic scrollbar too.
- **C (sidebar and content centred as one block, like X):** looks finished but leaves the sections 124 px right of
  centre at every wide width.
- **A (content centred in the area right of the sidebar):** also 124 px right of centre, and the nav drifts 445 px
  (2,560) to 1,085 px (3,840) away from the sections.
- **Current:** the reported problem, 696 px of empty ground on the right at 2,560 and 1,576 at 3,440.

Where nothing changes: every width up to 2,168 px. Measured on the build against the 4abf9e0 rules in the same page
load, the sidebar, the content and all 20 panels are identical at 1,024, 1,279, 1,280, 1,366, 1,440, 1,512, 1,536
(1080p laptops at 125%), 1,728, 1,920 (1080p, or 4K at 200%), 2,048 (1440p at 125%), 2,133 and 2,168, with 0 changed
pixels at 1,440 and 1,920. So on a 1080p monitor, any MacBook or a 1440p screen at 125% the change is none: the
sections stay centred between the sidebar and the right edge (56 px each side), 124 px right of the screen's centre
(108 px from 1,024 to 1,279). Moving them there needs the content narrowed or the sidebar collapsed, which is Jesus's
call: ask for his window width (window.innerWidth) or a screenshot before calling this done. A measured trial, not
built: a fixed spacer as wide as the sidebar centres the sections at every width from 1,280 px but narrows the content
by 248 px (1,560 to 1,312 at 1,920, 1,368 to 1,120 at 1,728, 1,080 to 832 at 1,440), so every panel gets narrower,
and at 1,440 the Fear & Greed tiles wrap to two rows, two half width panels go full width and the page grows 1,337 px.

Also left as they are: if Jesus still sees a panel off centre at laptop widths, it may be the panel's own content (the
US macro table and the heatmaps' Gainers and Losers lists are capped at 640 px and left aligned under full width
charts, `.mac` and `.hm .mv`), a separate decision. The skip link (swarm.css, keyboard only) stays at the screen's top
left corner, on empty ground at wide widths rather than over the logo. The sidebar keeps only its right rule, as X's
nav does. The guard reads only rules whose selector is exactly `.hub` or `.main` and models only (min-width) and
(max-width) media: an override under another selector (`.swarm .hub`, `body > .hub`) or on `.side` or `body` is not
seen, and a harmless `.hub` or `.main` rule under print, reduced motion or range syntax media fails it until the guard
is taught that media.

## Dec 15, 2026: Bittensor announcements from #announce

**What.** A "Bittensor announcements" panel in the Bittensor section, right after TAO price and before TAO DCA, with
"Bittensor Discord, #announce" as its source line. The newest post shows its date and time in UTC, its author when the
post is signed (with a mention, as Release 505 ends "Blue Skies, <@const>", or as plain "@consτ" under a sign-off line,
as the shorting post ends "Best, @consτ [τ, τ]"), its first line that is not a greeting as a bold headline (a first
line over 200 characters gives its first sentence, and the rest of that line opens the text, so nothing is said
twice), then the text clamped to 4 lines on phones and 5 from a 720 px panel, a native "Show all" and "Open in
Discord". Up to 4 earlier posts sit under it as one row each (date, headline) that open in place. Native details only,
so it is the same with JavaScript off and nothing moves after load. The jump bar gets a "News" chip after Price, only
while the panel is on the page; from 369 px down its chips tighten so the five stay on one row at 320 px. A footer line
"Bittensor announcements" is added only with the panel.

**How it reads Discord.** Bittensor's #announce is an announcement channel in their server. A private channel in a
server our bot is in follows it (Discord's Follow), so each announcement arrives there as a
crosspost or as a forward. The loader (lib/hub/sources-discord.ts, server only) reads that channel once per minute
(every 10 minutes since Dec 16, 2026, see the section at the end):
one GET /channels/{id}/messages?limit=50 with `Authorization: Bot <DISCORD_BOT_TOKEN>`, kept in the Data Cache for 60 s
(600 s since Dec 16, 2026; key hub-discord-announce-v1). A signature mention is looked up with GET /users/{id}, kept a day (hub-discord-user-v1),
at most 8 a read. The pure parts (lib/hub/discord.ts and lib/hub/discordText.ts) pick the posts and turn Discord's
markdown into a safe subset of React nodes: paragraphs and line breaks, bold, italic, underline, strike, code,
bullets, headings as bold lines, http(s) links only (new tab, rel "noopener noreferrer nofollow ugc"). User mentions
become "@name" ("@someone" when unknown), role and channel mentions and custom emoji plain text, and dashes follow the
site's rule (between words a comma, between numbers "to"), read across bold, italic and links so words are never glued
together. A web address shown as a link keeps its dash percent-encoded; a masked link whose text reads as an address on
another host shows its real target; bidi override characters are dropped. Nothing is set as HTML.

**What is filtered.** Only a crosspost from Bittensor's #announce (the follow's webhook, flagged as a crosspost, its
reference to that channel in that server) or a forward of a message from that channel is shown. Follow notices,
replies, anything from another channel or server, and anything typed in the private channel never show. Posts are
deduplicated by the original message id, sorted by its time, newest first, 5 at most.

**Failure.** No token: nothing is read and the panel is not rendered (the page is otherwise identical, checked with
the token unset: same panels, same chips, no footer line). A Discord error, a 429, bad JSON or an 8 s timeout: the
cached read keeps its last good entry; with none, no posts and no panel. It never breaks the page or the build.
/swarm/hub stays static ISR (revalidate 60).

**Production needs.** `DISCORD_BOT_TOKEN` in Vercel (Production; Preview too if previews should show it), then a
redeploy. It is a server variable, never a public one; it is not in the client bundle, the RSC payload or any cache
entry (checked). The bot stays in the server that holds the following channel with View Channel and Read Message
History there. The read on Dec 15 returned the full text; if text ever comes back empty, the bot's Message Content
intent in the developer portal is the first thing to check. Local runs in this container: set
`DISCORD_BOT_TOKEN=proxy-injected` and `NODE_USE_ENV_PROXY=1` (Node's fetch ignores the proxy without it, and the
proxy is what puts the real token in).

Tests: tests/hub-discord.test.mjs (selection on the Dec 15 reads and synthetic crossposts, the Release 505 and
shorting views, markdown and link safety, mentions, dashes, every failure path, the token kept server side, the
rendered panel).

**Review fixes (Dec 15, after the first real crosspost at 18:56 UTC).**
- Headline said twice: a first line over 200 characters was cut to its first sentence for the headline but kept whole
  in the text, so the shorting post's preview began with "Shorting is now live on Bittensor mainnet." again. Now the
  cut is made in the line's own markdown (never inside bold, a link, code or a mention, checked by reading both halves
  against the whole line) and the rest of the line opens the text. "e.g.", "vs.", initials and the like do not end a
  sentence. With no sentence end within 200 characters the headline is the first words and "...", and the text goes on
  from "...". Only a line with no clean place to cut at all (one long bold run) stays whole under its first words.
- Keyboard focus in the clamped text: Tab reached links the clamp hid, and Chrome scrolled the clamped box to them,
  which stacked the clamped paragraphs on top of each other until "Show all" was toggled. Now a text that can be
  clamped is rendered twice: the clamped preview, its links clickable but out of the Tab order (tabindex -1), and the
  whole text (.an-full), shown instead of it by "Show all". The clamp uses overflow: clip, so nothing (focus, find in
  page, a screen reader) can scroll it. Without :has() the whole text shows and the button is gone, as before. Checked
  at 390 and 1440, with JavaScript on and off: Tab goes Show all, Open in Discord, Earlier; opened, Tab goes through the
  5 links of the whole text; scrollTop stays 0.
- Dashes at formatting edges: the dash rule ran per text node, so "**Subnet 64**", an em dash, then "Chutes" read
  "Subnet 64Chutes" (and a dash before **bold** the same). It now runs over the whole line or paragraph at once
  (cleanTree in lib/hub/discordText.ts). The figure dash, two- and three-em dashes and the small and vertical dash
  forms are covered too, and a signature's name follows the rule.
- The real crosspost's shape (reference type 0, flags 6) is now a fixture (tests/fixtures/discord/feed-2026-12-15-1907.json,
  the 19:07 read), so dropping the type 0 branch fails a test.
- The footer line now says what changes: "Their words, not Swarm's: the greeting is left out, dashes read as commas or
  "to"." (238 characters).
- Left as is: role and channel mentions the message does not name read "@role" and "#channel" (Bittensor's role and
  channel names are not readable by the bot), and a user the lookup cannot name reads "@someone".

## Dec 15, 2026: TAO perp panel removed

Jesus: "tao perp isn't useful". The TAO perp panel (`#taoperp`, market track B5, Dec 14, 2026) is gone, with
everything only it used. The Price group now ends at TAO vs BTC, and Supply and halving follows it.

**What went**
- `_components/TaoPerpPanel.tsx`, `_components/charts/TaoPerp.tsx` and `lib/hub/charts/funding.ts`; the `perp` prop
  (`PerpSources`) of `BittensorSection.tsx` and `page.tsx`'s `getTaoFunding` read; the `.tp-` block in
  `charts-bittensor.css` (64 lines, used nowhere else).
- The funding read: `getTaoFunding`, `readFunding` and both of its entries in `lib/hub/sources.ts`; `parseFunding`,
  `readFundingPages`, `mergeFunding`, `FUNDING_PAGE_ROWS`, `FUNDING_FRESH_MS`, `TAO_PERP` and `taoPerpCtx` in
  `lib/hub/hyperliquid.ts`; `TaoPerpCtx`, `FundingRow`, `FundingData`, the `funding` source and `MarksData.taoPerp` in
  `lib/hub/types.ts`; `funding` in `lib/hub/freshness.ts`.
- `PERP_DEFINITIONS`, the six footer lines (TAO perp source, Funding, Funding averages, Resting rate, TAO open interest,
  Whales net). The Bittensor footer goes from 54 lines to 48; "TAO issued" now follows "Volatility 30D".
- `tests/hub-bt-perp.test.mjs` and its fixture `hl-tao-funding-2026-12-14.json.gz`; the perp tests in
  `hub-bt-final` (V1, MKT-1) and `hub-bt-integration` (I2, I3, R3, R4, R5), and the perp lines of `hub-hyperliquid`,
  `hub-heatmap-market`, `hub-freshness` and `hub-shell` (its Unavailable line allow list loses `tp-msg`).
- `tests/hub-bt-perp-gone.test.mjs` (new, 7 tests) checks that it stays gone: the files, every name above in `app/`
  and `lib/`, the CSS, the prop, the jump bar, the hub's Hyperliquid request types (`metaAndAssetCtxs`,
  `vaultDetails`, `clearinghouseState`, `candleSnapshot` and `allMids` only, no `fundingHistory`), the freshness
  windows and the footer. 6 of the 7 fail on the tree before this change; the seventh pins TAO DCA's source line,
  "Hyperliquid TAO perp daily closes", which stays.

**The jump bar.** `BtJump.tsx` never had a perp chip; it keeps four (Price, Supply, Staking, Subnets), one row, 44 px
high. Price stays current to the end of TAO vs BTC and Supply takes over when its panel reaches 140 px, as before.

**Updated line.** With the chain and TAO's candles both down, the section's Updated line fell back to the marks' time
(added for the perp panel by the V3 fix). No panel shows the marks then, so that branch went: the line is the chain's
snapshot, else TAO's candles, else none, as before the TAO hub.

**Cache keys.** No longer read: `hub-hl-tao-funding-v1`, `hub-hl-tao-funding-7d-v1` (tag `hub-tao-funding`).
`hub-marks-v4` stays: an entry that still holds `taoPerp` reads the same (nothing reads that field), and a new key
would start cold, with no stale entry to serve if its first read failed. The heatmap's derived hashes are unchanged
(`tests/hub-hyperliquid.test.mjs`).

**Hyperliquid weight** (docs: 1,200 a minute per IP; `fundingHistory` 20 plus 1 per 20 items returned).
- The funding read, measured by running the old `readFundingPages` against the Dec 14 fixture with no network: the 90
  day read was 5 requests (500, 500, 500, 500 and 160 rows), weight 208, once a day; the 7 day read 1 request of 168
  rows, weight 28 (29 if Hyperliquid rounds up), once an hour. 29 requests and 880 weight a day (904 rounded up), 0.61
  a minute.
- Steady state: about 353.3 a minute before, about 352.7 after (20 marks, 300 whales, 7.4 TAO candles, 0.3
  `vaultDetails`, about 1 BTC candles, 24 live mids per instance), 29% of the limit either way.
- Peaks: the deploy minute goes from about 463 (39%, the B5 review's request log) to about 435 (36%); the daily 208
  minute is gone, and so is a failing funding read asked again at each render, up to about 236 a minute.
- Measured after, with a fetch spy in `next build`: 152 Hyperliquid requests, 150 `clearinghouseState`, 1
  `metaAndAssetCtxs`, 1 `candleSnapshot` (1,031 candles), weight 357, no `fundingHistory`. The `next start` runs for the
  browser check (whale read off) sent only `metaAndAssetCtxs` and `candleSnapshot`.

**Left in place, shared or not perp only.** `getWhales` and the whale read, with `largest` (`CoinLargest`,
`WhalesData.largest`) in `parseWhales` and their comments that name the perp guard: the Whale tracker uses the read,
and the hub-nowh branch removes that section; once both land, nothing reads `largest` and the whale read itself
(about 300 a minute) has no consumer. `colPath` in `lib/hub/viz/marks.ts` (no caller left, a tested primitive), the
history comment in `lib/hub/charts/taoBtc.ts` and TAO DCA's source label in `lib/hub/charts/dca.ts`.

**Superseded above, not edited** (this section is appended only): the Hyperliquid row of Sources and licences (its
`fundingHistory` and TAO perp panel parts), the Refresh cadence rows `hub-marks-v4` (`taoPerp`), `hub-whales-v6`
(the guard's largest notional) and both funding rows, the paragraph that starts "The TAO perp panel (Dec 14, 2026,
market track B5) bumps", and the steady state paragraph's 0.6 for TAO's funding history. The dated sections above stay
as history.

**Checked.** Gates with no server running: lint, build (`/swarm/hub` static, revalidate 1m), tsc, 586 of 586 tests. A
`next start` on port 3715 in Chrome at 320, 390, 768, 1,440 and 2,560 px with JavaScript and 390 px without (every
other host aborted, the live endpoint read once and replayed): no `#taoperp` and none of its words in the HTML or the
RSC payload; panels in order TAO price, TAO DCA, TAO vs BTC, Supply and halving, then the rest, 16 px apart; the four
chips on one row, every target present; the current chip switches at each group's 140 px line at every width; a click
on each chip lands its group under the bar; no horizontal scroll. Without JavaScript the Supply chip still lands Supply
under the bar. With the chain and the candles off (`HUB_FAIL=whales,bittensor,tao`) the section has no Updated line
and no $ figure; Stake flow's tiles read n/a in that state, as before this change. A link to `/#taoperp` now opens the
page at its top (no element has that id).

## Dec 15, 2026: Whale tracker removed

Jesus: "take off whale tracker". Branch hub-nowh from 4abf9e0; the TAO perp panel leaves separately (hub-noperp).

What changed:

- **The section.** Whales.tsx, LongShortChart.tsx, WhaleWords.tsx, charts-whales.css and the chart helpers
  lib/hub/charts/longShort.ts and tiles.ts are deleted. The nav and the phone menu read Market sentiment, Bittensor,
  The Attention Cycle (Sidebar SECTIONS), and Sources and method has the same three groups (WHALE_DEFINITIONS is gone).
  Old links to /#whales or /#longshort open at the top of the page.
- **Copy that named it.** The title is "Swarm Data Hub: BTC Sentiment, Crypto Heatmap, Bittensor" (was "...
  Hyperliquid Whales, Bittensor"); the description lists Fear and Greed, the crypto heatmap, the TAO price, subnet
  prices, the screener and heatmap, and The Attention Cycle; the share card's alt text drops whales. The README's
  section list drops the tracker clause. No Swarm page, structured data file or layout promised it.
- **Share card.** The "Hyperliquid whales" line is gone from hub-og/share-og.html; the pill, headline and two lines
  moved 20 px down so the copy block stays centred on the mark as before (mid y 310, the mark 315). Re-rendered with
  hub-og/render.mjs: public/brand/swarm/social/swarm-hub-og-1200x630.png, 1200 by 630, 139,793 bytes.
- **TAO perp definitions** no longer point at the tracker, nor lean on words only its lines defined (review fix: the
  footer's Notional and Source lines left with it). "TAO perp source" ends "whales: the 150 largest accounts active in
  30 days" (244 characters, the limit), and "Whales net" says "none with half of that side's total or more" (236).
- **Comments** in hyperliquid.ts, sources.ts, types.ts, hub.css and charts-bittensor.css that named the tracker.
- **Tests.** hub-whale-longshort.test.mjs left with the chart. hub-no-whale-tracker.test.mjs (7 tests) guards the
  removal: the files, the nav, the page and its definitions, ids and CSS, the metadata and share card, the Swarm
  pages and structured data, and that the page loads nothing it does not use (Follow-up, below). Tests 1 to 5 fail on
  4abf9e0; all pass here. hub-hyperliquid still pins the v6 whale read to bc9a5d7's output; hub-shell, hub-attention
  and hub-freshness (7 hub stylesheets now) follow the three sections. hub-shell's source line test reads every
  one-line .c-src, whatever its classes, as its text or, for {floor} and {dcaSource(r)}, as each value they take
  ("$10M+ vol", "10K τ+ cap" and TAO DCA's two lines): 6 real lines held to 5 words (review fix: the widened pattern
  had read "floor}" and "dcaSource(r)}" as one word each).

Kept because the TAO perp panel reads the same whale read (lib/hub/charts/funding.ts whaleNet: TAO's longUsd,
shortUsd, longN, shortN and accounts, and the largest account per side; TaoPerpPanel: accountsAnswered and asOf):

- sources.ts getWhales, whalesCached, candidatesCached; hyperliquid.ts LEADERBOARD_URL, HLP_VAULT, WHALE_ACCOUNTS,
  ADDRESS, hlpExclusions, monthVolume, pickWhaleCandidates, sideSum, parseWhales, oldestStateTime; types.ts SourceId
  "whales", CoinSplit, WhaleCandidate, WhalesData, CoinLargest; freshness.ts AGE_NOTE_AFTER.whales;
  stats-data.hyperliquid.xyz in DATA_HOSTS (tests/hub-guards); the 7 whale fixtures and the hub-loaders whale tests.
- StatTiles' dot prop and .tile-dot in stat-tiles.css (no caller now) and the viz-tokens long and short colours
  (other charts use them). StatTiles is every panel's, and hub-fng (tiles on the Fear & Greed panel) has not landed.

Still computed and cached though nothing reads them since the tracker left (corrected: the first version of this
note counted them as Whales net's): each side's average entry and uPnL, CoinSplit longEntry, shortEntry, longPnl and
shortPnl, from SideSum's size, cost, pnl, noEntry and noPnl through sideEntry and sidePnl (hyperliquid.ts), and the
hub-loaders asserts on them. They cost no weight, only bytes in the hub-whales-v6 entry; taking them out alone needs a
v7 key and a new pinned hash, so they go with the read.

Follow-up, for the integration once this branch and hub-noperp are both in: delete the whale read and both lists
above, page.tsx's getWhales import, call and maxDuration note on the whale path, hub-hyperliquid's v6 pins, and
hub-bt-perp-gone's `<WhaleSection whales={whales}` assert (noperp's; it fails on the merge too). Nothing does this on
its own: in a scratch merge of the two branches (both readers of `whales` taken out, as each side has it), page.tsx
still calls getWhales() in Promise.all, and lint only warns that `whales` is unused (exit 0). So
hub-no-whale-tracker's last test parses page.tsx with the TypeScript compiler and fails while a name the page
declares goes unused, while a loader's answer is thrown away (a bare call, or a hole in the Promise.all binding; the
screener's preload aside), or while getWhales() is called and no component prop takes `whales`. On that scratch merge
it fails ("page.tsx loads whales (getWhales) at every regeneration and nothing reads it"); here, and on scratch
merges with hub-feed and hub-xch resolved as intended, it passes. The saving once the read goes: 150
clearinghouseState, 300 weight a regeneration (about 25% of the container's 1,200 a minute), and the hourly
candidate list (vaultDetails 20 and the leaderboard file).

Hyperliquid weight. Source: Hyperliquid API docs, Rate limits and user limits (1,200 a minute per IP;
clearinghouseState, allMids, l2Book 2; candleSnapshot 20 plus 1 per 60 items; every other info request 20; the
stats-data leaderboard file is not an info request). Measured with a fetch counter on next start, the page requested
every 61 s on 4abf9e0 and every 75 s on this branch:

- Before: 5 regenerations, each 150 clearinghouseState (300) and 1 metaAndAssetCtxs (20), 320 weight.
- After: 3 regenerations, each the same 320. The hourly candidate list (vaultDetails 20 and the leaderboard file)
  is unchanged.
- Saved on this branch: 0 a minute. The tracker had no read of its own; the 150 account read also feeds Whales net.
  The hub stays about 353 a minute (29% of the container's 1,200), about 463 at its hourly peak.
- With TAO perp gone too and the shared read deleted: about 300 a minute less, the hub about 52 a minute (4.4%),
  about 115 at its peak.
- Page: the rendered HTML is 1,683 KB against 1,730 KB on 4abf9e0 (47 KB less).

Verified: lint, build (/swarm/hub static, revalidate 1m), tsc and npm test (607 of 607). In Chrome against next start
with www.joinswarm.ai mapped to it, at 320, 390, 768, 1,440 and 2,560 px and without JavaScript at 390: three
sections in order with even gaps (40 px on phones, 56 px from 768), no sideways scroll, the nav and menu with three
labels, three method groups, the scrollspy on each section, the phone menu landing on #bittensor, /#whales and
/#longshort at the top, TAO perp's Whales net tile still shown, and the title, description, Open Graph, Twitter and
structured data matching. Console: only the harness's own blocked Whop and Vercel scripts.

A harness slip, fixed: the first run answered /swarm/api/hub/live with Playwright's route.fetch, which runs in Node
outside Chrome's host mapping, so one GET reached the live www.joinswarm.ai/swarm/api/hub/live (19:43:56 UTC, a
Vercel cache miss). No page was loaded there and no Hyperliquid weight was spent from this container. The harness now
lets the first live request through the browser (mapped to localhost), replays that answer, and stops if an answer
carries Vercel headers. Checked without touching any real host: with a made-up name (probe-nowh.invalid) mapped to a
local server in Chrome only, route.fetch failed with "getaddrinfo ENOTFOUND probe-nowh.invalid" (Node's own DNS),
while the same request let through Chrome reached the local server. So any harness that answers a mapped host with
route.fetch reaches the real host; for www.joinswarm.ai that is production.

Merge notes. With the base, each pairing conflicts only in text: hub-noperp in page.tsx, definitions.ts (take
noperp's deletion of PERP_DEFINITIONS) and these notes; hub-feed and hub-xch in page.tsx and these notes; hub-v6's
centring in these notes only. One is semantic: hub-feed's method line has SECTIONS[2] for Bittensor, which here is
The Attention Cycle; Bittensor is SECTIONS[1]. Taken as written it puts Bittensor's lines under The Attention Cycle;
hub-shell's "page and sections" test fails on that (checked on a scratch merge). hub-xch's group uses
EXCHANGES_SECTION.label, not an index.

Review fixes verified: lint, build (/swarm/hub static, revalidate 1m), tsc and npm test (608 of 608). Against the
previous build, every client chunk and stylesheet is byte for byte the same; one server chunk changed, the one with
the two reworded lines. In Chrome against next start (www.joinswarm.ai mapped to it) at 1,440 and 390 px: three
sections, nav, menu and method groups as before, the two lines as above with no Notional line needed, Whales net
still shown, no sideways scroll, no console errors; /swarm/api/hub/live answered by the local server once and
replayed 11 times, no answer from Vercel. One regeneration in the run read 150 clearinghouseState and 1
metaAndAssetCtxs, 320 weight, as before. /#attention at 1,440 still lands 434 px past its head (pre-existing, the
same on 4abf9e0; HashLanding corrects anchors inside #bittensor only); 68 px against a 72 px margin at 390.

## Dec 15, 2026: TAO price made the same as TAO vs BTC

Jesus: "tao price & tao vs btc should be the same" (branch hub-taopx, on 4abf9e0). Each panel keeps its own meaning,
TAO in US dollars and TAO in BTC; what differed between them for no reason now matches.

What changed:

- **ALL from Mar 4, 2023.** TAO price's ALL starts where TAO vs BTC's and TAO DCA's do: MEXC spot TAO/USDT daily
  candles to Feb 18, 2024, Hyperliquid's TAO perp from Feb 19, 2024. The seed `lib/hub/taoEarly.ts` gains
  `EARLY_TAO_OPEN`, `EARLY_TAO_HIGH`, `EARLY_TAO_LOW` and `EARLY_TAO_VOL` from the same MEXC answer
  (`scripts/build-tao-early.mjs`, re-run Dec 15, 19:43 UTC; `EARLY_TAO` and `EARLY_BTC` came back unchanged, byte for
  byte). The server puts the seed's candles in front (`withEarlyCandles` in `lib/hub/candles.ts`, TaoPanel in
  `BittensorSection.tsx`) and the browser gets one series plus `h0`, Hyperliquid's first day; no browser module imports
  the seed (tests/hub-pxhist).
- **Same ranges, same default.** Both panels: 30D, 90D, 1Y and ALL, opening on 1Y. TAO price opened on 90D and TAO vs
  BTC had no 30D. One list and one default (`TAO_RANGES`, `TAO_DEFAULT_RANGE` in `lib/hub/candles.ts`), which TAO vs
  BTC now uses, so they cannot drift apart again. 1Y is TAO DCA's and Bitcoin sentiment's default too.
- **Averages on the same ranges.** TAO price's 50D and 200D and TAO vs BTC's 200D are drawn on 90D, 1Y and ALL. On
  30D neither panel draws its average (line, key, crosshair row, table column, svg summary), as TAO price's lines never
  were: a 200 day line can sit far off a month of days. TAO vs BTC had no 30D before (90D, 1Y and ALL, its 200D drawn
  on each), so its 30D is new. The vs 200D avg tile stays on every range.
- **Same key row.** The key at the left; at the right the source line and the range toggle. The source line uses TAO
  DCA's words: "MEXC spot, then Hyperliquid perp" on ALL, else "Hyperliquid TAO perp daily candles" or "Hyperliquid TAO
  and BTC perps". Under a 600 px panel the toggle sits under the chart on both, as before, and the source line takes
  its own line at the right. The row never changes height with the range: a key that is not drawn keeps its place
  unseen, and `SourceLine.tsx` holds the line as wide as its longer words (both drawn unseen from data attributes, so
  the page's text holds only the selected range's words), so the toggle never moves.
- **Words.** ALL's tiles read "All change" and "All high". The svg answer reads "Up X% since Mar 4, 2023 (MEXC spot);
  highest trade $786.61 on Apr 11, 2024, lowest $29.00 on May 8, 2023 (MEXC)." A seed day's tooltip reads "Feb 18,
  2024, MEXC close (UTC day)" with "volume, MEXC spot". How to read this has "Days: N since Mar 4, 2023", the record
  close "since Mar 4, 2023", and TAO vs BTC's two price lines (Hyperliquid from Feb 19, 2024, MEXC spot to Feb 18,
  2024). The table caption names MEXC spot candles to Feb 18, 2024. The footer's TAO record close and 50D and 200D avg
  name MEXC spot before Feb 19, 2024; TAO/BTC 200D avg names its ranges.
- **Volume.** Seed days show MEXC's own spot volume (each day's candle and volume from one venue). Volume bars are
  counted from the Feb 19, 2024 joint both ways, so no weekly bar mixes MEXC's volume with Hyperliquid's.

Not changed: the tiles of either panel; TAO price's 30D, 90D and 1Y on the same candles (layout, table and words tested
equal); the record close (Hyperliquid's $731.62, Mar 7, 2024; MEXC's best close was $670.10, Feb 15, 2024); the
averages now (the last 200 days are Hyperliquid's). No new data host and no new Hyperliquid read: the same
candleSnapshot, and the seed is committed. TAO vs BTC gets no 50D line or halving line, and there is no single panel
with a USD and BTC switch; both are left for Jesus.

Sources and checks:

- **MEXC** `api/v3/klines` TAOUSDT 1d, fetched Dec 15, 2026: 352 days, every candle whole (high at or over open and
  close, low at or under them), each open the day before's close. Against Gate's TAO_USDT the closes sit a median
  0.23% apart, highs 0.46%, lows 0.52%; the largest gap, highs 30% on Oct 24, 2023, is Gate's own wick to 100 (MEXC 70).
  The seed's lowest trade is $29.00 on May 8, 2023, a MEXC wick (Bitget's low that day was $33.00); its highest is
  $698 on Feb 16, 2024.
- **The page against the raw answers.** On a local `next start` of this build, the ALL table's 1,382 completed rows
  were compared with the raw MEXC klines and a Hyperliquid candleSnapshot of 19:25 UTC: every open, high, low, close,
  volume, 50D and 200D matches, except averages that land exactly on a half cent. ALL has 37 of them, and the shared
  `usdPrice` (`format.ts`) rounds each by its nearest binary value: 18 show a cent lower (50D on Sep 1, 2026 is $205.545
  exactly and shows $205.54; 200D on Sep 24, 2024 is $387.555 and shows $387.55) and 19 a cent higher. The formatter
  was already so for every price on the hub and is not changed here. (An earlier draft of this note said 7.)
- **Browser** at 320, 390, 768, 1,440 and 2,560 px, every range on both panels: panel, key row and plot top identical
  across ranges on each panel; nothing past a panel's edge; no sideways page scroll. Crosshair: Mar 4, 2023 (MEXC);
  Feb 18, 2024 (MEXC, 50D $369.83, 200D $193.32); Feb 19, 2024 (Hyperliquid, $641.11, 50D $377.32, 200D $196.19).
  Without JavaScript at 390 px both panels render 1Y with their source lines. The age note, put in as PanelShell
  renders it, lands in the header on both panels without moving anything on desktop and takes one header line on
  phones on both, as before.
- **Page weight** (corrected in the review fixes below; an earlier draft counted only the seed's props, 11,960 bytes):
  the prerendered page grows from 1,730,005 to 1,836,388 bytes, +106,383 (gzip -9 334,120 to 358,177, +24,057; brotli
  214,501 to 229,420, +14,919). Most of it is the 1Y default, not the seed: TAO price's section grows by 93,374 bytes
  (+18,819 gzipped) because it now opens on 365 days, not 90: its table 20,546 to 81,822 bytes (90 to 365 rows) and its
  chart, drawn by the server at three widths, 49,127 to 80,845 bytes. The seed's candles in the data the browser gets
  add about 12.7 KB (4.6 KB gzipped); TAO vs BTC, which opened on 1Y before, grows 345 bytes.
- **Tests**: tests/hub-tao-same.test.mjs (new, 11 tests on the Dec 2, 2026 fixtures plus the seed, every number by
  hand), tests/hub-tao-early.test.mjs (the four new arrays and MEXC's values), and the ranges, labels and wiring in
  tests/hub-bt-candles, tests/hub-bt-taobtc and tests/hub-pxhist.

### Review fixes, Dec 15, 2026

A review of b1029ad reproduced one major and six minor findings; each was reproduced here before it was fixed or left.

- **The source line's text.** The unseen words sat in the page as text, so a page read without its styles (reader
  view, a text browser, a search snippet) ran them together: "Hyperliquid TAO perp daily candlesMEXC spot, then
  Hyperliquid perp", naming MEXC on 1Y. `SourceLine.tsx` now carries both words in `data-w0` and `data-w1`, drawn unseen
  by the line's `::before` and `::after` in the same grid cell (`.tao-src`), and holds only the selected range's words
  as text. Checked in Chrome: at 15 widths (320, 390, 600 to 720 in steps, 768, 1,440, 2,560) the key row, the source
  line's box, the toggle and the plot sit where the review measured them on b1029ad and do not move across the four
  ranges; the line's text, innerText and accessibility tree hold one range's words; without JavaScript the page's text
  has no run-together words; no sideways scroll, nothing past a panel's edge.
- **TAO vs BTC's svg summary on 30D** named the 200D average, which 30D does not draw. `taoBtcAnswer` adds it only on
  the ranges that draw it (`avgDrawn`); in Chrome at 20:40 UTC 30D read "TAO/BTC the last 30 days: 0.0032293 on Dec 15,
  2026, up 9.2% from 0.0029575 on Nov 16, 2026." and 90D, 1Y and ALL keep "; 200D average 0.0032172". Tested on the Dec
  2 fixtures by hand (tests/hub-bt-taobtc).
- **This note's facts**: the page weight, the half cents and TAO vs BTC's earlier ranges above are corrected. MEXC's
  seed volume runs from 2,311 TAO (Mar 25, 2023) to 74,787 TAO (Nov 18, 2023) a day, median 11,769 (`EARLY_TAO_VOL`).
- **Costs measured, not changed.** At viewports of about 640 to 690 px (panel bodies 604 to 624 px) the key, the source
  line and the toggle do not fit one row, so the source line and toggle take a second one: the key row grows 27.6 px on
  both panels (640 px: 52 to 79.6; 670 to 690 px: 38 to 65.6; 700 px and up: 38, as before). On phones (320 and 390
  px) the source line takes its own row, 23.1 to 23.6 px a panel, so everything under TAO price moves down 46.8 px. At
  768, 1,440 and 2,560 px no other panel moves.
- **Differences left, each with a reason** (open for Jesus if he wants the words the same): the key names each panel's
  lines (TAO price: 50D and 200D; TAO vs BTC: the ratio's line and its 200D) and TAO price's candles need none; today's
  table row says "in progress" on TAO price, an open candle as on Bitcoin sentiment, and "live" on TAO vs BTC, a point
  at the live mids as on TAO DCA; the crosshair says "vs previous close" for a price and "vs previous day" for a ratio
  of two closes; the price scale shows up to 6 labels on TAO price's 340 px price pane and 5 on TAO vs BTC's 284 px
  plot, about 57 px apart on both (TAO price has a volume pane under its prices).
- **Open for Jesus: the 1Y default.** Both panels open on 1Y (TAO DCA's and Bitcoin sentiment's default; TAO vs BTC's
  since it shipped). It costs TAO price the 93 KB above (19 KB gzipped). Opening both on 90D instead would leave TAO
  price near its old size and, by its 150 bytes a table row and its chart lines, take roughly 60 KB (about 13 KB
  gzipped) off TAO vs BTC; an estimate, not built.

Merge notes: `lib/hub/definitions.ts` changes the TAO record close, 50D and 200D avg and TAO/BTC 200D avg lines. hub-v6
(4001436, with hub-feed) inserts `...(opts.announcements ? ANNOUNCE_DEFINITIONS : [])` right after the 50D and 200D avg
line, so `git merge-tree` reports a conflict there: keep this branch's two TAO price lines, then hub-feed's comment and
spread line, and hub-v6's `bittensorDefinitions(opts)` signature. HUB-NOTES conflicts with every sibling branch only
because each appends a section (keep all). `BittensorSection.tsx` and `charts-bittensor.css` merge cleanly with
hub-v6, hub-noperp, hub-nowh and hub-xch; `charts-bittensor.css` changes only the two panels' key row rules.

## Dec 15, 2026: Exchanges I use

Jesus asked for an exchanges section at the bottom of the hub ("copytrade me" on BTCC, no KYC; Kalshi, trade $25 get
$55; Kraken for offramping and his main spot holdings), "not a hard shill", modelled on another site's table (Rank,
Exchange with a small outward arrow, Compliance chips, Exclusive Deal). Branch hub-xch.

What changed:
- **One panel, the hub's last section** (`_components/ExchangesSection.tsx`, `charts-exchanges.css`, the copy and
  links in `lib/hub/exchanges.ts`). Its header is the section's head, as in his model: "Exchanges I use", then "I may
  earn from these links" on its own line, then one table: Exchange (the name is the link, with a small muted arrow),
  Used for, KYC, Offer. Rows in his order: BTCC, "Copy trading", No KYC; Kalshi, "Prediction markets", KYC, "New
  users: trade $25, get $55"; Kraken, "Offramping, main spot holdings", KYC. Empty offer cells stay empty.
- **Left out on purpose:** a rank (nothing ranks them), logos, buttons, red and green chips (teal and coral mean up
  and down, long and short across the hub, so the chips are neutral and the word carries the meaning), "#1 crypto
  exchange in the US" (nothing confirms it), "exclusive", "copy my trades" (his BTCC link opens a sign-up, not a profile
  to copy; see Review fixes), and the "20% bonus up to $30,000" on his BTCC Key page (he did not ask for it, and
  btcc.com could not be checked from here).
- **Links** exactly as he gave them, `target="_blank"`, `rel="sponsored noopener noreferrer"` (Google's label for paid
  and referral links; each referral code is in its URL, so no Referer is needed for the credit). A screen reader hears
  "BTCC (referral link, opens in a new tab)". No `data-join`, so HubClient never adds campaign parameters to them.
- **Disclosure.** The FTC Endorsement Guides (16 CFR 255.0(f), revised 2023) want a material connection clear,
  "difficult to miss" and close to the links; the FTC's FAQ says "affiliate link" may not be understood and a plain
  sentence works. So a first-person line in text colour at 14 px under the title, before the table, never hidden at any
  width, and the table is `aria-describedby` it. "May", because each payout depends on the exchange's own conditions.
- **After The Attention Cycle, before the Join Swarm CTA.** The CTA stays the page's close, right above the footer, so
  its button sits where the gold hand-off was built and checked for. The first version put the section after the CTA,
  and that showed two gold buttons at the page's end on desktop (Review fixes, below). Nothing in the section is a
  `.cta-btn`, `a[data-join]` or gold, and the hand-off code is unchanged.
- **Nav.** Appended to `SECTIONS` (the sidebar, the phone menu, the scrollspy). HubClient's scrollspy gets one rule:
  at the page's end the last section on screen is the current one. Without it the new entry could never be current on
  tall screens: at the page's end the section's top stays at 173 px (1440x900), 241 (768x1024), 353 (1920x1080) and
  713 (2560x1440), below the 140 px line. The price: at 2560x1440's end The Attention Cycle's last panel still fills the
  top of the view while the nav marks Exchanges I use (the usual scrollspy choice at a page's end: the last one).
- **Sources and method** gets a fifth group, "Exchanges I use": Referral links, KYC, Offer (his line, dated, Kalshi's
  terms and US eligibility), BTCC link (it opens his page on Key first, which asks for an email and a birthday). The
  group's title comes from the section's own constant, not an index into `SECTIONS`, so removing the Whale tracker
  (hub-nowh) cannot rename it.
- **Layout.** Under a 600 px panel body each row is a card in the same table (name and chip, the use, the offer), the
  header row visually hidden but kept, with explicit table roles so it stays a table for screen readers; nothing
  scrolls sideways at 320 px. The title has no 44 px icon row here (there are no icons). From a 1,200 px panel body
  (1,920 px screens) the first columns keep fixed widths, so a chip is never a screen away from its name. Kalshi's offer
  takes two lines on 700 px panels (768 and 1,024 px screens) without changing the row's height.
- **Guards.** `tests/hub-guards.test.mjs`: a REFERRAL_HOSTS set (keychain.club, kalshi.com, invite.kraken.com: links,
  never read, named in `lib/hub/exchanges.ts` only) and "exchanges" in PURE. `tests/hub-exchanges.test.mjs` (10 tests)
  pins the rows and links, the copy rules (no row promises copying his trades), the disclosure, the link attributes,
  the colours, the phone layout, the placement (Attention, Exchanges, CTA, then the footer right after the CTA), the
  hand-off, the spy rule and the KYC line (his word for BTCC, no withdrawal claim). No data host, no Hyperliquid
  weight; the page stays static ISR (1m).

Review fixes (review of cf868e1, same day):
- **Two gold buttons at the page's end (blocker).** With the section after the CTA, at the page's end the CTA's button
  sat at the top edge on desktop: window height minus the button's top was 722 at 1,024 and 1,280 px wide and 694 from
  1,366. The hand-off's IntersectionObserver ignores the top 56 px (rootMargin `-56px 0px 0px 0px`, for the phones' top
  bar), so it counted the button as off screen and the sidebar's Join Swarm turned gold beside it. Reproduced on
  cf868e1: 1280x720 (button top -2, `html[data-cta]` out, two gold buttons), 1366x681, and 84 of 102 swept window
  heights from 638 to 722 px at 1,024 to 1,920 px wide, which covers Chrome on a 1366x768 laptop. The earlier line here,
  "one gold button at the page's end at every width", was wrong: that check never used a window in that range. Fixed by
  moving the section before the CTA, with no change to shared code: the gap is 348 to 377 again, as before the section,
  and the re-check saw one gold button at the page's end at all 19 sizes and after a nav click at all 9. Still there,
  and as old as the CTA: desktop windows about 321 to 377 px tall (293 to 348 from 1,366 px wide) show both gold at the
  page's end for the same 56 px reason (seen at 360 to 376 px tall at 1,024 and 1,280). Applying the 56 px only under
  1,024 px, where the top bar shows, would end it; that changes the shared hand-off, so it is proposed, not done.
- **BTCC's "Used for" said "Copy trading, copy my trades"**, next to a link that leads to a Key sign-up (email and
  birthday; the page loads Facebook, X and Clarity tags) and then BTCC's deposit-bonus campaign page (name=JMCRYPTO), not
  to a lead-trader profile; no search result ties JM Crypto to one. Now "Copy trading". For "Copy my trades" Jesus
  sends his BTCC lead-trader profile link; the disclosure would then also need to say he earns a share of what copiers
  make (BTCC's support centre: lead traders get a profit share, typically 10% to 15%).
- **The KYC line stated BTCC's withdrawal limit as fact.** It rested on search excerpts only, and BTCC's own pages
  conflict (its security page: KYC before fiat deposits and withdrawals). Now: "BTCC's No KYC is as Jesus Martinez gave
  it on Dec 15, 2026; BTCC's own terms set when it asks for verification." The chip stays, on his word.
- **Kalshi's offer** now says who it is for: "New users: trade $25, get $55" (Kalshi's sign-up bonuses are for new
  users in both of its programs). Whether kalshi.com/p/jm pays $55 is still his word: Kalshi's terms allow a promo
  code or a referral link, not both, the $55 terms ("25-55") are the promo-code program's, and its referral program
  pays variable amounts (70% of referees get $15).
- **Left as is:** the sidebar at 1024x540 now overflows by 33 px (scrollHeight 573 vs 540; the disclaimer's last line
  shows only when the sidebar is scrolled, and it is also in the footer). With four nav entries, the count once hub-nowh
  drops Whale tracker, it fits exactly as before (measured: 540 vs 540, the disclaimer's bottom at 516).

Sources:
- Jesus's message, Dec 15, 2026: the three links, BTCC for copy trading with no KYC, Kalshi's offer, Kraken's uses.
- Kalshi KYC: help.kalshi.com, "Signing up as an individual" (identity verification under US law and CFTC rules).
  Kalshi's referral FAQ (Oct 8, 2026): offers and amounts vary by offer, the sign-up bonus is for joining through a
  referral; its terms (search excerpts of kalshi.com/tc/55 and /tc/500): US persons, new users, KYC, trade $25 within
  7 days; bonus credit.
- Kraken KYC: support.kraken.com, quick start for US clients (Dec 14, 2026): "create your account and get verified";
  no service in New York or Maine. His invite resolves to Kraken's sign-up with his code filled in and names no bonus,
  so the row shows none.
- BTCC link: a Key Inc. page, "JM Crypto x BTCC", that asks for an email and a birthday, then hands off to a BTCC
  campaign page (name=JMCRYPTO).

Not verified here: kalshi.com/p/jm and btcc.com refuse this container (bot checks). The Kalshi offer rests on Jesus;
it matches Kalshi's "25-55" new-user promo terms and many third-party pages (paid as trading credit). BTCC's no KYC
rests on Jesus; BTCC's academy excerpts say trading needs no KYC, and its pages disagree on withdrawals, so the hub
says nothing about them. Whether BTCC serves US residents conflicts across sources, so nothing claims it.

Checked in the browser after the fixes (next start, www.joinswarm.ai mapped to it, other hosts and Whop blocked, the
live poll read once and replayed): at 320x568, 390x844, 768x1024, 1024x768, 1280x720, 1366x681, 1440x900, 1920x1080 and
2560x1440, the order Attention, Exchanges, CTA, footer; no sideways scroll and no box past the panel; the rows read
back exactly; the three links exact (href, target, rel, name); the disclosure in text colour before the table; no gold
in the section; one gold button at the CTA, at the page's end and after a click on the nav entry (the sidebar, or the
phone menu, which closes), which makes it current; Tab goes BTCC, Kalshi, Kraken, the CTA's Join Swarm, Sources and
method, with a 2 px ring; the Sources and method group is last with its four lines, the KYC line without a withdrawal
claim. Without JavaScript at 390 the section is whole, as cards; in forced colours the chips keep a 1 px border. Gates:
lint, build (/swarm/hub static, 1m), tsc, 620 of 620 tests.

## Dec 15, 2026: release candidate rel7 (perp, whales, TAO price, exchanges)

Branch hub-rel7, from hub-v6 at 4001436 (sections centered, Bittensor announcements). Nothing here is pushed or live;
it waits for Jesus.

**Merges**, each `git merge --no-ff`, in this order, with tsc and the touched files' tests after each:
1. hub-noperp at 18e11b7 (TAO perp panel removed): beaaf8d.
2. hub-nowh at 8170947 (Whale tracker removed): ecdffb2.
3. hub-taopx at 2bedf28 (TAO price made the same as TAO vs BTC): 1ab10ed.
4. hub-xch at b07b0ef (Exchanges I use): 6d37f36.

Then 2de333f (the whale read deleted), 31f9eb2 (the Exchanges wording), d5a1061 (`/#taoperp` opens TAO vs BTC),
1b3981c (dead code) and these notes. The nowh merge alone fails one test, by design: hub-no-whale-tracker's seventh
("page loads whales ... nothing reads it") is the guard that asks for the whale read to go once both branches are in,
and 2de333f makes it pass. Every other commit passes the whole suite.

**Conflicts, and how each was resolved**
- noperp, `BittensorSection.tsx`. The doc comment takes both sides (TAO price, then the Bittensor announcements with
  their own News chip, TAO DCA, TAO vs BTC). The section's Updated line takes noperp's (the chain's snapshot, else TAO's
  candles, no marks fallback). The jump bar keeps hub-v6's announcements chip (`singles`). No TaoPerpPanel; the
  announcements stay right after TAO price.
- noperp, `page.tsx`. The import without getTaoFunding and with getAnnouncements; the announcements read stays and the
  funding read goes; BittensorSection gets no `perp` prop and keeps `announcements`.
- nowh, `page.tsx`. Sources and method's groups are Market sentiment (`SECTIONS[0]`), Bittensor (`SECTIONS[1]`, with
  hub-v6's `bittensorDefinitions({ announcements })`) and The Attention Cycle (`SECTIONS[2]`); the Whale tracker group
  and `<WhaleSection>` go. hub-shell pins the Bittensor group to `SECTIONS[1]` and the sidebar's order, so the index
  cannot drift.
- nowh, `definitions.ts`. PERP_DEFINITIONS deleted (nowh had reworded two of its lines; noperp deletes it).
- nowh, `tests/hub-bt-perp-gone.test.mjs`. No text conflict, a meaning one: it asserted `<WhaleSection whales={whales}`
  on the page. It now asserts that no WhaleSection is rendered.
- taopx, `definitions.ts`. taopx's two TAO price lines (TAO record close; 50D and 200D avg, both naming MEXC spot before
  Feb 19, 2024), then hub-v6's announcements line under its option; hub-v6's `bittensorDefinitions(opts)` signature.
- xch, `page.tsx`. The definitions import without WHALE_DEFINITIONS, plus the exchanges import; the Exchanges I use
  group last, titled from EXCHANGES_SECTION; `<ExchangesSection />` right before the Join Swarm CTA; both
  `charts-exchanges.css` and `announce.css` imported.
- xch, `tests/hub-guards.test.mjs`. PURE keeps hub-v6's "discord" and "discordText" and xch's "exchanges".
- These notes, at every merge: both sides kept, hub-v6's sections first, so they read sections centered,
  announcements, TAO perp removed, Whale tracker removed, TAO price made the same, Exchanges I use, then this one.
- Merged on their own and checked: Sidebar's SECTIONS (Market sentiment, Bittensor, The Attention Cycle, Exchanges I
  use), HubClient's scrollspy rule for the page's end, hub-shell without `tp-msg`, and BittensorSection's TAO price seed
  (`withEarlyCandles`, `h0`).

**The whale read, deleted** (2de333f). With the Whale tracker gone nothing used `getWhales()`. Before deleting, a grep
under app/, lib/ and tests/ for getWhales, whalesCached, candidatesCached, hub-whales-v6, hub-whale-candidates,
parseWhales, pickWhaleCandidates, hlpExclusions, monthVolume, oldestStateTime, sideSum, SideSum, sideEntry, sidePnl,
LEADERBOARD_URL, HLP_VAULT, WHALE_ACCOUNTS, CoinSplit, WhaleCandidate, WhalesData, CoinLargest and stats-data found
page.tsx's call and import, the definitions themselves (sources.ts, hyperliquid.ts, types.ts) and tests only
(hub-loaders, hub-hyperliquid, hub-guards' host list; hub-no-whale-tracker names them in strings).
- `lib/hub/hyperliquid.ts`: LEADERBOARD_URL, HLP_VAULT, WHALE_ACCOUNTS, the address pattern, hlpExclusions,
  monthVolume, pickWhaleCandidates, SideSum, sideSum, sideEntry, sidePnl, dec, parseWhales and oldestStateTime. Kept:
  INFO_URL, parseMarks and parseAllMids, with what they use.
- `lib/hub/sources.ts`: candidatesCached with its leaderboard memo, whalesCached, the whale time budget, whaleList and
  getWhales; HOUR and DAY (only the whale read used them). HUB_FAIL and the README lose `whales`; the 39 MB leaderboard
  file leaves the cache comment; the weight table keeps `hub-marks-v4` and `hub-hl-tao-1d-v1`.
- `lib/hub/types.ts`: CoinSplit, WhaleCandidate, WhalesData and CoinLargest; SourceId loses "whales".
  `lib/hub/freshness.ts`: the whales window (10 min). `page.tsx`: the call; maxDuration stays 60.
- Tests: the whale tests of hub-hyperliquid and hub-loaders; stats-data.hyperliquid.xyz leaves hub-guards' DATA_HOSTS
  (a host may leave, never join); the seven whale fixtures (hl-hlp-exclusions-2026-12-02.json,
  hl-leaderboard-2026-12-02.json.gz, hl-leaderboard.json, hl-states-2026-12-02.json.gz, hl-states.json,
  hl-vault-details.json, hl-whale-states-2026-12-14.json.gz). hub-no-whale-tracker gets an eighth test that keeps it
  gone: those exports, whales in AGE_NOTE_AFTER or SourceId, any code under app/ or lib/ naming the read, its keys, its
  types, clearinghouseState, vaultDetails or stats-data, and the fixtures; the hub's Hyperliquid request types are
  exactly allMids, candleSnapshot and metaAndAssetCtxs. hub-bt-perp-gone's list of request types matches.
- Cache keys no longer read: `hub-whales-v6` and `hub-whale-candidates-v3` (tag `hub-whales`).

**Hyperliquid weight** (its API docs, Rate limits and user limits: 1,200 a minute per IP for the whole container;
clearinghouseState and allMids 2; candleSnapshot 20 plus 1 per 60 candles answered; other info requests 20).
- Before, hub-v6 at 4001436 (the helpers' fetch counter). `next build`: 152 requests, 150 clearinghouseState, 1
  metaAndAssetCtxs and 1 candleSnapshot of 1,031 candles, weight 357. `next start`: each regeneration sent 150
  clearinghouseState and 1 metaAndAssetCtxs, 320 weight, plus the hourly vaultDetails (20) and leaderboard file.
  Steady state about 353 a minute (29%); the minute after a deploy about 435 (36%).
- After, measured on 1b3981c with the same counter (a `fetch` wrapper preloaded into `next build` and `next start`).
  `next build`: 2 requests, 1 metaAndAssetCtxs (20) and 1 candleSnapshot of 1,031 TAO candles (37), weight 57.
  `next start` for 268 s, the page asked for every 30 s on 127.0.0.1 and the live route every 5 s: 4 regenerations,
  each 1 metaAndAssetCtxs (20), and 49 allMids (2 each, the live mids), 178 weight in all, about 40 a minute. No
  clearinghouseState, vaultDetails, leaderboard file or fundingHistory request in either run.
- So: steady state about 52 a minute (20 marks, 7.4 TAO candles, about 1 BTC candles, 24 live mids per instance
  refreshing them), 4.4% of the limit; the minute after a deploy about 140 (20, 37, 59 for BTC's candles, 24), 12%.

**Exchanges wording** (31f9eb2). Jesus, at the release candidate: take off "referral links", "just trust what im
saying", "btcc 20% deposit bonus"; from his first ask, "copytrade me" on BTCC with no KYC and Kalshi's "trade $25 get
$55". So the section's head is its title alone (no line under it, the table not `aria-describedby`), Sources and
method has no Referral links line, and the screen reader note after each name is "(opens in a new tab)". Rows: BTCC,
Copy my trades, No KYC, 20% deposit bonus; Kalshi, Prediction markets, KYC, Trade $25, get $55; Kraken, Offramping,
main spot holdings, KYC, no offer. Sources and method's group is KYC, Offer (both offers as he gave them, dated, with
each exchange's own terms) and BTCC link. The links, `target="_blank"` and `rel="sponsored noopener noreferrer"` are
unchanged. This supersedes the Exchanges I use section's Disclosure bullet, "Copy trading", "New users:" and its
Sources and method list; its notes on the FTC guidance and on BTCC's link (a Key sign-up, not a lead trader profile)
stay as the open questions they were.

**A shared `/#taoperp` link** (d5a1061). HashLanding maps the retired panel's anchor to TAO vs BTC (`MOVED_ANCHORS`,
taoperp to taobtc): with JavaScript the link lands TAO vs BTC under the jump bar and the address becomes `#taobtc`
(`history.replaceState`, which Next's router keeps), so a reload or a copied link lands there too. Without JavaScript
it opens at the top: no element carries `id="taoperp"` (hub-bt-perp-gone forbids one). This supersedes the TAO perp
section's last line ("A link to `/#taoperp` now opens the page at its top").

**Dead code** (1b3981c). colPath in `lib/hub/viz/marks.ts` (only the funding chart drew columns) with its two asserts
in hub-viz-geometry, and `.t-coin` in `hub.css` (only the long vs short chart's coin names) with its name in the SVG
vocabulary comment; a grep of app/ and lib/ found no other reader of either (`.t-coin` is back since the review fixes
below: hub-fng's Perps view draws its coin names with it). Checked and kept: `.m-long`, `.m-short`
and the short hatch (Stake flow), `.k-*` and `.w-*` (Legend, ChartTip and Stake flow build them from keys), `.t-pos`
and `.t-neg` (Stake flow), StatTiles' `dot` prop and `.tile-dot` (hub-fng may use them), placeLabels and stepDecimals
(already unused before these branches). hlInfo's `budget` argument has no caller passing one now, but hub-fng's new
ETH candles read calls `hlInfo(body, undefined, 15_000)`, so it stays until hub-fng is in. This supersedes the TAO perp
section's "colPath ... no caller left, a tested primitive".

**Corrected above.** The TAO perp section's footer count read "51 lines to 45"; it is 54 to 48
(`bittensorDefinitions()` at 4001436 and at 18e11b7; 55 and 49 with the announcements line, as production shows once
DISCORD_BOT_TOKEN is set). Edited in place, the only edit above this section.

**Left for hub-fng** (from 4abf9e0, at e22c58c). It adds perpRates to `hyperliquid.ts` right before hlpExclusions,
and to `sources.ts` the MarksEntry with `perps`, getPerpRates and getMarks through marksEntry, next to the whale list
block deleted here: both files will conflict in text; keep its additions and none of the whale code (the eighth
hub-no-whale-tracker test fails on any of it). Its ETH daily candles (a candleSnapshot from ETH_FROM) add Hyperliquid
weight to count at that merge. These notes conflict as usual: keep both. StatTiles' `dot` and `.tile-dot` wait for it.

**Checked before this commit**, on 1b3981c: tsc 0 errors, 618 of 618 tests, eslint clean on lib/hub, the hub's app
folder and tests; the counted `next build` showed `/swarm/hub` static with revalidate 1m. The gates and the browser
check on this branch's last commit are in the release report.

**Found by the browser check, fixed** (aae4270). The first smoke run on 5585676 saw `/#taoperp` land TAO vs BTC but
the address go back to `#taoperp` about 2.5 s later, at 1,440 and 390, whenever the page served was an old copy
(reproduced with a copy 91 and 101 s old: the hook's replaceState at 0.9 s, then the router's own `/#taoperp` at 2.6
and 2.4 s). HashLanding's effect runs before the app router's (children first), and the router's effect is what hooks
`history.replaceState` into Next's router; so the router never heard of `#taobtc`, and its next update (HubClient's
first refresh of an old copy) wrote its own URL back. The rename now runs a task later, through the hooked
replaceState, and only while the page still lands (so the address never names a panel it did not open). Checked on
aae4270 with a fresh copy and with copies 135 and 100 s old, at 1,440 and 390: TAO vs BTC at its scroll margin (56 and
112 px), the router writes `/#taobtc` itself right after, and every later refresh keeps it. hub-bt-perp-gone pins the
order, the condition and the cancel. This supersedes "the address becomes `#taobtc`" above only in its timing.

hub-fng has since moved to 26eaa4d (its review fixes); what is said above for it still holds there (its ETH candles
still call `hlInfo(body, undefined, 15_000)`, and perpRates still sits right before hlpExclusions).

### Review fixes, rel7 (Dec 15, 2026)

The code and browser reviews of bc33f54 found no blocker, one major and five minors.
- **`.t-coin` is back** in `hub.css` (the rule as it was at 4001436, and its name in the SVG vocabulary comment).
  Reproduced first: `git merge-tree --write-tree HEAD hub-fng` gives a tree where `lib/hub/charts/perps.ts` (the Perps
  view) still draws every coin name with `c: "t-coin"` and no hub stylesheet has a rule for it. hub-fng never touches
  `hub.css`, so that merge would have gone through cleanly with the names unstyled: black, 16 px, on the dark panel.
  hub-viz-geometry now fails when a class named in a `c: "..."` literal under `lib/hub/charts/` or `lib/hub/viz/`
  has no rule in the hub's CSS. With hub-fng's perps.ts copied in, it failed on bc33f54's `hub.css` ("t-coin
  (lib/hub/charts/perps.ts)") and passes with the rule back. No chart on this branch draws `.t-coin` yet.
- **TAO price's Days counts completed days**, as TAO vs BTC's does, so both panels read "Days: 1,382 since Mar 4,
  2023". TAO price had read 1,383, because it counted today's open candle, which its Range line already names ("last
  one open"). hub-tao-same pins the count (1,369 on both panels on the Dec 2 fixture) and the source.
- **Stale reference rows** above, annotated rather than rewritten. Sources and licences: the Hyperliquid row's reads.
  Refresh cadence: the whale and funding rows are struck through, the marks row has no `taoPerp`, and the steady
  state line points to this section's figures. How to run the checks: HUB_FAIL without `whales`, and the whale tests
  and data check marked as gone. README's hub paragraph now names MEXC spot before Feb 19, 2024, The Attention Cycle
  and Exchanges I use.
- **Not changed.** From 1,920 px wide, the one layout shift at load also names `#crypto-heatmap` besides the macro
  table (0.0131 at 1,920 and 0.0178 at 2,560 in the browser review). rel7 touches neither, and the shift stays within
  the base range recorded for `#sentiment-btc`, so it is part of the base. The Bittensor announcements panel and its
  News chip still need one look where DISCORD_BOT_TOKEN is set (a Vercel preview): without the token there is no
  panel to check here.
- **Checked** on the fixed tree, with no server of ours running: lint clean, build with `/swarm/hub` static at 1m,
  tsc 0 errors, 620 of 620 tests. In Chrome against `next start` (at 1,440 and 390 with JS, and at 390 without): both
  panels read "Days: 1,382 since Mar 4, 2023" on 1Y and on ALL. TAO price's Range reads 365 days, then 1,383 days,
  last one open. A `.t-coin` text placed in TAO price's svg computes to rgb(238, 235, 228), 13 px, weight 600, and the
  served CSS carries `.c-svg .t-coin`. Sections, horizontal scroll (0), the console, dashes and banned words are
  unchanged.

## Dec 15, 2026: Fear and Greed panel toggle to key analytics

Jesus: "on fear & greed index part you should have a toggle there to go to some other key analytics, but not have
people have to scroll down to do so". The Fear & Greed panel at the top of the hub now has three tabs under its
header: **Fear & Greed** (first, and the view the server renders), **Perps** and **ETH/BTC**. A tab swaps the panel's
title, source line, tiles, chart, table and How to read this in place. The US macro calendar stays where it was, at
the foot of the panel, now under every view.

How it works:
- Native radios and CSS `:has()`, no client state. Without JavaScript every view is a tap away; a browser without
  `:has()` shows Fear & Greed alone, as before. The page stays static ISR (revalidate 60, no new dynamic API).
- The views share one grid cell and the hidden ones are `visibility: hidden`, so the panel keeps the tallest view's
  height: switching never moves anything below it, and a hidden view takes no pointer, tab stop or screen reader
  time. The tabs are a radio group (arrow keys move between them), 44 px tall, no gold.
- On a 390 px phone the tabs end 292 px from the top of the page, on the first screen, above the chart.
- Five tiles a view, labels and numbers only.

The views and their reads:
- **Perps** (Hyperliquid main perps): Open interest (size x mark, every listed perp), Volume 24H, Avg funding (a
  year, weighted by open interest), BTC funding (ETH under it), Shorts paying (perps with negative funding, of all).
  The chart: funding a year of the 12 largest perps by open interest (10 on phones), longs pay in teal, shorts pay in
  coral, a thin line at the resting rate (0.00125% an hour, +10.95% a year). The table lists every perp. Funding comes
  from the metaAndAssetCtxs answer the hub already reads each minute (hub-marks-v4): **no new Hyperliquid weight**;
  the cached entry grows by about 3.5 KB (179 rates). TAO's perp is left out of the view, totals included (178 of
  the 179 listed perps): the ask said no TAO perp data, Jesus removed the TAO perp panel the same day, and the hub's
  TAO numbers live in the Bittensor section (`PERPS_LEFT_OUT` in lib/hub/charts/perps.ts; one line to undo).
- **ETH/BTC**: the ratio now (24H chip, ETH's USD price under it), its change over 30D and 1Y, vs its 200D average,
  from its 1Y high, and 30D volatility (ETH, with BTC's under it). The chart: daily ratio and 200D average, 3M, 1Y
  and ALL like the Fear & Greed chart, today's point at the live mids. One new read: candleSnapshot ETH 1d from Feb
  26, 2023 (hub-hl-eth-1d-v1, cached an hour, about 23 KB): weight 20 plus 1 per 60 candles, **about 44 an hour,
  under 1 a minute**. BTC's daily closes are the panel's existing read (hub-hl-btc-1d-v3).
- Sources: alternative.me (Fear & Greed), Hyperliquid's info API (marks and funding, ETH and BTC daily candles, live
  mids). Both hosts were already in DATA_HOSTS; no host added.

Left out, and why: BTC dominance and stablecoin supply (no allowed host covers the whole market; alternative.me's
global answer covers 196 coins), ETF flows (no allowed host), market-wide liquidations and open interest history (no
Hyperliquid endpoint for them), a BTC funding history chart (fundingHistory, which hub-noperp's guard bans), trade.xyz
builder perps (a TradFi venue: needs Jesus's OK), whale and TAO perp data (excluded by the ask).

Verified: lint, build (/swarm/hub static, revalidate 1m), tsc and npm test, with 15 new tests in
tests/hub-sentiment-views.test.mjs (the views, the CSS rules for each, funding parsing on a recorded answer, the
perps totals and chart, the ETH/BTC series, stats, chart, table and Unavailable texts). A local production server at
320, 390, 768, 1,440 and 2,560 px, and at 390 px without JavaScript: each tab shows its own view and title, the panel
height is the same in every view at each width, no sideways scroll, no console errors besides the blocked third-party
requests, arrow keys and Tab skip the hidden views, tooltips on both new charts, an open table hides the macro
calendar only in its own view. The panel's numbers against a direct Hyperliquid read the same minute (plain
arithmetic, none of the hub's code; TAO left out of both): open interest $5.74B (direct $5.73B), volume $7.40B
($7.40B), 1.29x, avg funding +8.11% (+8.11%), 54 of 178 negative (54); ETH/BTC 0.03097 (0.03097), 30D +10.3%
(+10.3%), 1Y -9.7% (-9.7%), vs 200D avg +5.41% (+5.41%), 200D avg 0.02938 (0.02938), from the 1Y high -11.9% (0.03514,
Jan 6; the same), volatility 76% ETH and 84% BTC (the same).

Fixed during the check:
- The ETH/BTC tiles were about 60 px too tall. The panel's `.snt .tile-n` (a flex row, for the Now tile) turned a
  live value's invisible room copies into wrapping lines. `.snt .tile-nr` stays one grid cell again.
- Three change columns (30D, 90D, 1Y) overlapped at 390 and 1,440 px ("+10.5%" ran into "-2.2%"). Two columns now
  (30D, 1Y), whole percents from 100%.
- The phone tabs read "F&G" at 390 px. The full labels now fit from a 320 px phone up; "F&G" only under a 270 px body.
- The resting rate line ran through value labels ("+1.61%"). The labels are drawn last, with the charts' surface halo.

Known and left:
- A view shorter than ETH/BTC has empty space under its chart (Fear & Greed 11 to 26 px, Perps 33 to 48 px, from 320
  to 1,440 px): the panel keeps the tallest view's height so switching never moves the page. At 1,440 px ETH/BTC is
  the tallest because its 24H chip sits under the value (the shared tile rule when a value and its chip do not fit
  side by side), and on a 320 px phone "24H" takes its own line inside the chip (the shared Dec 7 rule that keeps a
  live chip's height fixed). Both are stat-tiles.css rules every TAO tile shares, so they stay.
- The marks cache key stays hub-marks-v4 (siblings edit the same file, and hub-rel7 keeps it too: a new key starts
  cold). An entry written before this deploy has no funding, so the build's own copy and at most the first minute's
  page show "Unavailable until the next Hyperliquid read." in the Perps view; the other views are unaffected.
- The Perps view has no age note of its own: the panel's note follows the Fear & Greed reads (3 hours), while the
  Perps numbers are the minute's marks (10 minutes). Only when the marks read fails does the view show an older read
  without a note (its How line keeps the read time). A note per view needs a header design; proposed, not built.
- Page weight: the panel's server HTML is about 4x the Fear & Greed panel alone (the ETH/BTC view's 1Y table and its
  three width variants are most of it). Rendering the hidden views' tables on demand would cut it; not done here.
- The panel's title follows the view (Fear & Greed, Perps, ETH/BTC). A fixed title would also work if Jesus prefers.

Review fixes (the same day, on top of e22c58c):
- The Avg funding and BTC funding tiles never took their colour at real rates: the tone was judged on the hourly
  fraction, which reads 0.00% below 43.8% a year. It is now judged on the rate a year the tile shows
  (`fundingTone`, lib/hub/charts/perps.ts), the same sign rule as the chart's bars: teal when longs pay, coral when
  shorts pay, none at zero. Browser: "+8.23% a year" and "+10.95% a year" teal at 320, 390 and 1,440 px, server HTML
  included.
- The Perps chart's hidden summary said "12 largest" on phones, where it draws 10. ChartFigure now takes a summary
  that depends on the width (a string still works for every other chart), so each drawn svg's summary tells its own
  rows. Browser: "10 largest ... 6 at the resting rate" at 390 and 320 px, "12 largest ... 7" at 1,440; the server's
  324 px variant says 10.
- The ETH/BTC 1Y summary said "down 8.2% from Dec 16, 2025" beside the 1Y tile's -9.7% from the Dec 15 close. The
  chart's ranges now start on the close the tiles count from (today minus 365 or 90 days), so the 1Y chart, its
  summary, the 1Y tile, How's "1Y vs" and the 1Y high window share one day. Browser: "down 9.7% from 0.034298 on Dec
  15, 2025" with the tile at -9.7%.
- Without JavaScript the range buttons (ETH/BTC's and Fear & Greed's) showed all three options and did nothing. As in
  the Bittensor section, only the checked one stays, as the label of the range drawn, and it takes no clicks.
- An old marks entry (written before the funding rates) made the Perps view say "Hyperliquid's perps did not answer"
  when it had. getPerpRates now fails that case as "not-built" and the view says "Unavailable until the next
  Hyperliquid read." Reproduced and re-checked on a local production server with such an entry under a minute old:
  before, the regenerated page said "did not answer"; after, it says "until the next Hyperliquid read", and the next
  regeneration shows the Perps view again.
- Checked again: lint, build (/swarm/hub static, revalidate 1m), tsc, npm test (626 pass; tests/hub-sentiment-views
  gains a tone test and checks for the summaries, the range anchor, the not-built line and the no-JS rule).
- For whoever runs the browser checks: Playwright's route.fetch() runs in Node, not in Chromium, so Chromium's
  host-resolver-rules do not apply to it. Replaying /swarm/api/hub/live that way must name the local server
  (`r.fetch({ url: "http://127.0.0.1:<port>/swarm/api/hub/live", headers: { host: "www.joinswarm.ai" }, maxRedirects:
  0 })`), or the one read goes to the live site.

## Dec 15, 2026: release candidate rel7 plus Fear & Greed tabs

Branch hub-rel7. hub-fng (the Fear & Greed panel's tabs: Fear & Greed, Perps, ETH/BTC; the section above) is merged
into the release candidate. Nothing here is pushed or live; it waits for Jesus. The 10 minute re-save change is not in
this branch (it is being built on main and is ported later): `revalidate = 60` and every cache window are as before.

**Merge.** `git merge --no-ff hub-fng` at 26eaa4d (9bb25cb, e22c58c, 26eaa4d, from 4abf9e0) onto a54d96f: 946c4b8.
Right after it, before these notes: tsc 0 errors, 636 of 636 tests (rel7's 620 and hub-fng's 16 new), eslint clean on
lib/hub, the hub's app folder and tests.

**Conflicts, and how each was resolved**
- `lib/hub/hyperliquid.ts`. rel7 had deleted the whale parsers (hlpExclusions to oldestStateTime) and hub-noperp the
  funding ones (parseFunding, readFundingPages, mergeFunding); hub-fng's side still held both, from 4abf9e0, and added
  `PerpRate` and `perpRates` right before hlpExclusions. Kept `PerpRate` and `perpRates` only, after parseAllMids; no
  whale or funding code came back.
- `lib/hub/sources.ts`. rel7 had deleted the whale list and positions reads (candidatesCached, whalesCached); hub-fng
  added `MarksEntry`, `marksEntry`, `PerpRates` and `getPerpRates` after marksCached, between the same lines. Kept
  hub-fng's block and none of the whale code. hub-fng's separate `import { perpRates, type PerpRate }` joins rel7's
  `./hyperliquid` import (INFO_URL, parseMarks). marksCached already returns `perps` (merged without a conflict), and
  getMarks reads through `marksEntry`, so the marks and the Perps view share one read per render. The marks comment now
  names the Perps view among the entry's readers.
- The weight table in `lib/hub/sources.ts`, rewritten for the merged code: `hub-marks-v4` is 25 KB (on the Dec 14
  fixture 21,858 bytes without the rates and 25,482 with them, 3,624 for 179 rates); the steady state paragraph counts
  the BTC and ETH daily candles (about 59 and 43 an hour), says the Perps view's rates come with the marks, and gives
  about 53 a minute (4.4%) and about 183 the minute after a deploy (20 + 37 + 59 + 43 + 24, 15%). The "Gone" lines
  (funding history, then the whale read) stay. `lib/hub/sources-sentiment.ts`: ETH's weight reads about 43 an hour (44
  if Hyperliquid rounds up), as measured below, and the sentence about BTC's series no longer follows ETH's (its "Its"
  had come to mean ETH).
- These notes: both sides kept, hub-fng's section after rel7's.

**Checked for clashes that merged without a text conflict**
- `.t-coin` (rel7's review fix put it back in hub.css): `lib/hub/charts/perps.ts` draws every coin name with it.
  hub-viz-geometry's class guard passes; in the browser the names compute to the label colour (below).
- Definitions. hub-fng's three lines (Funding, Perps totals, ETH/BTC) are in `SENTIMENT_DEFINITIONS`
  (`lib/hub/fng.ts`), which page.tsx puts in the Market sentiment group (`SECTIONS[0]`): that group goes from 15 lines
  to 18 (6 sentiment, 4 cycle, 3 macro, 5 market). `lib/hub/definitions.ts` is rel7's alone (no PERP or WHALE lines),
  so Bittensor stays 48 lines (49 with the announcements line) and the counts in rel7's notes stand. The Funding line
  that left with PERP_DEFINITIONS was TAO's perp; hub-fng's is every perp's, in Market sentiment only.
- SourceId and AGE_NOTE_AFTER: no new source and no whales. The Perps view settles as `marks` (age note after 10
  min, the panel's own note follows the Fear & Greed reads as hub-fng's notes say), ETH's candles as `sentiment` (3 h).
- HUB_FAIL: the same names as rel7 (`marks,tao,bittensor,bthist,sentiment`); `marks` now also takes the Perps view to
  Unavailable, and `sentiment` the ETH/BTC view.
- Sidebar SECTIONS and the section order (Market sentiment, Bittensor, The Attention Cycle, Exchanges I use, then the
  CTA and the footer), the title, the description, the share card and its image: hub-fng changes none of them.
- The Hyperliquid request types the hub sends stay exactly allMids, candleSnapshot and metaAndAssetCtxs
  (hub-no-whale-tracker's eighth test, hub-bt-perp-gone); no `fundingHistory`, `clearinghouseState` or `vaultDetails`.
  No data host added.
- Tests that count lines, panels or sections (hub-shell, hub-attention, hub-freshness, hub-exchanges,
  hub-no-whale-tracker, hub-bt-perp-gone) pass unchanged.
- README's hub paragraph now names the panel's Perps and ETH/BTC tabs.

**Hyperliquid weight**, measured with the helpers' fetch counter (a `fetch` wrapper preloaded into `next build` and
`next start`; Hyperliquid's docs: candleSnapshot 20 plus 1 per 60 candles answered, allMids 2, other info requests 20).
- `next build` on 946c4b8: 3 requests, metaAndAssetCtxs (20), candleSnapshot TAO 1d of 1,031 candles (37) and
  candleSnapshot ETH 1d of 1,389 candles (43), weight 100. rel7 alone: 57, the first two. Neither build read BTC's
  daily candles: the day's entry was already in the local Data Cache both times (a cold build adds about 59).
- `next start` for 274 s, the page asked for every 34 s on 127.0.0.1 and the live route every 5 s (rel7's driver): 4
  regenerations (the page came back stale at 70, 139, 206 and 274 s), each 1 metaAndAssetCtxs (20, 80 in all), as on
  rel7; the last one also read TAO's daily candles (1,031 candles, 37), its 5 minute entry coming due; 49 allMids (98).
  ETH's hourly entry was not yet due. A regeneration is 20, 57 when TAO's candles are due, as on rel7. (Corrected in
  the review fixes below: this line first said 3 regenerations and no candle read.)
- So the merge adds one read, ETH's daily candles once an hour: about 43 weight an hour, 0.7 a minute. The Perps view
  costs no request (the marks answer already held the rates). Steady state about 53 a minute (4.4% of the container's
  1,200); the minute after a deploy, when every entry is read at once, about 183 (15%).
- Page: the prerendered hub is 1,876,281 bytes; the Fear & Greed panel (from `#sentiment-btc` to `#crypto-heatmap`)
  is 170,589 of them.

**Left open**
- StatTiles' `dot` prop and `.tile-dot` (stat-tiles.css) were kept for hub-fng; it does not use them, so they have no
  caller now. Not removed here.
- hlInfo's `budget` argument: every caller (marks, TAO, BTC and ETH candles, live mids) passes none. It can go with
  the `undefined` at four call sites; not done here.
- hub-fng's own questions for Jesus (its section above): the title following the view or fixed, TAO left out of
  Perps, a fourth view, trade.xyz builder perps, new hosts for dominance or ETF flows. Its known costs stay: empty space
  under the shorter views, no age note of the Perps view's own, the panel's weight.
- The page title and description name neither new tab (BTC Sentiment, Crypto Heatmap, Bittensor); a copy call for
  Jesus.

**Superseded above, edited in place**: Refresh cadence's `hub-marks-v4` row (now names `perps`) and its "Since Dec 15,
2026 (rel7)" line (now points here). hub-fng's "about 44 an hour" reads about 43 here (44 rounded up). The gates and the
browser check on this branch's last commit are in the release report.

### Review fixes, rel7 plus Fear & Greed tabs (Dec 15, 2026)

The code and browser reviews of 77ff1a8 found no blocker, one major and nine minors.
- **Perps table: a perp's name stays whole on phones** (the major). Reproduced first in Chrome against `next start` on
  77ff1a8: at 320, 360, 390 and 412 px with JavaScript, and at 390 without, 85 of the 178 names broke inside the word
  ("HYP" over "E", "NEA" over "R", "PUM" over "P"); none at 768 px and wider. The table view's text cells may break
  anywhere (hub.css `.tv`); the crypto heatmap's, Stake flow's and Emission share's tables keep their names whole with
  a rule of their own, and the Perps table had none. charts-sentiment.css now has `.snt-v[data-v="perps"] .tv tbody th
  { white-space: nowrap; overflow-wrap: normal; }`, pinned by hub-sentiment-views. After: 0 of 178 broken at every
  width, the name column 74 px on phones, the table scrolling inside its own box (424 px of table in a 252 to 344 px
  box) with no sideways page scroll, and the panel as tall as before in every view (836 px at 320, 801 at 360 to 412,
  939 at 768 and 1,024, 864 at 1,440).
- **ETH's hourly read starts with the page's own reads.** It started inside SentimentSection, so only once the page's
  sources were in (5,366 ms after them in the merge's build). A regeneration whose 30-day history took its whole 45 s
  could then pass maxDuration (60 s) when ETH's entry was due (15 s, 30 with yesterday's key). `getEthDaily` is now a
  React `cache` read and page.tsx starts it with `preloadEthDaily()` before it awaits its sources, as it does the
  screener's; SentimentSection awaits the same read. (A bare `void getEthDaily()` fails hub-no-whale-tracker's "a
  loader's answer is thrown away": only `preload*` calls may drop an answer.) Checked with the fetch counter, ETH's
  entry made due by setting its cache file's time back two hours: in `next build` the ETH candles started 11 ms before
  metaAndAssetCtxs, and in a `next start` regeneration 2 ms before it, one ETH read each time. page.tsx's maxDuration
  comment names the read; hub-sentiment-views pins the preload and its place.
- **The `next start` weight line** in the section above said 3 regenerations and no candle read. drive.log and
  hl-start.jsonl show 4 (stale at 70, 139, 206 and 274 s) and TAO's daily candles read with the last (37). Corrected in
  place; the figures that follow from it (20 a regeneration, about 53 a minute) stand.
- **Doc comments**: SourceId (lib/hub/types.ts) names the Perps view under marks and the ETH closes under sentiment;
  parseMarks (lib/hub/hyperliquid.ts) names the Perps view among its readers; the marks comment in lib/hub/sources.ts
  gives the stored entry with the rates (25,755 bytes on Dec 4, 25,482 on Dec 14) for the old 19,315; README's hub
  paragraph says every perp but TAO's and gives the hourly cadence of the Fear & Greed readings and the BTC and ETH
  daily candles.
- **Tests**: hub-heatmap-market pins the entry as marksCached stores it (`{ data, asOf, perps }`, 25,755 bytes on the
  Dec 4 answer, under 50 KB; retitled "about 26 KB"), hub-sentiment-views the same on the Dec 14 answer (21,858 and
  25,482). hub-viz-geometry's class guard now also reads a conditional's branches (`c: v > 0 ? "m-long" : "m-short"`):
  the Perps bars, Stake flow's bars and values and the candle wicks are checked too (53 classes, from 44); with
  `.m-long` taken out of the CSS it fails on perps.ts.
- PerpsView.tsx no longer ends in a blank line (`git diff --check`).

Not changed:
- At 360 px the Fear & Greed "Earlier readings" tile clips "1W ago" to "1W agc" (and "1M ago"). Reproduced, but the
  tile, its rules (stat-tiles.css, shared by every split tile) and the panel's width are as on main since PR 14; not
  from this merge. A fix belongs in a change of its own that checks every split tile.
- For a while after 00:00 UTC the Fear & Greed table and plot mark the closed day "in progress" until alternative.me's
  new reading is read, and TAO vs BTC skips that day for up to 5 minutes: unchanged code, out of scope.
- With a view's table open, switching tabs changes the panel's height by about 20 px (after a click only, not counted
  as layout shift): accepted in the review.
- The ETH/BTC 3M and 1Y lines have one point more than Fear & Greed's (today's live point, as TAO vs BTC): cosmetic.
- Not checkable here: whether a Vercel preview shares production's Data Cache. If it does, production's minutely
  hub-marks-v4 writes (no `perps`) would keep sending a preview's Perps view to "Unavailable until the next Hyperliquid
  read." Worth a look on the preview before Jesus reviews it.

Checked on the fixed tree, with no server of ours running: lint clean, build with `/swarm/hub` static at 1m, tsc 0
errors, 636 of 636 tests. In Chrome against `next start` at 320, 360, 390, 412, 768, 1,024 and 1,440 px with
JavaScript and at 390 without: the Perps figures above, 5 tiles in every view, no view Unavailable, no dashes, no
console errors besides the blocked third-party loads; the live route read once through Chrome and replayed 13 times,
no Vercel header.

## Dec 15, 2026: the hub re-saves every 10 minutes (Vercel ISR writes)

**Why.** Vercel's emails put the team at 100% of the Hobby plan's 200,000 ISR Writes a month (8 KB units): 150,000 at
Dec 14 00:20 UTC, 200,000 at Dec 15 10:18 UTC, about 35,300 units a day. Almost all of it is the hub: with
`revalidate = 60` and a tab open, the browser asked every 75.5 s and each ask started a regeneration that stored about
1.7 MB of HTML and 0.5 MB of RSC (plus the segment files). If Vercel pauses the project, joinswarm.ai, /join and
martinezaccess.com all go down. Jesus approved one change, shipped alone: the hub re-saves every 10 minutes instead of
every minute. Nothing else changes.

**What changed.**
- `app/(swarm)/swarm/hub/page.tsx`: `revalidate` 60 to 600 (`maxDuration` stays 60). The build row reads
  `○ /swarm/hub 10m 1y`; `.next/prerender-manifest.json` has `initialRevalidateSeconds: 600`; the answer carries
  `Cache-Control: s-maxage=600, stale-while-revalidate=31535400`.
- Every Data Cache entry the render reads that was shorter goes to 600 s: `hub-marks-v4` and `hub-whales-v6` (60 s),
  `hub-hl-tao-1d-v1`, `hub-bittensor-v3` (`lib/hub/sources.ts`) and `hub-bt-recent-v4` (`lib/hub/sources-subnets.ts`)
  (300 s). Next 16.2.4 lowers the page's revalidate to the shortest `unstable_cache` entry its render reads
  (`next/dist/server/web/spec-extension/unstable-cache.js`, in a prerender), so the page alone at 600 changes nothing.
  Measured: with the page at 600 and marks and whales at 600 but the three 300 s entries left, the build row read
  `5m` and the manifest 300. A regeneration finds each 600 s entry past its window (it was stored during the last
  render, at least 10 minutes before) and reads it again before rendering, so a copy's numbers are as fresh at render
  as before; there are 10 times fewer copies. Entries at 1 h, 1 day, 2 days or never stay as they are.
- `lib/hub/freshness.ts` (the browser's loop; its code is unchanged): `REFRESH_EVERY_MS` 60,000 to 600,000,
  `OLD_COPY_MS` 60,000 to `REFRESH_EVERY_MS`, `RECENT_COPY_MS` 120,000 to `REFRESH_EVERY_MS` + 60 s (the same 45 s of
  15 s asks after the due one as before). A visible tab asks once its copy is 10 min 15 s old; a STALE answer waits
  10 s and downloads the new copy once; an old copy at load is asked again 1.5 s after load. `STALE_MARGIN_MS`,
  `MIN_GAP_MS`, `FIRST_ASK_MS`, `RETRY_GAPS_MS`, `REGEN_WAIT_MS`, `SAME_COPY_MS`, `CATCH_UP_MS` and
  `MARK_PREFERRED_MS` are unchanged. `HubClient.tsx`: its doc comment only.
- Age notes (`AGE_NOTE_AFTER`): marks and whales 30 min (were 10); every other source unchanged (TAO and the
  Bittensor snapshot 30 min, the hourly sources 3 h, the day blocks 26 h). In normal running a panel's data is at most
  its entry's window (10 min) plus the copy's time on screen (10 min 15 s, plus the 10 s wait and the render), about
  21 min, so no note; 30 min is three missed 10 minute reads, so a real failure (Hyperliquid or the chain down, and the
  live endpoint failing too) still shows "updated N min ago". The live endpoint keeps the marks and the chain current
  in between, so the marks panels rarely reach even that.
- `lib/hub/bittensorScreener.ts`: `LAPSE_AHEAD_MS` 10 to 15 min (a 1H anchor about 65 min old at the snapshot stays
  under the 90 min limit while the copy is on screen, up to the next refresh about 11 min later).
- Copy that stated the cadence, only where it is now wrong: `lib/hub/definitions.ts` (Long vs short, Crypto heatmap
  source, Gainers and Losers, Bittensor source, Stake flow, TAO perp source, Trade cost), `lib/hub/cycle.ts` (BTC now),
  `Screener.tsx` and `charts/Heatmap.tsx` (every 10 min).
- Tests: new `tests/hub-cadence.test.mjs` (page revalidate 600 equals the browser's 10 minutes; every entry in a
  `lib/hub` module other than `sources-live.ts` at 600 s or longer; the live endpoint and its entries unchanged; one
  planned timer and one refresh call; HubClient's loop against a simulated CDN: no ask for 10 minutes, then one every
  10 minutes with one write each, the slow, stuck and old-copy cases bounded). Updated: `hub-freshness`,
  `hub-loaders`, `hub-bt-blank` (the old numbers), `hub-bt-perp` (a comment).

**Bytes per regeneration (measured).** `scripts/sizes.js` over the final build's prerender
(`.next/server/app/swarm/`, 22:02 UTC) and over a regeneration by `next start` (22:22 UTC; within 0.1%):

| object | raw B | gzip 6 | brotli 11 | units raw | units gzip | units brotli |
|---|---:|---:|---:|---:|---:|---:|
| hub.html | 1,716,572 | 330,682 | 210,346 | 210 | 41 | 26 |
| hub.rsc | 488,605 | 138,066 | 101,680 | 60 | 17 | 13 |
| segments/_full.segment.rsc (the same bytes as hub.rsc) | 488,605 | 138,066 | 101,680 | 60 | 17 | 13 |
| segments/(swarm)/swarm/hub/__PAGE__.segment.rsc | 474,014 | 135,671 | 99,934 | 58 | 17 | 13 |
| 6 small segments (_head 3,607, (swarm) 3,398, _index 1,539, _tree 816, swarm 445, hub 445) | 10,250 | 4,274 | 3,591 | 6 | 6 | 6 |
| **HTML + RSC** | **2,205,177** | **468,748** | **312,026** | **270** | **58** | **39** |
| **all 10 objects** | **3,178,046** | **746,759** | **517,231** | **394** | **98** | **71** |

Units are per object, 8 KB rounded up. Vercel's pricing page says ISR writes are compressed but not how, or whether
the segment files count; the Dec 14 and 15 emails fit brotli size counting of HTML and RSC with the hub open around
the clock (35,325 units a day measured; about 34,100 predicted from that week's smaller pages, 29.6 units a
regeneration at brotli size, 1,152 regenerations a day).

**Writes per day, hub open around the clock (one visible tab).** Before: one regeneration every 75.5 s, about 1,144 a
day (at most 1,440). After: one every 615.5 s, about 140 a day (at most 144).

| counting | units per regeneration | before, a day | after, a day | after, 30 days |
|---|---:|---:|---:|---:|
| brotli, HTML + RSC | 39 | 44,600 | 5,500 | 164,300 |
| gzip, HTML + RSC | 58 | 66,400 | 8,100 | 244,300 |
| brotli, all 10 objects | 71 | 81,200 | 10,000 | 299,100 |
| raw, HTML + RSC | 270 | 308,900 | 37,900 | 1,137,200 |

So 10 minutes keeps the hub under 200,000 a month only under the brotli reading, the one the emails fit, with about
18% to spare; under any other reading it needs a longer interval or a smaller page (the measurement notes list the
options). The counter is already at 200,000 for this period: the change slows it, it does not give units back.

**Checked in a browser (next start, Dec 15, 2026, 22:09 to 22:24 UTC, one 1440 px tab, real time).** The copy was
414 s old at load. The tab asked once at 615 s of copy age (HEAD, STALE), the local server stored the new copy 6.6 s
later (every 10 minute entry read in the foreground), the refresh 10 s after the HEAD brought it; the next HEAD came
615 s after that one, the regeneration took 5.9 s, the refresh brought it. 2 regenerations, 2 HEADs and 2 refreshes in
15.5 minutes (about 12 of each at revalidate 60); 164 live answers, prices moving every few seconds; no age note; no
console error.

**Hyperliquid weight, per IP.** Steady state from the page's entries: 20 + 300 + 7.4 + 0.3 + 0.6 = about 328 a minute
(27%) before, 2 + 30 + 3.7 + 0.3 + 0.6 = about 37 (3%) after; the live endpoint's mids add 24 a minute per instance
either way, and the BTC daily candles about 1. Peaks are one regeneration's reads and unchanged: 20 + 300 + 37 = 357
in its minute, about 465 (39%) when the hourly entries are due in it, about 208 more once a day for the 90 day funding.

**What stays live.** `/swarm/api/hub/live` is unchanged: force-dynamic, `s-maxage=5`, `hub-live-mids-v1` (5 s) and
`hub-live-alpha-v1` (12 s) in `lib/hub/sources-live.ts` behind `lib/hub/liveReads.ts`, polled every 5 s by the
visible tab. Prices, 24H changes and colours, TAO Now, TAO vs BTC, the screener and subnet heatmap prices, the Sum of
subnet prices, the BTC cycle tiles and the "Hyperliquid perps" and Bittensor time stamps move every 5 to 12 s as
before. What waits up to 10 minutes instead of 1: sizes and orders (heatmap tiles, Gainers and Losers members,
screener order), volume, open interest, Vol/Cap, Root Prop, funding, the whales' sums, and after 00:00 UTC the new day's
candle and "in progress" rows. Readers without JavaScript see a copy up to about 10 minutes old.

**For later merges.** The Bittensor #announce feed (`lib/hub/sources-discord.ts`, `hub-discord-announce-v1`, read only
when `DISCORD_BOT_TOKEN` is set) is at 60 s on its branch: it must be 600 too, or production re-saves every minute
while a local build without the token still reads `10m`. `tests/hub-cadence.test.mjs` fails on any `lib/hub` entry
under 600 s (it reads numeric literals, so write `600`). Older comments that say "5-minute snapshot" were left as they
were.

**Review fixes (Dec 15, 2026).** Two reviews (code and browser) found no blocker or major. Fixed:
- `lib/hub/definitions.ts`: the Bittensor Source line keeps "through" and says "every 10 min" (241 characters, under
  the 244 limit); the first cut had changed "through" to "via" only to fit, a copy change the cadence did not need.
- `lib/hub/freshness.ts`: the `AGE_NOTE_AFTER` comment said every marks and chain panel is kept current by the live
  endpoint. Six panels pass `liveAge={false}` (Supply and halving, Staking, Emission share, Deregistration watch, Stake
  flow, TAO perp) and age from the server's reads only, about 21 minutes at worst in normal running, under 30. Comment
  only; the thresholds are unchanged.
- `_components/capped.ts`: comment only. A capped read that finishes after the render still refreshes the instance's
  last good answer, but with every entry at 600 s the Data Cache entry it stores is past its window at the next
  regeneration, which reads it again in the foreground (before, 4 of 5 regenerations found it warm).
- `README.md` says the page is at 600 s "to cut Vercel ISR writes" (not "to stay inside"), and the day-keyed BTC
  entry above now reads "within about 10 minutes of 00:00 UTC".

Not changed, and why:
- Whether 10 minutes keeps the team under 200,000 depends on how Vercel counts and on traffic. The live answer's
  312 KB on the wire matches brotli at quality 3 to 4; at that size HTML and RSC are about 53 units a regeneration,
  so with the hub open around the clock (144 a day at most) it is about 229,000 per 30 days, over the cap; at the
  traffic the emails imply (about 111 a day) it is about 176,000. The brotli-11 figure above (164,300) is the
  optimistic reading. Check the Usage dashboard's hourly ISR Writes the day after deploy; 15 minutes is the fallback.
- The capped `hub-bt-recent-v4` read is now in the foreground at every regeneration, so a slow archive read leaves
  1H, 4H, 1D and the 1D and 7D flows on the last good answer (n/a without one) for a whole 10 minute copy, not one
  minute. Reads were 2 to 11 s cold against a budget of about 12 s or more; watch Vercel logs for screener n/a. An
  entry under 600 s would lower the page's revalidate again.
- After each UTC month turn (next: Jan 1, 2027 00:00 UTC) the BTC and TAO "This month" tiles read n/a until a copy
  rendered after midnight arrives: up to about 10.5 minutes now, about 1.25 before. Out of scope here.
- `LAPSE_AHEAD_MS` stays 15 min (20 was suggested): it only matters when the archive anchors are already near 75
  minutes old.
- A browser clock behind the server's can delay the first ask by up to one 10 minute cycle (the client learns the skew
  from its first HEAD); data stays under the 30 minute note and the live prices keep moving.
- `RECENT_COPY_MS` stays 10 min + 60 s: 12 min would cut catch-up asks after 40 s renders, 11 min does better on a
  stuck copy; both are safe, and catch-up asks are HEADs that cause no write.

## Dec 16, 2026: the 10 minute re-save in the release candidate, no cadence on the page

**Why.** The 10 minute change went live alone on Dec 16 (PR 16, main `212c47c`, the same tree as `hub-tenmin`
`3a27842`). The release candidate (`hub-rel7`: TAO price, Exchanges I use, the Fear & Greed tabs, the whale tracker
and TAO perp panel removed, the Bittensor #announce feed) must keep it. Jesus, the same day, on the page saying how
often it re-saves: "dont have every 10 mins on the page", then "unnecessary". So no text on the page states the 10
minute cadence in any form, and no other interval for the page's data takes its place.

**Merge audit.** `325b220` merges `f008a61` (rel7 plus the Fear & Greed tabs) with `3a27842` (tenmin); merge base
`93a6f31` (PR 15). `git merge-tree --write-tree f008a61 3a27842` (tree `383e60e`) conflicts in `README.md`, `page.tsx`,
this file, `definitions.ts`, `freshness.ts`, `sources.ts` and `tests/hub-freshness.test.mjs`, with a modify/delete on
`tests/hub-bt-perp.test.mjs`. The merge commit differs from that tree in those 8 paths only: every other file is git's
own automatic merge. The resolutions keep both sides: README has rel7's paragraph with tenmin's 600; `page.tsx` has
tenmin's 600 comment and rel7's `maxDuration` comment; `definitions.ts` and `freshness.ts` have no whale or funding
entries, marks at 30 minutes; `sources.ts` has no whale or funding code, the Fear & Greed marks shape and the marks at
600 s; `hub-bt-perp.test.mjs` stays deleted (`hub-bt-perp-gone` replaces it). Nothing under `app/`, `lib/` or `tests/`
reads a whale, TAO perp or funding entry. Two things the merge carried in, both fixed in `eb240ef`:
`tests/hub-cadence.test.mjs` (taken whole from tenmin) still pinned `hub-whales-v6`, an entry rel7 removed, and it
failed, as tenmin's "For later merges" said it would, on `lib/hub/sources-discord.ts`'s 60 s entry (644 of 645).

**What changed (`eb240ef`, `c857dde`).**
- `hub-discord-announce-v1` 60 s to 600 s (`lib/hub/sources-discord.ts`, its table comment too). It is read only when
  `DISCORD_BOT_TOKEN` is set, so a local build without the token still reads `10m`, while production with the token
  would have re-saved the page every minute. `hub-discord-user-v1` stays a day (86,400 s, written as a literal now so
  the test reads it). With that, every entry the page's render reads is 600 s or longer (table below).
- `tests/hub-cadence.test.mjs`: the entry test walks `lib/hub` and must find exactly the four modules that define
  entries (`sources.ts`, `sources-subnets.ts`, `sources-sentiment.ts`, `sources-discord.ts`); `unstable_cache` only in
  `lib/hub/cached.ts`; outside `lib/hub` only the logo route's entry (a day); pins `hub-marks-v5`, `hub-hl-tao-1d-v1`,
  `hub-bittensor-v3`, `hub-bt-recent-v4` and the Discord feed at 600 (no `hub-whales-v6`).
- Marks key `hub-marks-v4` to `hub-marks-v5` (`lib/hub/sources.ts`, with every comment and test that named it:
  `hyperliquid.ts`, `types.ts`, `charts/perps.ts`, `hub-heatmap-market`, `hub-hyperliquid`, `hub-sentiment-views`).
- Copy: every place the page stated a cadence (table below), and three tests that pin it.
- Comments that said the page or an entry is read every minute, now wrong: `liveStore.ts`, `TaoDca.tsx`,
  `lib/hub/live.ts`, `charts/heatmap.ts`, `sources-sentiment.ts` (BTC's day entry), `Announcements.tsx`,
  `SentimentSection.tsx`, `PerpsView.tsx`, `discord.ts`, `page.tsx`. Comments keep the numbers; this file does too.

**Cache keys: every entry, its window and whether what it stores changed (main `212c47c` against this branch).** Of
the code that runs inside a cached read, only `lib/hub/hyperliquid.ts`'s `parseMarks` and `MarksData` in
`lib/hub/types.ts` changed: no `taoPerp` (the TAO perp panel went on Dec 15) and a new `perps` (each listed perp's
funding rate, for the Perps view). The candles (`parseCandles`), the chain reads (`chain.ts`, `bittensor*.ts`,
`btHistory.ts`, `subnetFlows.ts`, `sources-subnets.ts`), the day blocks (`netDayOf`), the Fear & Greed and BTC reads
and the live endpoint's are the same as on main; `supply.ts` and `candles.ts` changed only in render-time code.

| Cache key | Cached for | Key |
|---|---|---|
| `hub-marks-v5` | 600 s | bumped from v4: the stored shape changed (above) |
| `hub-hl-tao-1d-v1` | 600 s | same shape (`parseCandles` unchanged; the MEXC seed joins at render) |
| `hub-bittensor-v3` | 600 s | same |
| `hub-bt-recent-v4` | 600 s | same |
| `hub-discord-announce-v1` | 600 s (60 s on rel7) | not on main; rel7's shape |
| `hub-bt-root-v1`, `hub-bt-history-v2`, `hub-bt-identity-v1` | 3,600 s | same |
| `hub-fng-v1`, `hub-hl-btc-1d-v3` | 3,600 s | same |
| `hub-hl-eth-1d-v1` | 3,600 s | not on main (the ETH/BTC tab) |
| `hub-discord-user-v1` | 86,400 s | not on main |
| `hub-bt-anchor-v1` | 2 days | same |
| `hub-bt-day-v1`, `hub-bt-net-day-v1` | never | same |
| `hub-bt-prices-at-v1` (history route), `hub-bt-logo-v1` (logo route, a day) | not read by the page | same |
| `hub-live-mids-v1` (5 s), `hub-live-alpha-v1` (12 s) | the live endpoint only, not the page | same |

Why v5 and not v4: entries are shared across deploys (`lib/hub/cached.ts` pins each function's text to its key), so
a deployment of this branch and main's, both writing v4 every 10 minutes, would read each other's. A v4 entry from
main has no `perps`: this branch's Perps view would read "Unavailable until the next Hyperliquid read." until its own
read replaced it (up to 10 minutes after the deploy; in a preview that shares production's Data Cache, whenever main
wrote last). One from this branch has no `taoPerp`: main's TAO perp panel would lose its funding, premium, oracle
price, base volume and leverage figures (`perpNow` reads them as null). With v5 neither reads the other's. A new key
starts cold: the build's prerender fills it, and if that first read fails the marks' readers fall back to the
instance's last good answer, else read Unavailable until the next regeneration's read.

`AGE_NOTE_AFTER` needs no new source: the Perps view settles as `marks` (30 minutes, three missed 10 minute reads),
the ETH/BTC view as `sentiment` (3 hours), and the Discord panel has no age note. A normal page (data at most about 21
minutes old) shows none.

**Copy: every line that stated a cadence, before and after.** Before is the merge `325b220`; the Discord and Perps
totals lines still said "every minute" and "each minute" there (rel7's, untouched by tenmin).

| Where | Before | After |
|---|---|---|
| `definitions.ts`, Heatmap source | ...volume and open interest every 10 minutes, prices every 5 seconds while the page is open. | ...volume and open interest as of the page's last refresh, prices every 5 seconds while the page is open. |
| `definitions.ts`, Gainers, Losers 24H | ...ordered at each 10 minute refresh, their prices move every 5 seconds in between. | ...ordered at each page refresh, their prices move every 5 seconds in between. |
| `definitions.ts`, Bittensor Source | The Bittensor chain through Opentensor's public node every 10 min; TAO price from Hyperliquid... | The Bittensor chain through Opentensor's public node; TAO price from Hyperliquid... |
| `definitions.ts`, Bittensor announcements | Posts from Bittensor's #announce channel on Discord, read every minute through a private channel that follows it: ... | Posts from Bittensor's #announce channel on Discord, read through a private channel that follows it: ... |
| `definitions.ts`, Stake flow | ...not price. 1D and 7D every 10 minutes; 30D and 90D... | ...not price. 1D and 7D as of the page's last refresh; 30D and 90D... |
| `definitions.ts`, Trade cost | ...from the pool's TAO, alpha and price at the 10 minute snapshot. | ...from the pool's TAO, alpha and price at the chain snapshot. |
| `cycle.ts`, BTC now | Hyperliquid's BTC mid, read every 10 minutes and every few seconds while the page is open. | Hyperliquid's BTC mid, read every few seconds while the page is open. |
| `fng.ts`, Perps totals | Open interest (size x mark) and 24h volume over every listed main market perp but TAO, read each minute. | ...over every listed main market perp but TAO, as of the page's last refresh. |
| `Screener.tsx`, 1H 4H 1D | the price against archive blocks read every 10 min | the price against recent archive blocks |
| `Screener.tsx`, MCap | the price times the alpha supply of the 10 min snapshot | the price times the alpha supply of the chain snapshot |
| `Screener.tsx`, Order | rows and Cap # as of the page's last refresh, about every 10 min | rows and Cap # as of the page's last refresh |
| `charts/Heatmap.tsx`, crypto Gainers | ...ordered at each 10 min refresh, prices live, a row whose change crosses zero leaves until then | ...ordered at each page refresh, prices live, a row whose change crosses zero leaves until the next one |
| `charts/Heatmap.tsx`, crypto Source | Hyperliquid's public API: volume and open interest every 10 min, prices every 5 s, updated (time) | Hyperliquid's public API: volume and open interest as of the page's last refresh, prices every 5 s, updated (time) |
| `charts/Heatmap.tsx`, subnet 1H 1D | against archive blocks read every 10 min | against recent archive blocks |

The true intervals stay: prices every 5 seconds (or "every 5 s", "every few seconds"), the chain's 12 second block,
hourly and daily. The page's title, description and structured data never stated a cadence. Not touched: the Fear &
Greed "over 3 minutes old" oracle rule (a staleness limit, not a cadence) and the age notes ("updated 12 min ago").

Tests (`tests/hub-cadence.test.mjs`): the phrases ("every 10 min", "the 10 min snapshot", "a 10-minute refresh", "read
every minute", "read each minute", "at each minute's refresh", "every 5 minutes", and so on) are caught, and "every 5
seconds", "every 12 seconds", "read hourly", "once a day", "over 3 minutes old", "updated 34 min ago" and "as of the
page's last refresh" are not; every definitions group (the announcements line included), the cycle lines and every
string, template and JSX text in the hub's components, `lib/hub` and the Swarm layout (parsed with the TypeScript
compiler, over 3,000 pieces) and `structured-data.json` state none; and the built page
(`.next/server/app/swarm/hub.html`, `.rsc`, `.meta` and every segment) states none (skipped when there is no build).
Checked by breaking it: "about every 10 min" put back in `Screener.tsx` and "every minute" in `cycle.ts` each fail the
test.

**Measured.** Both on this branch's code (`c857dde`), counted by a fetch counter
preloaded into `next build` and `next start` (Hyperliquid requests only; weights from Hyperliquid's docs: 20 a request,
plus 1 per 60 candles for `candleSnapshot`).
- `next build` (00:45 UTC): `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds: 600`. Hyperliquid: `metaAndAssetCtxs`
  (20) and TAO's daily candles (1,032 candles, 20 + 17.2), **57.2 weight**. BTC's and ETH's daily candles (hourly
  entries) were still in the local Data Cache; a cold build adds them (about 59 and 43 more). Discord was not read (no
  token here).
- One regeneration by `next start` (00:56 UTC, the copy 605 s old): the first answer `STALE`, the new copy on disk
  7.1 s later, the next answer `HIT`. Hyperliquid: the same two reads, **57.2 weight** (the hourly entries were not
  due). At 6 regenerations an hour that is about 343 an hour, plus about 102 when the BTC and ETH entries come due:
  about 7.4 a minute on average and at most about 160 in one minute, against 1,200 a minute for the whole container;
  the live endpoint's mids add 24 a minute per instance as before.

Bytes per regeneration (`tools/sizes.cjs`: gzip at level 6, brotli at quality 11 and 4; units are 8 KB, rounded up per
object). The build's prerender and the regeneration are within 0.1%; the regeneration:

| object | raw B | gzip 6 | brotli 11 | brotli 4 | units raw | units gzip | units brotli 11 | units brotli 4 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| hub.html | 1,880,353 | 380,730 | 236,152 | 325,595 | 230 | 47 | 29 | 40 |
| hub.rsc | 524,036 | 156,980 | 113,000 | 142,253 | 64 | 20 | 14 | 18 |
| segments/_full.segment.rsc (the same bytes as hub.rsc) | 524,036 | 156,980 | 113,000 | 142,253 | 64 | 20 | 14 | 18 |
| segments/(swarm)/swarm/hub/__PAGE__.segment.rsc | 508,842 | 153,321 | 111,639 | 139,760 | 63 | 19 | 14 | 18 |
| 6 small segments (_head 3,535, (swarm) 3,398, _index 1,539, _tree 848, swarm 445, hub 445) | 10,210 | 4,264 | 3,589 | 4,055 | 6 | 6 | 6 | 6 |
| **HTML + RSC** | **2,404,389** | **537,710** | **349,152** | **467,848** | **294** | **67** | **43** | **58** |
| **all 10 objects** | **3,447,477** | **852,275** | **577,380** | **753,916** | **427** | **112** | **77** | **100** |

Against main's Dec 15 measurement (312,026 B brotli 11 HTML + RSC, 39 units) the page is 12% larger at brotli 11
(9% raw), 43 units a regeneration: rel7's content (its new views and section), not this change, whose copy edits
only removed words. Writes with the hub open around the clock in one visible tab (one regeneration every 615.5 s,
about 140 a day):

| counting | units per regeneration | a day | 30 days | 30 days at 144 a day |
|---|---:|---:|---:|---:|
| brotli 11, HTML + RSC | 43 | 6,000 | 181,100 | 185,800 |
| brotli 4, HTML + RSC (the wire size) | 58 | 8,100 | 244,300 | 250,600 |
| gzip, HTML + RSC | 67 | 9,400 | 282,200 | 289,400 |
| brotli 11, all 10 objects | 77 | 10,800 | 324,300 | 332,600 |
| raw, HTML + RSC | 294 | 41,300 | 1,238,100 | 1,270,100 |

So under the brotli 11 reading (the one the Dec 14 and 15 emails fit) the release stays under 200,000 a month with
about 9% to spare, against 18% for main; under the wire-size reading it is over. The Usage dashboard's ISR Writes the
day after the deploy decide it; 15 minutes, or a smaller page, is the fallback.

**Superseded above.** Refresh cadence's marks row now reads `hub-marks-v5` (edited in place); the Discord section's
"once per minute ... 60 s" now notes 600 s since Dec 16. hub-fng's "The marks cache key stays hub-marks-v4" and the
rel7 plus Fear & Greed section's open question on production's minutely v4 writes no longer apply: the key is v5 and
nothing writes it every minute. tenmin's "For later merges" item (the Discord entry at 60 s) is done. The gates and
the browser check on this branch's last commit are in the release report.

### Review fixes, Dec 16, 2026

The code and browser reviews of `f49baa5` found no blocker and no major, and seven minors. A build of HEAD with a dummy
`DISCORD_BOT_TOKEN` read `10m` (600 s), and with the announce entry put back at 60 s it read `1m`: the 600 s entry is
what keeps production at 10 minutes. Fixed:
- **The cadence test catches the false minute cadences earlier copies had.** Reproduced first: the patterns missed
  "about a minute" (rel7's Screener Order line), "at the 5 minute snapshot" (main's Trade cost line), "the 5-minute chain
  snapshot", "at the minute's marks read" and "every couple of minutes". `tests/hub-cadence.test.mjs` now also catches
  "about, roughly or around a minute", "every couple of, other or several minutes", a number of minutes before
  snapshot, read, refresh, update or re-save (one word may sit between), and "the minute's" refresh, read, marks, mid
  or snapshot; the true lines still pass ("over 3 minutes old", "updated 34 min ago", "average minute audience", "every
  few seconds", "every 5 s", "five months"), and so does every string in the hub's code and the built page. Checked by
  breaking it: "about a minute" put in the BTC now line fails the test.
- **BTC now says where the number comes from without JavaScript too** (`lib/hub/cycle.ts`). Before: "Hyperliquid's BTC
  mid, read every few seconds while the page is open." Without JavaScript the tile is the server's mid from the page's
  last refresh and never moves. After: "Hyperliquid's BTC mid as of the page's last refresh, and every few seconds while
  the page is open." No interval for the page's data.
- **The crypto heatmap's Source time is the prices' time** (`charts/Heatmap.tsx`). Before: "...prices every 5 s,
  updated (time)", which read as the time of the volume and open interest while it follows the live prices. After:
  "...prices every 5 s, last at (time)". Without JavaScript it is the copy's own time (the same as the volume's).
- **Comments.** `MarketHeatmap.tsx` said the marks were `hub-marks-v3` "read every minute"; now `hub-marks-v5`, read
  every 10 minutes since Dec 15. `page.tsx`, `bittensor.ts`, `market.ts` and `TaoPrice.tsx` named `hub-marks-v3`; now
  `hub-marks-v5`.

Not changed here: the older "5-minute snapshot" comments (about 20, none reach the page, left by tenmin on purpose);
the pushed `hub-v6` branch's preview still at `revalidate = 60` (outside this release; don't open that preview, and ask
Jesus before deleting the branch); Stake flow's 1D and 7D dropped for every subnet when one subnet's pool check misses
(SN28 in every regeneration of the review; `subnetFlows.ts` is unchanged from main); and the subnet heatmap legend's
and SN139's "n/a" (the same lines on main). Gates on the fix commit: lint, build (`○ /swarm/hub 10m 1y`,
`initialRevalidateSeconds` 600), `tsc --noEmit`, `npm test` 648 of 648. Chrome against `next start`, at 1440 and 390
with JavaScript and 390 without: both new lines shown; the heatmap's "last at" moved with the live prices (01:41 to
01:42) and read the copy's own minute without JavaScript; the widened patterns found nothing in the visible text with
every details open, the attributes, title, description, JSON-LD or the HTML; no overflow, no dashes, no console errors.

## Dec 16, 2026: Subnet shorts

**Asked.** Jesus, Dec 16: "see if it can find shorting on Bittensor & the current active trades for shorting? It's an
update for today". Shorting is live on Bittensor mainnet (subtensor spec 507, the Lending pallet). The hub now has a
"Subnet shorts" panel (`id="shorts"`) in the Bittensor section, after Stake flow and before Sum of subnet prices, with
every open short read from the chain. It is built from the verified plan (`shorts/verify/PLAN.md` in the session's
scratchpad); the deviations are listed below.

**Sources.** Only the chain, read through the hub's existing Opentensor hosts (`entrypoint-finney`, falling back to
`lite`); `DATA_HOSTS` is unchanged.
- Storage, at the finalized head: `Lending.Positions` (a double map, netuid then the holder's coldkey; one entry per
  open short), `IsShortingEnabled`, `ShortFunding`, `ShortParamsStore` (cover, max share of a pool, duration),
  `LendingParamsStore` (minimum size, base rate, rate cap, charge window), and per shorted subnet
  `ShortCapPrincipalTotal`, `ShortLiftTotal` and `ShortClosedCountedThisBlock`.
- Runtime calls (`state_call`, `LendingRuntimeApi`): `market_v2` per shorted subnet (pool TAO, price, base rate),
  `position` per short (value now, rate, end window) and `quote_close_short` per short (the chain's own close quote,
  which gives P&L if closed).
- Subnet names come from the existing chain snapshot (`hub-bittensor-v3`); the read itself does not fetch names.
- The live parameters on Dec 16: cover 40,000 bps (400%), max share 100 bps (1% of a pool's TAO), duration 50,400
  blocks (about 7 days), minimum 0.25 τ, base rate 1,800 bps, rate cap 20,000 bps, charge window 1,800 blocks, funding
  Lift, opening on. The launch announcement's 10 TAO minimum and 18% rate are not what the chain does; the panel's
  How to read this is built from the stored values at each read, and no announcement figure is written anywhere.

**The read and its cost.** `lib/hub/shorts.ts` (`readShortsRaw`, pure), cached in `lib/hub/sources-subnets.ts` as
`unstable_cache` key `hub-bt-shorts-v1`, revalidate 600, tag `hub-bt-shorts` (pinned in `tests/hub-cadence.test.mjs`).
Head-state reads only, no archive reads.
- POST A: `chain_getFinalizedHead`, `state_getRuntimeVersion`. The codecs come from `builderFor(spec, hash)`, whose
  metadata the snapshot already fetches (a cold instance shares that one call).
- POST B: `chain_getHeader`, `state_queryStorageAt` for the plain items, `state_getKeysPaged` (1,000 keys a page).
- POST C: the Positions values and 3 counters per subnet, then `market_v2` per subnet, `position` and
  `quote_close_short` per short, while there are 50 shorts or fewer (a fourth POST above that, and P&L if closed is
  left out). No POST carries more than 50 calls, the public nodes' limit (this said 120 before the review; see Review
  fixes).
- **Per regeneration: 3 POSTs, 6 + S + 2N calls** (S shorted subnets, N shorts): 35 calls at block 9,732,052 (10
  shorts, 9 subnets), 37 at 9,732,098, 40 at 9,732,351 (12 shorts, 10 subnets). Every other read on the page is
  unchanged.
- The Data Cache entry is about 5.5 KB at 10 shorts (about 350 bytes a short).
- Failures: a throw anywhere (node down, 429 on both hosts, no Lending pallet on a new spec, a decode error) keeps the
  last good entry or this instance's `lastGood("bt-shorts")`, and PanelShell's own age note appears once the read is
  30 minutes old. The snapshot entry is separate, so no other Bittensor panel is affected.

**Data shape** (`BtShorts`): block, time, spec, enabled, funding, params (cover, share, duration, minimum, base rate,
cap rate, charge window), total, quotedAll, `shorts[]` (netuid, owner, alpha, valueTao, proceedsTao, collateralTao,
openedAt, rateBps, endsFrom, endsBy, overdue, pnlTao or null, quoteErr) sorted by value, and `subnets[]` (netuid,
shorts, alpha, valueTao, poolTao, price, capTao, countedTao, roomTao, baseRateBps).
- Value is `floor(q x spot_bits / 2^64)`, which equals the position view's notional at every short checked.
- Cap is share x pool / 10,000. Counted is principal plus lift plus closed this block. Room is
  `max(0, share x pool - 10,000 x counted) / (legs x (10,000 + share))`, with 2 legs for Lift and 1 for Mint.
- P&L if closed is the quote's refund less the collateral (refund = collateral + proceeds - cost to buy back - interest
  owed).

**The copy.** Panel title "Subnet shorts", source Bittensor chain.
- Tiles (at most 5): Open shorts (sub: "10 subnets, 9 holders", or "Opening off"), Shorted value (sub: "Sold for
  91.44 τ"), Collateral, P&L if closed (only when every short has a quote), Fullest cap (name then number, sub "87% of
  cap used").
- Table, the 25 largest shorts by value: Subnet (name, then the number muted), Owner (first 5 and last 5 of the
  coldkey with "…", no link; under the name on narrow panels), Value, P&L ("No quote" when the runtime refuses the
  quote), Collateral, Rate, Entry, Price, Opened, Ends (the UTC day of the end window's first block, "Ending" inside
  it, "Overdue" in coral). It scrolls sideways inside its box where it does not fit, with the Subnet column pinned;
  below 800 px of panel width the Owner goes under the name (640 px before the review; see Review fixes).
- Table view (per subnet, fullest cap first): Subnet, Shorts, Alpha shorted, Value τ, Pool τ, Cap used, Room τ, Rate.
- How to read this (11 items, plus Rows above 25 shorts): Short (with the funding mode in words), Value, P&L,
  Collateral (no liquidation price: cover is checked only at open, and a short whose collateral runs out with interest
  owed is closed as a default), Rate, Cap, Ends, Limits, Entry and Price, Owner, Times (block, time, 12 s a block).
- Definitions: "Subnet shorts" and "Shorted value", after Stake flow's.
- No refresh cadence in any string; protocol facts (50,400 blocks, about 7 days, the 1,800-block charge window, 12 s
  blocks) only. No gold in the panel; P&L uses the hub's teal and coral tone classes.

**Files.** New: `lib/hub/shorts.ts`, `lib/hub/charts/shorts.ts`, `_components/ShortsPanel.tsx`,
`_components/charts/ShortsTable.tsx`, `tests/hub-bt-shorts.test.mjs`, `tests/fixtures/hub/bt-shorts-9732052.json.gz`
(192,157 bytes: every answer the public node gave the reader at block 9,732,052, with the spec 507 metadata). Changed:
`page.tsx` (`preloadShorts()` after `preloadScreener()`), `BittensorSection.tsx`, `sources-subnets.ts`,
`definitions.ts`, `charts-bittensor.css` (a "Subnet shorts" section), and the cadence, guards and integration tests.

**Tests.** `tests/hub-bt-shorts.test.mjs`, 14 tests: decoding a recorded Positions key and value; the reader against the
recording (3 POSTs, 35 calls, value equals the view's notional, end blocks, cap room, the refund identity, no archive
calls); a refused quote ("No quote", no P&L tile), a failing `market_v2` and a missing view; values checked by an
independent read at block 9,731,928 (tiles, row 1, the table view's row 1) and 60 synthetic shorts (Rows, the P&L
tile left out); zero shorts; no "n/a" or empty cell and at most 5 tiles; owners; names; every limit in How from the
params; words, gold and cadence; placement; static ISR; and a spec without the Lending pallet rejecting. The guards
test lists `shorts` as pure, the integration test counts 47 definitions, and the cadence test pins
`hub-bt-shorts-v1` at 600.

**Verified against the chain.** An independent reader (a copy of the plan's `read.mjs`, never imported by the app)
read the same block and every number the page showed was compared at its displayed precision: 253 checks at block
9,732,098 and 278 at 9,732,351, 0 failures, 0 name mismatches. At 9,732,351 the panel read 12 open shorts on 10
subnets by 9 holders, 88.64 τ shorted, sold for 91.44 τ, 296.22 τ of collateral, P&L if closed +2.63 τ, and kitani
SN132 the fullest cap at 87%.

**Measured bytes** (`next build`, prerendered /swarm/hub; gzip 6, brotli 11 and 4; units are 8 KB per object, rounded
up). Before at `847765b` (02:42 UTC), after on this branch (03:45 UTC, 12 shorts):

| object | raw | gzip | brotli 11 | brotli 4 | units raw / gzip / br11 / br4 |
|---|---:|---:|---:|---:|---|
| HTML + RSC before | 2,326,328 | 512,360 | 330,638 | 445,522 | 285 / 64 / 41 / 56 |
| HTML + RSC after | 2,395,107 | 525,670 | 338,834 | 455,872 | 293 / 65 / 42 / 56 |
| all 10 objects before | 3,327,017 | 808,279 | 543,977 | 713,909 | 413 / 107 / 73 / 95 |
| all 10 objects after | 3,446,537 | 831,878 | 559,972 | 734,166 | 427 / 109 / 76 / 96 |

The panel's own HTML is 11,409 bytes raw (3,002 gzip, 2,469 brotli 11) at 12 rows, and its RSC line 5,487 bytes; the
rest of the difference is other panels' data moving between the two builds an hour apart. Under the brotli 11
reading that is 1 more unit a regeneration (41 to 42, HTML + RSC), about 140 more a day with the hub open around the
clock.

**Browser.** Chrome against `next start`, at 1920, 1440, 1024, 390 and 360 with JavaScript and 390 without: 5 tiles, 12
rows, no "n/a", no empty cell, no gold in the panel, one gold Join button visible, no page overflow, no cadence words,
no dashes, no console errors. The table fits its box at 1920 and 1440, scrolls 102 px at 1024 and about 320 px at 390
and 360 with the Subnet column pinned; `/#shorts` lands below the sticky bars. Section and panel ids are unchanged
except the new `shorts`; the footer's definitions gain only the two new terms.

**Deviations from the plan.**
- The table's subnet number uses its own 11 px muted style (`sh-sn`), not the tiles' `tile-u`, to read at table size.
- The empty state is a `div`, not a `p`: the hub-shell test forbids prose paragraphs in panels.
- The P&L tone class sits on a span inside the cell: `.chg` is inline-flex, which on the `td` itself stopped it being
  a table cell and broke the row's borders.
- The narrow layout is a container query at 640 px of panel width, not a viewport breakpoint, and the table has its own
  edge fade (the screener's applies only inside its own container).
- A shorted subnet whose `market_v2` gave no market is left out of the table view, and a row's price then falls back
  to value over alpha.
- `BtShort.quoteErr` records a refused quote.
- The browser sizes are the task's (1920, 1440, 1024, 390, 360), not the plan's 375, 768, 1440.

**Open questions for Jesus.**
- A "Shorts" chip in the Bittensor jump bar is not added (it would change the jump bar's pinned tests and its narrow
  phone spacing). Add it?
- P&L if closed is the chain's close quote now: interest charged at earlier windows and the transaction fee are not in
  it (How says so). Storage has no record of interest already paid.
- No Mint-funded short exists yet: the Mint wording in How is tested on synthetic data, and the one-leg cap room only
  follows the formula (no live check).
- Subnet names follow the snapshot; a subnet renamed between the two reads shows its old name until the next one.
- The page is about 1 brotli 11 unit a regeneration larger: the panel adds about 17 KB raw (its HTML plus its RSC line)
  at 12 rows, about 1.4 KB a row, so about 35 KB at the 25-row limit.

### Review fixes (Dec 16, 2026)

Two reviews of `63f1a07` (code and browser) found one blocker, two majors and several minors. Each blocker and major
was reproduced before it was fixed.

**Blocker: the read broke above 50 calls a POST.** Reproduced live: a 51-call batch to `entrypoint-finney` and to
`lite` both come back HTTP 200 with one error object, not a list (`-32010 "The batch request was too large"`,
`"Exceeded max limit of 50"`), while 50 calls are answered. The app's own `readShortsRaw`, with the Positions page
doubled (81 calls in POST C), threw `the node did not answer the batch with a list`. POST C is 1 + S + 2N calls (47 at
17 shorts on 12 subnets), so the panel would have frozen at about 19 shorts.
- Fix: `MAX_CALLS` is 50 (`lib/hub/shorts.ts`, the same limit as `chain.ts` `ARCHIVE_BATCH_MAX`). POST C goes as 2
  POSTs above 50 calls and 3 above 100; POST D (above 50 shorts) as 2. Still 3 POSTs and 6 + S + 2N calls today.
- Tests: the recorded node now refuses more than 50 calls the way the real node does. A new reader test grows the
  recorded Positions map: 30 shorts (POSTs of 2, 3, 50, 20 calls), 70 shorts (POST D, the 50 largest by value viewed,
  2 POSTs of 50), 1,005 shorts (a full 1,000-key page, then a second page from its last key) and none (2 POSTs).

**Major: How to read this misstated the cover rule.** It said collateral alone was at least 400% of the value at
open. On chain the rule is collateral plus proceeds against the larger of proceeds and the alpha at the cover price
(`math.rs` short_cover). At block 9,732,731 every one of the 17 shorts contradicted the old sentence (collateral over
value 2.81 to 3.61), and every one has (C + P) / P of 4.03 to 4.51.
- Fix: "TAO the holder posted. At open, collateral plus the TAO from the sale had to be at least {cover} of the larger
  of that TAO and the alpha's worth at the higher of the pool's price and its slow average price." The limit is still
  the live `cover_bps`. A test pins the wording and checks the rule on the recording.

**Major: the table view broke names mid-word on phones** ("Liquidit / y SN77"). Fix: `.bt-shorts .tv tbody th` is
nowrap, as in every other Bittensor table view. At 390 and 360 all 12 names are now on one line.

**Minor fixes.**
- Fullest cap shows one decimal, the same figure as the table view's Cap used (`capUsed`), and never reads 100.0%
  while the count is under the cap ("99.2% of cap used" at 9,732,731).
- Tile subs keep each phrase whole ("12 subnets," over "12 holders" on a phone, "Sold for" over "112.31 τ"), and tile τ
  amounts drop decimals from 1,000 τ. In a DOM stress test "12,346 τ" fits a 94 px tile at 360.
- The narrow layout starts below an 800 px panel body (was 640), so at 1024 the table fits its 652 px box with no
  sideways scroll. The pinned column's edge rule is drawn whenever the box scrolls, at any width, through the same
  scroll timeline as the fade; with nothing to scroll there is no rule.
- On phones a long subnet name wraps between words within 150 px. "True Performance Network" left the pinned column
  134 px wide (it was 208 px).
- The Cap sentence now reads "Room is how much new short, in TAO, still fits."
- Rate now covers the chain's stretched branch: higher in proportion when the alpha shorted, at its slow average
  price, is worth more than the collateral and the proceeds together.
- A spec that drops or renames one item names it ("spec 508 has no LendingRuntimeApi.market_v2") instead of "no
  Lending pallet".
- Tests now pin `countedTao` (principal + lift + closed this block, with a synthetic closed amount), the Fullest cap
  share that follows from it, and the panel's `lastGood` fallback. Of 38 mutations (the review's 29 plus 9 for these
  fixes), all 38 fail a test.

**Not changed.** The Price figures still sit close to the pinned column's rule when the phone table is scrolled to its
end; the digits are not cut, and this was an observation rather than a finding. The jump bar chip question stays open.

**Checked after the fixes.** Gates in order on the final code: lint exit 0; build exit 0 (`○ /swarm/hub 10m 1y`,
`initialRevalidateSeconds` 600); tsc exit 0; npm test 662 of 662. In Chrome against `next start` (the usual request
rules, no Vercel answer) at 1920, 1440, 1024, 390, 360 and 390 without JS: 5 tiles, 17 rows, no n/a, no empty cell,
no gold in the panel, no page overflow, no cadence text, no dashes, no console errors. One gold Join button is visible
with JS. The table scrolls 318 px at 390 and 348 px at 360 with the Subnet column pinned, and fits at 1024, 1440 and
1920. A fresh independent read of block 9,732,731 (`build/fix/read.mjs`, its POST of per-short calls now in parts of
50) matched every number shown at 1440, 390 and 390 without JS and in the approval screenshots: 384 checks each, 0
failures, 0 name mismatches. That block shows 17 shorts on 12 subnets by 12 holders, 109.56 τ shorted, sold for
112.31 τ, 362.18 τ of collateral, P&L if closed +2.55 τ, and Layer 1 SN135 the fullest cap at 99.2%.

### Footnote: Subnet limits (Dec 16, 2026)

Jesus: "can u have a little footnote on the shorting panel I can click and it explains the subnet limits etc."

**What it is.** A closed `details` under the table (`#shorts-limits`, class `sh-lim`), inside the panel and before
How to read this. Closed, it is one muted line of labels and numbers from the live parameters: "Subnet limits: 1% of
pool TAO, 0.25 τ minimum, about 7 days". A click (or Enter or Space) opens the explanation in place under it, and a
second click closes it. It is a native `details`/`summary`, so it works without JS, by keyboard and with a screen
reader. Open, it lists 8 items, each with its live number: Cap, Fullest cap (a worked example), Minimum, One per
subnet, Collateral, Length, Interest and Opening.
- Code: `shortsLimits(data, names)` in `lib/hub/charts/shorts.ts` (pure); `ShortsPanel.tsx` renders it with the hub's
  `InfoIcon`. No read, no footnote. With no open shorts it shows without the Fullest cap example (7 items).
- No new RPC call. Everything comes from the read the panel already makes: `ShortParamsStore` (cover, share, length),
  `LendingParamsStore` (min_notional, apr, rate cap, charge interval), `IsShortingEnabled`, `ShortFunding`, the
  per-subnet counters, pool TAO and `market_v2` cap_room.
- The worked example names the subnet the Fullest cap tile names and uses the table view's formats: Pool as in Pool
  τ, the share as in Cap used (`capUsed`), the room as in Room τ ("under 0.01 τ" when Room shows <0.01, "so no new
  short fits there now" at a full cap).
- Left out: `MaxPositionsPerHolder` (32 positions a coldkey, `runtime/src/lib.rs` 1830). It is a runtime constant,
  so it is in the metadata the read already fetches, but the Builder does not expose it; showing it would take that
  plumbing (no new call). Left for later.

**How to read this, no repeats.** The rule sentences moved into the footnote. How keeps what each tile and column
means: Collateral "TAO the holder posted, less the interest charged from it so far."; Rate "The yearly rate the chain
charges the short now; in the table view, the subnet's base rate."; Cap used and Room "Cap used is what a subnet's
shorts count, over its cap. Room is how much new short, in TAO, still fits."; Ends "The UTC day the short's end window
opens; Ending inside the window; Overdue once the chain's close has failed."; Limits "See Subnet limits, just above
this list." Short, Value, P&L, Entry and Price, Owner, Times and Rows are unchanged.

**Source (subtensor v507, `pallets/lending/src`).**
- Cap: `positions.rs` 677 `within_share(counted, pool_tao_after, short.max_short_share_bps),` else
  `ShortInterestCapExceeded`; the open runs in `with_storage_layer`, so a refused open leaves nothing behind (never
  partly filled). What it counts is `positions.rs` 621 `fund_and_check` with 306 `short_interest_counted`: the
  subnet's counted total plus this open's protected principal (`interest_base`, the proceeds floored at the alpha sold
  at the slow cover price) plus its lifted TAO, against the smaller of the start-of-block pool and the live pool after
  the open. The `ShortInterestCapExceeded` doc in `lib.rs` (705, "each short's lifted TAO plus its proceeds") is older
  than that code; the code is what the footnote follows.
- Minimum: `positions.rs` 661 `let notional = value_floor(q, pool.spot);` else `BelowMinNotional` (`lib.rs` 702: "a
  short's size at the spot price of the start of the block").
- One per subnet: `positions.rs` 714 `Error::<T>::PositionExists`, `lib.rs` 689 "The caller already has a position of
  this side on this subnet." Positions are keyed (netuid, coldkey); there is no call that adds to a short.
- Collateral: `math.rs` 100 `short_cover`: `value_floor(q, spot).max(proceeds)` times `cover_bps`, checked against
  collateral plus proceeds at open, with the higher of the start-of-block spot and `ShortSlowPrice`.
- Default: `interest.rs` 302 `if pos.collateral == 0 && pos.accrual.due > 0 { Self::default_short(...) }`.
- Length and Overdue: `expiry.rs` 177 `expire_short`: `retry_close`, else `mark_overdue`.
- Interest: `math.rs` 226 `apr_bps.max(yield_bps).min(cap_bps)`; `types.rs` 242 "`min(cap, base * max(1, u))` with
  `u = q * price / (C + P)`. `price` is the slow cover price ... An overdue position is at the cap."

**Style.** 12 px body font in the muted text colour, the label at 600, tabular figures, the 14 px info icon and a small
chevron; a 2 px focus ring in `--swarm-text`; 32 px tall (44 px on phones and touch). Open, two columns from a 640 px
panel body and one under it, terms 12 px muted, text 13 px. Scroll margins as the panels (56 px, 112 px under 1,023
px). No gold, no colour outside the hub tokens.

**Tests** (`tests/hub-bt-shorts.test.mjs`). Test 9 now checks that the footnote states the read's parameters (synthetic
params flow through; Mint, shorting off, 1 day and half-hour windows), that How keeps the meanings and no longer has
the moved rules, and that the recording satisfies the cover rule with unique (netuid, coldkey) pairs. Test 10 adds the
footnote texts to the dash, banned word, gold and cadence checks. Test 14 (new) checks the worked example against
`fullestCap` and the table view (another fullest subnet, a full cap, room under 0.01, no name), 5 to 8 items, no
example at zero shorts, the panel source (a closed `details` in the data branch only) and the CSS (font, colour, focus
ring, 44 px, no gold or literal colours).

**Fixed during the gates.** `tests/hub-dca.test.mjs` reads `charts-bittensor.css` from the DCA heading to the end
and forbids `repeat(2, minmax(0, 1fr))` there, so the footnote's two columns are written `minmax(0, 1fr) minmax(0,
1fr)`, as `.bt-shorts .tiles[data-n="4"]` already is.

**Checked.** Gates in order: lint exit 0; build exit 0 (`○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600); tsc
exit 0; npm test 663 of 663. In Chrome against `next start` (the usual request rules, no Vercel answer) at 1920, 1440,
1024, 390, 360 and 390 without JS: the footnote is closed by default, Tab reaches it with a visible ring, Enter opens,
Space closes, click opens and closes; open, it grows the panel (308 px at 1920, 402 at 1440, 534 at 1024, 871 at 390,
927 at 360) and pushes the next panel down by the same amount, with nothing overlapping and no page or list overflow;
no gold in the open panel, no console errors, no cadence text, no dashes. The closed line is one line from 1024 up
and wraps once at 390 and 360, between phrases ("... 0.25 τ minimum," over "about 7 days"). `/#shorts-limits` lands
with the closed line at the scroll margin (56 px, 112 px on phones) and clear of the header; without JS it lands at
147 px (`/#shorts` lands at 118 px without JS, as before). A fresh independent read of block 9,733,023
(`foot/read.mjs`, unchanged from `build/fix/read.mjs`; `foot/compare.mjs` now checks the footnote) matched every number
at every width and in the screenshots: 474 checks each, 0 failures. Six mutations of the page data (share, pool, room,
cover, a rule back in How, Off) each fail the compare. That block: 18 shorts on 13 subnets by 13 holders, rates 26.1%
to 180.1% (inside 18% to 200%), Layer 1 SN135 the fullest cap: pool 892 τ, cap 8.92 τ, counted 8.79 τ, 98.6%, room
about 0.06 τ (cap_room 0.0635 τ).

**Bytes** (prerendered `/swarm/hub`, `foot/measure.mjs`, 8 KB units a regeneration, each file rounded up). The two
builds read different blocks (9,732,961 before, 9,733,023 after), so the deltas include data changes elsewhere on the
page. The footnote's `details` is 2,708 bytes of HTML (1,196 gzip).

| | raw | gzip | brotli 11 | brotli 4 |
| --- | --- | --- | --- | --- |
| HTML + RSC bytes, before 761ab18 | 2,464,783 | 543,124 | 350,909 | 471,881 |
| HTML + RSC bytes, after | 2,475,927 | 546,960 | 353,570 | 474,969 |
| HTML + RSC units, before / after | 302 / 303 | 68 / 68 | 43 / 45 | 59 / 59 |
| All files units, before / after | 440 / 441 | 113 / 114 | 77 / 80 | 101 / 101 |

### BTCC offer wording (Dec 16, 2026)

Jesus: "Yes, match them". In `lib/hub/exchanges.ts` the BTCC offer is now "20% deposit bonus up to $30,000", and the
Offer definition reads "As Jesus Martinez gave them: BTCC, a 20% deposit bonus up to $30,000 (Dec 16, 2026); Kalshi,
trade $25, get $55 (Dec 15, 2026). Each exchange's own terms apply." Only those two strings changed (another branch
adds a BTCC ad near them). `tests/hub-exchanges.test.mjs` pins both. In Chrome the offer is one line at 1920, 1440,
390 and 360 and wraps once in its 180 px column at 1024; no overflow, the offer style unchanged (400 14 px, muted).

### Footnote review fixes (Dec 16, 2026)

Two reviews of the Subnet limits footnote (code and browser). Each blocker and major was reproduced before it was
fixed; the wording above under "What it is" is replaced by this.

**Fixed.**
- Blocker, room under the minimum. The worked example offered room a new short could not use: at block 9,733,160
  Layer 1 SN135 had `cap_room` 0.0761 τ against a 0.25 τ minimum, and `fund_and_check` refuses `BelowMinNotional`
  before it checks the cap. The example now says "room for about 0.08 τ: under the 0.25 τ minimum, so no new short
  fits there now" in that case, "No new short fits there now." at no room, and "room for a new short of X τ" only
  when the room is at least the minimum. On Lift it first says "As a new short counts about twice its size", since
  `short_cap_room` divides by two legs.
- Major, Length. "about 7 days" was wrong: `schedule.rs` 65 `END_WINDOW_BLOCKS = 7_200` (one day) and 72
  `END_SET_BLOCKS = 600`. A short's end window opens at `opened_at + duration` and ends by
  `floor(opened_at / 600) * 600 + duration + 7200 - 1`; the chain closes it at a random block in that window, its day
  8. The closed line and the Length item now say "7 to 8 days", and the item says the window starts 50,400 blocks
  (about 7 days) after the open and lasts up to a day. The recording's 17 shorts each satisfy that formula (test 9).
- Major, How to read this ran into the footnote. When How or the table view is open, its `c-more` gets a 1 px
  `--swarm-line` rule and 14 px above it, so the two lists no longer read as one.
- Major, a wall of jargon. Each item now leads with its number in ink and weight 600 ("1% of pool TAO per subnet.",
  "0.25 τ.", "400% at open, and only at open.", "18% to 200% a year."), and the rest follows in the muted colour at
  12.5 px as small print; terms are inline ("Cap:"), not a column. Words were cut. The open list is now 264 px taller
  at 1920, 293 at 1440, 462 at 1024, 727 at 390 and 802 at 360 (was 308, 402, 534, 871 and 927).
- Minors. Cap says "checked at each open" (it is checked only then, so a pool that shrinks can leave a subnet over
  100%). Three columns from a 1,100 px panel body (two from 640, one under), so 1920 is no longer two wide lines. The
  chevron is an inline element after the last fact, so on phones it stays on the text's last line (7 px gap) and the
  icon sits on the first line. "Opening: On:" is now "Shorting: On."; "One per subnet" is "Per holder". Every τ is
  joined to its number with a no-break space, so "8.79" and "τ" no longer split at 1440.
- These notes: the `MaxPositionsPerHolder` and cap-count source lines above were wrong and are corrected.

**Not changed.** `MaxPositionsPerHolder` (optional; needs Builder plumbing, see above). `/#shorts-limits` scrolls to the
closed line and does not open it. On the Exchanges table at 1024 the BTCC offer still wraps once in its 180 px column;
the string is pinned as Jesus gave it.

**Code.** `lib/hub/charts/shorts.ts`: `END_WINDOW_BLOCKS`, `lengthDays`, items are `{ term, lead, text }` and
`limitText` joins lead and text. `ShortsPanel.tsx` renders the lead in `.sh-lim-v` and the chevron as `.sh-lim-c` in
the last fact. `charts-bittensor.css`: the footnote block and the `c-more` rule; hub tokens only, no gold. Still no new
RPC call and no new data host.

**Tests** (`tests/hub-bt-shorts.test.mjs`). Test 9 pins every item's lead and text from synthetic params, the 7,200
block window (one day at 12 s blocks), "1 to 2 days" for a one-day length, and the recording's end windows. Test 10
adds the room-under-minimum and no-room texts to the dash, banned word, gold and cadence checks. Test 14 checks the
example against `fullestCap` and the table view's Room (0.0685 τ gives "about 0.07 τ: under the 0.25 τ minimum";
exactly 0.25 τ fits; "less than 0.01"; Mint wording), the no-break spaces, 7 items at zero shorts, the panel source
and the CSS.

**Checked.** Gates in order with no server running: lint exit 0; build exit 0 (`○ /swarm/hub 10m 1y`,
`initialRevalidateSeconds` 600); tsc exit 0; npm test 663 of 663. In Chrome against `next start` (the usual request
rules, no Vercel answer) at 1920, 1440, 1024, 390, 360 and 390 without JS, all at block 9,733,160: closed by default,
Tab reaches it with a 2 px ring, Enter, Space and click open and close it; the closed line is one line from 1024 up and
two on phones; open, three columns at 1920, two at 1440 and 1024, one on phones; nothing overlaps, no page overflow,
the next panel moves down by the growth; no gold, no dashes, no banned words, no cadence text, no console errors.
`/#shorts-limits` lands at 56 px (112 px on phones, 145 px without JS), clear of the header. An independent read of
block 9,733,160 (`foot/rev/read.mjs`, 4 POSTs, 68 calls) passed every check, and `foot/rev/compare.mjs` matched the
page at every width and in the screenshots (503 checks each, 0 failures). Five mutations (room offered, old length,
"about 7 days", minimum changed, room number) each fail it. That block: 17 shorts on 14 subnets by 13 holders, rates
26.1% to 180.1%; SN135 pool 894.6 τ, cap 8.95 τ, counted 8.79 τ, 98.3% of cap used.

**Bytes** (prerendered `/swarm/hub`, 8 KB units a regeneration, each file rounded up). Before is 761ab18 at block
9,732,961, after is this build at 9,733,160, so most of the change is data elsewhere on the page. The footnote's
`details` is 3,111 bytes of HTML (1,251 gzip), was 2,708 (1,196).

| | raw | gzip | brotli 11 | brotli 4 |
| --- | --- | --- | --- | --- |
| HTML + RSC bytes, before 761ab18 | 2,464,783 | 543,124 | 350,909 | 471,881 |
| HTML + RSC bytes, after | 2,494,675 | 553,013 | 358,305 | 480,683 |
| HTML + RSC units, before / after | 302 / 306 | 68 / 68 | 43 / 45 | 59 / 60 |
| All files units, before / after | 440 / 448 | 113 / 114 | 77 / 81 | 101 / 103 |

## Dec 16, 2026: Bubbles view on the heatmaps

Branch `hub-bubbles` (from `847765b`), commits `c2042de` (the view) and `a5e2b14` (sprite budget, touch fling, reduced
motion settle). Not pushed, not merged.

### What was asked

Jesus, Dec 16, 2026: "A good idea could be having a toggle on the heat map & when you press it make it into one of
those bubblemaps with the bubbles moving, you can move them around", "Yeah like a bubblemaps", "https://banterbubbles.com/home
Like this one", "You can also have an Ad bubble for BTCC", "20% deposit bonus up to $30,000".

### What it is

- **A View switch on both heatmaps**, Tiles | Bubbles, next to the size switch (Crypto: `MarketHeatmapBody`; Subnet:
  `SubnetHeatmapBody`). It is the hub's `Seg`, a real radiogroup. Tiles stays the default. The choice is kept per
  heatmap in localStorage (`swarm-hub-view-mkt-v1`, `swarm-hub-view-sn-v1`), every read and write in try/catch, through
  `useSyncExternalStore` with a server snapshot of "tiles" (`_components/viewStore.ts`), so the prerendered HTML is
  always Tiles and there is no hydration mismatch.
- **Same data, same controls.** The bubbles read the same rows as the tiles: the crypto size switch (Volume or Open
  interest) picks which perps, the subnet window (1H to 1M) picks the move. Colour is the tiles' own direction scale
  (teal up, coral down, grey flat), drawn as a glowing rim on a dark core; no gold anywhere in the canvas. The legend
  is the tiles' legend (`heatLegendNodes`, shared), captioned "24H change, area by move" in bubbles view; the subnet
  unit reads "Area: 1W move" and so on.
- **Size** is area by the absolute move as shown (to 1 decimal): r = clamp(k * sqrt(|%|), 20 px, 24% of the short
  side). k is solved by bisection so the bubbles fill the tier's share of the field minus the ad, and held while the
  area stays inside 0.8 to 1.15 of the target, so live prices do not make every bubble breathe.
- **How many:** the largest by the size switch (crypto) or by market cap (subnets): 60 at 880 px and up, 45 from 600 to
  879, 30 under 600. Rows without a reading for the window are left out (said in How to read this).
- **The BTCC ad bubble** (Crypto only, exactly one): "AD" chip, "BTCC", "20% deposit / bonus up to / $30,000", white rim
  (`--bb-ad` #EEEBE4). It is a real `<a>` over the canvas that moves with its bubble: BTCC's href from
  `lib/hub/exchanges.ts` (`BTCC_AD`), `target="_blank"`, `rel="sponsored noopener noreferrer"`, accessible name "Ad:
  BTCC, 20% deposit bonus up to $30,000 (opens in a new tab)". It is drag-able and collides like the others but is
  never counted (canvas label, live text, stats), never sized as a move (fixed radius 60 / 56 / 52 by tier), not in
  tiles or the table, and has no close button. The footer's Sources and method gains "BTCC ad" after "Offer": "In the
  Crypto heatmap's Bubbles view, as Jesus Martinez gave it on Dec 16, 2026: BTCC, a 20% deposit bonus up to $30,000.
  Each exchange's own terms apply."
- **How to read this** gains a Bubbles item on each heatmap, and the Crypto one an Ad item; both show only in bubbles
  view. Panel text stays labels and numbers.
- **Tooltip and click** are the tiles': hover shows the tile's tooltip (placed above or below the bubble so it does not
  cover it), a tap pins it, a tap outside unpins it; a subnet tap or Enter opens its detail. Keyboard: the field is one
  tab stop; arrow keys walk the bubbles (tooltip plus a polite live line), Enter activates.
- **Show as table** stays outside the figure, so it works in both views.

### Physics (`lib/hub/charts/bubbles.ts`, pure, tested)

Fixed 1/120 s steps. Drift: each bubble steers on its own slow heading (two sines on a seeded phase), 7 px/s^2 scaled by
the field, damped 1.8/s plus 3/s above 14 px/s, so the calm drift is 3 to 5 px/s. Collisions: two passes, 2 px gap,
push 0.4, restitution 0.25, mass by r^2. Walls: push 0.5, restitution 0.35, then a hard clamp. Radius and alpha ease
(0.6 s and 0.4 s), so a live update or a size switch grows, shrinks, fades bubbles in place: positions are never reset.
New bubbles enter at the emptiest point. Seeds are FNV-1a plus mulberry32, so a reload starts from the same pack.
Drag pins the bubble to the pointer; fling is the mean velocity over the last 80 ms (falling back to the sample just
before the window when it holds only one, as touch events come 50 ms apart), none if the pointer rested 60 ms, capped
at 1,000 px/s.

### Drawing and performance

One canvas, one rAF loop per visible field, drawing straight to the canvas from a sprite per bubble (core, rim, glow,
label). New sprites are built within a 6 ms budget a frame (at least one); a bubble without its sprite yet draws a
plain core and rim. A calm drift draws every third frame (about 20 a second); a drag, a fling, easing or a pending
sprite draws every frame. The loop stops off screen (IntersectionObserver, 64 px margin), when the tab is hidden, while
the table hides the figure, and with reduced motion once still. No new npm dependency. The engine and field are a lazy
chunk (`React.lazy`), loaded on the first switch to Bubbles.

Measured in headless Chrome (software raster, no GPU) at 4x CPU throttle, 10 s each:

| width | view | fps | p95 frame | main thread busy | engine work |
|---|---|---:|---:|---:|---|
| 390 | Tiles | 56.5 | 16.7 ms | 113 ms/s | |
| 390 | Bubbles (31) | 57.0 | 16.7 ms | 369 ms/s | 0.63 ms a frame, max 7.9 ms |
| 1440 | Tiles | 57.5 | 16.7 ms | 104 ms/s | |
| 1440 | Bubbles (61) | 54.7 | 16.8 ms | 629 ms/s | 1.21 ms a frame, max 8.6 ms |

At 1440 most of the extra main thread time is the software raster of the sprite blits (no sprites: 344 ms/s; canvas
hidden: 296 ms/s); a GPU canvas does that off the main thread. The first frame after the switch was 34 to 38 ms before
the sprite budget and 7 to 12 ms after.

### Touch and phones

The field is `touch-action: pan-y pinch-zoom`: a swipe that starts up or down scrolls the page, one that starts
sideways drags a bubble, and a 220 ms hold grabs one for a drag in any direction (a non-passive touchmove cancels the
scroll only while a bubble is held). Pointer slop is 3 px for a mouse and 8 px for touch. On phones the field keeps the
tiles' height (472 px) and the ad's text is 10 to 14 px so "$30,000" fits its 52 px circle. Under 440 px the size
switch reads Vol | OI.

### Reduced motion

No drift, no bounce (collisions only push apart), velocities zeroed when the field settles, the loop stops; a bubble
can still be dragged and lands where it is let go (no fling).

### Without JavaScript

The View switch is hidden (`html:not([data-js]) .hm .hm-view { display: none }`), the tiles render as before, the
footer's BTCC ad line is there. Nothing else changes.

### Bytes

Prerendered `/swarm/hub`, `847765b` against `c2042de`, built about 2 minutes apart (live data drifts between builds):

| object | before | after | raw | gzip | brotli 11 |
|---|---:|---:|---:|---:|---:|
| HTML | 1,824,109 | 1,827,364 | +3,255 | +528 | +476 |
| RSC | 503,487 | 505,706 | +2,219 | +387 | +481 |
| 8 segments | | | +4,429 | +704 | +319 |

Of the HTML's +3,255, the visible markup is +930 (two View radiogroups, the Vol/OI short labels, the footer's BTCC ad
line, one more script tag, and data drift such as "6 of 91" to "12 of 91"); the rest is inline flight data. Initial JS:
11 to 12 files, +5,859 raw, +2,924 gzip summed per file (the page chunk split in two to share modules with the lazy
chunk; +1,292 gzip as one stream). The lazy Bubbles chunk at `a5e2b14`: 25,049 raw, 10,464 gzip, 9,406 brotli 11,
loaded only on the switch. The CSS file changed name (the new rules are about 62 lines). A build of `a5e2b14` about 40
minutes later read HTML 1,871,448 (+47,339), all of it data: 141 more table rows and 17 more list items than the
baseline; `a5e2b14` changes no server output.

### Tests and checks

`tests/hub-heatmap-bubbles.test.mjs` (27): tiers, sizing and the hold band, the seeded pack (no overlap, under 250 ms),
drift speed, fling distance, a packed fling escaping, easing, drag, reduced motion (velocities stay 0), determinism and
NaN repair, picking, fling velocity (including 50 ms touch samples), the emptiest point, label fit, the ad's text fit
and markup, the canvas answer, the legend against the old one, rim tokens (OKLab steps and contrast), the View switch,
no-JS, the lazy chunk, no new dependency, no request-time API, and the How text. `tests/hub-exchanges.test.mjs` pins the
ad's text, href and footer term.

Gates on `a5e2b14`: `npm run lint` clean; `npm run build` with `○ /swarm/hub 10m 1y` and `initialRevalidateSeconds` 600;
`npx tsc --noEmit` clean; `npm test` 675 of 675.

Chrome against `next start` (www.joinswarm.ai mapped to the local server, everything else aborted) at 1920, 1440,
1024, 390 and 360 with JavaScript and 390 without: the switch flips on both panels; panel height and the next section
do not move; 61/60, 46/45, 31/30 bodies (ad included on Crypto, none on Subnet), all inside, no overlap; the ad's name,
href, target, rel and text exact; hover, drag and fling with a mouse; on phones a sideways finger drag and fling, a
vertical swipe on a bubble scrolls the page 181 px, a hold then a vertical drag moves the bubble 80 px with no scroll,
a tap pins the tooltip; the size switch and the window reach the bubbles; live price updates moved no bubble more than
3.8 px in 100 ms; back to Tiles gives the same tiles; the choice survives a reload; the loop pauses off screen and in a
hidden tab; reduced motion moved 0.26 px in 3 s and stopped; the ad opened its link in a new tab with no opener; no
cadence words, no dashes, no banned words, no horizontal overflow, no console errors. The subnet canvas shows gold-like
pixels only inside subnet logos (SN28's own yellow logo, as on the tiles); with logos blocked it has none, and the
crypto canvas has none.

Approval material (2x): 1440 element shots of both panels in bubbles view and one with a tooltip, 390 phone shots of
both, and two videos (1440, 11.8 s; 390 phone, 9.6 s) of the switch pressed, the drift with the ad, and a bubble dragged
and flung.

### Open

- The main thread numbers are headless software raster; a real phone's GPU canvas should be lighter. Worth a look on
  a mid-range Android before release.
- At 1024 one harness fling read 99 px/s against a 100 px/s bar (measured 30 ms after release, after a collision);
  the other widths read 165 to 314 px/s.

### Review fixes, Dec 16, 2026

The code and browser reviews of `31e13ce` found one blocker, eight majors and seven minors. Each blocker and major was
reproduced on that build first (Chrome against `next start`, the same host mapping and aborts), then fixed. What
follows replaces what the parts above say about the hold, the drift, the set and the scale.

- **A failed Bubbles chunk no longer takes the page down** (the blocker; `charts/Heatmap.tsx`, `viewStore.ts`).
  Reproduced: with the lazy chunk answering 404, pressing Bubbles turned the whole hub into "This page couldn't load"
  (23 sections to 0, ChunkLoadError). Now an error boundary (`FieldBoundary`) shows the tiles, the heatmap's switch goes
  back to Tiles for this page (`dropHeatView`, no storage write) and the stored choice stays, so a reload or the next
  visit tries Bubbles again. Checked: with the chunk still 404ing the page kept its 23 sections and the panel its tiles,
  the switch on Tiles. A second press in the same page falls back again: Turbopack's runtime keeps a failed chunk for
  the page's life (16.2.4 build), so the loader's retry does not fetch it again.
- **A mouse released outside the field ends the gesture** (`charts/bubbleDraw.ts`). Reproduced: a press 1 px inside
  the left wall, a slip out and a release outside left SN51 on the pointer with no button held. Now a window pointerup
  (capture phase) ends it, a move with no button held ends it, a mouse drag takes pointer capture from its start and a
  lost capture ends it, and a second press with the same pointer drops the old gesture. Checked: the bubble stayed put.
- **A slow finger tap on the ad opens it.** Reproduced: taps of 80 and 150 ms opened BTCC; 260, 300 and 400 ms did not
  (the hold grabbed the ad). Now the ad is never grabbed by a hold, a finger is not captured by the field (only a mouse
  drag is), and only a drag that moved the ad past the slop keeps its click from opening it. Checked: taps of 80 to 900
  ms and one with a 5 px jitter all opened it; a finger or mouse drag of the ad did not.
- **The long press is 500 ms within 4 px.** Reproduced: a finger resting 200 ms or more on a bubble before a swipe
  grabbed it (0 px scrolled against 225 px after a shorter rest), on both panels. Now the platforms' long press: 500 ms,
  and a finger that creeps past 4 px is not holding. Checked: rests of 0 to 450 ms then a swipe scrolled 225 px on both
  panels; a 650 ms rest grabbed the bubble.
- **Enter on the ad after a mouse drag opens it.** Reproduced: after the ad was dragged, Enter did nothing until the
  next pointer press. The drag's own click is now told apart by time (600 ms). Checked: Enter 1 s after a drag opened it.
- **The field holds the movers the panel names** (`bubbleSet(tiles, n, must)`). Reproduced on the fixture: the 1D Top
  mover was outside the 30 largest subnets by market cap. Now the Top mover and the Gainers and Losers lists' members go
  in first, then the largest by size. Checked in Chrome on every window and size switch at 1440 and 390: every named
  perp and subnet was a bubble. How to read this says so on both heatmaps.
- **Only the largest bubble ever sits at the cap** (`capScale`, `CAP_LEAD` 1.2). Reproduced: over 1H five leaders were
  drawn at the same capped size. The scale is now at most the one that puts the largest at the cap and the next at no
  more than 1/1.2 of it; the hold band became `keepScale` (the held scale stays while the solved one is 0.9 to 1.08 of it
  and no second bubble would reach the cap). Checked: crypto by volume at 1440 drew 92 px against 64.2 px next.
- **Bubbles float back** (re-pack). Reproduced: drags and flings left holes that never closed (1440: the largest empty
  circle 39 px before, 104 px 2 s after, still 53 px after 40 s). Each bubble now has a home that wanders on a slow
  Lissajous path (12 px, 0.24 to 0.40 rad/s); its velocity is the pull home (capped 240 px/s, faded while a fling is
  fast) plus a free part that collisions, walls and flings act on and that damps out. A new set or scale and a resize
  re-pack the homes from where the bubbles are (`repack`, `relaxPack`). Checked: 1440 43 px before, 57, 50 and 46 px
  after 2, 10 and 40 s; 390 34, 41, 38 and 39 px.
- **Main thread at a phone's pixel ratio.** Reproduced: at DSF 3 and 4x CPU the idle field cost 635 ms/s with a p95 frame
  of 33.4 ms. Three changes: a sprite at its own size is copied at whole device pixels (no resampling); the ad link's
  transform and opacity are written only when they change by a whole canvas pixel (each write cost the page a layerize:
  with a GPU process Layerize went from 208 to 29 ms/s); and drawing pauses while the page scrolls (until 150 ms after
  the last scroll event) unless a bubble is held. At 390, 4x CPU, headless (software raster):

| | review, DSF 3 | now, DSF 3 | review, DSF 1 | now, DSF 1 |
|---|---:|---:|---:|---:|
| Bubbles idle | 635 ms/s, p95 33.4 ms, 14 frames over 33 ms | 532, 16.7, 1 | 391 | 249 |
| a finger dragging a bubble | 977, 33.4, 10 | 772, 16.7, 1 | 747 | 401 |
| page scrolled by touch, both fields | 775, 33.4, 8 | 619, 16.7, 1 | 525 | 273 |

  Tiles idle read 49 to 124 ms/s across runs, so the field still costs several times the tiles in all; the frames now
  hold 60 a second.

Minors fixed:
- A tap must be still: a press that moved past the slop (a pen stroke, a touch the browser did not cancel) is never a
  tap. Checked: a pen swipe up on a subnet bubble no longer opens its detail.
- `bubbleStats` (the debug counters) exists only when a page sets `window.__swarmBubbleStats = true` before the field
  mounts; nothing on the site does.
- No empty frame on the first switch: the first field is drawn at once, with no fade from black, in a layout effect, so
  the tiles stay until the canvas is painted. Checked frame by frame: none empty at 1440, nor at 390 with 4x CPU.
- Engine behaviour tests: `tests/hub-bubble-engine.test.mjs` (11) runs `bubbleDraw.ts` on a small fake DOM: one loop,
  stopped off screen, in a hidden tab and on destroy; every listener removed; the time step clamped; the long press,
  rest then swipe and a creeping finger; tap, swipe and pen stroke; the ad's taps, drag and Enter; the mouse released
  outside; capture only from a drag's start; fling and float home; the scroll pause; the ad's style writes; the opt-in
  stats. Breaking the engine 11 ways, 9 failed a test; the other 2 changed nothing a reader can see (another check
  already covers those cases). `tests/hub-heatmap-bubbles.test.mjs` (30) adds the cap rule, `keepScale`, the movers in
  the set, the wander, float home after a fling, re-pack and `repack`.

Not fixed:
- Fill stays 0.6, 0.6 and 0.56 of the field. To pack closer to the reference, 0.62 and 0.64 were tried: 0.64 left 1.4 px
  overlaps in the seeded pack, and 0.62 crept 3.7 px under reduced motion.
- The RSC payload's third chunk (about 1.3 KB more per ISR write) is the cost of the lazy split; left as is.
- The first switch on phones is still slow: at 390, DSF 3 and 4x CPU its long tasks are 119, 129 and 53 ms (review: 188,
  221 and 63) and the bubbles show 0.6 to 0.8 s after a cold press; the tiles stay until then.

Seen, not ours: in this headless Chrome any visible 2D canvas stops a synthetic touch fling across the whole page (a
blank page with one static canvas: 237 px at the lift and 237 px after; without it 235 then 303), which is why the scroll
test moves less with Bubbles on (1,620 against about 2,000 px). After two clicks on the same subnet bubble the detail
closes and focus is left on the page body, as with Tiles.

Gates on the fix commit: `npm run lint` clean; `npm run build` with `○ /swarm/hub 10m 1y` and
`initialRevalidateSeconds` 600; `npx tsc --noEmit` clean; `npm test` 689 of 689. Chrome against `next start` at 1440 and
390 with JavaScript and 390 without, on the same build: the reproductions above all pass; the switch's focus ring, arrow
keys, Tab to the ad and Enter; the ad's name, href, target and rel; drags off every edge and outside the window end
inside the field; the size switch and the windows reach the bubbles; the table hides the field and stops its loop; 62
switches leak no loop or listener; two tabs keep their own choice; reduced motion stays still; live prices moved no
radius more than 1.2 px in 16 s; on phones slow scrolls that start on a bubble scroll the page at 40 to 1,000 px/s and a
sideways drag moves it; without JavaScript no switch and no canvas. No dashes, banned words or cadence words in the
panels or How to read this, no gold in the crypto canvas, no horizontal overflow, no console errors.

Approval material retaken at 2x on the fix build: 1440 element shots of both panels in Bubbles (and one with a tooltip),
390 phone shots of both, and two videos (1440, 12.5 s; 390 phone, 9.8 s) of the switch pressed, the drift with the ad
bubble, and a bubble dragged and flung.

### Logos, Dec 16, 2026

Commit `52b5567` on `hub-bubbles` (from `6b681b8`). Not pushed, not merged.

Jesus, Dec 16, 2026: "It would need to grab the logos of all the other subnets from Taostats" and "make sure you get
actual logos of the regular cryptocurrencies too". Taostats has no subnet logos of its own: for all 139 subnets it
shows the URL each owner put on chain (the one the hub already reads) and a generic placeholder elsewhere, so it is not
used anywhere (`tests/hub-guards.test.mjs` keeps it in the excluded sources).

**Sources**

- Subnets: the existing route `/swarm/api/hub/logo/[netuid]`, extended. First the logo URL in the subnet's on-chain
  identity, as before, with the size cap raised from 1 MB to 4 MB. If there is none or it fails, the icon the subnet's
  on-chain website names in its page head (`siteIcon`): one GET of the page, read only up to `</head>` or 512 KB, then
  at most 2 image GETs (`apple-touch-icon` first, then the largest declared size, an SVG counted as 512, then
  `/apple-touch-icon.png`); no `.ico`, no `data:`, no mask icon. Same guards as the logo: https only, public addresses
  only, at most 3 checked redirects, a website that lands on a code host (GitHub and the like) is refused, nothing in
  the page is run. One 12 s budget for the whole chain. An SVG is cleaned (`svgClean`: no entity, no DOCTYPE but the
  plain SVG 1.1 line, no `@import`, only `#` and `data:image/` references, `<a>` becomes `<g>`) and rasterised at its
  own density (256 px on its long side). Every logo becomes a 96 x 96 WebP. A light logo that covers little of its
  square gets a dark square behind it, baked into the WebP (`logoBacking`): SN27, SN30, SN34, SN77, SN88.
- Coins: `scripts/refresh-coin-logos.mjs`, run once by hand at about 2.5 requests a second. One POST to
  `api.hyperliquid.xyz/info` for the perps the crypto heatmap lists (the hub's own `parseMarks` and `marketCoins`),
  then each perp's icon from Hyperliquid's web app, `app.hyperliquid.xyz/coins/<BASE>.svg` (a k perp uses its base:
  kPEPE uses PEPE, as the app does). Same SVG cleaning and raster. Written to `public/swarm/coins/v1/<NAME>.webp` with
  `lib/hub/coinLogos.ts` (the directory and the names with a file): 178 files, 401,650 B (399,980 before the review
  fixes lifted FARTCOIN and GOAT), each 96 x 96 and under 12 KB.

**Where they show**

- Both Bubbles fields. A bubble with room draws its logo above the ticker at about a third of its diameter, shrunk
  (to 10 px at least, the stack raised by up to a fifth of the radius) until the ticker and change fit; a bubble too
  small for ticker and change shows the logo alone, filling its middle (review fixes below). Each logo sits on the light disc (#EEEBE4) inside the hub's 1 px light ring, drawn with high
  quality smoothing at device pixels into the bubble's cached sprite, within the same per frame sprite budget. No
  logo, an error or a 1 px answer: the monogram or ticker text as before. The BTCC ad bubble is unchanged. Names,
  tooltips and the keyboard walk still name every bubble.
- The five mid-size subnets without logos in Bubbles (SN51, SN28, SN107, SN9, SN74) now show theirs: the field drew
  a logo only on bubbles of radius 44 px and up; every bubble with a logo now loads and draws it.
- The subnet tiles and the screener use the same route and gain the same logos. The crypto Tiles keep no logos.
- The image URL carries `?v=`, an 8 hex FNV-1a of the logo and website URLs on chain (`logoVersion`, `logoSrc` in
  `lib/hub/bittensorScreener.ts`), so a new logo on chain is a new URL; the route never reads it. A row's logo field is
  that version, or null when the chain names neither.

**Coverage** (local `next start`, Dec 16, 2026)

- Subnets: the screener lists 139 (SN1 to SN139). 122 show a real logo (107 before): 108 from the chain logo and 14
  from the website icon (SN12, 22, 32, 50, 60, 61, 66, 79, 83, 104, 116, 125, 129, 134). The other 17 show the monogram:
  - nothing usable on chain, so no request is made (10): SN16 bitads, SN29 hoτfloaτ (http website only), SN33, SN43
    Graphite, SN52 Dojo, SN59 agent-arena, SN101 Tag101 (http website only), SN109 armeni, SN138 glagolitic_dobro,
    SN139 Tisney;
  - the owner's URL fails, so the route answers "no logo" (7): SN5 Hone (website icon 404), SN57 Roa (the logo URL
    answers an HTML page, the website 403), SN62 Ridges (503), SN72 coldev (the website redirects to GitHub, refused),
    SN73 Elenost (timeout), SN111 Claims (a Dropbox `dl=0` link, which answers HTML), SN123 MANTIS (404).
- Coins: 178 of the 179 perps have a file. PEOPLE has no icon on Hyperliquid's app and shows its monogram. Sixteen
  have the dark square: HYPE, PAXG, PONS, XPL, WLFI, JUP, S, kLUNC, SAGA, RUNE, ACE, STABLE, SOPH, IO, GAS, APEX.

**Hosts**

The browser loads logos only from our own origin (`/swarm/api/hub/logo/<netuid>?v=`, `/swarm/coins/v1/<NAME>.webp`).
At run time only the logo route fetches, and only the hosts the subnets' own identities name on chain, under the guards
above; `DATA_HOSTS` is unchanged. `api.hyperliquid.xyz` and `app.hyperliquid.xyz` appear only in the script; a test pins
that (not in `app/`, `lib/`, `next.config.ts` or the `package.json` scripts). No coin icon is fetched at run time.

**Cache**

- Route: a found logo `public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800` (a day in the browser
  too; before, without `max-age`, a browser asked again on each view); "no logo"
  `public, max-age=600, s-maxage=3600` (was `s-maxage=600`), 10 minutes in the browser (review fixes below). Data
  Cache key `hub-bt-logo-v2`, a day per netuid and URLs. A failure is not stored, and an instance does not try the
  same URLs again for 10 minutes.
- The page's caching is untouched: `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600.
- Coin files: `next.config.ts` `headers()` gives `/swarm/coins/:v/:file` on joinswarm.ai `public, max-age=31536000,
  immutable` (checked: 200, `image/webp`, BTC 2,226 B; a missing file is a 404). On martinezaccess.com
  `/swarm/coins/:path*` redirects (307) to `https://www.joinswarm.ai/` like the other hub paths, and so does the logo
  route; `/`, `/swarm`, `/swarm/hub`, `/tier-list`, `/favicon.ico` and `/robots.txt` answer as before.

**Bytes**

Prerendered `/swarm/hub`, `52b5567` against `6b681b8`, built back to back on the same Data Cache (the HTML differs only
in logo fields and URLs, chunk names and the render time). gzip at level 6, brotli at 11 and 4, units of 8 KB rounded
up per object:

| object | before | after | raw | gzip | brotli 11 | brotli 4 |
|---|---:|---:|---:|---:|---:|---:|
| HTML | 1,884,253 | 1,892,379 | +8,126 | +4,064 | +2,058 | +2,380 |
| RSC | 525,506 | 526,262 | +756 | +1,081 | +822 | +860 |
| HTML + RSC | 2,409,759 | 2,418,641 | +8,882 | +5,145 | +2,880 | +3,240 |
| all 10 objects | 3,455,789 | 3,466,183 | +10,394 | +7,307 | +4,577 | +5,081 |
| units, HTML + RSC | 296, 67, 43, 58 | 297, 67, 44, 59 | +1 | 0 | +1 | +1 |
| units, all 10 objects | 430, 112, 77, 100 | 431, 112, 78, 101 | +1 | 0 | +1 | +1 |

The growth is the versions: 8 hex characters in place of true or false in every copy of a row, and `?v=` on 438 image
URLs (407 before; the 31 more are the website icon subnets' tiles, rows and preloads). Random hex compresses poorly,
so gzip grows by half the raw. At brotli 11 a regeneration is 44 units against 43: with the hub open around the clock
(about 140 a day) that is 184,800 in 30 days against 180,600, still under 200,000. Initial JS: +58 B raw (+30 gzip
level 9, `logoSrc`). The lazy Bubbles chunk: 27,648 to 30,881 raw, 11,401 to 12,783 gzip level 9, 10,286 to 11,404
brotli 11 (the coin name list and the logo layout), loaded only on the switch.

What one fresh visitor loads for logos (Chrome, page load, a scroll to the end, then Bubbles on both heatmaps; bytes on
the wire with headers, bodies in brackets):

| | 1440, DSF 2 | 390, DSF 3 |
|---|---:|---:|
| subnet logos (tiles, screener, Bubbles) | 105 requests, 183,077 B (138,416) | 102, 179,232 B (135,820) |
| of those at page load, before any scroll | 101 | 99 |
| coin files (only after Bubbles on Crypto) | 60, 145,339 B (127,464) | 30, 75,156 B (66,216) |
| all logos | 165, 328,416 B | 132, 254,388 B |

The subnet requests are mostly the tiles and screener, which loaded the route before this change too; new are the 14
website icons and the browser's day of cache, so a second view that day asks for none of the found logos.

**Cost on Vercel Hobby, a day** (quotas: 1,000,000 CDN requests, 1,000,000 function invocations, 200,000 ISR writes,
4 CPU hours of Active CPU, 100 GB Fast Data Transfer, each a month):

- Function invocations: the route runs when a region's CDN copy is due: about 122 found logos once a day plus 7 failing
  ones each hour, about 290 a region; for 5 regions about 1,450 a day, about 44,000 in 30 days (4.4%).
- Data Cache (ISR) writes for logos: about 122 a day (one per found logo, the Data Cache is global), about 3,700 in 30
  days (under 2%); 1 unit each, 2 for SN12 and SN91 (their stored base64 passes 8 KB). The page's own writes grow by 1
  unit a regeneration (above).
- Active CPU: sharp once a day per logo; estimated 30 to 40 s a day (the plan's estimate, not measured on Vercel).
- CDN requests: one per logo a visitor sees on the first view of a day (about 100 subnet logos), plus 30 or 60 coin
  files on the first Bubbles view while the browser keeps them. Coin files are static: no function, no ISR write.
- Fast Data Transfer: about 180 KB of subnet logos per visitor a day and 75 to 145 KB of coin files once.

**Refresh**

- Subnets keep themselves current: a changed logo or website on chain gives a new `?v=` at the page's next re-save and
  a new Data Cache entry; an unchanged one is fetched again after a day. To refetch all at once, bump `hub-bt-logo-v2`.
- Coins by hand, never at build time: `node scripts/refresh-coin-logos.mjs` adds new perps and removes delisted ones
  in `v1`. If an existing file's bytes would change it stops; `node scripts/refresh-coin-logos.mjs --version v2` then
  writes a full new directory, removes `v1` and rewrites `lib/hub/coinLogos.ts`. Run the tests and commit both.

**Performance** (headless Chrome, software raster, 390, DSF 3, 4x CPU, after every logo loaded; main thread ms/s, p95
frame, frames over 33 ms; two runs with logos, one with them blocked):

| | logos, run 1 | logos, run 2 | logos blocked |
|---|---:|---:|---:|
| Crypto Bubbles idle | 614, 16.8, 1 | 554, 16.8, 3 | 553, 16.8, 2 |
| a finger dragging a bubble | 876, 33.3, 1 | 857, 16.8, 1 | 792, 16.7, 0 |
| Subnet Bubbles idle | 738, 16.7, 1 | 593, 16.7, 1 | 704, 16.8, 1 |
| page scrolled by touch, both fields on | 656, 16.8, 1 | 863, 16.8, 3 | 711, 16.8, 0 |

The drag in run 1 held 54.7 fps (p95 33.3 ms); run 2 held 58.0. Engine work with logos peaked at 7.5 and 10.7 ms a
frame. The idle long tasks (161 to 287 ms, once in 8 s) are there with logos blocked too. From the first press until
every sprite is built:

| | logos, cold | logos blocked | logos in the browser cache |
|---|---:|---:|---:|
| 1440, DSF 2 | 694 ms, longest frame of work 8.8 ms | 585, 6.4 | 187, 6.8 |
| 390, DSF 3, 4x CPU | 1,373 ms, 25.4 ms | 1,265, 13.7 | 1,624, 12.6 |

The one 25.4 ms frame on a cold phone is when the logos arrive together; most likely the first draw of a fresh image,
which decodes it.

**Tests and checks**

New `tests/hub-logos.test.mjs` (17): the SVG rules, size and density; the backing; the website icon choice and its
refusals; the body caps; the route's answers; `?v=`; the coin files against the manifest (96 x 96 WebP, one version,
under 600 KB in all); the perp names against the Dec 14 fixture (only PEOPLE missing); the script's two hosts pinned;
`coinMark`; the bubble logo layouts. Additions in `hub-bt-screener-logo`, `hub-bt-screener`, `hub-cadence`,
`hub-routing`, `hub-bubble-engine` (a logo is drawn smooth with its ring; a 1 px answer or an error gives the
monogram) and `hub-guards`. Gates on `52b5567`: `npm run lint` clean; `npm run build` with `○ /swarm/hub 10m 1y`,
`ƒ /swarm/api/hub/logo/[netuid]` and `initialRevalidateSeconds` 600; `npx tsc --noEmit` clean; `npm test` 708 of 708.

Chrome against `next start` (www.joinswarm.ai mapped to the local server, everything else aborted) at 1440, 1024, 390
and 360 with JavaScript and 390 without: Crypto Bubbles 60, 45, 30 and 30 logos (1440: 27 with text, 33 alone);
Subnet Bubbles 55, 41, 28 and 28 with 5, 4, 2 and 2 monograms; every bubble named by the keyboard walk; the tooltip on
a logo only bubble; crypto Tiles without logos; no gold outside logos, no cadence words, dashes or banned words, no
horizontal overflow, no console errors. Without JavaScript: no switch, no canvas, no coin logos.

Approval material at 2x: contact sheets of every logo in both fields, 1440 and 390 shots of both fields in Bubbles, a
1440 close-up of each field, the screener's first rows, and two videos (1440, 11.9 s; 390 phone, 11.0 s) of the switch,
the drift, a drag and fling, then the subnet field.

**Open**

- SN101 Tag101 names an http website; trying it over https would likely add its icon (not done: https only, as asked).
- SN111 Claims would show with its Dropbox link rewritten to `raw=1` (needs `www.dropbox.com` and a redirect to
  Dropbox's content host); left out, as decided.
- SN62 and SN73 fail on the owner's side and come back by themselves (the "no logo" answer is kept an hour at the CDN).
- Some marks carry their own yellow or gold (BNB, DOGE, SN28); the canvas adds none.
- The 25.4 ms frame at the cold phone fill in: done in the review fixes below (`img.decode()`).

### Review fixes, logos (Dec 16, 2026)

On `hub-bubbles` after `e22254e`. Not pushed, not merged. Two reviews (code, browser): one blocker, two majors, minors.

- Blocker, the scans could stall the server. `svgClean`, `svgSize` and the page head's `<link>` scan used regular
  expressions that backtrack with the square of the text's length (at 16 KB: 325 ms for `url( ` repeated, 104 ms for
  `url(`, 46 ms for `<a`, 30 ms for `<link`, 23 ms for `<svg`), so an owner's 512 KB page head or 4 MB SVG held the
  event loop and the 12 s budget could not fire. Each tag is now bounded by `[^<>]*` and `url(` is checked by a linear
  scan of its next 64 characters; same rules. Now a 512 KB head takes 4.5 ms at worst and a 4 MB SVG 22 ms (the
  reviewer's probes: 3, 11 and 12 ms). Through `siteIcon` against a local https test server those pages are refused in
  0.01 to 0.04 s. A test runs the hostile inputs at full cap against a time limit.
- Major, a logo cost a bubble its ticker and change (ETH r 25, STRK r 26, XMR r 24, SN53 r 25, SN9 r 25 showed the
  logo alone). The logo now shrinks to 10 px at least (was 14), the stack may rise by up to a fifth of the radius,
  and the text is fitted by its ink (from 0.05 to 0.85 of the font size) at 10 px at least. Over every coin and subnet
  label, nine changes and radii 12 to 90 px (387,027 cases where the text alone shows ticker and change), 2,597 (0.67%)
  show the logo alone instead, all at r 22 to 23. In today's fields the logo alone is drawn only at r 21.8 and under,
  at all four widths. Crypto Bubbles at 1440: 34 with text, 26 alone (was 27 and 33).
- Major, FARTCOIN and GOAT were dark marks on a dark ground. A logo whose brightest pixels on the light disc stay
  under 128 (99th percentile of the brightest channel inside the circle) gets its levels stretched toward 224 at
  most fourfold (`logoLift`, baked into the WebP by the script and the route alike). Exactly those two trip it; the
  next darkest of the 300 logos reads 182, so no subnet changes (the route's 122 images are byte for byte the same).
  Only `FARTCOIN.webp` (1,526 to 2,022 B) and `GOAT.webp` (3,192 to 4,366 B) changed; the other 176 rebuild byte for
  byte from the same SVGs. `v1` was never deployed, so the version stays.
- Minors fixed: a loading logo keeps the image's layout with its slot empty (no flicker from text to logo); the largest
  bubbles' logos load first; each image is decoded (`img.decode()`) before its first draw; "no logo" is kept 10
  minutes in the browser (with the HTTP cache on, a second request for SN1 and for SN5 came from the disk cache); a
  website icon is refused on more shared hosts (hf.space, gitbook.io, vercel.app, netlify.app, pages.dev, webflow.io,
  framer, herokuapp.com, onrender.com, fly.dev, replit.app, streamlit.app, wixsite.com, carrd.co, the big social sites,
  bittensor.com), and a site's own name keeps three labels under a country's second level (`co.uk`, `com.au`); none of
  today's 105 websites is on them. Tests pin the fetch guards in the source.
- Not changed: SN50's logo on a Taostats host (naming the host would break the guard test that keeps Taostats out);
  brand gold or yellow inside a logo (BNB, DOGE, SN28; Jesus to confirm); a logo kept by its `?v=` for up to a day or
  two after the image at the same URL changes; 96 px logos are soft on the largest bubbles; SN1, SN9 and SN13 share
  the Macrocosmos mark; the tiles and screener load the 96 px file for a 16 px logo; square logos are clipped by the
  circle; 2Z's real mark looks like a broken image.

Checks (local `next start`, Dec 16, 2026): Chrome at 1440, 1024, 390 and 360 with JavaScript and 390 without, as
before: every bubble with a logo draws it (Crypto 60, 45, 30, 30; Subnet 55, 41, 28, 28 with 5, 4, 2, 2 monograms), the
keyboard walk names every bubble, tooltips on logo only bubbles, crypto Tiles without logos, no gold outside logos, no
cadence words, dashes or banned words, no horizontal overflow, no console errors; without JavaScript no switch, no
canvas, no coin logos. The route: 122 WebP and 17 "no logo" of 139, as before. martinezaccess.com answers as before.

Phone (390, DSF 3, 4x CPU; main thread ms/s, p95 frame, frames over 33 ms):

| | logos, run 1 | logos, run 2 | logos blocked |
|---|---:|---:|---:|
| Crypto Bubbles idle | 543, 16.8, 1 | 534, 16.7, 2 | 595, 16.8, 2 |
| a finger dragging a bubble | 745, 16.8, 1 | 752, 16.8, 0 | 819, 16.8, 0 |
| Subnet Bubbles idle | 672, 16.8, 1 | 579, 16.7, 1 | 652, 16.8, 1 |
| page scrolled by touch, both fields on | 816, 16.8, 2 | 602, 16.7, 0 | 628, 16.8, 0 |

The drag held 57.7 and 59.7 fps; engine work peaked at 11.1 and 10.0 ms a frame with logos, 8.5 blocked. The longest
frame of work while a cold phone field fills in was 14.8 and 22.9 ms with logos (25.4 before the decode) and 16.0 and
11.1 with them blocked: the sprite builds, not the logos alone. At 1440, DSF 2: 10.3 cold, 7.8 blocked, 7.1 cached.

Bytes: the prerendered page is not touched by these fixes (only the logo route and the lazy Bubbles chunk are). The
chunk: 30,881 to 31,151 B raw (+270). Coin files: 401,650 B (+1,670). One fresh visitor (page load, a scroll to the
end, Bubbles on both): at 1440, 106 subnet requests, 186,769 B on the wire (141,576 bodies), and 60 coin files,
145,809 B (127,934); at 390, 100 subnet requests, 178,695 B (136,048), and 30 coin files, 75,059 B (66,120). The 2 and 1
repeats (SN5, SN62) are the test's own: Playwright's request routing turns the HTTP cache off.

Approval material retaken at 2x (the builder's kept in `prev/`): both fields at 1440 and 390, a 1440 close crop of
each field, the screener's first rows, and two videos (1440, 12.0 s; 390, 9.4 s) of the switch, the drift, a drag and
fling, then the subnet field.

## Dec 16, 2026: Stake flow after shorting

Branch `hub-flowfix` (from `3d77218`, the same as main). Not pushed, not merged.

**Asked.** Jesus, Dec 16, 2026: "Stake flow is broken. No data". Live, every Stake flow tile read n/a, only the 1D tab
showed and its chart said "No flows", How to read this said "Pool check not passed, no flows shown", and 30D and 90D
said "6 of 91 day blocks in". The screener had no Flow 1D column and the detail no Flow 7D.

**Cause.** Shorting went live on mainnet at block 9,729,691 (the Lending pallet, runtime 506 then 507). A short opened
or closed moves TAO through the subnet's pool and books neither `SubnetTaoFlow` nor `SubnetProtocolFlow`, so that
subnet's pool no longer equals the two counters' change. The 1D read checked every subnet and hid the whole window on
the first miss, so one shorted subnet blanked Stake flow and both screener flow columns. `SubnetTaoFlow` itself is still
right on a shorted subnet; the swap pallet's user liquidity is deprecated in 507 and is not a cause. Both diagnoses (chain and
runtime) agree on this.

**The rule now: each subnet on its own.**
- `windowFlows` (`lib/hub/subnetFlows.ts`) checks each subnet: a subnet whose pool misses its two counters by more than
  0.05 τ is left out of that window only. It has no flow, is in no sum, bar or table row, and is named by netuid in How
  to read this ("Left out: 14 subnets over 0.05 τ: SN28, ..."). Every other subnet's flow stands. One log line per window
  names each left-out subnet with its miss.
- A window shows when at least one subnet passes. Its Root TAO and chain flow are worked out whenever its blocks loaded
  (chain flow over the subnets that passed). The whole window is hidden only when no subnet can be checked.
- Tiles without a number are dropped, so no tile reads n/a; with no flows the panel says "No stake flow shown over 1D."
- 30D and 90D keep the day pair rule (a day is a gap when more subnets fail than pass); How to read this now names each
  subnet left out and for how many days ("SN28 1 day, ...").
- The screener's Flow 1D and the detail's Flow 7D follow the same rule: a left-out subnet's cell is empty (a screen
  reader hears "left out"), sorts last with the other missing values, and its detail drops that column, as it does for
  Root Prop and Cost. The screener's How to read this lists "Flow 1D left out" and "Flow 7D left out".
- Definitions: Stake flow says a subnet whose pool misses the counters, as shorts make it, is left out on its own; the
  screener's Flow says "Empty: left out."

**Shorts are left out, not accounted.** Shorts are not stake, so they are never added to a flow. An exact accounting
would have to say how much pool TAO each short moved inside the window, and no storage item holds that: the Lending
books (`ShortLiftTotal`, `ShortProceedsTotal`, `SyntheticOutstanding`) are totals at a block, and a short opened and
closed inside a window leaves none (SN74 today). The two diagnoses do not agree on an exact accounting, and on the
archive SN35, SN66, SN74, SN77, SN95 and SN135 could not be verified within 0.05 τ from the books, so no adjustment
is used. (Corrected in the second round below: the subnets that do not reconcile from the books are SN35 (at 9,735,054
only), SN53, SN66, SN74, SN77 (by 0.0008 τ) and SN95; SN135 and the rest do, within 0.05 τ. Superseded: shorted subnets
are now counted.)
The Shorts line in How to read this says so: "not stake, not counted".

**Cache.** `hub-bt-recent-v5` (was v4): `SubnetFlows` gains `leftOut` (the netuids each window left out). Same reads, no
new POSTs, revalidate 600, tag `hub-bt-recent` (`tests/hub-cadence.test.mjs`, `tests/hub-bt-blank.test.mjs`).

**Measured on the chain, Dec 16, 2026** (archive and entrypoint-finney; every left-out subnet's miss is negative):

| Window | Compared | Left out | Note |
|---|---:|---:|---|
| the live page's 1D, 9,727,535 to 9,734,734 | 138 | 14 | SN28, 35, 50, 51, 61, 66, 74, 77, 83, 92, 95, 107, 132, 135; SN28 64.83 τ |
| 1D, 9,727,606 to 9,734,805 | 138 | 14 | SN51 and SN92 back in, SN53 and SN64 out |
| 7D, 9,684,405 to 9,734,805 | 135 | 14 | the same 14 |
| 1D and 7D before shorting, head 9,727,535 | 138, 135 | 0 | the largest miss 25,718 rao |

Every subnet left out of the live 1D had a short on Lending's books at the head, but SN74 (opened and closed inside it);
no subnet that passed had any. 13 subnets passed with a small miss (SN73's the largest, 0.047 τ).

**30D and 90D.** Their "6 of 91 day blocks in" is the day-block fill (`hub-bt-net-day-v1`, at most 6 new archive reads a
pass, none for 15 minutes after a -32004), not the pool check, so it is not changed here. Seeding the day blocks offline,
within the archive budget, would bring both tabs in at once.

**Tests.** `tests/hub-bt-flows.test.mjs` (a subnet left out on its own, the rest standing; the sums without it; no
tile n/a), `tests/hub-bt-supply.test.mjs` and `tests/hub-bt-integration.test.mjs` (tiles without a number dropped, the
Left out line), and the new `tests/hub-bt-flows-shorts.test.mjs` on today's chain data
(`tests/fixtures/hub/bt-flows-shorts-2026-12-16.json.gz`: the counters, pools, registrations and Lending books of
netuids 0 to 160 at 9 blocks, spec 498 to 507): the 14 left out, the 124 that pass to their `SubnetTaoFlow`, the panel's
tiles and How, the screener's cells and sort, the detail, the newest day pair and the definitions.

**Checked** (local `next start` of this branch on port 3752, after one regeneration at 12:48 UTC, Dec 16, 2026): Chrome
at 1440 and at 440x956 DSF 3. Stake flow offers 1D and 7D with a number in every tile (1D: net +679 τ, stake in
+9.86K τ over 38 subnets, out -9.18K τ over 82, chain flow +2,284 τ, Root TAO +28,952 τ; 7D: net -28,909 τ); 30D and 90D
stay off with 12 of 91 day blocks in. How to read this names 15 subnets left out (SN64 joined after the fixture's
blocks), with the Shorts line. The screener's Flow 1D has a number on 123 rows, 15 empty cells and SN139 "new", and sorts
the left-out rows after every number both ways; SN28's detail has no flow column, SN51's shows Flow 1D +5.44K τ and
Flow 7D -5.46K τ. No n/a, no dash, no horizontal overflow, no console errors.

### Second fix round, Dec 16, 2026: the pool check guards the counters

Commit `2378e4b` on `hub-flowfix` (on `303ebb6`). Not pushed, not merged.

**Review finding (major), reproduced.** Leaving out every subnet whose pool a short moved dropped the most traded
subnets and flipped the sign: at 12:43 UTC (9,727,855 to 9,735,054) the first fix showed Net flow 1D +679.01 τ over 123
subnets, while all 138 subnets' `SubnetTaoFlow` summed to -1,292.15 τ; 7D showed -28,909 τ against -40,434 τ. The other
major (30D and 90D dark on the live page) did not reproduce: the live page at 13:07 UTC (one curl at 13:10) had 31 of 31
and 91 of 91 day blocks in, 30 of 30 and 90 of 90 days compared. The fill had finished on production.

**Why a shorted subnet's flow is exact.** In subtensor v507, `record_tao_inflow` and `record_tao_outflow` are called
only from `stake_into_subnet` and `unstake_from_subnet` (the same call sites as v502). The Lending pallet's lift, sale,
buy back, return and squeeze burn move `SubnetTAO` through the swap and reserve helpers and book neither counter, and
interest is burned from custody, not the pool. So the pool misses while `SubnetTaoFlow` stays stake in minus stake out.
The miss belongs to the pool, not to the flow.

**The rule now** (`lib/hub/subnetFlows.ts` `windowFlows`):
- Each 1D and 7D read also takes `Lending.SyntheticOutstanding` (the alpha every open short sold, minted and lift
  funded alike) and `Lending.LongLiftTotal` at both ends, in the same `state_queryStorageAt` calls (no new POST, no new
  block). A subnet has a position open when either is above 0, the chain's own test (`interest.rs` removes `DebtIndexes`
  on it). Keys and values checked against the spec 507 metadata and the review's reads (SN28 1,600 alpha at
  9,735,054). A runtime without the pallet reads the rest as before.
- The guard: a window shows when, among the compared subnets with no position open at either end, at least one and at
  least as many are within 0.05 τ as miss. A counter the runtime starts to reset, or a new path that books it wrongly,
  makes most of them miss and hides the window (no flow, no subnet named).
- In a window that shows, a subnet counts when its pool is within 0.05 τ, when it has a position open at the start or
  end, or when its miss is at most 1% of its own flow (a short opened and closed inside the window leaves no books and
  a miss of its fees: SN53 0.40 τ on -2,209 τ; SN74 0.18 τ on +189 τ). Any other subnet is left out on its own.
- 30D and 90D: day blocks hold no Lending books, so a day pair counts a miss up to 1% of that day's flow and leaves out
  the rest; the day is a gap when more subnets miss than balance. Adding the books to day blocks would need a new
  `hub-bt-net-day` key and a full refill of 91 archive blocks, so it is not done.
- Pools (under Chain flow) is now the counted pools' own change, so it holds net flow, chain flow and what shorts moved
  (on the live page's 1D window, 9,727,535 to 9,734,734, shorts moved -145.39 τ); an older entry falls back to net plus chain flow.
- How to read this: "Pool check: 123 of 138 within 0.05 τ" (or every compared subnet), "Pool off, position open:
  SN28, ...; counted", "Pool off, under 1% of flow: SN53, SN74; counted", "Left out: ...: pool off by over 1% of the
  flow, no position open" (only when there is one), "New subnets: 1 registered after the start, not compared" (was
  "New, left out"). The Shorts line ("a short's lift and sale can move its subnet's pool on neither counter: not stake,
  not counted") shows only for a window that ends after block 9,729,691 and has a miss, and never when the guard fails.
- Definitions: Stake flow "Shorts move a pool on neither counter and are not counted; their subnet's stake flow is."
  Chain flow "Pools is the same pools' change: net flow, chain flow and shorts."
- Phones: at 360 px In and out's two values take 16 px under a 340 px panel body (they touched before); the tile row is
  not drawn when it has no tile.

**Cache.** `hub-bt-recent-v6` (revalidate 600, tag `hub-bt-recent`): `SubnetFlows` gains `off`, `lending` and `check`
per window, and the sums gain `poolTao`. About 9 KB. `/swarm/hub` stays `○ 10m 1y`, `initialRevalidateSeconds` 600.

**On the fixture's windows** (`tests/hub-bt-flows-shorts.test.mjs`):

| Window | Compared | Within 0.05 τ | Counted with a miss | Left out | Net flow |
|---|---:|---:|---|---:|---:|
| the live page's 1D, 9,727,535 to 9,734,734 | 138 | 124 | 13 with a position open, SN74 under 1% | 0 | -1,188.83 τ |
| 1D, 9,727,606 to 9,734,805 | 138 | 124 | 13 with a position open, SN74 under 1% | 0 | -1,287.33 τ |
| 7D, 9,684,405 to 9,734,805 | 135 | 121 | the same 14 | 0 | -40,616.99 τ |
| day pair 9,727,200 to 9,734,400 (no books) | 138 | 125 | SN50, 51, 66, 74, 107 | 8 | |
| before shorting, head 9,727,535 | 138, 135 | all | none | 0 | |

Every Net flow above is the sum over every subnet registered before the window, to the rao.

**Tests.** `tests/hub-bt-flows.test.mjs`: the guard (every pool 1 τ off hides 1D and names no subnet; 5 of 11 off
holds, 6 fails; with the 6 on the books the 5 carry it), 0.05 τ to the rao, 1% of the flow to the rao (SN51 7.507766527
τ counts, 1 rao more is left out), a position at the start or the head, the sums and pools, the How lines. The shorts
fixture test: all 138 counted with their `SubnetTaoFlow`, the 14 named, Net flow equal to every subnet's sum, a read
without the books (9 left out, the guard holds), the screener's cells, the day pair. `tests/hub-bt-supply.test.mjs`:
the day rule's edges and How. Gates: lint, build, `tsc --noEmit`, `npm test` 738 of 738.

**Checked** (local `next start` of `2378e4b` on port 3752, 13:28 UTC, the build's render of 13:22: window 9,728,051 to
9,735,250; Chrome at 1440, 440x956 DSF 3 and 360x780 DSF 2). Stake flow 1D: Net flow -1,188 τ (-$179K), stake in
+12.8K τ over 45 subnets, out -14.0K τ over 90, Chain flow +2,966 τ, Pools +1,622 τ, Root TAO +28,865 τ; 7D: -39,567 τ,
+22,123 τ, Pools -17,600 τ. Read again from the chain with a separate script (entrypoint-finney at 9,735,250, the archive
at 9,728,051 and 9,684,861): every subnet's sum -1,187.57 τ over 138 and -39,566.58 τ over 135, chain flow +2,965.54 τ
and +22,123.11 τ, pools +1,621.68 τ and -17,599.76 τ. How to read this: 123 of 138 within 0.05 τ; position open SN28,
SN32, SN35, SN50, SN61, SN66, SN75, SN77, SN83, SN95, SN107, SN132, SN135; under 1% SN53, SN74; no Left out line. The
screener's Flow 1D has a number on all 138 rows and SN139 "new", no empty cell; SN28's detail shows Flow 1D -1.05K τ and
Flow 7D -2.17K τ, SN51's +5.81K τ and -5.17K τ. At 360 the two In and out values are 8 px apart. No n/a, no dash, no
horizontal overflow, no console errors. 30D and 90D read "24 of 91 day blocks in" locally: this machine's own day-block
fill, not the pool check (production had all 91).

**Not changed.** "Stake in" and "Stake out" keep their names (tests pin them). The screener's How lists only the
subnets left out ("Flow 1D left out"), which is now usually none. The flow bars' names on phones can run over the axis
for long names (SN24 ms.computer at 360), as before this round.

## Dec 16, 2026: TAO price toggle and Bittensor order

Branch `hub-layout` (from `3d77218`). Not pushed, not merged.

### What was asked

Jesus, Dec 16, 2026, in order:

1. "Tao vs btc on mobile and desktop should be a toggle in Tao price section instead of having its own section."
2. "Tao DCA should be lower"
3. "Subnet heat map should be under Tao price section"
4. "Subnet screener should be under subnet heatmap"
5. "Staking should be lower"
6. "Bittensor announcements at top of Bittensor section imo"
7. "Sum of subnets under subnet screener"
8. "Tao DCA should be last"

### The new order

Section ids, top to bottom (`BittensorSection.tsx`, pinned by `tests/hub-bt-order.test.mjs`):

`announcements`, `tao`, `subnet-heatmap`, `screener`, `sumprices`, `supply`, `flows`, `shorts`, `staking`,
`subnets30d`, `emission`, `dereg`, `dca`.

What moved:

- Bittensor announcements: from after TAO price to the section's first panel (ask 6).
- TAO vs BTC: no longer a panel. It is TAO price's BTC view (ask 1); `TaoBtcPanel.tsx` is gone and no element has the
  id `taobtc`.
- Subnet heatmap and Subnet screener: from the subnet group lower down to right under TAO price, heatmap first (asks 3
  and 4).
- Sum of subnet prices: from the top of the subnet group to right under the screener (ask 7).
- Staking: from right under TAO DCA to after Supply, Stake flow and Subnet shorts (ask 5).
- TAO DCA: from right under TAO price to the section's last panel, after Deregistration watch (asks 2 and 8).
- Supply, Stake flow, Subnet shorts, Largest subnets 30 days, Emission share and Deregistration watch keep their order
  among themselves.

The footer's Sources and method lines follow the page (`bittensorDefinitions`): the section's sources, the
announcements line, TAO price's USD lines then its BTC lines, the heatmap, the screener's columns, Sum of prices,
Supply, the flows, the shorts, Staking, the emission and registration lines, and TAO DCA's three last. No line twice.

### The jump chips

News (`#announcements`), Price (`#tao`), Subnets (`#subnet-heatmap`), Supply (`#supply`), DCA (`#dca`): five, in page
order, one per block, each on its block's first panel. News shows only with the announcements panel. Why this set:
Subnets now lands on the heatmap, the first of the three subnet panels Jesus put under the price; Staking lost its chip
because it moved down among the chain's panels, where Supply's chip already lands on the block's first; DCA took the
fifth place because the calculator is now at the end of a long section and the hardest panel to scroll to. The single
panel chip (News after Price) is gone: every chip is a group, and the bar marks the last group whose first panel has
reached 140 px. Five chips stay on one row at 320 px (the tighter padding now keys on a fifth chip).

### The toggle

- In TAO price's header, right after the title (`TaoSwitch`, a new `head` slot on PanelShell and ChartPanel): the
  hub's Seg, labelled "Price in", options USD and BTC, USD by default, the same on phones and desktops. On the
  narrowest phones (360) it wraps under the title; from 440 it sits beside it.
- USD is TAO price as before (`TaoPrice.tsx`). BTC is what TAO vs BTC showed (`TaoBtc.tsx`, unchanged apart from its
  range coming from the panel): five tiles (TAO/BTC, Ratio change, vs 200D avg, Correlation 30D, Volatility 30D), the
  key, the chart with the 200D line, 30D to ALL, Show as table, How to read this, and Hyperliquid's live mids.
- One range for both views (`charts/TaoView.tsx`): 90D picked in USD is 90D in BTC and back.
- Only the view shown is rendered, so the page keeps one figure, one table and one How to read this, and the server
  HTML holds the USD view alone. Without JavaScript the switch shows USD alone, as every switch in the section does,
  and the USD view works as before.
- BTC is disabled when BTC's closes are missing, with the reason as the switch's title. In the BTC view the age note
  follows the older of TAO's candles and BTC's closes, as TAO vs BTC's did (`TaoShell`, `taoBtcAge`).
- The choice is not remembered: a reload opens on USD, like the Fear and Greed tabs (`taoViewStore.ts`).
- Old links: `#taobtc` and `#taoperp` land on `#tao` with the BTC view shown, and the address then reads `#taobtc`
  (`HashLanding.tsx`). Picking USD on that address renames it `#tao`, so a copied link opens what is shown.

### Bytes (prerendered /swarm/hub, local builds with the same announcements fixture)

| | before (`3d77218`) | after | change |
|---|---:|---:|---:|
| HTML raw | 1,901,164 | 1,811,214 | -89,950 |
| HTML gzip | 378,549 | 362,633 | -15,916 |
| RSC raw | 542,207 | 542,291 | +84 |
| RSC gzip | 157,705 | 160,746 | +3,041 |

The HTML is smaller because the BTC chart is no longer drawn on the server; its data was already in the RSC payload
and still is, once (the RSC gzip change is the payload's new order, not new data). The route stays static: "○
/swarm/hub 10m 1y", prerender manifest `initialRevalidateSeconds` 600.

### Checks (local `next start`, Dec 16, 2026)

Chrome at 1440, 1024, 440 (DSF 3) and 360 with JavaScript, and 440 without: the section order and the chips (each chip
lands on its panel at the scroll margin and is marked current), the switch both ways with 90D and ALL carried, the
tiles following the live endpoint's mids in both views, the table and How to read this in both views, `#taobtc` and
`#taoperp` landing on TAO price's BTC view at 1440 and 440, the heatmap's Tiles and Bubbles, screener sorting and a
subnet's detail, the DCA calculator following a new amount, no horizontal overflow, no console errors. Without
JavaScript: the order, five chips, the USD view with its tiles and chart, the switch showing USD alone.

### Review fixes, Dec 16, 2026 (toggle and order)

Commit `4f80932` on `hub-layout`, after the code review and the look review of `bf20809`. ORDER.txt was read again
before each commit and had not changed, so the order above stands.

**Old TAO vs BTC links on a slow phone and without JavaScript** (the code review's one major, the look review's first
minor). Reproduced: with the page's scripts held back 7 s (the page running at about 14.5 s) or switched off,
`/#taobtc` and `/#taoperp` opened the page at its top, because no element had either id and HashLanding stops landing
after 5 s (`LAND_MS`); a late page still switched TAO price to BTC where nobody could see it. Fixed:

- TAO price keeps both ids as empty boxes at its top: `<span id="taobtc" class="p-alias" aria-hidden="true">` and the
  same for `taoperp`, the panel's first children (PanelShell's new `aliases`, passed on by ChartPanel; only TaoShell
  sets them). `.p-alias` sits at the panel's top, 0 by 0, with the panel's scroll margin (56 px, 112 px under
  1024 px), so the browser lands such a link on TAO price by itself, before or without JavaScript. This supersedes
  "no element has the id `taobtc`" in The toggle's notes above, and the Dec 15 note that a `/#taoperp` link opens at
  the top without JavaScript; hub-bt-perp-gone now allows the ids only as TAO price's aliases.
- HashLanding: the BTC view and the `#taobtc` address follow an old link only while the page still lands, in its first
  5 s or later with the panel's top on screen (where the browser put it). A late page never moves the reader; a
  reader who has already scrolled away keeps the USD view and the old address.
- Without JavaScript an old link lands on TAO price in USD, the only view the server sends.

**BTC not offered** (code review minor). HashLanding gets `btc` from the section (`taoBtc !== null`, read once, so a
later refresh of the page's data never lands it again). Without BTC's closes an old link opens TAO price in USD, the
address names `#tao`, and the store is not set to BTC. The reason BTC is disabled is now also a line, "BTC view", in
the USD view's How to read this (code review minor: the switch's title alone reached no screen reader or touch user).

**Mutations that slipped through** (code review minor). The TAO and BTC pair is now `lib/hub/live.ts` `pairNow`,
tested against the marks fixture, so swapping TAO and BTC or dropping the previous day's marks fails. Tests pin the
112 px phone header padding, `.tao-wrap` in TaoBtc and TaoPrice with the hub.css open-table rule, the aliases, and
HashLanding's behaviour (a harness runs its effect at 1 s and 7 s, panel on and off screen, BTC offered or not, `#tao`,
`#whales`, no fragment). 13 mutations of the fix on a scratch copy: all caught.

**The switch at 360** (look review minor). Under 380 px the switch's buttons are 44 px wide with 9 px padding and the
gap after the title is 10 px: at 360 and 375 the switch sits on the title's row (header 70 px, 116 px before), clear
of the icons; at 320 and 340 it still wraps under the title. This supersedes "On the narrowest phones (360) it wraps
under the title" in The toggle's notes.

**Leftovers** (code review minor). `carried()` in TaoView (an identity, as TAO_BTC_RANGES is TAO_RANGES) is gone;
ChartPanel's docstring says a client module may render it too (TaoShell); TaoPrice's long docstring line is reflowed.

**Not changed, with the reason:**

- The Supply chip is marked current from Supply down to Deregistration watch, so it says Supply while Stake flow,
  Subnet shorts, Staking, Largest subnets 30 days, Emission share or Deregistration watch is read. The subnet panels
  are no longer together in the new order, so no five chips can name every panel; a broader label is Jesus's call.
- The BTC view is not in the server's HTML, so readers without JavaScript and crawlers get the USD view alone. This is
  the spec (the hub's Seg switch, USD without JavaScript); serving both views, as the Fear and Greed tabs do, would add
  about 90 KB of HTML.
- Switching views closes an open table or How to read this: each view has its own, like the Fear and Greed tabs.
  Keeping them open would need TaoView to hold both disclosures' state for both views.
- TAO price changes height with the view (1440: USD 720 px, BTC 598 px), so the panels below move. Each view shows
  its own content, and the switch is at the panel's top, so nothing under the reader's finger moves.
- After a `#taobtc` landing the Price chip writes `#tao` while the BTC view stays: the address still names the panel
  shown, and a reload opens USD, the default.
- The build notes' reason for the RSC gzip growth (the payload's new order) was not measured; the data's own change
  between builds is larger than it (see the bytes).

**Bytes** (prerendered /swarm/hub, local builds with the same announcements fixture):

| | before (`3d77218`) | build (`bf20809`) | fixes (`4f80932`) |
|---|---:|---:|---:|
| HTML raw | 1,901,164 | 1,812,678 | 1,860,844 |
| HTML gzip | 378,549 | 363,200 | 374,165 |
| RSC raw | 542,207 | 543,104 | 554,618 |
| RSC gzip | 157,705 | 161,231 | 165,688 |

The fixes add 121 B of HTML (the two empty spans) and about 10 B of RSC (HashLanding's `btc`); the rest is the data
moving between builds (an earlier build of the same markup, an hour before, was 1,820,367 B of HTML and 547,132 B of
RSC). The route stays static: "○ /swarm/hub 10m 1y", prerender manifest `initialRevalidateSeconds` 600.

**Checks** (local `next start` of `4f80932`): lint, build, `tsc --noEmit` and `npm test` (743 of 743) pass. Chrome at
1440, 1024, 440 (DSF 3) and 360: the order, both aliases inside TAO price (0 by 0, hidden, the panel's scroll
margin), the five chips on one row (360: 328 of 328 px) each landing at the margin and marked current, USD by
default, 90D and ALL carried both ways, five tiles per view, live tiles following the live endpoint, the table and How
to read this in both views, Tiles and Bubbles, screener sorting and a subnet's detail, TAO DCA last and following a new
amount, no overflow, no console errors. Old links: `#taobtc` and `#taoperp` with JavaScript (1440, 440, and at 6x CPU
throttling) land at the margin on the BTC view with the address `#taobtc`; with the scripts held back 7 s they land
before the page runs, and the view and address follow once it runs without moving the page; a reader who scrolled to
the top first stays there on USD; without JavaScript they land on TAO price in USD at 1440 and 440.

## Dec 16, 2026: Screener top 10 and search

Jesus: "Subnet screener is a really long scroll to get to the bottom on mobile. We might need a way to condense it to
the top performing on the metric they want to track and then a show more button for the rest? Maybe a little search
bar if they wanna lookup a specific subnet"

**Top 10.** `SCR_FIRST` is 10 (was 30), at every width. The ten rows follow the Sort by choice and its direction (or a
header press at 1,024 px and up); a new sort keeps the fold as it is and shows the new top 10. The button reads "Show
all 139 subnets" and, open, "Show top 10" (`moreWords`), and still brings itself back into view when the rows fold.
Without JavaScript every row shows in the default order, as before.

**Search.** A field in the screener's tools row (`lib/hub/bittensorScreener.ts` `parseFind`, `findMatch`,
`findItems`, `findWords`; `ScreenerTable.tsx`; `hub.css`).
- Matching: trimmed, spaces collapsed, case aside, accents and full-width forms made plain, τ read as t ("hotfloat"
  finds hoτfloaτ, SN29). "64", "SN64", "sn 64", "sn-64", "#64" and "subnet 64" match SN64 exactly (never SN164).
  Other text matches part of a name; a bare number also matches names that contain it ("4" finds SN4, 404-GEN and
  rec4ll; "1" finds SN1, Tag101 and Layer 1). "SN17", "sn 17" and "#17" name a number only. "SN", "#" or "subnet"
  alone is no search yet (the top 10 stay), so typing "SN64" never flashes an empty table.
- While it has text, every matching subnet shows, from all of them, in the current order; the Show all button hides
  and the screener keeps 20 px under the last row (the button's margin), so it never meets the panel's rounded edge.
  The other rows are hidden with a class, never removed, so an open detail keeps its range and a logo its state.
  No match: one muted line (a label, not a paragraph), "No subnet matches". Clearing it (its clear button, Escape, or deleting the text) brings
  back the top 10, or all rows if the fold was open. An open detail shows only with its row (it comes back with the row).
- A label ("Search subnets", visually hidden), `type="search"`, `enterKeyHint="search"`, autocomplete, autocorrect and
  capitalisation off; Enter closes the keyboard on touch screens (on a desktop the focus stays). The clear button
  shows for text, not for spaces, and keeps the focus in the field. A polite live region gives the count ("3 subnets
  match"), and the table's caption names it too.
- The look of the TAO DCA amount box: the ground colour, a line border, the hive on hover, an outline on focus, a
  magnifier, and a clear button once it has text (the browser's own clear icon hidden). Text 16 px at every width, so
  iOS Safari does not zoom in on focus. It comes after the switch in the markup and on screen alike, so Tab follows
  what the eye sees. Under 1,024 px it has its own full-width line under Sort by and the τ or $ switch (44 px, the
  select's height); under a 350 px screener (a 360 px phone) it shares the second line with the switch, right of it
  and as tall (52 px), so the tools take two lines, not three. From 1,024 px it sits right of the switch in the
  panel's header (220 x 38 px); the header keeps 416 px for both (428 on touch).
- Hidden without JavaScript, like the fold's button. The server and hydration render it empty; text typed before
  hydration ends is taken up once it does.

Checks (local `next start`, Chrome with the hub's resolver rules): 440 x 956 at DSF 3 with touch, 360 x 780, 1,024 and
1,440 with JavaScript, 440 without. 218 checks passed: 10 rows by default (market cap); Show all shows 139 and Show top
10 folds back with the button in view; 1D high to low and low to high give the expected top 10; "64", "SN64", "sn 64"
and "#64" give SN64 alone; a name ranked 41st, part of a name in upper case, and "1" give the expected rows with their
logos loaded (none left waiting); "zqxw" gives the line and the count; the clear button (focus stays in the field),
Escape and deleting the text restore the fold, open or not; an open detail hides with its row and comes back with it; $
with a search shows dollars and τ keeps the search; a tap on the field at 440 keeps the scale at 1 (16 px); no
sideways overflow of the tools row or the page at any width; no console errors or hydration warnings. Without
JavaScript: no field, no button, all 139 rows.

Bytes (prerendered `/swarm/hub`; the two builds carry different live data, so the totals move with the data):

| | before (3d77218) | after |
|---|---:|---:|
| HTML | 1,946,385 B (gzip 388,234) | 1,888,449 B (gzip 375,247) |
| RSC | 556,983 B (gzip 163,389) | 535,402 B (gzip 155,054) |

From this change alone: HTML +654 B (the field's markup, 354 B, and `class="r-more"` on 20 more rows, 300 B); RSC
+0 B (the table's props are unchanged; the field is drawn by the client component). Still static ISR: `○ /swarm/hub
10m 1y`, `initialRevalidateSeconds` 600.

**Review fixes (dced149).** Two reviews passed the build with minor findings; these were fixed:
- Rows a search sets aside are hidden with a class (`r-out`), not unmounted (`screenerFold` in
  `lib/hub/bittensorScreener.ts`). Before, clearing a search remounted the rows, so an open detail lost its range and
  fetched its history again, and logos faded in again. Each row is now a memoized component, and the filter runs on a
  deferred copy of the text, so a key press redraws only the rows whose class changes.
- The matcher folds τ, accents, full-width digits and zero-width characters (`findFold`); a lone "SN", "#" or
  "subnet" is no search; "subnet 64", "sn-64" and "sn.64" name a number.
- Focus order follows the screen (the search is after the switch in the markup); the 360 px line has the switch and
  the search at the same 52 px height; 20 px under the rows while searching; the clear button only for text and
  without a blur; Enter blurs on touch screens only; early typed text applied; How to read this lists a detail's
  costs only while its row is on screen (`rowOnScreen`).
- Tests: `screenerFold`, `rowOnScreen`, `findFold`, the prefixes, the caption, a server render of the table (10 rows
  on screen, the rest behind Show all, the field empty, no clear button, a quiet status, the switch before the
  search) and a 16 px scan of every rule that can reach the input.

Checked on the build of dced149 (local `next start`, the hub's resolver rules): at 440 x 956 (DSF 3, touch), 360,
1,440, 440 with the page's scripts held while "64" was typed, and 440 without JavaScript, every check passed. A
detail opened on SN51 with 1W picked, then "zqxw" and the clear button: the same row, detail and logo nodes, 1W kept,
no new history request, its 3 cost lines gone during the search and back after. Typing S, N, 6, 4 never showed "No
subnet matches" ("SN" kept the top 10). "subnet 64", "sn-64" and "#064" gave SN64; "HOTFLOAT" gave hoτfloaτ. Tab went
from Sort by to the switch to the search at 440 and 360, and from the switch to the search at 1,440. The last row sat 21 px above the panel's edge at 440 and
1,440. The clear button kept the focus with a tap and a click. No console errors or hydration warnings.

Bytes: the fixes add 0 B to the page. On the same data the server's markup of f19b49d and dced149 is the same length
(157,592 B for the 132-subnet fixture table): only the switch and the search swap places, and no search class is on
the server. The build of dced149 (its own live data): HTML 1,933,111 B (gzip 385,591), RSC 545,501 B (gzip 159,284);
the tools row 1,452 B (1,450 in f19b49d's build; its text moves with the data: the TAO price in the switch's title
and the Sort by options), `class="r-more"` on 129 rows. Against 3d77218 the change is still +654 B of HTML and +0 B of RSC.

**Verify nits fixed.** The verify pass found two spacing nits, both fixed in CSS: the "No subnet matches" line now
has the same 20 px under it as search results (`finding` is on for any search, and the line has no bottom padding of
its own), 23 px from the text to the panel's edge at 440 and 1,440 (9 px before); and on touch screens from 1,024 px
the search is 52 px tall, like the τ / $ switch beside it (same top, same height, checked at 1,024 with a coarse
pointer). Left as they are: on phones the direction can't be flipped for Market cap or Market cap rank (already so
before; the direction button doesn't fit the phone's tools row), and iOS-specific behaviour was checked in Chromium's
iPhone emulation only.

## Dec 16, 2026: Stake flow under Sum of subnet prices, Staking under Supply and halving

Jesus, the same evening: "stakeflow should be under sum of subnets" and "staking should be under supply and halving".
The Bittensor section now reads: announcements, TAO price, Subnet heatmap, Subnet screener, Sum of subnet prices,
Stake flow, Subnet shorts, Supply and halving, Staking, Subnets 30D, Emission share, Deregistration watch, TAO DCA.
Subnet shorts stays right under Stake flow (opening and closing shorts are the pool moves Stake flow counts apart), so
Supply and halving moved down two places and Staking sits right under it. The footer's Sources and method lines follow
the same order (lib/hub/definitions.ts: Stake flow's, the shorts', Supply's, Staking's). No panel changed inside; the
jump chips (News, Price, Subnets, Supply, DCA) are still in page order, and #supply, #flows, #shorts and #staking land
where they did. Tests: hub-bt-order, hub-bt-jump, hub-bt-integration I5, hub-bt-supply (stake flow wiring) and
hub-bt-shorts 11 pin the new order.

## Dec 16, 2026: Shorter wallets

**Asked.** Jesus, Dec 16: "for the shorting tab it would be nice if we could click on the wallet that's shorting (the
big ones) & have a breakdown of their PNL the past 30 days, what they're currently holding". Built from the design
stage's `DESIGN.md` (shorters/design in the session's scratchpad) with its default decisions: chain only, the 10
largest shorters open, the route reads 12, the full address with Copy and no name, label or explorer link, the route's
JSON not indexed, no other data source.

**What it does.** In Subnet shorts, the owner of every row that belongs to one of the 10 coldkeys with the most open
short value (at the panel's own read) becomes a button once the page runs; without JavaScript the owners stay plain text. The server HTML wraps each such
owner in a `span.sh-wo` with the button's box (its padding, margin and the chevron's space, the chevron hidden), so
nothing moves when the buttons arrive. A button opens one detail under its row,
pinned to the table box's visible width: "Wallet", the full address, Copy, Close; up to 5 tiles (Value on the day
block and now with dollars at each block's own TAO price, Change 30D, Price move, Amount change, Shorts P&L if closed);
Holdings with a Now or 30D switch (a composition bar with its shares as text, then the holdings table, folded after 8);
the wallet's Open shorts (folded after 5); a closed "How to read this wallet". A wallet empty on the day block shows 3
tiles (Value with 0 then, Change 30D "New", Shorts P&L) and its 30D option is disabled. Escape or Close shuts it and
puts focus back on the owner. Copy says "Copied" for 2 s through a polite live region; without the clipboard API (an
insecure origin) it selects the address and copies it with the older command, and says "Selected" if that fails. The
open wallet is kept by its address and subnet, never by a row's place: when the hub's refresh reorders the table the
detail follows its row, when that short is gone it moves under the wallet's first row (focus stays on Close if it was
in the detail), and it closes only when the wallet leaves the 10. A new table whose wallets are not all in the answer
makes the next open ask the route again, keeping the answer until the new one arrives. A detail chunk that fails to
load says "Unavailable. Reload the page." The panel's How to read this has the new Owner text.

**Sources.** Only the chain, through the hub's existing hosts (`entrypoint-finney`, `lite` as fallback, `archive`);
`DATA_HOSTS` is unchanged. The page render reads nothing new: the clickable set comes from the shorts read the panel
already makes, which now keeps its finalized hash (`hub-bt-shorts-v2`, still 600 s, tag `hub-bt-shorts`).

**The route.** `GET /swarm/api/hub/shorters` (`app/(swarm)/swarm/api/hub/shorters/route.ts`, nodejs, force-dynamic,
maxDuration 60), no parameters (the handler ignores a query string; POST answers 405). Each distinct query string is
still its own CDN copy, so `?anything` reaches the function every time; the hub's other routes are the same, and this
one was left so. The browser fetches it once per page
copy, on the first open; the answer holds the 12 wallets, every subnet name and price it needs, and the blocks.
- Headers: complete `public, s-maxage=600, stale-while-revalidate=1200`; partial (30D part missing) `public,
  s-maxage=10`; 503 `public, s-maxage=30`; always `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex`.
- It waits at most 9 s for the 30D part, counted from the end of the head read and the snapshot (a slow now read does
  not use up the wait), then answers `complete: false` and lets the reads finish in `after()`. Anything that throws
  answers the 503 with its headers (the route catches it); an answer that cannot be built (a wallet missing from the now
  read) gives the instance's last good answer, else the 503. The
  client retries a failed fetch after 12 s and 30 s, and asks once more 30 s after a partial answer. An instance keeps
  its last good answer for a read that fails.
- Now side: one POST to the public node pinned to the shorts read's hash, 3 + 2Q calls (`System.Account` x 12 and
  `TaoUsdPrice` in one `state_queryStorageAt`, `get_stake_info_for_coldkeys`, `current_alpha_price_all`, and a
  `position` view plus a `quote_close_short` for each of the wallets' shorts the panel's read did not quote), memoized
  per instance by hash.
- 30D side: the day block is the hub's day block convention (`dayBlockFor`: the first multiple of 7,200 after head
  minus 216,000; 9,525,600 for today's reads, Nov 17 10:22 UTC). Its prices are the hub's own day sample
  (`hub-bt-day-v1`, normally a hit). The route reads it through its own view of that entry (`btDayRouteCached` in
  `sources.ts`, same key and tag), which makes no archive read while the instance backs off after a -32004, and through
  a gate (`gatedRead`) that shares a read the page already runs, keeps the last value in memory and, after a failed
  read, waits out the page's own 5 minute retry gap for that block (the two share it). The block hash has the same gate.
  New Data Cache entries, both `revalidate: false`, tag `hub-bt-shorters`:
  `hub-bt-blockhash-v1` (the day block's hash, 1 archive call) and `hub-bt-shorter-30d-v1` (one wallet at one day
  block: free and reserved TAO, the TAO price, alpha per subnet; keyed by day block, coldkey and hash). Missing wallets
  are read together (a small batch loader): one archive POST of 2 calls for up to 12 wallets, through the hub's archive
  limiter (`histPost`), none while the instance is backing off after a -32004. Misses that arrive while a group is
  being read go in the next group right after it; a group from another request that would start within 2 minutes of
  the last group's start is held back (never cached; the client's later ask reads it). A group is decoded with the newest codecs only when they consume every byte and every row's coldkey is one
  asked for; otherwise with the block's own runtime. Today's day block runs spec 491 and decodes exactly with spec
  507's codecs.
- Deregistered subnets (registered again after the day block, from the snapshot's `registeredAt`) count under Amount
  change; Root is valued at 1; holdings under 0.01 τ are one row.

**Shorts at the day block (Jan 14, 2027).** Shorting launched at block 9,729,691, so no day block holds a short until
the day block reaches 9,734,400, which happens from head 9,943,200 (about Jan 14, 2027). From then the group's first POST also
reads the wallets' `Lending.HolderPositions` (still 2 calls), and a second part reads the shorts open then: 1 + S calls
(one `Positions` query and a `quote_close_short` for each of the S shorts open at the day block), in archive POSTs of at
most 20 calls. Today's 12 wallets hold 59 open shorts, which would be 60 calls in 3 POSTs. Shorts P&L becomes the
change in open shorts' P&L since then: the close quotes of the shorts open now less those of the shorts open then. A
short open then and closed since counts its P&L then under Shorts P&L (taken off) and what it returned under Amount
change, so the total stays exact; this is the meaning the code and the How text use, kept until Jesus asks for
another. The branch is behind
`dayBlock >= LENDING_LAUNCH_BLOCK` and is tested with synthetic answers only; it has never run against the chain.

**Reads, measured** (`next start` on this branch, a logging preload counting every request to the chain hosts):
- First ask on a cold instance: 6.3 s, complete. The route's own reads: 1 head POST (25 calls, 11 shorts outside the
  panel's quotes) and 2 archive POSTs (the block hash, 0.4 s; the group of 12 wallets, 2 calls, 1.6 s). Shared with the
  page: the runtime metadata once per instance, and, because this instance's shorts and snapshot entries were older than
  10 minutes, their usual refresh.
- Ask after the shorts read changed: 0.7 s, 1 head POST (25 calls), no archive call (the 12 entries hit).
- Same read again: no chain call (6 ms). Opening 10 wallets in the browser: one fetch, no chain call.
- Per day: head, at most one POST per new shorts read per instance and only when a wallet is opened after the CDN copy
  expired; archive, 2 POSTs (3 calls) per day block plus 2 calls for each group of newcomers (from Jan 14, 2027, plus the 1 + S
  calls above).
- Data Cache: 13 entries for today's day block (1 hash, 12 wallets), 183 to 533 bytes each, 3.5 KB in all.

**Checked against the chain.** An independent reader (positions_of and its own close quotes instead of the Positions
storage and the position view, its own prices at both blocks instead of the day sample, the day block decoded with
spec 491's own metadata, NetworkRegisteredAt for deregistration) read the largest shorter, 5GuRL…RiuaC, at the route's
block 9,737,110 and the day block 9,525,600. Every tile matched at its displayed precision: Nov 17 24.8K τ ($4.75M),
now 21.3K τ ($3.21M), Change 30D -3.43K τ (-13.9%), Price move -3.91K τ, Amount change +471 τ, Shorts P&L if closed
+3.72 τ, 32 open; the totals agree to 1e-11 τ. 5 of the 12 wallets were empty on Nov 17.

**Measured bytes.** Three builds from one Data Cache snapshot, a minute apart (20:55 to 20:57 UTC, no chain read):
the base `31f099b`, the reviewed `4ea3004`, and this branch with the review fixes (gzip 9, brotli 11 and 4; units are
8 KB per object, rounded up):

| object | raw | gzip | brotli 11 | brotli 4 | units br11 / br4 |
|---|---:|---:|---:|---:|---|
| HTML base | 1,906,034 | 373,293 | 234,582 | 321,355 | 29 / 40 |
| HTML reviewed | 1,911,980 | 374,495 | 234,549 | 321,699 | 29 / 40 |
| HTML fixed | 1,913,479 | 374,691 | 234,946 | 322,226 | 29 / 40 |
| RSC base | 580,681 | 166,354 | 116,781 | 147,433 | 15 / 18 |
| RSC reviewed | 585,913 | 167,554 | 117,047 | 147,994 | 15 / 19 |
| RSC fixed | 586,054 | 167,649 | 117,224 | 148,143 | 15 / 19 |

At brotli 11 the growth is within the design's estimate (HTML +0.36 KB against +0.66, RSC +0.44 KB against +0.60) and
no object gains a unit. Raw growth is above it (HTML +7.4 KB against +3.2, RSC +5.4 KB against +2.5): all 25 rows
belong to the 10 largest shorters today, each owner is in the HTML twice (the phone line and the Owner column), and the
review fixes add 1.5 KB raw of owner spans. At brotli 4 the RSC gains one unit (18 to 19): the base sat 23 bytes under
the boundary, so any growth crosses it; the design allowed up to +2 units. An earlier note here said no unit was
gained; that was measured on other data and does not hold. The page's client references now list 38 entries (35
before) with three chunk URLs each, +297 bytes of chunk URLs in the RSC. Not ISR objects: the route answer is 10,217
bytes (5,091 gzip, 4,378 brotli 11) for 12 wallets; the breakdown is a lazy chunk of 15,734 bytes (4,579 gzip, 4,166
brotli 11) loaded on the first open; the page's eager JS grows by 8.3 KB raw, 2.9 KB brotli 11 (the frame, the open
wallet store and the fetch); the stylesheet by 8.6 KB raw, 1.8 KB gzip (these four measured at the build stage).

**Browser.** Chrome against `next start`, 440 x 956 at 3x with touch and 1440 x 900: the largest shorter Now and 30D
with How open, a new wallet, Escape and Close returning focus, Enter opening from the keyboard and Tab entering the
detail; 0 px page overflow; the detail inside the table box (372 px on the phone, 1,036 px on desktop); no table inside
it scrolls sideways; no "n/a", no dash, no gold; 44 px targets on the phone (the whole pinned owner cell, Copy, Close,
the switch, the folds); no console errors; without JavaScript, no button and the plain owners. After the review fixes
(Chrome on this build's prerendered page and a saved route answer): 0 px shift of any column, row or table between the
page without JavaScript and after hydration at 440 x 956 at 3x, 1024, 1280 and 1440 wide (before: the Owner column
12.5 px wider at 1440, every phone owner line 5 px taller); the phone detail's table rows 44 px with 5 px padding
(before: 34 px with none); Copy on an insecure origin selects the address and says "Copied", cleared after 2 s.

**Files.** New: `lib/hub/shorters.ts` (pure: day block, calls, decoders, answer, wallet view, the route's reader),
`lib/hub/sources-shorters.ts`, the route, `_components/charts/ShortWallet.tsx` (client: store, fetch, frame, owner
button, row), `_components/charts/ShortWalletDetail.tsx` (client, lazy), `tests/hub-bt-shorters.test.mjs` (20 tests)
and two fixtures (the probe's answers at 9,736,490 and the real group read at 9,525,600). Changed: `lib/hub/shorts.ts`
(hash, `topShorters`, `SHORTERS_TOP` 10, `SHORTERS_READ` 12), `sources-subnets.ts` (v2), `sources.ts` (exports
`histPost`, `historicalBudgetAt`, `daySample` through `btDayRouteCached`, `dayReadHooks`), `lib/hub/charts/shorts.ts` (wallet tiles and rows, Owner text),
`ShortsTable.tsx`, `ShortsPanel.tsx`, `charts-bittensor.css`, and the guards, cadence and shorts tests.

**Caveats.** Amount change is one lump (trades, transfers, rewards, collateral) valued at today's prices; only the total
change is exact. Shorts P&L leaves out interest charged earlier. Value and Holdings leave out the beta basket and long positions
(on the review's read 5CwM75 held 0.0011 τ in the basket and no wallet held a long), and the How says so. A wallet
under 0.01 τ at the day block shows New ("Under 0.01 τ on Nov 17") in place of a percent of dust. The detail and the
table are separate copies and can be about 30 minutes apart, more when a regeneration fails (the page regenerates after
10 minutes; the route's copy is fresh for 10 minutes and served stale for up to 20 more); the detail's How names its
own blocks. The full holdings of 10 public addresses are one click
away, shown without names.

## Dec 16, 2026: SEO for Bittensor analytics

Jesus: "can we have the website properly SEO for "Bittensor Analytics" or "Bittensor Subnet Analaytics"". The plan
(options A and C: the home page named for the two phrases, plus the cheap technical fixes) is built here. A separate
/bittensor page (B) and a page per subnet (D) are not: B would cost about 35 ISR units a regeneration (brotli 11) at
the hub's window, which the 200,000 a month cap has no room for, and both would split the links that all point at the
root today. Revisit them once Search Console shows how "/" ranks.

**What changed on the hub (joinswarm.ai/).**
- Title (the title tag, og:title, twitter:title, the JSON-LD WebPage name): "Bittensor Subnet Analytics and TAO Price |
  Swarm Data Hub" (57 characters). Was "Swarm Data Hub: BTC Sentiment, Crypto Heatmap, Bittensor".
- Description (meta, og, twitter, JSON-LD): "Free Bittensor analytics: TAO price, subnet screener and heatmap, stake
  flow, subnet shorts, emission share, supply and halving, plus BTC Fear and Greed." (153 characters). Every item is a
  panel on the page; no word about how often the page refreshes.
- h1: "Swarm data hub: Bittensor analytics" (was "Swarm data hub"). It has `text-wrap: balance` (hub.css `.intro h1`),
  so where it takes two lines it breaks after "Swarm data hub:"; without it, 440 to 1,024 px left "analytics" alone on
  the second line. The same two lines and height either way.
- The Bittensor section's h2: "Bittensor subnet analytics". The sidebar, the phone menu, the jump bar's label and
  SECTIONS keep "Bittensor".
- Footer, Sources and method: the Bittensor group is titled "Bittensor subnet analytics" and opens with a Covers line:
  "TAO price in USD or BTC; each subnet's price, market cap, volume and flow (Subnet heatmap, Subnet screener); Sum of
  subnet prices; Stake flow; Subnet shorts; Supply and halving; Staking; Emission share; Deregistration watch; TAO DCA."
  (`COVERS` in lib/hub/definitions.ts, the plan's exact copy; every name is a panel title, in the page's order). Two
  panels are not named: Bittensor announcements (it shows only with posts) and Largest subnets, 30 days (between
  Staking and Emission share). Adding "Largest subnets, 30 days; " would make the line 259 characters, past the 244
  that tests/hub-bt-blank.test.mjs allows a footer line, so naming it means shortening the line elsewhere: Jesus's call.
- JSON-LD (page.tsx `jsonLd(renderedAt)`): the WebPage is about Bittensor (`{"@type": "Thing", "name": "Bittensor",
  "sameAs": "https://www.bittensor.com/"}`), mentions TAO, Bittensor subnets and Bitcoin, is published by the Swarm
  organisation, carries the keywords "Bittensor analytics, Bittensor subnet analytics, TAO price, subnet screener,
  subnet heatmap, subnet shorts" and `dateModified`, the render's own time (the same `renderedAt` as
  `data-rendered-at`, a timestamp, no words). The hub's copy of the WebSite node has `alternateName` ["joinswarm.ai",
  "Swarm Data Hub"]; design-lab/landing/swarm-site/structured-data.json is unchanged, so /join keeps ["joinswarm.ai"].
  www.bittensor.com is named only, never read and never a link; tests/hub-guards.test.mjs lists it with that note.
- og and twitter: Next merges metadata shallowly (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/
  generate-metadata.md, "Merging"), so the page's openGraph and twitter objects had replaced the layout's and the hub's
  head had no og:site_name, og:locale, og:type or twitter:creator. The page now repeats them: Swarm, en_US, website,
  summary_large_image, @JesusMartinez.
- The (swarm) layout also declares /brand/swarm/icons/app-icon-512.png (512 x 512, an existing file) as an icon, for
  search results' favicon (Google wants one larger than 48 px). If no favicon shows in results a few weeks after
  indexing, add a 192 x 192 copy.
- The newest Discord announcement's first line was an h4, so the page's outline carried Discord's wording. It is now a
  `div` with the same class (`an-hl`): the same computed style and size (checked side by side in Chromium at 390 and
  1,440), still the article's label. A div, not a p, because tests/hub-shell.test.mjs keeps a panel's paragraphs to
  its meta, source and status lines.
- The Fear & Greed panel's h3 holds one title per view (the checked view's shown) and read "Fear & GreedPerpsETH/BTC"
  to a crawler. A space now sits between the three spans (SentimentSection.tsx), so it reads "Fear & Greed Perps
  ETH/BTC". The space is never drawn: in the h3's line it falls at the line's start or end, where it collapses, and on
  phones the h3 is a flex row, where a space between items is dropped. Checked in Chromium for each view at 320 to
  1,440 px: the h3's box and the shown title's box are the same with and without the spaces.

**What did not change.** Every section, panel and their order; the sidebar and menu labels; the share card and its
alt text; /join (public/swarm-site/index.html has no diff on this branch, sha256 6dbcbbdb..., and a local `next start`
served it with those bytes; the optional "Free Bittensor analytics" footer link on /join is not added, Jesus has not
decided). No test pins /join's bytes: the Year End Sale's end (Jan 1, 2027, ship-ended.mjs then build-swarm-site.mjs)
and that footer link will rebuild it. tests/hub-seo.test.mjs checks instead that the hub adds "Swarm Data Hub" in its
own copy of the graph and writes nothing into the shared structured data; martinezaccess.com (app/robots.ts,
app/sitemap.ts, app/(site), components and next.config.ts have no diff). This branch's final build against a build of
the start (31f099b): of the server and static output files, 458 are byte-identical and 102 differ only by the build id
that every build writes (the (site) pages, robots and sitemap of both hosts, the Swarm 404, the og image among them).
The rest are the hub's own: its HTML, RSC and segments, its two server chunks, its client manifest, and the new CSS
chunk with the h1's balance rule, which only the hub links. `next start` with Host www.martinezaccess.com: `/`
200, `/robots.txt` and `/sitemap.xml` 200 with the built bodies (sha256 7974da4e... and 08b48a45...), `/swarm` and
`/swarm/hub` 307 to https://www.joinswarm.ai/. With Host www.joinswarm.ai: `/` 200 with the new title, `/tao` 307 to
/#bittensor, `/join` 200 with the same bytes as the file, `/sitemap.xml` 5 URLs, an unknown path 404 with
`x-robots-tag: noindex`.

**Left out, and why.**
- The plan's own fix for the Fear & Greed h3 (the other two labels out of the h3, or `hidden`): `.swarm [hidden]` is
  `display: none !important` in swarm.css, so `hidden` would keep the Perps and ETH/BTC titles from showing, and
  moving them out of the h3 changes the head's layout. The space between the spans (above) fixes the text instead.
- Lazy heatmap logos: not done. HeatLogo is shared with the Crypto heatmap in the first view, and its comment records
  that the logos load at once on purpose (they are the panel).

**Bytes and ISR units** (the prerendered `/swarm/hub`, 8 KB units per object rounded up, HTML plus RSC; the plan's
sizes.mjs). Two separate builds never hold quite the same data: the review built the start and this branch back to
back on one shared cache and the start came out larger (Stake flow's archive day count had moved between them). So the
change is measured inside one build: this branch's final build (19:42 UTC), against the same two files with the
start's copy put back by a script (the start's head tags and JSON-LD, h1, h2, footer group title, no Covers line, and
the Fear & Greed h3 without its spaces). Same data on both sides, so the difference is this change alone:

| | the start's copy | this branch | added |
|---|---:|---:|---:|
| HTML raw | 1,907,390 | 1,909,629 | +2,239 |
| HTML brotli 11 | 233,701 (29 units) | 234,893 (29) | +1,192 |
| HTML brotli 4 | 320,940 (40 units) | 321,676 (40) | +736 |
| RSC raw | 581,113 | 582,246 | +1,133 |
| RSC brotli 11 | 116,694 (15 units) | 116,774 (15) | +80 |
| RSC brotli 4 | 147,812 (19 units) | 147,879 (19) | +67 |
| **units a regeneration, brotli 11** | **44** | **44** | 0 |
| **units a regeneration, brotli 4 (wire)** | **59** | **59** | 0 |
| gzip 6, units | 68 | 68 | 0 |

ISR writes a month: unchanged by this change. Brotli at quality 11 moves by a few hundred bytes with where strings
land: the review measured the same way on its own build (before the Fear & Greed spaces) and got +747 B at brotli 11 and
+220 B at brotli 4; the units were the same. The wire reading is now 59 with or without this change, because the data
grew: the RSC at brotli 4 passed its 18 unit line (147,456 B) on its own (147,812 B without the change). The plan's 57
and this stage's first 58 were earlier data. Room left before the next unit, after the change: brotli 11 HTML 2,675 B,
RSC 6,106 B; brotli 4 HTML 6,004 B, RSC 7,769 B.

Still static ISR: `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600; tests/hub-guards and tests/hub-cadence pass.

**How the heads wrap** (local `next start`, Chromium, the hub's resolver rules, the API aborted; screenshots in the
build stage's shots folder):

| width | h1 lines | page head added | h2 lines | Bittensor head added |
|---:|---:|---:|---:|---:|
| 320 | 2 | +25 px | 2 | +47 px (the Updated stamp under the title) |
| 390 | 2 | +25 px | 1 | +21 px (the stamp under the title) |
| 440 | 2 | +25 px | 1 | +21 px (the stamp under the title) |
| 768 | 2 | +37 px | 1 | 0 |
| 1,024 | 2 | +37 px | 1 | 0 |
| 1,440 | 1 | 0 | 1 | 0 |

Nothing overlaps (the h2 and the stamp, the head and the jump bar, the h1 and the sidebar or the next section), no
horizontal scroll, no console errors; without JavaScript at 390 the same.

Re-checked after the review's fixes, from disk (Chromium with the hub's resolver rules; every request answered from
the final build's files or aborted, no server, no data read) at 320, 360, 390, 440, 768, 1,024, 1,280 and 1,440 px:
the h1 reads "Swarm data hub:" then "Bittensor analytics" up to 1,024 px and is one line at 1,280 and 1,440, at the same
height as without the balance rule, so the table above holds. For each Fear & Greed view the h3's box and the shown
title's box are identical with and without the spaces, and the shown title is "Fear & Greed", "Perps" or "ETH/BTC".
One h1, the new title, no horizontal scroll, no page errors (the only failed loads were the two the harness aborts
without a server: the page's HEAD freshness check and /swarm-analytics.js); without JavaScript at 390 and 1,440 the
same.

**Tests.** tests/hub-seo.test.mjs (new): the exact title, description, keywords, h1, h2 and Covers line, their lengths
and the site's rules (no dashes, no banned words, a strict no cadence list), og and twitter carrying the layout's
fields, the 512 px icon, the footer group, the JSON-LD in page.tsx (jsonLd() writes into nothing it imports from the
shared structured data), the Fear & Greed h3's spaces and the h1's balance rule, and on a build: one title, h1,
canonical and JSON-LD that parses, every `@id` resolving, no rating, review, product, dataset or app types,
`dateModified` equal to the render time, the hub's WebSite equal to the shared file's plus "Swarm Data Hub" once,
Organization and Person as the shared file has them, and the Fear & Greed h3 reading "Fear & Greed Perps ETH/BTC".
Updated: hub-no-whale-tracker (the title ends "| Swarm Data Hub"), hub-shell (h1, the footer group's title),
hub-bt-order and hub-bt-integration I5 (Covers first, 48 lines), hub-guards (www.bittensor.com), hub-discord (the
headline's div).

**What only Jesus can do** (from the plan; if the October Search Console steps were done, skip to step 2 and tell us
what Search Console's Pages report says):
1. Google Search Console, Domain property (15 minutes): search.google.com/search-console, then Add property, then
   Domain, then `joinswarm.ai`. In October the DNS was at Cloudflare: use "Start verification" through Cloudflare, or
   add the `google-site-verification=` TXT record at `@` in Cloudflare DNS, then click Verify. Never delete that record.
2. After we say the change is live (5 minutes):
   - Sitemaps: submit `https://www.joinswarm.ai/sitemap.xml` (it should read Success, 5 URLs).
   - URL Inspection: `https://www.joinswarm.ai/`, then Test live URL, then Request indexing. Do the same for
     `https://www.joinswarm.ai/join`.
3. Bing Webmaster Tools (5 minutes): bing.com/webmasters, then Import from Google Search Console, then tick
   joinswarm.ai. Submit the same sitemap and URL. Bing also feeds DuckDuckGo and other search tools.
4. Links (the part that moves rankings over months):
   - X: put `https://www.joinswarm.ai/` in the profile's website field, or this line in the bio: `Free Bittensor
     analytics: joinswarm.ai`. Pin a post about the hub. X links are nofollow, but they bring discovery and brand
     searches.
   - YouTube, both channels: add a channel link titled "Free Bittensor analytics" to `https://www.joinswarm.ai/`. On
     every Bittensor video, put this as the first line of the description: `Free Bittensor subnet analytics:
     https://www.joinswarm.ai/`. A video walking through the hub (subnet screener, heatmap, shorts) can show up in
     Google's video results.
   - Use the root URL wherever search engines read it. `/tao` is a temporary redirect to a fragment, which is fine to
     say out loud but passes nothing.
   - Discord: announce it; Discord is behind a login, so it has no search value.
   - Ecosystem directories that already show up in these results (for example bittensor.co.in/ecosystem): ask for an
     honest free listing as "Swarm Data Hub, free Bittensor subnet analytics". Podcast and guest show notes count too.
   - Do not buy links, use paid "best tools" placements, or post member counts or claims.
5. Report back after 2 weeks and again after 6: Pages (indexed or not, and the reason), and Performance filtered to
   queries containing "bittensor" (impressions, average position).

After the deploy, one curl of `https://www.joinswarm.ai/` should show the new title, description, og:site_name,
twitter:creator, one JSON-LD that parses, the h1 and the h2, with the `age` header climbing past 300 (ISR intact);
paste the JSON-LD into validator.schema.org.

Commits: da065fc (title, description, og and twitter, icon), 61ad45d (h1, h2, footer group, Covers), 9edc338
(JSON-LD), ba8b3cf (the Discord headline), 55b5c04 (a test fix: the footer group's markup), then the review's fixes:
0f08979 (the Fear & Greed h3's spaces, the h1's balance, definitions.ts comments, hub-seo without the /join pin) and the
notes commits after it.

## Dec 16, 2026: Stake flow 30D and 90D after deploys

Branch `hub-flowdays` (from `3087ea7`, main with PR 22). Not pushed, not merged.

**Asked.** Jesus, Dec 16, 2026: "Stake flow is broken. No data". PR 22 brought 1D and 7D back. Two things were left
in 30D and 90D.

**Cause A: after every deploy, 30D and 90D were dark for 10 minutes or more.** `/swarm/hub` is static ISR (600 s), so
the first page a deploy serves is the one its build prerendered. That prerender does not see the Data Cache (Vercel's
docs: the cache "is not updated at build time"; the build's own page shows it), so it read the 6 day blocks one pass
allows (`NET_PASS_BLOCKS`) and shipped "6 of 91 day blocks in" with 30D and 90D off. Vercel served that page until the
first regeneration. From the diagnosis's curls of www.joinswarm.ai (build `iKVVZt3m-vbRCR7Lrqu7m`, `3087ea7`):

| Fetched (UTC) | Cache, age | Page made | etag | Bytes | 30D and 90D |
|---|---|---|---|---:|---|
| 14:02:15 | HIT, 206 s | 13:58:49, the build | `eab4f3029f1f52eee6b868916695544b` | 1,900,782 | 6 of 91 day blocks in, both off |
| 14:12:23 | HIT, 185 s | 14:09:18, a regeneration | `2589ue2znf158d3` | 1,924,299 | 91 of 91, both whole |
| 14:22:40 | HIT, 186 s | a regeneration | `24zxx0k460158h9` | 1,924,449 | 91 of 91, both whole |

The first regeneration, one pass of at most 6 new reads, had all 91: the runtime Data Cache kept every
`hub-bt-net-day-v1` entry across the deploy (the key is stable, `lib/hub/cached.ts` pins it). Only the build could not
see them.

**Cause B: shorted subnet days were left out.** Day blocks held no Lending books, so a day pair counted a pool miss only
up to 1% of that day's flow. On the newest day (block 9,727,200 to 9,734,400) that left out 8 shorted subnets, SN28,
35, 77, 83, 92, 95, 132 and 135: -1,206.73 τ of the day's -6,402.74 τ. SN28's -799.97 τ day had a 64.83 τ miss, and
Lending's `ShortLiftTotal` plus `ShortProceedsTotal` moved 64.81 τ: its shorts' lift and sale. SN14 was next: its first
short opened between 9,734,805 and 9,735,332, and to 9,735,332 its flow was -7,209.29 τ with an 88.08 τ miss (1.22%),
so the next day pair would have left it out.

**The diagnosis, checked.** Both causes reproduce, on the chain and in the live captures. Where it was wrong or short:
- The Lending books do not always explain the whole miss. The pool's unbooked change equals minus the change of
  `ShortLiftTotal` plus `ShortProceedsTotal` within 0.1 τ for 11 of the 12 subnets with books on the newest day, but
  SN66 is 0.48 τ off, and SN14's partial day 48.10 τ off (its books moved 39.98 τ of the 88.08 τ). So the books decide
  whether a subnet counts (a position open at either day block, the 1D and 7D rule); matching the books only lets a
  shorted subnet vote in the guard, never decides its flow.
- The 1 τ floor changes 1D and 7D too (the same check), so it is not optional there: `hub-bt-recent` moves to v7, and no
  v6 entry's lists (made under the old rule) are shown after a deploy. The live 1D at 14:22 (9,728,313 to 9,735,512)
  had SN74 under "Left out" on a 0.18 τ miss.

**What changed.**
- **The seed** (`lib/hub/netDaySeed.ts`, written by the new `scripts/build-netday-seed.mjs`): the 92 day blocks of
  `netPlan` at head 9,735,739 (9,079,200 to 9,734,400: 30D's anchor day, the 30 and 90 day pairs, the day block before
  them), each exactly the entry the hub's own read keeps (the same `readNetAt` keys and codecs, `netDayOf`), with its
  block hash and read time. Read from archive.chain.opentensor.ai from 14:30:12 to 15:00:33 UTC, one block every 20 s
  (3 a minute, no -32004), decoded with runtime 507's metadata from the head (entrypoint-finney, head hash
  `0xe81348103c134e0e04b2cf01dd7e0c87b6cf54dbb0b565bc10243f08a49ab06e`). Before writing, the script checks every plan
  block is in, every entry passes `checkNetDay`, block times increase, every day pair stands, and before shorting every
  subnet's pool balances within 0.05 τ on every day. 764,606 bytes, server only: `lib/hub/sources.ts` alone imports it (since moved to `lib/hub/sources-net.ts`, fix round below).
- **The loader** (`lib/hub/sources.ts`): each day block is looked up in the seed first (parsed and checked once per
  instance; an entry that does not check is read from the archive instead, never mended), then this instance's copy,
  the Data Cache, a read. The build's prerender and every cold instance have all 91 day blocks without a lookup or a
  read. Day blocks newer than the seed are read first, oldest first, so a pass that cannot read them all leaves only
  the newest out; 30D and 90D then show the newest whole window up to 7 day blocks earlier (14 since the fix round below; `NET_FALLBACK_DAYS`, How:
  "Newest day blocks: 3 up to 9,756,000, not read yet"), never a window with a hole. The server log warns when the seed
  is more than 6 day blocks behind the plan. Refresh it with `node scripts/build-netday-seed.mjs` (about 20 s a new day
  block) before a deploy, at least every 6 days: a build reads 6 newer day blocks at most.
- **`hub-bt-net-day-v2`** (never expires, tag `hub-bt-net-day`): from shorting on (block 9,729,691), a day block's read
  also takes `Lending.SyntheticOutstanding`, `LongLiftTotal`, `ShortLiftTotal` and `ShortProceedsTotal` for netuids 0 to
  160 in the same `state_queryStorageAt` (1,293 keys, still one historical block). The blocks before shorting keep
  `hub-bt-net-day-v1` (unchanged, never read again). A v1 entry of a block from shorting on is never paired.
- **A day pair uses the 1D and 7D rule** (`lib/hub/subnetFlows.ts` `classifyMiss`, `flowGuard`; `lib/hub/supply.ts`
  `dayPair`): a subnet with a position open at either day block counts whatever its miss; one without counts when its
  miss is at most 1 τ or 1% of the day's flow, else it is left out of that day. The day stands when the subnets with no
  position, plus those whose miss their short books explain (`shortsExplain`, within 1% of the books' change, 0.05 τ at
  least, no long open), mostly balance: the guard still has subnets to judge by when most carry shorts.
- **1 τ floor** (`FLOW_OFF_FLOOR_RAO`) on every window. How to read this: "Pool off, position open: SN28 1 day, ...;
  counted", "Pool off, under 1 τ or 1% of flow: SN74 1 day; counted", and "Left out: ...: pool off by over 1 τ and 1% of
  the day's flow, no position open" only when there is one. A 1D or 7D window where every compared subnet has a
  position open is logged.
- `/swarm/hub` stays `○ 10m 1y`, `initialRevalidateSeconds` 600; every cached entry the render reads is at 600 s or
  more (`hub-bt-net-day-v2` never expires).

**Numbers** (the windows ending at day block 9,734,400):

| | PR 22, live at 14:22 UTC | Now |
|---|---:|---:|
| Newest day, left out | 8 subnets, -1,206.73 τ | none |
| 30D net flow, 9,518,400 to 9,734,400 | -170,581.27 τ | -171,788.00 τ |
| 30D stake in, stake out | +19,693.71 τ, -190,274.98 τ | +19,699.64 τ, -191,487.65 τ |
| 90D net flow, 9,086,400 to 9,734,400 | -409,948.56 τ | -411,155.29 τ |

The new 30D and 90D equal every subnet's `SubnetTaoFlow` change summed day by day, decoded by hand from the archive's
answers (a separate script with its own keys and decoding), to the rao: -171,788.001991307 τ and -411,155.292388952 τ.
Both are the live numbers plus exactly the 8 subnets' -1,206.728053389 τ. Every one of the 91 day pairs stands.

**Tests.** `tests/hub-bt-netday-seed.test.mjs` (new): v2's keys and decoding against the seed script's own archive
answer for 9,734,400 (`tests/fixtures/hub/bt-net-day-9734400.json.gz`) and the shorts fixture's read of the same block;
a runtime without Lending refused; the seed's blocks equal the plan at its head, hashes and read times present, block
times a day apart, books exactly from shorting on, every pair standing; the seed equals the other recorded reads of the
same blocks (hashes, network values, every subnet's counters); 30D and 90D rendered from the seed alone (no Data Cache)
whole, 91 of 91, equal to every subnet's flow; a seed 1 to 7 day blocks behind shows the window that many days
earlier, 8 behind is not whole; the loader's order. `tests/hub-bt-flows-shorts.test.mjs`: the newest day pair with
the books (the 12 subnets with a position open counted, and SN74, with none, by the 1% rule: its 0.18 τ miss is 0.09% of
its +207.46 τ day; none left out, -6,402.74 τ to the rao), SN14 counted in the pair that holds
its short (`tests/fixtures/hub/bt-flows-sn14-2026-12-16.json`, block 9,735,332), the guard with 63 to 67 of the 125
clean subnets shoved off (holds by the 11 shorted subnets the books explain; fails at 68). `tests/hub-bt-flows.test.mjs`:
the floor to the rao. `tests/hub-guards.test.mjs`: the seed is pure data and only `lib/hub/sources.ts` imports it.
`tests/hub-bt-supply.test.mjs`, `tests/hub-cadence.test.mjs`, `tests/hub-bt-blank.test.mjs`: the keys.

**Checked** (local, the build of `fec3719` at 15:07 UTC, head 9,735,744):
- Build: `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600. A build from no `.next` at all and a second one whose
  cache held no `hub-bt-net-day` entry both prerendered "Day blocks in 31 of 31" and "91 of 91", 30D -171,788.001991307
  τ and 90D -411,155.292388952 τ. No -32004.
- Deploy: a fresh `next start` with the Data Cache emptied first. Its first answer was the build's prerender
  (`x-nextjs-cache: HIT`, byte for byte), 30D and 90D whole, 91 of 91. Nothing wrote a `hub-bt-net-day` entry while it
  ran.
- Chrome at 1440 and at 440 by 956 (3x), every window: 1D -7,629 τ (9,728,545 to 9,735,744), 7D -45,757 τ, 30D
  -171,788 τ, 90D -411,155 τ, the last two equal to the hand sum. No n/a, no dash, nothing wider than the page (the
  closed table scrolls inside its own box), no console errors.
- Bytes: HTML 1,905,503 and RSC 585,044. Live `3087ea7` at 15:06 UTC, a regeneration: 1,926,737 and 596,611 (its
  build's own page, with 30D and 90D off: 1,900,782). The four Stake flow windows in the RSC: 55,726 bytes, 55,753 live.
  The seed is in no client chunk and not in the HTML or RSC (searched for its oldest block hash and its raw values).

### Fix round (same day): the seed kept current, loaded only by the page, and the review's findings

Two reviews of `fec3719` (one against the chain, one of the code) found no blocker. What they found, and what changed:

- **A refresh of the seed broke `npm test`.** The tests pinned today's seed (92 blocks, 9,079,200 to 9,734,400, the
  30D and 90D nets). Now every rule on `lib/hub/netDaySeed.ts` is derived from its own head (`netPlan(META.head)`):
  the blocks, the grid, hashes and read times, the books exactly from shorting on, every pair before shorting standing
  within 0.05 τ. Today's exact numbers moved to a frozen copy, `tests/fixtures/hub/bt-net-day-seed-2026-12-16.json.gz`,
  and a block the module shares with it must be the same line. `--head` now records that block's real hash (from
  entrypoint-finney; it had written an empty one). Proof: in a scratch copy the script rewrote the seed at head
  9,728,539 (9,072,000 to 9,727,200, one new archive read, hash `0x48ff3842...28ccd`) and the whole suite passed on it.
  **To refresh:** `node scripts/build-netday-seed.mjs`, then `npm test`. Nothing else.
- **Nothing forced a refresh.** `npm test` now fails once the seed is more than 6 day blocks (`NET_PASS_BLOCKS`) behind
  today's plan, with the command to run (`supply.ts seedBehindAt`, estimated from the newest seeded block's time at 12 s
  a block, so it errs early). A build with an older seed logs an error naming the script. And `NET_FALLBACK_DAYS` is 14
  (was 7): with the seed up to 14 day blocks behind (up to 20 when the build's own 6 newer reads succeed), the first page after a deploy still shows whole 30D and 90D
  windows, older, named in How ("Newest day blocks: K up to X, not read yet"), until the first regeneration reads the
  newest from the Data Cache. The seed was 0 day blocks behind at this commit; the next day block, 9,741,600, falls
  due about 10:32 UTC on Dec 17, so the test fails from about Dec 23 (a seventh newer day block) unless the seed is
  refreshed first.
- **The 765 KB seed was bundled into three API routes** (live, logo, subnet history) that share `lib/hub/sources.ts`.
  The day-block loader (`getBtNet` and its cache entries, unchanged keys) moved to `lib/hub/sources-net.ts`, which only
  the hub page imports, and loads the seed with a dynamic `import()` on `getBtNet`'s first call. Measured on the build:
  the seed is one server chunk (763,489 B) in the page's file trace only; the traces of the live, logo and subnet
  history routes no longer hold it, and neither `.next/static`, `hub.html`, `hub.rsc` nor the segments name it.
  `tests/hub-guards.test.mjs` allows only that one import, only the page as the loader's importer, and none of the
  loader in `lib/hub/sources.ts`.
- **The loader was tested only by source text.** `tests/hub-bt-netday-loader.test.mjs` now runs `lib/hub/sources-net.ts`
  in Node (module hooks in `tests/hub-node-hooks.mjs` stand in for Next's `unstable_cache` and `after`, and a stand-in
  archive answers the recorded block 9,734,400): the seed answers every block with no Data Cache lookup and no read; a
  newer block that misses is looked up under `hub-bt-net-day-v2` and read with the books in one storage call (1,293
  keys); the newer blocks are looked up oldest first; a cold instance 9 day blocks behind gets its back blocks from the
  seed, none twice. The pure parts moved to `supply.ts` (`netReadOf`, `netLookupOrder`, `fallbackBlocks`). All 10 loader
  mutants tried fail a behavioural test, as do the two that had survived (the guard's tie, a long-only position).
- **The script's pacing** applied only to the hash call. Every archive POST now waits 20 s after the one before.
- **1D and 7D's guard** judged only by subnets with no position. `hub-bt-recent-v8` reads `ShortLiftTotal` and
  `ShortProceedsTotal` at each window end in the same calls, and a shorted subnet whose miss its short books explain
  votes in the guard, as in the day pairs. On today's 1D (9,727,606 to 9,734,805) 11 of the 13 shorted subnets are
  explained; with 62 of the 124 clean subnets shoved off the window still shows (62 and 11 for, 63 against), where v7
  hid it.
- **Back blocks** were added even when the newest day block was in, and could repeat a monthly block (from about Apr
  2027). Now only while the newest waits, never one twice, block ascending.
- **Text.** The newest day pair has 12 subnets with a position open, and SN74 (none) counts by the 1% rule. SN14's
  -7,209 τ counts in the pair that holds its short while a position is open at either day block, or if its miss stays
  within 1 τ or 1% of the day's flow. **A short opened and closed between two day blocks** leaves no books at either:
  that subnet's day then counts only by the 1 τ or 1% rule and can be left out ("Left out" in How names it, never a
  wrong number). The script prints such a day, and a gap day after shorting, instead of refusing to write.
- **Not done:** the day pair 9,734,400 to 9,741,600 can only be checked once 9,741,600 is final (after about 10:32 UTC,
  Dec 17): five subnets (SN5, 41, 60, 68, 116) opened positions after 9,734,400, so one closing before 9,741,600 at a
  profit or loss over 1 τ and 1% of its day would be left out of that day.

## Dec 16, 2026: Quick subnet search

Jesus, with a reference screenshot of a subnet list's search field and its "/" key hint: "is there a way we can like
how a tab on the top so i can just search subnets really fast if I need to or on the side that takes me to the subnet
screener"

**What it is.** One search, reachable from anywhere on the page without scrolling, that takes you to a subnet's row in
the Subnet screener with its detail open (`QuickFind.tsx`, a client component in the sidebar's header element right
after the logo; `quickFindStore.ts`; `ScreenerTable.tsx`; `quick-find.css`). No new route, request, host or stored
value, and nothing in the page's metadata, H1, footer or other panels changed.

**From 1,024 px.** A field in the sticky sidebar under the logo: 40 px tall (44 on touch screens), "Search subnets" as
its hidden label and its placeholder, and a "/" key hint at its right end (hidden while focused or filled). Its results
drop down under it, 360 px wide and fixed to the window, so the sidebar's own scroll box never clips them; they follow
the field on a resize or a sidebar scroll. Focus opens it with "Open the screener" highlighted, Escape clears and
closes it, and a click elsewhere closes it.

**Under 1,024 px.** A 44 x 44 search button in the top bar, before Join Swarm and Menu; the bar stays one 56 px row.
Under 400 px the logo is 108 px wide (120 above; narrower phones under Review fixes), so at 390 px all four fit: logo
16 to 124, button 149 to 193, Join Swarm 201 to 305, Menu 313 to 374. A tap opens a sheet over the top of the screen
(an auto popover; a scrim inside it dims the page below) and focuses its field in the same tap, so the iPhone keyboard
opens at once. The results are under the field and fit above the keyboard (the visual viewport's height). Escape, a
tap outside, the close button (44 x 44) and a choice close it; the focus goes back to the button, unless a subnet was
chosen (its row takes the focus). The field is 16 px, so iOS Safari does not zoom in.

**"/" anywhere.** It focuses the sidebar field, or opens the sheet under 1,024 px. It is ignored while typing in a
field (input, textarea, select, contenteditable), with Ctrl, Alt or Meta, during an IME composition, and when the page
already handled the key (`isSlashKey`).

**Matching** (`parseQuick`, `quickMatches`). The text is folded like the screener's own search (`findFold`: case,
accents, full width forms, τ read as t), then spaces and punctuation are dropped. A number in any form ("64", "sn64",
"SN 64", "sn-64", "#64", "subnet 64") puts that subnet first; a bare number also matches names that contain it. Then
names that start with the text, then names that contain it, each group by market cap rank. At most 8, then "Open the
screener", always last. Nothing typed: only "Open the screener". No match: "No subnet matches" over it. Each row has
the screener's logo (`ScreenerLogo`, the same logo route), the name, SN and the number, the price in τ and the 1D
change in the screener's formats and colours (`moneyText`, `changeCell`). Labels and numbers only, and no gold.

**How it finds the rows.** There is no second list. The screener publishes its own live rows to the store
(`publishQuickRows(items)`, the same array, never copied), and the search reads them only while it is open
(`useQuickRows(live)`); the server render has no subnet in it. A choice goes back through the store (`quickGo`), and
the screener (`onQuickGo` in `ScreenerTable.tsx`):
1. shows the row (behind Show all or set aside by a search, it sets its own search to `SN64` style text; a filter an
   earlier choice set is cleared once the row shows without it, `goFind`);
2. opens its detail;
3. waits for its deferred search to catch up;
4. lands it (`landPlan`, `landRow`): the panel's head, search and column labels with the row under them when they
   fit, else the row 12 px under the sticky bars (the top bar under 1,024 px and the Bittensor tabs);
5. focuses the row's subnet button;
6. marks the row for 1.6 s (`data-hit`: a fade, or a plain tint under reduced motion).
"Open the screener" sets the screener's search to the text, if any (with nothing typed it clears a filter the quick
search set, never the reader's own), and brings the panel into view. The URL never
changes. Typing in the quick search redraws only `QuickFind`; the screener redraws only on a choice.

**Accessibility.** The ARIA combobox pattern: the field is a combobox (`aria-expanded`, `aria-controls`,
`aria-activedescendant`) and the results a listbox of options. The first row is highlighted by default, the arrow keys
move it (wrapping) and Enter takes it; pressing a row never takes the focus from the field. A polite live region gives
the count ("1 subnet matches", "8 subnets match", "No subnet matches"). Once the page runs the button says it opens a
dialog. The field, the button and the close button show focus rings for the keyboard; after a tap or a click the focus
moves without one.

**Without JavaScript.** The sidebar shows a link, "Search subnets", to #screener in place of the field, and the top
bar's button is a link to #screener, so neither is a dead control. `html[data-js]` (set before paint) swaps them, so
nothing shifts.

**Tests.** `tests/hub-qsearch.test.mjs` has 16:
1. number forms;
2. names and ranking, with spaces and punctuation set aside only from the start of a word;
3. agreement: over 400 queries, the quick search gives the same subnets as the screener's own search;
4. the limit of 8 and empty queries;
5. the "/" rules;
6. the store: the screener's own array, each new one told once, choices only while it listens;
7. the screener's search after a choice (`goFind`);
8. the combobox's keys (`quickStep`), nothing during an IME composition;
9. landing (`landPlan`);
10. the screener's wiring;
11. the component's source: nothing fetched or stored, the combobox, the scrim, focus rings for the keyboard only;
12. the results' markup (`Results`): Open the screener last, one highlighted row, the screener's formats;
13. the server markup: no subnet, links without JavaScript, the search landmark, under 1,550 B;
14. the sidebar order;
15. the styles: no gold and no colour of their own, 16 px fields, 44 px targets, the narrow top bar, the scroll lock,
    the popover fallback, reduced motion;
16. on a built page: no subnet list added to the HTML or the RSC payload, and `initialRevalidateSeconds` 600.
`tests/hub-bt-screener-find.test.mjs` maps the new import for its server render of the table, checks the field's new
name and landmark, and has one new test for spaces and punctuation in the screener's own search.

**Checks (first round).** These ran on a local `next start` of this branch, in Chrome with the hub's resolver rules
(nothing else reached). 93 passed at 440 x 956 (DSF 3, touch), 390 x 844 (DSF 3, touch), 1,023, 1,024 and 1,440 x 900
(DSF 2), without JavaScript at 440 and 1,440, and under reduced motion.

At 440:
1. Tapping the button, typing "chu" and tapping Chutes SN64 opens the row at 100 px. The bar ends at 56, the Bittensor
   tabs sit under it, and the row is not covered. It is marked and focused, the sheet is closed and the URL is
   unchanged.
2. Hippius SN75, outside the top 10, lands the same way, with the screener's search set to SN75.
3. Escape, the close button and a tap outside each close the sheet and give the focus back to the button.
4. "zqxw" gives "No subnet matches".
5. "64", "sn64", "SN 64", "sn-64" and "#64" all give Chutes first.
6. Open the screener with "chu" sets the screener's search; with nothing typed it just goes to the panel.
7. ArrowDown then Enter takes the second row.

The same passed at 390.

At 1,023 the button shows and the field does not. "/" opens the sheet, and "64" then Enter lands on SN64.

At 1,024 and 1,440 the field shows and the button does not, and "/" focuses the field. At 1,440:
1. "ta" gives Targon, TAOstatus, Tag101, Vanta, iota, Data Universe, AdTAO and Instant, then Open the screener, with
   "8 subnets match".
2. The arrows move the active descendant and wrap.
3. Escape clears and closes, and a click outside closes.
4. "/", "64" then Enter lands on SN64 at 44 px.
5. "/" typed in the screener's search stays there, and Ctrl+/ does nothing.

At every width:
1. No computed colour of the search is gold.
2. Nothing overflows sideways (scrollWidth equals innerWidth) at these widths. Under 390 it did; see Review fixes.
3. There are no console errors.
4. CLS is 0.0063 at 440 and 0.0001 at 1,440, the same with nothing stored and with $ and both heatmaps' Bubbles view
   stored. None of it comes from the search or the top bar: the only shift source is `.snt-mac` in Market sentiment.

Under reduced motion the row is marked with no animation and unmarked after 1.6 s.

**Bytes.** Prerendered `/swarm/hub`; the two builds carry different live data, so the totals move with the data. Gzip
is level 9.

| | main (2341047) | this branch |
|---|---:|---:|
| HTML | 1,930,267 B (gzip 382,611) | 1,930,922 B (gzip 383,111) |
| RSC | 599,967 B (gzip 175,022) | 599,613 B (gzip 175,165) |

From this change alone:
- HTML: +1,184 B (+307 gzip), the sidebar's header element going from 3,378 to 4,562 B. That covers the field, its
  label, the key hint, the link for no JavaScript, the button and the closed sheet.
- RSC: +165 B, one client reference row (144 B) and its element (`["$","$L16",null,{}]`, 21 B).
- Subnet names appear as often in both builds (Chutes 12 times in each RSC, Targon 13), so no list was added.
- The hub's stylesheet grows by 7,600 B (1,766 gzip), with no new stylesheet link.

Still static ISR: `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600.

**Review fixes.** A code review and a UX review of the first version found these, all fixed:
- A tap outside the sheet closed it and also reached the page under it (a popover's backdrop never takes a tap), so it
  could open a screener row or follow a link. The dimming is now a scrim inside the sheet: it takes the tap and only
  closes the sheet. While the sheet is open the page under it does not scroll, and the bar does not move.
- From 320 to 374 px the top bar ran off the screen. The logo is now 92 px wide from 360 to 374, and under 360 only
  its hex mark shows (36 px). From 320 to 440 the bar is one 56 px row, Menu ends 16 px from the edge, and nothing
  scrolls sideways.
- "Open the screener" could show other subnets than the list above it, because the two searches read names
  differently. Both now use one reading (`findAt` in `lib/hub/bittensorScreener.ts`, the screener's own search code):
  the text as typed, or with spaces and punctuation set aside from the start of a word. So "lium io", "404gen" and
  "datauniverse" give the same subnets in both, and "tar" does not match across two words.
- A choice landed the row flush under the bars, with the screener's column labels out of view. It now lands as in
  step 4 above.
- A filter set by an earlier choice stuck. A top 10 choice after a far one, or "Open the screener" with nothing typed,
  now clears it; a filter the reader typed stays unless it hides the chosen row.
- On an iPad, a choice from the sidebar field left the keyboard up. The field now lets go of the focus there.
- Smaller ones: focus rings only for the keyboard; the "/" hint hidden on touch screens and drawn as a visible key cap
  elsewhere; the arrows and Enter wait while an IME composes; the two fields have their own names ("Quick subnet
  search", "Filter the screener"), each in its own named search landmark; without popover support the sheet stays
  hidden and the button's link to #screener still works; the icons are three mask images in the page's muted text
  colour and the row mark uses the hive token, so the search's CSS has no colour of its own; a logo shows only once
  the screener has loaded it, so the search requests no image; from 641 px the sheet's field and results are at most
  672 px wide.

Checked again on the final build, in Chrome with the hub's resolver rules: at 440 x 956 (DSF 3, touch), 390 x 844
(touch), 1,023, 1,180 x 820 (touch) and 1,440 x 900, a tap on the scrim reaches neither a row nor a link, the focus
comes back to the button (with a ring only after Escape), the page is locked while the sheet is open, a top 10 choice
shows the panel's head and column labels with the row marked under them, a far choice (SN81) shows the same with the
screener's search set to SN81, a row deep in Show all lands 12 px under the bars, a later top 10 choice and an empty
"Open the screener" clear the quick search's filter, and the four searches above agree with the screener's. No console
errors, no sideways scroll, no new requests. CLS is unchanged (0.0063 at 440, 0.0001 at 1,440, only `.snt-mac`).
Without JavaScript the links land #screener at 112 px (440, 320) and 56 px (1,440).

Bytes after the fixes: the sidebar's header element is 4,670 B (main 3,378, so +1,292 B; gzip 850 to 1,185), for
the scrim's element and the field's name. The RSC payload still grows by 165 B (one client reference row and its
element), subnet names appear as often as on main (Chutes 12 times in each RSC, Targon 13), and the search's
stylesheet is 7,896 B minified (7,931 before the fixes). Still `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600.

## Dec 16, 2026: Bubbles smoothness on phones

Branch `hub-smooth` (from `3d77218`, the same tree as live main), commits `667d0e6`, `14c0258`, `55efc68`, `82bef79`,
`b439d88`, `b24621b`, `3757c33`, `f93116c`, the first note `5e13d6c`, then the review fixes `f1180b8`, `31f5bc1`,
`c86e658` and this update. Not pushed, not merged.

### What was asked

Jesus, Dec 16, 2026: "The bubbles are quite laggy on mobile." His phone is an iPhone 17 Pro Max: 440 by 956 CSS px,
DPR 3, a 120 Hz ProMotion screen, Safari (whose animation frames usually run at 60 Hz, and at 30 Hz in Low Power
Mode). A phone that fast must never be stepped down in quality.

### Why it looked laggy (the live build, `3d77218`)

- **Whole pixel steps on a scaled canvas.** The canvas was capped at DPR 2 and each sprite was copied at a rounded
  position, so on a DPR 3 screen every step was 1.5 screen px. A calm drift of 3 to 5 px/s therefore moved about 7
  times a second (7.0 at 440 and DSF 3; 5.3 at 390 with 4x CPU) while the loop ran 56 frames a second: the bubbles
  ticked instead of gliding. A calm field also drew only every third frame.
- **A freeze on every scroll.** Drawing paused for the whole scroll and 150 ms after it: 850 to 867 ms without a draw
  per swipe on the phone profiles, then a jump of 4.6 to 6.4 CSS px when it woke.
- **A slow switch.** The engine, the layout read and the first sprites were built inside React's commit: 425 ms from
  the tap to the first draw on the fast phone profile, 600 ms with 3 to 4 long tasks (up to 191 ms) at 390 with 4x CPU.
- Not changed here: each live update re-renders the whole hub, a long task of 54 to 166 ms in headless Chrome at 1x,
  in Tiles as well as in Bubbles.

### What changed

- **Every frame is drawn, at the exact (sub-pixel) place** (`charts/bubbleDraw.ts`). Sprites are copied at each
  bubble's real position on a canvas at the screen's own resolution (DPR 3 on the iPhone, capped at 3), unless the
  governor below lowers it. A bubble under the mouse is still drawn at whole pixels so its label stays crisp.
- **Physics follows the display** (`lib/hub/charts/bubbleGovernor.ts`, `stepPlan` and `frameInterval`). The display's
  interval is the median of recent frame gaps, snapped to 120, 60 or 30 Hz, and never read as slower than 30 Hz (a slow
  phone's own 40 ms frames are not a 25 Hz screen). Each frame's gap is snapped to whole
  intervals and split into equal steps of at most 1/120 s (`step(w, dt)` in `bubbles.ts`): one step a frame at 120
  Hz, two at 60 Hz, four at 30 Hz, so every frame moves the bubbles by the same amount. A gap is capped at 1/15 s.
- **A quality governor** (`bubbleGovernor.ts`, pure and unit tested). It measures the field's own cost each drawn
  frame: the engine's work (sprite builds left out) plus the browser's render of that frame, up to a MessageChannel
  ping. Tiers on a DPR 3 screen: DPR 3 every frame, DPR 2 every frame, DPR 2 half rate, DPR 1.5 half rate, DPR 1 half
  rate. Resolution goes first, then cadence. A calm drift at a full tier draws at most about 60 times a second (every
  frame at 60 Hz, every 2nd at 120 Hz, so a 120 Hz screen is judged as a 60 Hz one), and half rate is still at least
  about 30 draws a second (every 2nd frame at 60 Hz, every 4th at 120 Hz, every frame at 30 Hz); anything moving
  faster than 40 px/s, held, easing or new is drawn every frame at any tier.
  - Down a tier when the field's frames take more than 75% of the time, or more than 45% while 10% of frames are late.
    Since the ship's review fixes (below), a half-rate tier also steps down when a drag, drawn every frame, would take
    more than 90% (`GESTURE_DUTY`), and a step up to a half-rate tier needs that to fit.
  - Late frames with a small cost (the page busy elsewhere) start a probe: it steps down only if halving the calm
    cadence halved the lateness and restoring it brought it back. No probe at 30 Hz.
  - Overload: when three of the last four drawn frames cost more than 1000/30 ms (the field cannot draw 30 times a
    second, whatever the display), it steps down at once, up to two resolution tiers aiming at 25 ms a frame, even in
    the 1.5 s after a start. A start's first frames count (on a phone; since the ship's review fixes a desktop, a fine
    pointer, takes none from a start's first 500 ms); frames in the 500 ms after a tier change do not (the canvas
    was resized and every sprite rebuilt: 45 ms at DPR 2 against 19 ms once settled, at 390 with 4x CPU).
  - Up when the better tier would stay under the 75% bar even if every ms of the field's cost grew with its pixels
    and its draws (2.25 times from DPR 2 to 3, 2 times from half rate to full at 60 or 120 Hz), up to two tiers at
    once, after four calm windows with under 3% late frames and at least 8 s after the last step down. A step down
    within 20 s of a step up doubles that wait; three such bounces end the steps up. Nothing is judged in the 1.5 s
    after a start, a resize or a change, during a drag, or while the page scrolls below the best tier.
  - A new field (the other heatmap, or the same one switched again) starts at the tier the last field ran at, one
    tier better for each 30 s since it ran.
  - Each field's cost leaves out the other field's draw in the same animation frame (the ping's wait is measured from
    the end of that frame's loop).
- **No freeze on scroll.** The field keeps drawing while the page scrolls; a scroll only forgets the field's cached box,
  which is read again at the next press. No layout is read in a frame. While the page scrolls (and 150 ms after), a
  field at a full tier below its best, or one with 10% late frames, draws a calm drift at half rate and leaves its ad
  link where it is; a field at a half-rate tier (a phone short of time) holds a calm drift still, with no physics step
  and no draw, and it goes on from where it was when the scroll ends (no jump). Anything moving fast, easing or new
  still draws. On the fast phone (DPR 3, every frame) nothing changes: every frame is drawn through a scroll.
- **The ad is drawn in the canvas.** Its sprite is the ad bubble as before, built from the link's laid-out lines (the
  AD chip, BTCC, the offer); while the link has no layout (the figure hidden by Show as table) no sprite is built and
  it is tried again on the next frame. The real link (`<a>`, same href, name, target and rel) stays over it as the
  focus target and the tap target, transparent (`.bb-ad.is-cv`). Its transform is written only when the drawn ad is
  more than 4 px from it, when the ad comes to rest, or at the end of a drag, never during its own drag: 0.1 to 0.5
  writes a second, against 2.1 to 5.8 before. A tap counts where the ad is drawn: a still tap on the drawn ad's edge
  that misses the link opens it through the link, and a tap on the link up to 4 px off the drawn ad does not. Nothing
  else in the DOM is written per frame.
- **The switch.** React's commit creates the engine; the first draw is in the next animation frame (no layout read,
  no sprite build in the commit). The figure follows the View switch through `useDeferredValue`, so the switch itself
  answers first. The Show as table elements are memoized so a figure change does not rebuild them. The Bubbles chunk
  is fetched 1 s after load once the View switch is near the viewport, so the first tap does not wait for the network.
- **Touch listeners unchanged.** The touch rules are the same: a 500 ms hold within 4 px, or a sideways start,
  grabs; a vertical swipe scrolls. Measured on the live build, the first scroll update of a swipe that starts on the
  field was 48.6 to 49.1 ms against 51.3 to 51.8 ms beside the field at 440, DSF 3 (and no later at 30 Hz or with
  4x CPU at 440); it trailed beside only on the 412 px Android profile with 4x CPU (7 to 11 ms) and at 390 with 6x
  CPU (8 ms). The listener setup does not hold up a scroll on a fast phone, so it stays.

### Before and after

Headless Chrome against `next start`: before is the live build (`3d77218`), after is this branch, `www.joinswarm.ai`
mapped to each local server, everything else aborted, live updates on unless said. Interleaved before, after, before,
after; 3 repeats; medians with [lowest..highest]. Crypto field unless said; the Subnet field reads the same way. Two
sessions: the rows at 1x and 30 Hz are of `55efc68` (the later commits change only the overload rule and the interval
reading, which those profiles never reach: their frames cost well under 33 ms); the 4x and 6x rows are of `3757c33`,
the final engine (`f93116c` changes only a test). Before's own numbers moved between sessions by up to a third (390, 4x CPU, idle: 549 ms/s in the first,
370 in the second), so compare within a row.

What headless can and cannot say: it has no GPU, so the canvas is rastered and composited in software, on the main
thread. The JS time, the frame cadence, the pixel steps, the DOM writes and the gaps are real. The main thread time
and the compositor's scroll jank are inflated, and more so after than before: a sub-pixel copy needs filtering in
software, a whole pixel copy does not. The same canvas (DPR 2, 60 draws a second, live updates off) cost 397 and 400
ms/s of main thread; with the copies rounded to whole pixels (a test patch, not shipped) 129 and 139 ms/s; the live
build 137 to 170 ms/s.

Idle field, 10 s:

| profile | moves a second | step, screen px | draws a second | canvas | main thread, ms/s | engine JS, ms/s |
|---|---:|---:|---:|---|---:|---:|
| 440, DSF 3, 1x (the iPhone) | 7.0 to 59.2 | 1.5 to 0.1 | 56 to 59 | DPR 2 to DPR 2 (tier 1) | 147 [128..159] to 481 [400..506] | 19.7 to 19.4 |
| same, DPR 3 pinned (tier 0) | 7.4 to 59.1 | 1.5 to 0.1 | 53 to 59 | DPR 2 to DPR 3 | 164 [157..168] to 691 [686..704] | 20.3 to 17.9 |
| 440, DSF 3, 30 Hz | 6.4 to 29.7 | 1.5 to 0.2 | 29 to 30 | DPR 2 to DPR 3 (tier 0) | 115 [107..117] to 395 [363..420] | 12.5 to 11.6 |
| 440, DSF 3, 4x CPU | 6.3 to 29.4 | 1.5 to 0.2 | 42 to 29 | DPR 2 to DPR 1.5 (tier 3) | 477 [383..490] to 663 [524..665] | 62.1 to 53.3 |
| 390, DSF 3, 4x CPU | 5.6 to 29.0 | 1.5 to 0.2 | 35 to 29 | DPR 2 to DPR 2 (tier 2) | 370 [367..468] to 629 [599..732] | 45.8 to 46.1 |
| 390, DSF 3, 6x CPU | 5.1 to 28.1 | 1.5 to 0.2 | 40 to 28 | DPR 2 to DPR 1 (tier 4) | 586 [560..654] to 581 [517..679] | 76.4 to 63.5 |
| 412, DSF 2.625, 4x CPU | 6.5 to 28.8 | 1.3 to 0.2 | 52 to 29 | DPR 2 to DPR 1.5 (tier 3) | 535 [469..538] to 680 [644..682] | 66.7 to 48.4 |
| 1440, DSF 1, 1x | 5.4 to 59.5 | 1.0 to 0.0 | 59 to 60 | DPR 1 to DPR 1 | 164 [154..175] to 282 [261..333] | 37.7 to 29.8 |

"Moves a second" counts the frames in which a bubble's drawn place changed; "step" is how far it moved on the screen
when it did. On the iPhone profile and at 30 Hz every frame now moves. With 4x and 6x CPU the governor settles a tier
or more down (one run in three at 6x stayed at DPR 1.5, one at 412 at DPR 2) and the drift moves 28 to 29 times a
second in steps of 0.2 screen px; frames over 33 ms in 10 s: 2 to 2 (440, 4x), 1 to 1 (390, 4x), 3 to 2 (390, 6x), 1
to 4 (412, 4x). The Subnet field, main thread before to after: 172 to 397 ms/s (440, 1x), 565 to 392 (440, 4x), 458 to
560 (390, 4x), 590 to 486 (390, 6x), 542 to 524 (412, 4x).

A swipe that starts on the field (4 swipes of 280 px):

| profile | longest gap without a draw | jump after it | first scroll update | janky scroll frames (compositor) |
|---|---:|---:|---:|---:|
| 440, DSF 3, 1x | 852 [850..859] to 23 [22..42] ms | 6.4 to 0.1 px | 48.8 to 45.1 ms | 4 to 4 |
| 440, DSF 3, 30 Hz | 867 to 44 [38..49] ms | 6.0 to 0.4 px | 49.1 to 50.0 ms | 4 to 11 [8..29] |
| 440, DSF 3, 4x CPU | 839 [832..843] to 73 [66..147] ms | 4.9 to 0.5 px | 51.5 to 63.4 ms | 8 to 30 [28..30] |
| 390, DSF 3, 4x CPU | 843 to 75 [70..77] ms | 4.0 to 0.3 px | 57.1 to 57.6 ms | 5 to 36 [34..38] |
| 390, DSF 3, 6x CPU | 832 to 88 [72..149] ms | 4.3 to 0.4 px | 46.1 to 59.2 ms | 10 to 38 [33..43] |
| 412, DSF 2.625, 4x CPU | 850 to 69 [64..115] ms | 5.1 to 0.4 px | 54.0 to 53.9 ms | 5 to 24 [22..33] |
| 1440, DSF 1, 1x | 584 to 30 [22..49] ms | 3.6 to 0.2 px | 15.9 to 17.7 ms | 0 to 0 |

The freeze and the jump are gone; with 4x and 6x CPU the longest gap is two or three of the field's own 30 a second
draws. On the iPhone profile the compositor's scroll is unchanged (janky frames 4 to 4, p95 scroll update 53.9 to 53.0
ms). With DPR 3 pinned it reads 3 to 13, at 30 Hz 4 to 11, and with 4x or 6x CPU the compositor misses many more frames
than before, when the field did not draw during a scroll at all. In headless every canvas update during a scroll is a
software composite; on a phone Safari scrolls in its own process and the canvas is a GPU layer, so this is probably the
software path, but it has not been checked on a device.

Dragging with a finger (a sideways start and a 500 ms hold, 3 of each):

| profile | engine lag, p95 | draws a second while dragging |
|---|---:|---:|
| 440, DSF 3, 1x | 0.4 to 0.0 px | 59.9 to 59.9 |
| 440, DSF 3, 30 Hz | 0.4 to 0.0 px | 29.9 to 29.9 |
| 440, DSF 3, 4x CPU | 0.5 to 0.1 px | 56.0 to 50.2 [45.7..60.0] |
| 390, DSF 3, 4x CPU | 0.4 to 0.0 px | 59.7 to 58.3 |
| 390, DSF 3, 6x CPU | 0.3 to 0.0 px | 41.1 to 44.6 |
| 412, DSF 2.625, 4x CPU | 0.4 to 0.0 px | 52.5 to 58.8 |
| 1440, DSF 1, 1x (mouse) | 1.4 to 1.2 px | 60 to 60 |

The dragged bubble is drawn where the finger is in the next frame. Every drag grabbed, the page did not scroll during
any of them, and the time to grab is unchanged (sideways start: median 70 ms before, 76 ms after; hold: 537 and 534
ms).

The switch to Bubbles (the tap to the first draw, then long tasks over 50 ms in the 3 s after the tap):

| profile | field | first draw | long tasks | longest | all long tasks | frames a second |
|---|---|---:|---:|---:|---:|---:|
| 440, DSF 3, 1x | Crypto | 426 [416..434] to 119 [113..119] ms | 0 to 0 [0..1] | 0 to 0 [0..50] ms | | 59.2 to 56.3 |
| 440, DSF 3, 1x | Subnet | 102 to 118 ms | 0 [0..1] to 0 | 0 to 0 ms | | 60 to 60 |
| 440, DSF 3, 30 Hz | Crypto | 433 to 129 ms | 1 [0..1] to 0 | 51 to 0 ms | | 29.6 to 30 |
| 440, DSF 3, 4x CPU | Crypto | 540 to 246 ms | 3 to 10 | 158 to 179 ms | 298 to 947 ms | 45.9 to 19.6 |
| 440, DSF 3, 4x CPU | Subnet | 174 to 238 ms | 1 to 1 | 80 to 89 ms | 80 to 89 ms | 54.2 to 47.9 |
| 390, DSF 3, 4x CPU | Crypto | 543 to 230 ms | 2 to 8 [4..12] | 151 to 168 ms | 234 to 578 ms | 43.1 to 25.9 |
| 390, DSF 3, 4x CPU | Subnet | 145 to 205 ms | 1 to 1 | 78 to 71 ms | 78 to 73 ms | 54.3 to 49.0 |
| same, live updates blocked | Crypto | 571 to 263 ms | 3 to 9 [5..9] | 182 to 119 ms | 262 to 600 ms | 43.4 to 27.8 |
| same, live updates blocked | Subnet | 230 to 213 ms | 1 to 4 | 134 to 76 ms | 134 to 259 ms | 47.8 to 35.5 |
| 390, DSF 3, 6x CPU | Crypto | 608 to 364 ms | 4 to 14 | 211 to 197 ms | 440 to 1,117 ms | 31.5 to 17.9 |
| 390, DSF 3, 6x CPU | Subnet | 232 to 233 ms | 1 to 4 | 159 to 350 [74..820] ms | 159 to 522 ms | 38.9 to 35.0 |
| 412, DSF 2.625, 4x CPU | Crypto | 542 to 273 ms | 2 to 6 | 146 to 118 ms | 234 to 440 ms | 45.2 to 27.8 |
| 412, DSF 2.625, 4x CPU | Subnet | 165 to 198 ms | 1 to 1 | 90 to 62 ms | 105 to 62 ms | 54.5 to 52.7 |
| 1440, DSF 1, 1x | Crypto | 424 to 127 ms | 1 [0..1] to 0 | 50 to 0 ms | | 58.7 to 56.8 |

On the phone profiles at 1x and 30 Hz the switch is about 300 ms quicker to the first draw and has no long task. With
4x or 6x CPU the Crypto field draws about twice as soon, but the field draws every frame at DPR 3 until the governor
steps down (about 1 s, then a second step about 2 s later), so there are more long tasks than before, while the longest
is about the same; the switch's own click handler went from 74 to 156 ms to 15 and 17 ms (in the third run it was not
part of a long frame). The Subnet field switches
second in each run and starts at the tier the Crypto field learned. At `82bef79` (before the last three governor fixes)
the same Crypto switch with live updates blocked had 17 [11..17] long tasks and 19 frames a second; the 820 ms task in
one 6x run is a live update landing in the window.

### Review fixes (`f1180b8`, `31f5bc1`, `c86e658`)

Two reviews of `f93116c` (the code, and the smoothness) found one blocker, four majors and some minors. Each blocker
and major was reproduced first (a test that fails on the reviewed code, or the reviewer's browser script), then fixed
with a test.

- **Blocker: the BTCC ad drawn garbled.** Bubbles picked while Show as table was open (the figure hidden) built the
  ad's sprite from a link with no layout: every line's box was 0, so the lines piled up in the middle with no AD chip,
  and that sprite was kept. Now the sprite is built only once the link is laid out, and tried again each frame until
  then. In the browser (440, DSF 3, the reviewer's script: table open, Bubbles, table closed) the ad reads AD, BTCC,
  20% deposit bonus up to, $30,000 as on the normal path, at DPR 3 pinned and governed, and after scrolling away and
  back.
- **Major: a short slowdown left the field at half rate.** A step up needed the better tier's projected duty under
  36%, which a phone that stepped down under a short load rarely met. Now a step up needs the better tier to stay
  under the 75% bar that steps down even if all of its cost grew with the pixels and the draws, up to two tiers at
  once, at least 8 s after the last step down. In the browser (iPhone profile: 6 s at 1x, 8 s at 6x CPU, then 1x;
  three runs) the field went to DPR 1 at half rate under 6x, was at DPR 2 again 3 to 4 s after the load ended and at
  DPR 3 every frame 9 to 10 s after it (26 s after in the run on `f1180b8`, which had stepped to DPR 2 at its start),
  and stayed there to the end of each run. The reviewed build stayed at a half-rate tier (the reviewer's timeline).
  The tier a field learned now starts the next field one tier better for each 30 s since. What this gives, as
  measured (reworded at the ship, Dec 16, 2026): after a slowdown the field is back to full rate, and back to DPR 3
  when the device can hold it. The review's headless model, whose DPR 3 frame is over the bar, comes back to DPR 2
  at full rate and stays there, with no try at DPR 3.
- **Major: a 120 Hz screen stepped the field down at small costs.** A calm field drew 120 times a second there, so a
  4 ms frame read as half the time. Now a calm drift at a full tier draws at most about 60 times a second (every 2nd
  frame at 120 Hz), so a 120 Hz screen is judged as a 60 Hz one; a drag, a fling, easing and fading still draw every
  frame. Simulated at 120 Hz with costs of 2 to 6 ms and the page's own late frames, the field keeps DPR 3 every
  frame; a 40 ms field still steps down. Headless Chrome does not run at 120 Hz, so this is checked only in the
  simulation and the engine test.
- **Major: scrolling under load.** With 4x CPU the compositor's janky scroll frames went from 8 to 30 (440) and 5 to
  36 (390) when the field kept drawing its drift through a scroll. Now a field at a half-rate tier, or one short of
  time at 30 Hz (where half rate drops no draw), holds a calm drift still while the page scrolls and 150 ms after (no
  step, no draw; it goes on from where it was), and a full tier below the best draws it at half rate. A field at DPR 3
  every frame (with under 10% late frames) still draws every frame through a scroll.
- **Major: the switch on slow phones** drew at DPR 3 for a second or more, and overload waited 500 ms after a start.
  Now a start's first frames count for overload, and a new field starts at the tier the last one ran at, one better
  for each 30 s since. Better than the reviewed build, still more long tasks than before (below and Open).
- **Minor: each field's cost included the other field's draw** in the same animation frame (the ping waited behind
  it). The wait is now measured from the end of that frame's loop.
- **Minor: the ad's link could be up to 4 px off the drawn ad**, so a tap on the drawn rim could miss it and a tap just
  outside it opened the sponsor. A tap now counts where the ad is drawn.

The A/B for these fixes, in a third session with the same method (3 repeats, interleaved, medians with
[lowest..highest], Crypto field): before is the live build, after is `31f5bc1`, and `c86e658` where marked (it changes
only the 30 Hz rule; its 390 rows are a second set of three).

A swipe that starts on the field (4 swipes of 280 px):

| profile | janky scroll frames (compositor) | scroll frames a second | longest gap without a draw | jump after it |
|---|---:|---:|---:|---:|
| 440, DSF 3, 1x | 4 [4..9] to 4 [4..7] | 57.1 to 56.9 | 867 to 79 ms | 4.9 to 0.2 px |
| 440, DSF 3, 4x CPU | 7 [4..12] to 10 [6..10] | 56.3 to 56.1 | 868 to 917 ms, held | 5.6 to 0.1 px |
| 390, DSF 3, 4x CPU | 10 [3..19] to 23 [8..25] | 56.5 to 51.1 | 867 to 847 ms, held | 6.0 to 0.1 px |
| 390, DSF 3, 4x CPU (`c86e658`) | 4 [4..5] to 13 [12..18] | 56.8 to 56.6 | 884 to 823 ms, held | 4.2 to 0.1 px |
| 440, DSF 3, 30 Hz (`c86e658`) | 5 [4..5] to 7 [6..21] | 28.5 to 28.4 | 900 to 74 ms | 6.3 to 0.3 px |
| 440, DSF 3, 30 Hz, 4x CPU | 6 [4..8] to 27 [7..46] | 28.2 to 28.1 | 901 to 866 [259..973] ms | 4.7 to 0.3 px |
| 440, DSF 3, 30 Hz, 4x CPU (`c86e658`) | 4 [4..5] to 10 [9..15] | 28.5 to 27.9 | 900 to 861 ms, held | 5.1 to 0.2 px |

"Held" is the drift held still through the scroll: before froze it too, then jumped 4 to 6 px; now it goes on from the
same place. The scroll's frame rate is the same as before; its janky frames are a third of the reviewed build's and
still 2 to 3 times before's with 4x CPU, though the field draws nothing during those scrolls (see Open). At `31f5bc1`
one 30 Hz run in three had the field at DPR 2 every frame, where half rate dropped nothing (46 janky frames);
`c86e658` holds it still there too. On the iPhone profile at 1x the field draws through the scroll with no more
janky frames than before.

The switch to Bubbles (as in the switch table above):

| profile | first draw | long tasks | longest | frames over 33 ms in 3 s |
|---|---:|---:|---:|---:|
| 440, DSF 3, 1x | 425 [410..461] to 136 [128..138] ms | 1 [0..2] to 0 | 50 to 0 ms | 0 [0..2] to 2 [1..2] |
| 440, DSF 3, 4x CPU | 602 [583..621] to 289 [251..303] ms | 3 [2..4] to 7 [4..9] | 197 to 126 ms | 6 to 10 |
| 390, DSF 3, 4x CPU | 590 [534..666] to 249 [247..250] ms | 3 [2..3] to 7 [5..9] | 180 to 131 ms | 3 to 9 |
| 440, DSF 3, 30 Hz, 4x CPU | 587 [556..590] to 299 [259..364] ms | 2 [2..3] to 8 [7..11] | 214 to 175 ms | 4 to 11 |

The reviewed build had 10 long tasks at 440 and 8 [4..12] at 390 with 4x CPU (the first sessions). With 4x CPU the
field ends the 3 s after the tap at DPR 2 (DPR 1.5 in one run) after one step down; the first frames at DPR 3 and that
step (every sprite built again) fall in the window.

Idle, moves a second (the drawn place changing): 6.7 to 58.9 at 440, DSF 3, 1x (DPR 2 or 3 in headless); 6.1 to 29.8
at 30 Hz (DPR 3); 6.8 to 28.5 at 440 with 4x CPU and 6.3 to 29.1 at 390 with 4x CPU (DPR 1 to 2, half rate). A drag
after a 500 ms hold draws 59.8 times a second at 440 with 4x CPU (51.2 before) and 59.7 at 390 (46.2 before), 57.4
[52..59.7] at 1x (59.7 before), and 29.9 at 30 Hz as before. Every drag grabbed and the page never scrolled during
one.

Not fixed, and why:

- **The switch with 4x CPU** still has 7 to 8 long tasks against 2 to 3 before (each shorter, the first draw twice
  as soon). See Open.
- **Scroll jank with 4x CPU in headless** is still 2 to 3 times before's while the field draws nothing during the
  scroll. Most likely the software raster of the sub-pixel draws between the swipes (headless only, as above); to be
  checked on a device.
- **Queued tasks before the ping** (a timer, an input event, React's own MessageChannel work) still count in a field's
  cost: the ping is the only signal of the render's end without a layout read, and the bars (75% of the time, or 3 of
  4 frames over 33 ms) keep a few such tasks from tipping it.
- **DPR 1.5 and DPR 1 under heavy load** are softer than the live build's DPR 2. They come only after DPR 2 at half
  rate is still too heavy, and they move 0.2 to 0.3 screen px a draw where the live build moved 1.5.
- **A field that costs 16 to 33 ms a draw at 60 Hz** reads its own frames as a 30 to 40 Hz screen (`frameInterval`),
  so its share of the time reads low; the overload rule catches it above 33 ms. Not changed.
- **The learned tier is not kept across page loads**: each load starts at DPR 3, and a slow phone leaves it in about
  a second.
- **Pre-existing, not changed:** the live update's re-render of the whole hub (both views), and the few ms the
  touchmove listener adds to a swipe that starts on the field (that listener is what lets a hold or a sideways start
  grab a bubble).
- **Not testable here:** Safari's own scrolling, a GPU canvas, a 120 Hz rAF.
- **Measuring:** a CDP `Page.captureScreenshot` with `clip.scale` sets the page's devicePixelRatio to 1 while it
  captures. The ad screenshots here used Playwright's `page.screenshot` with a clip, and the field read DPR 3 before
  each shot.

### Tests and checks

- `tests/hub-bubble-governor.test.mjs` (new, 19): the frame interval (never slower than 30 Hz), the step plan, the
  tiers, the half rate floor, and simulations: the iPhone at 60, 30 and 120 Hz with the page's own stalls and late
  frames never changes tier; a page busy elsewhere is probed and the probes back off; a slow phone settles at DPR 2; a
  very slow one steps resolution first; recovery after 10 s of heavy load; a cliff ends in the bounce lock; a raster
  probe tries at most 3 steps up in 240 s; no probe at 30 Hz; a gesture and the quiet time are not judged; overload
  (100 ms frames) steps down within 1.2 s; overload is judged in ms (40 ms frames leave DPR 3 within 0.8 s); the frames
  just after a change are not overload evidence (the field stays at DPR 2); a 300 ms stall or two long frames in a row
  at 120 Hz change nothing; the state is never mutated. The overload simulations can feed the governor the interval
  the engine reads from the frame gaps; with each later rule reverted in turn, its test fails. The review fixes add 5
  (24): 120 Hz judged as 60 Hz (the field keeps DPR 3 every frame with costs of 2 to 6 ms and late frames), recovery
  after a short slowdown (back to full rate, and to DPR 3 within about 20 s where the device can hold it; the
  headless model back to DPR 2 at full rate), a step up that projects every ms of the cost, the learned start and
  its decay, and overload judged from a start's first frames. On the reviewed governor 7 of the 24 fail.
- `tests/hub-bubble-engine.test.mjs` (21, 3 rewritten on purpose): the first draw in the next frame, not in the commit;
  scrolling never stops the drawing (at most 0.5 px a frame) and the box is read again at the press; the ad drawn in
  the canvas, its link written at most once per 20 draws, within 4.5 px, never during its drag, exact at its end; every
  frame drawn at 60 Hz (120 draws, 240 steps in 2 s) and at 30 Hz (60 draws, 240 steps); sub-pixel copies, the hovered
  bubble at whole pixels; a DPR 3 canvas at 3 canvas px per CSS px; a dragged bubble drawn at the pointer in the next
  frame; the listener setup; no DOM writes per frame; late frames never lower quality; a pinned half rate tier draws 29
  to 31 times a second and every frame during a drag. The review fixes add 7 (28): the ad's sprite waits for a
  laid-out link, then has its chip and its lines 22 and 32 px apart; the ad hit where it is drawn; the learned start,
  its decay and a pinned tier over it; each field's own cost with two fields; a full tier below the best draws half
  rate while the page scrolls and leaves the ad link; a half-rate tier (or 30 Hz below the best) holds still through a
  scroll, takes no step, goes on with no jump and still draws a fling; 60 calm draws a second at 120 Hz and every
  frame in a drag. Each fails on the code before its fix.
- Gates on the first note's commit (the code was `f93116c`'s), with no local server running: `npm run lint` clean; `npm
  run build` with `○ /swarm/hub 10m 1y` and `initialRevalidateSeconds` 600; `npx tsc --noEmit` clean; `npm test` 757
  of 757 (`tests/hub-guards` and `tests/hub-cadence` among them). On this update's commit (the code is `c86e658`'s),
  the same: lint clean, the same build row and 600, tsc clean, `npm test` 769 of 769.

### Open

- **Not seen on a real phone.** Everything above is headless Chrome. On Jesus's iPhone the field should stay at DPR 3
  every frame (its frames should cost 1 to 3 ms). With `window.__swarmBubbleStats = true` set before the switch, the
  field's plot element gets `bubbleStats()`, which shows the tier and the canvas's DPR. Worth a look on his phone and on
  a mid range Android.
- **The switch with 4x or 6x CPU still has long tasks over 50 ms** (the brief asked for none at 390, DSF 3, 4x):
  8 [4..12] on the Crypto field, the longest 168 ms, against 2 and 151 ms before; after the review fixes 7 [5..9],
  the longest 131 ms, against 3 [2..3] and 180 ms in the same session. What is left: the tap frame's paint (about 77
  ms), the commit that packs the field (about 55 ms: relaxPack 19, seedPack 5, createEngine 6), the first frame (about
  118 ms: the page's style, layout and paint about 40, the harness's own instrumentation 29, drawing and the first
  sprites about 26), and the frames at DPR 3 in the second or so before the governor steps down. Rejected for now: an
  overlay until ready, packing after the first paint (an empty frame flashes), and starting slow phones at a lower tier
  (it could start the fast iPhone low on a cold page).
- **Main thread time is higher than before in headless** at 1x and 4x (the idle table), most of it software filtering
  of the sub-pixel copies; at 6x it is the same (586 to 581 ms/s) with the field at DPR 1. On a phone whose canvas
  falls back to the CPU, a whole pixel bottom tier would help, at the cost of the stepped look this change removes; not
  done.
- **Compositor scroll jank with 4x or 6x CPU in headless** (the scroll tables): a third of the reviewed build's since
  the field holds still through a scroll at a half-rate tier, still 2 to 3 times the live build's; to be checked on a
  device.
- **The live update's re-render of the whole hub** (54 to 166 ms in headless at 1x) is unchanged; it shows in both
  views and is a separate fix.

## Dec 16, 2026: Bubbles taller on desktop, 100 bubbles, a field that fills

Branch `hub-bsize` (from `3087ea7`), commits `b802c05` (the size rule, the height, the count) and `2dd6c54` (the
height kept for a stored Bubbles on load). Not pushed, not merged.

Jesus, Dec 16, 2026: "on pc when I go to bubbles it should expand a bit and include more coins, maybe the top 100 and
for subnets it's quite empty there lots of empty space". His screenshot: the Subnet field at about 1,520 x 380, SN66
+99.6% and SN14 -49.5% over 1D.

### The cause of the empty subnet field

Size was area by the move, r = k * sqrt(|%|), with k solved to fill 60% of the field and capped so the largest bubble
stays 1.2 times the next at rMax. Over 1D two outliers set k through that cap: the second largest move, SN14 at
-49.5%, gives k = 92 / (1.2 * sqrt(49.5)) = 10.90 px, while 22.60 would have filled the field. So the 1,518 x 384
field filled 25.0% (1D, 16:14 UTC), 42 of its 60 bubbles sat on the 20 px floor (a 3% move drew 18.9 px, a 10% move
34.5 px), and the rest of the field was the black Jesus saw. The same cap held 1H (0.34 to 0.56) and 1W at 1,518 and
1,174 (0.43, 0.56). The crypto field fills at most widths because 24H moves are closer together; it reached 0.53 at
1,518.

### What changed

- **Height (desktop only).** From a 880 px plot (a 1,366 px window and up, except 1,280 which stays on the tablet
  tier) the Bubbles field is half the plot's width, 560 to 640 px (`bubbleHeight` in `lib/hub/charts/bubbleView.ts`,
  `BUBBLE_DESK_H`): 1,440 x 900 draws 1,038 x 560, 1,576 x 900 draws 1,174 x 587, 1,920 x 1,080 draws 1,518 x 640.
  rMax follows (24% of the short side: 134 to 154 px). Tiles stay 384; tablets 384 and phones 472, as before.
  With the switches above and the legend below, a field and its controls take 648 to 760 px: 680 at 1,440 x 900,
  707 at 1,576 x 900, 760 at 1,920 x 1,080 (the Subnet heatmap, whose switches sit lower), so each fits its window
  with the section bar (about 45 px) on top.
- **100 bubbles on desktop** (the Top mover, the Gainers and Losers, then the largest by the size switch or by market
  cap; `BUBBLE_TIERS`). 100 fit at every desktop width, from 880 x 560, so the count does not follow the width.
  Tablets keep 45 and phones 30. Perps without a logo keep their monogram.
- **A size rule that fills** (`sizeRule`, `ruleWeight`, `keepRule` in `lib/hub/charts/bubbles.ts`; the engine's solve
  and cap are unchanged). The weight is |move|^p. p starts at 0.5 (area by move, as before) and steps down by 0.01 to
  0.25, stopping at the first p where the field reaches its fill (60%, 56% on phones) with at most half the bubbles on
  the floor (when more than half read 0.0%, with as few on the floor as any p that fills; see the review fixes below,
  where `sizeRule` also hands its rule to the engine's scale key). A lower p shrinks the gap between a 100% move and a 3% one, so small moves are scaled up and the leaders
  stay largest. If even 0.25 cannot fill (two huge outliers and nothing else), the floor rises until it does. The rule:
  a larger move never draws a smaller bubble (ties only at the floor or the cap), only the largest is ever at the cap,
  1.2 times the next. Live prices keep the rule (`keepRule`) while it still fills 97% of the target and p is within
  0.1, so a tick does not re-scale the whole field.
- **Packing.** The first packing seeds the largest bubbles off the walls and tries up to 3 shuffles when the relax
  leaves an overlap above 0.25 px (`seedPack`, `PACK_DONE`, `SEED_TRIES`); the relax tests squared distances before a
  square root. 100 bubbles pack in about 3 ms (39 ms with Math.hypot).
- **Wander.** The drift's amplitude stops growing past the 384 px field (`homeAt`), so a 640 px field wanders 12 px
  like the old one, and 100 packed bubbles do not knock into each other.
- **No jump on load.** An inline script before the hub's markup (`heatViewScript`, 260 B) marks `<html data-hv>` with
  the heatmaps stored as Bubbles; `charts-heatmap.css` then reserves the desktop field's height for that figure
  (`.hm-fig[data-hk]`, inside `@container (min-width: 920px)`), so hydration swaps the tiles for the taller field
  without moving the page. `viewStore.ts` keeps the mark in step with the switch, another tab and a failed chunk.
  Without JavaScript nothing is marked and the page is the Tiles page, as before.
- **How to read this**, Bubbles (crypto): "the Top mover, the Gainers and Losers, then the largest perps by the size
  switch's volume or open interest, 100 in all (45 on tablets, 30 on phones); size by the 24H move, a bigger move never
  a smaller bubble; small moves are scaled up so the field stays full and most bubbles stay readable; a floor, and only the largest ever at the cap; rim in the tiles' colour; perps without a 24H reading are left out;
  drag or fling them, they float back". The subnet item says the same with market cap, ending "a tap opens one".
- `charts/bubbleDraw.ts` is untouched (the `hub-smooth` branch rewrites it).

### The numbers (the page's own tiles at 16:04 and 16:14 UTC, through the BubbleField path)

Fill of the field (circles' area, the ad included, over the field), before (main, 60 on 1,518 to 1,038 x 384) and after:

| heatmap, window | plot (window) | before: fill, at the floor | after: fill, p, at the floor |
|---|---|---:|---:|
| Crypto 24H, Volume | 1518x640 (1,920) | 0.526, 12 of 60 (1518x384) | 0.600, 0.50, 16 of 100 |
| Crypto 24H, Volume | 1174x587 (1,576) | 0.600, 13 of 60 (1174x384) | 0.600, 0.50, 23 of 100 |
| Crypto 24H, Volume | 1038x560 (1,440) | 0.600, 15 of 60 (1038x384) | 0.600, 0.50, 26 of 100 |
| Crypto 24H, Volume | 878x384 (1,280) | 0.600, 11 of 45 (878x384) | 0.600, 0.50, 11 of 45 |
| Crypto 24H, Volume | 374x472 (440) | 0.560, 8 of 30 (374x472) | 0.560, 0.50, 8 of 30 |
| Crypto 24H, Open interest | 1518x640 (1,920) | 0.600, 9 of 60 (1518x384) | 0.600, 0.50, 17 of 100 |
| Crypto 24H, Open interest | 1174x587 (1,576) | 0.600, 11 of 60 (1174x384) | 0.600, 0.50, 21 of 100 |
| Crypto 24H, Open interest | 1038x560 (1,440) | 0.600, 11 of 60 (1038x384) | 0.600, 0.50, 24 of 100 |
| Crypto 24H, Open interest | 878x384 (1,280) | 0.600, 9 of 45 (878x384) | 0.600, 0.50, 9 of 45 |
| Crypto 24H, Open interest | 374x472 (440) | 0.560, 6 of 30 (374x472) | 0.560, 0.50, 6 of 30 |
| Subnet 1H | 1518x640 (1,920) | 0.381, 39 of 60 (1518x384) | 0.600, 0.49, 45 of 100 |
| Subnet 1H | 1174x587 (1,576) | 0.492, 39 of 60 (1174x384) | 0.600, 0.42, 45 of 100 |
| Subnet 1H | 1038x560 (1,440) | 0.557, 39 of 60 (1038x384) | 0.600, 0.38, 45 of 100 |
| Subnet 1H | 878x384 (1,280) | 0.575, 26 of 45 (878x384) | 0.600, 0.35, 13 of 45 |
| Subnet 1H | 374x472 (440) | 0.560, 18 of 30 (374x472) | 0.560, 0.33, 13 of 30 |
| Subnet 1D | 1518x640 (1,920) | 0.250, 42 of 60 (1518x384) | 0.600, 0.41, 34 of 100 |
| Subnet 1D | 1174x587 (1,576) | 0.323, 42 of 60 (1174x384) | 0.600, 0.47, 41 of 100 |
| Subnet 1D | 1038x560 (1,440) | 0.366, 42 of 60 (1038x384) | 0.600, 0.50, 49 of 100 |
| Subnet 1D | 878x384 (1,280) | 0.376, 27 of 45 (878x384) | 0.600, 0.28, 13 of 45 |
| Subnet 1D | 374x472 (440) | 0.560, 17 of 30 (374x472) | 0.560, 0.44, 14 of 30 |
| Subnet 1W | 1518x640 (1,920) | 0.433, 23 of 60 (1518x384) | 0.600, 0.50, 24 of 100 |
| Subnet 1W | 1174x587 (1,576) | 0.559, 23 of 60 (1174x384) | 0.600, 0.50, 37 of 100 |
| Subnet 1W | 1038x560 (1,440) | 0.600, 24 of 60 (1038x384) | 0.600, 0.50, 43 of 100 |
| Subnet 1W | 878x384 (1,280) | 0.600, 18 of 45 (878x384) | 0.600, 0.50, 18 of 45 |
| Subnet 1W | 374x472 (440) | 0.560, 14 of 30 (374x472) | 0.560, 0.50, 14 of 30 |

The 16:04 read gives the same picture (Subnet 1D before: 0.265, 0.343, 0.388; after: 0.600 everywhere, p 0.42, 0.49,
0.46). After, every heatmap, window and width reaches its fill (0.600, 0.560 on phones). The leader stays largest: 1.04
to 1.84 times the next on desktop, SN66 at the cap (r 154 at 1,518 x 640) and SN14 at 128 over 1D.

The first packing: no overlap above 0 px in any of the 70 cases, at most 22 ms; with reduced motion the field settles
within 1.14 px and then creeps at most 0.25 px.

Live prices (30 ticks of 0.1 point noise a tick, every case): the rule re-scaled the field on 0.62% of ticks (area by
move alone: 0.40%), p changed on 16 of 3,540 ticks; without `keepRule` p changed on 260.

Browser (local `next start` on the build of `2dd6c54`, the hub's resolver rules, live data at 17:58 UTC):
- Fields measured from the engine's own radii: Crypto 101 bodies (100 perps and the ad) and Subnet 100 at 1,440,
  1,576 and 1,920; fill 0.598 to 0.617; 45 and 46 at 1,280 x 800 (384 tall); 31 and 30 at 440 x 956 (DSF 3). Worst
  overlap in a moving field 0.82 px. Screenshots: `subnet-1d-before.png` and `-after.png`, `crypto-24h-before.png`
  and `-after.png`, plus each window, in the run's scratch folder.
- Load with Bubbles stored for both heatmaps (1,440 x 900, 3 runs each): the figures hold 596 px from the first paint to
  the end (before: 436 at first paint, 420 after hydration). CLS at the top 0.0001 (0.0001 before), landing on
  #crypto-heatmap 0.0005 to 0.0008 (0.0018 to 0.0028), on #subnet-heatmap 0.0079 (0.0162; what is left is the
  Bittensor section moving, not the heatmaps).
- Smoothness with 100 bubbles at 1,920 x 1,080 (rAF intervals over 6 s idle and 6 s of a drag of the largest bubble,
  headless Chrome with software compositing): DSF 1 median 16.7 ms, p95 16.7 to 16.8 ms, idle and dragging, on both
  heatmaps; DSF 2 the same median and p95. Long tasks over 50 ms during the measures: at DSF 1 one of 53 to 63 ms in
  some runs, the hub's live price update re-rendering the page (the same task, about 60 ms, happens in Tiles view;
  the Bubbles code is 3 to 5 ms of it). At DSF 2 two tasks of 54 ms had the field in them (the first frame of the
  drag: 24 ms of drawing and 23 ms of compositor commit; another: a 21 ms page layout, 12 ms of commit, 7 ms of
  Bubbles code). Main thread busy at DSF 1: 261 ms/s (Subnet) and 333 ms/s (Crypto), of it 163 and 211 ms/s the
  compositor commit of the canvas and 50 and 62 ms/s the Bubbles code; at DSF 2 695 ms/s (581 of it the commit, a
  3,036 x 1,280 canvas copied in software). Tiles: 15 ms/s.
- Checks at 1,440 x 900: Tiles is the default (no `data-hv`, figures 420 px as before); the switch stores "bubbles"
  and marks `data-hv` ("mkt", then "mkt sn"), back to Tiles drops it and the figure is 420 again; the ad bubble is
  r 60 with its link (BTCC's href, `_blank`, `sponsored noopener noreferrer`, "Ad: BTCC, 20% deposit bonus up to
  $30,000 (opens in a new tab)"), a click opens it, it is not one of the 100; logos load in 0.7 to 1.5 s (all 100
  perps have one; 11 subnets show their monogram); hover shows the tile's tooltip; Tab to the field and the arrows
  walk BTC, ETH, HYPE with the tooltip and the live line; a drag held SOL 240 px away, the release flung it at 833
  px/s, it ended inside with no overlap after 3 s; a click on SN71 and Enter on SN64 opened their details ("detail
  open below the heatmap"). No console errors. Without JavaScript: no `data-hv`, no canvas, the switches hidden, the
  figures 436 px as before.

Bytes (prerendered `/swarm/hub`, the build of `2dd6c54` with its own live data): HTML 1,899,126 B (gzip 384,413), RSC
575,455 B (gzip 169,333); main's builds at 16:04 and 16:14: HTML 1,880,262 and 1,883,932 B, RSC 564,256 and 565,689 B,
the rest of the gap being the data. From this change alone: HTML about +0.7 KB (the script, 262 B, its RSC copy and
`data-hk` twice), RSC about +0.3 KB; the server still renders tiles, so 100 bubbles add nothing to the page. Still
static ISR: `○ /swarm/hub 10m 1y`, `initialRevalidateSeconds` 600.

Tests: `tests/hub-bubble-size.test.mjs` (new) on a fixture of the page's tiles (`bubble-live-2026-12-16.json.gz`) and on
synthetic outliers; `tests/hub-heatmap-bubbles.test.mjs` updated for the tiers and the rule.

### Left as they are

- 1,280 x 800 (an 878 px plot) stays on the tablet tier: 45 bubbles, 384 tall.
- A 1,366 x 768 screen leaves about 650 px for the page once the browser's own bars are drawn: the Subnet field and its
  controls (680 px) need a short scroll there.
- If a heatmap stored as Bubbles has no tile that can be a bubble, the reserved height stays empty until the switch.
- While live prices tick, a held rule may fill down to 97% of the target until the next re-solve.
- The engine tests still run at 1,000 x 384 (`bubbleTier(1000).h` is now 560); left for `hub-smooth`, which edits them.
- The legend said "area by move" and the subnet unit line "Area: 1D move": both now say size (review fixes below).
- At DSF 2 in headless Chrome the taller canvas costs a 23 ms commit on some frames (software compositing); a GPU
  canvas does that off the main thread. The drawing is `hub-smooth`'s to change.
- Moving fields overlap by more than 1 px for an instant in 2.2% of moments (max 1.94 px), against 0.4% (1.73 px) on
  main; the first packing has none.

### Review fixes (fix stage, on top of `cc2dc1f`)

Two reviews (code and visual) found three majors that hold here and a few minors. Each was reproduced first on
`cc2dc1f` with the reviewers' own scripts on the fixture of the page's tiles, then fixed with a test that fails on
`cc2dc1f`.

- **The 0.0% cliff** (`freshRule`, `keepRule` in `lib/hub/charts/bubbles.ts`). A bubble whose move reads 0.0% sits at
  the floor whatever p, so once more than half of them did, no p kept the floor share and the rule fell to p 0.25,
  though area by the move filled. Reproduced on the 16:14 1D read with its smallest movers set to 0.0%: at 1,038 p 0.50
  with 45% of them, p 0.25 with 52%, 55% and 60% (the leader 2.6 times the smallest mover's radius instead of 5.9). Over
  1H about 45 of 100 subnets read 0.0% on both reads, so 1H sat at that edge. Now, when no p that fills keeps the
  share, the rule takes the largest p that fills with as few at the floor as any p that fills leaves there; `keepRule`
  measures the held rule against the same allowance. On the same sweep (30% to 70% at 0.0%, one at a time) p now moves
  at most 0.01 a step at 1,518 and 1,038 and 0.03 at 880 (before: 0.15, 0.25 and 0.21 in one step at 51%). At 52%,
  55% and 60%: p 0.40, 0.39, 0.38 at 1,518 and 0.50 at 1,038. On both live reads the rule is unchanged in every field
  (the 1H fields have 44 and 45 at 0.0%, under half): the table above still holds.
- **The engine kept a scale solved for other weights** (`BubbleField.tsx`). BubbleField handed the engine the
  heatmap's own key (`sn|1h`), so a rule that changed with a live price, or with a resize, could be kept at the scale
  solved for the old rule's weights (the engine re-solves only on a new key, a new set, or when `keepScale` lets go).
  Reproduced in Node: in a 0.1 point noise walk over the live reads (2,340 ticks) p changed 15 times and 10 of those
  kept the old scale, one bubble growing 1.66 times in that tick and the field showing up to 0.71 of itself; of 110
  resizes within the desktop tier 39 ended off the fill, 0.535 to 0.689. The key is now
  `${scaleKey}|${rule.p}|${rule.floor}`, so a new rule is solved and packed afresh, like a new window. After: none of the
  15 rule changes keeps the old scale, and all 110 resizes end at 0.600. Counting a rule change as a re-scale, the walk
  re-scales on 1.15% of ticks (area by the move alone 0.56%) at 0.1 point a tick, and 2.09% (1.71%) at 0.3 point. The
  median radius moved by more than 8% in one tick on 12 ticks (area by the move: 9). `bubbleDraw.ts` is untouched.
- **The panel's labels said area.** With p under 0.5 a bubble's area is no longer proportional to its move. The subnet
  unit line above the field is now "Size: 1D move" (1H, 1W), and the crypto legend's caption "24H change, size by
  move". Tiles keep "Area: market cap".
- **How to read this** now says "small moves are scaled up so the field stays full and most bubbles stay readable":
  the rule also squeezes a field that fills with area by the move when that would leave more than half at the floor
  (over 1H at 1,038: p 0.38, not 0.50 with 65 of 100 at the floor).
- **A field the bubbles cannot fill** (a handful of bubbles in a wide field): the floor used to rise to the second
  largest weight, drawing the leader and every other bubble at one size for no fill gained (five moves at 1,518: 144.3
  and four at 128.3). Now the rule is p 0.25 with no floor, so the five draw at five sizes, 144.3 px down to 63.5.
  Where a rising floor does fill (two outliers over moves of about 1%), it still rises as before.
- The doc comment left above `homeAt` is gone.

Browser (local `next start` on the build of the fix, live data about 19:30 UTC):
- Resize with each heatmap's field in view, 1,440, 1,300, 1,279, 1,100, 1,279, 1,290, 1,600, 1,920 and back to 1,440:
  the engine's own radii fill 0.599 to 0.600 (Subnet) and 0.597 to 0.603 (Crypto, a live price between reads) at every
  step, with no overlap over 0.39 px and every body inside (on `cc2dc1f` the review read 0.577 after 1,300 to 1,290 and
  0.644 to 0.660 after 1,920 to 1,440).
- At 1,920 x 1,080: the subnet unit line reads "Size: 1H move", "Size: 1D move", "Size: 1W move" with the window, the
  crypto legend "24H change, size by move"; How to read this is closed and carries the new line; no en or em dash in
  the page; no console errors. Fill 0.599 to 0.600 on both heatmaps and every window.
- The 1H field at that moment had 61 of its 100 subnets at 0.0% (the subnet table's 1H column, one decimal), past
  half: the fix draws it at p 0.50, the movers from 28.1 to 137.7 px; `cc2dc1f`'s rule on the same moves gives p 0.25,
  the movers 45.2 to 100.1 px. So the cliff was live, not only at the edge.
- Hover, click and tap-to-open on SN71, SN10 and SN11 (a floor bubble) work as before.

Cost: `sizeRule` takes 0.06 to 0.45 ms a tick on the live reads (Node), at most 0.8 ms with 60% of the moves at 0.0%
(every p is then tried).

What the fixed tests pin (`tests/hub-bubble-size.test.mjs`): the 0.0% sweep (49% to 60%, p within 0.05 of the 49% field
and 0.03 a step, area by the move kept where it fills with only the 0.0% at the floor); a field the bubbles cannot
fill keeps its sizes in order; the live walk follows the engine's own decision with the key (a held scale only ever
serves the rule it was solved for); a resize (`setSize` solves with the old rule's weights, then `setItems` hands the
new rule under its key) ends at the fill for every read and pair of widths; BubbleField hands the engine the rule's
key. `tests/hub-heatmap-bubbles.test.mjs` checks the two labels. The 0.0% sweep, the field that cannot fill and the
key check fail on `cc2dc1f`.

Not changed here:
- 1,280 px windows (an 878 px plot, also a 1,920 x 1,080 laptop at 150%) stay on the tablet tier with 45 bubbles; the
  desktop tier starts at an 880 px plot as asked. A lower edge (about 840) is a product call.
- On real laptop screens (768 or 864 px tall, with the browser's own bars) the Subnet field and its controls can sit
  partly below the fold; capping the height by the window too would need the engine to know the height (its tier is
  by width only).
- The engine tests still build a 1,000 x 384 world; `hub-smooth` edits that file, so they move after the merge.
- With `hub-smooth` merged, headless Chrome (software compositing) at DSF 2 steps the 100-bubble, 640 px field down a
  quality tier and subnet drag frames reach a 33 ms p95 (code review, merged tree). The governor reads the canvas's
  own cost, which software compositing inflates; it needs a measure on a real GPU desktop after the merge.
  Settled by the ship's perf review: the step comes from headless Chrome drawing the canvas on the CPU (no
  acceleration); with Chrome's accelerated canvas (raster in the GPU process, SwiftShader standing in for a GPU) the
  field held DPR 2 at tier 0 in every run. The evidence is in the ship's review fixes below.
- Up to about 59 of 100 bubbles can sit at or within a fraction of a pixel of the floor on narrow desktop fields over
  1H (964 x 560): about 45 subnets read 0.0% there, and those sit at the floor by design.

## Dec 16, 2026: Bubbles ship, integration

Branch `hub-bship`, from main at `de0eb5a` (PRs 20 to 24 since `hub-smooth`'s base): `hub-smooth` (`140cfcf`) merged
first, then `hub-bsize` (`18af5cd`), both real merges. Not pushed, not merged to main.

The two conflicts:
- **HUB-NOTES.** Main, `hub-smooth` and `hub-bsize` each added sections at the end. Every section is kept, main's first,
  then "Bubbles smoothness on phones", then "Bubbles taller on desktop", then this one.
- **`page.tsx`.** Main's SEO change made the JSON-LD script `jsonLd(renderedAt)`; `hub-bsize` added the inline
  `heatViewScript()` (the stored view's mark before the first paint) after it. Both kept, in that order.

Where the size work meets the engine (git merged these files without a conflict; each was checked by hand and is now
pinned by a test):
- **Count, height, rMax, the ad.** The engine takes its tier from `bubbleTier(world.W)`, which is `hub-bsize`'s: 100
  bodies and a 560 to 640 px field from an 880 px plot (45 and 30 at the tiles' height below), rMax 24% of the short
  side, the ad at 60, 56 or 52 px. `BubbleField.tsx` is `hub-bsize`'s (`hub-smooth` did not change it): it hands the
  engine `setSize(W, tier.h)`, so `hub-smooth`'s canvas is sized from the taller field, in whole device pixels at the
  governor's DPR, and the ad the canvas draws is the same circle the size rule takes out of the fill.
- **The size rule.** The engine solves its scale for the weights it is handed; those are `ruleWeight` under the field's
  rule, and the scale key names the rule, so `hub-smooth`'s keepScale only ever holds a scale for the rule it was solved
  for.
- **Physics.** `hub-smooth`'s `step(w, dt)` (each frame in equal steps of at most 1/120 s) and `hub-bsize`'s `homeAt`
  (the wander held at the 384 px field's 12 px), `seedPack` and `relaxPack` are separate lines of `bubbles.ts`. At 60 Hz
  a frame is two steps of exactly 1/120 s, the step `hub-bsize`'s simulations ran, so its overlap and creep numbers
  hold for the merged engine.
- **The governor.** Its tiers follow the screen's DPR, not the field, and nothing in it counts bubbles; it judges the
  100-bubble field by that field's own cost. Whether it steps a DSF 2 desktop down for a cost a GPU would not have is
  the next stage's measure. Measured at the ship's review: it steps down only where the canvas is drawn on the CPU (the
  ship's review fixes, below).
- **CSS and the heatmap.** `hub-smooth`'s `.bb-ad.is-cv` rules and `hub-bsize`'s reserved desktop height
  (`html[data-hv] .hm-fig[data-hk]`) sit side by side; `Heatmap.tsx` keeps `hub-smooth`'s deferred view and early
  chunk fetch with `hub-bsize`'s `data-hk` and its "Size" labels.

**Tests.** No test of main or either branch was dropped: every test title each branch added is in the merged files,
and no test file lost a test. `hub-bsize` noted that the engine tests still build a 1,000 x 384 world; they still do
(the engine takes any size), and `tests/hub-bubble-engine.test.mjs` gains two tests that run the merged engine on
`BubbleField`'s path with the Dec 16 live tiles (16:14 UTC), both heatmaps and every window: at 1,518 x 640 (DPR 2),
1,174 x 587 (DPR 1.25) and 1,038 x 560 (DPR 1.5), 100 bodies (101 with the ad), each at the radius its rule weight
gives, the field filled to at least 0.6, the canvas at the plot times the DPR, the governor's best tier, no overlap in
the first packing and under 2 px after a second of drift at 60 Hz (the most, 1.48 px, subnets 1D at 1,518; `hub-bsize`
measured up to 1.9 px for neighbours drifting together); and a 374 px phone plot at DPR 3 (30 bodies at the tiles'
472 px) and a 760 px tablet (45).

**Gates** (no server running): lint clean; build "○ /swarm/hub 10m 1y", prerender-manifest
`initialRevalidateSeconds` 600; `tsc --noEmit` clean; `npm test` 842 of 842.

**Browser smoke** (this tree's build on 127.0.0.1:3831 as www.joinswarm.ai, headless Chrome with no GPU: the counts,
sizes, tier and DPR are real; no timing is judged here):
- 440 x 956, DSF 3, touch: the crypto field 30 bubbles and the ad, the subnet field 30; field 374 x 472 (the tiles'
  height), canvas 1,122 x 1,416, governor tier 0 at DPR 3, fill 0.56 on both; a sideways finger drag moved BTC and
  SN71 120 px with the finger, still tier 0 after.
- 1,920 x 1,080, DSF 1: crypto 100 and the ad, subnets 100; field 1,518 x 640, figure 676 px (the field and its 36 px
  legend, the height the CSS reserves), canvas 1,518 x 640, tier 0 at DPR 1, fill 0.601 and 0.600, the largest subnet
  at the 154 px cap; a mouse drag moved BNB and SN118 120 px.
- No console errors at either size; `html[data-hv]` read "mkt sn" after both switches.

Left for the next stages of this ship: `hub-smooth`'s four governor minors (the late cost sample, a calm drift at 30 Hz
while scrolling, 120 Hz windows with motion, the recovery wording), the BTCC logo in the ad, and the desktop measure of
the 100-bubble field at DSF 1, 1.25, 1.5 and 2.

## Dec 16, 2026: Bubbles ship, the BTCC logo and the governor minors

Branch `hub-bship`, on the integration above (`523cc19`). Not pushed, not merged to main.

**The logo.** Jesus: "make sure ur using the actual btcc logo if ur putting it on the bubbles", then "dark bubble is
ok" (variant a). The ad bubble now shows BTCC's own white lockup (the four-petal X symbol and "BTCC") in place of the
typed name: AD, the logo, 20% deposit, bonus up to, $30,000. It is 0.55 of the circle's width (66 px at the desktop's
60 px radius, 62 at the tablet's 56, 57 at the phone's 52), pure white, never tinted.
- Source: BTCC's own post on X of Dec 15, 2026, https://x.com/BTCCexchange/status/2132777691992719572 (the lockup at
  321 x 79 lifted off its flat dark ground, each pixel's alpha its place between the ground and white), cross-checked
  with the symbol of BTCC's App Store and Google Play icons (the same in both) and the lockup on BTCC's X post of Dec 16
  and its X and YouTube banners. Downscaled, never up, to each width at 1x, 2x and 3x. Provenance with every URL, time
  and sha256 is the verify stage's `provenance.json` (scratchpad `btcc/verify/final`).
- Files: `public/swarm/coins/btcc-v1/btcc-lockup-white-{66,62,57}w@{1,2,3}x.png`, nine PNGs, byte for byte the verify
  stage's (sha256 pinned in `tests/hub-bubble-ad.test.mjs`), 28,520 bytes in all (1,038 to 5,840 each; Pillow's
  optimizer saved nothing). Served by our own origin; no new host, no third-party request.
- Where they live: not `public/hub/ads`. On joinswarm.ai the catch-all rewrite sends every path outside `/swarm/` (and
  the other listed prefixes) to the 404 page, so `/hub/ads/...` would be a 404 there (checked on the local build). They
  sit under `/swarm/coins/btcc-v1/`, beside the coin logos' `v<N>` folders, so the main site's host gets no new route:
  its existing `/swarm/coins/:path*` redirect to joinswarm.ai covers them as it covers the coin logos, and joinswarm.ai
  serves them with the coin logos' existing header, `public, max-age=31536000, immutable` (`next.config.ts` is main's
  apart from comments). A changed file goes in a new folder (`btcc-v2`), never over these. The coin logos' refresh
  script removes only `v<N>` folders, so it never touches this one. This stage first put them under `/swarm/ads/v1/`
  with a new redirect on the main host; the review fixes below moved them.
- Code: `lib/hub/charts/bubbleAd.ts` (pure) gives the widths, the files and the srcset, and `adLogoFile(logo, dpr)`:
  the smallest file at least the logo's width times the DPR, so a file is never drawn larger than its own pixels.
- The link (`BubbleField.tsx`): `<img class="bb-ad-logo">` with the 1x, 2x and 3x srcset, its width and height set
  (no shift when it loads), `alt=""`; the name stays as a visually hidden word (`.bb-ad-n`, clipped to 1 px) for
  screen readers. The link's `aria-label` ("Ad: BTCC, 20% deposit bonus up to $30,000 (opens in a new tab)"), href,
  `target="_blank"` and `rel="sponsored noopener noreferrer"` are unchanged. `.hm .bb-ad` gets `padding: 0 0 6px`, so
  the stack sits 3 px above the centre (the logo's row is 3 px taller than the name's was: the amount, the widest line,
  ends no lower than before). In forced colours the image is hidden and the word shows in its place.
- The canvas (`bubbleDraw.ts`): the ad's sprite draws the same logo from the file its resolution needs, at the logo's
  width and its own proportions, on whole device pixels (1:1 with the file at DPR 1, 2 and 3). The file starts loading
  with the field's first items. Until it has decoded, the sprite shows the name as a word in the logo's place; once it
  has, the sprite is built again once. At a new resolution a larger file already decoded is drawn smaller at once, then
  the file it needs; a smaller one is never drawn larger: the old sprite stays (scaled) until the needed file has
  decoded. The word never comes back once the logo has shown. A file that fails to load leaves the word (once the logo
  has shown, the largest file already decoded instead: the review fixes below).

**The governor minors** (from `hub-smooth`'s verify), each with a test that fails on the code before it:
- a, a late cost sample. The MessageChannel ping that times a frame's rendering could arrive after the next frame's
  loop; it then timed the wait for that frame too (a frame or more), and a browser that delivered every ping late
  would read a duty near 1 and step a fast phone down. Now such a sample counts the loop's own work only
  (`pingCost`). Engine test: a 2 ms field whose pings all arrive after the next frame keeps DPR 3 and reads 2 ms
  (before: 21 ms); a unit test of `pingCost`.
- b, a calm drift at 30 Hz while scrolling. Only a half-rate tier (or 30 Hz below the best) held still during a
  scroll; at the best tier a calm drift drew a DPR 3 canvas every frame of the scroll. Now any field at 30 Hz (Low
  Power Mode) holds a calm drift still while the page scrolls, at any tier, and goes on after with no jump (at most
  0.5 px a frame) and every frame drawn. The engine test now covers the best tier (before: 30 draws in a second of
  scrolling).
- c, 120 Hz windows with motion. A fling gliding after the finger has left, or the easing after a live update, draws
  every frame, 120 a second, and is judged (no finger down): a 6 ms field with 12% late frames stepped to DPR 2 at its
  first fling (2 s) and stayed there 98% of the time. Now a window's duty is its cost times at most 60 draws a second
  (`JUDGE_DRAWS`), whatever the screen; at 60 and 30 Hz nothing changes. Simulation test: 90 s at 120 Hz with a 1.5 s
  fling every 10 s and 12% late frames keeps DPR 3 the whole run (three seeds), as do 6 and 7.8 ms fields with no
  late frames; a 14 ms field moving all the time, a 14 ms field with the flings, and a 13.8 ms field at 60 Hz still
  step down.
- d, the recovery claim. The governor's header and the smoothness notes above now say what was measured: after a
  slowdown the field is back to full rate, and back to DPR 3 when the device can hold it (the review's headless model
  comes back to DPR 2 at full rate). A test pins the wording.

**Tests.** New: `tests/hub-bubble-ad.test.mjs` (3: the widths are 0.55 of every tier's diameter, the files' picks by
DPR, the nine files byte for byte with their sizes, pure white, 28,520 bytes); in `tests/hub-bubble-engine.test.mjs`,
the logo's word, decode and one rebuild at DPR 3 (1:1, untinted, whole device pixels), a new resolution both ways, a
failed load, and the late ping (4); in `tests/hub-bubble-governor.test.mjs`, the 120 Hz flings and `pingCost` (2).
Changed: the ad's sprite test (the logo and the hidden word), the 30 Hz scroll hold (the best tier too), the ad's fit
(the logo's row, the 3 px lift, the tablet's 56 px, and the word in forced colours), the ad link test (the `<img>`, the
hidden word, the CSS), the routing test (the new redirect, the files admitted on joinswarm; the review fixes below
gave the routing test back its main version).

**Gates** (no server running): lint clean; build "○ /swarm/hub 10m 1y", prerender-manifest
`initialRevalidateSeconds` 600; `tsc --noEmit` clean; `npm test` 851 of 851.

**Browser** (this tree's build on 127.0.0.1:3832 as www.joinswarm.ai; headless Chrome, no GPU: the files, sizes,
pixels and popups are real; no timing is judged; load average 0.65 to 3.54). The ad cropped at each size
(scratchpad `bship/logo/shots`), the field's tier pinned to the best for the crops, the ad held still by focus:
- 440 x 956 and 390 x 844, DSF 3 (r 52): the 57 px logo from the 3x file in the canvas and the `<img>`; the crop
  matches the 3x file 1:1 at offset 0 (mean difference 0.27 of 255; the 2x file enlarged 14.1, the 1x 23.9).
- 1,280 x 800 (r 56, a 62 px logo), DSF 1 and 2, and 768 x 1,024 at DSF 2: the 1x and 2x files, 1:1 (0.41, 0.34).
- 1,920 x 1,080 (r 60, a 66 px logo), DSF 1 and 2: 1:1 (0.37, 0.31).
- Every size: the logo's ink box is its width and height exactly (66, 62 or 57 px wide, 0.55 of the diameter), its
  brightest pixels 255, 255, 255, no tint beyond the ground's own 3 levels of blue; every clearance within 0.2 px of
  the mock's `measure.json` (the least, the amount: 7.7 px at r 52, 5.9 to 6.1 at r 56, 9.7 at r 60); the rows' boxes
  never overlap (5 px from the AD chip to the logo, 1 px from the logo to "20% deposit").
- Governed (not pinned), the field ran at the best tier everywhere but 1,920 x 1,080 at DSF 2, where the headless
  governor went to DPR 1.5 at half rate (no GPU here: the desktop DSF measure is the next stage's); the sprite took the
  2x file drawn smaller, with no word on the change.
- First frames: with the files held back 3.5 s, the sprite shows the word BTCC, then the logo from 3.2 to 3.5 s; with
  no delay, the word for 50 to 150 ms after the ad's first draw (none at 1,280); never the word after the logo.
- Reduced motion: the canvas ad (`is-cv`), the logo from the right file. Forced colours (emulated): the link is the ad,
  the image `display: none`, the word BTCC in its place, no overlap. No JavaScript: the Tiles view, no ad and no logo
  request (the Bubbles view needs JavaScript, as before).
- A tap (a click on desktop) at the ad's centre opened one popup to https://keychain.club/jesusmartinez/JMCryptoxBTCC
  at every size (aborted by the harness; Chrome sent the aborted navigation twice from that one popup). The link's
  `aria-label` is unchanged. No console errors.

Left: the desktop measure of the 100-bubble field at DSF 1, 1.25, 1.5 and 2 (the next stage); the main host's
`/swarm/ads` redirect for review; long-lived cache headers for `/swarm/ads/v1` if wanted. All three were settled by the
review fixes below.

## Dec 17, 2026: Bubbles ship, review fixes

Branch `hub-bship`, on `b09c0c8`: `3ef6c4b` (the code) and the commit with these notes. Not pushed, not merged to main.
Two reviews of `origin/main..b09c0c8`: code (one blocker, three minors, three nits) and smoothness (four minors, one
nit). Each finding and what became of it.

**Fixed**, each pinned by a test that fails on the code before it:
- The blocker: the logo stage had added a `/swarm/ads/:path*` redirect to the main site's host, whose routes never
  change. The nine PNGs moved to `public/swarm/coins/btcc-v1/` (`AD_LOGO_DIR`) and that redirect is gone:
  `next.config.ts` is main's apart from two comments, and `tests/hub-routing.test.mjs` is main's again. On this tree's
  build: joinswarm.ai serves the files 200 with `public, max-age=31536000, immutable` (the coin logos' existing rule);
  www.martinezaccess.com answers 307 to joinswarm.ai, as it does for every `/swarm/coins` path on main; `/swarm/ads/v1/...`
  is a 404 on both hosts, as on main. A new test checks each of the nine files against `next.config.ts`'s redirects,
  headers and the Swarm 404 rewrite, and that the coin logos' refresh script removes only `v<N>` folders; the coin
  logos' test admits this one other folder.
- The cache minor: the same move gives the files the year-long immutable cache, so a repeat visit decodes the logo
  with no 304 round trip first.
- Three ad sprite behaviours no test covered: a logo that decodes after a reduced-motion field has stopped (the loop
  starts once, draws the logo, stops), the DPR 3 to 2 rebuild that draws the decoded 3x file smaller at once (one
  rebuild, 132 device px of the 198 px file), and a decode after `destroy()` (no frame asked for, nothing drawn).
- The nit "the word can come back": once the file a new resolution needs has failed, the largest file already decoded
  is drawn (larger) in place of the word (`adLogoPick`). Test: DPR 2 to 3 with the 3x file failing keeps the 2x logo.
- The reserved desktop height: `data-hk` only when the field will mount (a tile with a reading), and the container
  query starts at 919.5 px, as the field's rounded tier does. At a 919.5 px container (a 986 px window, the panel half a
  pixel narrower): before, no reservation and a 0.045 shift when the field mounted; now 596 px from the first paint
  and 0.0001.
- The test regex with literal dash characters now uses escapes.
- Drags at a half-rate tier (smoothness minor): a half-rate tier saves only the calm drift's draws, and a drag draws
  every frame. A half-rate tier now also steps down when its median drawn frame, at every frame (at most 60 a second),
  would take more than 90% of the time (`GESTURE_DUTY`), and a step up to a half-rate tier needs the same to fit.
  Simulation test: the slow profiles' 18.5 ms frames at DPR 2 go to DPR 1.5 and stay; a 13 ms field keeps DPR 2; at
  30 Hz nothing changes.
- The desktop start (smoothness minor): on a desktop (`(pointer: fine)`) a start's first 500 ms are not overload
  evidence (`govStart`'s `settle`), as after a tier change, so the first frames, which build every sprite, no longer
  drop a desktop two tiers; a phone keeps the immediate exit. Tests: the governor on the review's 1,440 x 900 DSF 2
  model, and the engine with and without a fine pointer.
- The open major's line in `hub-bsize`'s notes and the integration's governor line now say what was decided (below).

**Decided: the desktop measure** (`hub-bsize`'s open major). The smoothness review ran the merged build (`b09c0c8`) at
1,440 x 900 and 1,920 x 1,080, DSF 1, 1.25, 1.5 and 2, both fields, idle, drag and fling, 2 to 6 runs each. Headless
Chrome draws the canvas on the CPU: draws a second and tiers are real, the governor's cost includes that raster. Tier
held while idle; draws a second idle and dragging, crypto / subnets:

| Screen | Tier held | Idle | Drag |
|---|---|---|---|
| 1,440, DSF 1 | DPR 1, full rate, 100% | 59.8 / 59.9 | 60 / 60 |
| 1,440, DSF 1.25 | DPR 1.25, full rate, 100% | 59.8 / 59.7 | 60 / 60 |
| 1,440, DSF 1.5 | DPR 1.5, full rate, 90 to 100% | 59.7 / 59.7 | 58.8 / 60 |
| 1,440, DSF 2 | DPR 2 or 1.5, half rate (subnets DPR 1 for 11 to 17%) | 32.5 / 32.1 | 60 / 58.6 |
| 1,920, DSF 1 | DPR 1, full rate, 61 to 100% | 59.5 / 59.8 | 60 / 60 |
| 1,920, DSF 1.25 | DPR 1.25, full rate, 100% | 59.5 / 59.7 | 60 / 60 |
| 1,920, DSF 1.5 | DPR 1.5, half rate, 89 to 100% | 37.1 / 30.1 | 58.5 / 59.4 |
| 1,920, DSF 2 | DPR 2 to 1, half rate | 33.1 / 30.6 | 60 / 44 |

On the CPU the governor's cost grows with the canvas's pixels (about 3.4 ms plus 4.6 per million: 5.6 ms at 0.58
million, about 21 at 3.89), and a trace at a pinned DPR 2 at 1,920 spent 847 ms a second in Commit against 44 ms of
script. With Chrome's accelerated canvas (raster in the GPU process; SwiftShader stands in for a GPU here) the cost
reads 1.2 to 2.6 ms at every size, and the field held its best tier for 100% of three 92 s runs on both fields, with
no tier change: DPR 2 at full rate at DSF 2 at 1,440 and 1,920, and DPR 1 at DSF 1 at 1,920. So a desktop with canvas acceleration
keeps DPR 2 at full rate, and one that draws its canvas on the CPU steps down because the cost is real there: the
governor's desktop behaviour is right, and the major is closed with no code change for it. (SwiftShader's own 18 to 32
frames a second, DSF 1 included, are its CPU emulation, not a GPU's rate.)

**This stage's A/B** (`b09c0c8` against this tree's build on 127.0.0.1:3836 as www.joinswarm.ai, one server at a
time, interleaved A B B A, 3 runs each, medians [min..max]; load average 0.55 to 1.37; headless Chrome with no GPU:
draws a second, tiers, steps and frame deltas are real, main-thread time and the governor's cost are inflated; only
t.whop.tw and `/_vercel` were aborted, no Vercel answer):
- 440 x 956, DSF 3, 1x CPU (the iPhone): DPR 3 at the best tier for 100% of all six runs; idle 59.7 [59.7..59.9]
  against 59.9 [59.8..59.9] draws a second at 0.13 px steps; drag 60 against 60. Unchanged.
- 390 x 844, DSF 3, 4x CPU: drag 57.5 [56.2..60] draws a second against 39.9 [38.2..53.5], frame p95 16.8 against
  33.4 ms, frames over 16.7 ms 1 [0..2] against 29 [4..32]; it drags at DPR 1.5 (before: DPR 2 at half rate). Idle
  30.4 against 29.8 moves a second at 0.2 px steps.
- 412 x 915, DSF 2.625, 4x CPU: drag 56.2 [56.2..60] against 59.5 [39.7..60.1], p95 16.7 [16.7..16.8] against 16.8
  [16.7..33.4]. DPR 1.5 at half rate for 88 to 93% of two runs; in the third it went to DPR 1 for 55% of the run (a
  15.1 ms frame at DPR 1.5 is 0.906 of the time at 60 a second, just over the bar), then back to 1.5.
- The phone switch, 3 more runs each (load 0.23 to 0.88): every sprite drawn 827 [821..1090] against 910
  [872..1107] ms at 412 px and 1012 [824..1321] against 1169 [1067..1186] ms at 390 px. No change (the first A/B's
  412 px switch read 1342 against 761 ms, inside the earlier runs' own spread of 693 to 1440).
- 1,920 x 1,080, DSF 2: no overload at the switch in any run (before: 3 of 3 went to DPR 1.5 at half rate within
  0.5 s, at 34 to 45 ms frames); the windows step it one tier at a time from 2 s. Subnet drag 60 [60..60] against 50.7
  [48.5..60], p95 16.8 against 33.4 ms, frames over 16.7 ms 0 against 14 [0..17]. The price: the subnet field draws
  at DPR 1 for 75 to 86% of each run (before 0 to 37%): two of its three steps there were the drag bar (15.9 and 16.7
  ms frames at DPR 1.5), one the duty bar (12.7 ms, 0.76), and at 6.5 to 8.5 ms a frame at DPR 1 the way back up does not fit the drag
  bar; the crypto field at DPR 1.5, half rate, 76 to 95% (before 86 to 100%).
- 1,440 x 900, DSF 2: no overload at the switch (before: 1 of 3); drags 60 a second both ways; the subnet field at DPR
  1.5 for 56 to 100% of the run where it held DPR 2 at half rate before (its 13 to 18 ms frames at DPR 2 are over the
  drag bar, though drags there held 58.7 to 60 a second before).
- Only where the canvas is drawn on the CPU: with acceleration the cost is 1.2 to 2.6 ms and neither rule fires.

**The ad and its files** on this tree's build: the ad cropped at 440 x 956 DSF 3, 768 x 1,024 DSF 2, 1,440 x 900 DSF 1
and 1,920 x 1,080 DSF 2: the canvas and the `<img>` both draw the file their resolution needs from
`/swarm/coins/btcc-v1/` (57w@3x, 62w@2x, 66w@1x, 66w@2x), the only logo request; the link's `aria-label`, href,
target and rel exact; no console errors.

**Not fixed:**
- The late-only step-down (smoothness minor: a canvas whose GPU work is the bottleneck reads a small main-thread cost
  and is never stepped down). The rule proposed, three windows with half the frames late, would not fire on the case it
  is for: in the review's SwiftShader runs at 1,920 x 1,080 DSF 2 the governor's late share was 0.25 to 0.44 in most
  windows (0.69 once), because a frame rate that stays slow reads as a slower display (the interval estimate settles
  at 30 Hz, and a 55 ms frame is only sometimes over 1.5 intervals). That is the design that keeps Low Power Mode's
  30 Hz from being blamed. A lower bar would step a field down for lateness it does not cause (the page busy
  elsewhere), which the governor never does without its probe. No GPU has been seen this slow for 101 sprites.
- The 440 px phone's layout shift landing on `#subnet-heatmap` (0.119; 0.346 on the live baseline; the same with no
  view stored). It is the server's 324 px tiles variant (ChartFigure's design widths: an svg at 100% width with a
  fixed viewBox) scaled to a 374 px plot, 600 px tall until the exact-width render makes it 520. Bubbles adds nothing
  to it. A fix (a server variant at another width, or one whose height does not scale) changes the shared chart figure
  and the page's HTML, and belongs in its own change.

**Mutants** (16, each run against the test files that cover it on a copy of this tree): 13 fail a test: the routing
redirect put back, a decode that does not restart a stopped field, no larger decoded file at a new resolution, the
fallback after a failed file dropped or taken while the needed file still loads,
the drag bar removed, skipped on the way up or held at 60 draws at 30 Hz, the settle ignored, the engine always or
never fine, `data-hk` without its test, the container edge back at 920 px. Three survive, all equivalent:
`destroy()` without `adImgs.clear()` and the decode's settle without its engine-gone check (`destroy()` empties the
field, so `kick` cannot start a frame; the decode-after-destroy test pins what can be seen), and the drag bar at a
full-rate tier too (a full-rate tier's duty already counts every frame).

**Tests:** 858 (851 at `b09c0c8`): new, the logo's routes (1), the logo after a failed file, after a reduced-motion
stop, after `destroy()`, and the desktop start in the engine (4), the drag bar and the desktop start in the governor
(2); changed, the DPR 3 to 2 rebuild, the stored view's CSS test (`data-hk` with a reading, the 919.5 px edge, the
regex), the coin logos' folder list, the logo's paths, and the routing test, back to main's.

## Dec 17, 2026: Crypto heatmap first

Branch `hub-mktfirst`, from main at `250307b`. Not pushed, not merged to main.

Jesus: "put crypto heatmap at the top, fear & greed index at the bottom / Then Tao price, subnet heatmap, etc."

**What moved.** In Market sentiment (`SentimentSection.tsx`) the Crypto heatmap (`#crypto-heatmap`) is now the page's
first panel and the Fear & Greed panel (`#sentiment-btc`: its Fear & Greed, Perps and ETH/BTC tabs and the macro table
under them, unchanged) comes after it. The Bittensor section follows as before (announcements when the bot token is
set, TAO price, Subnet heatmap and the rest). Nothing else moved: the section keeps its id `sentiment`, its title
"Market sentiment" and its sidebar and menu entry; its Updated stamp is still Fear & Greed's time; the footer's
Sources and method keeps its lines in the same order. Comments that described the old order were updated
(`SentimentSection.tsx`, `MarketHeatmap.tsx`, `charts/MacroTable.tsx`).

**What depends on the order, checked:**
- The stored Bubbles view's height: `heatViewScript` marks `html[data-hv]` before the panels and
  `charts-heatmap.css` reserves the height on the figure itself (`.hm-fig[data-hk="mkt"]`), so the order does not
  matter. With `swarm-hub-view-mkt-v1` = bubbles at 1,440 x 900 the figure holds 596 px from the first frame to the
  end and no layout shift is recorded (3 of 3 runs).
- The gold hand-off: it follows the bottom CTA only. At the top of the page one gold button is on screen at both sizes
  (the sidebar's or top bar's Join Swarm, `html[data-cta]` "out"), with Tiles or Bubbles; none without JavaScript.
  The heatmaps never use gold.
- The scroll spy works by section: Market sentiment is marked at the heatmap and at Fear & Greed, Bittensor at TAO
  price.
- In-page links: no link in the code points at `#crypto-heatmap` or `#sentiment-btc`; the jump bar, the landing on a
  Bittensor anchor and the quick search only target the Bittensor section, which did not move (its top is at the same
  place, 1,932 px at 1,440 and 2,095 px at 440, as before).
- The skip link is still the first thing Tab reaches and lands on `#main`.
- JSON-LD: one script, unchanged (the built hub's test in `tests/hub-seo.test.mjs` passes).
- The outline: h1 "Swarm data hub: Bittensor analytics", h2 "Market sentiment", h3 "Crypto heatmap", h3 "Fear & Greed
  Perps ETH/BTC", h2 "Bittensor subnet analytics", h3 "TAO price", h3 "Subnet heatmap".
- Without JavaScript the order is the same, the heatmap shows its server tiles and Fear & Greed its tabs.
- Tests: no test pinned the old order of the two panels (`tests/hub-seo.test.mjs` and
  `tests/hub-sentiment-views.test.mjs` find the Fear & Greed panel by its id). New `tests/hub-mkt-first.test.mjs` (3):
  the section's source order (the heatmap first, then the Fear & Greed panel, nothing else), the page's (the h1,
  Market sentiment, then Bittensor), and the built hub's panels and headings in their new order. Its source test fails
  on main's `SentimentSection.tsx` and its built hub test fails on main's build.

**Gates** (no server running): lint clean; build "○ /swarm/hub 10m 1y", prerender-manifest
`initialRevalidateSeconds` 600 and `initialExpireSeconds` 31536000; `tsc --noEmit` clean; `npm test` 898 of 898.

**Browser** (main's build at `250307b`, then this tree's, each on 127.0.0.1:3851 as www.joinswarm.ai, one at a time,
the same scripts; headless Chrome, no GPU; only t.whop.tw and `/_vercel` aborted, no Vercel answer; load average 0.2
to 1.4). At 1,440 x 900 DSF 1 and 440 x 956 DSF 3 (touch): the first panel on screen is the Crypto heatmap (main: Fear
& Greed); no console errors; no horizontal overflow (scroll width 1,440 and 440, no element past the edge), with Tiles,
with Bubbles stored and without JavaScript.

CLS at the top (a fresh page per load, no scroll and no input, from the navigation to 6 s after load; 3 runs each,
every run listed):

| Screen, stored view | main (`250307b`) | this branch |
|---|---|---|
| 1,440 x 900, Tiles | 0.0002, 0.0001, 0.0001 | 0.0032, 0.0008, 0.0008 |
| 1,440 x 900, Bubbles | 0.0002, 0.0001, 0.0001 | 0, 0, 0 |
| 440 x 956 DSF 3, Tiles | 0.0052, 0.0052, 0.0052 | 0, 0, 0 |
| 440 x 956 DSF 3, Bubbles | 0.0052, 0.0052, 0.0052 | 0, 0, 0 |

- On main the phone's 0.0052 is the macro table under Fear & Greed taking its height at hydration; that panel is now
  under the fold.
- On desktop with Tiles the 0.0008 is the heatmap's figure going from the server's 436 px to 420 px at hydration (its
  design width's tiles, ChartFigure), which moves the Gainers and Losers row 16 px; on main that happened under the
  fold. The first run's extra 0.0024 is a tile's text at 263 ms, the first load after the server started.
- On the phone the heatmap's server tiles (600 px, scaled from the 324 px design width) become the 374 px plot's own
  (520 px) at hydration, as on main; what moves is under the fold at 956 px, so no shift is counted, but the tiles
  redraw in the first screen.

Screenshots of the page's top: `top-desktop.png` and `top-phone.png` (scratchpad `mktfirst/for-jesus`); main's and
the Bubbles and no JavaScript ones in `mktfirst/before` and `mktfirst/after`.

**Not changed (for review):**
- A stored Bubbles crypto field now starts at load, in the first screen, while the rest of the page hydrates; it used
  to start only when scrolled to (the field pauses off screen). On the phone (440 x 956 DSF 3) the governor stepped it
  to DPR 2 within the first second in 2 of 9 loads and it was still at DPR 2 at 8 s; started 4 s after load it held
  DPR 3 in 6 of 6. Headless with no GPU; Tiles, the default, is not affected. A desktop has the governor's 500 ms
  start settle, a phone does not.
- The BTCC ad bubble is now in the first screen for readers with Bubbles stored.
- The section's Updated stamp (Fear & Greed's read, 11:03 UTC in the screenshots) now sits right above the heatmap,
  whose own source line shows its newer read (11:11 UTC).
- The footer's Sources and method lists Fear & Greed's lines before the heatmap's, the old page order.

**After review (same branch).** Fixed: the two CSS comments that still gave the Fear & Greed chart on a phone's first
screen as their reason (`hub.css`, the phones' 22 px h1; `charts-sentiment.css`, the phones' sources under the title)
now say that held until Dec 17, 2026 (the rules stay); `MarketHeatmap.tsx` keeps main's doc comment with only its first
line changed, so the diff no longer restates the marks read's timing; `tests/hub-mkt-first.test.mjs` finds the JSX by
pattern, so a reformat does not fail it (it still fails on main's `SentimentSection.tsx`). Left for Jesus or their own
change: the section's Updated stamp (which read it should follow is his call), the footer's order and the BTCC bubble
(nothing else moves), the phone governor's start (a phone's immediate exit is the governor's own choice, `govStart`),
the heatmap's hydration resize (the shared `ChartFigure`), and `/#sentiment-btc` landing a little past the panel's top
(no link points there; `HashLanding` lands Bittensor anchors only).

## Dec 17, 2026: Stake flow after runtime 508

Branch `hub-sflow` (from `250307b`, main with PR 27). Not pushed, not merged.

**Asked.** Jesus, Dec 17, 2026, about 10:55 UTC: "the stake flow isn't showing data atm". The live page (curl of
www.joinswarm.ai at 10:47:28 UTC, `x-vercel-cache: HIT`, age 517 s) read:

| Window | Blocks | Pool check | Days compared |
|---|---|---|---|
| 1D | 9,734,452 to 9,741,643 | 4 of 139 within 0.05 τ, counters off, no flows shown | |
| 7D | 9,691,263 to 9,741,643 | 4 of 136 within 0.05 τ, counters off, no flows shown | |
| 30D | 9,525,600 to 9,741,600 | 13 subnet days over 0.05 τ | 29 of 30 |
| 90D | 9,093,600 to 9,741,600 | 13 subnet days over 0.05 τ | 89 of 90 |

The day missing from 30D and 90D is the newest, 9,734,400 to 9,741,600: its pair failed the same guard.

**What changed on chain.** The subtensor runtime went from spec 507 to 508; the first block it ran is 9,737,441.
Runtime 508 brought a pool liquidity tax (`pallets/subtensor/src/coinbase/pool_liquidity_tax.rs`, run by `block_step`
after the coinbase): each block it burns `floor(SubnetTAO x f / 2^64)` of every non-root pool's TAO, and the matching
alpha, with `f` the runtime's `pool_liquidity_tax_fraction_q64` of the yearly rate in `SubtensorModule.PoolLiquidityTaxBps`
(`1 - (1 - bps/10,000)^(1/2,628,000)`, rounded up one unit, capped at 5,000 bps; reserves never go under 0.001 τ). It books
the burn on neither `SubnetTaoFlow` nor `SubnetProtocolFlow`. The rate's default is 0: the upgrade itself moved nothing.
Root set it to 1,800 bps (18% a year) in block 9,737,500 (Sudo, `PoolLiquidityTaxBpsSet { bps: 1800 }`), so every block
from 9,737,501 burns 7.5514e-8 of each pool, 0.0544% a day. A pool's change is now its net flow plus its chain flow
minus the tax, so every subnet with no short open missed by about its share of the tax, and the guard (rightly, by its
rule) read the counters as off.

**Evidence** (archive.chain.opentensor.ai, plain JSON-RPC, decoded with runtime 508's metadata; the readings are the
fixture `tests/fixtures/hub/bt-flows-tax-2026-12-17.json.gz`):
- Over 9,737,440 to 9,737,441 and 9,737,441 to 9,737,442 every registered subnet's pool equals its counters to the rao.
  `SubnetTaoFlow` is still exactly stake in minus stake out.
- `PoolLiquidityTaxBps` reads 0 at 9,737,442 and 1,800 from 9,737,500 to 9,741,752.
- Block 9,737,501 holds 139 `PoolLiquidityTaxed` events, one per registered non-root subnet, 0.140400832 τ in all. 116 of
  them equal the model on the pools at 9,737,500 to the rao, 137 within 2 rao (SN51 5 rao, SN64 3 rao: the block's own
  coinbase moves the pool first).
- With the modelled tax added back, the live 1D's start to the fixture's head (9,734,452 to 9,741,752) has 66 of 139
  subnets within 0.05 τ, every one with no position open; before, 4. The 299 blocks 9,737,442 to 9,737,741 (241 of them
  taxed) have 133 of 139 within, the rest with a position open. A window wholly on runtime 507 (9,734,452 to 9,737,440) reads as before: 79 of 139, SN104 left out.
- Runtime 508's own test (`tests/pool_liquidity_tax.rs`) says the burn leaves `TotalIssuance` as it is in the default
  Burn mode (the drop is in `TotalTaoBurned`) and takes it off `TotalStake`.

**The fix** (`lib/hub/subnetFlows.ts`, `lib/hub/supply.ts`):
- `poolTaxFractionQ64` ports the runtime's fraction to the unit (1,800 bps: 1,392,988,409,289). `POOL_TAX_RATES` is the
  rate's schedule as read on the chain (`{ setAt: 9,737,500, bps: 1,800 }`); when root sets it again, add a row with the
  `PoolLiquidityTaxBpsSet` event's block.
- Each pool's tax over a window is modelled from its pool at both ends: `((t0 + t1) x K) >> 65`, `K` the sum of `f` over
  the taxed blocks (`scheduleTax`, `poolTaxRao`), and added back before the check. Its error, `(|t1 - t0| x K) >> 65`, widens
  the 0.05 τ tolerance for that subnet only (`classifyMiss`, `shortsExplain`). The flows do not move: each is still its
  `SubnetTaoFlow` change.
- The guard is unchanged (`flowGuard`): a window or day still hides when most subnets with no short on the books miss.
  Moving every balanced subnet's `SubnetTaoFlow` by 0.2 τ still hides the 1D (tests).
- 1D and 7D read the rate at both window ends, one more key in the `state_queryStorageAt` calls they already make (0 new
  POSTs, no new historical block; the reader asks a StorageValue's one key and keeps it under `VALUE_NETUID`). The
  schedule is used when the reads match it or are missing; one rate read at both ends that the schedule lacks is used
  over the window and logged ("add a row"); anything else hides the window, How: "pool tax rate not known for the
  window, no flows shown". 30D and 90D use the schedule alone (a day block holds no rate and is never read again).
- `hub-bt-recent` moves to v9 (revalidate 600, unchanged), so no v8 entry, whose 1D and 7D the tax hid, is shown after a
  deploy. The `hub-bt-net-day-v1` and `v2` keys are unchanged: their entries hold the readings, and the check runs on
  every render.
- How to read this, only where a reading changes: Pool check gets "after the pool tax" when the window holds a taxed
  block, and a Pool tax line, the modelled tax over the counted pools: "-596 τ, 18% a year from block 9,737,501" (the
  block only when the window starts before it). The Chain flow definition's Pools now ends "net flow, chain flow, shorts
  and the pool tax."

**The seed** (`lib/hub/netDaySeed.ts`, `node scripts/build-netday-seed.mjs`): refreshed at head 9,741,855, 92 day blocks.
Only 9,741,600 was new (9,079,200 left the plan): one historical read at 11:26:03 UTC. The script's checks pass; its
pair 9,734,400 to 9,741,600 stands with SN11 left out (-436.86 τ flow, -13.92 τ off after the tax, no position open).

**After, on the readings of the fixture:**

| Window | Pool check | Left out | Pool tax |
|---|---|---|---|
| 1D, 9,734,452 to 9,741,752 | 66 of 139 within 0.05 τ after the pool tax | SN137 (-1.28 τ off) | -596 τ |
| 7D, 9,691,352 to 9,741,752 | 64 of 136 within 0.05 τ after the pool tax | SN61 (-4.60 τ), SN104 (-2.97 τ) | -594 τ |
| Day 9,734,400 to 9,741,600 | 67 of 138 within, the pair stands | SN11 | -568 τ |

Without the tax added back that day's guard was 13 balanced against 81 off; with it the day is back in 30D and 90D.

**This branch's build, read from the archive at 11:33 UTC** (`next start` on a local port, `/` with Host www.joinswarm.ai,
the build's prerender):

| Window | Blocks | Pool check | Pool tax | Net flow | Top in | Top out |
|---|---|---|---|---:|---|---|
| 1D | 9,734,684 to 9,741,875 | 66 of 139 within 0.05 τ after the pool tax, SN137 left out | -613 τ | -29,775.6 τ | SN24 618.4, SN39 505.5, SN66 269.7 | SN14 -7,474.4, SN28 -3,041.3, SN95 -2,234.2 |
| 7D | 9,691,495 to 9,741,875 | 64 of 136 within 0.05 τ after the pool tax, SN61 and SN104 left out | -611 τ | -68,069.0 τ | SN66 3,215.4, SN9 3,126.7, SN39 1,935.2 | SN51 -7,861.7, SN14 -7,690.7, SN95 -4,894.5 |
| 30D | 9,525,600 to 9,741,600 | 85 subnet days over 0.05 τ after the pool tax, 30 of 30 days | -568 τ | -200,414.6 τ | SN39 3,554.7, SN74 2,651.3, SN66 2,497.1 | SN51 -23,830.2, SN64 -15,759.9, SN4 -13,933.9 |
| 90D | 9,093,600 to 9,741,600 | 85 subnet days over 0.05 τ after the pool tax, 90 of 90 days | -568 τ | -432,612.5 τ | SN48 3,457.6, SN74 2,624.4, SN39 2,259.0 | SN64 -44,012.8, SN3 -30,903.7, SN4 -27,753.3 |

The newest day, back in 30D and 90D: net -28,262.8 τ over 138 subnets, root -33,131.0 τ. Its 72 subnet days over 0.05
τ are most of the 85: 54 with a position open, 17 under 1 τ or 1% of the flow, SN11 left out.

**Side note, not changed:** the Supply panel reads `TotalIssuance`, which the burn does not lower in Burn mode, so the
pool tax's TAO (about 0.14 τ a block now) still counts as issued there.

**Tests:** new `tests/hub-bt-flows-tax.test.mjs` (11, on the fixture): the fraction and schedule, block 9,737,501's events,
the upgrade blocks to the rao, the live 1D and 7D hidden without the tax and shown with it (flows equal to the
`SubnetTaoFlow` changes), windows before and after the switch, the guard still hiding counters that are off and an
unknown rate, `windowTax`, the day pair and its How, the seed's readings against the fixture's, and the reader's one key
for a StorageValue. Changed: the cache key tests (v9), the flow item lists (the rate's item), the day loader's stand-in
(it burns the tax as the chain does), and the Chain flow definition's test.

### Review fixes (same day)

Two reviews (chain and site) approved the fix; their small findings are fixed here, the rest say why not.

- **The guard's vote of shorted subnets is pinned.** `windowFlows` and `dayPair` now return the guard's own count
  (`votes`, not kept in any cache entry). On the fixture the 1D's 107 balanced are the 66 within (all books-free) and 41
  subnets with a position open whose short books explain their miss once the tax is added back (7 without it); 17
  books-free are off. 7D: 107 against 20. Moving 40 of the 66 balanced books-free subnets' `SubnetTaoFlow` by 0.2 τ
  leaves 1D shown (67 against 57); 50 of them hide it (57 against 67). The day across the switch: 106 against 18. The
  day pair's Pools stay the raw `SubnetTAO` change, and the model's slack widens `shortsExplain` and `classifyMiss` by
  exactly its own amount (tests). The six mutants the reviews found alive now fail a test.
- **A schedule of several rows is tested** before the chain has one: `poolTaxRateAt`, `scheduleTax` and `windowTax` take
  the rows as an argument (the chain's own by default). A row's own block still burns at the rate before it.
- **The rate in a layout the codecs cannot read** is left out of its item alone (`readSubnetMapsAt`, logged): the window
  then uses the schedule instead of losing every map at that block.
- **`POOL_TAX_SPEC` = 508**, the runtime the model was checked on (pool_liquidity_tax.rs, `block_step`'s order, no
  `record_*` call for the burn), next to `POOL_TAX_RATES`.
- **The seed script's canary** (`poolTaxCanary`): before any historical read it reads the rate at the head (one head
  read on the head node) and refuses to read or write while the rows do not have it ("add a row"); a head runtime newer
  than `POOL_TAX_SPEC` is printed as a note (diff the tax and the counters' call sites, then raise it). Run at 12:00 UTC
  with `--check --sample 0` (no historical read): head 9,742,021, runtime 508, 1,800 bps, the rows' 1,800. OK.
- **Tests:** `tests/hub-bt-flows-tax.test.mjs` has 14 now (3 new: the guard's vote with positions, the schedule of
  several rows, the seed script's canary; the reader's test also leaves an undecodable rate out alone). 909 in all.

**When root sets the rate again** (a `PoolLiquidityTaxBpsSet` event): add a `POOL_TAX_RATES` row with that event's
block, refresh the seed, deploy. Until then 1D hides up to a day and 7D up to a week (their ends read different rates:
How "pool tax rate not known for the window"), then they use the rate both ends read (logged "add a row"); every 30D
and 90D day after the change is modelled at the old rate and is a gap, so neither window is whole. The row mends every
day at once (day pairs are checked on every render, no cache key moves).

**7D once its window is wholly taxed** (its start passes 9,737,501 at about block 9,787,901, late on Dec 23 UTC): the
model takes each pool's mean of the two ends, so a pool that swings mid-week and comes back misses by the tax on that
swing. Replayed on the seed's 85 seven-day windows (day blocks, before the tax, taxed at 1,800 bps throughout; daily
points, so a lower bound), the path alone puts a median 18 subnets (p90 27, worst 33) past 0.05 τ plus the slack, and 1
(p90 2, worst 3) past 1 τ and 1% of the flow, left out when no position is open. Today's 7D guard is 107 against 20, so
even the worst case (74 against 53) shows. A three-point model through the 1D anchor (already read) moved the median
share only from 14.5% to 11.6% (worst 26.6% to 24.2%): not done. A day-by-day model from the cached day blocks would
couple the 10-minute read to the day-block entries: not done. Re-check on Dec 24: 7D's Pool check and the log's within
and left-out counts.

**Sensitivity** (chain review): the slack, half the tax on the pool's change between the ends, is over 0.01 τ on 60 of
139 subnets for 1D (median 0.0074 τ, the most SN14's 1.243 τ) and on 101 for 7D (median 0.0274 τ). A counter off by
0.06 τ on every books-free subnet hides 1D but not 7D; 0.1 τ hides both.

**The books-free subnets still off after the tax** are not the model. Split at the tax start (chain review, paced reads
at 9,737,499 and 9,737,501), about 10 of the 1D's are off before the tax (SN104 -2.98 τ, SN41 -1.43 τ, SN123 -0.93 τ and
smaller), and SN68 -3.92 τ, SN22 -3.60 τ, SN102 -0.63 τ, SN29 -0.46 τ, SN67 -0.17 τ and the day pair's SN11 -13.87 τ
fall wholly inside 9,737,741 to 9,741,600, where the model is within 0.0002 τ on the spans either side. They are new
unbooked moves of the known kind (books-free, negative, beside large outflows; runtime 508 also rewrote the swap
pallet's balancer). If their count keeps growing on windows after 508, bisect SN11 inside 9,737,741 to 9,741,600 (about
12 paced reads).

**This round's build, read from the archive at 12:03 UTC** (`next start` on a local port, `/` with Host
www.joinswarm.ai, the build's prerender, `x-nextjs-cache: HIT`):

| Window | Blocks | Pool check | Pool tax | Left out | Net flow |
|---|---|---|---|---|---:|
| 1D | 9,734,830 to 9,742,021 | 65 of 139 within 0.05 τ after the pool tax | -633 τ | SN137 | -30,031.5 τ |
| 7D | 9,691,641 to 9,742,021 | 62 of 136 within 0.05 τ after the pool tax | -632 τ | SN61, SN104 | -69,438.5 τ |
| 30D | 9,525,600 to 9,741,600, 30 of 30 days | 85 subnet days over 0.05 τ after the pool tax | -568 τ | SN11, 1 day | -200,414.6 τ |
| 90D | 9,093,600 to 9,741,600, 90 of 90 days | 85 subnet days over 0.05 τ after the pool tax | -568 τ | SN11, 1 day | -432,612.5 τ |

**Not done:** day blocks that also read the rate (a change day would still be a gap and the window still not whole, so
alone it changes nothing on the page until a row is added; worth it only with a model for the change day, such as a
rate bounded by the two ends' and fitted to the books-free subnets), and the day-by-day 7D model above.

## Dec 17, 2026: Pool tax burn

Branch `hub-taxshort` (from `dcf3afd`, main with PR 29). Not pushed, not merged.

**Asked.** Jesus, Dec 17, 2026: "can u calculate burn from this new tax?" At least: the TAO the pool tax burned in the
last day, since its start (Dec 16, 2026, 20:52 UTC), its rate, and the burn as a share of daily issuance, real numbers
only; the $ value follows the panel's τ/$ switch.

**Where.** Supply and halving already holds five tiles (TAO issued, Next halving, Yearly inflation, Net issued 30D,
Market cap), the most a panel holds, so the burn is a line of the panel's key, under the chart's keys, in both units'
keys (`charts/SupplyLive.tsx` `BurnKey`, `lib/hub/charts/supply.ts` `burnKey`): "Pool tax burned · 1D 827 τ · Since Dec
16 828 τ · Of TAO minted 1D 28.0% · Rate 18% a year"; in $ the two amounts at the live TAO price ("1D $133K · Since Dec
16 $134K"), the share and the rate as in τ. No tile was removed. The How disclosure gets six lines (`burnHow`, both
units): Pool tax (the rate, root's excluded, the first block), Burned 1D (TAO, pools, blocks, the share and the TAO
minted it is a share of), In Stake flow 1D (Stake flow's Pool tax over the same window), Burned since the start,
Burn figures ("modelled, not read: ...; the chain keeps no total of the tax") and Burn and TAO issued.

**The formula.** Runtime 508's `pool_liquidity_tax.rs` (run by `block_step` after the coinbase) takes, every block from
9,737,501, `floor(SubnetTAO x f / 2^64)` from every non-root pool, `f` = `poolTaxFractionQ64(1,800)` =
1,392,988,409,289 (7.5514e-8 a block, 18% a year over 2,628,000 blocks), with the matched alpha (`matched_burns`: the
TAO side can come out a rao or so lower so the price stays). A pool at or under the floor (1,000,000 rao, on either
side) burns nothing, and no burn takes a pool under it. The TAO goes through `recycle_or_burn_tao`, then
`decrease_provided_tao_reserve`, then `TotalStake -= burn`; one
`PoolLiquidityTaxed { netuid, tao_burned, alpha_burned }` event a subnet a block.
The hub models one pool's tax over a span from its pool at the two ends, `((t0 + t1) x K) >>
65`, `K` the sum of `f` over the span's taxed blocks (`scheduleTax`, `POOL_TAX_RATES`, so a rate change splits the span
at its block), the same `poolTaxRao` Stake flow adds back, now with the floor (`POOL_TAX_FLOOR_RAO`). Root is never in
it. The per-block round down (under 1 rao a pool a block, under 0.0006 τ a block over 139 pools) is not modelled.
- **1D** (`lib/hub/subnetFlows.ts` `windowBurn`, `WindowSums.burn`): Stake flow's own 1D window, its two reads (the
  head and the 1D start, both already in `hub-bt-recent-v9`), every non-root pool registered by the window's start by
  `poolTaxRao`; a subnet registered inside the window at its head pool from its registration on, and the netuid's
  earlier subnet at its start pool until then. Stake flow's Pool tax is the same sum over the pools its check counted,
  so the burn is that plus the pools the check left out, to the rao, and the same figure when none is left out (tests).
- **Since the start** (`lib/hub/poolBurn.ts` `burnSince`): a path of points, each span by the trapezoid above: the pools
  at block 9,737,500 (the committed start), every day block after it that the render has with its per-subnet rows
  (`lib/hub/supply.ts` NetDay: the committed seed and the Data Cache's day entries), then the head snapshot's pools
  (`hub-bittensor-v3`, each subnet's `tao_in`, which is SubnetTAO, in TAO, exact to the rao). A subnet registered
  inside a span counts as in 1D; a netuid at the earlier end only (dissolved, none in its place) is left out.
- **Share of TAO minted 1D**: the 1D burn over the runtime's TAO a block (the snapshot's, 0.5 τ) times the window's
  taxed blocks (from 9,737,501 while the window starts before it), so the share is of the same blocks' issuance.

**The reads reused, none added.** 1D: `getSubnetRecent` (`hub-bt-recent-v9`, revalidate 600), which Stake flow already
awaits; React's `cache()` makes it one call a render, and the panel falls back to its last good value as Stake flow
does. Since the start: the committed start, the render's `btnet` day blocks (`hub-bt-net-day-v2` and the seed) and the
`bittensor` snapshot, all already read for the Supply line and Stake flow. No new archive read a render, no new cache
entry, no new key: the burn is one more optional field in the v9 entry's sums (about 40 bytes a window). An entry built
before this deploy has no `burn`; Supply then shows the line without its 1D (and without the share) until that entry is
read again.

**The baked start** (`lib/hub/poolTaxStart.ts`, server only: only `SupplyPanel.tsx` imports it, a guard test): every
non-root subnet's SubnetTAO and registration at block 9,737,500 (hash `0x43104d6d...51f7da`, Dec 16, 2026, 20:52:48
UTC), the block root set `PoolLiquidityTaxBps` to 1,800 in. Read once from archive.chain.opentensor.ai on Dec 17, 2026
at 16:25:22 UTC with the hub's own `readNetAt` (one `state_queryStorageAt`, netuids 0 to 160, runtime 508's metadata)
and checked by `netDayOf`: 139 pools, 1,859,268.023030407 τ in all. Equal, row for row, to Stake flow's independent read
of the same block in `bt-flows-tax-2026-12-17.json.gz` (140 rows, 0 differences). In the same call: TotalTaoBurned
0.233373976 τ, RemovalMode Burn, both issuances (they differ by exactly TotalTaoBurned), and every SubnetAlphaIn (none
at or under the floor). A finalized block never changes, so it is never read again.

**The event check** (paced: 7 historical reads, 20 s apart, 16:25:20 to 16:27:20 UTC; the pools and SubnetAlphaIn at
N - 1 and block N's events, fixture `tests/fixtures/hub/bt-pool-burn-2026-12-17.json.gz`):

| Block N | Events | Burned (events) | Runtime formula on N - 1 | Path model at N | TotalTaoBurned's other burns |
|---|---:|---:|---|---:|---:|
| 9,738,500 | 139 | 0.140272673 τ | 112 exact, 137 within 2 rao, worst 5 rao | -0.127% | 0.00000009 τ |
| 9,739,550 | 139 | 0.140314229 τ | 112 exact, 136 within 2 rao, worst 5 rao | -0.386% | 0.00098 τ |
| 9,742,475 | 139 | 0.139049645 τ | 112 exact, 136 within 2 rao, worst 5 rao | -0.0145% | 0.0025 τ |

Every event's RemovalMode was Burn and the rate 1,800. The path model runs linearly through the start, the seed's day
block 9,741,600 and the head then (9,743,364); its error is the pools' moves between points, within 0.4% at all three.
Since the start to 9,743,364 the model gives 818.3138 τ (9,737,500 to 9,741,600: 573.0675 τ; to 9,743,364: 245.2463 τ),
about 1,002 τ a day at today's pools. TotalTaoBurned rose 883.5304 τ over the same blocks: it counts every burn source
together (about 65 τ of other burns), so it is no check of the tax alone and the hub does not show it.

**RemovalMode and the supply line.** On chain: `SubtensorModule.RemovalMode` reads Burn, a stored value, at 9,737,500,
at the three sample blocks and at the head (9,743,349 and, by the seed script, 9,743,426). In v508's source
(`lib.rs` `TaoRemovalMode`, `coinbase/tao.rs`): Burn, the default, destroys the TAO "without lowering Subtensor
TotalIssuance" and adds it to TotalTaoBurned; Recycle would lower TotalIssuance too. So **TotalIssuance, the supply
line's TAO issued, still includes the burned TAO**: the 21M schedule counts it as issued. At the head 9,743,349:
TotalIssuance 11,840,604.558664507 τ, Balances' issuance 11,839,722.915957778 τ, the difference 881.642706729 τ =
TotalTaoBurned, `IssuanceAccountingGap` 0. The burn lowers the balances' issuance (TAO that exists in accounts and
pools), each pool's TAO and TotalStake; it does not lower TAO issued, the halving's progress or the 21M count. The
supply line is not changed. `POOL_TAX_REMOVAL_MODE` = "Burn" (`lib/hub/poolBurn.ts`) feeds the How line, and the seed
script now reads RemovalMode at the head (one head read) and refuses to run while it differs (`poolTaxCanary`).

**1D against Stake flow.** On Stake flow's fixture (1D 9,734,452 to 9,741,752, SN137 left out): Stake flow's Pool tax
595.9637 τ, the burn 596.0313 τ, 139 pools; 7D (SN61, SN104 left out) 594.0817 τ and 599.1254 τ.

**This branch's build, read from the live chain at 16:41 to 16:45 UTC** (`next start` on port 3861, `/` with Host
www.joinswarm.ai, the build's prerender, `x-nextjs-cache: HIT`):

| Line | Value |
|---|---|
| Key, τ | Pool tax burned · 1D 827 τ · Since Dec 16 828 τ · Of TAO minted 1D 28.0% · Rate 18% a year |
| Key, $ | Pool tax burned · 1D $133K · Since Dec 16 $134K · Of TAO minted 1D 28.0% · Rate 18% a year |
| Burned 1D | 826.677 τ from 139 pools, block 9,736,222 to 9,743,413, 28.0% of the 2,956.5 τ minted in its 5,913 taxed blocks |
| In Stake flow 1D | 816.828 τ; Stake flow's How: "Pool tax -817 τ, 18% a year from block 9,737,501", 61 of 139 within, SN21, SN74, SN92, SN102 and SN137 left out (their pools make the 9.85 τ between) |
| Burned since the start | 827.901 τ, block 9,737,500 to 9,743,433, through 1 day block |
| TAO issued (tile) | 11,840,647 τ, unchanged |

1D and since the start nearly match today because the 1D window (from 9,736,222) still holds the tax's whole life: the
1D ends 20 blocks (about 2.8 τ) earlier, and its two-point window reads about 0.2% above the three-point path over the
same blocks. From about 20:52 UTC on Dec 17 the 1D window is wholly taxed and the two part.
Browser at 440 px and 1,280 px:
the line wraps to two rows on a phone, no overflow, the $ line shows with the $ switch, no console error. Bytes added to
the prerendered page: about 1.75 KB of HTML (two key lists 692 B, the How lines 765 B, the view's `burn` in the flight
data 295 B) of 1,943,543, and 261 B of RSC; the start's 139 rows stay on the server (not in any client chunk, the
HTML or the RSC). `/swarm/hub` stays "○ 10m 1y", the manifest 600 and 31,536,000.

**Known limits.**
- Modelled, not read: the chain keeps no total of the tax. The model is within 0.4% of the events at a block, and the
  formula on the pools before a block within 5 rao a subnet.
- The path is linear between the points it has: day blocks once a day, so a pool that swings inside a day is taxed on
  its two ends' mean. Without the day blocks (archive down) the since figure is one span, about 0.1% off today.
- The start is a constant: the path's first span reaches from 9,737,500 to the first day block the render has. Once
  9,741,600 leaves the 90D plan (about mid March 2027) that span gets longer and coarser; roll the constant forward to a
  later day block (with its burn so far) before then, or keep it if the error stays small.
- A subnet dissolved between two points is left out of that span (the chain moves its pool out at a block not read).
- A rate change needs its `POOL_TAX_RATES` row (as for Stake flow); the view then reads the rate at the head.
- The removal mode is stated as read on Dec 17, 2026; the page does not read it each render (the seed script checks it).
- Old v9 entries after a deploy: the 1D and the share are missing until the entry is read again.

**Tests:** new `tests/hub-bt-pool-burn.test.mjs` (11, real readings): the committed start against the fixture and Stake
flow's fixture, the runtime formula and the model against the three blocks' events (5 rao a subnet), the path model
within 0.4% at each, since the start 818.31 τ (two spans, by hand, through the snapshot's numbers to the rao), a rate
change and a zero rate, the floor, root excluded, a registration inside a span, 1D equal to Stake flow's Pool tax plus
the pools left out (and equal with none left out), and the key and How in both units with no dash and no n/a. Also: the
guard test lists `poolBurn` and `poolTaxStart` as pure and keeps the start server only; the seed script's canary test
covers RemovalMode. 925 in all.

## Dec 17, 2026: Shorts heatmap

Branch `hub-taxshort` (after the pool tax burn, `63ec1bc`). Not pushed, not merged.

**Asked.** Jesus, Dec 17, 2026: "instead of just shorting and longing u can have a heatmap instead of the amount of
money being shorted and longed on subnets / biggest one is most shorted subnet, etc." A treemap in Subnet shorts, one
tile per subnet, its area the TAO shorted on it, labelled with name, SN number and τ; the subnet heatmap's code and look;
a Shorts / Longs switch only if longs are open on chain; the table and its wallet click-through kept under it.

**What.** `charts/ShortsHeatmap.tsx` (a client island on the server's props) between the panel's tiles and its table
of open shorts: the unit ("Area: shorted value"), the switch when there is one, then the subnet heatmap's own figure
(`charts/Heatmap.tsx` `HeatFigure`, now exported with `Mark`, `PHONE_W` and `openTable`; `layoutHeatmap`, its tiles,
logos, monograms, tooltip, arrow keys, the phones' Other tile and its 1D legend). The panel keeps its five tiles, its
table, the owner buttons and the Subnet limits footnote, unchanged; four How lines join the panel's How (Heatmap, Colour,
Longs while offered, Phones). Strings and tiles are pure (`lib/hub/charts/shortsMap.ts`). A tile: its SN number, its
name on a big tile (as the subnet heatmap), and the TAO it is sized by where the change would be ("558 τ", "97.5 τ",
"3.00 τ", "<0.01 τ": the table's Value figures); small tiles drop text by the same `tileLines` rules. The tooltip:
"Shorted 558.13 τ", "Shorts 1", "1D -0.10%". On a phone (plot under 600 px) the tiles too small to see merge into
"Other N" as on the subnet heatmap; here its second line is their TAO added up ("Other 29.7 τ"), as every tile shows its
own: one new option in the shared layout, `HeatOptions.otherSized`, off for the two other heatmaps. A tap on Other
opens the panel's table view (Shorts by subnet), as the subnet heatmap's does.

**Data, no new read, no new cache entry.**
- Shorts: `BtShort.valueTao` of every open short, added up per subnet in whole rao (`shortsMapItems`), from the panel's
  own read (`hub-bt-shorts-v2`). So the tiles together are the Shorted value tile to the rao, and each subnet equals
  the market view's own per subnet value (tests, on the verified block 9,731,928 and the recorded node at 9,732,052).
- 1D change and logo: the screener's items (`screenerData.ts`, React's `cache()`), called with the same rows and history
  time the Subnet heatmap gets (`BittensorSection.tsx` now passes `rows` and `histAsOf` to the panel), so one
  computation a render, no read.
- Longs: `Lending.LongLiftTotal` at the archive head, which `hub-bt-recent-v9` already reads (`FLOW_HEAD_ITEMS`,
  `LENDING_ITEMS`) for the pool check and used only as a flag. `buildFlows` now keeps it as `SubnetFlows.longs` (each
  non-root subnet above 0, in TAO; `headLongs`, `longsOf`), an optional field in the same entry, 26 bytes today, same
  key (the burn's way). An entry built before this deploy has no field: the panel shows Shorts alone until it is read
  again. The render reads nothing new from the archive.

**Colour, and why.** The subnet's 1D price change, on the subnet heatmap's 1D scale (`SUBNET_STEPS["1d"]`, edges 3% and
8%, the same seven fills and the same legend, caption "1D change"). Why: (1) it is the subnet heatmap's own colour in
its default window, so a subnet has the same fill in both heatmaps and the legend means the same thing; (2) it is what a
short bets on: coral where the price fell is where shorts are gaining, and the How says so ("A short gains when the
price falls"); (3) it needs no new data. The window is fixed at 1D because this figure is drawn on the server and does
not move live, as the rest of the panel. Not chosen: the shorts' P&L (nearly every short starts below 0 by its own
slippage and interest, so the map would read mostly one colour; it is in the table), cap used (the Fullest cap tile and
the table view hold it), the rate.

**Longs on chain** (head reads only, archive.chain.opentensor.ai, best block 9,743,483, spec 508, no historical read):
- `IsShortingEnabled` true, `IsLongingEnabled` false, `IsBuyLongingEnabled` true. `LongParamsStore`: dump cover 10,000
  bps, max long share 100 bps, max duration 50,400 blocks, APR 1,800 bps, rate cap 20,000 bps.
- `LongPositions` 0 keys; `BuyLongPositions` 2 keys; `Positions` (shorts) 95 keys; `ShortLiftTotal` 54 subnets.
- `LongLiftTotal`: SN66 3,000,000,000 rao (3 τ), SN116 12,000,000,000 rao (12 τ). `LongCollateralTotal` (alpha):
  SN66 4,874.979586446, SN116 7,858.697743746.
- The two buying longs: SN66, owner 5F7HAs8t…BqM, lifted 3 τ for 608.890455562 alpha, opened at 9,743,164; SN116, owner
  5DCVcMax…jVTZ, lifted 12 τ for 796.720776568 alpha, opened at 9,737,728.
- In runtime 508's lending pallet (`buy_longs.rs`, raw.githubusercontent.com) a buying long lifts its TAO out of the
  pool and spends it on the subnet's alpha at once; `LongLiftTotal` sums that lift over both long kinds.
- Stake flow's fixture of the same day (head 9,741,752) held SN28 2 τ and SN116 12 τ: SN28's long closed and SN66's
  opened in between, so longs come and go. Longs are open, so the switch is shown, Shorts first.

**Longs' size.** The TAO a subnet's open longs lifted (`LongLiftTotal`): the chain's own long book, both long kinds, in
the read the page already has. Not chosen: the alpha bought at today's price (needs `BuyLongPositions`, a new read and
a new field in a cached entry), and collateral at spot (about 24.0 τ on SN66 and 118.4 τ on SN116 at the longs' own
entry prices, 0.004927 and 0.015062 τ, but that is the holder's own stake put up, not the long). In the Longs view the
unit reads "Area: TAO lifted" and the tooltip "Longs lifted 12.00 τ".

**This branch's build, read from the live chain at 17:11 UTC** (`next start` on port 3862, `/` with Host
www.joinswarm.ai, the build's prerender):

| Item | Value |
|---|---|
| Shorts read | block 9,743,556: 94 shorts on 55 subnets, 47 holders; Shorted value tile 2,547 τ |
| Heatmap, Shorts | 55 tiles, 2,547.01 τ in all; largest SN53 engy 558 τ, then SN11 TrajectoryRL 251 τ, SN39 Kokoah 170 τ; 42 of 55 fell over 1D |
| Heatmap, Longs | block 9,743,536: SN116 Carbon 12.0 τ, SN66 conjectures 3.00 τ (2 subnets, 15.00 τ) |
| 1,440 x 900 | plot 1,038 x 420, 55 tiles, 41 labelled, 36 logos; switch 30 px; tooltip on hover, arrow keys read the next tile |
| 440 x 956, DSF 3 | plot 374 x 520, 42 tiles and "Other 29.7 τ" (13 subnets, +5.27% value weighted), 31 labelled; switch 44 px; a tap on Other opens the table view |
| No JavaScript | the server's variant (cv-1 on desktop, cv-3 on the phone), labels and legend drawn, the switch shows Shorts alone |
| Below it | the table (25 rows) and 46 owner buttons; one opened Wallet 5GuRL…RiuaC at both widths; the table view hides the heatmap only |

No horizontal overflow at either width, with or without JavaScript, Longs on, the table view open or the wallet open; no
console error. `/swarm/hub` stays "○ 10m 1y", the manifest 600 and 31,536,000; no new cache entry.

**Page bytes.** The prerendered HTML is 2,024,262 B (1,943,543 at the burn's build, +80,719 B, 4.2%) and the RSC
618,972 B (610,261, +8,711 B). The heatmap's own part, measured in this build: its server markup 69,264 B (the three
svg variants 18,586, 18,708 and 14,709 B; the logo layers 16,829 B; the bar 302 B), the four How lines 993 B, its props
in the HTML's flight data 7,697 B and in the RSC 6,713 B (55 subnets, 7 fields each). At 55 shorted subnets that is
about 11 more 8 KB ISR write units a regeneration (see "Dec 15, 2026: the hub re-saves every 10 minutes"); it grows
with the number of shorted subnets, about 1.4 KB of HTML a subnet.

**Files.** `lib/hub/charts/shortsMap.ts` (new, pure), `charts/ShortsHeatmap.tsx` (new), `ShortsPanel.tsx`,
`BittensorSection.tsx` (the panel's props), `charts/Heatmap.tsx` (exports), `lib/hub/charts/heatmap.ts`
(`otherSized`), `lib/hub/subnetFlows.ts` (`longs`, `headLongs`, `longsOf`), `lib/hub/sources-subnets.ts` (the key
table's note), `charts-bittensor.css` (`.sh-hm`, `.sh-hm-bar`; the table view hides the figure; no gold).

**Known limits.**
- Longs are sized by the TAO lifted, not by their alpha at today's price (see above).
- The colour's window is 1D; the Subnet heatmap's window switch does not reach this figure.
- A tile tap does not filter or scroll the table (optional in the ask).
- In the Longs view the phones' Other tile says "in the table" while the table view lists shorted subnets; with two
  longs no tile merges.
- A subnet with open longs and no screener item (none today) is drawn in the no-reading fill, with the legend's n/a
  swatch, as on the subnet heatmap.
- The page grows with the number of shorted subnets (page bytes above).

**Tests:** new `tests/hub-bt-shorts-map.test.mjs` (10): the per subnet sums against the Shorted value tile to the rao
(the verified block and the recorded node), the largest drawn tile is the most shorted subnet at 1,000, 760, 408 and
324 px, labels (SN, name, τ; no n/a), the colour and legend against the Subnet heatmap's 1D legend, the open longs from
Stake flow's fixture (`headLongs`, `buildFlows`, `longsOf` for an old entry, root and a runtime without the item), the
switch only with both sides, the How words (no dash, no n/a, no banned word, no cadence), the panel's reads, the server
render without JavaScript (TypeScript and react-dom/server on the real `Heatmap.tsx`, `ChartFigure` and `Seg`: three
svg variants with labels and legend, no switch without longs, Shorts chosen with them), and the Other tile's TAO line.
`tests/hub-bt-shorts.test.mjs` pins updated (the panel's props, reads, How and body). 935 in all.

### Review fixes (same day, after `a809c54`)

Two reviews (chain and site) found no blocker and no major. Fixed:

- **Two 1D pool tax figures on one page.** Supply's key read "1D 827 τ" and Stake flow's How "Pool tax -817 τ" for the
  same window. Both are right: the key is every non-root pool, Stake flow only the subnets its check compared (the gap is
  the pools it left out). Neither computation changed; the labels now say which is which. Stake flow's line reads
  "-858 τ on the subnets compared, 18% a year from block 9,737,501" (`lib/hub/charts/stakeFlow.ts` `taxLine`, every
  window, 30D and 90D too, whose tax is also over the counted subnets). Supply's How reads "In Stake flow 1D: 858 τ of it,
  on the subnets it compared".
- **The burn follows a rate change** (`lib/hub/poolBurn.ts` `poolBurnView`, `taxedBlocks`; `lib/hub/charts/supply.ts`).
  - The How's Pool tax line gives the rate now from its own row's first block, and the tax's first block apart when they
    differ: "9% a year of each subnet pool's TAO, root's excluded, every block from block 9,740,001; first burned in
    block 9,737,501, Dec 16, 2026". With one row it reads as before.
  - A zero rate no longer hides the view: since the start keeps what was burned, the rate reads "0% a year". The view is
    null only when the table never burned before the head.
  - The rate Stake flow's 1D window read on chain at its two ends now checks `POOL_TAX_RATES`. When they disagree (root
    set a rate no row holds yet), the 1D burn stays (it used the rate read), since the start hides (it follows the
    table), the Rate shows the rate read ("as read at block N"), and How says "Burned since the start: not shown while
    the rate read on chain is not one this burn follows yet". When the window's ends read two rates, Stake flow already
    hides; the burn shows nothing then. The share's base counts only the window's blocks at a positive rate.
- **The start constant ages.** A new test fails two weeks before day block 9,741,600 leaves the render's plan
  (`netPlan`, at about head 10,406,100, Mar 19, 2027 at 12 s a block; the test fails from about Mar 5, 2027). Then roll
  `lib/hub/poolTaxStart.ts` forward to a later day block (its pools, read once, and the burn up to it). Monthly blocks
  stay in the plan, so without that the first span would run to the next monthly block (about 27 days).
- **A registration at a span's end block** now goes through the split (`spanBurn`: `z.reg <= b.block`): that block's tax
  ran on the earlier subnet, as `windowBurn` already had it.
- **A bad LongLiftTotal value** skips its netuid with a log line (`headLongs`), as `hasPosition` does, instead of
  failing the whole entry (Stake flow, the screener's changes, the 1D burn).
- **No shorts, longs open**: the panel draws the heatmap only while a short is open (`ShortsPanel.tsx`
  `mapSides(mapItems).includes("shorts")`), since its How speaks of shorts. Longs stay a switch beside Shorts.
- **The Phones How line** said the Other tile shows its TAO; at 440 px it is often too small for text. It now reads
  "their TAO added up shows on it where it fits, and in its tooltip".
- `lib/hub/sources-subnets.ts`: one space restored in the key table's `hub-bt-identity-v1` row.
- Tests: the root check in `windowBurn` with a registration on the books for netuid 0; a pool above the floor at one
  end only; a subnet registered inside a 1D window that holds the rate's start; a root long in the items; a registration
  at a span's end; the rate change, zero rate and rate-read cases; the age guard. All of the reviewers' surviving mutants,
  and the new code's own, now fail a test (12 mutants run on the suite's four files, 12 killed).

Not changed, and why:
- **Longs by TAO lifted, not by value at spot** (shorts are by value): sizing by `lifted_alpha` x spot needs
  `BuyLongPositions` (and `LongPositions`) listed at the head, a new read and a field. Today the two differ by 3.4%
  (SN116) and 0.3% (SN66). The labels say what is shown ("Area: TAO lifted", "Longs lifted").
- **ISR bytes** (about 80 KB of HTML a regeneration at 55 shorted subnets, three svg variants and three logo layers):
  the same pattern as the Subnet heatmap. Bounding the server's tiles (top N plus Other) or sharing a logo layer changes
  the shared `HeatFigure`; left for the main session to decide with the numbers.
- **1D above Since Dec 16 for a few hours**: the two end at different heads while the 1D window still holds the tax's
  whole life (until about 20:52 UTC Dec 17); after that the since figure is larger by a day of burn and cannot fall
  under 1D again. Not worth code that is dead after today.
- **"at the page's last refresh"** in the Colour line: the hub's standing words (`lib/hub/definitions.ts`, `cycle.ts`,
  `fng.ts`, `Screener.tsx`, the crypto heatmap's Source line; seven in `hub.html` already), naming no cadence. Kept: it
  says the colour is the server's, while the Subnet heatmap's moves live.
- **The phones' empty Other tile and 9.1 px text without JavaScript at 360 px**: the shared `layoutHeatmap` and design
  widths, the same as the Subnet heatmap.

Local build after the fixes (`next start` on port 3864, read from the live chain at 17:44 UTC): Supply key "Pool tax
burned · 1D 870 τ · Since Dec 16 872 τ · Of TAO minted 1D 27.9% · Rate 18% a year" ($: "1D $143K · Since Dec 16
$143K"); How "Burned 1D: 870 τ from 139 pools, block 9,736,538 to 9,743,730, 27.9% of the 3,115 τ minted in its taxed
blocks", "In Stake flow 1D: 858 τ of it, on the subnets it compared", "Burned since the start: 872 τ, block 9,737,500 to
9,743,750, through 1 day block"; Stake flow "Pool check: 67 of 139 within 0.05 τ after the pool tax", "Pool tax: -858 τ
on the subnets compared, 18% a year from block 9,737,501". The heatmap's largest tile SN53 engy 555 τ; Longs SN116
Carbon 12.0 τ and SN66 conjectures 3.00 τ (block 9,743,730). No overflow at 1,440 and 440 px, with and without
JavaScript, Longs on or off; no console error.

## Dec 17, 2026: Crypto bubbles by market cap

Branch `hub-cgbub`, from main at `dcf3afd`. Not pushed, not merged to main.

Jesus: "put top 100 coins by market cap only on crypto bubblemaps", "I should see the biggest losers and biggest
gainers there". CoinGecko approved as the source ("yea").

**What changed.** Only the crypto heatmap's Bubbles view. It now shows CoinGecko's largest real coins by market cap:
the 5 biggest 24H gainers and the 5 biggest 24H losers among the top 100 always get a bubble, then the largest by
market cap fill the tier's count (BUBBLE_TIERS: 100 on desktop, 45 on tablets, 30 on phones). Size by the 24H move
(`sizeRule`) and colour (the tiles' steps) as before; the BTCC ad bubble and its rules as before. The Tiles view
(Hyperliquid's perps), Up 24H, Vol weighted, Top mover, the Gainers and Losers lists, the table and the subnet heatmap
and its bubbles are unchanged.
- `lib/hub/coingecko.ts` (new, pure): the request's URL (the only place that names `api.coingecko.com`), the parse
  (trimmed to id, symbol, name, price, market cap, volume, 1H, 24H and 7D changes and last_updated; the image URLs are
  dropped), the rule for what is left out, the pool, the movers, the tiles (key `cg:<id>`, label the symbol, size the
  market cap, change the 24H move; tooltip price, 24H, Market cap, Volume 24H) and the time.
- `_components/coinStore.ts` (new, client): reads CoinGecko in the browser while the crypto heatmap shows Bubbles
  (states idle, wait, ok, down). The module and its URL load with the first request, in a chunk of their own (4,615 B,
  2,294 B gzip after the review fixes; 4,507 B and 2,257 B before), so a reader who never picks Bubbles never loads it
  and CoinGecko is never asked. No cookie, no referrer, a 10 s timeout (an AbortController and a timer). A failure
  after a good answer keeps the good one. While Bubbles is shown and the page is visible, an answer older than 2
  minutes is asked again, and a first ask that failed is asked once more after 30 s (code only; the page never states
  it). When to ask and what each answer does are in `lib/hub/coinAsk.ts` (new, pure, tested).
- The panel's source line is main's: "Hyperliquid perps," and the live clock, over the stat tiles that stay the perps'.
  While the coins are shown the field's legend names "CoinGecko, 16:43 UTC" (the newest last_updated of the coins
  shown, never after the answer arrived) at the right of its caption line, and the field's label ends "Source:
  CoinGecko, 16:43 UTC." (The build's `MarketSource.tsx`, which switched the source line, was removed in the review
  fixes below.)
- `charts/Heatmap.tsx`: the crypto body drives the store, passes the coins' tiles, movers and source note to the field,
  and keeps the tiles (in the reserved height, as while the Bubbles code loads) until the first answer
  (`bubblesWait`). The coins reach the field whatever the view (only the store's state gates them), so going back to
  Tiles renders no field. The How to read this lines follow what is shown, with the real counts.
- `lib/hub/charts/bubbleView.ts`: `COIN_POOL` (100), `COIN_MOVERS` (5, the lists' `MOVER_ROWS`), `coinBubbleHow`,
  `coinHow`, `COIN_AD_HOW`, `COIN_DOWN_HOW`, `COIN_MOVER_WORDS`. `bubbleHow` and `BUBBLE_AD_HOW` unchanged.
- `lib/hub/charts/bubbles.ts`: `coinMark` takes a `cg:` key (the manifest's file for that id, else no image: the bubble
  shows the symbol as text); `bubbleAnswer` takes the movers' words. `BubbleField.tsx`: the group label says "coins" or "perps".
- `scripts/refresh-coin-logos.mjs`, `lib/hub/coinLogos.ts` (`CG_LOGOS`), `public/swarm/coins/v1/cg-*.webp`: the logos
  (below).

**Fetch: option (a), the browser.** Why:
- The ISR page is untouched: no server read, no new or changed cache entry, no request-time API. Build row
  `○ /swarm/hub 10m 1y`; prerender manifest 600 and 31,536,000. The marks entry and the page HTML carry no CoinGecko
  byte (the Tiles HTML is what it was).
- Only readers who choose Bubbles pay for it (one GET of about 233 KB, 46 KB gzip). Option (b) would have put the pool
  in the marks entry (about 11.7 KB as JSON for 100 coins, 4.2 KB gzip) and the same again in every page's RSC payload
  for every reader, Bubbles or not, and tied the marks read at regeneration to a second host's 429s.
- CoinGecko's public API answers browsers (`access-control-allow-origin: *`), and its rate limit is per IP: readers'
  browsers spread it; a server's one IP would be shared with every regeneration and deploy.
- The numbers are CoinGecko's own (it caches the list about a minute), not up to 10 minutes old as a cached copy.
- The cost: the visitor's browser contacts `api.coingecko.com` (its IP address and user agent reach CoinGecko) when it
  shows Bubbles. The privacy page (`swarm-site/privacy.html`) lists Vercel, Whop and YouTube and was not changed here.

**Window.** The crypto panel has one window, 24H, so the field uses CoinGecko's `price_change_percentage_24h_in_currency`
(24H in US dollars, the tiles' own window). 1H and 7D are read only by the left-out rule. A coin with no 24H reading is
not in the pool (the next real coin takes its place), never shown at 0.

**The size switch.** In Bubbles it has no part with the coins (they are picked by market cap), so it is hidden while
CoinGecko's coins are shown or on their way, its box kept (hidden, inert, out of the accessibility tree) so the View
switch and the tiles under it do not move; the View switch stays. In the fallback the field shows the perps and the
switch is back as "Bubbles: largest by" and works as before (checked: Open interest picks another set).

**What is left out** (`leftOut`, in this order, after `CG_REAL`, real coins a rule's words would catch, kept first:
bitcoin-gold, "gold"; not in today's 250, there for when it is):
1. A small curated list by CoinGecko id (18): the largest stablecoins (USDT, USDC, DAI, USDS, USDE, EURC, EURCV,
   JPYSC, CHFAU) and assets the words miss (XAUT, PAXG, KAU, KAG, FIGR_HELOC, USYC, USDY, BUIDL, MGLO).
2. Copies: a symbol in `CG_COPIES` (WBTC, WETH, STETH, WSTETH, WEETH, CBBTC, JITOSOL and their like, 43) or a name with
   wrapped, bridged, staked, restaked or "-Peg".
3. Tokenized assets by name words: gold, silver, xStock, bStocks, tokenized, treasury, T-bill, fund, bond,
   securities, CLO, HELOC, reinsurance, warrants, vault, SSTN, SSTL, SSL.
4. Stablecoins by name or symbol: USD anywhere, dollar, euro, yen or franc as a word, a symbol starting EUR.
5. A dollar peg: price within 1.5% of $1 and 1H under 1%, 24H under 0.5%, 7D under 1% (at least one read). The
   stablecoins near $1 in the answers of 16:17 and 17:15 UTC moved at most 0.56% in 1H (CASH), 0.44% in 24H and 0.28%
   in 7D; a real coin near $1 on a quiet day (+0.8% 24H, +1.5% 7D) stays in.
6. A fixed price: 1H and 24H under 0.05% and 7D under 0.25% (24H and 7D read), whatever the price.
On the answer of Dec 17 at 16:17 UTC (the fixture): 75 of 250 left out, 40 stablecoins and 35 tokenized assets, no
copy (CoinGecko's list leaves wrapped and staked tokens out by default; the rules catch them should that change). 175
real coins; the 100th is Olympus (rank 140). Kept as coins: exchange tokens (LEO, WBT, OKB, BGB, GT, KCS, HTX, MX,
BTSE), meme coins and 币安人生. The test lists every coin left out of the fixture and why. In the browser check at 16:43
UTC: 74 left out of the live 250, none shown, no "USD" in any label.

**Movers, 5 a side on every tier.** The panel's own lists have 5 rows a side (`MOVER_ROWS`), so the field's extremes are
the same count Jesus already reads. On a phone that is 10 of 30 bubbles, a third, and the 20 largest other coins fill
the rest (BTC, ETH, BNB, XRP, SOL, DOGE...), so it still reads as the market with the day's extremes in it; 10 of 45 on
tablets; on desktop all 100 coins are shown anyway. Another count than the lists' would make the field's extremes and
the lists disagree in length for no reason; 8 a side would leave a phone with 14 large caps. A side counts only coins whose change reads up or down at 2 decimals;
ties go to the larger market cap. On a strong day the "losers" can be small falls (16:43 UTC: PIEVERSE -12.37%, LEO
-4.94%, HASH -0.99%, ADI -0.15%, SUN -0.13%); that is the real list.

**Source line and How to read this.** The line next to the panel stays "Hyperliquid perps," and the live time (it is
the stat tiles' source); the field's legend says "CoinGecko, 16:43 UTC" while the coins are shown ("CoinGecko" alone
on a field under 300 px, a 320 px phone). The closed How disclosure adds: Bubbles (the movers that day,
counted: "the 5 biggest gainers and the 4 biggest losers" when only 4 coins fell, the counts, the size rule), Coins (what is left out), 24H (CoinGecko's change), Logos, Bubbles source (CoinGecko's public API, read by
this browser while Bubbles is shown, its time; what stays Hyperliquid's perps), Ad ("not a coin"). While CoinGecko
cannot be read it shows the perps' lines and a CoinGecko line saying so. The footer's Sources and method was left as it
is (it is in every page's HTML).

**Fallback.** An error, a 429, a timeout, a changed format or a list where fewer than half the rows read: with no good
answer yet the field shows today's perps (by the size switch), the source line stays "Hyperliquid perps", and How says
CoinGecko's list could not be read. Never an empty field: until the first answer the tiles stay.

**Logos.** All self-hosted, 96 px WebP in `public/swarm/coins/v1`, no third-party image in the browser.
`node scripts/refresh-coin-logos.mjs --coingecko` reads CoinGecko's list once, keeps the 150 largest real coins (the
same rule), and for each one: the perp's file when it is the same asset (83 pairs, every one checked by eye on a contact
sheet, k perps included: pepe kPEPE, bonk kBONK, floki kFLOKI, shiba-inu kSHIB, terra-luna kLUNC; a symbol match alone
is never trusted, the pairs are a reviewed table), else CoinGecko's own image (`coin-images.coingecko.com`, validated
path, 4 MB cap, sniffed type) through `logoImage` into `cg-<id>.webp` (67 new files, 148,000 B, the largest 5,860 B; a
dark square lifted for quack-ai and theta-token). 245 files, 549,650 B in all (178 perps' files untouched). The
manifest gains `CG_LOGOS` (id to file, 150). All 100 coins of the live pool showed their image at both sizes. A coin
that enters the top 100 later shows its symbol as text, no image, until the script runs again (never a broken image). The full
mode (`node scripts/refresh-coin-logos.mjs`) still rebuilds the perps' files as before; `lib/coin-logos.ts`
(martinezaccess.com) is unchanged.

**Guards.** `tests/hub-guards.test.mjs`: `api.coingecko.com` added to `DATA_HOSTS` for this purpose only, named only in
`lib/hub/coingecko.ts`; no `coin-images` or `assets.coingecko.com` in app or lib (but martinezaccess.com's own
`lib/coin-logos.ts`); only `coinStore.ts` imports the module, by a type import and one `await import`; credentials
omit, no referrer, a timeout by AbortController (no `AbortSignal.timeout`, which older Safari lacks). The word
CoinGecko may appear only in the 10 files of this feature (`CG_NAMED`), and the excluded-source scan ignores BNB's
CoinGecko id `"binancecoin"` in `lib/hub/coinLogos.ts` only.

**Tests.** `tests/hub-coingecko.test.mjs` (22 after the review fixes, on `tests/fixtures/hub/cg-markets-2026-12-17.json.gz`, the real answer of
16:17:55 UTC): the request, the parse and its failures, every coin left out and why, synthetic copies and pegs, the
pool, the movers, the tiles, the time, each tier's set (the 10 movers on phones too), the first packing with the ad at
1518, 1174, 1038, 880, 760 and 374 px (no overlap, inside, still with reduced motion, under 250 ms), the logos, the
text rules, the page's wiring, when the browser asks (`coinAsk`), the legend's note at every width and the How counts. Updated pins: `hub-heatmap-bubbles` (the How lines), `hub-bubble-size` (`asBubbles`),
`hub-logos` (the manifest names the perps' and the coins' files; the script's hosts). 932 tests passed on the build
commit; 936 after the review fixes.

**Checked** on the build commit 7f6ec95 (`next start` on a local port, `/swarm/hub` with Host www.joinswarm.ai, the browser reaching
only the local server and CoinGecko's markets GET), at 1,440 x 900 and 440 x 956 (DSF 3): 100 and 30 coin bubbles plus
the ad, BTC and ETH in, no left-out coin, the 10 movers in on both, every logo an image (101 and 31 files, all 200), no
overlap or bubble outside the walls after the first packing and after dragging BTC and WLD, one CoinGecko request per
page, source line "CoinGecko, 16:43 UTC", How closed, no console error, no horizontal scroll. With CoinGecko blocked:
100 and 30 perps, "Hyperliquid perps, 16:45 UTC", the switch back and working, the CoinGecko How line.

**Known limits.** The tiles, the stat tiles, the lists and the table stay Hyperliquid's perps, so the Bubbles and the
lists can name different movers (by design: the request was the bubble map). A reader's browser contacts CoinGecko when
it shows Bubbles; the privacy page does not say so yet. The footer's Sources and method does not name CoinGecko.
CoinGecko's public API can rate limit a busy IP (an office or a carrier NAT), and 429s do happen to single readers in
practice; those readers see the perps until an ask succeeds (one early retry, then every 2 minutes while Bubbles is
shown). New coins in the top 100 show their symbol as text until the logo script is run again.

### Review fixes (fix stage, on top of 7f6ec95)

Two reviews of 7f6ec95. Every major is fixed, and the minors and nits that were plainly correct and small.

- **The Tiles tap was slow on desktop (major).** With the coins shown, a tap on Tiles took about 370 ms: the body gave
  the field its coins only while the urgent `view` was Bubbles, so the tap swapped the field's data to the perps and
  the field, still shown through `useDeferredValue`, packed 100 perps before the tiles came back. The coins now reach
  the field whatever the view (`coinField` follows the store's state only). On the local build, with CoinGecko's
  answer served from the fixture: 24, 40 and 24 ms at 1,440 px and 56, 88 and 80 ms at 440 px (the perps alone, as on
  main: 48, 32, 40 and 88, 104, 80 ms), and the field never drew the perps after the tap.
- **The source line said CoinGecko over the perps' numbers (major).** The source line is main's again ("Hyperliquid
  perps," and the live clock): the stat tiles, the lists and the Updated stamp under it are the perps'.
  `MarketSource.tsx` is gone and the page HTML has no "coingecko". The Bubbles name their own source: "CoinGecko,
  17:28 UTC" at the right of the legend's caption line (on desktop the colour swatches narrow to make room, at least
  30 px each; on phones it shares the caption's line), "CoinGecko" alone on a field under 300 px, and the field's label
  ends "Source: CoinGecko, 17:28 UTC.".
- **The View switch moved about 190 px when the size switch hid (minor).** The size switch keeps its box (hidden,
  inert, aria-hidden) while the coins are shown or on their way. The View switch and the stat tiles moved 0 px at
  1,440, 1,024, 768, 700, 660, 440, 375 and 320 px.
- **Store logic pinned by strings only (minor).** When to ask and what each answer does moved to `lib/hub/coinAsk.ts`
  (pure, three tests); the store keeps the fetch and the subscription.
- **429s (minor).** They happen to single readers in practice, so a first ask that fails is asked once more after
  30 s instead of 2 minutes (checked: a 429, then the second request at 45 s and the coins at 46.5 s); after that,
  every 2 minutes while Bubbles is shown. Known limits says so.
- **How used fixed counts (minor).** `coinBubbleHow(up, down, n)` and `coinHow(asOf, n)` take the real counts. On the
  live answer at 17:28 UTC only 4 coins fell and How read "the 5 biggest gainers and the 4 biggest losers"; a side
  with none is left out, one reads "the biggest gainer", a pool under 100 gives its own count.
- **Nits.** The dollar peg is tighter (1H 1%, 24H 0.5%, 7D 1%, from the stablecoins' measured moves; the fixture's
  left out list is unchanged, 75 of 250). `CG_REAL` keeps bitcoin-gold whatever the words say. "Monogram" was wrong (a
  coin without a file shows its symbol as text): fixed in `bubbles.ts`, the script's log and the manifest's header.
  The panel's comment says what stays the perps'. The comment's literal zero width spaces are written as `\u200b`.
  An AbortController and a timer replace `AbortSignal.timeout` (missing in older Safari). The logo test's id pattern
  is `CG_ID`'s. The guard's CoinGecko and "binancecoin" allowances are scoped to named files.
- **First load JS.** Measured in the built chunks: the store and its hook, the size switch's box, the coin How texts
  and the legend's note add about 3.8 KB minified to the page's first load JS (about 1.9 KB gzip, each piece
  compressed on its own; less inside their chunks), against 879 KB (273 KB gzip) for the 13 chunks the page loads.
  The parse and the rules stay in their own lazy chunk (4,615 B, 2,294 B gzip).
- **Not fixed.** The privacy page and the footer's Sources and method do not name CoinGecko: a legal page and every
  page's footer are for Jesus or the main session to word, not a feature branch. CoinGecko's API terms (attribution)
  could not be read from here (www.coingecko.com answers 403); the legend names CoinGecko on the field. The size
  switch stays hidden while the first answer is on its way (a reviewer's nit): the tiles are only the field's
  placeholder then, and showing "Bubbles: largest by" for a second before hiding it would flicker a control that does
  nothing for the coins; its box is kept, so nothing moves. The Bubbles and the lists can name different movers (by
  design).

**Checked** on the local build after the fixes (Chrome, `next start` on a local port, `/swarm/hub` with Host
www.joinswarm.ai, the browser reaching only the local server and CoinGecko's markets GET). Live, at 1,440 x 900 and
440 x 956: 100 and 30 coin bubbles plus the ad, BTC and ETH in, 74 of the live 250 left out and none shown, no "USD"
in a label, every mark an image (101 and 31 files, all 200, no third party image), no overlap or bubble outside the
walls after the first packing and after two drags, the field 2.3 s and 1.7 s after the switch, no CoinGecko request
before Bubbles was picked, source line "Hyperliquid perps," and the time, the legend's note on the caption line
overlapping nothing, How closed, no dash, no n/a, no horizontal scroll, no console error. Back in Tiles the size
switch reads "Tile size" and works. CoinGecko blocked: 100 and 30 perps, the size switch shown and working (Open
interest picks another set), the CoinGecko How line, no note. A request that never answers: the tiles until the 10 s
timeout, a Tiles tap meanwhile in 32 ms, then the perps. With the fixture at 1,024, 768, 700, 660, 375 and 320 px: no
overlap, the note in place (the short form at 320), nothing moved, no horizontal scroll. Gates after the last change:
lint clean, build (`○ /swarm/hub 10m 1y`, manifest 600 and 31,536,000), tsc clean, 936 tests pass.

## Dec 17, 2026: Burns page (joinswarm.ai/burns)

**Asked.** Jesus, Dec 17, 2026: "i'd like to make a well designed tab specifically to track burns on bittensor / i want
fire animations, etc. / make it separate to all of this, some place ppl have to click like burns", with a screenshot
of a burns tracker for reference. So the page is its own URL, joinswarm.ai/burns, reached from a Burns button in the
hub's top bar (phones too), its sidebar and its phone Menu, and from the Supply panel's pool tax key.

**The pick.** Two directions were prototyped and judged (scale 1 to 10, beauty and fire counted double, weighted
maximum 80): Ember Ledger 59, Inferno 64, Inferno with the grafts below 69. The build is Inferno (the furnace hero:
a full screen WebGL fire with the number inside it, then the hub's panel kit) with Ember's grafts: the Block by block
ledger, the "since Dec 16, 20:41 UTC" line, the ranked subnet list with real logos in place of Inferno's treemap, the
"a block now" sublines, the Burned vs Net new bar inside Burn rate, the 2D heat field fallback, the radial embers, the
CSS hearth, the no-JS states, an info toggle per panel, the hero's digit steps, the τ glyph fix, the DPR cap and the
staggered block update, and a Burns link first in the phone Menu. From the research: TotalIssuance in the live read
(so "Of TAO minted" is measured) and the Alpha burned panel.

**What it shows** (top to bottom; every number is in the server HTML and the browser keeps it current):
- Hero: TotalTaoBurned less its value at the counter's start (0) in τ; "$ since Dec 16, 20:41 UTC" (that total at
  TAO's Hyperliquid mid from the hub's own /swarm/api/hub/live, the browser only); "+x τ in block n"
  (TaoBurnedThisBlock); Today, UTC (TotalTaoBurned less today's first block's row); A day (the burn rate window
  below, scaled to 7,200 blocks); Of TAO minted (burned over the TotalIssuance growth in the same window); the fuse
  to the next round number (2,000, 5,000, 10,000 τ) and its time at the day's pace.
- Block by block: the newest 6 blocks (4 on phones): Block, UTC (Timestamp.Now), Burned τ (TaoBurnedThisBlock),
  Pool tax τ (the model, next section), Other τ (the difference). Without JavaScript, the head's one row.
- Burn rate: A block, An hour, A year at this rate (compact: 395.7K τ, $62.64M), Minted a day, and the Burned a day
  against Net new a day bar. Window: from the newest UTC day row at least 7,200 blocks back, else the counter's start,
  to the newest block ("Last 8,011 blocks").
- Burned by day: one bar per UTC day from the day rows (Dec 16 is "from 20:41", today "so far"), a solid reference
  line at a day at this rate, a table view.
- Pool tax by subnet: the top 10 non-root pools by tax since the start, each with its logo, an ember bar and its tax
  a day now; "All 139 subnets" opens the full table.
- Where it comes from: Pool tax (since the start, its share, "0.1387 τ a block now") and Other burns (its share, its
  average a block); a Recycled tile only when TotalTaoRecycled is above 0.
- Pool tax: Rate (PoolLiquidityTaxBps, 18% a year), Pools taxed, TAO in pools (from the newest pools read), First
  block 9,737,501, Started Dec 16, 20:52 UTC.
- Alpha burned: the newest whole UTC day (Dec 16 today), each subnet's AlphaBurned growth valued in τ at its pool's
  price now; tiles In τ at today's prices, Subnets burning, Today so far in τ; top 10 and "All N subnets".
- How these numbers work (closed), the sale CTA, the footer (disclaimer, sources, back to the hub).

**The counter.** Runtime 508's first block is 9,737,441 (Dec 16, 20:41:00 UTC). SubtensorModule.TotalTaoBurned starts
there at 0 and every TAO removal in Burn mode adds to it and to TaoBurnedThisBlock (RemovalMode is Burn; in Recycle
mode it would count TotalTaoRecycled instead, which the page shows only when above 0). The invariant: Subtensor
TotalIssuance less Balances TotalIssuance equals TotalTaoBurned to the rao (checked at block 9,744,748 in
tests/hub-burns-sources.test.mjs). Burns before 508 are not counted, so the page never shows an all time total.

**Pool tax and other burns.** Each block every non-root pool holding more than 1,000,000 rao gives up
taxFractionQ64(PoolLiquidityTaxBps) of its SubnetTAO (1,800 bps, 18% a year); lib/hub/burnsLive.ts ports subtensor
v508's pool_liquidity_tax.rs. With the full read (SubnetTAO, SubnetAlphaIn, both InEmissions and SubnetExcessTao)
nextBlockTax matches the PoolLiquidityTaxed events of blocks 9,744,689 to 9,744,693 to 0 rao; from SubnetTAO alone (what
the browser reads) it is within 44 rao a block. Other burns are TotalTaoBurned less the pool tax. Per subnet since
the start is modelled from each pool at the tax's start, at each UTC day's first block and at the newest read (the
chain keeps no per-subnet burn counter); the sum matches the pool tax total (1,007.220283338 τ to block 9,744,725).

**Alpha burned.** AlphaAssets.AlphaBurned (Twox64Concat netuid) read at each UTC day's first block. A day's alpha is
the next day's first block's value less this day's; a subnet registered inside the window (NetworkRegisteredAt
changed) and a fall are left out. Valued at each pool's price now (SubnetTAO over SubnetAlphaIn), not the day's.
Dec 16's row is read at that day's own first block (9,731,239, before runtime 508; the seed keeps it for its
AlphaBurned only), so Dec 16 is a whole day for alpha even though the TAO rows start at 20:41: the panel's meta reads
"Dec 16, UTC". (The first build labelled it "from 20:41"; that was wrong and is fixed: with the label, SN66's 6,793 α
would have read as 6.8 α a block against today's 0.94.) The counter was backfilled before block 8,283,784, so only
day differences since Dec 16 are used. Seen on Dec 16: 2,095.55 τ over 86 subnets, SayGM SN28 60,098 α (1,014 τ).
Kept, per the main session; it is one self contained panel if it ever needs to go.

**Live in the browser** (app/(swarm)/swarm/burns/_components/burnsStore.ts). A WebSocket to
wss://entrypoint-finney.opentensor.ai subscribes (state_subscribeStorage) to 8 keys: System.Number, Timestamp.Now,
TotalTaoBurned, TaoBurnedThisBlock, PoolLiquidityTaxBps, TotalIssuance, TotalTaoRecycled, RemovalMode. If it does not
open within 5 s or drops, it retries at 5, 15 and 60 s and meanwhile asks https://lite.chain.opentensor.ai over HTTP
at the chain's block time. The pools (SubnetTAO of every netuid, batches of at most 50 calls) are read again after 25
blocks, the alpha only while the Alpha panel is within a screen of the view, the day rows from /swarm/api/burns/days
once the newest row is older than today (asked again after 2 minutes when that fails or the server has not read the new
day yet), and the price from /swarm/api/hub/live. Every request omits credentials and the referrer and aborts after
10 s. A hidden tab closes the socket and stops every timer; showing it opens a new one. The display is monotone: a
block number or counter lower than the one shown (a reorg) is ignored. A new block updates in stages: the hero (number,
chip, pill) in the flare's frame, the ledger, fuse and coal the frame after, the other panels when idle. "Live" in the
pill is rendered only once the first chain block is in (`on`); the server's pill names the head's block and UTC time.
Socket bytes an hour were not measured here.

**Server** (lib/hub/sources-burns.ts, sources-burns-days.ts). The page is ISR at a day: `revalidate = 86400`,
`maxDuration = 60`, no request APIs. Next lowers a page's revalidate to the shortest cache entry its render reads
(caching-without-cache-components.md), so the page reads only day long or permanent entries: hub-burns-head-v1 (a
day, about 12 KB: the finalized head's counters and every subnet's pool, alpha and identity), hub-burns-day-v1 (each
UTC day's first block, kept for good) and the hub's own permanent day blocks. GET /swarm/api/burns/days is
force-dynamic with its own CDN cache and reads the day entries only. Day reads go through the archive queue (at most
6 a minute, 20 s apart); a day not read in time is left out and read after the response. The seeds
(scripts/build-burns-seed.mjs, from the archive node) are burnsDaySeed.ts (Dec 16 and Dec 17) and burnsSeed.ts
(the head at block 9,744,748, the fallback when the head read fails and the instance has no copy).

**Fire** (Build B: FireField.tsx, lib/hub/charts/fireShader.ts, fireGovernor.ts, fireFallback.ts, fire.css). Layers:
the CSS hearth (no JS, before JS runs, after a lost context, under reduced motion), the WebGL fire (domain warped fbm
on a small buffer, a shield around the hero's text), the 2D ember canvas (DPR at most 2), and Ember's 2D heat field as
the no-WebGL fallback. The governor is the hub's Bubbles rules (cost based, a lateness probe, step up after 8 s and 4
calm windows). Each block flares the fire (power clamped). Off screen or in a hidden tab the loop stops. Reduced motion
draws one still frame. Measured here (Chrome, software GL, 440 x 956 DSF 3): CPU throttled 4x, the governor stepped
2 to 1 to 0 within 3 s of starting and held 59.9 fps, frame p50 16.7 ms, p95 16.8, p99 16.8, 0 frames over 33 ms; at 6x, 59.3
fps, p95 16.7, p99 33.3, 1 frame over 33 ms. Reduced motion: 1 still draw, 0 fire frames over 21 s. WEBGL_lose_context:
the hearth shows (fire mode "lost", the GL layer at opacity 0), and restoreContext brings the fire back. iPhone timing
(Safari Web Inspector Timelines on Jesus's iPhone 17 Pro Max) was not possible from here and is the one check left
before shipping.

**Hub entry.**
- Sidebar (1,024 px and up): a 40 px "Burns" row with the flame and an arrow, under the search (44 px on coarse
  pointers). Measured at 1,440: logo y28, search y101, Burns y149, Join Swarm y421.
- Top bar (under 1,024): a 44 x 44 tile, the flame over "Burns", right after the logo (`order`; in the HTML it follows
  the search, so tab order is logo, search, Burns). The logo steps moved up for it (quick-find.css): 108 px at 425 and
  under, 92 px at 413 and under, the hex mark alone at 397 and under. Under 440 Menu is a 44 px three line icon whose
  name stays "Menu" (.menu-t, visually hidden). Gaps measured every 4 px from 344 to 440: never under 6 px (8 px from
  352 up, 6 px at 344 and 348 by the hub's own rule under 350), logo to Burns 10.7 px at 440 at the least, no
  horizontal scroll.
- Phone Menu: "Burns" first, above the sections.
- Supply panel: "All burns" on the pool tax key line in both keys (τ and $).
- The flame is an SVG background in static CSS (hub.css), so the hub's HTML only gains the links.

**Routing.** Build A's four rules in next.config.ts: the /burns rewrite to /swarm/burns on joinswarm.ai (before the
catch-all, whose list gains "burns"), /swarm/burns redirected to /burns there (permanent), /swarm/burns on the other
host redirected to https://www.joinswarm.ai/burns (temporary). The other host's routes, robots and sitemap are
unchanged; its /burns stays a 404. /join is unchanged.

**SEO.** Title "Bittensor Burn Tracker: TAO Burned | Swarm Data Hub" (51 characters), a 154 character description,
canonical /burns, Open Graph and Twitter objects whole (Next merges metadata shallowly), JSON-LD WebPage. No "Live"
in the title: the hub's SEO rules ban cadence words in titles and descriptions, and "live" would go stale in a search
result anyway. The share card (1200 x 630) is drawn in code from the fire shader, with no numbers on it.

**ISR units** (brotli 11, 8 KB units rounded up per object; this build, Dec 17, 23:36 UTC):

| object | raw | brotli 11 | brotli 4 | gzip 6 |
|---|---|---|---|---|
| burns.html | 122,615 | 21,296 (3 units, 3,280 B room) | 26,224 (4) | 29,522 (4) |
| burns.rsc | 43,875 | 12,837 (2 units, 3,547 B room) | 15,167 (2) | 15,734 (2) |
| hub.html | 2,030,414 | 250,629 (31 units, 3,323 B room) | 342,630 (42) | 405,474 (50) |
| hub.rsc | 621,845 | 126,230 (16 units, 4,842 B room) | 159,819 (20) | 180,080 (22) |

The burns page is 5 units a regeneration at brotli 11 (6 on the wire reading), plus its head entry (about 12 KB, 2
units): at most 31 regenerations a month, only when visited after a day. The hub gained no unit (baseline 250,084 B, 31
units, and 125,423 B, 16 units). Its own change is 259 B raw HTML and 227 B raw RSC (the three links and the Menu
span, measured by stripping them from the built files); the rest of the difference from the baseline is the day's
data. Brotli 11 on the stripped files moved by -542 B (HTML) and +227 B (RSC): under the noise of a 2 MB file.

**Tests.** New tests/hub-burns-page.test.mjs (title and description exact and short, the share card's fields and
1200 x 630 file, the h1, panel titles and How text under the SEO cadence rule, no "n/a", banned word or dash, at most 5
tiles a panel, "Live" only under `on`, the τ face, burns.css colours 60 or more from gold including the ember ramp's
10% mixes, the one gold button). tests/hub-shell.test.mjs: one Burns link in the sidebar, one in the menu, Menu's name
kept. tests/hub-qsearch.test.mjs: the logo steps 425, 413 and 397, the sidebar order logo, search, Burns, sections.
tests/hub-bt-supply.test.mjs: "All burns" in both keys. tests/hub-guards.test.mjs: burnsPrice is pure. Gates: lint
clean, build ("○ /swarm/burns 1d 1y", "○ /swarm/hub 10m 1y"), tsc clean, 1,015 tests pass.

**Checked** (local `next start`, Host www.joinswarm.ai, Chrome; the browser reached only the local server,
entrypoint-finney over wss and lite over https): blocks 9,745,442 to 9,745,445 watched at 440 x 956 DSF 3, the number
1,205.23 to 1,205.64 τ, the chip and ledger filling per block; 440, 390, 360 (DSF 3) and 1,440: no horizontal scroll
(1,440 had 107 px from the bar's Join Swarm taking the hub's desktop width: fixed), requests only to joinswarm,
/swarm/api/hub/live, the logo route, lite and the socket; no page error. Digits 4 to 7 (9,999 to 1,234,567) fit at
360, 390, 440 and 1,440. One gold element on screen at every scroll position (440 and 1,440). Without JavaScript:
every server number, no "Live", the pill "BLOCK 9,745,265 · DEC 17, 22:47 UTC", the hero sized to its content over
the hearth. Hidden tab: the socket closed, 0 requests and 0 frames in 30 s, a new socket on return. At / (440, 390,
360, 1,440): one Burns link, one menu link, both "All burns" links, no horizontal scroll.

**Known limits.** The per-subnet tax is modelled (no chain counter per subnet). Burns before runtime 508 are not
counted. A day the archive could not read in time is left out until read. The first week is sparse (two bars on Dec
17). The fire's GPU cost is only timed on a device; this box rasterises GL in software.

**Open.** Ember's pill alternative for the top bar (a wider "Burns" pill with the logo reduced to its mark under 480 px)
if Jesus prefers it to the tile; keep or drop Alpha burned.

**Fix stage, Dec 18, 2026** (after two reviews of Build C; every blocker and major fixed, the minors and nits below):

- *Fonts (blocker).* The τ face (Hanken Grotesk, 400 800, U+03C4) won the match for 500 and 700, so the Latin letters at
  those weights fell back to Arial. burns.css now declares the pitch's Latin and latin-ext Hanken files again at 400 800
  (the same files, both variable with a wght axis of 100 to 900, the same unicode ranges as swarm.css): no new download.
  Chrome's platform fonts per element now read Hanken Grotesk for the hero number (700), the trio (700), the tiles
  (700), the headings (700), the sublines (500) and the names (600) at 360, 390, 440 and 1,440. tests/hub-guards.test.mjs
  accepts only that widening of the pitch's lines; tests/hub-burns-page.test.mjs fails when a declared Hanken weight
  has no Latin face.
- *Fire governor (major).* lib/hub/charts/fireGovernor.ts: a window whose rAF intervals are 75% over 35 ms, or 25% over
  with a mean over 35 ms, steps down whatever the cost (the GPU's time; a fixed 35 ms because frameInterval reads 20 a
  second as a 30 Hz display); the probe also steps down when the slow share all but went (a quarter or less) and came
  back to a probe's share, or when the frames were 15% shorter one level down and 10% longer after; no step up while a
  window is over. The block burst is half at levels 0 and 1, and none (the glow only) while a level is tested or after
  a window 30% slow. SwiftShader, `next start`, 40 s: at 1,440 px 3 to 2 at 4.0 s, 2 to 1 at 9.0 s, 1 to 0 at 14.2 s,
  42.1 frames a second (the review's 18.8 at level 3), p50 16.7 ms; at 440 px DSF 3 level 3, 55.3 a second (44.5); at
  440 px with the CPU at 4x, level 2, 52.8 a second. The block frames' worst: 116 ms at 1,440, 50 ms at 440.
- *Hub top bar (major).* quick-find.css: the logo 108 px at 425 and under, 92 px at 413 and under, 88 px from 375 to 389
  with Join Swarm's sides at 10 px, 6 px gaps from 375 to 399 (on header.side: hub.css's own .side gap comes later in
  the bundle and won, and Menu shrank to 39 px at 375 in the first try), the hex mark only under 375. Measured at 344,
  360, 375, 390, 393, 402, 414, 430 and 440: every control 44 px wide, the wordmark from 375, no horizontal scroll.
- *Hero size (major).* The number is sized by its formatted length (`--n`, `calc(152vw / var(--n))`, at most 184 px), so
  9,999.99 and 10,000.0 (both 8 characters) are one size. At 360 px: 7 characters 78.2 px, 8 at 68.4 px, 9 at 60.8 px,
  all inside the 328 px column.
- *Days at midnight (major).* GET /swarm/api/burns/days keeps an answer an hour only when its rows reach today's UTC
  date, 30 s otherwise (lib/hub/sources-burns-days.ts daysCache); the browser asks 90 s after midnight by the chain's
  clock, with `?d=` and the date (its own CDN entry; the handler reads no query). A search guess past the chain's head
  steps back to the head in the same archive turn (chain_getHeader, burns.ts pastHeadStep); a day not made yet fails
  and is not kept. Just after midnight, before the new day's row, the chart shows the day before "to" the newest block
  (DAY_LATE_MS, an hour at most). The alpha handed out is the newest date's and the newest two dates in a row.
- *Minors.* No-JS Today, UTC reads the head's date ("Dec 17, UTC"); the ledger meta is "Newest first" (no count); How
  before "All N subnets" in Pool tax by subnet and Alpha burned (focus order); the bar's logo 44 px tall; the hub's
  "All burns" link a 48 px tall hit area at every width (the link answers 20 px above and below its middle at 768,
  1,024 and 1,440); Pool tax 4 tiles (First block with its UTC time, Dec 16, 20:53 UTC, read on the archive: block
  9,737,501); Alpha's third tile spans the row on phones, its rows have share bars from 600 px; Minted a day has its $
  line; subnet names wrap under 340 px instead of cutting; the fuse has an aria-valuetext; the day chart's reference
  label moved to a key above the bars; Sources lost its legend (the tiles' dots are the key); the Alpha "so far" tile
  names its date until the browser's own read is of today; the pool tax How text says how the ledger's split can differ
  and where the per-subnet model is sampled.
- *Tests added.* The governor's new rules (each caught by a mutant), the burst, the past-head search and a day not
  made yet, daysCache, the alpha pair, midnightStep with the block before at midnight, alphaInTao (SN28's 60,098.052430703
  α on Dec 16 is 1,032.618115619 τ at 9,744,748), POOL_TAX_FIRST, the font faces, url-encoded gold, the sitemap's /burns.
- *Not changed.* The opt-in `window.__burnsFx` hook stays (nothing on the site sets it; the timing harness needs it).
  Sparks over the trio: the trio is inside the shield box, where sparks are drawn at 30%. A trailing space before an
  inline element (the trio's "53.3 τ", the day key) reports one system glyph in Chrome's platform fonts: a space, no
  visible letter.
- *ISR units* (brotli 11, this build): the hub 251,031 B (31 units, 2,921 B left) and 126,128 B RSC (16 units, 4,944 B
  left); the hub's change here is CSS only, in its own chunks (the same stylesheet links). The burns page 21,542 B
  (3 units) and 12,912 B RSC (2 units).

**Video and How, Dec 18, 2026.** Jesus's bathtub video (77.8 s, shown as 1:17) is the first panel under the fire, before Block by block:
a native `<video controls playsinline preload="none">` at 1280 x 720 with a WebP poster, self hosted at
/brand/swarm/video/tao-pool-tax-bathtub.mp4 (9,545,213 B, H.264 and AAC, moov ahead of mdat; the poster 37,498 B).
Nothing of it loads until play is pressed and nothing comes from X: the panel's one link, Watch on X, opens his post in
a new tab. Phones stack the video over the title, the byline and two tiles (Pool tax a year and Of TAO burned, from the
store the other panels read; VideoPanel shares Sources' split through useSplit); from 900 px the video takes 7 of 12
columns, at most 720 px wide, with the labels beside it. No gold. How the burn works overlapped because it carried the
hub's `.how` grid plus a 200 px term column from 900 px, so terms and answers ran into each other. It is now one column
at most 68ch wide: seven short questions, each answered in one to three plain sentences (the bathtub, the faucet and the
drain, what the top numbers mean, what is not a burn), then a nested closed Chain details with the storage names, rao,
the 1,800 bps and the first taxed block, the names in mono that wrap anywhere. Checked on `next start` at 320, 360, 375,
390, 440 (DSF 3), 768, 1,024, 1,300, 1,440 and 1,920 px with both disclosures open: no text boxes overlap, nothing
overflows, no horizontal scroll, no new host. The video played past 2 s with and without JavaScript (one same origin
206 for the file). ISR (brotli 11): burns 22,903 B HTML (3 units) and 13,750 B RSC (2 units), the hub at 31 and 16 units
as before.

**Video and How, review fixes, Dec 18, 2026.** The video panel's second tile read "Of TAO burned 93.3%" right under the
hero's "Of TAO minted", so it looked like a share of all TAO: it is now "Pool tax share 93.3%" with "of TAO burned"
under it. The byline says 1:17, as players show the 77.8 s file (a test reads the length from the mp4's mvhd). From
900 px the labels sit centred beside the video, the link right under the tiles, instead of the link pinned to the foot.
The section has id burns-video (scroll-margin under the sticky bar). How the burn works is shorter and plainer: Jesus's
bathtub comes first ("Why is TAO being burned?") with a link up to his video, then the drain (18% a year, "can still
fill up", his words), what the total counts, the top numbers, alpha, what is not a burn (registering a miner or
validator on a subnet other than root, or starting a subnet) and where the numbers come from. Each answer is at most
three sentences of 25 words or less; the fee lists, recycled alpha and the method stay in Chain details. The plain part
is 1,096 px tall at 440 (was 1,264) and 1,312 at 320 (was 1,648), 278 words (was 354). Tests now count sentences that
start with a digit or a quote, cap their length, check every .bs-how and .bs-chain rule for columns and nowrap, read
what the video panel shows from its source (labels only), reject controls={false}, and scan the burns lib files for X
hosts. Separately, at 320 px the Block by block table fits its panel (a container query under 300 px). Checked on
`next start` at 320 to 1,920 px: no text overlaps, no sideways scroll, the link lands the whole video under the bar with
and without JavaScript, the video plays inline with one same origin 206. ISR (brotli 11): burns 22,901 B HTML (3 units)
and 13,729 B RSC (2 units); the hub 31 and 16 units as before.

## Dec 18, 2026: Burns SEO wording

**Asked.** Jesus approved the burns page's search wording on Dec 18, 2026 ("yes do it", the 21 million question
included). Copy only: no new route, host, data read or public file; the page stays ISR at a day and the hub at 10
minutes, and martinezaccess.com, /join and the privacy page are untouched.

- *Description.* Now "Free Bittensor burn tracker: how much TAO has been burned since the v508 upgrade, the burn rate,
  the pool liquidity tax by subnet and alpha burned." (147 characters). It leads with what people type: how much TAO
  has been burned, the burn rate, the pool liquidity tax. It names no rate, so it never goes stale when root changes
  the tax (a test rejects any % in it). The title stays "Bittensor Burn Tracker: TAO Burned | Swarm Data Hub"; the
  JSON-LD WebPage description follows the same constant.
- *How questions.* The disclosure is "How the TAO burn works" and its questions read as searches: Why is Bittensor
  burning TAO? (the bathtub and the video link, unchanged), What is the pool liquidity tax?, How much TAO has been
  burned?, then two new ones. Is TAO deflationary now? Not while the burn is smaller than the new TAO minted, which the
  hero's Of TAO minted compares. Is max supply now below 21 million? Burned TAO still counts as issued, so at most 21
  million less the TAO burned can ever exist, and the halvings do not move. That answer rests on "RemovalMode and the
  supply line" (Dec 17, Pool tax burn): in v508 RemovalMode is Burn, which destroys TAO without lowering TotalIssuance
  and adds it to TotalTaoBurned, so the 21M schedule counts burned TAO as issued. Nine plain answers and nine chain
  details, all within the How limits as written (no text was cut to fit); the dl and dt markup and the CSS are as
  before.
- *Pool liquidity tax.* The chain's name (PoolLiquidityTaxBps) and the searchers' words, so the two panel titles say it:
  "Pool liquidity tax" and "Pool liquidity tax by subnet" (its table's region name and caption too). The tiles' "Pool
  tax" labels, the ledger's column and Ledger.tsx are unchanged. Both titles sit on one line at 375, 440 and 1,440 px;
  at 320 px "Pool liquidity tax by subnet" wraps to two clean lines beside the info button, with no overflow, clipping
  or overlap with its meta line.
- *Burn tracker anchors.* The hub's links to the page say what it is: the phone Menu's first row reads "Burn tracker"
  (the 44 px top bar tile keeps "Burns") and the Supply panel key's link reads "Burn tracker" (was "All burns"). At 320,
  375 and 440 px both stay on one line; the Menu row is 44 px tall as before, and the key's items sit on the same rows
  as with the old words put back; the key link's hit area stays 48 px tall and grows 20 px wider.
- *18% guard.* The How states the rate as text ("18% a year" in the plain answer, "1,800 is 18% a year" in Chain
  details). tests/hub-burns-page.test.mjs checks every "N% a year" and "N,NNN is N% a year" in HOW and CHAIN against
  POOL_TAX_RATES's rate now (bps over 100), and pins the rates the copy was written for (COPY_RATES one distinct rate,
  COPY_BPS 1,800, at the top of the test file), so a new rate row fails it until the copy and the pins move. Any other
  percent in either list, in any form, fails too ("19 percent a year", "19% yearly", "(19% a yr)"), so a second rate
  cannot slip in beside the right one. It does not watch the chain: when root sets a new rate, the seed script's
  poolTaxCanary (scripts/build-netday-seed.mjs) flags it and refuses to run until the row is added, and only then does
  this test ask for the copy. Mutants that fail it: a 900 bps row, 900 then back to 1,800, 19% in the answer, 1,900 in
  Chain details, and each of the three other forms above.
- *21 million guard.* The max supply answer is true only while RemovalMode is Burn (Recycle would lower TotalIssuance
  too). A test pins lib/hub/poolBurn.ts POOL_TAX_REMOVAL_MODE to Burn beside that answer, so switching the constant
  fails until the answer is revisited; the seed script's canary already refuses to run when the chain's mode differs.
  The answer reads "the TAO burned", the total the hero and the answer above it count since v508, when burned TAO
  started counting as issued.
- *Skipped, not in this change, and why.* The title: Jesus kept it; it already holds "Bittensor Burn Tracker" and "TAO
  Burned" in 51 characters, and Google often rewrites titles anyway. An h2 and h3 restructure of the How: a dt cannot
  hold a heading, so it would replace the dl and dt list and its CSS, the one column How made on Dec 18 after Jesus
  found the old one overlapping, and Google indexes the text in a closed details either way. A captions track for the
  video: its captions are burned into the picture, so a default track would draw a second set; it would also need a new
  public/ file, served on the other host too, and the transcript fails the word rules (it says "every", "live" and
  "best"). ?block= URLs: reading ?block= on the server (searchParams) would make /burns dynamic with no ISR, and
  hub-guards forbid searchParams; the block taps being built need no URL, and pages per block would be thin pages split
  from /burns. FAQ or HowTo markup: Google stopped showing FAQ rich results for all sites on May 7, 2026 and removed
  HowTo rich results in Sept 2023, and the hub tests ban FAQPage. IndexNow: as far as we know Google does not use it,
  and it needs a key route and a new outbound host, api.indexnow.org, which is Jesus's call.
- *Review fixes, same day.* The guards above (any other percent, the 21 million pin), HowBurns.tsx's comment corrected
  (the test follows POOL_TAX_RATES, not the chain), the How test's rate fact built from COPY_BPS, and the Supply key's
  link counted once in SupplyLive.tsx with its comments left out (a second link in a string or an attribute fails).
  Left for Jesus: scoping the 21 million answer in its own words ("Since v508, burned TAO counts as issued, ..."), the
  "Of TAO minted" sentence that the deflationary answer repeats from the top numbers answer, and the lone "subnet" on
  the second line of "Pool liquidity tax by subnet" at 320 px. Left as is: ", every pool" and ", every subnet" in the
  two tables' region names (not a cadence, there before this change) and old panel names in code comments.
- *Checks.* lint clean; build with the route rows unchanged (`○ /swarm/burns 1d 1y`, `○ /swarm/hub 10m 1y`) and the
  manifest at 86,400 and 600 (expire 31,536,000); tsc clean; 1,031 tests pass, 1,032 after the review fixes (the 21
  million pin), with the same route rows and manifest on their rebuild. Screenshots on `next start` without
  JavaScript at 320, 375, 440 (DPR 3) and 1,440 px.
- *ISR units* (brotli 11, this build): burns 23,149 B HTML (3 units, 1,427 B left) and 13,903 B RSC (2 units, 2,481 B
  left). The same output with the old words put back and the two new answers cut is 22,997 B and 13,814 B, so the
  change adds 1,213 raw bytes (152 B brotli) to the HTML and 691 (89 B) to the RSC. The hub 249,568 B HTML (31 units,
  4,384 B left) and 126,107 B RSC (16 units, 4,965 B left), 20 and 7 raw bytes more.
  The review fixes change tests, comments and these notes only: on their rebuild the burns page's How is byte for byte
  the same and its HTML the same raw size (136,093 B; 23,119 B brotli on that build's data, 3 units), its RSC 13,934 B
  (2 units), and the hub 249,536 B HTML (31 units) and 126,045 B RSC (16 units).

## Dec 20, 2026: Fewer bytes for the same page (audit items 2, 3 and 6)

**Asked.** The site speed audit's safe byte cuts, with nothing a reader sees changed. No new route, host or data read;
the hub stays ISR at 10 minutes and burns at a day, and martinezaccess.com, /join and the privacy page are untouched.

- *Shorter path data.* linePath and areaPath (lib/hub/viz/marks.ts pathPen), the DCA wash and invested step, the
  sentiment dots and the screener's 7D line write the first point absolute and the rest as relative steps in tenths
  from the previous rounded point ("M0,10v-9l10 1v8z"). Read back, every point is the old builders' point exactly
  (tests/hub-bytes on the TAO, BTC and Fear & Greed fixtures, edge cases and 20,000 random lines).
- *Six digits where nothing shown moves.* `<data value>` carries six significant digits, never fewer than the whole
  part (format.ts dataValue); the perps' open interest and volume and the stake flow days go at six digits (sig6),
  except a value whose own figure would read differently (26950.047 is "$27.0K", 26950 "$26.9K" in binary) or, failing
  that, the whole set. The 1H to 1M changes, market caps, pool TAO and emission shares stay whole: weighted "Other"
  tiles, the $ mode and the live price formula read them.
- *Sent once.* TAO vs BTC and TAO DCA take TAO's daily closes from TAO price's rows in the browser (each checked on the
  server, else sent whole); BTC and today's open candle as before. Stake flow sends days as columns and 30D as 90D's
  last 30.
- *Bytes* (served hub, the same data): HTML 2,024,702 to 1,903,847 raw, 371,476 to 330,084 brotli 3, 249,024 to
  231,047 brotli 11; RSC 620,704 to 585,758 raw, 164,021 to 156,191 brotli 3. The audit expected about 53.9 KB brotli
  3; item 3 saves less because of the values kept whole. Every text node and number in the HTML is the same, and every
  path draws the same points.

## Dec 20, 2026: subnet logo alt text, lazy heatmap logos, burns without the Bubbles' code

- *Alt text.* The screener's, subnet heatmap's and shorts heatmap's logos carry the subnet's name as alt (Bing's site
  scan counted alt="" as missing). Their layers stay aria-hidden.
- *Lazy heatmap logos* (speed audit item 1). HeatLogo's image is loading="lazy": a phone at the top of the hub no
  longer fetches about 110 logos it cannot see, and the head loses about 108 image preload tags. The hydration check
  skips a lazy image that has not started (no currentSrc). Without JavaScript the browser loads them at once.
- *Burns without the Bubbles' code* (item 4). H_STEP and the frame timing (DISPLAY_MS, FULL_DRAW_GAP_MS, frameInterval,
  pingCost) moved to lib/hub/charts/frameTiming.ts, a module with no imports; bubbleGovernor.ts and bubbles.ts export
  them as before. The burns page's fire no longer pulls in the Bubbles' physics, the heatmap or the coin logo list.

## Dec 20, 2026: Bubbles on intent, logo ETags, lower priority for lazy logos (audit items 5 and 7)

- *Bubbles code on intent* (item 5). The View switch fetches the Bubbles chunk only when a mouse enters it, a press or
  a touch starts on it, or focus reaches it, and at once when the stored choice is Bubbles (Heatmap.tsx ViewSwitch).
  Before, it was fetched a second after the load whenever a switch was within a screen, which on a phone was every
  visit. Until the chunk lands the tiles stay, in the field's height. Phone, Fast 4G, 4x CPU: a first tap on the
  subnet heatmap's Bubbles waits for the code (the tiles, then the bubbles), the field 0.75, 1.48 and 1.56 s after
  the tap in three runs against 0.33 and 0.45 s when the code was already there (Dec 21 review: the chunk took 0.3 s
  in a quiet run and up to 1 s in a busy one); the crypto heatmap's waits for CoinGecko's answer as before. The
  trade-off stands: fetching it once a switch is in view would fetch it on every phone visit again.
- *Logo ETags* (item 7). A logo and the 1 x 1 "no logo" image carry a strong ETag, a SHA-256 of their bytes
  (logo-response.ts etagOf), for Vercel's CDN to revalidate a browser's copy with an empty 304. The route itself
  never answers 304 (Dec 21 review: a function's 304 at the CDN was not verified, and in the worst case could have
  been stored as the logo). The cache times are unchanged and never immutable: ?v= hashes the logo's URL, not the image.
- *Lower priority for lazy logos*: the screener's and the heatmaps' logos are fetchPriority="low", so the Bubbles
  chunk asked on a first tap does not wait behind about 70 logos coming into view (Dec 21 review: 2.1 s in one run).
- *Dropped after review (Dec 21): a subnet's detail on demand* (item 10). Splitting SubnetDetail into its own chunk
  saved about 3.8 KB brotli but made a first open on a slow link show empty blocks for about 2 s (behind the logos),
  scrolled the heatmap's detail by its placeholder's height, and one failed chunk load (Turbopack keeps a failed chunk
  for the page's life) would have left every detail "Unavailable" until a reload. The quick search and the shorter
  wallets were not split either: their server HTML must stay and their tap-only parts are small.

## Dec 20, 2026: Far panels hold still, the multiples' columns without a forced layout, heatmap places kept (audit items 12, 8 and 9)

- *Far panels hold still* (item 12). Each panel reads the live numbers through its own gate (liveStore.ts PanelGate,
  handed down by PanelShell). One IntersectionObserver with a screen of margin above and below (nearScreen.ts) says
  when a panel is near. Far from the view, the panel keeps the numbers it last showed, its "updated" note with them,
  and nothing in it redraws. When it comes near, every number in it moves to the newest answer in one update. A jump
  is caught before the frame that draws it: the scroll event of a link, a jump bar chip, the quick search's landing,
  scrollIntoView or scrollTo, and hashchange for an address typed by hand, each mark an on-screen far panel near at
  once. A far reading counts only if it was taken after the panel turned near: the observer's near dates from its
  reading, a jump's from its event (Dec 21 review: dated by the observer's task, a near and a far that a busy phone's
  late task brought together left the panel live off screen until it came near and left again). The header, the
  sidebar, the sections' Updated stamps and the quick search stay live. The quick search gets the screener's rows
  remade at the newest chain read when the screener is far. A subnet's detail is drawn inside its panel, so it moves
  with the panel and is current whenever it can be seen. Printing shows every panel current. The poll, its answers
  and the server HTML are unchanged.
- *The multiples' columns* (item 8). SubnetMultiples works out its columns from the width it already measures, by the
  stylesheet's rule (5 from an 880 px panel body, else 2; smCols). It no longer reads the grid's computed columns,
  which forced a layout of the whole page inside the hydration task. tests/hub-runtime pins the numbers to
  charts-bittensor.css and hub.css. A body less than half a pixel over 879 px can read 2 columns where the grid shows
  5; only which cells draw the axis labels would differ.
- *Heatmap places kept* (item 9). heatGeometry (lib/hub/charts/heatmap.ts) places the tiles from their sizes, the
  width and the phone rule alone, and each heatmap keeps the last six. A live price changes a tile's change and
  colour, never its area, so a tick reuses the places and fills, labels (fitted again) and tooltips are made fresh.
- *Measured.* Phone at the top of the hub, 30 s idle, median of 3 runs (base f529c46, before 7f95a8b, after): script
  1.16 s, 0.93 s, 0.39 s; long tasks 6 (106 to 340 ms), 5 (106 to 577 ms), 4 (51 to 97 ms); DOM changes 1,554,
  1,122, 742, of which off screen 880, 711, 43 (the panels within a screen of the view). Load trace, phone, 4x CPU:
  base has one forced layout of 218 and 266 ms (2 runs) from the multiples' read; after, none. Heatmap layout per
  tick, real fixtures: phone 408 px, perps 2.04 to 0.07 ms and subnets 0.82 to 0.33 ms; desktop unchanged (placing
  is cheap there). Jumps to a far panel (sidebar link, jump bar chip, address bar hash, phone hash, quick search
  landing): every one showed current numbers in the first frame it was on screen.

## Dec 21, 2026: burns day seed through Dec 21

- The page as served showed Burned by day only to Dec 18 ("Since Dec 19" held two days): the committed seed stopped at
  Dec 17, and a render finds about one new day on the archive within DAY_WAIT_MS (each day a turn in the paced archive
  queue), so a build two or more days after the seed ships without the newest days for a day. The browser filled them
  in from /swarm/api/burns/days, but Google, readers without JavaScript and the first paint did not.
- scripts/build-burns-seed.mjs refreshed lib/hub/burnsDaySeed.ts: 2026-12-16 to 2026-12-21 (blocks 9,731,239, 9,738,436,
  9,745,629, 9,752,829, 9,760,029, 9,767,229; the canary at the head read 0 rao off; 8 archive reads, 20 s apart).
  The built page lists every day, Dec 16 from 20:41 to Dec 21 so far.
- tests/hub-burns-sources.test.mjs: the research's checks read the seed's first two days (RESEARCH); the stand-in chain
  starts at the seed's newest day and the loader tests use the days after it (dayAfter), so a later refresh keeps them
  passing. Refresh the seed again before a deploy two or more days after its newest day.

## Dec 21, 2026: Trending subnets in Fear & Greed's place

- *Asked* (Jesus, Dec 21): "Let's take off Fear & Greed tab and instead replace that section w/ a trending tab that puts
  % moves on subnets on Bittensor / So if a subnet moves more than 5% in a certain time frame it plops it up & it has the
  most recent subnet move on the top". The tabbed panel under the crypto heatmap is now Trending (first), Perps, ETH/BTC.
- *The rule* (lib/hub/trending.ts, one function for the server's readings and the browser's live prices): a move starts
  at the first reading where the change over the window, 1H (shown first) or 4H, passes 5% either way; its size is the
  largest change while it lasts; it ends once the change is back under 3% (a price hovering at 5% is one move, not one
  every few minutes) or passes 5% the other way (a new move). One row a subnet, its newest move; the list is by when the
  move started, newest on top, and looks back a day. Prices from before a subnet's registration are never used.
- *The view* (charts/TrendingView.tsx): Subnet (a tap opens its screener row), Move, Price, Moved; MCap and Vol 24h from
  a 700 px body. 10 rows, 8 on a phone (about the Perps view's height), then Show all; every row is in the HTML and shows
  without JavaScript. A subnet that passes 5% while the page is open goes to the top at the next live price and lights
  up for a moment (still with reduced motion). One that started between the server's newest reading and the page's
  opening (or while the tab was away) reads "<12 min ago", never "Just now", and is not lit: the browser cannot know more.
  A page left with old prices stops adding moves once they are over a quarter of the window off (trendFits).
- *The readings* (lib/hub/sources-trend.ts): every subnet's price each 50 blocks (about 10 minutes) over 28 hours and
  the hour still filling, plus the screener's own archive read (head, 1H, 4H) and the snapshot. Public nodes only, never
  the archive: they answered every recent block and 93 in 100 a day back; a missing block is a gap the rule reads across.
  hub-bt-prices-hour-v1 keeps a whole hour's 6 readings for good (about 7.5 KB, a finalized block never changes). By the
  hour, not the block, for Vercel's Hobby quotas: 28 lookups a render on a cold instance (about 120,000 reads a month of
  1,000,000, against 730,000 by the block) and one write an hour (about 730 a month). A render
  waits 15 s at most, the rest goes on after it; a build reads 80 blocks, the last hour and then one an hour first, so
  the first page after a deploy may date an older move by up to an hour, until the readings are in.
- *What left*: the Fear & Greed chart and tiles, the three BTC cycle tiles (Since halving, From record close, This
  month), alternative.me (its host is off the allowed list) and their code and fixture. lib/hub/fng.ts is now btcDaily.ts
  (Hyperliquid's daily closes, for TAO price's BTC view and ETH/BTC), cycle.ts is monthOpen.ts (TAO price's This month).
  Kept: the Perps and ETH/BTC views and the US macro table. The panel's id is `trending`; #sentiment-btc still lands on
  it. The meta description ends "plus trending subnets"; the share image is as it was (it says "BTC sentiment").
- *Checked*: tests/hub-trending.test.mjs runs the rule on 163 real readings of Dec 20 and 21 against a slow second
  working of it, subnet by subnet. In a browser at 440, 320 and 1440 px: no overflow, no errors, the old link, both
  frames, Show all, a tap on a name, no JavaScript, and a made-up 20% jump in one subnet's live price (on top, lit).

## Dec 21, 2026: Trending subnets alone in its panel, and its sidebar shortcut

- *Asked* (Jesus, Dec 21): "take off perps tab and eth/btc / trending subnets should be a shortcut on the left side".
- *The panel*: Trending subnets has the panel under the crypto heatmap to itself: its name is the panel's title, no tab
  row, "Bittensor chain" as its source, the US macro table still under it. If the chain does not answer, the panel says
  so and shows no numbers.
- *The shortcut*: "Trending subnets" in the left sidebar, right after Market sentiment (whose panels it is one of), and
  in the phone's Menu, which is the same list (Sidebar.tsx NAV). It lights while that panel is the one being read.
- *A link straight to it* (/#trending, and the old /#sentiment-btc): HashLanding.tsx now lands it again once the page
  runs, as it does the Bittensor panels. The crypto heatmap above settles while the page loads, and the link ended about
  250 px low at 700 px wide.
- *What left*: the Perps view (8 h funding, open interest), the ETH/BTC view, the tab row, their code, footer lines,
  tests and ETH fixture, and Hyperliquid's ETH daily candle read. Hyperliquid's coin marks (the tape, the heatmap, TAO)
  and BTC daily closes (TAO price's BTC view) stay.

## Dec 21, 2026: US macro under the crypto heatmap

- *Asked* (Jesus, Dec 21): "put us macro under the crypto bubbles". The macro calendar (next Fed decision, next US CPI)
  left the Trending subnets panel for the Crypto heatmap's, in Tiles and Bubbles alike; its line in How to read this went
  with it. Trending subnets is the list alone.
- *Its place* (charts/Heatmap.tsx .hm-under, charts-heatmap.css): under the figure and its legend, beside the Gainers and
  Losers lists, in the room they left empty, from a 1,030 px panel body (a 1,400 px window), so the page is about 150 px
  shorter there; under the two lists in anything narrower, phones too. The table view hides it with the lists.
- *One list alone*: on a day with every perp of $10M+ down there is no Gainers list, and Losers kept its half with an
  empty half beside it. A list alone now takes its whole row, with the macro calendar right beside it from a 700 px body.
- *Rows*: the macro table's rows are the lists' heights (30 px, then 32 px), so the tables line up; on a phone its When
  head no longer sits 4 px right of its dates.

## Dec 21, 2026: five changes Jesus picked ("perfect do all of them")

**1. US macro in Eastern time.** The table says "When (ET)", "Wed Jan 13, 8:30 AM" and "press 2:30 PM" (UTC, 24 hour
before). The events stay stored as UTC instants; `lib/hub/macro.ts` formats them with Intl's America/New_York from its
parts, so the server's text is the browser's whatever the reader's zone. The test reads every event through mid December
2027: each statement 2:00 PM, each press conference 2:30 PM, each CPI 8:30 AM. Checked at 320 to 1920 px, no overflow.

**2. The crypto heatmap opens on Bubbles.** `bubbleView.ts` HEAT_VIEW_DEFAULTS: crypto Bubbles, subnets Tiles. A stored
choice wins, so a reader who picked Tiles keeps Tiles; a blocked storage reads as no choice. The server HTML, hydration
and a page without JavaScript stay on Tiles, so every number is in the HTML and the tiles show until the field is ready.

| headless Chrome, CoinGecko answered from the fixture in 300 ms | Tiles shown | Bubbles shown | layout shift |
| --- | --- | --- | --- |
| phone 440 | 0.1 s | 1.3 s | 0 |
| phone 440, 4x CPU slowdown | 0.2 s | 3.4 s | 0 |
| desktop 1440 | 0.1 s | 1.4 s | 0 |

What it costs, now for every first visit instead of only readers who chose Bubbles: the Bubbles chunk, CoinGecko's list
(about 47 KB gzip, from CoinGecko, not Vercel) and 31 coin logos on a phone or 101 on a desktop, kept a year by the
browser. No server read, cache entry or ISR write is added. The slowed phone's blocking time went from 0.9 to 1.2 s.
**So every visitor's browser now contacts api.coingecko.com** (its IP address and user agent reach CoinGecko; no cookie,
no referrer), and every visitor sees the BTCC ad bubble. The privacy page does not name CoinGecko and was not changed:
Jesus's call.

**3. The share picture.** "Bittensor, trending subnets" and "Crypto, bubbles and heatmap" (it said BTC sentiment, which
left with Fear & Greed). A new file name, `swarm-hub-og-2-1200x630.png`, so X and others fetch it fresh; the old file
stays for posts already shared.

**4. Subnet shorts shows 8 rows, then a button** (SHORTS_FIRST, charts/ShortsFold.tsx, the screener's own `.more`
rules). "Show top 25" while more shorts are open than the table lists (107 today), "Show all N" otherwise. Every row is in
the HTML and shows without JavaScript. A wallet opened past row 8 stays on screen, with its breakdown, when the list is
folded. The panel on a phone went from 2,045 to 1,348 px, on a desktop from 1,608 to 1,086.

**5. Links to /#attention and /#exchanges land.** They were left to the browser, whose smooth scroll aims before the
Bittensor section above has settled: /#attention ended 728 px too far on a phone and 421 on a desktop. HashLanding now
lands both, as it does the Bittensor panels and Trending. Exact at 320, 440, 820, 1024, 1440 and 1920 px (/#exchanges is
near the page's end, so on a wide window it stops where the page does).

## Dec 21, 2026: Gamma page

*Asked* (Jesus, Dec 21): "maybe we can build a joinswarm.ai/gamma and track gamma purchases on bittensor?" It lives at
joinswarm.ai/gamma (`app/(swarm)/swarm/gamma`), linked from the hub's sidebar and top bar beside Burns, from the phone's Menu and from the burns page's bar.

**What gamma is** (the chain's own metadata, runtime 508): prepaid credit for one subnet's services, 1 gamma = $1 =
10^9 raw units, made only by burning that subnet's alpha: with TAO (`mint_gamma`), with staked alpha
(`mint_gamma_with_stake`), or by a subnet that puts part of its own emissions into another subnet's gamma. Transfers
keep the total; spending burns it.

**How it is counted.** Bought = held (GammaDeposits + GammaBalances) + spent (GammaSpent), summed over every key of the
three maps at one block (about 1,560 keys, 2 to 3 POSTs of values). A day is the difference between its first block and
the next day's. When a subnet leaves the chain its entries leave too, so the headline is the first day's readings plus
each day's increases (`gammaAll`), never a drop. Storage cannot tell a person's purchase from a subnet's; both count, and
the page says so. "Users" are the keys that have spent gamma.

**The art** (Jesus, Dec 21: "gamma site should have some sort of art like the burn site did"; then, once it was live: "on
phone the gamma website isn't centered. Make it satisfying to see like the burn one"). The words were centred to the pixel in
Chrome and in WebKit; the first art was not: rods of random heights, its brightest patch left of the middle, half the frames.
Now a glowing core stands on the page's centre line, midway between the words and the foot, on a low hill of hexagons
(Swarm's shape). A rod's height and light depend only on its distance from the core, so left mirrors right at every moment (a
test holds the shader to that; only the mist and the sparks are free). `lib/hub/charts/gammaShader.ts` (one WebGL quad), `_components/GammaField.tsx` (the engine), the
burns fire's governor for the quality. Cost on a software renderer at a phone's size: 1.3 times the fire's per pixel, and
about 8 times the pixels, since a hexagon's edge needs them and a flame's does not. Reduced motion: one still frame. No
JavaScript or WebGL: the CSS glow alone. No light at all is drawn behind the words (`shield.ts`). The share picture is the
same shader (render.mjs).

**Set as the burns page** (Jesus, Dec 22: "it's the color on the text and the way it blends with the fire", "put the
amount in TAO and replicate the formatting from the burn page, the dollar amount under it", "the counted from is unnecessary,
just put a since", "the bar near the bottom", "with the live block on the top"). The same order and sizes as the burns hero:
the pill, the h1, the total in τ, its dollars since Nov 20, three numbers, the bar with a spark. Its words were the site's
warm white over a blue light; now they are lit by the page's own blue (`--g-hot`, `--g-ice`, `--g-text`, `--g-mut` in
gamma.css), as the burns page's are by its fire. The floor thins out towards the sides and the words, and a soft mist rises
off it, so nothing ends at an edge. The sentence that says what gamma is moved under the hero.

**The total in TAO.** The chain prices gamma in dollars only. Each UTC day's purchases are divided by TAO's price as that
day began (Hyperliquid's daily candle's open: `GAMMA_TAO_SEED`, then `hub-gamma-tao-v1`, one small POST a day, kept for
good), so a finished day never changes and the total only grows; at the price of the moment it would fall whenever TAO rose.
With each day's mean price instead the total was 0.8% lower on Dec 22 (3,709 against 3,737 τ).

**The live block.** `useLiveBlock.ts`: the browser hears System.Number from the public node, as the burns page does, at no
server cost; each new block moves the pill. The totals still come from `/swarm/api/gamma`: reading every
gamma entry at each block in every browser would be about 1,560 keys each time. Until the chain is heard the pill names the
reading's own block and time, which is also what the page says without JavaScript.

**When the floor moves** (Jesus, Dec 22: "the gamma animation should only happen once it identifies a new purchase and at the
start"). Before that a ring ran every 2.4 s, with every block and from every touch. Now the floor stands still, with only the
soft light drifting over it, and one wave (three rings, each lower) runs when the page opens and each time an answer of
`/swarm/api/gamma` holds more bought than the one before (`buys` in GammaBoard.tsx). The first answer only brings the saved
page up to now, so it rolls the number and sends no wave. A purchase is therefore seen up to about two minutes after it: the
chain has no single total to listen to. The tap's ring went too, so a wave always means a purchase.

**Checking it by hand.** Each purchase is a `SubtensorModule.GammaMinted` event in its own block. The total rises in that
block and no other: halving the range between two readings finds it. On Dec 22, 2026: block 9,774,552, SN64, $31.996 (the
event says 31.996345643) and block 9,774,533, SN24, $8.252. The same trace found the total moving by $0.001 with no purchase
(block 9,774,555): held and spent were rounded apart, so a spend could move their sum. They are now rounded once.

**The count starts on Nov 20, 2026, and the page says so.** Until a runtime upgrade that day the chain had no GammaSpent
map, and a deposit's value had a second account before its balance (spec 492). The first backfill misread those days (a
total of $361 billion); the decoder now accepts only the exact value lengths in use and throws on any other. Gamma bought
and spent before the upgrade is on no record a block can be asked for. An outside count of Dec 17 (an X post, from events)
is about $50K higher in both bought and spent, all of it in November: its December figure, $298K, is within 1% of ours. Counting
those first days would mean reading about 80,000 blocks' events; not done.

**Where the days come from.** `lib/hub/gammaDaySeed.ts`, written by `node scripts/build-gamma-seed.mjs` (one archive read
of the three maps a day, paced under the archive's limit; a rerun reads only what is missing). A later day is read once by
the page and kept for good (`hub-gamma-day-v1`).

**How fresh it is.** Jesus: "we can't update it more often than daily? for gamma?" The saved page is an hour old at most:
the hub alone uses about 184,800 of the plan's 200,000 ISR writes a month, and this page at 10 minutes would add about
20,000. So the open page asks `/swarm/api/gamma` for newer numbers, once at the start and every two minutes while its tab
is visible; the CDN keeps each answer two minutes, so it runs at most about 720 times a day per region however many are
reading, and spends no ISR write. The total, the day's bar and the subnets change together and always add up.

**What it shows.** One number, its spent and unspent parts, today, 7 days, users; bought by day (a tooltip names the
subnet most was bought on: one subnet can make a day, as on Dec 19, when SN53 was $115K of $131K, and one key alone has
spent $115K there);
the subnets ranked, ten rows and a button. Blue is the hub's own ramp, gold only on the one Join Swarm button. Share
picture: `design-lab/landing/gamma-og`.

## Dec 21, 2026: the quiz

*Asked* (Jesus, Dec 21): "something like smartestcountry.com where we do quizzes on crypto different topics,
joinswarm.ai/smart", topics "general crypto would be great, Bitcoin, Bittensor, Trading", instead of a country "what do
you hold? but include all the crypto's on coingecko", and then "make the quiz website multiplayer. Like someone else needs
to connect for it to work". It lives at joinswarm.ai/smart (`app/(swarm)/swarm/smart`).

- *The game*: pick a coin, pick a topic, then "Find an opponent" (whoever else is searching on that topic) or
  "Challenge a friend" (a link, joinswarm.ai/smart#CODE). Nothing starts until a second player is there. Both get the same
  five questions at the same moment, 15 seconds each, and see both answers and one plain sentence of why. A right answer
  is 100 points and up to 100 more for speed. Most points wins; two questions in a row without an answer and that player
  has left. A rematch asks new questions.
- *The match* (`lib/hub/smartMatch.ts`, pure; `/swarm/api/smart`, posts only): the server holds the questions, the clock
  and the score. A browser is sent the question it is on, and the right answer once it has answered. Everything but the
  answers is worked out from the start time, so nothing ticks on the server.
- *The store* (`lib/hub/smartStore.ts`): a match has to live somewhere both servers can see, which this site did not have.
  It is a small Redis added from Vercel's Storage page (Upstash for Redis, free plan, 500,000 commands a month; a game
  takes 70 to 100, so about 5,000 games). Vercel sets KV_REST_API_URL and KV_REST_API_TOKEN, read at build and by the
  route: after adding the store, deploy once. Without it, or past the free limit, the page says the quiz is taking a break
  and nothing is charged. A match holds two coin ids, two random tokens and the answers, and is gone in half an hour.
  Jesus added the store on Dec 22, 2026, and the deploy after it opened the quiz.
- *Locally*: `redis-server --port 6390`, then `node scripts/smart-store-local.mjs`, which answers as Upstash does.
- *Strangers*: a player is a coin and a score. Only the coin's id travels, and the other browser takes its name from
  CoinGecko; a coin typed by hand shows as "Mystery coin". Nobody can put words on another player's screen.
- *The questions* (`lib/hub/smartQuestions.ts`): 43 to 46 a topic since Dec 22 (18 at first), facts that do not go out of date. The Bittensor chain settings
  (360 block tempo, 18% owner cut, 256 seats) were read from the chain on Dec 21; the halving's and dynamic TAO's dates
  checked on the web. To add one, add a row: the right answer comes first and the server shuffles.
- *The coins*: eight tiles with our own logo files, and a search over everything CoinGecko lists, asked by the visitor's
  browser only as they type. A coin without a file of ours shows its first letter: CoinGecko's images are never loaded.
- *The score picture* (`smartCard.ts`) is drawn in the player's browser: who beat whom, both scores. On a phone the share
  sheet takes the picture and the words; elsewhere "Post on X" and "Save the picture".
- *A ranking of coins*: added on Dec 22, 2026 ("the quiz's curve and leaderboard" below).

## Dec 22, 2026: Burns and Gamma side by side

*Asked* (Jesus): "there should be a gamma tab next to burns on the main swarm site" and "on the burn site at the top where it
says burns it should say gamma next to it".

- *The hub's top bar* (under 1,024 px) has a Gamma tile beside Burns; before, Gamma was in the Menu alone there. The two tiles
  lost their border so "Gamma" has room. The bar gives up the word SWARM under 425 px (the hex mark stays) and the word Menu
  under 520 px (three lines). Under 360 px a second tile does not fit: the Menu alone. The desktop sidebar already had both.
- *The burns and gamma pages' bars* hold the same pair (`hub/_components/PageTabs.tsx`, `hub/page-tabs.css`), at every width,
  the open one underlined in its own colour. The quiz shares the gamma page's bar and keeps its own name there.
- Measured at 234 widths from 320 to 1,440 px on the hub, burns and gamma: one row, no overlap, 44 px targets, inside the gutters.
- *The quiz's link* (Jesus: "on a smaller section, don't put it on the main sections"): a small "Quiz" beside the
  YouTube and X icons, at the bottom of the sidebar and of the phone's Menu. No tile, no row, no section link.

## Dec 22, 2026: the quiz's curve and leaderboard

*Asked* (Jesus): "can we make the website more visually appealing", "like to people that might think they have a higher IQ or
their community might be of higher IQ" (the quiz page), then "we should also have a leaderboard once people start playing
games". On the line under the headline ("Two holders. Five questions. You both start at 100."): "really unnecessary slop", so
it is gone, and so is the small line under each topic.

- *The curve* (`smart/_components/SmartCurve.tsx`, `curve.ts`): an IQ bell curve from 55 to 145, filled with Swarm's
  honeycomb, brighter toward the smart end. Before a game the coins glide along it, so none has a place on it. Your coin
  stands at 100; in a game both coins move with every answer. The line, its fill and the numbers are in the server's HTML;
  the canvas pauses off screen and in a hidden tab, and reduced motion gets one still.
- *Crypto IQ* (`smartIq` in `lib/hub/smart.ts`): the points on that scale. 0 points is 55, 1,000 is 145, and everybody
  starts at 100. The page says it is a game and not a real IQ test. It leads the result, the shared words and the score
  picture (`smartCard.ts`, now the same curve with both coins on it). The link picture is redrawn too (`smart-og/`).
- *The leaderboard* (`lib/hub/smartBoard.ts`, `SmartBoard.tsx`): each coin's average crypto IQ over its players' finished
  games, the ten highest. It shows itself once a coin has three games; until then there is nothing on the page. A game counts
  once for each player's coin, when either of them first sees it finished; one that a player left does not count, nor does a
  coin typed by hand. The store keeps two numbers a coin and nothing about a player, and these do stay. Names come from our
  own list of about 1,400 coins (`public/tier-list-assets/coins-index.json`), never from a player's browser.
- *The message on X* (`smartShareText`; Jesus: "format the x message better. like real formatting"): lines, not a sentence. The
  crypto IQ, who beat whom, a row of squares a player (green right, red wrong, black no answer), then the question and the link.
- *Easy to hard* (Jesus: "make sure there's variety in the questions, some harder some easier"): 178 questions, each marked 1
  (any holder), 2 (a keen one) or 3 (few). A round is one easy, two medium and two hard, in that order. The same two players
  get seven games in a topic before a question comes back, and then it is the one asked longest ago. New rows go at the end
  of a topic: a question's id is its place. The tests hold the counts and that the right answer is not the longest one.
- *A rematch nobody takes* (Jesus: "if someone doesn't accept the rematch then it doesn't let me refresh the page I get
  stuck"): the one who asked was shown the friend's link and a reload brought the wait back. Now it says it is waiting for the
  opponent, gives up after 30 seconds ("No rematch this time"), and a reload goes to the start page, as it does from a search.
  Leaving a wait closes that seat on the server, so nobody sits down to a player who has gone. A reload still returns to a
  game that is on, and to a friend's link that is waiting.
- *Nobody on this topic* (Jesus: "if someone is on a different game mode and u can't find someone to match with after 30
  seconds it should tell you"): a search used to join whoever waited on any topic and play theirs. Now it stays on the topic
  picked. After 30 seconds the page says that nobody is there right now, and if someone is searching on another topic it names
  it with a button to go and play them ("Play Trading"). Both keep searching meanwhile, and both are told.
- *Short phones*: in a game the curve is lower on a short screen, so all four answers are in view.
- *Its cost*: a GET on the quiz's route, kept a minute by the CDN, so a crowd costs one command a minute; a player who has just
  finished reads it fresh. A game costs about seven more commands.
- *Known*: one person can play both sides in two windows and lift a coin. Nothing stops that yet.

## Dec 22, 2026: the clean-up and the slicker look

Jesus: "what sort of clarity upgrades can we do to make the website look sleeker & like the burn section look cleaner more
professional", then, on the mockups, "ok good. any cool visual upgrades we can do to make it look slicker".

**Burns, six panels for eight.** The video (its tiles gone), Burn rate, Burned by day, Burned by subnet, Where it comes from,
Block by block. Burn rate says its answer in a sentence over the bar ("28.9% of the new TAO made each day is burned"), then a
block, an hour, a day and a year. The pool tax and the alpha are one panel with a switch, eight rows each; without JavaScript
both lists show under their own names (`data-off`, not the `hidden` attribute, which the reset hides for everybody). The pool
tax's facts are under the split bar in Where it comes from (`PoolTax.tsx` is gone). Block by block opens filled: once it is
near, the browser reads the blocks before the newest one itself (`burnsStore.ts` `fillLedger`).

**The hero** says each thing once: the block's number is in the pill only, the bar to the next round number starts at zero and
reads "6,234 of 10,000 τ", and the three figures are "Burned today", "Burned a day" and "Of new TAO".

**Every page.** Small words are 13 px and brighter (`--swarm-text-muted` #A9A498, 7:1, set in `viz-tokens.css`; the join page
keeps the kit's). A stat tile has no box of its own, an icon has none either, and a chosen button is dark grey
(`--swarm-chip`), so the numbers are the brightest thing on a panel. On burns and gamma a subnet without a logo has its letter
on grey. The hub opens with one line, "Bittensor analytics" and its Updated time; Market sentiment's own heading is there for
screen readers, and the heatmap's source line no longer repeats the time.

**The look.** The brand kit says no gradients; these are the exceptions, and there are no others:
- *One light from above*: a panel's edge is lighter at the top and its header catches a little of it. The plots keep the flat
  surface, since their label plates are painted in it.
- *The fire goes on into the page*: it ended white-hot at a hard line. The hero now goes on 72 px under the flames' foot,
  behind the first panel (`FIRE_FOOT`, `--fire-foot`), and only there does the heat cool, to #5C1608, which the page starts
  with and fades. The flames above are the same pixels as before. The first try cooled the flames' own lowest 12% and took
  their white heat away (Jesus: "why did u tame the flames so much"): leave the fire itself alone. On gamma the floor goes
  dark instead.
- *Bars grow in* once, when they come into view (`growIn.ts`). Nothing is marked for a reader who asked for less motion or
  has no JavaScript, so their bars are just there. Scroll timelines were tried first: a panel's `overflow: hidden` makes it
  its own scroller, and a bar tied to the scroll sits half grown whenever the reader stops.
- *Dark glass* on the bars that stick over the page, solid for a reader who asked for less transparency.
- *Pages fade* into each other (`@view-transition`), in browsers that have it.

Measured on a 440 px phone with a CPU slowed four times, the new touches on and off: burns and gamma stay at 60 frames a
second, and the hub drops the same few frames either way. Burns is 4,164 px tall there; it was 5,122.

## Dec 24, 2026: the tier list

Jesus: "can you clean up my tier list from martinezaccess.com & make a tab on joinswarm.ai/tierlist w/ a better looking
version of it". The tool moved to `app/(swarm)/swarm/tierlist` (joinswarm.ai/tierlist), a third tab beside Burns and
Gamma and a tile in the hub's side panel.

- *What a visitor does:* tap a coin, tap the tier it belongs in; or drag it. The coins are always on the page (Top 20 and
  the other groups as chips, one search box), not behind a menu. Share on X, save the picture, copy the link.
- *What went:* light mode, the command palette and most one-letter shortcuts. `/` still opens search, `Esc` closes, `?`
  lists the keys.
- *The picture* it saves says "My crypto tier list" with the Swarm logo and joinswarm.ai/tierlist.
- *The engine* is still one plain script, `public/swarm/tier-list/engine.js`, over HTML the server writes
  (`TierList.tsx`). Raise `?v=` in `TierListLife.tsx` when it changes.
- *Old links keep working.* The old address is `public/tier-list-moved.html`: it forwards `#share=` links as they are and
  passes a list saved there as `#moved=`. The page takes that out of the address bar in its first inline script, before
  the analytics or the pixel read the address, and the engine keeps it only if this browser has no list here yet.
- *Three tabs in a phone's bar:* the Hub button is an arrow up to 424 px and leaves at 389 px.
- `swarm.css` makes every `img` a block, which moves the text in the saved picture (html2canvas measures with an inline
  gif); `tierlist.css` puts that one gif back inline.

martinezaccess.com's front page became the New Year offer the same day: see "The New Year offer" in the README. A Wins tab
for joinswarm.ai was drawn up that day too and dropped before it went live (Jesus: "nah no wins tab for joinswarm").

## Dec 26, 2026: Subnet pages

Jesus: a page for every Bittensor subnet, "make unique", "and dont use the bad charts use actual candlesticks". A fourth tab, Subnets: `/subnets` (the overview) and one page a subnet (`/subnets/64-chutes`),
in `app/(swarm)/swarm/subnets`. On the preview first: the overview and three written pages (Lium, Chutes, Vanta).

- *The overview's picture* is one candle for every subnet, the biggest first: a body from its price 24 hours, 7 or 30 days
  ago to now, wicks to the highest and lowest between. A body past the scale dissolves over the edge and is named with its
  number. A computer shows all of them at once, a phone swipes. A span most subnets have no candle for yet is not offered.
- *Candles are real or not there.* Each is made of prices read from the chain at fixed blocks (`lib/hub/subnetCandles.ts`
  has the spacing): open is the last reading before it, close the last in it, high and low the highest and lowest. A
  stretch without enough readings is a gap. In dollars every reading is multiplied by TAO's price at that hour first.
  "How to read this chart" says that a jump between two readings does not show.
- *A subnet's candles start when its trading opened* (FirstEmissionBlockNumber), not when it registered. The chain starts
  every subnet at the same price and it can sit there for days with nobody able to buy: counted from it, one showed +467%
  for a week in which it had fallen. One that has not opened has no price and no chart, and its page says so.
- *Where the readings come from:* `subnetCandleSeed.json` (built by `scripts/build-candle-seed.mjs`, refresh it before a
  deploy like the day data), then an hour at a time from the public node (`sources-candles.ts`), then Trending's readings
  for the last day, then the snapshot. All of it cached; a page makes one lookup for the history.
- *Words* are in `lib/hub/subnetPages.ts`: ours, from the team's own pages, with the sources and the day they were
  checked, tied to the block the project registered at (a number that changes hands loses its story). A subnet without a
  story shows the team's own line from the chain in quotes, and stays out of Google until it has one. Team links are
  allowed only in that file and from the chain's identity.
- *Labels* are for somebody who has never seen Bittensor: Market size, Money in or out, Share of new TAO, Cost to buy
  $1,000, Risk of removal. No forecasts, no scores of our own.
- *Four tabs on a phone:* the mark alone, the Hub button as an arrow, hidden under 410 px.
- *Never read a cached function from inside another one* (`sources-candles.ts`): Next skips the Data Cache in there. The
  history is gathered at render and one entry for every 10 minutes hands it to the other pages: a page made on a cold
  server then asks the nodes for nothing (counted, Dec 27).

## Dec 27, 2026: Subnet pages, what to know

The owner's words: "the info on each subnet isn't nearly as useful". A subnet page now answers six questions, each one
finding in a line with the bar behind it (`_components/SubnetFacts.tsx`, words and rules in `lib/hub/subnetFacts.ts`,
readings in `lib/hub/sources-subnet-facts.ts`):

- **Can the team sell?** The owner wallet's tokens, the part that is locked (`get_stake_availability_for_coldkeys`),
  whether the lock has an end (`DecayingLock` set to false: none), what selling the free part would do to the price, and
  the team's cut of new tokens (`SubnetEmissionWeights`). Only the owner wallet is read, never "all the team has".
- **Can one wallet sink the price?** The most any other of the 8 biggest wallets could sell now, through the pool's own
  formula (`sale`, checked against `sim_swap_alpha_for_tao`: 100,000 tokens of SN51 return 11,640 TAO in both). The fall
  is the price after the sale, not the average price of the sale, which is about half of it.
- **Is money coming in?** The flows the screener already has, one day and seven; a window its pool check left out is not
  shown.
- **How many new tokens are made?** 7,200 a day at one a block, in money, against what people hold.
- **Who earns the miner rewards?** The latest round by wallet. Over half to one wallet reads "Watch this", unless the
  subnet's own docs say one wallet collects for many people (`shared` in its story: Lium, Vanta), then that is said.
- **Could it be removed?** Its place in the line, and what a token would be paid: the pool's TAO over what people hold
  plus what the network owns (`TotalAlphaStaked` + `SubnetProtocolAlpha`).

"Good sign" and "Watch this" follow fixed rules in `factsOf`, never a view on the price. Holders come from every
validator's list of stakers in one call (11 MB, 6 s, once an hour for all subnets, kept as 8 wallets each); wallet
addresses never reach the page. `getSubnetFacts` runs after `getHolders` and never inside it (no nested cache). The tiles
swapped the 7-day money and the removal risk for wallets holding it and open shorts, so nothing is said twice.

## Dec 27, 2026: The hub's sections as drop downs

The owner's words: "i need an easier way to get to information ... right now it's quite long", "like a drop down on the
side that's easy to view to go through the site". `Sidebar.tsx` PANELS lists what Market sentiment, Bittensor and The
Attention Cycle hold, by the panels' own names; each is a native `details`, one open at a time (`name`), so it works
without JavaScript. Trending subnets and Exchanges I use stay plain links.

- **PC**: the list scrolls on its own between the page tiles (two by two from 1,280 px) and Join Swarm. HubClient opens
  the section being read, marks its panel and keeps the mark in view.
- **Phone**: the same list in the Menu, two columns, plus a button at the foot of the screen (`HereButton`) that names
  the panel being read and opens the Menu from the bottom, under the thumb. It shows after the first screen and steps
  aside for the gold button at the end.
- A new panel gets a line in PANELS; the built hub test checks that every link lands on an id that is there once.

## Dec 27, 2026: Subnets, find one from any page and put two side by side

Approved Dec 26 ("ok all is good").

- **Finder** (`subnets/_components/Finder.tsx`, `finder.css`): a button in the bar of Burns, Gamma, Tier list and Subnets
  that opens a native dialog; "/" opens it too. The names come from `/swarm/api/hub/subnets` when it is opened (or the
  mouse reaches the button), never with the page. On phones it takes the place of the arrow back to the hub, which the
  logo is as well; under 410 px the bar has no room for either, and the Subnets tab's own search is one tap away. The
  hub keeps its quick search, which goes to the screener.
- **Side by side** (`/subnets/51-vs-64`, the same route as a subnet's page, so no new rewrite): `lib/hub/subnetCompare.ts`
  lays out the two pages' own readings, one row a question. The bars grow out from the middle on tracks of equal length,
  so two bars compare true. No row says which one is better. Kept out of search (`noindex`): ten thousand pairs that say
  what the two pages say.
- The candle readings are whole for the 90 days up to Dec 27, 2026 (968 blocks, 145 subnets).
- **Share picture** (`/swarm/api/hub/subnet/64/card`, 1200 x 630): name, price, 24 hours, 7 and 30 days, 30 daily
  candles and the time, drawn by next/og from the overview's own readings. The page names it with the minute of its
  prices (`?t=`), so an app that keeps pictures by address gets a new one. Fonts are the site's two as TTF
  (`lib/hub/fonts`, made from `public/swarm-site/fonts`; the renderer reads no WOFF2). The logo's cached reader moved from
  the logo route to `lib/hub/sources-logo.ts`, same key.
- Subnet 124 is another project named Swarm: its page and picture say it is not the trading group (`sameNameAsUs`).
- **His videos** (`SubnetVideos.tsx`, `videos` in the story): JM Crypto's own video and Short on the subnet, linked to
  YouTube, the long one at the subnet's chapter. Lium has both, Chutes one, Vanta none, so it has no section. Never a
  title about what he holds.

## Dec 27, 2026: Subnet pages, read at a glance

His words on the preview: "There's too much text ... simplified so I can quickly glance at info", "it should be color
coded", "just let the progress bar or graphic explain it", "Is money coming in should just be token inflows".

- Six tiles, each one label (four words at most), one number, one picture, in green (good), amber (okay) or red (watch), with a mark and a
  word for each colour. Purple is a plain fact with no good or bad side. The lines are in `lib/hub/subnetFacts.ts`:
  team tokens locked (green from 50%), the price if the biggest wallet outside the team sells (green under 10%, red from
  20%), token inflows over 7 days (green in, red out), new tokens a day and who gets them, miner rewards to one wallet
  (green when 10 or more share and none has over half; red over half, unless its story says that wallet pays many
  people), removal risk (green with a fifth of all subnets ahead of it, red with under five).
- Every sentence moved behind "What these mean" and "What is Lium?", still in the page's HTML. 617 words became 238.
- The side by side page has the same labels and colours, without its small print.
- **Font test**, from his list: Bricolage Grotesque and Host Grotesk (SIL OFL) on the subnet pages only, set on `.sn`.
  The rest of Swarm keeps Unbounded and Hanken Grotesk until he picks.

## Dec 28, 2026: Subnet logos, trading terms

- He asked for a logo on every subnet. 126 already had one (the chain's, else the site's icon). For 8 of the other 19 we
  keep a copy (`lib/hub/subnetLogos.json`, `scripts/build-subnet-logos.mjs`): Hone, SN33, Graphite, Dojo, Ridges, Tag101,
  Claims, TensorArx. A team's own logo on the chain still wins, and a copy is tied to its subnet's registration block.
  No picture was found for hotfloat, coldev, Elenost and MANTIS (only the brand before them, or none) or for the seven
  with no name of their own: they keep their letter.
- 192 px versions (`logo/[netuid]/big`) for a page's own logo, the compare page and the share picture.
- His words on the row under the chart: "Cost to buy $1,000 is useless", "Bets against it is useless, shorts would be more
  appropriate", "Market cap, Volume instead". It reads Market cap, 24h volume, Holders, Emissions, Shorts.
- "Removal risk for lium should be lowest because it's #1": the line is measured among the subnets that can be removed
  (new ones are protected and are not in it), and the last in it reads Lowest.

## Dec 28, 2026: Trade or hold

- He asked for "some sort of score on whether or not it's a coin you should trade vs a long term hold coin", with
  "inflation, revenue, etc." as factors, from "gamma information and taopill", and to "easily compare subnets scores, next
  to each other the different metrics" with "color coded warnings". Then: "Chutes has been going down for ages. Really ugly
  charts should not be holds."
- `lib/hub/holdScore.ts` holds all of it, and the page prints its rules. Out of 100: revenue 30 (full when it pays for half
  of the new tokens; half when it only began last month), 90-day price in dollars 20, inflation 15, team tokens locked 10,
  biggest wallet 10, removal risk 10, token inflows over 7 days 5. 60 and up is a long-term hold, 40 to 59 in between,
  under 40 a trade. Down 40% or more in 90 days is never a hold. Under 1,000 TAO in the pool, or one of the next five out,
  is high risk whatever it scores.
- On Dec 28 nearly every subnet made new tokens at about 38% a year; what told them apart was who pays for them.
- Revenue is taopill's table (buybacks from tracked team wallets and gamma bought with TAO), read from their page twice a
  day (`sources-revenue.ts`), with a committed copy to fall back on (`scripts/build-revenue-seed.mjs`) and their name and
  link under the pages. Our own count of gamma agrees with theirs where gamma is all there is (Chutes $622K against $640K).
- New chain entry `hub-bt-score-v1`, an hour: owners, new tokens, and what the owner and the big wallets can sell, for
  every subnet at once.
- `/subnets/scores` is the scoreboard: a row a subnet, every reading in its colour, sorted by any of them, and any few
  picked to stand alone next to each other. A subnet's page opens "at a glance" with its score; the comparison and the
  overview's cards carry it too.

## Dec 28, 2026: One rulebook

- He sent two posts "for design style": don't ask for "premium", start from an official design system, take its sizes,
  spacing, contrast and touch targets, write one set of rules and never mix two scales. Apple's is the base (their iOS
  text styles, 44 point controls, 4.5 to 1 contrast); the spacing steps are the ones IBM, Atlassian and Microsoft share.
- The rules sit at the top of `subnets/_components/subnets.css`: text 13, 15, 17, 20, 28, 34, 48, 72; space 4, 8, 12, 16,
  24, 32, 48, 64; corners 4, 8, 12, 16, 24 or a pill; weights 400, 600, 800; nothing to tap under 44. A test holds the
  file to them. Four pages on a computer and a phone went from 38 text sizes to the eight above plus the shared parts, and
  from 35% of the gaps on a 4 px grid to 98%.
- The look: dark glass lit from its top edge on near black, colour as light behind it, the choice that is on in white.
  From the first post's clip, in our own colours; colour still only means good, okay, watch or which subnet.
- He asked if a third post's five galleries were useful. styles.refero.design is (style files of real products: Linear,
  Raycast), cta.gallery and footer.design are for the Join Swarm box and the footer. The animated backgrounds
  (scrollshaders.com) were left out: "the bubbles are quite laggy on mobile". So were ready-made templates: "make unique".
- The Join Swarm box, the top bar and the footer are the hub's own and keep their sizes until he wants this on all of Swarm.
- Found while checking every width from 360 px up, and fixed: on a tablet Join Swarm ran off the top bar (the way back is
  its arrow alone from 641 to 1,023 px), and the score table was too wide under 1,100 px (it is cards there now).

## Dec 28, 2026: The new font on every Swarm page (preview)

Jesus, asked whether the rest of the Swarm site should get the subnet pages' font: "Yes, new font everywhere". Bricolage
Grotesque (headings, tile values, the burns and gamma totals) and Host Grotesk (everything else) now come from the one place
every page reads: `swarm.css` for the hub, burns, gamma, tier list, quiz and subnets, `public/brand/swarm/swarm-tokens.css`
and `fonts.css` for /join and the legal pages (`node scripts/build-swarm-site.mjs`; `--refetch-fonts` downloads the files
again). The numbers drawn on canvases, the quiz card, the tier list picture and the subnet share picture follow.
martinezaccess.com keeps its own fonts. Words are unchanged everywhere, /join and the legal pages included.

- Bricolage is about 30 percent narrower than Unbounded, so headings went up a size (hub 32 to 48, sections 26 to 34, the
  quiz up to 88, /join up to 86) at weight 800: about the same width on the page as before.
- Host Grotesk draws a hyphen 0.49 em long, which reads as a dash in "Multi-cycle". One 820 byte file holds Hanken's
  short one and wins for that character. The τ comes from JetBrains Mono on every page now, not only on burns.
- Its digits are 0.65 em (Hanken 0.56): `textWidth` and the heatmap's `labelWidth` count them so, and the TAO price tile
  got a wider column so the day's move stays beside the price.

## Dec 28, 2026: Every subnet in plain words (preview)

Jesus: "You can now continue workflows on everything", "Concentrate work on the website". The other subnets' pages now say
what each project is, as Lium, Chutes, Targon and Vanta do: 124 of 145 (`lib/hub/subnetStories.ts`).

- Each one was read on the team's own site, docs or blog through web search on that team's domain (their sites are not
  reachable from the build machine), then checked against its quotes. MANTIS and TensorArx were read directly.
- What a team does not say is left out (`who`, `earn` are optional now), and unfinished work is called unfinished.
- 21 have no page of the team's own that could be read, so they show the team's line from the chain, in quotes, as before:
  5, 20, 29, 33, 44, 57, 59, 72, 73, 109, 115, 119, 130, 133, 138, 139, 140, 142, 143, 144, 145.
- A site for adults (`quiet`, subnet 136) is described from its own line on the chain, without links, and is not offered to
  search engines.
- The website and code a team states on the chain fill in links a story does not name.

## Dec 28, 2026: Apple's rules, for real (preview)

Jesus, on the pictures of the look before this one: "Too many colors on the progress bars / 3 colors max", "It doesn't look
like u took the Apple design notes, etc. from the post si linked", "For the comparison out a little checkmark with it
highlighted if it beats the other subnets in that metric". Sizes and spacing had come from Apple (see "One rulebook"); the
colors, the glass and the layout had not. The rules below are from Apple's Human Interface Guidelines (color, materials,
layout, charts, gauges), read on developer.apple.com.

- Three colors on every subnet page: Apple's dark green #30D158, orange #FF9230 and red #FF4245. Each means one thing
  everywhere: good or up, okay, watch or down. Purple, blue, teal and coral are gone; a "Trade" verdict is gray, because a
  token to trade is not a bad one. A test reads the hues in `subnets.css` and fails on a fourth. Join Swarm keeps its gold.
- "Don't use Liquid Glass in the content layer": panels are one flat gray on near black, no edge, glow or gradient. Only
  what you tap has the see-through gray.
- One bar everywhere (`Meter`): five parts, longer is always better, and its length can't disagree with its color
  (`levelOf`). The score is a ring. The nine tiles are one list with names, bars and values each lined up.
- Comparing two (`aheadOf`): the better answer sits in a lit capsule with a green check and the other goes gray. Answers
  that read the same, or one that is not known, get no check. Shorts has no better end, so it never has one. With two or
  more picks on the scores page, the best of each column gets the same mark.
- "Top miner's share" moved out of the scored list to the plain numbers; it was never part of the score.
- Lowest text contrast measured at 12 widths from 320 to 1920: 4.96 to 1 (Apple asks for 4.5).

## Dec 28, 2026: Whose the big wallets are, our own logos, Top 5 (preview)

His words: "Biggest wallet you should confirm if it's a whale or team wallet / Because if it's locked it's not a big risk /
Also if it is a team wallet and it's locked it should have an unlock schedule"; "Targon logo isn't there / Ur missing
logos"; "Your 4 picks is also no good / Top 5 is better".

- "Biggest wallets" on every subnet page (`Wallets.tsx`, rules in `lib/hub/subnetWallets.ts`): the three biggest, the
  team's and the one that could sell the most. Each says whose it is, how much is locked (green) and how far the price
  falls if it sells the rest. A wallet is the team's only when the chain says so: it owns the subnet or its main key, may
  move the owner's money (an "Any" or "Transfer" proxy), or its public profile carries the subnet's site or name (that last
  one is what the wallet says about itself). All of a team's wallets count as one. The rest: another subnet's team, an
  exchange, the Opentensor Foundation, a validator, the top miner, else "Whale": nothing on the chain ties it to anyone.
- "Team unlock schedule": a lock on Bittensor has no end date, or half of it unlocks every 90 days (the chain's
  `UnlockRate`, 934,866 blocks, checked against six real locks). The first is five full green bars and "No unlock date",
  with one line on what happens if the team starts it; the second is the real curve, a year ahead.
- Locked tokens never counted in "If biggest whale sells" (was "biggest wallet") and still don't. New: a team lock that is
  unlocking counts half in the score, and is orange at best.
- Whose the wallets are is read once a day for all subnets (`hub-bt-who-v1`, about 25 POSTs); locks once an hour.
- Our own copy of 134 logos (`subnetLogos.json`, 440 KB, server only; built by `scripts/build-subnet-logos.mjs`). The
  small size is served from it at once, so a team's slow or dead server can't blank it; a team that changes its link on
  the chain still gets its new logo. Eleven have none anywhere, on the chain, on their site or on other trackers: 16, 29,
  59, 72, 73, 109, 123, 138, 143, 144, 145 (seven of them have no name yet either). They show a letter.
- The scores page opens on the "Top 5" by score, side by side, the best of each column checked; no high-risk subnet stands
  in it. "Show all" opens every score. Picked ones are headed "Side by side".

## Dec 28, 2026: Whether a pool gains or loses, on the subnet pages and the burns page (preview)

Jesus: "Leaking liquidity from the pool tax is also a good data point / If it's gaining or losing against emissions", then "Maybe throw that in the burn page".

- The arithmetic is `lib/hub/poolLiquidity.ts` (pure). In: `SubnetTaoInEmission` plus `SubnetExcessTao` (the chain spends it on the subnet's token, so it lands in the same pool), a block x 7,200. Out: the pool tax, `SubnetTAO` x the block fraction of `PoolLiquidityTaxBps` x 7,200. The year compounds as the chain does, so no emissions at all reads -18%, the rate people know. Trades are not in it, and every How says so. Checked at block 9,818,815: 3,600 TAO a day in over all pools, 1,003 out, 56 of 145 pools gaining.
- Colours: green when emissions cover the tax, orange when they cover at least half, red under half.
- Subnet pages: a "Pool liquidity a year" row (the dollars in and out a day under it), a compare row, a column on the scoreboard, and 5 points of the score. Removal risk went from 10 points to 5 to make room: a pool that keeps growing is what keeps a subnet from removal. `hub-bt-score-v3` reads three more maps in the same POST.
- Burns page: "Pools gaining or losing" (`PoolGain.tsx`) under Burned by subnet: how many pools lose and gain, the split bar, the eight that lose or gain the most, every pool in the closed table. In the server's HTML from the head entry (`hub-burns-head-v2`, same POSTs, two more maps); the browser then reads the emissions itself while the panel is near (`burnsStore.ts` `gainNear`), after 25 blocks as the alpha list does. The committed seed has no emissions, so the panel is left out when the page falls back to it.
- The scoreboard's table fits its nine columns from 1,100 px (the verdict sits under the score), and is cards of two rows of four from 768 px.

## Dec 28, 2026: Members (preview)

Jesus: "How can we get the website by our whop subscription? / Gate"; "Maybe just have the page be a general Bittensor price watch kind of vibe and the rest of the info gated into the swarm subscription / So people can check burns gamma and Bittensor price which are general things but for the analytics and hub it's gated"; "The early bird is what I meant"; "I'd want the Bittensor price watch to look like the gamma, burn pages".

- Free: the price page (now the front page of joinswarm.ai), burns, gamma, the quiz, the tier list, every subnet's own page with its price, chart and what it does. Members: the hub, scores, comparisons, biggest wallets and unlocks, whale watch, the terminal.
- Sign in with Whop (`lib/member/whop.ts`, `lib/member/session.ts`, `proxy.ts`). Kept: the member's Whop user id, sealed in a cookie the page's scripts can't read. No name, email or token. Whop is asked again once a day whether the membership is active, so a cancelled one loses access by itself.
- The page at an address is always the free one and holds none of the members' numbers. A member's request is shown the member version of the same address; that version has no address of its own that answers.
- Vercel settings: `WHOP_CLIENT_ID`, `WHOP_CLIENT_SECRET`, `WHOP_API_KEY`, `WHOP_PRODUCT_IDS` (the products whose members get in, comma separated: early bird and monthly). Without them nobody gets in and the join box stays. On a preview the sign-in link opens the member view, so it can be looked at before the settings exist.
- "Track AI Crypto market cap as a whole / Against other narratives maybe": CoinMarketCap's categories (`CMC_API_KEY`, free plan, 8 credits an hour). Without the key the committed reading is shown with its date, and the panel goes after a week.

## Dec 28, 2026: Price page (preview)

- The gamma page's headline and spacing on the subnet pages' gray panels. Its art (`lib/hub/charts/priceArt.ts`) is TAO's own last month as candlesticks standing on a floor of light, green or red with the day.
- In order: the price now and the day's range, the TAO chart, AI crypto against other narratives, the ten biggest subnets, burned and gamma, the exchanges, what Swarm holds with one gold button.

## Dec 28, 2026: Whale watch and the terminal (preview, members)

"What about a tab where I can do whale watch / Top whale wallets that are moving or I might want to track"; "I say discord"; "I'd say at least 100k"; "For whale on each subnet I should be able to see top 10 wallets by clicking on it with the whale in question being highlighted"; "If it's team it should be labeled and do enough research to understand if it is"; "It would be cool if you could build a modular terminal section in the paid part where people can add and organize the different subnets, metrics they're looking at or for".

- Moves (`lib/hub/whales.ts`, pure; read in `sources-whales.ts`): what a wallet holds now against a day, a week and a month ago, added up per wallet, $100,000 and up. Added or Sold when it traded with the pool; Sent, Received or Moved when the tokens only changed wallet. A move to a new wallet is never called a sale.
- Labels (`whaleNames.ts`): a team only when the chain or the team's own site says so, "Likely team" when it is close but not proven, "Exchange" without naming which. Everything else is its address.
- Following a wallet, and "My wallet" in the terminal, stay in the visitor's own browser: the address is asked for at the public node and never sent to this site.
- Live trades (`tape.ts`, `tapeStore.ts`): the browser follows the chain's events at the public node, one socket a page, closed while the tab is hidden, and asks for the last 30 blocks once.
- Discord (`whaleAlerts.ts`): a channel's webhook in `DISCORD_WHALE_WEBHOOK`. The live site only. `.github/workflows/whale-alerts.yml` asks the site to look twice an hour; a move is told once, and again only when it has doubled.
- Terminal (`lib/hub/terminal.ts`, pure; `terminal/_components`): twelve kinds of tile, four screens (Trader, Whales, Long term, My own). Add, drag, resize, remove with undo; the layout is kept in the browser. On a phone the tiles are one column with Arrange.

## Dec 28, 2026: Numbers a member can trade on, inside the free plan

"We should have an easy way to update info, especially for the paid section it should be often enough people can use the info like a trading terminal".

- Prices move by themselves on every page (`api/hub/live`). Its two reads were saved copies, a write each time, and the biggest drain on the hosting plan. They are now kept in each server instance's memory (`liveReads.ts`).
- The slower numbers (scores, inflation, revenue, wallets) are made again every half hour. `tests/hub-cadence.test.mjs` fails on a saved copy that is made more often than that. Worst case about 156,000 of the 200,000 units a month.
- The terminal's and whale watch's numbers come from `api/hub/desk/[page]` (members only, never stored by a browser or the network), so those two pages cost no writes. `KeepFresh` brings new numbers to a page that stays open.

## Dec 28, 2026: The rules from the thread, and an audit (preview)

Jesus sent ten design rules ("Do u think any of them are useful for us") and asked to "Do an audit, some refine work, stuff that's missing make sure to add".

- One width (`--col`): every page starts and ends at the same edges as its bar. 1,328 px for reading pages, 1,560 for the hub, the terminal and the tier list.
- Every table lights the row under the pointer.
- One way to write a date: "Aug 7, 2026", "Dec 17, 21:03 UTC", "2:30 PM ET".
- No boxes in boxes on the hub: the movers, macro and shorts tables and the top 10 grid stand on their panel, their words on its left and right edge. The gap between two lists went from 16 to 32 px, so a lit row never reaches the next list.
- Color only where it means something: Sent, Received and Moved are plain, Added is green, Sold is red.
- Found and fixed on the way: a subnet short now runs a year, so "Ends" says the year ("Dec 27, 2027"); the heatmaps' key says "No data", not "n/a"; Trending opens on 4H when nothing moved in the last hour, instead of an empty box; two tile titles were cut short in the terminal on a laptop.
- Share pictures: the front page's is TAO's price now over 30 days of candles (`api/hub/tao/card`, drawn by the same `shareCard.tsx` as a subnet's). The hub, whale watch, the terminal, the scores and the subnet list each have their own card in the site's new font (`design-lab/landing/hub-og`); the old one said "Free crypto charts", which a members' page is not.
- One number, one value: TAO's 24 hour change in the terminal is counted as on the front page, and the prices, changes and market caps on the front page and the subnet list move with the live feed like the pages they open (`SubnetRow.tsx`, `changeNow`).
- A page is saved for up to half an hour, so its 24 hour low could miss a fall since then. The live feed now carries TAO's last 24 hourly candles (`liveReads.ts` `keptRead`, once a minute an instance, in memory): the low, the high and each TAO chart's newest candles are brought up to now in the browser (`taoPrice.ts` `withBars`, `dayRange`).
- The bar fits a tablet held upright; the lock beside "Trade or hold scores" draws on every page; red numbers on a highlighted price row read clearly.
- Not changed, on purpose: the burns fire, and the art on the price and gamma pages.

## Dec 28, 2026: Newsletter box, Targon, two more videos (preview)

- "It's mailchimp". `lib/newsletter.ts` and `api/hub/newsletter` add an address to the audience as pending: Mailchimp sends its own confirmation email, and nobody is added until they click it. This site stores and logs no address. Settings: `MAILCHIMP_API_KEY`, `MAILCHIMP_LIST_ID`. The live site hides the box until both are there. Five tries in ten minutes a visitor; a hidden field catches bots; the answer never says whether an address was already on the list.
- Targon (SN4) has a story, from its team's own readme and miner docs. A video carries its publish date (`on`) when shown. SN4 and SN53 got his interviews.

## The members' door, one screen (Dec 28, 2026, after the launch)

Jesus: "there's way too much text there", "I should be able to see the sign in the center of that page easily", "nice and
clean in swarm graphics", "maybe in Bittensor colors", "higher quality too like the burn pages", "it should feel like a
swarm of information", "or a reel of different features right under it"; of the newsletter: "isn't important to push".

- `_member/MembersPage.tsx` is one screen on a phone and a computer: the art, the page's name, "For Swarm members", one white
  "Sign in with Whop", "Not a member? Join Swarm", the reel. No lists, no price. Gold is the bar's Join Swarm only.
- The art is `lib/hub/charts/hiveShader.ts`, drawn by `_member/HiveField.tsx`: the logo's own honeycomb as black glass, TAO
  lit in the core, a subnet's mark on every tile, sparks along the seams. Bittensor's black and white, no hue. Nothing runs
  behind the words ("looks quite poor against the background"): the art ends above them. The burns page's governor sets its
  quality; reduced motion gets one still; without WebGL the plain drawing (`.mp-mark`, `public/brand/swarm/comb.svg`) stands.
- `public/brand/swarm/hive.webp` holds the marks, ten to a row, TAO's first: each cut from our own copy of the subnet's logo
  (`lib/hub/subnetLogos.json`) as white on black. 87 of them; logos that are a photo or only words are left out.
- The reel (`_member/Reel.tsx`) shows pictures of the members' pages as they were on Dec 28, 2026 (`public/brand/swarm/reel`).
  They are pictures, not data: take new ones when a page's look changes. It stops under a finger or a pointer.
- A sign-in that fails names its step, "Error 1" to "Error 5" (`errorNumber` in `lib/member/whop.ts`), so that a screenshot
  says what to mend. `WHOP_CLIENT_SECRET` may be left out: an app Whop holds as "Public" has none, and PKCE does the work.
- The newsletter box is gone (page, route, `lib/newsletter.ts`, its test); git has it if it is ever wanted.
- Fixed the same day: the plain drawing's box covered the sign-in button and took its taps, unseen. Art that lies over a page
  has `pointer-events: none`, and a change to this page is checked by tapping its buttons, not only by looking at it.

## A refused Whop API key keeps no member out (Dec 28, 2026)

Sign-ins ended in "Error 3": Whop refused `WHOP_API_KEY`, also after it was changed. Whop's membership question
(`GET /users/{user}/access/{product}`) needs no permission and takes the member's own token as well, so a sign-in now asks
with that first and with our key second (`memberNow` in `lib/member/whop.ts`). A yes to either is a yes; Whop still decides.
The token is used in that one request and kept nowhere.

- The daily check behind a member's cookie has only our key. While Whop refuses it, a member stays in for 4 days after a
  sign-in (`GRACE_S`) and then signs in again, and one who cancels keeps the pages as long. So the key is still worth mending.
- `/swarm/api/member/check` says whether Whop takes the key: "ok", "refused", "no permission", "no answer" or "not set",
  and what kind of thing was pasted when it does not work. Never any part of it.
- A key pasted with quotes, "Bearer" or Whop's whole `WHOP_API_KEY=...` line is read as the key alone (`whopKeyIn`).

## Faster members' pages, whale watch for subnets only, the front page's art (Dec 28, 2026, preview)

Jesus: "Terminal takes too long to load", "When I clicked on reax in all subnets it took forever to load", "A whale
sending Tao isn't useful for whale tracker" / "Only subnets", "Bittensor's own account is an odd label", "If it's root
stakers it shouldn't be labeled red", "The candlestick graphic on joinswarm.ai looks terrible. Something more TAO would be
appropriate", "CoinMarketCap categories on that join swarm text is unnecessary".

- Answers made ahead of time (`lib/hub/ready.ts`, in the quiz's store): the terminal's and whale watch's numbers and every
  subnet's facts. `api/hub/whales/tick` makes them again twice an hour; an old answer is handed out at once and a new one
  made after it (`sources-desk.ts`). On a server that just woke up: the terminal's numbers in 0.1 s (it was 15 to 25), Reax
  in 0.3 s (6.3).
- `quickly(page)` (`lib/hub/cached.ts`): a page nobody has made yet takes the last reading after half a second instead of
  waiting for every reading past its time. The new readings are kept for the copy after it.
- The live tape's first trades come from our server (`sources-tape.ts`, about 14 KB); the browser used to read a megabyte
  of blocks for them. What comes after, it still hears from the chain itself.
- After a deploy call `/swarm/api/hub/whales/tick` twice, so that the store is full before a member comes.
- Whale watch knows subnets only: bought, sold, moved between subnets. TAO sent from wallet to wallet is gone from the
  lists, the alerts and the numbers, and with it `whaleSeed.json` and its script.
- The chain's own account that holds root stakers' subnet tokens until they claim them (Bittensor's docs call it the beta
  escrow) reads "Root stakers", with its share of all tokens, and has no color: it is neither good nor bad.
- The front page: TAO's sign in chrome with the subnets in orbit (`lib/hub/charts/taoArt.ts`), and no line about
  CoinMarketCap in the AI crypto part; the credit is a small link in the page's last sentence.
- The bubbles' logos: an iPhone can say a picture is ready and still draw nothing. `bubbleDraw.ts` looks at what was drawn,
  tries again, and shows the coin's first letter until then, so a bubble is never blank.

## Dec 28, 2026: the hub opens with the screener, tabs at the foot of the phone

Jesus, Dec 28, 2026: "Subnet screener should be on top of the hub, people should be able to have that awesome comparison, etc."
/ "The charts on subnet screener should be candlesticks not base lines" / "On mobile I should have tabs segmented and more
easily accessed" / "Sources and methods on the bottom is just huge bloat" / "Tier list leave on free version it's just bloat on
paid" / "You can have a fun corner or something" / the crypto bubbles "near the bottom".

- Page order (`lib/hub/hubParts.ts`, the one list the sidebar and the phones read): Subnets (screener, trending, heatmap, sum of
  prices, stake flow, shorts, largest, emission, deregistration), TAO (chart, supply, staking, DCA), Market (Attention Cycle,
  crypto bubbles, US macro, exchanges). A phone shows one part at a time (`html[data-seg]`), switched in the top bar, that part's
  panels as a row of links under it. Every old anchor still lands (HashLanding).
- The bar at the foot of the screen under 1,024 px (`_member/TabBar.tsx`, `tabbar.css`): Price, Burns, Gamma, Subnets for a
  visitor; Hub, Subnets, Terminal, Whales for a member; More holds the rest, the fun corner (tier list, quiz) and signing out.
  Plain links and a native popover, no script. The quiz has no bar.
- The screener: two subnets side by side on top (`CompareBar.tsx`, a link to their comparison page), Last 7 days as 14 candles
  of 12 hours from the subnet pages' own readings (`subnetCandles.ts` weekShape, 56 characters a row), and an open row shows the
  subnet page's own chart, asked for when it opens.
- Sources and methods is gone with every list of definitions (`lib/hub/definitions.ts`). What a panel needs said is under its
  (i).
- The Terminal and whale watch ask for their numbers from a script in the page (`_member/DeskFirst.tsx`), before their code has
  loaded: once in Chromium and in WebKit, where a preload link asked twice. An old answer is asked for again after 15 seconds.
  A chart's room is kept while its prices are read (the Terminal moved by 0.23 on a phone, now 0).
- TAO's six ranges read 24H to 1Y on screens under 425 px: their long names made the free price page 389 px wide on a 360 px
  phone.
- Checked: 68 page and width pairs from 320 to 820 px, guest and member; real taps at 360 and 440 px and clicks at 1,440; the
  hub, the Terminal and the price page in WebKit.

## Dec 28, 2026: engy's biggest whale has a name

Jesus, Dec 28, 2026: "Number one engy whale that's locked is algod (striker) he is working with the subnet so u can label that".

- `lib/hub/whaleNames.ts` KNOWN: "Algod (Striker)", `works: 53`. The subnet's own page, the ten biggest, whale watch and the
  Discord alerts read the name from there, with "Works with engy" beside it (the subnet's name as it is that day).
- He stays a whale: his tokens are not in "Team tokens locked" or the team's unlock schedule, so the score is as it was.

## Dec 28, 2026: a member's own names for wallets, and a tap on a move

Jesus, Dec 28, 2026: "Add the ability to label a whale wallet" / "On whale moves if I click on an address it should show me
holdings quickly / If I click on the subnet it should show me the subnet quickly".

- Labels (`_member/labels.ts`, `LabelForm.tsx`; the rules in `lib/hub/whales.ts` labelsIn, withLabel, calledAs): up to 24
  characters, kept in the member's own browser like the wallets they follow, never sent to the site. The name comes first
  wherever the wallet is named: whale watch, the Terminal, the live trades, the ten biggest, a subnet's own page. Whale watch's
  search finds it.
- A move is two buttons (`whales/_components/Moves.tsx`): the subnet's opens the subnet, the rest of the row the wallet. Every
  wallet with a move has its holdings in the page's answer (`WhaleView.movers`, 85 wallets, 2 KB of it packed), so they are there
  at once.
- The subnet's window (`SubnetCard.tsx`): price, market cap, volume, inflows and score from the same answer (`NetRow`), then its
  candles and its ten biggest wallets, both asked for as the finger goes down. The live trades and the team moves open it too.
  From a wallet's holdings the ten biggest open with that wallet lit up, as before.
- The two members' answers are made from one reading of the chain when both are due (`sources-desk.ts` once). Their name in the
  store went up to `desk2:`, so no old answer without `movers` is handed to the new page.

**Dec 28, 2026, Trending and new subnets: a screen of their own (joinswarm.ai/trending, members).** Jesus: "You know how pump fun has a new pairs screen? Or like a trending tab? We definitely need one of those / I say trending is based on market moves above 5% in an hour in TAO & new pairs is like new subnets registered so people can quickly see them". Two lists side by side, one at a time on a phone: what is over 5% up or down in the hour up to now (newest move on top, the change live), what did so earlier in the day (the biggest change it reached), and the newest subnets (last registered on top, "Not trading yet" until they open). A row: 24 candles of an hour, price, market cap, volume, score; a tap opens the quick look. The rule is the hub panel's (`trending.ts`), told from the same readings (`trendReadings`), then carried on by the browser from the live prices; always in TAO, whatever the prices are shown in. A subnet the chain names and the page has never heard of is new (`justIn`); one that is known and not trading (SN109) is not. The members' phone bar: Hub, Trending, Terminal, Whales, More; "All subnets" went into More. Same desk route and store as the terminal and whale watch, and the half hour tick makes it again.

**Dec 28, 2026, the Terminal learns from other trading screens.** Jesus: "Take inspiration from pump fun, other terminals like FOMO for the custom terminal". Ideas taken, never the design:
- Radar, a ready screen of three columns: New subnets, Trending, Activity. The first two are joinswarm.ai/trending's own lists (`trending/_components/TrendLists.tsx`), asked for only when a screen has such a tile (`useDesk(null)` asks nothing), so the Terminal's stored answer kept its shape.
- Activity (`Feed.tsx`, `lib/hub/activity.ts`): trades of $1,000 or more as their block arrives (an order split into many within 2 minutes is one line), moves over 5% in an hour, the day's whale moves and subnets registered in the past week, the newest on top. Following: only the subnets and wallets the member follows, and any trade of a followed wallet, however small.
- The strip over every screen (`Strip.tsx`): TAO and the subnets the member follows, price and the day's change. Until they follow one, the six biggest. The star is in a subnet's window (`NetStar`), the list behind the plus. In the browser only (`swarm-subnets`, `_member/kept.ts`).
- Biggest wallets, a tile that goes to the subnet tapped, as the chart does. The Trader screen starts with it and Trending beside the live trades; screens a member had changed stay as they were.
- Filters by market cap, volume and score on Watchlist, Trending and Movers (`cut` in the layout; `keeps`), with the count left and a way back to all.
- Live trades and Whale moves can follow the subnet tapped (`go`).
- A tile that breaks says so and leaves the rest alone (`Safe.tsx`).
- Left out: buys and sells from the site, and whales ranked by profit: nobody knows what they paid.

**Dec 28, 2026, the Portfolio, the first thing a member sees (joinswarm.ai/portfolio).** Jesus: "We should have a portfolio tab to track your wallet performance. U can make it the first thing people see on swarm / With alerts on if things have happened to their bags, major moves".
- What a wallet holds and held is read by the member's own browser from Bittensor's public nodes: now from the light one, the past from the archive (`portfolio/_components/past.ts`). The addresses (up to 5), the coins typed in by hand, the news seen and the past readings stay in the browser (`swarm-bags*`); no route of ours takes them (tests/hub-bags.test.mjs).
- The past is read at as few moments as it takes (`lib/hub/bags.ts` nextReads): a wallet that signed nothing and holds the same did not trade in between; a trade is halved in on until it is known to one step of the chart. 3 at a time, 40 at most for a range, kept for the next visit. A real wallet with 90 days of history takes 10 to 13 seconds the first time and 0.2 after.
- Worth over time is what was held then at the price of then (our own candles). A gain is what the prices did to what was held. Tokens added, sent or earned from staking are never a gain; they have their own number. The percentage is time-weighted for the same reason.
- One line and not candles: the high and low of a sum of coins within a step are not known.
- Alerts (`newsOf`): over 5% in an hour, 10% or more in a day (5% for TAO), wallets that bought or sold over $100,000, a high risk of removal, for what is held only. Each has a key that stays the same, so a dot marks what is new since the last visit.
- The eye hides every amount of theirs, for a stream or a screenshot.
- joinswarm.ai itself opens it for a signed-in member who comes from outside (`proxy.ts`, Sec-Fetch-Site); Price on our own pages still opens the price page. Signing in from the front page, the hub's door and Gamma leads to it.
- The phone's bar holds five places at most now, Apple's own limit: Portfolio, Hub, Trending, Terminal, Whales. The rest of a member's pages is behind the button at the top right (`MoreButton`).

**Dec 28, 2026, the Portfolio's alerts as notifications.** The bell beside Alerts turns them on for one device.
- The site sends them itself: `lib/hub/webPush.ts` is the Web Push standards on Node's own cryptography (held to RFC 8291's example), no package and no paid service. The signing key is made once and kept in the store (`push:keys`).
- Kept for a device (`lib/hub/bagAlerts.ts`, `push:subs`): where its browser takes notifications and the numbers of the coins it wants them for. Never an address, an amount or who it is. Forgotten 30 days after the member last opened the Portfolio on it, at once when it is turned off or the browser says it is gone.
- Sent by the visit that runs twice an hour (`api/hub/whales/tick`), from the same `newsOf` as the page. One notification about everything new, each thing told once: again only when it has doubled or was gone for 12 hours (`freshNews`). The first run, and one after a long gap, only notes what is going on.
- An iPhone shows notifications only for a site on the Home Screen, so there the bell explains how. That is what the manifest and the worker in `public/brand/swarm/app` are for; the worker answers no request, so it can never show an old page.
- Subnets is before Tier list in the bar at the top (Jesus: "subnets should be before tier list section on the top section").

**Dec 28, 2026, the whole site as an app on a phone.** Jesus: "I need the site as a whole to be more mobile friendly / Look into other terminals in crypto, crypto apps and what they do". What the best ones share: one thing on a screen, big rows, the controls where a thumb is, windows that a finger pulls away. Nothing here changes a wide screen.
- The hub shows one panel at a time under 1,024 px: a chip is a screen, 1 to 2.6 phones long instead of 8 to 12. `lib/hub/hubParts.ts` marks the page (`data-seg`, `data-panel`) before the first paint, `hub/parts.css` hides the rest, and a panel without its rule fails the tests. Every old link still opens the panel it meant (`PANEL_OF`), Back goes to the panel before, and without JavaScript everything shows.
- A panel has no box on a phone: its name at 24 px, rows of 56 px with 32 px logos, nothing to read under 13 px but a chart's axis and a bubble.
- A member's page says its name in the bar, beside the mark, so it opens on its numbers and not on a title. The heading is still there for screen readers.
- Controls take one line: 24H, 7D, 30D where the words do not fit. The Terminal's own tools (dollars or TAO, Arrange, Add a tile) come after its tiles.
- A window has a grabber and closes when a finger pulls it down, or flicks it. The close button, Back and Escape still do.

**Dec 28, 2026, a wallet in the search, and one search on a page.** Jesus: "on that search bar I should be able to just paste a wallet and get its holding info as well not just subnets / I also see two search bars".
- The bar's search takes a subnet or a wallet, on the hub (`QuickFind.tsx`) and on every other Swarm page (`Finder.tsx`). An address opens whale watch's own window over the page (`_member/WalletLook.tsx`, loaded when a member opens a search): what the wallet is worth, its TAO, each subnet, and what changed in 24 hours, 7 and 30 days.
- The member's browser reads it from Bittensor's public nodes (`whales/_components/useLook.ts`): now in about a second, the three past days one or two later. The address is in no address, request or store of ours (tests/hub-wallet-look.test.mjs). Names come as one whole list (`api/hub/whales/names`, members only).
- Every wallet in a list of ten can be opened now, not only those whale watch follows; on Trending too.
- A visitor who pastes one is led to the members' door.
- One search on a page: the fields on the screener, All subnets and the scores are gone. The screener's own shows only while the search holds its table to something, with the button that ends it. Words from what a subnet does ("inference") still find it, in the bar's search now.

**Dec 28, 2026, the hours nobody read, and the clock that did not come.** Found while filming Trending: its list was empty on a day with eleven moves over 5%.
- The public nodes keep a block's prices for 256 blocks now, about 50 minutes; a week ago they had 93 in 100 of a day's. An hour that no server finished in that time was lost, with its moves. Each new reading is kept one by one as well now (`hub-bt-prices-block-v1`, two days, about six an hour), so the next server goes on from there (`sources-trend.ts`).
- Where a ten minute reading is missing all the same, the candles' own hours stand in (`fillGaps`, `trending.ts`), on the hub's panel and on the Trending page alike. An hour is enough to see a move, ten minutes only tell better when it began.
- The Terminal's 1H is counted from the same readings as Trending. It said New on every subnet when that hour was missing; New is now only for a subnet with nothing older either (`noChange`, `terminal.ts`), and what was not read stays empty.
- GitHub's clock for `api/hub/whales/tick` did not come once in its first eight hours, though the job runs well when asked for by hand. `lib/hub/clock.ts`: when the last turn was over 35 minutes ago, whoever has the site open asks for it, once for everyone (a key in the store), the live site only.

**Dec 28, 2026: Venice page (joinswarm.ai/venice).** Jesus: "we should have a venice AI tab joinswarm.ai/venice / breaking down its daily burns, revenue over the year, etc. / things people would want to see / similar art style to our burn for TAO". Free, as Burns and Gamma are.
- What is burned is read on Base, the chain VVV lives on: VVV is burned by sending it to the zero address, so the total is that address's balance less the 33,539,739.9 that went there on Mar 12, 2025, before the burns this page counts (mostly launch tokens nobody claimed). The count starts on Dec 8, 2025, the first monthly burn.
- Two kinds are told apart. Sales: one wallet buys $2, $5 or $10 of VVV for each new plan or $100 of credits and the pool burns it at once; its transaction count is the number of burns. The month's: another wallet burns what part of the month's revenue bought, once a month, so it has a flag and not a bar 20 times the others.
- Dollars are each day's VVV at that day's close (Hyperliquid's daily candles).
- Revenue is what Venice has said in public, four times in 2026, each with its source in the table and "As Venice says" on the panel. Nothing was found from before July 2026, and none is worked out from the burns: $5 can be a plan or $100 of credits.
- New VVV a year: the past steps as the chain made them (measured from totalSupply day by day), the next three as Venice announced them.
- The days up to the seed are committed (`lib/hub/veniceSeed.ts`, `scripts/build-venice-seed.mjs`: run it before a deploy, at least every two weeks, since the second node keeps logs for about 18 days). After it, a day is read once and kept. The page is saved every 6 hours; the open page asks a public Base node itself every few seconds, so live costs our server nothing (`useVenice.ts`).
- The art (`lib/hub/charts/veniceShader.ts`): the burns page's fire in Venice's red, standing on a dark lagoon that mirrors it. Each burn that comes in is a ring on the water and a flare over it. Same governor, one still frame under reduced motion, a glow without WebGL.
- Tabs: Venice after Gamma. On a phone the bar has its five places, so it is first under More. Under 1,200 px the tabs at the top lose their marks, or six would not fit.

## Dec 28, 2026: Venice page, tokenomics and the month

Jesus: "ppl should be able to see tokenomics on VVV over time, the expected inflation reductions for next year", and a
list, "This month in Venice".

- **VVV tokenomics** (`Tokenomics` in `venice/_components/Panels.tsx`, `tokenomics()` in `lib/hub/venice.ts`): one bar a
  month from February 2025 to December 2027, as emissions, inflation or supply. The past is the chain's: `EARLY` holds
  VVV made and burned as each month began before the count, read once from Base's archive, and the seed holds the rest.
  Every past rate in `MINT_STEPS` matches what was minted (14M a year until Aug 20, 2025, then 10M, 8M from Oct 23, 6M
  from Feb 11, 2026, and so on). Months ahead are outlines and have only the announced rate, over the VVV left today;
  nothing is guessed about the supply or the burns to come. The table under it has the four rates of now and 2027, with
  "After burns" at the pace of the last 30 days, and the panel's (i) says so.
- **Dec 2026 in Venice** (`SAID`): Venice's own numbers from the list, marked "As Venice says". To add a month, put a new
  entry at the front. The list's "1 million total VVV burnt" is the number of burns: the sales wallet passed one million
  of them on Dec 28 (999,047 as the day began), while the VVV burned since Dec 8, 2025 is about 502,000. The page shows
  that count itself, from the chain, as "Burns so far". The halving is the tokenomics panel.
- The three cuts moved out of "New VVV and burned". `axisSteps(max, least)` takes a smaller top for a percent axis.
- Also since the page went live: his explainer video at the foot, and `hub/_components/charts/useTip.ts`, shared by the
  Venice, Burns and Gamma bars, so a tapped bar's numbers stay on a phone until a tap elsewhere or a scroll.
- **AI tokens a day** (`Usage`, `AI_TOKENS`): Jesus sent Venice's chart of the tokens it serves ("tokens per day"). The
  picture has no numbers on its bars, so each day's top was measured against the gridlines (0.2T is 29.4 pixels, so about
  0.01T a day). Only the totals are used. A newer chart from Venice means reading it again; the page never adds a day.

## Dec 28, 2026: subnets at a glance

Jesus: "a more condensed version of the subnet pages so ppl can quickly glance and go to the underlying resources for each
subnet", with ideas from other Bittensor tools as inspiration, never their design.

- **The list on /subnets** (`subnets/_components/Glance.tsx`, in place of SubnetGrid): one tight row for each subnet, two
  lines on a phone and sortable columns from 1,200 px. Its website, code, X and Discord are four icons, always in the same
  place. The row is one link and the icons lie over it.
- **Links**: website, code and Discord are what the owner wrote on the chain (`bittensorIdentity.ts`; Discord only when it
  is an invitation or a channel, since many write a person's name there). X accounts are in `subnetX.ts`, matched by hand
  and tied to the block the project registered at, so an account goes when the number changes hands.
- **For members** (`getMemberOverview`, `glance.ts`): the score, a week of whales and inflows, the warnings (the score's
  own risks, the worst first) and lists to pick by: whales buying, TAO flowing in, quiet buying, emissions ahead, shipping
  code, watch out, starred. Each list says in one line what puts a subnet in it, and each row says its own number. A tap
  opens the subnet in the same window as Whale watch, with its links. The candle field is under the list for members, over
  it for visitors, whose page has none of this.
- **Last code** (`codeFeed.ts`, `sources-code.ts`): the newest change in each project's public feed. Only the half-hourly
  tick asks GitHub, twice a day a project, after its other work; pages read the store's copy. The tick's answer has `code`,
  the feeds that answered in that round (0: not due). When most fail it tries again two hours later and keeps what it had.

## Dec 28, 2026: drawing and indicators on the Terminal's charts

Jesus: "people should be able to draw indicators for their charts on the swarm terminal".

- **Indicators** (`lib/hub/chartTools.ts`, pure): EMA 9, 21 and 50, Bollinger Bands (20, 2), RSI (14, Wilder's) and MACD
  (12, 26, 9), each with its usual settings and no settings screen. The first four lie over the candles, RSI and MACD in
  panels of their own on the same dates. Which ones are on is part of the tile, so it is kept with the screen.
- **They start at the first candle.** `/api/hub/chart/[n]` now carries up to 60 closes from before each range
  (`closesBefore`), from the readings the page has already: no new entry and no new source. A subnet's 90 days is all the
  history there is, so its averages start inside that chart.
- **Drawing**: a trend line (it goes on to the right in a fainter tone), a price level with its price on the scale, and
  Fibonacci levels. The ends stick to the nearest candle, and to its open, high, low or close within 12 px. While Draw is on
  the finger belongs to the chart (`touch-action: none`); off, the chart scrolls and reads as before. Two taps work as well
  as a drag. Clear can be undone.
- **Kept in the browser only** (`swarm-lines`), by subnet and unit, as times and prices: the same line stands in every
  range, and on every chart of that subnet. At most 30 on one chart.
- **Colours**: what a member draws is white; the averages are orange, white and gray; green and red stay up and down.
- A second panel does not make the tile taller: a tile one row taller than its neighbour tears the grid open. The panels share the height instead, and a low tile
  keeps its candles at a readable size and scrolls.
- A test at a swipe no finger makes (8 moves at once) lost the tap after it: that was the browser's own guard after a
  flick, not the page.

## Dec 28, 2026: a team that went silent on X

Jesus: "if a project hasn't posted on their x in a while thats a red flag / inactivity should be colored in red and
factored into score".

- **The rule** (`lib/hub/xPosts.ts`, pure): under 14 days since the last post is green, 14 to 29 orange, 30 or more red, in
  words as well as in the bar. A subnet with no matched account, or none X names a post for, is "Not known": never red,
  and out of the count.
- **In the score** (`holdScore.ts`): a ninth part, "Last X post", 10 points: all of them within 14 days, none from 30 on.
  Revenue went from 30 to 25 and inflation from 15 to 10 to make room. On Dec 28's readings, before any X reading, that
  moved no score by more than 4 and one label (SN84, 36 to 40, Trade to In between).
- **As a warning** (`glance.ts`): "Quiet on X", second after Removal risk. It counts toward Watch out like the others.
- **Where**: a subnet's page, the scoreboard, comparing two, the list's warnings and its window. Members only. Nine columns
  need 1400 px, so the scoreboard turns to cards below that (it was 1300), three rows of three.
- **The source** (`sources-posts.ts`): X's own API, `GET /2/users/by` with `most_recent_tweet_id`, up to 100 accounts a
  request. The post's number holds its time, so no post is read. The key is `X_API_TOKEN` (an app's Bearer token) in
  Vercel; without it nothing is asked and nobody is called quiet.
- **It costs money** ($0.010 an account answered), so only the half-hourly tick asks, at most twice a day, and only about
  accounts whose answer could have changed: new ones, and those 14 days or more after their last known post, those every
  three days. A quiet reading older than a week proves nothing and turns to "Not known". Kept 45 days in the store.
- **What does not work**: the timeline readers that need no key gave empty lists for 76 of the 116 accounts and popular
  posts, not the newest, for others. Nothing from them is used.
- Any reply or repost made as a post counts as activity: the question is whether anybody is still there.
- Until the first reading there is no column, row or rule for it on any page: nothing that only says "Not known".

## Dec 28, 2026: live trades beside Trending

Jesus: "Live trades should be by the trending tab".

- They moved from Whale watch to joinswarm.ai/trending: Trending, Live trades, New subnets, side by side from 1280 px, the
  first two beside each other from 1024 px, and one at a time below that with a switch in the same order. Whale watch keeps
  the moves over $100,000 and the biggest wallets. The Terminal's Live trades tile stays.
- The page's answer carries the chain's codes for a trade (`TrendDeskPage`), from whale watch's reading; if that fails, the
  rest of the page stands. On a phone the chain is followed only while the trades are the ones shown.
- While the last blocks are on their way the list says so, not "No trade this size yet".

## Dec 29, 2026: every number with something to compare it to, and the hub in segments

From an audit of what other trading sites and dashboards show that ours did not (Jesus: "Build all of them"), then
"bittensor hub needs to be segmented I reckon".

- **One money everywhere**: every page starts in dollars, with one USD or TAO choice kept in the browser
  (`subnets/_components/unit.ts`, the hub's own store is gone). The hub measured a day in TAO and the subnet pages in
  dollars, so one said 19 up and the other 3. In dollars a change is the subnet's own times TAO's (`live.ts` `inDollars`);
  one whose TAO price then is not known stays in TAO and says "1M τ". Trending is still 5% in an hour in TAO, as Jesus set
  it, and its head says "Move τ". The Supply chart keeps a switch of its own, from TAO.
- **One name everywhere**: the subnet pages' names replace the chain's at the source ("Lium", not "lium.io").
- **What it does in two words** (`subnetTags.ts`): 137 of them, by hand, next to the name in every list. A number that
  registered after `TAGS_AT` has none until its words are looked at again. In the screener on phones of 390 to 421 px
  there is no room beside the candles, so none shows there.
- **Its day** (`marketDay.ts`): volume next to a normal day (the middle of its last 30, from 7 days on), what people
  bought and sold in 24 hours (the chain's own buys left out), and where the price stands between its 90-day low and high.
- **Low volume**: a Trending move with under $25,000 traded in a day says so in orange.
- **Whale moves**: one wallet's sells are one line, with how much of its bag went: "Sold everything" when no subnet token
  is left, "Sold all" of this one, "Sold 72%".
- **Up and down past day** at the top of the Subnets list, counted once for every page (`subnetView.ts` `upDown`).
- **Every label opens its meaning** (`Term.tsx`, the browser's own popover); the "What these mean" lists are gone.
- **A red score is a serious risk** and the list names it: "Removal risk" or "Thin market" (a pool under 1,000 TAO).
- **Burns by day** on phones writes every other bar's number, so none overlap.
- **The hub in segments**: Subnets, TAO and Market in a switch beside the title, their panels in a row of tabs under it,
  one panel at a time on every screen (`hubParts.ts`, `parts.css`). It was so on phones; on a computer it was one page of
  11,200 px. The sidebar's list of panels said the same as the tabs, so it left, and Hub joined the members' pages there.

## Dec 29, 2026: One look, a real footer

Jesus: "Do research in depth and find design upgrades for the site and implement them. More professionally and premium."
Built from what the pages already had: the price and subnet pages' look, carried to the pages that were still in the old one.

- **One kit.** Burns, Gamma and Venice (`.kit` on the page's box, `_member/site.css`) now have the same flat #1C1C1E cards,
  800 display titles (28, 20 on phones), corners (24, 16 on phones), greys and white pill switches as Price and Subnets.
  Their fire, art and chart colors are untouched. The rules are in the new file, so the hub's own panels do not move.
- **The foot.** `_member/SiteFoot.tsx` on every page but the hub and the Terminal: logo, YouTube and X, every page by name,
  Terms, Privacy, Refund policy and Contact, then the disclaimer and the page's sources. A member does not see Join Swarm in it.
  Its classes are `.ftr`: `.sf` is the stake flow's on a subnet's page.
- **Inside Swarm** stands under Burns, Gamma and Venice too (`shows.ts`, `short`: four tiles), where there was only a price.
  From 900 px up the price and "Already a member?" are on the left and the button is on the right.
- **Quieter bar.** The marks beside the page names are grey until hovered or open. Every button in the bar and the gold one
  is a pill; the hero's "Live, Block" pill is in the body font, not wide capitals.
- **Price page, phones.** The biggest subnets' logos stand on the card's edge and the market cap under the name (a
  `:first-child` rule used to win over the phone's padding).
- **24 hours right after a deploy.** The seed ends before the deploy and the archive hands over the hours a few at a time, so
  "24 hours" was empty and /subnets said "0 up 0 down". `getCandleBook` now adds the screener's own 1H, 4H and 1D readings
  (`withReadings`), and with no day at all the picture opens on the first span it has.
- Left alone on purpose: /join (its words), the hub, the Terminal, the tier list and the quiz (the foot and buttons only).

## Dec 29, 2026: Trending's numbers in columns

Jesus, of Trending on his phone: "The numbers seem to be a little all over the place / They need to be more organized".
A row's market cap, volume and score ran on after each other, so each stood somewhere else in every row and one row broke
onto a third line. On /trending (`.trp .tr-in`) they now stand in the same three columns in every row, the label over
the number, the score under the price. "Low volume", "18x normal" and "Thin market" are said in the label's line. The
Terminal's tile shows the same rows on one line, as before.

## Dec 29, 2026: the Terminal on one screen

Asked for: "ways to optimize the site so people can get the information they need on one screen for the terminal". Before, a
laptop of 1440x900 showed two of the five tiles (page of 1,574 px) and a phone needed six screens of scrolling (5,775 px).

- **A computer (1024 px and up): the tiles fill the window.** A start is always ten rows (`FIT`) with no hole, and the rows
  share what the window leaves (`grid-auto-rows: minmax(44px, 1fr)` on a grid as tall as the window less the bar and the one
  row of controls). Each tile scrolls inside itself. A member's own screen of more than ten rows scrolls as a page again.
  The members' tabs moved into the bar (`GammaBarTop` takes `tabs`), the page title is for screen readers only.
- **Trader** has six tiles: watchlist, chart, numbers, wallets, trending, live trades. Tap a subnet in the watchlist and the
  chart, the numbers and the wallets go to it, without the page moving.
- **Any tile over the whole window**: the arrows in its corner, Escape gives it back. The watchlist then shows every number.
  Removing a tile is in its own window (the choices button) and under Arrange.
- **A phone and a small tablet: one tile at a time**, with a row of tabs that stays under the bar (`TABS`, one word each). A
  tapped subnet opens its chart. Each screen remembers its tab while the page is open; nothing of it is kept.
- **Kept screens** (`swarm-terminal`): one that still has the old start's tiles at the old sizes becomes the new start, with
  its subnet, range, indicators and sorting (`renewed`). One a member arranged is left as it was.
- Rows are 36 px only where there is a mouse (`hover: hover` and `pointer: fine`); a finger keeps 44.
- **1H went blank for ten minutes** whenever one of the hour's seven readings had not come through. The reading next to it
  stands in (`changeOf`), so the change is over 50 to 70 minutes for that while. Two missing in a row: nothing is said. The
  Trending page counts with the same function.

## Dec 29, 2026: the Terminal said things twice, and was slower than it had to be

Jesus: "Work on the terminal design upgrade, any fixes any redundant info, fast sleek".

- **Fast.** The page's first script asks for everything its open screen reads at once: its numbers, Trending, the chart, the
  wallets (`lib/hub/deskAsk.ts`; the Terminal keeps the list for the next visit in `swarm-terminal-next`, and only three shapes
  of address are asked for). Before, the chart and Trending waited for the numbers. The last answer is kept in the browser for
  half an hour (`swarm-desk-*`) and stands there until the new one comes, on Whale watch, Trending and Portfolio too. `DESK`
  is the version of both the server's and the browser's copy. Measured on a computer slowed four times with answers that take
  0.6 s: everything there after 1.5 s, before 2.5 s; opened again, first numbers after 1.0 s, before 1.4 s. A subnet's chart is asked
  for as the finger goes down. The watchlist starts with 60 rows. While the numbers are on their way the member's own tiles
  stand there empty, so nothing moves.
- **Said once.** The numbers tile leaves out the price when a chart of the same subnet is on the screen. Ranges are 24H, 7D,
  30D, 90D. How to read this is a window; under the tiles there is one line, inside the window's height, so a computer's page
  does not scroll. The link to the hub there is gone (it is in the bar). On a phone a tile's window has no place in it, Arrange does that.
- **In columns.** Trending's market cap, volume and score, and the wallets' amounts, whose bars were each a different length.
- **Quiet.** With a mouse a tile's two buttons show when it is pointed at or holds the keyboard.
- **A phone:** the five screens are a menu beside the prices, so the tiles start about 50 px higher.

## Dec 29, 2026: the Terminal, lighter and steadier

Jesus: "Can u optimize terminal to make it less laggy and update more consistently".

- **Subnet prices come with each block.** They were 34 to 55 s old and moved after 10 to 25 s, some blocks never: our endpoint
  reads the newest finalized block and is handed out through a copy. The Terminal and Trending now ask the chain for every
  price on the line the trades already come over (`tapeStore.ts`, `chainPart` in `live.ts`): about a second after the block,
  together with its trades. A screen without trades asks for the prices only, some 3 KB a block (the events are 35 to 50).
  The endpoint stands in whenever that line is down; whichever block is newer counts.
- **TAO's price** was 5 to 15 s old: every second ask got the same copy again. The page now asks 8 s after something new and
  1.2 s after the same again (`nextPollIn`), so it is 1 to 4 s old, every 10 to 12 s, for no more work on the server. The Hub
  and the subnet pages ask the same way.
- **A dead line is noticed.** No block for 40 s, or the network back after it was gone: a new line at once. Before, it stayed
  silent until the page was opened again. How long ago a trade was counts from the newest block, so it does not stand still
  when nobody trades. Away for longer than 30 blocks, the list of trades begins again, with no hole in it.
- **Drawn again only for its own numbers.** A tile's functions stay the same ones (`useSteady`), a tile nothing was changed in
  stays the same object (`settled`), a row of the watchlist is drawn alone (`WatchRow`), and a reader of TAO's price is not
  woken by the other coins (`useLiveTao`).
- **A price lights up when the number you see moved**, once. Before, every row lit up whenever TAO's dollar price did, and again
  when a list was sorted.
- **The chart:** pointing at a candle dims them all at once and draws the one on top (`CandleView.tsx`, for every chart of the
  site). A tile that takes the whole screen does it at once and fills with every number a moment later.
- Measured against the version before it, in turns on the same computer slowed four times. Left alone: a computer 108 to 51 ms
  of work a second, a phone 50 to 7. A tap on a subnet answers after 104 ms, before 168. The watchlist over the whole screen
  184, before 600, and back 448, before 616. Sorting on a phone takes 380 ms of work, before 650 to 1,070. Pointing along the
  chart a fifth less.
- **Volume and inflow could go blank for every subnet for half an hour.** They are read with the prices and get 4 s after them;
  a read they were too slow for was kept as it was. The flows of the last good read now stand in for up to three hours, with
  their own blocks (`keepFlows`; the store has a copy for a server that just woke up, `bt-flows`), and the log says so. A window
  the pool check hid stays hidden.
- **The line over the chart** lost its end on a laptop ("Closed" was cut off at 1280 and 1440). It is smaller there, and what
  still has no room is left out whole, what the candle opened at first.
- **Live trades out of order.** The trades from before the page opened were timed from the moment our server asked, so an older
  one could say "Now" under a newer one that said "12s". Each block's own time comes with its events now (`timeIn` in
  `tape.ts`), and an answer is handed out for 6 s, not 12, so no block falls between it and the first one the page hears.

## Dec 29, 2026: Trending is one list, and a watchlist is what you star

Jesus: "Trending over 5% an hour nothing yet is a waste of text / Should just be trending" and "Watchlist is also full to the
brim but it's a watchlist I'm supposed to star things to add to my watchlist".

- Trending (its page and the Terminal's tile): one list, the newest move on top, no headings in it and no line for an empty
  hour. A move that goes on shows the past hour's change, one that is over the biggest it reached (`moving`,
  lib/hub/trendPage.ts). The rule itself is as it was: over 5% in an hour, in TAO.
- Watchlist: only the subnets the member starred, the same stars as the row on top, the Hub's "Starred" and Activity's
  "Starred". Stars are in every row of a list, beside the name over the price chart, in a subnet's window, and in "Add
  subnets" (every subnet with its star, and a search). With none starred it says so in one line, and a phone opens on the
  chart instead.
- A list can still be told to have every subnet (its sliders, "All subnets"): the Long term screen's is, by score. Subnets
  once picked for a single list became stars (`ownToStars`, terminal/_components/store.ts).

## Dec 29, 2026: the Terminal's Portfolio, and one subnet's own trades

Jesus: "My own should be portfolio / And the coins at the top Tao, chutes, ridge is kinda odd to have there when the other tabs
exist" and "Instead of whale wallets being on terminal that should be a recent trades tab for the subnet that's loaded / I
should be able to go to a "holders" tab on the left side if I want to switch to it instead of that rating".

- **Portfolio** is the fifth screen, where "My own" was: what it is all worth over time with the coins under it, the chart and
  the rating of the coin tapped (the most valuable one to begin with), and the alerts. It is the Portfolio page's own code and
  its own wallets: `useBags` has the sums, `WorthNow` the total, the line and the ranges, `Alerts` the list. The wallets are
  read once for the page however many tiles show them (`follow` in portfolio/_components/past.ts). With nothing in it yet
  there is one card, "Add your wallet". Tiles a member had on "My own" stand under it (`parseSaved`), and a wallet once typed
  into a tile joined the portfolio's (`ownToBags`).
- **The row of coins is gone.** On a phone the currency stands where it was, beside the menu of screens. TAO's chart is the
  first in the list under the chart's name.
- **Trades of the loaded subnet** stand under the chart (`NetTrades.tsx`): bought against sold, then each trade with its wallet,
  which a tap opens; the title bar has the smallest trade shown. The live tape starts six minutes back and most subnets trade a
  few times an hour, so our server keeps the past day by subnet (`sources-trades.ts`, `tradeBook.ts`): each block is read once
  from the archive node for all members, 100 at a time in some four seconds, the newest first, by one server at once, and the
  last 100 trades of each subnet go to the store. The hours before are read after an answer has gone out and with the
  half-hour's work. An answer goes back only as far as no block is missing, and the page says how far that is. What comes
  after, the browser hears from the chain itself.
- **Rating or Holders** on the rating tile: in its title bar beside a chart of the same subnet, over its numbers elsewhere.
- A Trader screen nobody arranged gets all of this by itself; an arranged one keeps its tiles ("Start this screen over" in "Add
  a tile" brings the new one).

## Dec 29, 2026: the teams' own X posts in the Terminal

Jesus: "what would it take to get a consistent news feed of x news onto the terminal?" and "leave replies out".

- **The News tile**: what the subnets' teams post on X, the newest on top, of every subnet, of the watchlist, or of the one on
  the chart (the menu in its title bar). Under a post its subnet and that one's day; a tap loads its chart. It stands under the
  watchlist on the Trader screen and is the fourth column of the Radar. A kept screen nobody arranged gets it once
  (`withNews`); an arranged one gets it from "Add a tile".
- **Nothing of it is there without the key** (`newsOn`): X_API_TOKEN in Vercel, the one "Quiet on X" uses, then a redeploy.
- **What X is asked** (`lib/hub/news.ts`, `sources-news.ts`): its search, for the 116 accounts in some six questions, with
  replies and reposts left out in the question. X charges half a cent for each post it hands out and nothing for an answer
  without one, so each question starts where the last one ended. At most once in three minutes, while a member has the tile
  open, and with the half-hour's work otherwise. **It stops at 5,000 posts in a calendar month, 25 dollars** (`MONTH_MOST`),
  and starts again on the 1st. The first time it reads six days.
- **What is kept**: a week of posts, and a quiet team's last three for a month. A post deleted on X comes down: each is looked
  for twice a day through X's own page for sites that show posts, which is free. When that page finds nothing at all, nothing
  comes down.
- **How a post is shown** follows X's rules for it: whose it is with a link, its words unchanged, and the way to it on X. No
  pictures and no X script, and the accounts' pictures come through our own image address, so X learns nothing about a member.
- The accounts' names and pictures come with the answer "Quiet on X" pays for, once a month. A team the news saw posting is not
  asked about there any more.
- **A bug it brought to light**, in `useDesk.ts` too: a page that was busy drawing could take a new answer for the one it
  already had, and showed the old numbers until the next one, ten minutes later.

## Dec 29, 2026: starred wallets, on Whale watch and on the Terminal's watchlist

Jesus: "for whale watch we should be able to star wallets we want to track" and "whale watch stars should be able to be put
onto the watchlist on terminal". There was a star before, in the list of the biggest wallets only, under the word Following.

- **A star on every row**, of the moves too. A wallet that is in no list: its whole address in the search of the biggest
  wallets, or in the site's search.
- **All wallets or Starred**, at the top of Whale watch. Starred has every starred wallet with what it is worth and what that
  changed by, and under it everything that changed from $1,000 up (`shiftsOf`), not from $100,000. Those lines say "New in this
  wallet" and "30% less", never bought or sold: tokens that came from another wallet are in them.
- **The Terminal's watchlist has two sides**, Subnets and Wallets (`TileState.tab`), with the same stars. "Add wallets" lists
  the biggest with their stars and takes any address.
- **Where a starred wallet's numbers come from** (`starred.ts`): the page's own list when that knows the wallet's whole past
  (`pastKnown`). A past day keeps every holding only of a wallet worth 2,000 TAO or more that day, so 146 of the 243 listed ones
  (Dec 29) can't have their changes told from it: those, and wallets in no list, are read from the chain by the member's own
  browser, one after the other, again every ten minutes. The wallet window does the same now; it showed some small holdings as
  new that had been there all along. Nobody else learns which wallets are watched.

## Dec 29, 2026: the chart goes back to a subnet's first day

Jesus: "I should be able to move around the chart to different timelines, we should have up to the yearly or when hte subnet was
created in data" and "fib is useless".

- **Dragging** (`useRoam.ts`, the Terminal's charts only): a mouse or a finger moves the chart through time, the wheel or two
  fingers zoom, a tap or a held finger reads a candle, up and down still scrolls the page. Zooming far enough goes on with longer
  candles and comes back to shorter ones (`pastChart.ts` `zoomed`). "Now" brings it back, a range's button too. The averages are
  worked out over the whole row, and what somebody drew keeps its times, so both move with the candles.
- **1Y and All** for subnets: 3 day candles, and weekly ones since the first day once a subnet is older than 380 days. TAO had
  both already.
- **Where the past comes from**: files that never change (`public/swarm/past/<version>/`, about 10 KB a subnet), made by
  `scripts/build-past-seed.mjs` from the archive node, and asked for by the browser a moment after a chart is on the screen. The
  chart's own answer brings the readings since (`since`), so the two join without a gap. Subnet tokens began trading on Feb 13,
  2025, and a subnet's file starts at its own first day: what stood in its slot before is another project's.
  The chain's own opening block can't be used for the 61 oldest: on Mar 28, 2025 (block 5,228,683) it was written for every
  subnet there was at once, and they had traded since February.
- **How far each length of candle goes** depends on how close the readings are: every hour lately, further apart before.
  `solid` ends the short candles where they stop being whole. The script can be run again at any time to add readings: it goes
  on where it stopped, at the archive's own pace (about 6 blocks a minute), and `--write` makes new files.
- **Fib is out** of the drawing tools. Levels somebody drew are dropped quietly.

## Dec 29, 2026: Crypto

Jesus: "for people that aren't interested in bittensor we should have a more general momentum indicator for looking at normal
cryptos and also risk on/ risk off whether you should hold or trade them", "in a different section of it". A members' page of
its own, joinswarm.ai/crypto, not one more panel in the hub.

- **The market**: one word (Risk on, Mixed, Risk off) from six signs, each on, half on or off, with Bitcoin's candles beside it
  and under them what each day of the past year was. Three days' average, and half a sign more to leave a mood than to enter
  it: 15 turns in a year instead of 31.
- **Momentum**: six checks of a coin's own price (its 20, 50 and 200-day averages, the past 7, 30 and 90 days).
- **Trade or hold**: out of 100 like the subnets' score and on the same scale (60 and over, under 40): market cap 25, daily
  swings 25, distance from the 1-year high 20, 200-day average 20, coins already out 10. Down 60% or more is never a hold.
- **Tried first on the daily closes of 52 coins on Hyperliquid, about 2021 to Dec 29, 2026** (only coins that still trade, so
  the dead ones are missing and every number is kinder than it was):
  - Risk on does not tell the next month. With five of the signs on, the median altcoin's next 30 days were -11.6% since 2021,
    -14.1% since 2023 and -18.4% since 2025. So the page says what the market does now, nowhere what it will do.
  - 180 days on, next to the median coin of the day: the majors +13.7%, coins within 40% of their year's high +7.3%, calm coins
    +3.6%, wild ones -4.9%. The score's readings come from here.
  - Coins the score calls a hold did 5.5% better than the rest over 90 days and 9.5% over 180; the ones it calls a trade 1.4%
    and 4.0% worse; in both halves of the time.
  - Owning a coin only while it stood over its 50-day average beat holding it for 43 of 49 coins (median worst fall 69%, not
    93%). The six checks did for 42 of 49. No number of these is on the page: past prices of the survivors are no promise.
- **Where it comes from** (`sources-coins.ts`): Hyperliquid's daily candles, one entry a coin and day, kept for good. All of
  them at once are about 1,170 of the 1,200 weight a minute allows, so after a refusal it waits for the next minute and the
  page shows once 30 coins are there. How many coins are out: CoinMarketCap's list, four times a day at most, with the server's
  key; `coinSupplySeed.json` stands in without it (read by hand on Dec 29, 2026; Worldcoin and Render are missing, their
  numbers could not be checked).
- A coin's window reads its own candles (`/swarm/api/hub/coin/BTC`), and shows the page's own days when Hyperliquid is busy.

## Dec 29, 2026: Crypto's score without size and swings

Jesus: "u shouldnt take points off for marketcap or daily swings". Both are out of the score, not only counted less.

- Trade or hold is now three readings: distance from the 1-year high 50, 200-day average 30, coins already out 20. The first two
  have wider scales than before (none at 80% down, full within 10%; 40% either side of the average), so a verdict turns less often.
- Tried on the same 52 coins and days, without the coins already out (nobody has that by day): coins it calls a hold did 7.0%
  better than the median over the next 180 days, where the five readings did 10.8%; 4.1% and 5.8% over 90. In 2021 to 2023 the
  180 days show nothing. The verdict turns 3.7 times a year a coin, before 2.9.
- Today Bitcoin, Ethereum and BNB go from hold to in between (about 45: half off their highs and under their averages), Venice
  becomes a hold beside Tron and Algorand, and Pepe stands at the line.
- The market cap is still in a coin's window and orders the list; it says nothing about the score.
- `DESK` is 5: a kept answer with five parts must not be read as three.

## Dec 29, 2026: Inflation in Crypto's score

Jesus said yes to inflation, and added "measures to combat inflation". Trade or hold is now half the price and half the supply:
distance from the 1-year high 35, 200-day average 15, inflation a year 25, what the coin does against it 15, coins already
out 10. Size and daily swings still count for nothing.

- **Inflation a year**: how many more coins are out than a year ago, so new coins and unlocks count and burns come off. Full
  points at 2% or less, none from 15%. `coinYearSeed.json` holds 13 days of the past year from CoinMarketCap's own snapshot
  pages (coinmarketcap.com/historical/20251228/ and on); the number out today comes from its list as before. The days move
  on by themselves: at the end of January the reading of Jan 25, 2026 is the year ago. **Add a snapshot a month** (the last
  Sunday); without new ones it reads from the last ones it has, over a shorter time, and says nothing under 85 days.
- Left out because the count stood still or was made anew: Ethereum before Sep 27, 2026 (the same number for nine months), Hype
  before Mar 29 (counted anew in January and February), Monero before Jun 28, Pepe before Jan 25 (its burn addresses taken off).
  Dogecoin's count jumped by 9% back and forth, so it is what the coin makes: 10,000 a block, 5.256 billion a year. Render's
  stood still for ten months and then rose 7% at once: 4.6 million a year instead (492,132 made and 105,025 burned in July
  2026). Injective's never moves although new coins are made: not known, and out of its score's count.
- **Tried on past prices** (52 coins, every 15 days from 2021 on, against the day's median coin, with the inflation of the year
  before): 180 days later coins that grew 2% or less stood 7.9% better, 2% to 6% 0.3%, 6% to 15% 2.9%, over 15% 9.0% worse.
  Most of it is from 2024 on (9.3% and -12.2%); in 2021 to 2023 2.9% and -3.4%. With inflation in, holds did 8.8% to 9.7%
  better and trades 3.1% to 3.3% worse, by weight, where the price alone gave 7.4% and -1.8%. What a coin does against
  inflation has no history to try: it is a rule, not a finding, and no number of these is on the page.
- **Against inflation** (`coinRules.ts`): four things, each with a few words in the coin's window. A supply cap; fewer new
  coins (a schedule, or a cut in the past two years); burns of 0.1% a year or more; buybacks by the project out of what it
  earns. Two or more is full points. What is close but does not count is said and not ticked (Ethereum burns 0.02% a year).
  Companies that buy a coin or their own shares are not the project. Read on Dec 29, 2026, look it over once a quarter.
- Uniswap, Render, Hype, Pump, Injective and Venice buy and burn in one go: both are ticked for all six. Render's and Aptos's caps
  are votes that no code holds to; Uniswap, Arbitrum, Ondo, Ethena and Fetch can still make more. Aave's buybacks stopped on
  Apr 19, 2026, Shiba's burn stands still since Aug 2025, Zcash's fees come back to miners from 2031, Ethena's buybacks wait
  for USDe at $7.5 billion, Solana's 30% cut is voted and not switched on (Dec 17, 2026). Look at those first.
- Sources (most read as search summaries, the code repositories themselves read directly):
  BTC theblock.co "Bitcoin mined supply hits 20 million"; ETH ethereum.org/ethereum-vs-bitcoin, cryptoslate.com
  eth-fee-burns-cover-just-2-of-new-coins; XRP fortune.com Mar 12, 2026 (Ripple's buyback is of shares); BNB bnbchain.org
  35th-bnb-burn, blockonomi.com 37th burn; SOL solana.com/upgrades/faster-sol-disinflation, solana.com/docs/core/fees; TRX
  developers.tron.network tron-economic-model, cryptoslate.com trons-stablecoin-growth; DOGE 247wallst.com Dec 23, 2026; HYPE
  hyperliquid.gitbook.io fees and staking; ADA docs.cardano.org monetary-policy; LINK chain.link chainlink-reserve; ZEC
  decrypt.co NU7, zip-0235; XMR getmonero.org tail-emission; XLM developers.stellar.org lumens, blockworks.com Q3 2026
  report; BCH and LTC coinpaper.com, litecoin.com; SUI docs.sui.io tokenomics-overview, sui.io/buybacks; AVAX docs.avax.network
  helicon-upgrade and ACP-285, blockworks.com Q3 2026 report; HBAR hedera.com treasury-management-report; TAO
  bittensor.com/docs emissions, bsc.news; SHIB docs.shib.io burns; UNI github.com/Uniswap/governance, defiburn.com; NEAR
  nearcore CHANGELOG, theblock.co Nov 3, 2026; AAVE governance.aave.com arfc-pause-aave-buybacks; DOT polkadot-fellows/runtimes
  CHANGELOG, forum.polkadot.network 17436; PEPE blockworks.com filing; ONDO ondo-finance.gitbook.io; ICP dfinity/ic NNS
  governance CHANGELOG (proposal 141441); ENA ethena-labs ENA.sol, tokenpost.com; WLD worldcoin-token WLD.sol; RENDER
  rendernetwork/RNPs 001, 019, 025; ATOM crypto.news and coinalertnews.com (proposal 1063, Dec 11, 2026); ARB
  L2ArbitrumToken.sol; ALGO algorand.co staking-rewards-faq; FIL docs.filecoin.io crypto-economics, FIP-0118; APT AIP-140 and
  mainnet-proposals, cryptobriefing.com; INJ injective.com community buyback guide; FET mrnasdog.com; PUMP theblock.co Apr 28,
  2026; VVV this site's own Venice page and bankless.com; JUP docs.jup.ag tokenomics, crypto.news.
- `DESK` is 6: a kept answer without the new parts must not be read.

## Dec 29, 2026: Sorted lists follow the numbers on the screen

Jesus, with a picture of the Subnet screener sorted by 1H: "subnet screener isnt organized the 1h losses and gains are all over the place". The rows stood in the order of the last refresh (up to half an hour old) while the live prices moved the numbers in them. Now:

- The screener sorts by the numbers it shows (`ScreenerTable.tsx`), and Cap # goes with the live market caps (`live.ts` liveRanks). A subnet whose details are open keeps its place (`withHeld`), so nothing moves away from under the reader; the browser's scroll anchoring is off for the rows.
- All subnets: "Up most", "Down most" and the 7 and 30 day columns sort by the live change as well (`Glance.tsx`).

## Dec 29, 2026: A swap counts once

A swap from one subnet into another is written by the chain as a sale, a purchase and a third event that says both again (StakeSwapped). `tape.ts` counted all three, so Live trades, Recent trades and the totals made from them showed every swap twice. Checked on 60 blocks of that day: 25 of 25 such halves were already there as a plain sale or purchase of the same wallet and amount. The past day's trades are kept under a new name (`trades-2`), so no old double stays.

## Dec 29, 2026: Portfolio: true P/L, recent trades, entries and sells

Jesus: "i don't think the port is updating correctly with p/l it should also have recent trades w/ something to indicate entries and something to indicate sells on the chart". What was wrong: a wallet's past was read at a few moments once, a trade made while the page was open was never looked for, and between two readings the holdings were drawn in a straight line, as if a coin had been bought bit by bit. Now:

- `lib/hub/walletBook.ts` (pure): finds every trade to its block. An account's count of signed things and its free TAO change with every trade, so the gaps are cut up until each change stands between two neighbouring blocks; there everything the wallet held is read before and after. That gives the tokens and the TAO really paid. Swaps take the amount from the block's own events. The member's wallets count as one: what one sends the other is no trade. The newest 120 trades at most.
- `portfolio/_components/past.ts`: reads it in the member's own browser from Bittensor's archive node, the chosen range first, then further back (90 days, a year, the first day) for as long as a coin has no entry yet. Kept in the browser (`swarm-bags-book`): a later visit reads only what is new. The node's refusals are waited out and never taken for "nothing there". The wallet itself is asked for 200 bytes every 20 seconds, and everything is read again as soon as those change.
- P/L over a range is what the worth did apart from what came in or went out. Staking rewards and what a trade cost are in it. Where a stretch is not known, the prices alone count.
- Open P/L: against the average entry. Closed P/L: what the range's sales made. A coin held since before anything is known has no entry, and none is made up: its row shows the range's change and says so.
- Recent trades beside Holdings, on the page and in the Terminal's tile. A green triangle pointing up is an entry, a red one pointing down a sell, on the worth chart, in a subnet's window and on the Terminal's chart. Marks of a kind closer than 2.5% of the width are one.
- Prices for trades older than 90 days come from the Terminal's own older files (`prices.ts`).
- A wallet can hold a hundred crumbs: only what ever came to a hundredth of a TAO or a thousandth of the whole gets its own chart (`bags.ts` crumbsOf). Before, a wallet of more than 60 coins never got past "Reading the prices".
- A first visit is quicker: a block's hash is asked for once, the longest range is read first (it has the others in it), and a change between two far moments is closed in on at a few places at once. Measured on two busy public wallets from the same place: 30 days 58 s before, 37 to 41 s after; a week 31 s before, 21 to 23 s after. The bar only ever fills (`walletBook.ts` doneOf). What was read stays in the browser, so a later visit draws at once.

## Dec 29, 2026: Terminal: news first, the watchlist small

Jesus: "for terminal I'd much rather a news flow than watchlist tbh or make watchlist much smaller". The Trader screen starts with News where the watchlist was, and the watchlist is a small tile under it (three numbers).

- News works without the X key: Bittensor's own announcements (its #announce channel, the past 30 days), trades from $20,000, or from 50 TAO by a team or a wallet the member starred, and subnets registered in the past 7 days. All, Posts and Trades at the top; the list can follow the whole market or the watchlist. The teams' X posts join it as soon as the key is in.
- The big trades are one more field of the kept trades (`tradeBook.ts` mergeBig, `sources-trades.ts` bigTrades): 300 at most, no read of the chain of their own.
- A Trader screen the member arranged stays as it is; one that was never touched gets the new start.

## Dec 29, 2026: Terminal: the subnet's name is a menu

Jesus: "when I click on a subnet like its "yanez" on thje top left I should see a dropdown to quickly type the next subnet". `NetMenu.tsx`: the name on the chart and on the rating tile opens a list under it with the field ready to type in. Name, number or what it does; arrows, Enter and Escape; TAO is in it. The rating and the trades beside the chart follow.

## Dec 29, 2026: Terminal: Long term without empty boxes

Jesus, with a picture of a big window: "the design on long term is just lacking a ton of space". Four numbers a row and bigger ones where the tile is wide, the subnet's 90 days of candles under them where the tile is tall and no chart stands beside it, a list of the subnets ahead of TAO under Subnet season, a taller line in the Portfolio, what a subnet does beside its name in wide lists, and the All subnets columns spread over the whole tile.

## Dec 29, 2026: Portfolio: read whole, never stuck, one reading for the page and the Terminal

Jesus, about the live page: "reading your wallets past looks stuck or is taking a long time", "the pnl is still incorrect", "and recent trades doesnt show anything", "it also seems to read my portfolio twice / in the long term and on portfolio / it should just be the same". Tried on some 40 public wallets of every kind, not four.

What was wrong:

- The reader asked faster than the archive node answers one address (some 370 requests a minute), was refused, and waited. It now asks 150 at once and then 3.3 a second, where questions that wait go together as one request, and block names come along with the answer before.
- TAO that went in steps too small to count (a proxy's or a claim's fee) looked like a trade that is never found, and was asked about for ever (`walletBook.ts` withRead).
- Everything held was read on both sides of every trade. Now the block's own events say what was traded (`tape.ts` actOf): one question a trade, shown the moment it is found, the newest first.
- Tokens only moved to another validator were taken for a sale and a purchase, one "trade" in six, in the Portfolio and in Live trades and Recent trades as well (`trades-3`).
- One trade in ten is placed by a proxy, with nothing signed by the wallet itself. Those are found by what is held.
- Tokens another wallet sent in were noted after the sale that used them: one sale said +$8,110 and had made $35. They now stand before it, at what they were worth when they came. A miner's daily payout is priced on its day.
- Profit was shown while half the trades were still being read. Now a number waits until every entry behind it is known, and what nobody can know says "Not known".
- A coin bought and sold again between two points of the chart (4 hours apart on 7 days, a day on 90) was in neither, and what it made was left out of the gain: the same wallet said +$907, +$992 and +$874 over 7, 30 and 90 days, and says +$955 in all of them now (`bags.ts` worthOver).
- Money taken out made the line fall beside a green gain, and nothing said why. "$11,179 taken out" (or "added") now stands by the gain, from a hundredth of the wallet (`WorthNow.tsx`). Days before the wallet held anything are no longer its best or worst.
- Of two wallets only what came after the later one's known time counted, so adding a new wallet took the older one's entries away. Each counts from its own now (`walletBook.ts` storyOf, beganWith); coins both hold share one average cost.
- The page and the Terminal each kept their own range. It is one now (`store.ts` useRange), and one tab reads for all (`navigator.locks`).

Measured on real wallets, one visitor: the line in 3 to 5 s, the first trades in 5 to 9 s, the whole week in 6 to 12 s for most, every older entry in 8 to 31 s for most and 45 s for one with a hundred trades since 2025. Two wallets at once: the week in 33 s, all of it in 41 s. A wallet a bot trades for takes about a minute, and shows what it finds on the way. A second visit reads only what is new.

Checked: 36 random moments in 9 wallets against the chain itself (half of them exactly right, nine of ten within 0.6%), 23 of 23 trades right in tokens and TAO, and over 131 subnets the money (TAO out less TAO in, and what is still held) equals open and closed P/L in all but one crumb.

## Dec 29, 2026: Portfolio chart: what a buy or a sell was

Jesus: "for port maybe we should have the logo of the coin you bought and at what price you bought it at when you scroll over it", "like how much ur up", "or down". `MarkCard.tsx`: at a mark of the Portfolio's line (page and Terminal) a card shows the coin's logo, "Bought at" or "Sold at" and what that trade made. A sale's is what it made against its average cost; a buy's is what its own tokens are worth or were sold for since, less what they cost (`walletBook.ts` lotsOf, Fate). Several trades of a coin at one mark stand as one row with their average price, three rows at most. A tap keeps it on a phone, the arrow keys go from mark to mark. Over 114 coins of real wallets the buys' P/L adds up to open and closed P/L (half exactly, nine of ten within 0.003%).

## Dec 29, 2026: Terminal: Radar to Trader, and the chart that flickered

Jesus: "If I'm on radar and I click on a trending subnet it should take me to it on the trader tab". So do the new subnets, Activity and the news, on every screen without a chart; on a phone the chart's tab opens. Whales keeps its quick card.

"also the chart seems to be spazzing out or something": the candles of the Long term rating are shown by their tile's height, so the browser hid and showed them again at every price and every move of the mouse, and their fade-in began anew each time, some 20 times in ten seconds. They have no fade-in now (`terminal.css`); measured 0 times. No other chart did it.

## Dec 30, 2026: The Terminal is one screen

Jesus, with a picture of FOMO's terminal: "Trader terminal should also look like this [...] the idea is the same / U can have live trades under the trader section / about btc can be whale moves / your position can be portfolio, what you have open / and buy/sell you can have a "coming soon" teaser", "u should be able to choose between trending, most holders, top subnets there", "the important scoring notes u can have where it says market cap, etc. up there", and "the tabs on terminal seem to repeat themselves?".

- The five screens and their row of tabs are gone. One screen: the subnets on the left (Trending, Holders, Top, starred; `Board.tsx`), the chart with twelve numbers over it, its trades beside it, whale moves, the portfolio, its holders, News, Signals, and a picture of Buy and Sell (`Swap.tsx`, "Coming soon", nothing to press). A tap on any subnet anywhere brings it to the chart, and the trades and holders along.
- What somebody had arranged on the old Trader screen is kept: Add a tile, Back to my old layout (`terminal.ts` fromFive). Wallets and subnets typed into the other screens moved into the Portfolio and the stars.
- A tile's own two buttons drop from under its title bar. They lay over what is on its right side ("$100+", "24H", "All subnets"), which a mouse could not reach.

The chart: "having the chart w/ volume, the little line dragging across current price", "price in $ and price in TAO", "people can change time frames on that 30m there instead of it showing the different time frames", "the socials for the project attached should be next to it", "the little white dot on the current price isn't useful". Volume bars, a line at the price now with its number, `$ | TAO`, one button for the time frame, the links beside the name, no dot.

"the buys should be big B's that are green circle and sells big S's that have red circle like this with buy amount and price" (`TradeMark.tsx`, `MarkCard.tsx`): on the Portfolio's line and on every candle chart of a member's own coin.

Optia (SN47) is called Fuse now: name, site, X account and logo.

## Dec 30, 2026: Posts as they go live, his signals, and #subnet-feed

"ideally we get the posts as they go live": X is asked every 20 seconds while a member has the Terminal open (`sources-news.ts`). Its search knows a post some 12 seconds after it was made, an answer without one costs nothing, and a post is paid for once ($0.005), so this costs no more than every three minutes did. A round without a post takes two store commands. A browser says which answer it has and gets 204 when there is no other (`sameAnswer.ts`, `answer.ts`). "add const_reborn" and "opentensor": Bittensor's own accounts, as subnet 0's (`subnetX.ts` BITTENSOR_X).

"there should be a spot there where they can get alerts from my signals tab on discord automatically sent there once I publish them", "it should publish bittensor feed too there": the Signals tile (`signals.ts`, `sources-signals.ts`) reads #jms-signals and #bittensor-feed with the same bot, as often. Everything posted in #jms-signals shows, for members only; its pictures come through our own route. The bot needs View Channel and Read Message History there.

"maybe we can have a channel that feeds to x data to it as well / like a subnet feed" / "throw it here": the same posts go to Discord's #subnet-feed (`sources-feed.ts`), one message each: the subnet and the link, of which Discord makes the words and the picture itself. No more is asked of X for it. `.github/workflows/subnet-feed.yml` has the site look every five minutes when no member is there. The live site only. The bot needs View Channel, Send Messages and Embed Links there. `api/hub/news/tick` says how it goes: `feed` is "on", "refused" (no way in) or "off".

## Dec 30, 2026: News on the right of the Terminal, posts that can be read in Discord, and points for posting

"take off whale moves from terminal tab and instead put news on where the buy and sell is / it needs more space I feel like": the start has no whale moves (still under Add a tile). News stands tall on the right, 3 columns by 7 rows (it had 3 by 3); under the chart, its trades and the news stand Buy and Sell with Signals, the holders, and the portfolio. A tap on a subnet had been enough to keep the start of before in a browser, so a layout with those tiles at those sizes becomes the new one, with its subnet and what was chosen (`terminal.ts` renewed).

"when i scroll over top on terminal it blocks out the top subnet": the two buttons that came up with the mouse, first over a tile's title bar and then under it, are gone. The chart has its whole-screen button always; every other tile is changed or made big in Arrange. A test holds it: nothing may come up over a tile when the mouse passes.

"it's just putting up the posts, I don't actually see the post at glance though just the link on subnet feed": Discord did not unfold X's links, so the bot shows the post itself in a card: whose it is, its picture, its words with their links, "Open on X", when. Where the bot may not make cards ("Embed Links") the same comes in words. "also only put new ones first": only what was not told yet, the oldest of them first, and nothing older than twelve hours (a night in which nobody had the site open and GitHub's clock came late). A post that X does not have any more comes down there too. No pictures: X charges for each ($0.005).

"and maybe on bittensor feed you can put a daily summary of the top ones of the day": from 6 PM in New York, once a day, the five most liked posts of the past day, one of each team, in #bittensor-feed (`sources-feed.ts` dayTick); when nobody was there in the evening, until noon the next day. X counts a post once a UTC day, so only the day before's are paid for again.

GitHub's clock is hours late for this repo (the half-hourly job ran five times in 28 hours), so `clock.ts` asks for both jobs when they are overdue and somebody has a page with live prices open. With nobody on the site at all, a post waits for GitHub.

Telling a thing once: a server claims it for a minute ("telling") and then writes the message's number there for a week. Nobody ever deletes a claim, so no server can take away another's; one that stopped halfway leaves it free after that minute. A send without an answer is sent once more at once, with the same number, of which Discord makes no second message. A single post Discord refuses (400) holds up nothing behind it; no way in (401, 403, 404) rests the channel. The day's list counts what it asks of X once a UTC day, as X does: tried again every ten minutes it had eaten the month's 5,000 posts in two evenings.

"u should take off points for teams that havent posted in a month on the long term score and add some points for teams that are active": the eight other readings are the 100 again. On top: 10 more while the team's last post is under 14 days old (green), 10 less after 30 days of silence and 20 less after 60 (red; "if it's 2 months + you should take off extra points"), nothing in between (orange) or when the account can't be checked. "instead of last x post you can just put social score": it is called that everywhere and reads +10, 0, -10 or -20, with "Quiet for 47 days" under it where there is room. With 5 for the active ones they would have lost some 3 points against the score of before, in which a recent post was 10 of the 100.

"when i scroll over portfolio trades if it happened in near succession it just pops up all of them at once / I just wanna see it if I put my mouse over the circle B/S": a card opens on a circle only, not over its whole column, and says that one trade. Trades close to each other had shared one circle; now every coin has its own, in one column a spot: sells up from the line, buys down (`spots`, `TradeMark.tsx` MarkStack and `markAt`). Only one coin's own buys next to each other are one ("3 for $120 avg $0.95"). Three go each way on a chart of the usual height and the rest is "+3"; those are in Recent trades, and apart on a shorter range. On the candle charts the same circles do the same.

"token inflows shouldn't be worth that many points in or out, liquidity shouldn't be worth many points either": 2 each now (5 before). The six points went to the price (22), the team's locked tokens (12) and the biggest whale (12); revenue stays 30, inflation 15, removal 5.

"biggest whale sells shouldn't be the biggest wallet / it should be the biggest wallet that isn't identified as team or algod for example if he has most of his alpha locked / just 0% locked wallets that are whales": `couldSell` in `subnetWallets.ts` is the one rule, for the page and the score: a wallet nobody has named (nor a best paid miner outside the team, who can sell too) with nothing locked. Teams, other subnets' owners, exchanges, the foundation, validators, the chain's own escrow and everyone in `whaleNames.ts` are out. When none of a subnet's ten biggest wallets is one, it reads "None" and has all the points.

"what other weights can we give": the score has a reading more, Code updates, on top of the 100 like the social score: 5 more when the team changed its public code in the past 7 days, 2 more in the past 30. Nothing is ever taken off for it: a team can work in another project than the one it lists. The dates are the ones already read for /subnets (`sources-code.ts`).

"the latest news for each subnet should be on its subnet page": members see the team's last three posts on X there, under Revenue and the readings and before the wallets (`LatestNews.tsx`, `api/hub/news/[n]`). They are the posts kept for the Terminal, so X is asked for nothing more. A subnet without posts has no such part.

"u can use this image as jesus martinez (me) on signals / and give a little green color alert like a highlight": what a person posts in #jms-signals has Jesus's name and picture (`jesus.webp`, 96 px); what a bot or a webhook posts there keeps its own name. A signal is lit green for ten minutes, also for a member who opens the Terminal a little later. One that comes in while the tile is up rings the tile three times; on a phone the Signals tab has a green dot until it is opened.

Subnet 46's Discord link lacks its "invite" (discord.com/BJ7DkeUmFm): read as the invitation it is.

"i don't understand how fuse got into trending 2 mins ago if it has nothing on the fuse trades section": the trades tile was right. Trending had dated a move by the reading at which the past hour's change passed 5%, which also happens when nobody trades and the price an hour earlier becomes a lower one. A move is now dated by the first price after which it stayed past 5% (`trending.ts` movedAt, `terminal.ts` hourMoved), on the Terminal, /trending and the hub alike; a move that goes on keeps its time. Fuse's was the buys 48 minutes before.

"the b on the right on portfolio for some reason is like under where the line is on the chart its kinda annoying to look at": on the Portfolio's line the middle of a spot's circles stands on the line itself (`MarkStack` mid), so a lone B or S sits right on it. On candles a buy stays under the low and a sale over the high, as traders know it.

"Terminal should have a special tab on the top side of the page so people know the terminal is the main feature for the subscription": a filled white tab with three candles, first in the bar at the top of every page (`PageTabs.tsx`, `page-tabs.css` .pt-term), first in the hub's sidebar, and the middle one of the bar at the foot of a phone's screen, for visitors too. It is not in the row of the members' pages any more, so it is never there twice. To make room a visitor's More went from the foot of a phone's screen to the button at the top, where a member's was already.

## Dec 30, 2026: The front page, an Edit button on the Terminal, a buy and sell box, and seven time frames

"Ultimate Bittensor Trading Terminal / something like that for base site / with the features of the site in a easy to understand well designed manner" and "putting the price one on a side tab joinswarm.ai/bittensor": joinswarm.ai opens on `/swarm/front` (one h1, Join Swarm as the one gold button, Sign in with Whop, the Terminal, four of the members' pages, what is free). TAO's price page is at /bittensor, and /tao goes there. A member who opens joinswarm.ai lands on Portfolio (`proxy.ts`). The pictures in `public/brand/swarm/front/` are cut from the real pages (a public wallet, no address, nobody's posts); make them again when those pages look different.

"take off: Swarm is education and research, not financial advice. From the Bittensor chain, X and Hyperliquid." / "it should be modular, maybe the top right have an edit button where people can edit what they want on the terminal" / "the search on the top right isn't useful because people can just switch subnets by clicking on the subnet": nothing stands under the tiles, and Edit is where the search was (`EditBar.tsx`; `editing.ts` joins the bar the server draws to the tiles). Edit covers each tile with its name, a button to change it and one to take it off; the whole tile is a hand and its corner resizes it. Add a tile, Start over and Done stand at the top. On a phone Edit is a list. The line stays at the foot of the other pages.

"the buy/sell looks quite ugly on the terminal. it's jus ta giant 0" / "how much in alpha ur receiving, etc.": the box starts with 1 TAO and says what a trade gets now: both amounts, dollars, what the wallet holds, the price impact and the fee (`tradeCost.ts` quote, from the pool as the live read has it). The button stays "Coming soon": nothing is sent anywhere.

"the pnl is overlapping here also what is 2 for or 10 for" / "if i sold then why did it go up more then": the card over a B or S is the amount at its price and nothing else. The line is the profit now (`bags.ts` worthOver), not the wallet's worth, so money added or taken out is no jump in it.

"i'm a bit confused on how layer 1 (sn 135) is at 1m arr / they barely have any activity at all on discord": the $1M was gamma, credit for a subnet's services paid in advance. Two wallets had bought $81,845 of it since Nov 20 and none was ever used. Only gamma that was used counts as revenue now (`gamma.ts` gammaPace, `holdScore.ts` paidOf); what lies unused is said beside it. The same took it from SN112, SN99, SN136, SN57 and part of SN41.

"make sure the capitalizations are correct": page names and titles have capitals (Whale Watch, Tier List, Swarm Hub, TAO Price, TAO Burns, Venice Burns, Trade or Hold, Fun Corner); headings and buttons inside a page are plain sentences. A subnet is spelled as on its own page wherever its name stands (`subnetPages.ts` spelled, on the server only: with it the stories, 250 KB, had come into the browser's files, and a test now holds that they don't). Names that are addresses keep their team's spelling (bitts.io, ms.computer).

"its 30% recurring revenue, have it build the tab": /affiliate for members (`lib/hub/affiliate.ts`): their own link, joinswarm.ai/join?a=<their Whop name>, a copy button and what it pays. Whop keeps count and pays; the rate itself is set in Whop (Dashboard, Marketing, Affiliates).

"all subnets should have 1m, 30m, 1h, 4h, 1d, 30d, 1w timeframes":

- Every subnet and TAO: 1m, 30m, 1h, 4h, 1D, 1W, 30D (`lib/hub/frames.ts`). A frame is the length of a candle; it opens on so many of the newest ones (4h first, 7 days) and dragging goes back. What a member had kept maps over: 1d to 1h, 7d to 4h, 30d and 90d to 1D, 1y and all to 1W.
- 1m and 30m of a subnet are made in the member's browser from the public Bittensor nodes, only while such a chart is open (`lib/hub/fineCandles.ts`, `terminal/_components/fine.ts`): the price and the traded counter in the last block before each candle, and every block of a minute in which the counter rose. A minute without a trade is flat, one nobody answered for is a gap. 1m goes back 24 hours, 30m 14 days.
- TAO's 1m and 30m, and the dollar rate for the subnets', come from Hyperliquid through `/swarm/api/hub/tao/[frame]`, kept by the CDN for 15 seconds (1m) and 10 minutes (the rest).
- 1h, 4h, 1D, 1W and 30D are the readings and files there were already. 1h goes back to about Dec 20, 4h to Nov 27, the longer ones to the first trading day.
- Before Sep 28, 2026 one price a day was kept: a day's candle runs from one of them to the next and has no wicks. More would need a new run over the archive node for `public/swarm/past`.
- Weeks start on Monday now, on TAO's price page too (1 year).
- The free subnet pages keep their four ranges: the rest would add the past files and node reads to a page that has to stay light.

## Dec 30, 2026: A tap on a subnet is answered at once

"when i go to click on a subnet it takes forever to actually load the subnet page". The candles' readings since the seed are one entry for every half hour of the clock (`hub-sub-since-v1`), so the first page of each half hour found none, and `quickly` had no last one to give: it waited for the whole gathering (7.0 s for a free page on the live site at 03:00 UTC, up to 16 s for a member page here). Every deploy also starts with no page made, and each first page waited half a second for what was past its time.

- `lib/hub/cached.ts`: a page somebody waits for takes the last readings at once, whatever their age, and what is past its time is read again once the page is on its way (`afterwards`). A page made of prices over 40 minutes old is kept for five seconds only (`forNow`), and asks for the next copy itself (`KeepFresh soon`).
- The last candles gathered are also in the store (`ready:since`, about 15 KB, one write a gathering). The first deploy with this still gathers once.
- A subnet whose wallets nobody has read yet: the page does not wait for the chain, says "Reading the chain" there, and fills in after about 10 s. Its score is worked out alone, not with all the others.
- `Opening.tsx`: a tap on a subnet, from any list, shows its logo and name where the page is going to have them. With a mouse the page is asked for at the press (Chrome and Edge). Links in view are never asked for ahead: a page made costs about 25 write units.
- Safari on an iPhone was not tried: there was only Chromium.

## Dec 30, 2026: Drawings in place of screenshots on the front page and the sign-in page

- Jesus: "maybe don't leak the exact screenshots of the features on swarm so competitors can't easily copy it". No page open to
  everyone shows a members' page any more. `scripts/build-feature-art.mjs` draws the swarm's own cells lit in the shape of what each
  page is for (candles, a rising line, a whale, arrows, a score ring, a coin, posts, a signal): no name, no number, no layout.
  Run it with `NODE_PATH=$(npm root -g) node scripts/build-feature-art.mjs`; it writes `public/brand/swarm/{front,reel}`.
- The Terminal's candles are of no market: a wave that ends where it starts, so the strip runs round without a seam (one
  transform, still under reduced motion).
- `tests/hub-front.test.mjs` holds that both folders carry only what the script draws. Never put a picture of a members' page in
  `public/`, a share card or a note here.

## Dec 30, 2026: Scores, the Hub's screener and Trending on phones

Measured on a production build, 440 by 956, the processor slowed 4 times: lab numbers, no real iPhone.

- Scores: "Show all" drew 139 large cards at once (1.1 s from tap to screen). Twenty come with the tap and the rest right behind
  them (0.17 s); a pick redraws one row; a card is laid out when it comes near (`content-visibility`).
- Scores on a phone: the bar with Compare stood behind the bottom tab bar and could not be tapped. It stands over it now.
- Screener: each live answer redrew all 146 rows, 136 of them out of sight. Those wait, and are drawn with the newest numbers
  when they come in (`unseen` in ScreenerTable.tsx).
- Trending on a phone was 711 px wide: a rule of Whale watch reached its currency switch. Fixed at 440, 390 and 360.
- Venice: one number formatter for each number of decimals, kept, in place of about 900 made anew.
- Left for later, largest first: the Hub is 1.69 MB of HTML; its charts are laid out in two or three widths at the start; the
  subnet window's code loads up front on Whale Watch and Trending.

## Dec 30, 2026: No "?" on the Terminal

Jesus: "take off the ? how to read this". The button at the top right, its link in the phone's Edit list and the window both
opened are gone; Edit stands alone there. The other pages keep theirs.

## Dec 30, 2026: Join Swarm goes straight to Whop

Jesus: "the join swarm button should just take them straight to the whop". Every Join Swarm button on the site links
/swarm/api/join, which sends the visitor on to Swarm's page on Whop (`lib/hub/joinWhop.ts`): the early bird until Jan 1, 2027,
12:00 AM ET, Swarm Monthly from then on. ?a= and utm_* come along. The CDN keeps the answer for up to an hour, never past
that instant. The pitch page, /join, and the checkout on it are as they were; members' affiliate links still open it.

## Dec 30, 2026: Members' pages load crisp

Jesus: "optimize the website as a whole, make sure loading times are crisp for members". Measured on a production build, a
440 by 956 phone with the processor slowed 4 times, 10 Mbps, 60 ms: lab numbers, no real iPhone.

- The Hub sent all 17 panels whole, with a closed table behind every chart and 146 rows of the screener: 1.65 MB of HTML,
  25,000 elements. It sends the screener's first 10 rows and the other panels' titles now (554 KB, 153 KB on the wire); first
  paint 0.77 to 0.53 s, ready 2.8 to 2.0 s, the time a tap can be held up from 0.45 s to under 0.3 s. On a computer it is ready in 0.6 s, from 1.2 s. The rest is made while the browser is idle:
  - `panelOpen.ts` and React's `Activity` in PanelShell.tsx: a panel's inside is left out of the HTML, made in the background, and
    its effects run from the first time it is on screen. So nothing another panel needs may hang on an effect in a panel. The
    screener is always open for that reason: the bar's search takes its list from it.
  - `charts/TableView.tsx`: the table is made by the press of its button. Code that opens it presses the button (Heatmap.tsx
    openTable), it never sets `open`.
  - `whenIdle.ts`: the screener's other rows, once the page has loaded; "Show all" and the search bring them at once.
- The members' Hub without JavaScript now shows the screener's first 10 rows and the other panels' titles only. Numbers stay in the server's
  HTML on the free pages.
- Tabs (`Opening.tsx`): the tapped tab is the open one at once, on every page, and its page is asked for when a mouse rests on
  it, on a phone as the finger lands (Chrome and Edge; Safari does nothing). Prefetched, never prerendered: that would run the page.
- From tab to tab with the app already on the phone: painted in 0.2 to 0.4 s, the numbers there by 0.2 to 0.4 s, on that same
  slowed phone.

## Dec 30, 2026: On Vercel Pro

Jesus: "You can upgrade the site to take advantage of the fact I have vercel pro" / "Remember the main thing is the terminal".

- Timers are Vercel's own (`vercel.json`, crons), the live site only: `news/tick` every minute (what the teams post on X, to
  Discord), `whales/tick` every 12 minutes (the members' numbers made ready, whale moves, phone notifications). GitHub's clock
  came five times in two days and never for the posts; its two workflows are gone. A visit still asks for a turn that is
  overdue (`clock.ts`). Each tick says how many seconds ago the one before it was (`last`): that is how to see they come.
- Numbers are read every 10 minutes, not every 30: the chain, the marks, TAO, the candles, and the Hub, price and subnet
  pages. Whale wallets every 20 (one read is 11 MB from a public node). An open Terminal asks for new numbers every 5
  minutes, not 10; prices, trades and news have their own quicker way, as before.
- 12 minutes, not 10: a reading is stored up to a minute into a round, so a round every 10 would find it a little too new
  every second time and the numbers would be 20 minutes old.
- A bug this turned up: in a route Next hands out an entry past its time and reads the new one beside it, so the answers the
  clock made were of the readings of the round before, and looked new. `patiently` (cached.ts) waits for the new ones; a page
  somebody waits for still takes what is there (`quickly`, `inHurry`).
- What it costs, at the most, around the clock: the Hub's page 176 write units of 8 KB each time, $3 a month; price and
  subnets $2; the Data Cache $2; the ticks' run time $2. Every minute instead of every 10 would be ten times the first three.
- The store (Upstash, free: 500,000 commands a month, each one in a pipeline counts): the ticks take 210,000 to 270,000, an open
  Terminal about 320 an hour for each warm server, so there is room for one server with a Terminal open day and night, not for
  three. X is therefore asked every 30 seconds while the news is open, not every 20 (`NEWS_MS`). `takeReady` asks for all its
  names in one command, and the accounts and the clock are kept in memory between rounds.

## Dec 30, 2026: Audit of the members' pages, the server side and the free pages

Jesus: "do an audit after finished for optimization and bug fixing then push all changes live"

- **Amounts typed with a comma** (Buy and sell, coins added by hand): "0,5" was read as 5 and "1,25" as 125; many phones' number keys
  have only a comma. One reader for both (`typed`, format.ts).
- **Back after a while:** the charts, their minutes, a subnet's ten biggest wallets and a coin's candles are asked for at once when somebody comes back to the
  tab (`whileSeen`), not up to a minute later: the chart's price tag still said last night's price. A 1-minute chart left open
  for days reads one day back, not all of them. Trades missed while away are asked for again when the first try failed.
- **Undo after Clear** put one chart's lines on another when the currency or the subnet had changed in between.
- **Portfolio:** a wallet that could not be read is said to be missing from the total, and phone notifications keep the coins they had.
- **A subnet that is no longer traded** but still saved in a layout: its tiles say so.
- **Escape while a tile is carried** puts it back and does not end the editing.
- **The clock:** Discord refusing the whale post no longer stops the rest of the round. Every round makes the answers of new
  readings, also when a visit made one a moment before (phones were told of readings ten minutes old). The trades' lock lasts as
  long as the work it guards. A subnet's share picture does not wait for the chain.
- **Clock and domains:** the two tick routes answer on every address (next.config.ts), for a cron follows no redirect.
- Checked and fine: 31 pages at two sizes, the routes for members signed in and out, the sale's switch on Jan 1, dates over
  midnight, the month and the year, share pictures, links, two tabs at once, corrupt or blocked storage.

## Dec 30, 2026: Signed in once is signed in

Jesus: "Once I've signed in through whop it keeps asking me to sign in again"

- **Once a day Whop is asked whether a member still is one, and only our API key asked.** At the sign-in a yes to the member's own
  sign-in or to the key is enough. Where Whop tells the key no, the member was out again every day; the same after four days
  without an answer, and after every new API key. proxy.ts now has Whop asked through their own sign-in there (`askAgain`). A
  person who has approved the site before is sent straight back by Whop, so they see no sign-in and stay on their page. A
  cancelled member gets a no there too and is out within a day, as before, and is told why.
- **A sign-in screen older than the sign-in** (open in another tab, or behind the Back button) stayed as it was. It now opens the
  page once it is looked at again (`SignedIn.tsx`).
- **joinswarm.ai itself** showed its front page, with "Sign in with Whop", to a member who had been away for more than four days.
- No circles: a sign-in without a yes takes an older cookie away. Run through with a stand-in for Whop: a day later, days later,
  an earlier key, cancelled, Whop silent, a page left open over the day, four tabs, the Back button.
- What a site can't change: the phone's Whop, Discord, X or Telegram app opens links in a browser of its own, with a sign-in of
  its own.

## Dec 30, 2026: Share cards look like the pages

Jesus, of the plain cards (big words left, an empty honeycomb right): "that preview u put looks way uglier / I was
thinking it got the same vibe as the terminal landing page". The nine cards (front, Terminal, Whale Watch, Portfolio,
Trending, Crypto, Scores, Subnets, Hub) now carry the swarm of subnets with TAO in its core over the page's name, taken
from the site's own drawing (`render.mjs --art=<address of the front page>` writes `hive.webp`). X lays the page's title
over a large card's bottom left from about y 560 of 630, so no words stand there. `?v=2` on the address makes X and
others fetch the new picture; count it up when the pictures change again.

## Dec 30, 2026: Quick look card (members, computer only)

Jesus: "Build quick look card". The mouse rests on a subnet in a list and a card shows its price, a week of candles, four
changes, what whales added and sold in the week, its score and the six marks it goes by (a colored dot and a word each).

- **Beside the list, never over it.** What popped up over the Terminal's list before covered the subnet above ("it blocks
  out the top subnet"). `placePeek` (lib/hub/peek.ts, tested) puts it next to the tile or card that holds the list. In a
  list as wide as the page (Whale Watch) it goes right of the names, over or under the row pointed at. No such place: no card.
- Where: Terminal (list, news, trades, watchlist, teams), Portfolio's alerts, Trending, Whale Watch. **Not** in Scores, All
  subnets or the screener: tried there, and it hid the numbers those tables are for, which say all of it already.
- After a rest of 320 ms (80 ms from one row to the next); gone on leaving, scroll, a press or a key; takes no click. Not for
  the subnet on the chart. A click still opens the window, and that is all a phone has.
- `data-peek={n}` on an element is all a list needs, with one `<Peek />` on its page. The card's code comes with the first
  subnet touched. It stands in the browser's top layer (popover), so no tile cuts it off.

## Dec 30, 2026: When Bittensor stands still

The chain made its last block (9,833,943) at 06:22 UTC and none after. The pages went on: subnet prices of that block at
TAO's dollar price of the moment, and "1H" was the hour before the stop with seven hours of TAO's fall in it.

- **One line under the bar** (`Still.tsx`) on every page with live subnet prices, once the newest block is 15 minutes older
  than the exchange's price beside it (`stillSince`, lib/hub/live.ts). It comes and goes by itself, and is true as well when
  it is only us the blocks don't reach.
- **No 1H** on the Terminal, its cards and the screener (no 4H there either) until blocks come again: `useNows` counts from
  the time it is, not from the last block's. The changes over a day and longer stand, up to TAO's price now.
- **Live trades' ages** went by the newest block, so the last trades stayed "12s" old for hours. While the chain stands still
  they go by the clock.

## Dec 30, 2026: What the teams write on Discord, in the news

Jesus: "ditto just sent me this to add bittensor discord webhook to your site", after "We need news flow". Ditto (subnet 118)
reads the subnets' channels on Bittensor's Discord and passes on what their owners write.

- **In the news it stands like a post from X**: the subnet's logo, name and day, the words, how long ago, and Discord's sign
  as the way to it. In the Terminal's News, and on each subnet's page (the four newest of X and Discord together).
- **What is left out**: replies and threads, chat (fewer than 60 letters, or 15 with a link that goes somewhere), who was
  called, anybody's name, and what the team said on X in the same words. The numbers are a guess until real messages come.
- **How it comes** (`lib/hub/sources-talk.ts`): the live site asks Ditto once to call `api/hub/news/discord`, keeps the
  secret in our store and checks each call's signature with it. A few channels at a time are read too, each once a day, so
  what was deleted on Discord goes here as well. Members' browsers never contact Ditto, and its package is not installed.
- **How it stands:** `api/hub/news/tick` says so (`talk`). Ditto took the site on later the same day (`"on"`), and lists 146
  channels. Asked for owners' messages alone it returns none, whichever the channel, so nothing shows until it does.

## Dec 30, 2026: the price at the top of the front page, Join counted by page, a lighter Hub, no jump under the outage line

Jesus: "optimizations for site recommend", then "ok go for it" to the first four, "and also check if we can get the site running more smooth", "bugs etc."

- **Front page.** The sale's price and its last day stand right under Join Swarm (they stood at the foot of the page alone), in the words of `lib/hub/sale.ts` and by the same switch as the closing box (`data-bf-show`), so it reads $99/mo by itself from Jan 1, 12:00 AM ET. White, no countdown.
- **Join counted.** One event, "Join Swarm", for every press of `a[data-join]`, with the page and which button (`lib/hub/pixel.ts` JOIN_COUNT_JS, a script of its own beside the queue, which stays the pitch page's to the character). Nothing of who pressed. It shows under Events in Vercel's Analytics.
- **Subnet screener.** Only the rows to be seen are in the page (`bittensorScreener.ts` rowsDrawn); an empty row as tall as the rest stands for the others, so the page's height never changes, and more come 1,200 px before they are reached. A phone's Hub went from about 20,800 elements to 11,000; on a processor four times slower Show all took 320 ms and takes 150, a sort 424 and 140, opening a row 536 and 340. The empty row is `scr-rest`: `scr-wait` is the open row's own note and 484 px tall.
- **Outage line.** The live prices are asked for by the page's own first script (`deskAsk.ts` liveScript, taken by `livePoll.ts`), not after all the code has run, and html[data-still] keeps the line's room (`_member/StillRoom.tsx`): from the first paint when this browser saw the chain stand still in the past day, else as soon as the answer says so. Every page with live prices passes `live` to `GammaBarTop`.
- **Found on the way.** A subnet too new for a chart left an empty box 484 px tall under its open row; the note is 96 px now.
- Checked: every page on a phone and a computer, each kind of button pressed, no page error and nothing wider than the screen; scrolling holds 60 pictures a second on all of them.

## Dec 30, 2026: Whale Watch, and a whale like a portfolio

Jesus: "whale tracker I reckon needs to be updated to be more sleek", "easier to get to what the whales are holding, showcase it in an easy to understand manner / pull it up like their portfolio".

- The page is a list and, beside it, the wallet that was tapped (`WhalePort.tsx`); the biggest one is there from the start. On a phone, and on every other page, the same thing is the window (`Sheet.tsx`). Its data is `useWhale.ts`.
- A wallet has what a Portfolio has: worth in subnets, profit and its line over 24 hours, 7 or 30 days, holdings (share, profit since it was bought, more or less than before) and its trades. It is the Portfolio's own engine: `useTheirBags` in `useBags.ts`. No 90 days: a quarter of a busy wallet is minutes of asking the chain.
- Of somebody else's wallet nothing is kept in the browser (`past.ts` writes only `myWallets()`), and as before no address is sent to us.
- Its TAO is said apart and left out of the profit; coins that never were a five hundredth of it keep today's price and are not counted in its open profit.
- The answer has every holding now (key `hub-bt-whales-v8`): it was cut at 40, and the biggest wallet, with a hundred, came out $800K short.
- One row of choices for the list (Biggest, Adding, Selling, Moves, Starred) and one search. The three totals are a line of text. "How to read this" is gone; why a wallet is a likely team is said at its name.
- What the page and the window share with the Portfolio is in `portfolio/_components/worth.css`.

## Dec 30, 2026: joinswarm.ai/welcome gets a new member into the Discord

Jesus passed on what his business partner found: Whop gives the Swarm role only to a member whose Discord is connected there, so those who skipped it never got in. He asked for a welcome page with the steps and "Member? Claim your access" in the site's header.

- **/welcome** (`welcome/page.tsx`) is a page of this site now; it was a file of the pitch page's that said to look in the email. Three steps: log in to Whop, connect Discord, claim. The order is Whop's own: its Claim Access needs a connected Discord. The addresses and the reasons are in `lib/hub/claim.ts`.
- **Step 1 opens the member's orders**, not `whop.com/joined/swarmai` as first asked: signed out, that one shows the sales page with a Join button, and a member could pay twice.
- Each step opens in a tab of its own and the lit button moves on. Nothing is ticked off: only Whop knows.
- What Whop says of the payment (`?status=`) still picks the words: failed or canceled, processing, or the welcome.
- **"Member? Claim your access"** stands in a visitor's bar from 1,024 px, where the hub's lock was (the Terminal is the same door, and both do not fit). On a phone it is behind the button at the end of the bar and under the front page's sign-in. "Claim access" is at the foot of every page.
- Not indexed, not in the sitemap, asks no server for anything.

## Dec 30, 2026: every product on Swarm's Whop opens the site

A paying member read "That Whop account isn't in Swarm" while Discord had given them the roles. Their product, the second trader's early bird, was not among the ones the site asks Whop about. Jesus: it "should be included there".

- The three products (Early Bird Special, Swarm Monthly, that one) are in `lib/member/session.ts` SWARM_PRODUCTS and always count. `WHOP_PRODUCT_IDS` in Vercel can still add another.
- Nothing else about the sign-in changed: Whop's yes or no decides, and nobody without one of the products gets in.

## Dec 30, 2026: quality of life round

Jesus picked these from a list of fifteen, and of the quiz he said "Quiz is bloat imo. We should probably just take it off".

- **The quiz is off the site.** `/smart` leads to the front page. Its code, its board and its share picture are gone; the store's keys keep their old first word (`smart:`), as everything else is kept under it.
- **"How to read this" is off** Portfolio, Trending, Crypto, and every Hub panel (the small "i"). Burns, gamma and Venice keep theirs.
- **One clock, New York's:** `etTime`, `etClock` in `format.ts`. Days of candles and burns are still UTC days, and say so.
- **The list of subnets keeps its search, filter and order** when someone comes back from a subnet (`_member/back.ts`, for the browser tab's life).
- **Page not found** is a page of this site with a subnet search (`not-found.tsx`, `page-not-found/page.tsx`). Next draws it in the browser alone, so `_member/Lost.tsx` sets its title and whether it is a member's.
- **Every subnet opens on the Terminal** from Whale Watch, Portfolio, the Hub, Scores and its own page (`terminal/_components/OpenOn.tsx`). On the Terminal "/" opens the subnet list, the up and down arrows go through the list beside the chart, and the tab says the price.
- **Trades beside the chart** say when they happened on laptops too.
- **"That Whop account isn't in Swarm"** now says to log out at whop.com first.
- **Alerts on the phone:** his signals, what is held, what is starred, and prices members set, up to 20. One window (`_member/Alerts.tsx`) behind the bell on the Portfolio and on the Terminal's Signals; the bell on a chart or a subnet's window sets a price. What a device asks for is in `lib/hub/alerts.ts`, the sending in `bagAlerts.ts`: signals and prices with the every-minute clock, moves with the whales' one. The site keeps coin numbers and those prices, never an address or an amount. A device not used for 14 days gets no more signals, after 30 days nothing.
- **"Your Discord isn't connected yet"** under the bar, for a member whose Whop has none (`_member/Discord.tsx`, `api/member/discord`). It needs the Whop key's `member:basic:read`; `api/member/check` says `"discord":"ok"` when the key has it. Without it, or without a clear answer, nothing is shown. The yes or no is kept in the member's own browser alone.

## Dec 30, 2026: Portfolio, staking rewards next to each holding

Jesus: "a tracker next to your holdings that tracks how much extra you've earned from staking rewards".

- **Subnets:** tokens held that were neither bought nor sent in, since the wallets last had none of that coin, at the price now (`earnedOf` in `lib/hub/walletBook.ts`). Checked against the chain's own tokens per share of the validators (`TotalHotkeyAlpha` / `TotalHotkeySharesV2`). Validators pay between nothing and 0.52% a day (132 subnets measured), so `GROWS` went from 0.4% to 0.6%.
- **TAO on Root:** its rewards wait in the validators' funds until they are claimed. The browser asks the public node what waits (`BetaBasketRuntimeApi_get_root_basket_owed`), only for the member's own wallets; what was claimed before is added where it is known (`claimedOf`). A claim used to count as TAO put in; it is a gain now.
- Nothing is shown while a coin's entry is not known, for coins added by hand, or when tokens came that nobody can explain. The total says how many coins it covers.
- Laptop: a Staking column. Phone: a line under the holding. No whale's page has it.

## Dec 30, 2026: a second signals channel

Jesus asked for the second trader's channel in the Signals tab: Shizzy's, with the picture he sent.

- `SIGNAL_LINKS` in `lib/hub/signals.ts` lists the channels, his own first. Posts of all of them are one list, the newest on top; each links to its own channel. Up to 30 posts of each.
- A person's post in a channel is that trader's own, with their name (`TRADERS`) and picture (`FACES` in `Signals.tsx`). A bot's keeps the bot's name.
- A channel that does not answer keeps what it had, and the other goes on. `api/hub/whales/tick` says for each how many posts are up, or "refused": then the bot needs View Channel and Read Message History there.
- The phone alert follows: "New signal from" and the name. Its switch is called Signals now.

## Dec 31, 2026: one look for the members' pages, and Analytics inside the Terminal

Jesus picked eight ideas for the pages outside the Terminal, with two changes of his own: "Do a better job at explaining and making onboarding nice for swarm members to add wallet / Maybe we should just take them straight to terminal", and "hub I'm sure we can keep it in the same page as main terminal hub and find ways to put information that compliments". The Terminal's own screen stays as it was.

- **The Terminal has two sides, Trade and Analytics** (`m/[pass]/(desk)/layout.tsx`, `terminal/_views/DeskView.tsx`). `/terminal` and `/hub` keep their addresses and share one layout, so the tiles stay as they were left (`Rooms.tsx`, React's Activity: hidden, nothing of theirs runs). Analytics is asked for only when a member goes near its switch. What repeated other pages is off it: the screener, Trending, the sidebar and its search. Its panels are in three parts, Subnets, TAO and Market (`lib/hub/hubParts.ts`), in the Terminal's own green and red.
- **Money flow** (`lib/hub/rotation.ts`): TAO that people take from one subnet straight to another. On the chain that is a sale and a purchase by the same wallet in the same block for the same TAO, within 2%. They are found while the day's trades are read (`sources-trades.ts`, the field "shifts" of `trades-4`), and only block, place, the two subnets and the amount are kept, never the wallet. First in Analytics as a picture, and a tile on the Terminal. After the first deploy the day fills up over 24 hours; until then both say how many hours they cover.
- **One table of subnets** (`lib/hub/netTable.ts`, `subnets/_components/NetTable.tsx`) in place of three: Prices, Whales, Score. `/subnets/scores` is the same table opened on Score. Its rows are the Terminal's (`TermView`), so a number cannot differ between pages. On a phone a row has one number; a score opens in place. Two picked subnets go to their comparison, more stand under each other with the best reading marked, and on a phone side by side.
- **A day's change is one number everywhere.** The Hub measured from the price exactly 24 hours ago, the other pages from the last price kept before that, up to an hour older. All use `openPoint` in `lib/hub/subnetCandles.ts` now, and a day or longer starts on the hour, so two pages read a quarter of an hour apart still start from one price.
- **A menu at the side** of every members' page from 1,024 px (`_member/MemberNav.tsx`, `nav.css`), one name for each page, and small titles (`_member/Title.tsx`), so the first rows come sooner.
- **A member with no wallet** sees why to add one, three steps, one field and a real whale's wallet as an example (`portfolio/_components/Welcome.tsx`). "Skip to the Terminal" makes joinswarm.ai open there from then on: a cookie of ours that says only that, `swarm_home`, read in `proxy.ts`. Adding a wallet takes it back to the Portfolio.
- **Trending** leaves thinly traded subnets out until the Thin markets switch is on.

## Dec 31, 2026: the example beside "Add your wallet" is the page itself

Jesus: "What you'll see looks off". It was a list with a gap under it, next to words about buys and sells on a chart. Now
the Portfolio's own engine draws it (WorthNow, a week): the biggest wallet of nobody known that both bought and sold in
the past 7 days, its line with its marks, and the three subnets it holds the most of over the same week. The line takes
the height the other card leaves. The browser reads that wallet's week from the public node while the card is open, as
whale watch does; it stops when the member's own wallet is in.

## Dec 31, 2026: the phone, more to the touch

Jesus: "Audit the entire website on mobile and let's find optimizations to make user experience better and more clicky on
mobile". Every page was measured at phone sizes: what a finger can hit, what answers it, what each change of page costs.

- **Between a member's own pages nothing is loaded anew** (`subnets/_components/Opening.tsx`). Every tab was a whole page,
  read and run once more. Now the page changes inside, asked for as the finger lands. Links to a subnet's page, to a place
  on a page and to the pages anyone may read are loaded as before, and so is everything for a visitor.
- The Terminal's Analytics needs a script before its first drawing, and a browser runs one only in a page it loads:
  `terminal/_components/DeskStart.tsx` runs it for those who come by a tab.
- **The open tab, tapped again, goes to the top**; at the top it asks for newer numbers. A tab whose page takes its time
  breathes until it is there.
- **Everything that can be tapped answers under the finger** (`app/(swarm)/press.css`, and a line each in the funnel's and
  the pitch page's css). About half of it did nothing until the tap was over. No phone shakes: iPhones do not let a page.
- Larger to hit: the logo's mark, the subnet's name on the Terminal, the words that explain themselves on Crypto.
- The Terminal's chart takes the height a phone leaves over its tabs. The sort menu on Subnets no longer makes an iPhone
  zoom in (its letters were under 16 px). A trending row opens its chart without a new page.

## Dec 31, 2026: swipe between tabs, tabs that remember, a tidier Terminal

Jesus: "Just optimizations overall and design tweaks to make it look better".

- **A finger that goes sideways goes to the next tab** (`_member/useSwipe.ts`): the Terminal's tiles, and the switches on
  Subnets, Trending and Whale Watch. What is on the screen follows the finger. It leaves alone whatever moves sideways itself:
  that says so in its own `touch-action` (every chart), or is wider than its box. Within 24 px of the screen's sides a swipe
  is the phone's own.
- `overflow-x: clip` is on `html` as well as `body` now. On `body` alone it counts as the window's, and what slides out at
  the right made a phone zoom out and lose its place.
- **A tab opens where it was left**, for ten minutes (`_member/place.ts`), and so does each tile of the Terminal. A subnet
  tapped on another page still opens the chart at the top. The lists keep what was chosen in them (`useBack`), or the place
  would mean nothing.
- **Subnets on a phone:** the filters stay under the bar while the list goes by.
- **The Terminal:** all twelve numbers over the phone's chart are on the screen (six were behind the edge). The chart's range,
  highest and lowest are one row. Each trade has its size behind it, by the root of its amount, so small ones are seen too.
  A list's logos stand in line with its title. One look for every number in a tile.
- **News:** a wallet that buys and sells one subnet back and forth is one line, "Traded 4 times by", with the total
  (`inRuns` in `lib/hub/activity.ts`). It filled the list before.
- Small windows (1280x720): nothing in the Portfolio, Buy/Sell and Trades tiles is cut off or laid over something else.

## Dec 31, 2026: one desk (every members' page outside the Terminal)

Jesus: "Maybe just overhaul where the non-terminal information shows up, how it's presented for mobile, desktop & overall
design upgrades to make it look more professional". Every page now looks like it belongs to the Terminal, and says the same
in half the height or less.

- **One set of sizes** (`_member/desk.css`, class `dk` on each page's root): titles 28 px, cards 16 px in and 16 px round,
  card names 17 px, controls 36 px with a mouse and 44 px for a finger. The currency is one button in a phone's bar.
- **A member's subnet page is its own** (`subnets/_views/SubnetDesk.tsx`, `one.css`): chart left, the numbers beside it, the
  score's parts under it. On a phone it has rooms (`NetRooms.tsx`) under a switch that stays on the screen. The page anyone
  may read (`SubnetOne.tsx`) is as it was.
- **Portfolio:** worth, chart and results in one card, alerts beside it, holdings and trades behind one switch. On a phone
  three rooms: holdings, trades, alerts.
- **Whale Watch and Trending are one screen high** on a laptop; each list scrolls by itself. Between 1024 and 1279 px too.
- **Compare** (`pair.css`): both subnets at the top, then one table for the score and two for price and size. A row has one
  kind of bar: steps or a plain one. Under 960 px the two cards stand one thing under the other.
- **Analytics** wears the same flat panels (`kit`), and is in the side menu of every other page.
- **Back to a long list** (`regainPlace` in `_member/place.ts`): the subnets' rows are drawn as one scrolls, so a browser's Back
  got no further than the first forty. Opening.tsx now goes on to where one was, as the list grows.

## Dec 31, 2026: a wallet's trades, found faster

Jesus: "I wonder if for the portfolio tab we can have it find your trades faster and for whale wallets / It's kinda slow in
putting that information up".

- The chain keeps no list of a wallet's trades. The member's browser closed in on each by asking what the wallet had at one
  block and at another: some 130 questions for a month.
- **Our server notes who did something in which block** (`lib/hub/deeds.ts`, `sources-deeds.ts`) while it reads the blocks
  for the subnets' trades: four bytes of the wallet and the block's place in the day. The same file for everybody, 70 KB a day.
- The browser takes the days its wallet changed in, looks for the wallet by itself (`_member/deedNotes.ts`) and asks the chain
  about those very blocks. **No address goes to our server**, and what a block did to the wallet still comes from the chain.
- For the wallets on Whale Watch the server keeps what each block did, too. They are handed out in sixteen lots.
- What the notes don't have is looked for as before (`hintLooks`, `openDays` in `lib/hub/walletBook.ts`). Accounts with more
  than 60 blocks in four hours are left out: machines.
- **After going live the notes fill from the newest day back**, with what is left of each turn of the clock. The archive node
  gives some 40 answers a second for long and says no after that, so a part of 100 blocks takes 3.5 s or more.
- **The search itself is quicker as well** (`nextLooks`, `nextHeld`, `past.ts`): while the newest reading is on its way the
  names of all the places it will look at are asked for; a stretch with few changes left is cut in sixteen, one with many in
  eight; fourteen questions at once, and those with many parts in several requests, for the node reads one request from top
  to bottom. Trades come first and the few full readings after them.
- **What came without a trade is found by the chain's own count of a wallet's shares** (`shareKeys`, SubtensorModule.AlphaV2,
  Alpha before mid 2026): rewards leave it as it is, a transfer changes it. One small question where a full reading takes a
  second or more, and up to eight at a block of an old runtime.
- The same wallet, one after the other: all 50 of its trades after 7.3 s instead of 19.3, everything after 14.5 instead of
  20.5, the same trades at the same prices. The node's limits: 370 requests a minute, 1,000 questions and then 40 a second.

## Dec 31, 2026: the free pages and the Terminal, the same pass

Jesus: "I'd like to increase scope for overnight work".

- **A subnet's page for everyone** (`SubnetOne.tsx`) stands on the members' layout (`.nd` with `.nf`, one.css): name and price on
  one line, the numbers and his video beside the chart on a laptop, what members get after them, "What is it?" folded on a
  phone. 3,206 to 2,094 px on a laptop, 3,950 to 2,987 on a phone. The fold on how to read candles is gone.
- **A subnet that doesn't trade yet** has no box for numbers, on either page: its chart's place takes the whole width.
- **The foot of a free page**: its three lists side by side on phones, 350 px less.
- **What the bar draws is styled in a file every page loads** (`tabbar.css`): the phone's currency button was styled in
  desk.css alone, which visitors' pages don't load.
- **Under 375 px the bar fits**: the menu button stood 8 px over the edge.
- **Pages are as tall as the room between the bars**, not 57 px taller: short ones no longer slide for nothing.
- **The Terminal**: on a phone the chart's screen fits exactly; on a small laptop the Buy button stays under its two boxes; the
  chart's scale leaves out a price within 20 px of the one now, however tall the chart is (`--far` and `1cqh`); a subnet's
  trades say "Reading its trades" until its day is here, where a few live minutes were added up as if they were all.

## Dec 31, 2026: both of them read again by somebody else

Two readers went over the night's work, one through the pages at every width, one through the search for trades with a chain
made up for it (random wallets, a miner's, an owner's, one that sends TAO every day, visits cut short).

- **A miner's or an owner's wallet** was read for minutes: every payout changes the count of its shares and was followed to its
  own block. In more than two such places the count says nothing any more (`cameAt`), and it's the readings of before.
- **Tokens sent to a validator nobody counts** passed for rewards. "The same count" is only trusted when the validators of that
  reading are among those counted (`Prints.all`).
- **What came and was sold again between two far readings** shows in neither. A sale of more than the trades can have left says
  so (`shortAt`), and the block before it is read. The live code had this one wrong as well.
- **The node's 40 questions a second** are kept to, not only its 370 requests a minute (`spend`).
- **The count of shares is for a few tokens**: past six at once, or 500 counts, everything is read instead (`EACH`, `COUNTED`).
  A real wallet with 36 tokens took 76 s with it and 32 without.
- **The newest first, once questions are scarce** (`WIDE`, `SHORT`): a wallet that signed hundreds of things was closed in on
  everywhere at once, and its first trade showed when nearly all was read. Now the newest 40 changes at a time, by halves.
  First trade in a wallet with 150 changes: 20 s instead of 48; with 400: 53 instead of 73. A place without a trade between two
  full readings is cut in four, not sixteen: the node reads those one after the other.
- **An answer to somebody never waits for the list the notes need** (sources-trades.ts, `LIST_MS`): on the Terminal that was up
  to 25 s once an hour.
- **On the pages**: a total ran under a button at 1,024 px; long names of subnets were cut on phones; the browser's Back then
  Forward landed at the wrong place; the menu at the side went under the edge of a short window; the card that answers a tap
  stands exactly where the page will; the coins of the Crypto page have two lines up to 879 px; a page's own CSS wins over
  desk.css by one class more, for which file loads first depends on the page somebody came from.
- **A swipe under a short tab** (`useSwipe.ts`): while a subnet's trades were still being read their tile was a line high, and a
  finger on the empty page under it turned nothing. The empty page belongs to the open tab now.
- **Compare's two cards** are lines of their own, not columns: the sentence about a subnet set the width of the price's column
  and left the name none.
- **On the live server the notes stood still at first**: the archive node refused some of the questions there, and one refusal
  threw a whole round away. Now only the blocks it refused are asked for again, after 5, 10, 20 and 30 seconds
  (`askTill`, tradeBook.ts), and what was read of a round is written down. Old blocks are asked for with `state_getStorage`
  (`readOld`, sources-tape.ts): the archive's budget for the past charges a `state_queryStorageAt` several times as much for the
  same value (190 blocks at once and 8 a second, against a thousand and 18). The clock's answer (`whales/tick`) says how many days
  are `noted`, how many blocks of the past day the `trades` hold, and how the last round went.

## Join stays on the early bird's page past Dec 31 (Dec 31, 2026)

- Swarm Monthly's page on Whop has no price and no button, so whoever came there from Jan 1 could not join. Asked, Jesus said
  "Yes do that": every Join Swarm button keeps leading to the early bird's page until the other one takes buyers
  (`MONTHLY_OPEN` in lib/hub/joinWhop.ts and scripts/build-swarm-site.mjs, turned together; a test holds them to it).
- The prices on our pages still change to $99 at the end of the sale, and the checkout on /join still sells Swarm Monthly from
  then on: its plan takes buyers. Only that page's "Pay on Whop" link, the way out when the checkout can't load, stays too.

## Two chart fixes on the Terminal (Dec 31, 2026)

- **The 1h chart kept two candles** (Jesus: "1h time frame looks incomplete on vanta on mobile / Bug?"). A bug, on every subnet for some
  minutes after each release: a server that starts with an empty memory gathers prices with a hole in them, and wrote that over the
  complete copy in the store. What is gathered is now merged with what was kept (`withKnown` in lib/hub/subnetCandles.ts), and a hole
  close to the newest candle no longer hides the older ones (`solid` in lib/hub/pastChart.ts).
- **The whole chart on one phone screen** (Jesus: "the terminal chart isn't fully displayed on one screen I have to scroll a bit"). Its
  height now follows from the screen's (`--plot` in terminal.css); on the smallest phones the twelve numbers go under it.

## Wallets read from notes (Dec 31, 2026)

"How do we get it to read wallets even faster? It's still quite slow tbh" / "Overall I really want portfolio or the whale wallets to be much more responsive". The slow part was looking for a wallet's trades: some 180 questions to the archive node, which answers a few a second. Our clock reads every block for whale watch anyway, so it now keeps what each wallet did in it (`lib/hub/deeds.ts`, `sources-deeds.ts`): a trade in twelve bytes, by the day, for ninety days, the busiest bots left out. A browser asks for the day, the same file for everybody, and finds its own wallet in it: no address, and no part of one, goes to our server (`_member/deedNotes.ts`).

- A page asks for the wallet as it is now, the account at the start of each day, and the notes. Where the notes lead from one to the next (`toldLooks` in `walletBook.ts`: how often it signed and its TAO must add up), nothing is looked for; where they don't, the search is as it was. The notes' TAO is right to a fee, so they are never mixed into what the chain said (`put` in `past.ts`).
- What is a few hours old, and every block's name, comes from the light node (0.15 s against 1 to 2 for the archive).
- Rewards on tokens that were all sold are no longer said of the ones bought after (`pointsOf`).
- Size: some 34 KB for four hours, 0.2 MB a day, 0.27 as the store keeps it, 25 MB for ninety days. Four hours can never pass 150 KB: when more is going on than that, the busiest wallets are left to the chain.
- `data/deeds/` holds the days that were read beforehand, so that the clock need not (`scripts/build-deeds-seed.mjs read`, then `pack`). They can go once they are ninety days old.

## The first visit is a honeycomb (Dec 31, 2026)
Jesus: "I really want the design after they enter swarm for the first time to be seamless / I think the design is a bit lame for onboarding once they login it just asks for wallet". The Portfolio without a wallet (portfolio/_components/Welcome.tsx) opens on every subnet as a tile of Swarm's honeycomb (Hive.tsx, hive.css): the biggest in the middle, 127 tiles on a wide screen and 61 on a phone, green or red by the day, a beat when a price moves, a tap for the quick look. Under it the one field, then what is happening now, then the example.
- A wallet that is pasted ripples through the honeycomb while it is read; then its subnets move to the middle and light up, what they are worth stands under them, and that number moves on into the Portfolio's head (a view transition; browsers without it change at once). Its past is read meanwhile. It takes about 2.7 s, 1.9 of them to look at it; a node that doesn't answer is waited for 6 s at most, and the page then says so itself.
- The honeycomb is one element from the first look to the last: made anew, its tiles would fly in a second time. Closer up, only the rings that fit are drawn. Only transform, scale and opacity move, and nothing does for who asked for less motion.
- The address stays in the browser, as before.

## Discord in the social score (Dec 31, 2026)
Jesus: "for the discord we hook from ditto we can have it read discord activity inside of these subnets as an extra rating on social score … Don't bloat the ratings page though make sure it's easy to see and understand". The Social score stays one row with one number (lib/hub/social.ts): X as before, and 5 points more when 10 or more different people wrote in the subnet's channel on Bittensor's Discord in the past week. Its line then reads "Active on X, busy on Discord". Nothing else on the page changed.
- People are counted and not messages, and bots are left out: in one channel half of the messages are a bot's. A calm channel takes nothing off, as a team can have a Discord of its own, and a month of silence on X stays red.
- The news' clock counts (lib/hub/sources-talk.ts countWriters): each channel once a day, one after the other, at most three pages of a hundred messages and no more than it takes to know that it is busy. Only the number is kept ("writers", ten days), never a name, a number of a person or a word. A count older than three days, a channel nobody could read and a subnet younger than the week that was counted say nothing.
- The clock's answer says how many channels are counted ("talk": "on, 128 counted").
- The table sorts by the points now (it was by days on X).

## Pages that stand still while they wait (Dec 31, 2026)

Jesus: "work on optimizations for the site". Until its numbers came, a members' page was the words "Reading the chain" over an empty slab, and then jumped into place.
- Now it is the page itself at once (_member/Waiting.tsx, waiting.css): its real tabs and headings, and a grey bar where each number will stand, in the page's own text, so before any code has run. Trending, Whale Watch, Subnets, Crypto and Portfolio each write their own (`Waits` beside the desk). On a phone nothing moves by more than a few pixels when the numbers come.
- It uses the page's own classes, tab lists and row heights. When a page's top changes, change its `Waits` too.
- Portfolio's shape shows only in a browser that keeps a wallet (deskAsk.ts BAGS sets html[data-bags]), so a first visit goes straight to the honeycomb.
- The numbers under Portfolio's chart have their room while the wallet is read, and the waiting line is as high as the chart.

## Lighter on phones (Dec 31, 2026)

Measured with a processor four times slower than a fast phone's.
- Subnets: a phone's row draws only what it shows (NetTable.tsx `drawn`, `usePhone`). It used to draw the laptop's columns too, hidden: 5,400 elements in the Score view. The page is half as heavy, and a tap on Prices, Whales or Score answers in about 230 ms and not 350.
- No date and no number of a members' page is written with toLocaleString any more: the browser builds a new writer at every call. A chart's few dates took 100 ms, the Terminal's holder count 100 ms. format.ts writes the same words by itself (72,256 times of four years compared, no difference).
- A window that is not open is no longer scrolled to its top, which made every members' page lay itself out twice as it opened.
- The Terminal measures its tiles' places only where tiles can slide: not on a phone.
- The first visit (Portfolio without a wallet) is in the page's own text: honeycomb, heading and field stand before any code has run (`Welcome early`), and the subnets fly in once their numbers are there. It was an empty page with the footer at the top for a second.
- An answer with a day's notes says how far back there are any (`X-Since`), and only the past seven days are asked for without knowing it: a visit asked for all ninety, and some 75 were not noted yet.
- Of a wallet's past only the days it did something on are fetched. Going back from a week to 30 and 90 days, every day in between was asked for, 200 KB each. Now one look at the end of each day (or week, past 24 days: `daysIn` in walletBook.ts) says on which days anything happened. The looks are at a day's last block, so that one day's change is one day's notes.
- The example on the first visit reads its week and nothing before it (`shallow` in past.ts): 394 questions to the archive and not 1,282, which left little for the visitor's own wallet.
- The Terminal's list of subnets under a name opens with the 16 rows its window shows and draws the rest right after (`FIRST` in NetMenu.tsx): 240 to 104 ms from tap to picture on a processor four times slower.

## Subnet shorts never "Unavailable" while there is an older reading (Dec 31, 2026)

- Jesus, on his phone: "Subnet shorts on mobile shows unavailable". Not the phone: 139 shorts were open on 72 subnets, and
  reading them took 7 to 10 seconds. A page waits 8 (`capped.ts`), so a copy that said "Unavailable" could be kept and
  handed to everybody until the next one.
- A panel that runs out of time now shows the last reading there is, whichever server made it (`cached.ts` `keptOnly`,
  `sources-subnets.ts` `lastShorts`, `lastSubnetRecent`, `lastIdentities`), not only one this server made itself.
- Over 50 shorts only the 25 on show are asked for in detail: one request fewer, about 6 seconds in place of 7.4.
- A tap on a wallet in that panel waits for a new reading when the kept one is over 45 minutes old: the node no longer has
  the old block, and the tap ended in an error.

## No subnet cut off in the honeycomb (Dec 31, 2026)

- Jesus: "some subnets on preview are being cut off at the bottom". The honeycomb's lowest row stood where the art goes out
  to black before the words: on joinswarm.ai, on the sign-in pages, and in the picture under every link.
- The core stands 97 units under the top (it was 122), so two whole rows fit over it and two under it, and `hiveTable` puts a
  mark only on a tile whose mark is whole and in full light. tests/hub-hive.test.mjs holds it.
- The nine link pictures are drawn again from the new art, with `?v=3` on their address so X fetches them.

## Signals open the chart (Dec 31, 2026)

- Jesus, of three ideas: "Signals that open the chart makes sense". Under a signal stand the subnets it names, up to three
  until it is opened; a tap opens that chart, in a time frame that reaches back to the post (`frames.ts` `frameFor`).
- Over the candle of that moment stands the face of whoever posted it, on any subnet's chart and on TAO's. Pointed at, it
  says who, when and two lines of their words; never what it made or lost since.
- What a post names is read from its words alone (`lib/hub/named.ts`): "SN64", "subnet 64", "$CHUTES", "Chutes". Names that
  are everyday words (Apex, Zeus, Fuse) count only where they can be nothing else, and Swarm, Liquidity or Layer 1 only by
  their number: a wrong face on a chart is worse than a missing button. A new subnet with an everyday name goes on that list.
- A phone: a tap on another circle goes on to that one. It used to put the first card away and take a second tap.

## Crypto: filter the coins, and no pale ring round a logo (Dec 31, 2026)

- **Filters** (Jesus: "I should be able to filter coins on crypto section"). One row of chips over the list, the Subnets page's: how a coin stands now (Holds, Momentum up, Up today) and what it is for (AI, Layer 1 and 2, DeFi, Memes, Payments). One of each can be on at once, a second tap takes it off, and every chip says how many there are with what else is picked; one that would leave nothing is dimmed. The order (Largest, Momentum, Trade or Hold) stays as it was picked. What was picked is there again on the way back (`useBack`). On a phone the row stays under the bar. The rules are pure: `STANDS`, `KINDS`, `coinsIn` in `lib/hub/coins.ts`. Kinds are by hand, beside CoinMarketCap's own categories: a new coin needs one (test).
- **Rings** (Jesus, about a face on the chart: "there seems to be a white outline that looks bad"). Every logo stood on a light disc as large as itself, for the ones that are partly see-through. A round edge is half covered, so the disc shone through there as a pale ring round every dark logo; the hub's logos had a drawn ring as well. The light disc now ends 1 px inside the edge (`::before`, inset 1px) and the drawn rings are gone: `.sn-logo`, `.op-logo`, `.cy-logo`, `.td-face`, `.ts-him`, the hub's `.scr-lw` and `.hm-lg`, the bubbles. Never give a round picture a background of its own in another color than what it lies on.

## News: X accounts are followed by their number (Dec 31, 2026)

- Jesus: a Leadpoet post did not come up in the news. The team had renamed its account (`LeadpoetAI` is now `leadpoetlabs`), and X was asked by the old name, which finds nothing and says nothing.
- `lib/hub/subnetX.ts` now holds X's own number for each account beside the name. Every question goes by number (`from:<number>`), so a new name never silences a team again. The name in the table is only the key its posts are filed under; what the page shows and links to is the name X gives today.
- All 118 accounts were checked with X on Dec 31: 117 answered under their name, only Leadpoet's did not. Every number still belongs to the project in the table (same registration block). Two were added: SN13 `Data_SN13` and SN108 `ChipForge` (bio links to the project's site).
- Once an hour the news asks for the whole UTC day again, for a post that X's search was late with. X charges for a post once a UTC day, so this costs nothing more.
- A post X's embed page no longer knows is asked about by its number before it is taken down: a renamed team's older posts stay.
- Left out: SN89 `InfiniteQuant_` (looks right, but neither its bio nor a page we can open links it to the project), SN33 `ReadyAI_` (sold the subnet in December), SN52's parent company, and founders' own accounts.

## Tier List: every coin has its logo, from our own files (Dec 31, 2026)

- Jesus: "All coins should have logos". The logos came from CoinGecko's picture host one by one; 83 of the 1,443 coins the search knows had no picture at all, and any other could stay a letter when that host was slow or shut.
- `node --experimental-strip-types scripts/refresh-tier-logos.mjs <work folder>` fetches CoinGecko's own picture for every coin and draws it at 160 px into `public/swarm/coins/tl-v1/<CoinGecko id>.webp`: full squares the page cuts round, a see-through mark on a plain light or dark ground with air round it, so nothing is cut off and no pale ring shows. Two coins CoinGecko has dropped (GRX, XTUSD) left the search, and those of today's 1,000 largest it lacked joined it: 1,599 now, largest first.
- The folder is served with a year's cache: changed pictures need a new `VERSION` in the script and `OWN_LOGOS` in engine.js.
- Lists saved or shared before still open; the page swaps in our logo for every coin it knows. A coin found by a live search that we don't have still uses CoinGecko's picture.
- `public/brand/coins/` holds the same six logos for martinezaccess.com's old home page, which sends `/swarm/coins/*` away. tests/coin-logos.test.mjs holds that no coin is without a file.
- The crypto Bubbles showed one of their 100 coins (MAGMA) as text: a large coin they have no file for now takes the Tier List's (`lib/hub/moreLogos.ts`, written by the same script).

## A signal's card on the chart shows the whole post (Dec 31, 2026)

- Jesus: "signal text gets cut off a bit when you scroll over bubble". The card at a trader's picture on the chart (`SaidCard`, Signals.tsx) held two lines; it now holds the post. Over 160 characters it is wider (up to 480 px).
- A card taller than its chart grows up over the rest of the tile (`fit`). Only a post too long for that too ends in "…"; the Signals tile has it whole.
- The trader's name is no longer shortened on a phone.

## Who is behind the big wallets, and what connects them (Dec 31, 2026)

- Jesus: "go through top wallets on each subnet & tried to find connections to each wallet, who they're from / Are we missing any team wallets, whales, funds, etc."
- **What was read.** The ten biggest wallets of every subnet and the 150 biggest whales: who put the first TAO in each (the block its account began in, and that block's transfers), subnet tokens that went straight from one wallet to another (74 days of the past year side by side, then the exact block and its events), and which wallets buy and sell the same subnets at the same moments (the same 74 days, and the exact blocks of the last 28).
- **Likely teams** (`LIKELY_TEAM`, whaleNames.ts). A subnet's own team wallet put the first TAO in it, or sent it at least half of the tokens it holds. Only one of the subnet's ten biggest that holds next to nothing else counts: every wallet a team began is like that, against half of the other big ones. Still only "Likely": nobody has confirmed whose they are, and an early buyer can look the same. A likely team with nothing locked counts again as a whale that could sell (since Dec 29 it did not): it is a guess, and a guess must not lift a subnet's score.
- **Lium payments** has a name because Lium gave the address itself on X.
- **Linked wallets** (`lib/hub/walletLinks.ts`, the readings in `walletLinksSeed.json`). Under a wallet's holdings: which others trade as one with it, who sent its first TAO, and big token transfers. Two wallets trade as one when a third or more of their trades are within five minutes of each other (six at least), or when the same wallet put the first TAO in both and they changed the same subnets in the same weeks. The lists say "1 of 8 linked wallets". It says what the chain shows and never who owns them.
- Left out as they link nobody: exchanges, the bridge, and wallets with 4,000 deeds or more that are no team's and no validator's (a service many people use).
- `/swarm/api/hub/whales/links` is for members and gives the whole list, once a visit, so the address somebody opens never reaches us.
- Not found: xTAO and TAO Synergies hold their TAO with a custodian and have not published an address. The funds that put a name on the chain themselves (Yuma, tao5, Crucible Labs, General Tensor and others) had it already.

## Wallets open at once, and a crash fixed (Dec 31, 2026)

- Jesus: "What other data can we get to make this website even faster". Measured first: the free pages answer in 0.1 to 0.5 s, so the wait is where a wallet's past is read from the chain. A member's own wallet took 6.4 s on a first visit, the big whales 11 to 35 s and hundreds of questions.
- **Who did something on which day** (`packList`, deeds.ts; `/swarm/api/hub/deeds/w<n>`, 32 days in each, about 100 KB). The page asks this first, then only for the notes of the days the wallet is in, and asks the chain nothing about the days between. A first visit now takes about 2 s.
- **The big wallets' past comes with the site** (`data/books/whales.bin.gz`; `lib/hub/whaleBooks.ts`, `_member/whaleBooks.ts`, `/swarm/api/hub/whales/books`). It is what the page's own reading of them ends up with, kept once for everybody. A whale in it opens in about half a second; only what it holds now and what it did since are asked for. A wallet that isn't in it is read as before, and a member's own never comes from it.
- Both files are the same for every member and are for members only: which wallet somebody opens is looked up in their own browser and never reaches us.
- Made by `scripts/build-whale-books.mjs` (`read`, then `pack`). `pack` leaves readings out only where the page would ask for nothing more and say the same without them, and reads every book back out of the file to check. A book stays right as it ages, but what came after it is read from the 90 days of notes: **make the file again before the end of March 2027.**
- The file goes out packed and the browser opens it: Next takes a `Content-Encoding` header off every route's answer.
- What a book could not explain is not looked for again on every visit: the page reads on from where the book ends (`settled`, past.ts). One busy whale asked 706 questions each time and was not done after 25 seconds; it takes under one now, with none. `pack` takes only wallets that were read to the end and names the ones it leaves out.
- **The crash.** Since this morning a wallet with about 1 TAO or more lying loose and a trade between two kept readings could take Portfolio or Whale Watch down on a second visit. Held amounts are kept to nine digits and loose TAO to the last one, so what was staked came out a speck below zero and `pointsOf` looked for a point before the first. Both ends are held now (walletBook.ts), and tests/hub-trades.test.mjs has the case.

## The chart puts itself together out of blocks (Dec 31, 2026)

- Jesus: "have it assemble block by block in a cool animation so it doesn't look plain / If that doesn't bloat any more time". It takes the place of the empty box with a thin bar on Portfolio, the Terminal's Portfolio tile, Whale Watch and the first visit's example (`portfolio/_components/Blocks.tsx`).
- While the wallet is read, grey blocks fall and pile up, about as high everywhere: it says how far the reading is, and never looks like a chart before there is one. When the line is known, line and numbers stand at once and the same blocks run into the line's shape behind them, turn green or red, and melt into it: about a second.
- Nothing waits for it. On a phone slowed four times the line stood after 0.65 s without it and 0.68 s with it (eight openings each, in turn).
- A wallet that needs no reading shows at once. Who asked their phone for less motion keeps the bar.

## Bugs looked for on every page and in the server's rounds (Dec 31, 2026)

- Jesus: "Maybe continue to scout ways to optimize" and bugs. Every page opened on five screen sizes, signed in and out, and with the clock set past New Year; the Terminal's and the server's code read line by line. What was found, and what holds now:
- **Lost signals.** A signal was marked as told before it went out: when the store answered late, nobody got it. Now a server says "I'm telling it" for 50 seconds, tells, and then marks it. If something fails on the way the next minute tells it, once. The same for a price a member set and for a holding's big move.
- **Good answers written over.** What a round could not read it took for "nothing there" and wrote its own few lines in place of a day's work: who writes on Discord, how active each team's code is, the candles' history, the traders' posts. X would have been asked, and paid, for every account again. `sureReady` (ready.ts) fails instead; `takeReady` stays for whoever only shows it.
- **The store's commands** (Upstash's free plan: 500,000 a month, each one in a pipeline counts). The estimate of Dec 30 further up, 210,000 to 270,000, was too low: the subnets' facts alone took 163 commands every two hours, one for each subnet. `putMany` writes them in one: a round with all 139 went from 193 commands to 33. By count the clocks take about 270,000 a month now, and one Terminal left open day and night about 140,000 more.
- **A round is taken once in eight minutes** (`takeRound`, clock.ts). Anybody may call `/whales/tick`, and each call did the whole round's work. A second one gets `"soon": true` with how things stand.
- Ditto's calls are taken when two come at once on a server that just started. A whale move Discord took is not told again after six hours, nor when the note of it failed once. A price level is not checked against a subnet price from before the chain stopped.
- **A node with too much to do** says so with a normal answer and code -32005. It was read as "no such block" or "no price". Now the next node is asked, and the first once more a moment later.
- **The live block line** moves to a second node when nothing came for 40 seconds or the line dropped.
- **TAO price, "This month"** was blank on a month's first day until its first daily candle was read, so from 7 PM ET on the last evening. It counts from the last day's close until then.
- Smaller, on the Terminal and Subnets: a chart that could not be refreshed keeps its candles, the first questions of a page give up after the same time as later ones, a drag ends when the mouse button was let go outside the window, the clock is right at once when a tab comes back, Money flow shows the subnet that was tapped, and the list's small candles are not drawn again every second.
- On a tablet the chart's "High" and "Low" stood right against their numbers, on two lines. One line now, and a phone keeps its own.
- `tests/hub-store-slow.test.mjs` plays a store that fails or answers late against all of this.
- **A wrong profit after "sold most, kept some, bought again".** A sale of as many tokens as were ever bought was taken for a sale of all, also when rewards had made more of them and the rest stayed. The rest of the book was then made to fit: a sale's profit of 17 TAO showed as 2, a second sale was missing, a later buy had the wrong size. `emptied` (walletBook.ts) asks first whether what follows needs what was left.
- **The same where a wallet's known time begins.** What the wallet sold before it had bought as many, it had: that was taken for rewards. Held against the chain's own event of each trade, in the books of 113 big wallets with 16,000 trades: 114 trades had a wrong number of tokens, now 44, of which 36 are worth nothing; 40 were missing, now 9. A profit is said less often where part of the tokens came from a time nobody read.
- A wallet whose first reading failed is read at the next short question (20 seconds), not after two minutes. A wallet taken out leaves neither its address nor its trades in the browser. "Best day" and "Worst day" name the chain's day (UTC), not the evening before. `tokensAt` looks one coin up in a big wallet's book instead of building all 140 for each trade.
- **More whales' past in a smaller file.** `data/books/whales.bin.gz` holds the wallets of the Whale Watch page's list, where it held 26. Like stands with like in it (whaleBooks.ts): all blocks, then all amounts, the highest bytes first. Two fifths smaller, nothing lost. A browser keeps it a week, so a new file needs a new number in `FILE` (_member/whaleBooks.ts). On a slow line an opened wallet waits six seconds for it and is then read from the chain, while the file goes on coming for the next one.
- **Tokens somebody sent are found sooner.** What a coin may have earned was counted over the whole time between two readings, also where it was only bought near the end: tokens sent in then passed for rewards, and the profit was too high (122.8 TAO where 87.2 was right, in a made-up wallet with the chain's rules). Now only what was held earns, and only while it was (`leftOf` in walletBook.ts). And a coin sent in is looked for to its block from 6% of what is held of it (was 20%), or when it's worth 1% of the wallet, as its price may have doubled since. 10 of 131 real wallets ask 3 to 16 readings more for it, the rest none.
- **Older iPhones.** The Venice page never went live before iOS 17.4 (`AbortSignal.any`), and before iOS 17 the phone menu stood open over every page, as a browser lets go of a whole rule when it doesn't know one name in it (`:popover-open`). Every page was then opened with those functions and that name taken away: no errors. The Terminal's subnet menu and the phone menu don't open there; the tabs do all but sign out.
- **Sign in twice at once.** With two tabs at Whop, the first one back took the second one's cookie with it, and neither got in. Now the second one gets in. And someone the subnets' pages sent to Whop, whose membership ended, is told so on the sign-in page; the free subnets page said nothing.
- **Venice's months** end where the announced ones do (December 2027), not at the end of next year: with the new year, twelve months of 2028 would have come up by themselves.
- **Tier List, Post on X:** a browser lets a page open a tab only soon after a click. When the picture took longer, "Opened X" was said and nothing opened; now one more click does it, as on phones.
- **Bittensor's announcements are news (Jan 1, 2027, Jesus: "Bittensor announcement went onto signals tab" / "Should be on news"):** the News tile left them out whenever a Signals tile was on the screen, which showed them instead. Now News always has them under All and Posts, as soon as the signals come (one reading, `sources-signals.ts` getAnnounced), and Signals holds the traders' posts alone; an announcement sent on into a signals channel is no signal either (`signalOf`).
- **The prices a day, 7, 30 and 90 days ago held against the chain (139 subnets, 656 prices):** all but a handful within 0.1%; the three far off (SN57, SN108, SN116) began trading just after that moment, and the page starts at their first trade.

## The whole site looked over again (Jan 1, 2027, overnight)

Jesus: "continue to optimize the page throughout, look through the cracks, everything".

**A new version goes out while a page is open.** The files of the older one are gone by then: the quick look never came again, and a wallet pasted into the search took the page down.
- Every answer under `/swarm/api/hub` says which version gave it (`next.config.ts`, header `X-Site`), and the page knows its own (`app/(swarm)/layout.tsx` `VERSION_JS`, kept in `window.swarmSite` before Next takes the name off `<html>`). A page that sees another one loads itself again when nobody is using it: hidden for two minutes, or not touched for ten, and no window open and nothing half typed (`lib/hub/newer.ts`).
- A page that breaks loads itself again, the second time without what it kept to be quicker (`QUICK`: never wallets, stars, names or layout), and only then says so (`swarm/error.tsx`). Each panel of the Hub stands in its own `Safe`, so one of them can't take the rest along.

**Numbers on members' pages.**
- The chain stood still on Dec 30 for 3 h 46 min (the last block before it 9,833,943 at 06:22:48 UTC; the next at 09:50:36, then 19 minutes of slow ones). Times worked out from block numbers at 12 s each were that much late for everything before it: shorts' opening times, a subnet's start. `lib/hub/blockTime.ts` knows the stop.
- New subnets and the shorts map showed the change in TAO while the page was in dollars.
- Crypto: before noon UTC the "7 days" began at a close little more than six days back.
- The subnet heatmap counted subnets that don't trade yet.

**Tier List** (`engine.js?v=4`). Moving one coin on a friend's list wiped your own saved one. The friend's is kept under its own name now (`swarmTierListShared`, with its link), two open tabs follow each other, a link pasted into an open page opens, and a browser with no room says so once.

**The code a visit came with** (`?a=` and `utm_*`) was only on the page it came to: one click inside the site and the affiliate lost the sale. It stays for the visit (`_member/joinLinks.ts`, session storage `swarm-from`), on every Join button, in the checkout on `/join` and on its "Pay on Whop".

**Free pages.** The price page left open asks for its newer copy (its day was counted from a day before it was opened). The burns page, drawn while a day was still being read, is made again in ten minutes instead of a day later. Venice's open month has today's rate.

**Phones.** The chart fills a phone held sideways; no room over Trending's first row; the chart's line fits 320 px. Names for screen readers on the unit switch, the tier list and the time frames. Copy works in apps' own browsers (`_member/copy.ts`).

**Nothing moves while it fills** (measured on a phone four times slower, 10 Mbps). Portfolio's chart came up, went back to blocks as a coin sold in between turned up without its prices, and came again, with everything under it jumping 122 px: a line that stood stays (`useBags.ts` `stood`), and the numbers still to come have their room. The Terminal's waiting shape had no row of tabs on phones, so the whole page hopped.

**A part that breaks stays in its own place.** Every chart (`CandleView.tsx`), every window (`Window.tsx`) and the Portfolio's line stand in `Safe`, as the Terminal's tiles and the Hub's panels did: it says so there, with "Try again", and the page goes on.

**Discord on the subnet pages.** 90 pages had no link, and seven led to an invitation that had run out. Now: the team's own while it works, else the subnet's channel in Bittensor's Discord (`subnetDiscord.ts`), where it stands under the subnet's own name. The list is made by `scripts/refresh-discord-links.mjs` (about a minute); do it again once a quarter. A subnet that takes its number later isn't on it and shows only what it names itself.

**Price, Venice and Gamma open lighter.** They wrote their numbers with the browser's own number writer, whose first use took about 45 ms of a slow phone's first second. Now `num` of `format.ts` does it, as on the members' pages; every word on the three pages stayed the same. `tests/hub-format.test.mjs` holds it.

**The early bird goes on (Jan 1, 2027).** Jesus: "And it's still $49 to catch some stragglers". Our pages had turned to $99 at midnight ET while Join led to the $49.99 page. Every page says $99/mo struck and $49.99/mo early bird again, `/join`'s own checkout sells the early bird plan again, and the terms and the refund page no longer name Dec 31. No end is named, for he gave none: `SALE_END_UTC` in `lib/hub/sale.ts`, `END` in the pitch page's head script and in `scripts/build-swarm-site.mjs` stand at 2100. When he names one, that moment goes into those three (and `tests/hub-sale.test.mjs`, `tests/swarm-checkout.test.mjs`), and every page turns by itself.

**The 30m chart goes back weeks, not a day (Jan 1, 2027; the files reach Oct 3, 2026, 90 days).** Jesus: "a Zils chart only has the last day of info on the 30m and I'm expecting to be able to scroll past further back". The server had the last day; what was older each browser read from Bittensor's archive node, which stops a reader after about two days of half hours, and sooner one whose wallet it has just read. Now every subnet's half hours are ours, in three rows that meet (`lib/hub/halfHours.ts`): files of the 90 days before they were made (`public/swarm/half`, `scripts/build-half-seed.mjs`, about two hours of reading), each whole day since in the store (`sources-half.ts`, by the clock), and the last 28 hours in the chart's own answer. A candle opens where the one before it closed, and its volume is told to the block. The browser still asks the archive for a half hour that is missing. TAO's own 30m candles go back as far (`30m-old`). The same readings put the 1h chart's bars under the right hour: since the chain stood still on Dec 30 the hourly counters fall some way past the hour, and a bar stood under the hour after it (`ownBars`, the past day). What was traded in the 28 hours before the files' end comes with their index, so the server asks the archive for nothing older than that. Make the files again with the whale books, by the end of March 2027. The 1m chart still reads the blocks itself, a day back at most.

**Venice: $300M a year (Jan 1, 2027).** Jesus: "Have u been updating the venice ai section of the website? /venice / They recently announced $300m ARR". The chain's numbers and the price there keep themselves current; what Venice says (`REVENUE`, `SAID`, `AI_TOKENS` in `lib/hub/venice.ts`) is put in by hand and stood at Nov 24's $200M. Added: Dec 31, 2026, from Erik Voorhees's own post. The committed days were read again the same day.

**The price follows Whop: $69.99 a month, and `/join` is gone (Jan 1, 2027).** Jesus: "i just increased whop pricing, can u check and update the site to match all of hte new info on whop?" Whop's page (same address, now called Swarm Inner Circle) sells $69.99 every 30 days with $139.98 struck and "Save 50%", $670 every 365 days, and "1 Year (Crypto)", $670 once for 365 days. The front page, the closing box, Affiliate, the terms and the refund page say that. Members who joined at $49.99 keep it, as the terms promised. $99 and $850 are gone everywhere. Whop's FAQ changed the same evening: "the price is going up to $99.99/month. Join at today's price and keep it as long as you stay subscribed." So the terms give that to everybody on a monthly plan, and `REGULAR_COPY` (what follows `SALE_END_UTC`, no day named yet) is $99.99. Then: "I actually don't like the /join page at all. I think the main page joinswarm.ai is fine". The pitch page and the checkout inside it are off the site, with their scripts, the 3D library and their tests (about 1.4 MB); `/join` leads to the front page and keeps its query, so `/join?a=name`, the affiliate link members have shared until today, still pays them: the front page hands the code to its Join buttons, and they to Whop. The Affiliate page now gives `joinswarm.ai/?a=name`, and the New Year page's logo leads to the front page. On previews `/swarm` is the front page. So a price change on Whop now touches `lib/hub/sale.ts`, the terms, the refund page and `PRICES` in the build script, and no plan number of Whop's is left in the code. The privacy page still describes the checkout and the video that stood on `/join`: its words wait for Jesus.

**Venice page: new paid plans and AI credits by day (Jan 1, 2027).** Jesus: "Isn't there a place to get venice stats on ai tokens, etc.?", then "Build both panels". Two half-width panels after AI tokens a day: new paid plans a day, and AI credits bought a day in dollars, 90 whole UTC days each (45 on phones), with the past week's average and how it compares with the first week shown. Source: VeniceStats (venicestats.com, a community site, credited with a link on both panels and by name in the footer), `/api/burns-timeline`, no key, one request every six hours by the server (`hub-venice-paid-v1`); the visitor's browser never asks it. It counts Venice's burns apart: each new Pro, Pro+ or Max plan (since Apr 12, 2026) and every $100 of credits (since Jul 17, 2026). Our own chain count has only the two together, and agrees: 1,041,865 against 1,044,855 since April, 0.3% apart (`tests/hub-venice.test.mjs` holds the days to 8% and the whole to 1%). Days up to Dec 31 are committed in `veniceSeed.ts` (the same script renews them), so the panels stand if VeniceStats does not answer. Their "90d" answer starts at this hour 90 days ago, so its first day is a part of a day: Oct 3 came in as 626 plans where it was 2,348, which the first picture showed. The first row is never taken, and an answer with a day a quarter under what was known is refused. Left out: DIEM use, and AI tokens a day, which VeniceStats does not have.

**No 7 day refund on a year (Jan 1, 2027).** The refund page gave a full refund within 7 days on a yearly plan, written for the $850 year nobody could buy; Whop's FAQ says a period that has started is not refunded. Asked which, Jesus: "Drop the 7 days". The page now says the same for a month and a year. A charge made twice or by mistake (14 days) and any refund the law requires stay. Years bought before this went live were sold with the 7 days on the page.

**TrajectoryRL (SN11) is called Stator (Jan 1, 2027).** Jesus: "Trajectory RL is now Stator subnet". Its team said the same that day, and the chain has the new name, site, GitHub and logo. Changed here: its words (a marketplace of sealed computers and GPUs for AI agents, told from its own posts), its two words in the lists ("Agent cloud"), its X account's name (the same account, so its picture is read again), and our own copy of its logo. The old address `/subnets/11-trajectoryrl` leads to the new one.

**The Terminal's tiles are moved without a mess (Jan 1, 2027).** Jesus: "when I click and drag makes everything really messy we need to fix this when I move it spazzes out". The board was sorted again at every step while a tile was still in the hand: one trip round the board re-sorted it up to 44 times, the other tiles went 77,000 px and holes opened. Now nothing else moves while a tile is held. It is smaller in the hand, an outline shows where it lands, and the board changes once, when it is let go; Escape puts it back. What the board becomes is worked out in `lib/hub/tiling.ts` (pure, `tests/hub-tiling.test.mjs`): always full, no new rows, as few others moved as can be, and the same place under the pointer always gives the same board. A short tile let go on a tall one shares its room; a corner takes from what lies beside it and gives it back; what was beside a removed tile takes its place; a new tile takes its room from the one that can best spare it, the chart last. Boards sorted by hand before, with holes, close them at the next change. While the screen is arranged only the tiles' names show. The quick look card does not open for a subnet that came under a mouse that stood still.

**Subnets in the Tier List (Jan 1, 2027).** Jesus: "can you add subnets to the tier list as well you already have the data from terminal". A "Subnets" chip stands after Top 20: the largest 19 first, "Show all" opens the rest, and the search finds one by name or number ("Chutes", "SN64", "64"). The list is the site's own public one (`/swarm/api/hub/subnets`), so names, logos and order follow the chain by themselves, in saved lists and shared links too: both keep only the number ("SN64"), and every subnet fits in one link. The coins' index had 38 subnets from CoinGecko, some under names they had long ago; ours take their place (`dropOldSubnets`). Under a subnet stands its name, not its number. A list of subnets alone is called "My Bittensor subnet tier list" in the picture and the post. Logos that are black lines on nothing get a light round under them (`needsLight`), on the page and in the picture. The engine is `?v=5`.

**30% off, not 50% (Jan 1, 2027).** Jesus: "its not 50% off base price is $99 so its more like 30%". The price box had copied Whop's page, which strikes out double the price. It says 30% off now, $99.99 struck out, $69.99 a month (`lib/hub/sale.ts`), and the test works the percent out from the two prices. Whop's own page follows when its struck percentage is set to 30 there.

**PnL cards (Jan 1, 2027).** Jesus: "can you add pnl cards for trades that we make entry and exits". A share button stands on every sale whose entry is known (Recent trades) and on every holding, on the Portfolio page and in the Terminal's tile. It opens a card: the subnet, the percent, the price line between the buys (B) and the sell (S), entry, exit, how long it was held, and staking rewards where they made half a percent or more. Share on a phone, Copy on a laptop, Save on both.
- The percent is the row's own (`walletBook.ts` `lotsOf`: each sale remembers what its tokens had cost in TAO and dollars and since when). The amount is left out until the member switches it on: a card is for others to see. It is drawn in the browser (`portfolio/_components/pnlArt.ts`) and we send it nowhere.
- Six looks to pick from, remembered in the browser: the honeycomb and five pictures made for it with Higgsfield ("Have a cool set of images about Bittensor TAO generated for the pnl cards"). They are black and white files (`public/swarm/pnl/v1`, a new picture needs a new folder) lit green for a win and red for a loss. The picture has its own corner; the trade is read on plain black under it ("the actual trade is difficult to see over the graphics").
- The QR code stands right over "joinswarm.ai" and is the member's own affiliate link ("have the QR generated be linked to their affiliate"): `joinswarm.ai/?a=` and their Whop username, which the front page's Join hands to Whop. The name is asked of Whop as on the Affiliate page (`_member/myName.ts`, now shared by both); when Whop doesn't say, they type it once and their browser keeps it. Nobody can save or share the card before its code is theirs. The code is made by `lib/hub/qr.ts` (level M, no package), checked square for square against another maker and read back at 500 px wide after heavy JPEG.
- **Pointing at a candle moves nothing (Jan 1, 2027).** Jesus, of the chart in Portfolio's window: "when i scroll over the
  chart on portfolio it adds like an extra layer of text that drags it down a bit". The line over the candles says more with
  one pointed at, and wrapped onto another row. Now it takes as many rows as at rest, by the chart's own width (`.cc` is a
  container): one from 640 px, with O, H, L, C and V for names under 960, and two in a window. Phones had fixed rows already.
- **Not known is not none (Jan 1, 2027).** Jesus: "randomly showed me new subnets on news instead of the news then i
  refreshed and news was back". A server that had just woken up and got no answer from the store said that there was no
  news, and the page put that in place of its list; what was left were the new subnets, which come with the page. Now the
  News and Signals routes answer 503 while they don't know, and 204 while a piece is missing, so the page keeps its list and
  asks again (after 3 s with nothing on the screen), and the new subnets are never shown alone.
- **Who locked tokens (Jan 1, 2027).** Jesus: "can we have something that tracks major conviction locks for subnets as well, major ones". Whale Watch has a Locks view (new ones worth over $50,000, the biggest that stand), a major one stands in the News tile (also live, as its block comes) and in the subnet's Latest news. `lib/hub/locks.ts` has the rules, `sources-locks.ts` the readings. The chain says who has a lock, not when it was made, so new ones come from the events of the blocks that are read for the trades anyway (`locksIn` in `tape.ts`, field `locks` of the trades' book), and what came before from `lockSeed.json`. A team's cut of each payout that locks by itself is no news and is left out (its event is in the block's start, not in a transaction). Right before a release that is the first to note them, `scripts/build-lock-seed.mjs <folder> 1` fills the gap since the file was made; the same if the book gets another name.
- **A chart stays on the time frame that was picked (Jan 1, 2027).** Jesus: "I'm not a fan of it switching to different time frames on my charts / I want it to stick to the 1m if im on it". Three things changed it by themselves: zooming out (`zoomed` went to longer candles, and on 1m the first turn of the wheel did, as only 45 minutes were read by then), a tap on a signal (`frameFor`), and every other chart, which opened anew on its first range each time. Now only the menu sets the Terminal's frame; zooming stays in it, a signal keeps it and only opens wider where its moment fits (`opensWith`, up to 90 candles), and a second chart starts on the first one's. The other candle charts remember the last pick per kind in the browser (`subnets/_components/span.ts`, keys `swarm-span-*`); one that lacks that range falls back without writing over it. A subnet's minutes zoom out to 120 at most: older ones than 45 are read from the archive node, some four seconds for those. On a phone, a pinch with one finger on the chart's prices no longer swipes to the next tab (`useSwipe`).
- **The 1m chart has its past at once (Jan 2, 2027).** Jesus: "scrolling on the timeline takes some time to load on the 1m, etc. can u make it faster". Every drag back on 1m waited 2 to 7 seconds (one over 9): the browser read each older minute from the archive node itself, which lends about 95 reads a minute. Now the minutes are ours: by the clock (`minuteTick`, `sources-minutes.ts`, every twelve minutes) all subnets' prices of the blocks since the last time come from the public node, one call a block for all of them, and lie in one hash of the store (`minutes`, an hour of one subnet a field, 50 hours, about 10 MB, three commands a turn). `lib/hub/minutes.ts` has the format: five prices a minute (every block) and what was traded in it. A browser with a 1m chart open gets its subnet's two days in one small answer (`/swarm/api/hub/minutes/<n>`), reads the newest 45 minutes from the chain itself as before, and asks the archive only for a hole. TAO's two days of minutes come with them, no longer with the first drag. 1m zooms out as far as the other frames. `data/minutes` holds the day before the release (`scripts/build-minute-seed.mjs`: `follow` and `back` read, `write` makes the files); two days after it nothing asks for them, and they may go at any later release, with their line in next.config.ts. The one wait left on 30m (six seconds around Dec 30) was the hour after the chain's stop, which our files have one price a half hour of: `hadOf` no longer asks for more.
- **What made members wait (Jan 2, 2027).** Jesus: "let's optimize teh site overall and find pain points that are consuming time". Every page, every tab of the Terminal, seven whales and a wallet's first look were timed on a slowed phone and a laptop. Pages, tabs and time frames were fine (0.1 to 0.7 s). Three things were not. (1) **A subnet's trades** waited 1.2 to 1.9 s whenever the book was over four minutes old, and by the clock it grows only every twelve: the blocks since were read before anything was answered. Now the page asks with `?known` and gets what is known at once (`late` says that blocks are missing), then asks again for the rest, and `joinTrades` takes nothing off the screen while it does. The address without it answers as before, for pages that were open. (2) **A wallet's first look** loaded 3.95 MB of notes: the days are kept packed for reading one wallet, which gzip can't make smaller. `wireDay` and `wireList` in `lib/hub/deeds.ts` lay the same numbers out in columns, and `/api/hub/deeds/z<day>` sends that as gzip: 2.6 MB, and a look into a day takes the browser a quarter of the time. Same file for everybody, still no address in any request; browsers without `DecompressionStream` ask for the old ones. (3) **The short sellers' breakdown** answered 503 to everybody while one of the biggest had a short the chain refuses to close (`CloseInsolvent`): a refusal has four bytes of reason of which the codec keeps one, and the check that every byte was read took that for a broken block (`refundOf` in `shorters.ts`). A more frequent clock was left out: every minute is about 475,000 commands of the store a month.
- **The same thing says the same everywhere (Jan 2, 2027).** Jesus: "why is trending different from big moves trending fix that too / this section too seems a bit messy". (1) **Trending** had one rule and two lists: the Trending page hid thin markets behind a switch, the Terminal showed them, and each had its own name for it. Now both draw `trendLists` (`lib/hub/trendPage.ts`): what people trade first, the newest move on top, then a quiet "Thin markets" group; nothing is hidden and the switch is gone. (2) **Analytics**: all 16 panels went through one set of rules. Sum of subnet prices and TAO price are real candles at every range, Largest subnets are ten cards with 30 daily candles, stake flow's two sides share one scale, captions say what a tile's size means, and label lines that repeated the title are off. (3) **Numbers**: a subnet's own page, Compare and the score table kept the market cap and dollars of the copy they were made with while every other page moved them with the live price. `useRate` (`subnets/_components/say.ts`) is TAO's price now for all of them, and a tile marked `grows` moves with the subnet's price. (4) **News**: Discord messages are off until the member turns them on (`_member/DiscordNews.tsx`, kept in the browser). (5) **Whale trades** count as news from a size that goes with the pool (`whaleBar` in `lib/hub/whales.ts`: a 180th of it, at most 1,000 TAO, which is where Lium and Chutes stand); starred wallets always count, and phone alerts and the Discord feed go by the same bar. (6) **No signal**: a tap on another page took the one on the screen away and left the browser's own error page. `_member/NoLine.tsx` holds the tap, says "No connection", and everything that failed meanwhile is asked for again the moment the signal is back. Looked over again the same night: the browser's word for "offline" is checked with one small file of ours (`_member/line.ts`), for some VPNs make it wrong and the live prices then stood still; without a signal only what would leave the page is held, so picking subnets to compare, the quick look and the search still answer; a subnet whose news is all on Discord keeps the switch that shows it; whales are not told to Discord while the pools are unknown; the team's locked amount goes by the live price; and no file a browser gets has a lookbehind in a pattern (an iPhone before iOS 16.4 throws the whole file away; News and every subnet page had one). The Analytics footer stands at the bottom and no longer jumps, and a subnet that doesn't trade yet says so.
- **A day at a glance (Jan 2, 2027).** Jesus: "Continue to scout for optimizations and visual upgrades overnight". (1) **The Terminal's list** has each subnet's past 24 hours in candles on every side (`.bd-sh` in `Board.tsx`, `Shape` with `by`: three hours a candle, as 24 in 40 px are scribbles). They are in the money of the percent beside them: `TrendRow.day` in TAO, `dayUsd` in dollars. In a narrow list they stand on the price's line, so no name is cut for them. (2) **The Portfolio** on a laptop has `DayMap.tsx` beside the chart: what is held as tiles, as big as what it is worth, green or red by the day (`squarify`); phone rows say the same already. (3) **Subnet pages** on a laptop: the score in two columns where its box is 800 px wide or more, longer bars for the biggest wallets, a chart as high as what stands beside it, and the range's dot inside its bar at both ends. (4) **Venice** on a wide screen: a lower water line and a dark place behind the words, so the small numbers stand clear of the fire, which is as tall as before. (5) The share icon in the Portfolio tile stands beside the numbers, score chips have one dark ground, and the sign-in page's reel can be moved with the keyboard.
- **The windows, the search and the whole screen (Jan 2, 2027).** From the same night. (1) **Every window** (`_member/Window.tsx`) opened with an empty line above its title. Now the title (`.mw-top`, the first thing in each) stands on the close button's line, stays there while the rest scrolls, and has one size everywhere; with a way back, Back and close have a line of their own. On a phone a pull on the title closes it too. A new window needs a `<header className="mw-top"><h2>` as its first child. (2) **The search** (`finder.css`) has the same look: one dark card, the field beside the close button, no ring and no title, and the numbers in a column. (3) **The Terminal's list** has its candles under each other (the last column is 56 px at least), and ages are short everywhere on Trending: "29m ago", "4h ago". (4) **A chart with the whole screen** opens with twice as many candles of the same frame (`wide` in `useTravel.ts`), not with the same ones twice as fat; of minutes and half hours only when most of the older half is there.
- **A phone turned on its side, and the Subnets page's picture (Jan 2, 2027).** From the same night. (1) **Turning the phone with the Terminal's chart open** gives the chart the whole screen (`useTurned.ts` brings it there, the landscape block of `terminal.css` makes it as tall as the screen): the tabs and the page's bar are a swipe away and the bar at the foot is gone; turned back, the page is at its top again. A touched candle's numbers stand in the place of the line with the name; before, they pushed the chart down, the same as on the Portfolio on Jan 1. (2) **The scale's prices** are whole or not there, never cut (`.cc-y span`). A candle's line of numbers fits at every width: words from 1,040 px of chart, letters in one line from 740, two lines under that; before, the volume at its end was cut on tablets and some laptops. (3) **The Subnets page's picture** opens with one sweep over all of it (`cf-sweep`). Each of its 139 candles had an animation of its own, and a browser gives every such part of a drawing a layer: 0.7 s of work on a slowed phone. Never animate transform or opacity on many parts of one SVG at once.

### Nothing cut, nothing on top of something else (Jan 2, 2027)

Every piece of text on every page and in every window was measured at up to sixteen screen widths (320 to 2,560 px): is it cut by its box, does it lie on another, does a number break at its minus sign?
(1) **Terminal's chart on a phone:** the line over the candles keeps its prices whole; the words or dates in front of them go where there is no room (`Said` in CandleView.tsx, terminal.css). (2) **Portfolio's rows on a phone:** the day and the staking share a line of their own. (3) **Whale Watch's six tabs** are 13 px under 410 px and slide on the smallest phones. (4) **Free Subnets list:** "7D" and "30D", and a change is whole or not there. (5) **Score table:** a name always has 144 px. (6) **The free pages' bar** holds all seven pages from 1,024 px. (7) The ledger on Burns and US macro at 320 to 350 px.
(8) **A change that rounds to 0.0% is gray everywhere** (`moveTone` in lib/hub/format.ts), as the Terminal and Analytics had it already; it was green on Subnets, Trending, TAO Price, Crypto and the charts.
(9) **The same check with prices in TAO, and with every Terminal tile at its smallest:** the word " TAO" goes where there is no room for it, never a digit (`Amount` in whales/_components/bits.tsx, `.u-tao`); Trending said "Cap" and "Low vol" without their numbers; the small tiles' rules stand together in terminal.css ("tiles as small as they go"). TAO by month shows the whole year in a narrow tile, its % in the corner.
(10) **A picture on a number:** in the Terminal's Portfolio tab on a phone the PnL card's button lay on the percent (the tile's own row padding beat `.pf-pics`). Its rows now stand as Recent trades does: what was paid under the name, the percent under the worth.
(11) **A small chart starts where its percent is counted from** (`spanShape` in lib/hub/subnetCandles.ts; 25, 15 and 31 candles for a day, a week and a month, the first one what was left of its hour or day): they began up to a day later, and a subnet up 4.5% in a week stood beside candles that fell from top to bottom. Compared for all 360 small charts of the tables: none says the other way now.
(12) **With a mouse, a browser's own scrollbars take room** (a test browser hides them: start Chromium with `ignoreDefaultArgs: ["--hide-scrollbars"]`). Nine widths from 1,040 to 2,560 px hold with them, in dollars and in TAO.
(13) **The Terminal's name list, after typing and Enter** ("Go" on a phone): the name had the focus ring, over the price on a phone. `data-quiet` holds it back until the focus goes on (NetMenu.tsx).
(14) **A share of their own on Affiliate and the PnL card** (`lib/member/rates.ts`): the percentage comes with the member's name from `api/member/link`, told to that member alone. The repository is public: a seal stands there, never who or how much.
