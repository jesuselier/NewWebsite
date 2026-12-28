import { CONTACT_EMAIL, type HubLinks } from "@/lib/hub/links";

export const DISCLAIMER = "Swarm is education and research, not financial advice.";

/** The footer: the disclaimer, the legal and contact links. The social links are in the sidebar. */
export default function Footer({ links }: { links: HubLinks }) {
  return (
    <footer className="foot">
      <p className="foot-dis">{DISCLAIMER}</p>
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
    </footer>
  );
}
