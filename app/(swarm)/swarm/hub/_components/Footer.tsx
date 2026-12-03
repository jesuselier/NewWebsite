import type { Definition } from "@/lib/hub/definitions";
import { CONTACT_EMAIL, type HubLinks } from "@/lib/hub/links";

export const DISCLAIMER = "Swarm is education and research, not financial advice.";

/** One section's definitions in "Sources and method", under the section's name. */
export type MethodGroup = { title: string; items: Definition[] };

/**
 * The footer: the disclaimer, "Sources and method" (one line per source and a few one-line definitions, grouped by
 * section, in one closed native details: works without JavaScript and for screen readers), the legal and contact
 * links. The social links are in the sidebar.
 */
export default function Footer({ links, method }: { links: HubLinks; method: MethodGroup[] }) {
  const groups = method.filter((g) => g.items.length);
  return (
    <footer className="foot">
      <p className="foot-dis">{DISCLAIMER}</p>
      {groups.length ? (
        <details className="defs meth" id="method">
          <summary>Sources and method</summary>
          {groups.map((g, i) => (
            <div className="meth-g" key={g.title}>
              <p className="meth-h" id={`method-${i + 1}`}>
                {g.title}
              </p>
              <dl aria-labelledby={`method-${i + 1}`}>
                {g.items.map((d) => (
                  <div key={d.term}>
                    <dt>{d.term}</dt>
                    <dd>{d.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </details>
      ) : null}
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
