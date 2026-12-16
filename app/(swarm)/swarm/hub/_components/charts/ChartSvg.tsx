import type { ChartModel, Hit, SvgNode } from "@/lib/hub/viz/model";

// Renders a chart model (lib/hub/viz/model.ts) to SVG. No hooks: the server renders it (two design-width variants) and
// ChartFigure renders it in the browser (one variant at the measured width, plus the hover overlay). Every string is a
// React text node; nothing here takes HTML.

function cls(n: SvgNode, active: string | null): string | undefined {
  if (n.k === undefined) return n.c || undefined;
  return `m${n.k === active ? " on" : ""}${n.c ? ` ${n.c}` : ""}`;
}

function Node({ n, ids, active }: { n: SvgNode; ids: string; active: string | null }) {
  const className = cls(n, active);
  switch (n.t) {
    case "path":
      return <path d={n.d} className={className} />;
    case "line":
      return <line x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2} className={className} />;
    case "rect":
      return <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.rx} className={className} />;
    case "circle":
      return <circle cx={n.cx} cy={n.cy} r={n.r} className={className} />;
    case "text":
      return (
        <text x={n.x} y={n.y} textAnchor={n.a && n.a !== "start" ? n.a : undefined} className={className}>
          {n.s}
        </text>
      );
    case "g":
      return (
        <g className={className} clipPath={n.clip ? `url(#${ids}-${n.clip})` : undefined}>
          {n.kids.map((k, i) => (
            <Node key={i} n={k} ids={ids} active={active} />
          ))}
        </g>
      );
  }
}

/** One model node as SVG, for a figure that draws part of a model outside ChartSvg (the Bubbles view's legend). */
export const SvgNodeView = Node;

export type ChartSvgProps = {
  model: ChartModel;
  /** Unique per rendered figure: prefixes the title, desc and clip ids. */
  ids: string;
  /** The chart's question (the svg's <title>) and answer sentence (its <desc>). */
  question: string;
  answer: string;
  className?: string;
  /** The active hit (hover or keyboard focus): its marks get "on", the others dim (CSS). */
  hit?: Hit | null;
  /** Draw a focus box around the active hit (keyboard only). */
  focusBox?: boolean;
};

/**
 * One figure: `<svg viewBox="0 0 W H" width="100%" role="img">` labelled by its title and desc; every mark is in an
 * aria-hidden group (the table view is the readable equivalent). On top, while a hit is active: the crosshair ("x"
 * mode), the hit's dots and, for the keyboard, a focus box.
 */
export default function ChartSvg({ model, ids, question, answer, className, hit, focusBox }: ChartSvgProps) {
  const active = hit ? hit.key : null;
  const cross = hit && model.hitMode === "x" ? (hit.cx ?? hit.x + hit.w / 2) : null;
  const ch = model.crosshair ?? { y0: 0, y1: model.h };
  return (
    <svg
      viewBox={`0 0 ${model.w} ${model.h}`}
      width="100%"
      className={`c-svg${className ? ` ${className}` : ""}`}
      role="img"
      aria-labelledby={`${ids}-t ${ids}-d`}
      focusable="false"
    >
      <title id={`${ids}-t`}>{question}</title>
      <desc id={`${ids}-d`}>{answer}</desc>
      {model.clips && model.clips.length ? (
        <defs>
          {model.clips.map((c) => (
            <clipPath key={c.id} id={`${ids}-${c.id}`}>
              <rect x={c.x} y={c.y} width={c.w} height={c.h} />
            </clipPath>
          ))}
        </defs>
      ) : null}
      <g aria-hidden="true">
        {model.nodes.map((n, i) => (
          <Node key={i} n={n} ids={ids} active={active} />
        ))}
      </g>
      {hit ? (
        <g aria-hidden="true" className="c-over">
          {cross !== null ? <line className="viz-cross" x1={cross} x2={cross} y1={ch.y0} y2={ch.y1} /> : null}
          {(hit.dots || []).map((d, i) => (
            <circle key={i} className={`viz-dot${d.c ? ` ${d.c}` : ""}`} cx={d.x} cy={d.y} r={4} />
          ))}
          {focusBox ? <rect className="viz-focus" x={hit.x + 0.5} y={hit.y + 0.5} width={Math.max(0, hit.w - 1)} height={Math.max(0, hit.h - 1)} rx={6} /> : null}
        </g>
      ) : null}
    </svg>
  );
}
