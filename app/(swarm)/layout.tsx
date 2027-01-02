import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { ANALYTICS_QUEUE_JS, ANALYTICS_SRC, JOIN_COUNT_JS, WHOP_PIXEL_JS } from "@/lib/hub/pixel";
import { clockScript, saleState } from "@/lib/hub/sale";
import { SHOWN_COOKIE } from "@/lib/member/session";
import NoLine from "./swarm/_member/NoLine";
import Opening from "./swarm/subnets/_components/Opening";
import "../../public/brand/swarm/swarm-tokens.css";
import "./swarm.css";
import "./press.css";

// Root layout for Swarm's Next.js pages (today the data hub, served at joinswarm.ai/). The legal and 404 pages
// stay static files in public/swarm-site and never use this layout; the main site keeps app/(site)/layout.tsx.
// Separate root layouts share no CSS, scripts or metadata, so nothing here reaches the main site or back.

export const viewport: Viewport = { themeColor: "#0B0B0D", colorScheme: "dark", viewportFit: "cover" };

export const metadata: Metadata = {
  metadataBase: new URL(SWARM_ORIGIN),
  // Add to Home Screen: Swarm opens on the Portfolio, without the browser's bars; an iPhone shows notifications only then
  manifest: "/brand/swarm/app/manifest.webmanifest",
  appleWebApp: { title: "Swarm", statusBarStyle: "black" },
  icons: {
    // the 512 px icon too (Dec 16, 2026): search results draw a site's favicon from one larger than 48 px
    icon: [
      { url: "/brand/swarm/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/swarm/icons/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/brand/swarm/icons/apple-touch-icon-180.png", sizes: "180x180" }],
  },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website" },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez" },
};

// Fonts the first view waits for, preloaded (the legal pages' self-hosted files, same browser cache). No mono
// preload: the hub's only mono text is the Subnet screener's figures, far below the first view (swarm.css declares the
// face with font-display swap, so it loads when the screener needs it).
const FONTS = ["bricolage-grotesque-latin.woff2", "host-grotesk-latin.woff2"];

/** Which version of the site this page is (lib/hub/newer.ts). Next names it on <html> and takes the name off again as soon as its own code runs. */
const VERSION_JS = "window.swarmSite=document.documentElement.dataset.dplId";
const SIGNED_IN_JS = `if(/(?:^|; )${SHOWN_COOKIE}=1/.test(document.cookie))document.documentElement.dataset.in=""`;

/** The sale state when this HTML was rendered, for readers without JavaScript (the head script corrects everyone else). */
function renderedSaleState() {
  return saleState(Date.now());
}

export default function SwarmLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  for (const name of FONTS) preload(`/swarm-site/fonts/${name}`, { as: "font", type: "font/woff2", crossOrigin: "" });
  return (
    // The head scripts add data-bf, data-js and data-in to <html> before React hydrates; React never renders them.
    <html lang="en" data-scroll-behavior="smooth" data-bf-ssr={renderedSaleState()} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: clockScript() }} />
        <script dangerouslySetInnerHTML={{ __html: VERSION_JS }} />
        {/* signed in with Whop (lib/member/session.ts SHOWN_COOKIE): the locks and Join Swarm go before the first paint.
            Only the look; the members' pages are opened by proxy.ts */}
        <script dangerouslySetInnerHTML={{ __html: SIGNED_IN_JS }} />
        {/* The Whop Pixel, exactly as on the legal pages, once, inside <head> (tests/hub-pixel.test.mjs). */}
        <script dangerouslySetInnerHTML={{ __html: WHOP_PIXEL_JS }} />
      </head>
      <body className="swarm">
        {children}
        {/* a tap on a subnet is answered at once, on whichever page it is */}
        <Opening />
        <NoLine />
        {/* Vercel Analytics the way the legal pages load it: the queue (no hash or query in page views), then the loader. */}
        <script dangerouslySetInnerHTML={{ __html: ANALYTICS_QUEUE_JS }} />
        <script defer src={ANALYTICS_SRC} />
        <script dangerouslySetInnerHTML={{ __html: JOIN_COUNT_JS }} />
      </body>
    </html>
  );
}
