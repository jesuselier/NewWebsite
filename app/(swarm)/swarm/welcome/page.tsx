import type { Metadata } from "next";
import { CLAIM, PAY_JS } from "@/lib/hub/claim";
import { CONTACT_EMAIL, hubLinks } from "@/lib/hub/links";
import HiveArt from "../_member/HiveArt";
import SiteFoot from "../_member/SiteFoot";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import "../subnets/_components/subnets.css";
import Steps from "./_components/Steps";
import "./_components/welcome.css";

// joinswarm.ai/welcome (a host rewrite in next.config.ts), /swarm/welcome on Vercel preview deployments: where Whop sends a
// new buyer after the checkout, and where "Member? Claim your access" in every page's bar leads (Dec 30, 2026). Until then
// it was a file of the pitch page's (public/swarm-site/welcome.html) that thanked and said to look in the email. The steps
// and why they are in this order: lib/hub/claim.ts. It asks no server for anything and knows nobody.
export const revalidate = false;

const TITLE = "Claim Your Access | Swarm";
const DESCRIPTION = "Connect your Discord to Whop and get your Swarm role, in three steps.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-front-share-1200x630.png?v=2", width: 1200, height: 630, type: "image/png", alt: "Swarm, the ultimate Bittensor trading terminal" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: false, follow: true },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/welcome", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

export default function WelcomePage() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <div className="gam sn wc">
      <script dangerouslySetInnerHTML={{ __html: PAY_JS }} />
      <GammaBarTop links={links} here="welcome" />
      <main>
        <header className="wc-door">
          <HiveArt />
          <div className="wc-yes">
            <h1>Welcome to Swarm</h1>
            <p>Three steps and you&apos;re in the Discord</p>
          </div>
          <div className="wc-wait">
            <h1>Your payment is processing</h1>
            <p>Whop emails you once it goes through. Then take these steps.</p>
          </div>
          <div className="wc-no">
            <h1>Your payment didn&apos;t go through</h1>
            <p>Whop didn&apos;t charge you.</p>
            <a className="btn-gold" href={links.join} data-join="">Try again</a>
          </div>
        </header>
        <div className="sn-in">
          <div className="wc-do">
            <Steps steps={CLAIM} />
            <div className="wc-then">
              <a href={links.terminal}>
                <b>Open the Terminal</b>
                <span>Sign in with Whop, any time</span>
              </a>
              <p>
                <b>In the Discord, but no channels?</b>
                Do steps 2 and 3 again with the Discord account you use, or write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
              </p>
            </div>
          </div>
          <SiteFoot links={links} />
        </div>
      </main>
    </div>
  );
}
