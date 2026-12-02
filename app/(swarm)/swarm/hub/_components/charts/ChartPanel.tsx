import type { ReactNode } from "react";
import type { SourceId } from "@/lib/hub/types";
import PanelShell from "../PanelShell";

export type ChartPanelProps = {
  /** The panel's id (anchor, and the prefix for its question's id: `${id}-q`). */
  id: string;
  /** The mono header title, e.g. "Liquidation levels". */
  title: string;
  /** The PRIMARY source: the panel's freshness state, stale dimming and Unavailable cover follow it. */
  source: SourceId;
  sourceLabel: string;
  detail?: string;
  asOf: number | null;
  renderedAt: number;
  unavailableText: string;
  /** Full width, or half (two side by side when the content column is 1,000 px or wider). */
  width: "full" | "half";
  className?: string;
  /** The plain-words question the chart answers (the figure is labelled by it). */
  question: string;
  /** The one-line answer computed from the data (server-rendered charts; a client chart renders its own). */
  answer?: ReactNode;
  legend?: ReactNode;
  /** The coin switch or the range toggle (standard UI, never gold). */
  controls?: ReactNode;
  /** The figure: a client chart component, or a ChartSlot while the chart is not built. */
  children?: ReactNode;
  /** The table view (TableView): the full equivalent of the chart, works without JavaScript. */
  table?: ReactNode;
  /** The footnote: what is counted, the jargon in one line, the source and its time. No dashes. */
  foot?: ReactNode;
};

/**
 * A chart panel (BUILD-SPEC section 5): PanelShell (header, freshness state, Unavailable cover) around a <figure>
 * labelled by its question: the question,
 * the answer line, the legend and controls row, the figure, the table view and the footnote. A server component; a
 * chart whose answer, legend or table depend on its own controls (the coin switch, the TAO range) leaves those props
 * empty and renders them inside its client component, in the same order and with the same classes.
 */
export default function ChartPanel(props: ChartPanelProps) {
  const bar = props.legend || props.controls;
  return (
    <PanelShell
      id={props.id}
      title={props.title}
      source={props.source}
      sourceLabel={props.sourceLabel}
      detail={props.detail}
      asOf={props.asOf}
      renderedAt={props.renderedAt}
      unavailableText={props.unavailableText}
      className={`c-chart ${props.width}${props.className ? ` ${props.className}` : ""}`}
    >
      <figure className="c-body" aria-labelledby={`${props.id}-q`}>
        <p className="c-q" id={`${props.id}-q`}>
          {props.question}
        </p>
        {props.answer ? <p className="c-a">{props.answer}</p> : null}
        {bar ? (
          <div className="c-bar">
            {props.legend}
            {props.controls ? <div className="ctrls">{props.controls}</div> : null}
          </div>
        ) : null}
        {props.children}
        {props.table}
        {props.foot ? <p className="c-foot">{props.foot}</p> : null}
      </figure>
    </PanelShell>
  );
}
