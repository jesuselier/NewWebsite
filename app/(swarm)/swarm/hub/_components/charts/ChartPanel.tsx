import type { ReactNode } from "react";
import type { SourceId } from "@/lib/hub/types";
import PanelShell from "../PanelShell";
import { ChartMore } from "./HowTo";

export type ChartPanelProps = {
  /** The panel's id (anchor, and the prefix of its title's id: `${id}-t`, which labels the panel and the figure). */
  id: string;
  /** The header title, sentence case, e.g. "Bitcoin sentiment". */
  title: string;
  /** The PRIMARY source: the panel's age note and Unavailable cover (no data at all) follow it. */
  source: SourceId;
  asOf: number | null;
  renderedAt: number;
  unavailableText: string;
  /** false: the live numbers do not keep this panel current (PanelShell's age note follows the server's read). */
  liveAge?: boolean;
  /** Full width, or half (two side by side when the content column is 1,000 px or wider). */
  width: "full" | "half";
  className?: string;
  /** A control that belongs to the title, right after it in the header (PanelShell's `head`: TAO price's USD or BTC). */
  head?: ReactNode;
  /** Old anchors that land on this panel (PanelShell's `aliases`: TAO price's taobtc and taoperp). */
  aliases?: readonly string[];
  /** The stat tiles (<StatTiles items={...} />), right under the header: 2 or 3 key numbers computed from the data. */
  tiles?: ReactNode;
  /** Only the unit or key the chart truly needs, 1 to 3 words ("Price in TAO"), right over the plot. */
  legend?: ReactNode;
  /** The coin switch or the range toggle (standard UI, never gold), on the tiles' row. */
  controls?: ReactNode;
  /** The figure: a client chart component, or a ChartSlot while the chart is not built. */
  children?: ReactNode;
  /** "How to read this" (HowTo): its info icon sits in the header, its list opens under the plot. */
  how?: ReactNode;
  /** The table view (TableView): its table icon sits in the header, the table opens under the plot. */
  table?: ReactNode;
};

/**
 * A chart panel (BUILD-SPEC section 5): PanelShell (header, age note, Unavailable cover) around a <figure>
 * labelled by the panel's title. Top to bottom: the header (title, the info and table icons), the stat tiles with the
 * controls on their row (.c-top), the unit or key the chart needs (.c-bar), the chart. Nothing under the chart but its
 * own axis labels; the info or table disclosure opens there when its icon is pressed (the table takes the chart's
 * place while open). No sentences. No hooks: a server component, or a client one where a client module renders it (the
 * TAO price panel's TaoShell, charts/TaoView.tsx); a chart whose tiles or notes depend on its own controls (the coin
 * switch, the TAO range) leaves those props empty and renders them inside its client component, in the same order and
 * with the same classes (.c-top, StatTiles, .ctrls, ChartMore).
 */
export default function ChartPanel(props: ChartPanelProps) {
  return (
    <PanelShell
      id={props.id}
      title={props.title}
      source={props.source}
      asOf={props.asOf}
      renderedAt={props.renderedAt}
      unavailableText={props.unavailableText}
      liveAge={props.liveAge}
      head={props.head}
      aliases={props.aliases}
      className={`c-chart ${props.width}${props.className ? ` ${props.className}` : ""}`}
    >
      <figure className="c-body" aria-labelledby={`${props.id}-t`}>
        {props.tiles || props.controls ? (
          <div className="c-top">
            {props.tiles}
            {props.controls ? <div className="ctrls">{props.controls}</div> : null}
          </div>
        ) : null}
        {props.legend ? <div className="c-bar">{props.legend}</div> : null}
        {props.children}
        <ChartMore how={props.how} table={props.table} />
      </figure>
    </PanelShell>
  );
}
