import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { PERSON } from "@/lib/site";
import "./funnel.css";

// martinezaccess.com's front page (page.tsx) and nothing else: a root layout of its own, so it shares no CSS with the
// site's other pages, app/(site), or with the Swarm pages, app/(swarm). The two typefaces are the Swarm brand's.
const display = localFont({ src: "../../public/swarm-site/fonts/unbounded-latin.woff2", weight: "600", variable: "--display", display: "swap" });
const text = localFont({ src: "../../public/swarm-site/fonts/hanken-grotesk-latin.woff2", weight: "400 700", variable: "--text", display: "swap" });

export const viewport: Viewport = { themeColor: "#07070C", colorScheme: "dark" };

export const metadata: Metadata = {
  metadataBase: new URL("https://www.martinezaccess.com"),
  authors: [{ name: "Jesus Martinez", url: "https://www.martinezaccess.com" }],
  creator: "Jesus Martinez",
  icons: { icon: [{ url: "/favicon.ico", sizes: "256x256", type: "image/x-icon" }, { url: "/icon.svg" }] },
};

export default function FunnelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(PERSON) }} />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
