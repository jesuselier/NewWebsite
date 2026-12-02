import { FNG_PAGE } from "@/lib/hub/fng";
import { CONTACT_EMAIL, SOCIAL, type HubLinks } from "@/lib/hub/links";

export const DISCLAIMER = "Swarm is education and research, not financial advice.";

export default function Footer({ links }: { links: HubLinks }) {
  return (
    <footer className="foot">
      <p className="foot-dis">{DISCLAIMER}</p>
      <p className="foot-src">
        Sources: Hyperliquid public API. The Bittensor chain, read through a public node. Fear and Greed Index: data from{" "}
        <a href={FNG_PAGE} target="_blank" rel="noopener">
          alternative.me<span className="sr-only"> (opens in a new tab)</span>
        </a>
        .
      </p>
      <ul className="foot-links">
        <li>
          <a href={links.terms}>Terms</a>
        </li>
        <li>
          <a href={links.privacy}>Privacy</a>
        </li>
        <li>
          <a href={links.refunds}>Refund policy</a>
        </li>
        <li>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </li>
      </ul>
      <ul className="foot-links">
        {[SOCIAL.youtube, SOCIAL.x].map((s) => (
          <li key={s.href}>
            <a href={s.href} target="_blank" rel="noopener">
              {s.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </footer>
  );
}
