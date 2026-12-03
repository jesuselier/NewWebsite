import type { ReactNode } from "react";
import type { Definition } from "@/lib/hub/definitions";

/**
 * A hub section: mono index, h2, one line, its panels, and the definitions of every metric in it. `lineOnPhones={false}`
 * leaves the line out on phones where the first panel's meta and question already say it (the first chart then starts
 * on the first screen).
 */
export default function Section(props: {
  id: string;
  index: string;
  title: string;
  line: string;
  lineOnPhones?: boolean;
  definitions: Definition[];
  children: ReactNode;
}) {
  const h = `${props.id}-h`;
  return (
    <section className="sec" id={props.id} aria-labelledby={h}>
      <div className="sec-head">
        <p className="sec-n" aria-hidden="true">
          {props.index}
        </p>
        <h2 className="sec-t" id={h}>
          {props.title}
        </h2>
        <p className={`sec-line${props.lineOnPhones === false ? " sec-line-wide" : ""}`}>{props.line}</p>
      </div>
      <div className="grid">{props.children}</div>
      {props.definitions.length ? (
        <details className="defs">
          <summary>How these numbers are measured</summary>
          <dl>
            {props.definitions.map((d) => (
              <div key={d.term}>
                <dt>{d.term}</dt>
                <dd>{d.text}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </section>
  );
}
