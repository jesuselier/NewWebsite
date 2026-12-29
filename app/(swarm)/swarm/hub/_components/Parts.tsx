import { PARTS } from "@/lib/hub/hubParts";

/**
 * The hub is three parts, one at a time (Jesus, Dec 28, 2026: "On mobile I should have tabs segmented and more easily
 * accessed"; Dec 29: "bittensor hub needs to be segmented I reckon"; lib/hub/hubParts.ts): the switch, in the top bar
 * under 1,024 px and beside the page's title from there, and the part's panels as a row of links that stays on top while
 * you read. Plain links to the page's own anchors: html[data-seg] and html[data-panel] say which shows.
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
