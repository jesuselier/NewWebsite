import type { SntView } from "@/lib/hub/charts/sntViews";

/**
 * The Fear & Greed panel's view tabs (Dec 15, 2026), the first row of its body at every width, so the other views are
 * one tap away without scrolling past the chart: native radio buttons in labels, styled as underline tabs (the
 * Bittensor section's jump links' look). The checked radio shows its view and the panel's matching title by CSS
 * (charts-sentiment.css), so they switch with or without JavaScript, keep the browser's own arrow key behaviour, and
 * the page stays static. The first view is checked in the server HTML; nothing remembers a choice (autocomplete off,
 * so a reload starts on Fear & Greed again). A label that has a short form shows it on the narrowest phones; screen
 * readers always get the full one. No hooks: a server component.
 */
export default function SntTabs({ views }: { views: readonly SntView[] }) {
  return (
    <div className="snt-sw">
      <div className="snt-tabs" role="radiogroup" aria-label="View">
        {views.map((v, i) => (
          <label className="snt-tab" key={v.id}>
            <input type="radio" name="snt-view" id={`snt-r-${v.id}`} value={v.id} defaultChecked={i === 0} autoComplete="off" />
            {v.short ? (
              <>
                <span className="snt-tl">{v.label}</span>
                <span className="snt-tsh" aria-hidden="true">
                  {v.short}
                </span>
              </>
            ) : (
              <span>{v.label}</span>
            )}
          </label>
        ))}
      </div>
    </div>
  );
}
