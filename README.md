# Martinez Access

Personal website for Jesus Martinez, creator of JM Crypto. Built with Next.js 16 App Router, React 19, and TypeScript. Production deploys from `main` to the Vercel project `new-website` at https://www.martinezaccess.com. The same project serves Swarm at https://www.joinswarm.ai (see below).

## Develop and verify

Use Node 24 (or Node 22.18+ for the native TypeScript feed tests).

```sh
npm ci
npm run dev
npm test
npm run lint
npm run build
node --check public/tier-list-assets/script.js
```

Browser checks should cover desktop and phone navigation, every page, video images and links, the homepage Start here links and Attention Cycle disclosure, reduced-motion behavior, email copy feedback, and the tier-list flows below. The core pages are server rendered; the home and video pages refresh their YouTube feed every 30 minutes.

## Branding and content

`app/globals.css` owns the soft charcoal, slate, and muted JM cyan palette and responsive layouts. Jesus rejected the bright page background as uncomfortable on September 23, 2026; keep the site dark by default, including panels and hover states, with readable off-white and grey text. This website preference does not change thumbnail styling. Inter is the main font. The homepage adds Newsreader as an editorial display face for its headlines, loaded only on the homepage through `components/home/fonts.ts`; body text stays in Inter. The site focuses on JM Crypto; The Attention Cycle is currently paused. `/channels` redirects to `/latest` for older bookmarks.

`lib/site.ts` centralizes public links and dated audience statistics. The current business/contact email is `jesus@martinezaccess.com`, updated at Jesus's request on September 25, 2026. The September 23, 2026 public profile checks returned 40,000 JM Crypto subscribers (YouTube's rounded public count) and 322,735 X followers. These are dated snapshots, not live counters. Instagram is `@jesusmartinezbuilds`. Every page has its own canonical URL and metadata.

The story is grounded in Jesus's supplied video captions: his brother's leveraged-trading loss, the $700 Axie Infinity start, and mid-five figures through its breeding market. Do not imply those earnings happened in a week or generalize the personal outcome into a return promise.

The original press-kit Google Drive folder was unavailable. `/press-kit` now hosts four downloadable portraits, copyable bios, channel artwork, dated audience figures, contact details, a one-page PDF, and an all-in-one ZIP. `public/media/jesus-martinez-studio.jpg` and `jesus-martinez-portrait.jpg` are Jesus's original 1920x1080 studio photographs from his Camera Roll.

The landing-page introduction uses `jesus-martinez-city-portrait.png`, an AI-assisted crop and restrained color correction of Jesus's supplied New York nighttime photograph. Jesus requested a tighter crop and color correction after choosing the camera-facing city portrait. Keep the natural smile, eye contact, and visible skyline. The studio originals remain available. The candid professional portrait sits to the left of the homepage story text and also appears on `/about`, so his gaze leads toward the story on desktop.

`public/media/jesus-martinez-professional.jpg` is the original `C2_09680.JPG` selected from Jesus's supplied professional shoot folder on September 23, 2026. Source: https://drive.google.com/file/d/1zlg4FdtsuWOLd5-gnTlpZhqzc1W-z0cz/view (folder `16j5_T-xpDHJVKr27UzPVgFS5amWheSMw`). Original photographs are preserved; Next Image handles orientation and optimized responsive delivery. Check both portrait crops at desktop, tablet, and phone widths when changing their containers.

## Swarm (joinswarm.ai)

Swarm is Jesus's AI crypto trading community. Its free data hub is served from this project at https://www.joinswarm.ai/ and its pitch page at https://www.joinswarm.ai/join (see `design-lab/landing/HUB-NOTES.md`; the bare `joinswarm.ai` redirects to `www` in Vercel, so `www` is canonical; `SWARM_ORIGIN` in `lib/swarm.ts` follows that choice).

The page is a static site in `public/swarm-site/`, like the tier list: `index.html` plus the Terms, Privacy and Refund policy pages, its CSS and Canvas and Three.js scripts, self-hosted fonts and Three.js, and two photos. It is built from the design lab copy in `design-lab/landing/a-core-glow/` by `node scripts/build-swarm-site.mjs`, which rewrites paths to `/swarm-site/...` and `/brand/swarm/...`, drops the preview-only Content Security Policy, adds the canonical URLs, the Vercel Analytics loader (`app/(swarm)/swarm-analytics.js`) and the production-only `swarm-site.js` and `swarm-site.css` from `design-lab/landing/swarm-site/`, hides the `[CONFIRM]` and `[Data needed]` notes and the legal pages' draft badge (they stay in the lab copy for Jesus), then checks that nothing points at the lab, a CDN or martinezaccess.com and lists the notes still open. Do not edit `public/swarm-site/` by hand; change the lab copy and rebuild. The launch video (https://youtu.be/n15W6X84IGg) plays in a youtube-nocookie player only after the visitor clicks, which is what the privacy policy says.

`next.config.ts` routes by host. On joinswarm.ai, `/` rewrites to the data hub (`/swarm/hub`, below), `/join` to the pitch (`/swarm-site/index.html`), `/terms`, `/privacy` and `/refunds` to the legal pages, and `robots.txt`, `sitemap.xml` and `favicon.ico` to Swarm's own versions (`app/(swarm)/swarm/robots.txt` and `sitemap.xml`); any other path that is not a Swarm asset or a Next or Vercel internal gets the Swarm 404 page, so site pages never render under the Swarm domain. On martinezaccess.com, `/swarm`, `/swarm/hub` and `/swarm-site/*` redirect to joinswarm.ai. Preview deployments show the pitch at `/swarm` and the hub at `/swarm/hub`, and `swarm-site.js` points its legal links at the files there. The site's share image is a route handler at `app/opengraph-image/route.tsx` and its icons live in `public/`, so their URLs stay `/opengraph-image`, `/icon.svg` and `/favicon.ico` and they are never attached to Swarm pages.

Swarm sells on Whop through an early bird (Jesus, November 20, 2026): https://whop.com/swarmai/earlybirdvip/, one plan at $49.99 billed every 30 days, opened on Monday, November 23 at 12:00 AM ET. Since December 2 the page shows it as a Black Friday sale ($99 struck through, $49.99/mo) until launch day, Friday, December 4 at 12:00 AM ET; members who join by then keep $49.99/mo as long as they stay subscribed, and from launch day new members pay $99/mo on Swarm Monthly, https://whop.com/swarmai/swarm-monthly/. Every gold button and the nav button open the early bird in the same tab (it is the checkout, and the Whop Pixel tags whop.com links on click). A small script at the top of the page's `<head>` sets `html[data-eb]` to `waitlist`, `open` or `ended` from the visitor's clock before first paint, and the CSS shows only that state's words: the sale until launch day, then $99/mo; from launch day the same script also sends every link to the early bird to Swarm Monthly once the page is parsed. The static HTML (no JavaScript) reads `open` and links the early bird. The build fails if any built page, script or stylesheet shows a dollar amount other than $49.99, $99 and $850, "locked in" or "Coming soon", if a gold or nav button (or any Whop link in the static HTML) points anywhere else or opens a new tab, if the launch-day link is not exactly https://whop.com/swarmai/swarm-monthly/ or any other Whop URL appears, if the page mentions keychain.club (the Swarm updates sign-up it replaced), or if the head script's two instants are not 2026-11-23T05:00:00Z and 2026-12-04T05:00:00Z; from launch day it prints a reminder (never a failure) to hardcode the Swarm Monthly link and retire the sale copy. `design-lab/landing/a-core-glow/NOTES.md` ("Early bird on Whop" and "Black Friday until launch day") has the details; `design-lab/landing/BLACK-FRIDAY-PLAN.md` is a record of the earlier, dropped sale plan. There are no results, member counts or testimonials yet, so none appear.

The home page, https://www.joinswarm.ai/, is a free data hub (`app/(swarm)/swarm/hub/`, under its own root layout `app/(swarm)/layout.tsx`): Hyperliquid prices, funding and open interest for BTC, ETH, SOL, TAO and HYPE, the Crypto Fear and Greed Index from alternative.me, the largest open positions of the 150 largest active Hyperliquid accounts, a Bittensor section (network stats, a deregistration watch and a sortable subnet screener read straight from the chain through a public Opentensor node in `lib/hub/chain.ts`, decoded with codecs built from the chain's own metadata by the two pinned `@polkadot-api` packages), and a Join Swarm call to action whose sale state switches at 2026-12-04T05:00:00Z (`lib/hub/sale.ts`). Every source is read on the server in `lib/hub/sources.ts` and cached with `unstable_cache` (60 s for Hyperliquid, 5 min for the Bittensor chain, 1 h for the whale list, the index and the chain's 24 hour net issuance); the page is ISR (`revalidate = 60`), so visitors never call a source. Pure transforms and formatters live in `lib/hub/` and are tested in `tests/hub-*.test.mjs`. `HUB_FAIL=pulse,whales,fng,bittensor` (ignored on Vercel) renders the "Unavailable" states locally.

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

`app/layout.tsx` mounts `@vercel/analytics/next` once for every Next.js page, including client-side route changes. The standalone tier-list document loads `/tier-list-analytics.js` because its rewrite bypasses the layout. That static Route Handler uses Vercel's deployment-provided analytics configuration so the tool follows the same script and collection endpoints as the Next.js SDK, rather than relying on the legacy collector. Preserve both integrations when changing layouts or replacing the tier-list HTML. Its `beforeSend` hook removes URL fragments so shared coin rankings are not included in page-view URLs; no custom events or visitor identity fields are sent by the application.

Collection began with this integration; visits from before it cannot be reconstructed by Web Analytics. The Hobby plan supports traffic analytics but not custom events. Its current allowance is 50,000 events per month across the team and a one-month reporting window; exceeding the allowance can pause collection. Recheck Vercel's current limits before changing plans. No paid upgrade is required for this setup.

To verify after deployment: visit the production homepage, follow an internal link, and open `/tier-list`. Confirm the tracking script loads, check for browser errors, and verify those page paths appear in the Analytics dashboard after processing. Local Next.js development uses the SDK's development mode and does not send production page views.

## YouTube feed

`lib/youtube.ts` fetches JM Crypto's Atom feed and its Videos tab in parallel. `lib/youtube-feed.ts` reads the Videos tab's data without executing page JavaScript, validates and decodes entries, builds safe watch/image URLs, deduplicates uploads, and formats dates in America/New_York. Only IDs verified on the Videos tab or in the long-form snapshot may appear. Shorts are excluded. If classification fails, unknown uploads are withheld; duration is never used to guess whether an upload is a Short. There are no per-video HEAD probes.

`lib/youtube-snapshot.json` contains verified JM Crypto upload metadata. The two newest entries were checked and added on September 25, 2026; the rest were checked on September 23, 2026. It provides a useful fallback during YouTube outages. Live entries take precedence; known durations are preserved. Refresh this snapshot periodically from the actual channel. Do not invent titles, dates, or statistics. Visitors can always open the channel directly for every upload.

## Attention Cycle explainer

The homepage's `#attention-cycle` section explains Jesus's research framework in two layers. The always-visible summary carries the definition, the quoted law, the five stages, the round trip, and the invalidation condition. A native `<details>` disclosure holds the interactive five-stage explorer and the gaming/AI pathway comparison, so it works without JavaScript and stays keyboard accessible. Stage copy lives in `components/attention-cycle-stages.ts`, shared by both layers. It is grounded in his August 7, 2026 X Article: https://x.com/JesusMartinez/status/2085797626448896297. It does not restart or promote the paused second channel.

At Jesus's request, the website explainer uses the site's own typography, slate surfaces, and muted teal accents rather than the channel's gold branding. On the homepage redesign that means the homepage type system (Newsreader headings, Inter text); set `--cycle-display` in `AttentionCycle.module.css` to `inherit` to return its headings to Inter. Its central diagram uses text rather than the separate channel's gold aperture. This site-specific adaptation does not change the Attention Cycle's canonical standalone branding. Both the round trip and the invalidation condition stay visible. The AI-crypto handoff is labeled as a thesis, and the diagrams contain no fabricated prices, measured flows, or undated market statistics.

The opening portrait uses the edited city photograph with responsive CSS framing. The shared footer has an oversized outlined JESUS MARTINEZ signature and a back-to-top link; check the full name at phone and wide desktop sizes when changing typography.

Check the disclosure with mouse and keyboard, all five stage buttons, keyboard activation, the next-stage wrap, responsive diagrams, the article and video links, and the footer anchor after changes.

The tier-list teaser (`components/home/TierListFeature.tsx`) shows open S to C tiers and an Unranked row of real coin logos. It is a neutral example: no coin is ranked. The coins are the first six of the tool's Top 20 category, in the same order, and `tests/coin-logos.test.mjs` fails if the two lists drift apart. `lib/coin-logos.ts` asks CoinGecko's free `/coins/markets` endpoint for current logo URLs once a day, accepts only CoinGecko image hosts, and falls back to bundled URLs if the API is unavailable. Logos load straight from CoinGecko, as they do in the tool; `components/home/CoinLogo.tsx` removes a logo that fails so its monogram shows instead of a broken image.

## Crypto tier lists

`/tier-list` serves the standalone ClassyCrypto builder adapted for Martinez Access. Its HTML, styles, JavaScript, local coin index, and bundled html2canvas 1.4.1 are in `public/tier-list-assets/`. A rewrite in `next.config.ts` gives it a clean URL and a separate document so its CSS cannot affect the site. Use regular anchors when linking to this route. The image renderer loads only when export or image sharing is requested.

The page puts the board first and keeps unranked coins from ever pushing it out of view (redesigned October 3, 2026, after Jesus found that a long Unranked list hid the tiers). Coins are added from the search bar or the category chips, whose catalog has an Add all button. New coins wait in the Unranked tray: a sticky column beside the board at 1100px and wider, and a bounded tray docked to the bottom of the screen on smaller screens. The docked tray stays one row tall until the board scrolls into view, scrolls internally, and can be collapsed; that choice is saved under `martinezAccessTierListTrayCollapsed`. Big monitors get the room: the page grows to 2120px wide, search and the category chips share one row from 1400px, and tiers and coins get larger from 1700px and again from 2200px.

Coins move by dragging onto any part of a tier row (label included), or by clicking or tapping a coin and choosing a tier in the picker, which also returns a coin to Unranked or removes it. On touch screens, a quick tap opens the picker, pressing and holding picks a coin up to drag, and a swipe that starts on a coin still scrolls the page. Dragging near the top or bottom edge scrolls the page once the coin has passed the middle of the screen. Keyboard users press Enter on a coin, then use the arrow keys, 1 to 6 for S to F, or 0 for Unranked. Tier names are renamed by clicking or pressing Enter on them. The tool is dark by default to match the site; a visitor can switch to light mode and the choice is remembered.

Rankings save under `martinezAccessTierListState` in the visitor's browser, including the order of the Unranked tray. Share links encode rankings in the URL fragment; there is no server-side portfolio database, and opening someone else's link never overwrites the visitor's own saved list. Coin logos are CoinGecko image URLs from the curated categories and the bundled index (`coins-index.json`). A coin added by ticker alone gets its logo from CoinGecko's free public API (at most 12 requests per visit, rate limited), and any coin without a logo shows a lettered monogram. The curated logos were refreshed from CoinGecko's API on October 3, 2026 and all 56 were checked loading in Chrome; lists saved earlier pick up the current logos on load. Logos drawn dark on a transparent background (Ondo, Immutable, MemeCore) sit on a light disc via a `tone` flag, and Theta gets a dark disc in light mode. The same refresh corrected the Ronin and Gunz tickers to RON and GUN; older saves and share links are read with the new tickers. Exports fetch logos through the wsrv.nl image proxy, use monograms where a logo cannot load, and always use the dark palette with Martinez Access branding. The original ClassyCrypto project is maintained separately.

Verify coin search, the category catalog and Add all, dragging into tiers and back to Unranked, the tier picker, press-and-hold dragging and page scrolling on a phone, keyboard moves, custom labels, immediate-reload persistence, shared links, image export, and the tray at phone, tablet, and wide desktop sizes with many coins after changes. The standalone JavaScript is excluded from the Next.js ESLint rules and checked separately with `node --check`.
