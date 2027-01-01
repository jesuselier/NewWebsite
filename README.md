# Martinez Access

Personal website for Jesus Martinez, creator of JM Crypto. Since December 24, 2026 its front page is the New Year offer for Swarm (below) and the personal homepage is at `/home`. Built with Next.js 16 App Router, React 19, and TypeScript. Production deploys from `main` to the Vercel project `new-website` at https://www.martinezaccess.com. The same project serves Swarm at https://www.joinswarm.ai (see below).

## Develop and verify

Use Node 24 (or Node 22.18+ for the native TypeScript feed tests).

```sh
npm ci
npm run dev
npm test
npm run lint
npm run build
node --check public/swarm/tier-list/engine.js
```

Browser checks should cover desktop and phone navigation, every page, video images and links, the homepage Start here links and Attention Cycle disclosure, reduced-motion behavior, email copy feedback, and the tier-list flows below. The core pages are server rendered; the home and video pages refresh their YouTube feed every 30 minutes.

## Branding and content

`app/globals.css` owns the soft charcoal, slate, and muted JM cyan palette and responsive layouts. Jesus rejected the bright page background as uncomfortable on September 23, 2026; keep the site dark by default, including panels and hover states, with readable off-white and grey text. This website preference does not change thumbnail styling. Inter is the main font. The homepage adds Newsreader as an editorial display face for its headlines, loaded only on the homepage through `components/home/fonts.ts`; body text stays in Inter. The site focuses on JM Crypto; The Attention Cycle is currently paused. `/channels` redirects to `/latest` for older bookmarks.

`lib/site.ts` centralizes public links and dated audience statistics. The current business/contact email is `jmcrypto@wealthgardenent.com`, updated at Jesus's request on December 24, 2026. The September 23, 2026 public profile checks returned 40,000 JM Crypto subscribers (YouTube's rounded public count) and 322,735 X followers. These are dated snapshots, not live counters. Instagram is `@jesusmartinezbuilds`. Every page has its own canonical URL and metadata.

The story is grounded in Jesus's supplied video captions: his brother's leveraged-trading loss, the $700 Axie Infinity start, and mid-five figures through its breeding market. Do not imply those earnings happened in a week or generalize the personal outcome into a return promise.

The original press-kit Google Drive folder was unavailable. `/press-kit` now hosts four downloadable portraits, copyable bios, channel artwork, dated audience figures, contact details, a one-page PDF, and an all-in-one ZIP. `public/media/jesus-martinez-studio.jpg` and `jesus-martinez-portrait.jpg` are Jesus's original 1920x1080 studio photographs from his Camera Roll.

The landing-page introduction uses `jesus-martinez-city-portrait.png`, an AI-assisted crop and restrained color correction of Jesus's supplied New York nighttime photograph. Jesus requested a tighter crop and color correction after choosing the camera-facing city portrait. Keep the natural smile, eye contact, and visible skyline. The studio originals remain available. The candid professional portrait sits to the left of the homepage story text and also appears on `/about`, so his gaze leads toward the story on desktop.

`public/media/jesus-martinez-professional.jpg` is the original `C2_09680.JPG` selected from Jesus's supplied professional shoot folder on September 23, 2026. Source: https://drive.google.com/file/d/1zlg4FdtsuWOLd5-gnTlpZhqzc1W-z0cz/view (folder `16j5_T-xpDHJVKr27UzPVgFS5amWheSMw`). Original photographs are preserved; Next Image handles orientation and optimized responsive delivery. Check both portrait crops at desktop, tablet, and phone widths when changing their containers.

## Swarm (joinswarm.ai)

Swarm is Jesus's AI crypto trading community. Its free data hub is served from this project at https://www.joinswarm.ai/ (see `design-lab/landing/HUB-NOTES.md`; the bare `joinswarm.ai` redirects to `www` in Vercel, so `www` is canonical; `SWARM_ORIGIN` in `lib/swarm.ts` follows that choice).

The Terms, Privacy and Refund policy pages are static files in `public/swarm-site/`, with the fonts every Swarm page uses. They are built from the design lab copies in `design-lab/landing/a-core-glow/` by `node scripts/build-swarm-site.mjs`, which rewrites paths to `/swarm-site/...` and `/brand/swarm/...`, drops the preview-only Content Security Policy, adds the canonical URLs, the Vercel Analytics loader (`app/(swarm)/swarm-analytics.js`) and `swarm-site.js` from `design-lab/landing/swarm-site/`, hides the `[CONFIRM]` and `[Data needed]` notes and the draft badge (they stay in the lab copies for Jesus), then checks that nothing points at the lab, a CDN or martinezaccess.com and lists the notes still open. Do not edit `public/swarm-site/` by hand; change the lab copy and rebuild. The pitch page that stood at `/join`, with Whop's checkout inside it, was taken off on January 1, 2027 (Jesus: "I actually don't like the /join page at all. I think the main page joinswarm.ai is fine"); its lab copy stays in `a-core-glow/`, and git has how it was built (main at `2de38da`).

`next.config.ts` routes by host. On joinswarm.ai, `/` rewrites to the front page (`/swarm/front`), `/hub` to the data hub (`/swarm/hub`, below), `/terms`, `/privacy` and `/refunds` to the legal pages, and `robots.txt`, `sitemap.xml` and `favicon.ico` to Swarm's own versions (`app/(swarm)/swarm/robots.txt` and `sitemap.xml`); any other path that is not a Swarm asset or a Next or Vercel internal gets the Swarm 404 page, so site pages never render under the Swarm domain. On martinezaccess.com, `/swarm`, `/swarm/hub` and `/swarm-site/*` redirect to joinswarm.ai. `/join` redirects to `/` and keeps its query, since members' affiliate links had that address (`/join?a=name`). Preview deployments show the front page at `/swarm` and the hub at `/swarm/hub`, and `swarm-site.js` points its legal links at the files there. The site's share image is a route handler at `app/opengraph-image/route.tsx` and its icons live in `public/`, so their URLs stay `/opengraph-image`, `/icon.svg` and `/favicon.ico` and they are never attached to Swarm pages.

Swarm sells on Whop at https://whop.com/swarmai/earlybirdvip/ (the product is called Swarm Inner Circle there since January 1, 2027; the address kept its old name): $69.99 every 30 days, which is 30% off the $99.99 it goes back to (Whop's own page strikes a percentage of its choosing: its setting has to say 30%, it said 50% on January 1), $670 every 365 days, and "1 Year (Crypto)", $670 paid once for 365 days. Members who joined the early bird at $49.99/mo (November 23, 2026 to January 1, 2027) keep that price as long as they stay subscribed, and the Terms say so. The site says what that page says: when Jesus changes a price on Whop, change it in `lib/hub/sale.ts` (front page, the hub's bottom call to action, Affiliate), in the lab copies `terms.html` and `refunds.html`, and in `PRICES` of `scripts/build-swarm-site.mjs`. Whop's page is the only checkout: every Join Swarm button goes there (`lib/hub/joinWhop.ts`), and Whop sends buyers on to `/welcome`. The build fails if a legal page shows another dollar amount, "locked in", "Coming soon" or a Swarm plan's link. Whop's Apple Pay domain file is still served at `/.well-known/apple-developer-merchantid-domain-association` on joinswarm.ai only, for a checkout on the site if there is one again. There are no results, member counts or testimonials yet, so none appear.

The home page, https://www.joinswarm.ai/, is a free data hub of hand-built SVG charts (`app/(swarm)/swarm/hub/`, under its own root layout `app/(swarm)/layout.tsx`; no chart library): a Trending subnets panel (the subnets whose alpha price moved over 5% within one hour or four in the last day, newest move on top, live while the page is open: the rule in `lib/hub/trending.ts`, its prices about every 10 minutes from the public nodes in `lib/hub/sources-trend.ts`) with the next Fed decision and US CPI dates under it, and its own link in the sidebar, a Bittensor section read straight from the chain through Opentensor's public nodes in `lib/hub/chain.ts` (the TAO price from Hyperliquid's daily candles, with MEXC spot's before Feb 19, 2024 from the committed seed `lib/hub/taoEarly.ts`, the ten largest subnets over 30 days from the archive node, emission share with its USD a day at the TAO price, a deregistration watch and a compact subnet screener (32 px rows) with 1H to 1M changes, market cap, Vol 24h, Vol/Cap, liquidity, Root Prop, a Last 7 days line, on-chain logos and a price chart per subnet (`lib/hub/sources-subnets.ts`; Vol 24h and Root Prop are the chain's SubnetVolume and RootProp read at the archive blocks, `lib/hub/subnetFlows.ts`; logos and the 1D and 1W series come from our own cached routes under `app/(swarm)/swarm/api/hub/`), decoded with codecs built from the chain's own metadata by the two pinned `@polkadot-api` packages), The Attention Cycle (fixed facts in `lib/hub/attention.ts`), an Exchanges I use table (three fixed referral links in `lib/hub/exchanges.ts`, nothing read at run time), and a Join Swarm call to action whose sale state switches at 2026-12-04T05:00:00Z (`lib/hub/sale.ts`). Every chart answers one question in plain words, has hover, keyboard focus and a table view, and draws only data read by our own server. Every source is read on the server in `lib/hub/sources.ts` and cached with `unstable_cache` (10 min for the perp marks, TAO's price candles and the Bittensor snapshot, 1 h for the BTC daily candles and the archive history, Trending's whole hours of prices kept for good; never shorter than the page's revalidate, which Next lowers to the shortest entry the render reads); the page is ISR (`revalidate = 600`, every 10 minutes since Dec 15, 2026, to cut Vercel ISR writes; the prices still move every 5 s through `/swarm/api/hub/live`), so visitors never call a source. Pure transforms, chart layouts (`lib/hub/charts/`, `lib/hub/viz/`) and formatters live in `lib/hub/` and are tested in `tests/hub-*.test.mjs`. `HUB_FAIL=marks,tao,bittensor,bthist,sentiment` (ignored on Vercel) renders the "Unavailable" states locally.

To verify host routing locally, run `npm run build && npx next start` and request pages with `curl -H "Host: www.joinswarm.ai"`.

## Homepage

`components/JesusHome.tsx` sets the pacing: an introduction that says who Jesus is and what JM Crypto offers, with a link that sends new visitors to Start here; a curated Start here path; the story; the Attention Cycle; the latest uploads; the tier-list tool; and contact. Homepage sections live in `components/home/` with their styles in `components/home/home.module.css`. `ContactStrip` in `components/SiteSections.tsx` is shared with `/about`.

`lib/start-here.ts` holds the three curated long-form videos (perspective, research, interview) with titles, durations, and publish dates checked against the public video pages on September 25, 2026, plus a short note on why each is a good starting point. Keep titles exactly as published and re-check them if a video is retitled or replaced. The Attention Cycle's video link points to the first entry. The latest-uploads grid still comes from `getFullLatest(4)`, so Shorts stay excluded.

Motion is limited to a short entrance in the hero, one-time reveals on scroll, hover states, and the disclosure. `components/home/ScrollReveal.tsx` only hides content after hydration, never for visitors who prefer reduced motion, and never for anything already on screen, so the page is fully readable without JavaScript. Homepage copy follows the house rule of no em or en dashes.

## Media kit downloads

`lib/media-kit.json` owns the bios, photo descriptions, usage notes, and channel details. The public YouTube profile returned 3,817,819 lifetime views on September 23, 2026. The banner in `public/media-kit/` is the current public artwork from `@jm_crypto`, retrieved that day. At Jesus's request, the public kit omits photo-treatment labels and editing notes. Source provenance stays in the internal content data. Photo metadata respects EXIF orientation; the professional portrait displays at 4000 x 6000 pixels.

After changing kit content or the public audience counts in `lib/site.ts`, regenerate the PDF, text files, ZIP, and `lib/media-kit-downloads.json` together:

```sh
npm run media-kit -- --python /path/to/python
```

The builder requires Node 24 (or 22.18+) and Python with Pillow and reportlab. Omit `--python` to use `PYTHON` or the `python` command. All generated downloads are committed, so Vercel does not require Python. The ZIP contains only the four listed photos, banner, PDF, bios, official links, dated facts, and usage notes. Review the rendered PDF, copy buttons, individual downloads, ZIP contents, and phone layout before publishing. Audience figures are dated snapshots and need a fresh public-profile check when updated.

## Website analytics

Vercel Web Analytics is enabled for `new-website`. Open the private dashboard at https://vercel.com/jesuseliers-projects/new-website/analytics to see visitors, page views, traffic sources, countries, and devices. Select Production and the desired date range; use Hostnames to distinguish www.martinezaccess.com from Vercel aliases.

`app/layout.tsx` mounts `@vercel/analytics/next` once for every Next.js page, including client-side route changes. The Swarm pages load the same script as `/swarm-analytics.js`, which re-exports `/tier-list-analytics.js`. That static Route Handler uses Vercel's deployment-provided analytics configuration so the tool follows the same script and collection endpoints as the Next.js SDK, rather than relying on the legacy collector. Preserve both integrations when changing layouts. Its `beforeSend` hook removes URL fragments so shared coin rankings are not included in page-view URLs; no custom events or visitor identity fields are sent by the application.

Collection began with this integration; visits from before it cannot be reconstructed by Web Analytics. The Hobby plan supports traffic analytics but not custom events. Its current allowance is 50,000 events per month across the team and a one-month reporting window; exceeding the allowance can pause collection. Recheck Vercel's current limits before changing plans. No paid upgrade is required for this setup.

To verify after deployment: visit the production homepage, follow an internal link, and open joinswarm.ai/tierlist. Confirm the tracking script loads, check for browser errors, and verify those page paths appear in the Analytics dashboard after processing. Local Next.js development uses the SDK's development mode and does not send production page views.

## YouTube feed

`lib/youtube.ts` fetches JM Crypto's Atom feed and its Videos tab in parallel. `lib/youtube-feed.ts` reads the Videos tab's data without executing page JavaScript, validates and decodes entries, builds safe watch/image URLs, deduplicates uploads, and formats dates in America/New_York. Only IDs verified on the Videos tab or in the long-form snapshot may appear. Shorts are excluded. If classification fails, unknown uploads are withheld; duration is never used to guess whether an upload is a Short. There are no per-video HEAD probes.

`lib/youtube-snapshot.json` contains verified JM Crypto upload metadata. The two newest entries were checked and added on September 25, 2026; the rest were checked on September 23, 2026. It provides a useful fallback during YouTube outages. Live entries take precedence; known durations are preserved. Refresh this snapshot periodically from the actual channel. Do not invent titles, dates, or statistics. Visitors can always open the channel directly for every upload.

## Attention Cycle explainer

The homepage's `#attention-cycle` section explains Jesus's research framework in two layers. The always-visible summary carries the definition, the quoted law, the five stages, the round trip, and the invalidation condition. A native `<details>` disclosure holds the interactive five-stage explorer and the gaming/AI pathway comparison, so it works without JavaScript and stays keyboard accessible. Stage copy lives in `components/attention-cycle-stages.ts`, shared by both layers. It is grounded in his August 7, 2026 X Article: https://x.com/JesusMartinez/status/2085797626448896297. It does not restart or promote the paused second channel.

At Jesus's request, the website explainer uses the site's own typography, slate surfaces, and muted teal accents rather than the channel's gold branding. On the homepage redesign that means the homepage type system (Newsreader headings, Inter text); set `--cycle-display` in `AttentionCycle.module.css` to `inherit` to return its headings to Inter. Its central diagram uses text rather than the separate channel's gold aperture. This site-specific adaptation does not change the Attention Cycle's canonical standalone branding. Both the round trip and the invalidation condition stay visible. The AI-crypto handoff is labeled as a thesis, and the diagrams contain no fabricated prices, measured flows, or undated market statistics.

The opening portrait uses the edited city photograph with responsive CSS framing. The shared footer has an oversized outlined JESUS MARTINEZ signature and a back-to-top link; check the full name at phone and wide desktop sizes when changing typography.

Check the disclosure with mouse and keyboard, all five stage buttons, keyboard activation, the next-stage wrap, responsive diagrams, the article and video links, and the footer anchor after changes.

The tier-list teaser (`components/home/TierListFeature.tsx`) shows open S to C tiers and an Unranked row of real coin logos. It is a neutral example: no coin is ranked. The coins are the first six of the tool's Top 20 category, in the same order, and `tests/coin-logos.test.mjs` fails if the two lists drift apart. `lib/coin-logos.ts` asks CoinGecko's free `/coins/markets` endpoint for current logo URLs once a day, accepts only CoinGecko image hosts, and falls back to bundled URLs if the API is unavailable. Logos load straight from CoinGecko, as they do in the tool; `components/home/CoinLogo.tsx` removes a logo that fails so its monogram shows instead of a broken image.

## The New Year offer

`/` is `app/(funnel)/page.tsx`, one screen with its own root layout and stylesheet: open a BTCC account with Jesus's link, deposit, get a free month of Swarm. `lib/funnel.ts` holds every fact it states: the link and amounts (`OFFER`), how someone gets the free month (`DM`: a message to Jesus on X with the email they signed up with) and the signal wins (`MEMBER_WIN` and `WINS`, files in `public/media/wins`; `MEMBER_WIN.by` is the member's own message, name and picture, empty until that member agrees to be shown). The year is drawn by `NewYearArt.tsx` from `lib/newYearShader.ts` over the words in the HTML, which stay when there is no JavaScript or WebGL. `node design-lab/landing/new-year-og/render.mjs http://127.0.0.1:<port>` renders its share image from the running page. To give `/` back to the personal homepage, delete `app/(funnel)`, move `app/(site)/home/page.tsx` to `app/(site)/page.tsx` and point the `/home` links in the navigation, footer, sitemap and redirect pages at `/`.

## Crypto tier lists

The tier list lives at joinswarm.ai/tierlist since December 24, 2026 (`app/(swarm)/swarm/tierlist`; `/swarm/tierlist` on previews; notes in `design-lab/landing/HUB-NOTES.md`). `TierList.tsx` is the page's HTML and `tierlist.css` its look; `public/swarm/tier-list/engine.js` is a plain browser script that runs it, loaded by `TierListLife.tsx` once the page is up, with the local coin index and html2canvas 1.4.1 beside it. Change the `?v=` number in `TierListLife.tsx` when the engine changes.

`martinezaccess.com/tier-list`, the old address, is `public/tier-list-moved.html`: a small page that forwards at once, shared links (`#share=`) included. It passes the list a visitor saved there in the link's fragment (`#moved=`), which the engine keeps only if that browser has no list on joinswarm.ai yet.

A tap on a coin adds it and opens the tier picker; closing the picker leaves the coin in Unranked. Coins also move by dragging (press and hold on a touch screen; a swipe that starts on a coin still scrolls), and by keyboard: Enter on a coin, then the arrow keys, 1 to 6 for S to F, or 0 for Unranked. Unranked is a column beside the board from 1100px and a tray docked at the foot of the screen under that, shown only while it holds a coin. Save picture, Post on X (the phone's own share sheet where it can take a picture) and Copy link show once a coin is ranked; everything else is in the menu beside them.

Rankings save under `swarmTierListState` in the visitor's browser. Share links hold the rankings in the URL fragment; there is no database, and opening someone else's link never overwrites the visitor's own list. Coin logos and names come from CoinGecko: the curated categories, the bundled index (`coins-index.json`), and its free public API for anything else (at most 12 requests per visit). The logos are files of ours, `public/swarm/coins/tl-v1/<CoinGecko id>.webp`, made by `node --experimental-strip-types scripts/refresh-tier-logos.mjs <work folder>`; only a coin found by the live search uses CoinGecko's picture (exported through the wsrv.nl image proxy), or its letters if it has none.

After changes, check the search, the categories and Add all, dragging both ways, the picker, a phone's press-and-hold drag and page scroll, keyboard moves, custom tier names, a reload, a shared link, the old address, and the saved picture. `tests/hub-tierlist.test.mjs` keeps the page and the engine in step; the engine is excluded from ESLint and checked with `node --check`.
