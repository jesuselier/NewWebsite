import type { ReactNode } from "react";
import { CONTACT_EMAIL, SOCIAL, type HubLinks } from "@/lib/hub/links";
import { DISCLAIMER } from "../hub/_components/Footer";
import "./site.css";

/**
 * The foot of every Swarm page but the hub and the Terminal (Dec 29, 2026): the logo and where Jesus is, every page by
 * name, then the terms, the refund policy and the address to write to, which until now only /join had. `children` is
 * where this page's numbers come from, after the disclaimer. A signed-in member is not offered Join Swarm (site.css).
 * A server component.
 */
export default function SiteFoot({ links, children }: { links: HubLinks; children?: ReactNode }) {
  const lists = [
    { name: "Free", items: [["TAO Price", links.price], ["TAO Burns", links.burns], ["Gamma", links.gamma], ["Venice Burns", links.venice], ["Subnets", links.subnets]] },
    { name: "Members", items: [["Portfolio", links.portfolio], ["Swarm Hub", links.hub], ["Trending", links.trending], ["Terminal", links.terminal], ["Whale Watch", links.whales], ["Crypto", links.crypto], ["Affiliate", links.affiliate]] },
    { name: "Fun Corner", items: [["Tier List", links.tierlist], ["Quiz", links.smart]] },
  ] as const;
  return (
    <footer className="ftr">
      <div className="ftr-top">
        <div className="ftr-us">
          <a className="ftr-logo" href={links.home}>
            {/* A small vector file with its size set: next/image would add nothing but a loader. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={144} height={44} loading="lazy" />
          </a>
          <ul className="ftr-soc">
            {[SOCIAL.youtube, SOCIAL.x].map((s) => (
              <li key={s.href}>
                <a href={s.href} target="_blank" rel="noopener" aria-label={`${s.label} (opens in a new tab)`}>
                  {s === SOCIAL.x ? "X" : "YouTube"}
                </a>
              </li>
            ))}
          </ul>
        </div>
        {lists.map((l) => (
          <nav key={l.name} aria-label={l.name}>
            <h2>{l.name}</h2>
            <ul>
              {l.items.map(([name, href]) => (
                <li key={name}><a href={href}>{name}</a></li>
              ))}
            </ul>
          </nav>
        ))}
        <nav aria-label="Swarm">
          <h2>Swarm</h2>
          <ul>
            <li className="ftr-join"><a href={links.join} data-join="">Join Swarm</a></li>
            <li><a href={links.welcome}>Claim access</a></li>
            <li><a href={links.terms}>Terms</a></li>
            <li><a href={links.privacy}>Privacy</a></li>
            <li><a href={links.refunds}>Refund policy</a></li>
            <li><a href={`mailto:${CONTACT_EMAIL}`}>Contact</a></li>
          </ul>
        </nav>
      </div>
      <p className="ftr-say">{DISCLAIMER} {children}</p>
    </footer>
  );
}
