import { PARTS } from "@/lib/hub/hubParts";

/**
 * Under 1,024 px the hub is three parts, one at a time (Jesus, Dec 28, 2026: "On mobile I should have tabs segmented and
 * more easily accessed"; lib/hub/hubParts.ts): the switch in the top bar, and under it the part's panels as a row of
 * links that stays on top while you read. Plain links to the page's own anchors: html[data-seg] says which part shows,
 * HubClient which one is being read.
 */
export function PartSwitch() {
  return (
    <nav className="ps" aria-label="Parts of the hub">
      {PARTS.map((p, i) => (
        <a key={p.key} href={i ? `#${p.at}` : "#top"} data-part-link={p.key}>
          {p.label}
        </a>
      ))}
    </nav>
  );
}

export function PartPanels() {
  return PARTS.map((p) => (
    <nav key={p.key} className="pb" data-part={p.key} aria-label={`${p.label} panels`}>
      {p.panels.map((x) => (
        <a key={x.id} href={`#${x.id}`} data-spy={x.id}>
          {x.short ?? x.label}
        </a>
      ))}
    </nav>
  ));
}
