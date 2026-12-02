/**
 * An empty chart frame of the chart's height, where a section builder's chart component goes. No words: the panel's
 * question and header are already there, and nothing on the page ever says a chart is on its way.
 */
export default function ChartSlot({ name, height }: { name: string; height: number }) {
  return <div className="c-slot" data-slot={name} style={{ minHeight: `${height}px` }} aria-hidden="true" />;
}
