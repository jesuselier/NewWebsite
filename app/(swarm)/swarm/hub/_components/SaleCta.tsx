import { EARLY_BIRD_URL, MONTHLY_URL, REGULAR_COPY, SALE_COPY, saleState } from "@/lib/hub/sale";

/** The pitch page's revolving ring around a gold button (core-glow.css, ported in hub.css). */
function Ring() {
  return (
    <span className="ring" aria-hidden="true">
      <svg focusable="false">
        <rect className="r-track" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-t r-t5" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-t r-t4" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-t r-t3" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-t r-t2" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-t r-t1" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
        <rect className="r-head" x="0" y="0" width="100%" height="100%" rx="24" pathLength={100} />
      </svg>
    </span>
  );
}

/**
 * The bottom call to action. Both states are in the HTML; html[data-bf] (the visitor's clock, set before first paint)
 * or, without JavaScript, html[data-bf-ssr] (the server's clock at render) shows one of them (app/(swarm)/swarm.css).
 * Sale, before 2026-12-04T05:00:00Z: Black Friday, $99/mo struck, gold $49.99/mo, "until launch day, Dec 4", the early
 * bird on Whop. Regular, from that instant: $99/mo and Swarm Monthly on Whop. Same tab: Whop is the checkout.
 * A page rendered after the instant carries the regular state only (no early bird link left in its HTML), shown
 * whatever the visitor's clock says. Screen readers hear "Price from Dec 4: $99/mo, now $49.99/mo": Swarm has never
 * been sold at $99/mo, so the struck price is not announced as a former ("was") price.
 */
export default function SaleCta({ renderedAt }: { renderedAt: number }) {
  const ended = saleState(renderedAt) === "regular";
  return (
    <section className="cta-panel" id="join" aria-labelledby="join-h">
      <h2 className="sr-only" id="join-h">
        Join Swarm
      </h2>
      {ended ? null : (
        <div className="cta-row" data-bf-show="sale">
          <p className="pill">{SALE_COPY.pill}</p>
          <p className="cta-price">
            <span className="sr-only">Price from Dec 4: </span>
            <s className="was">{SALE_COPY.was}</s>
            <span className="sr-only">, now </span>
            <span className="now gold">{SALE_COPY.now}</span>
          </p>
          {/* "Dec 4" never breaks across lines */}
          <p className="cta-note">{SALE_COPY.note.replace("Dec 4", "Dec 4")}</p>
          <a className="btn-gold cta-btn" href={EARLY_BIRD_URL}>
            <Ring />
            <span className="bl">{SALE_COPY.button}</span>
          </a>
        </div>
      )}
      <div className="cta-row" data-bf-show={ended ? undefined : "regular"}>
        <p className="cta-price">
          <span className="now">{REGULAR_COPY.price}</span>
        </p>
        <a className="btn-gold cta-btn" href={MONTHLY_URL}>
          <Ring />
          <span className="bl">{REGULAR_COPY.button}</span>
        </a>
      </div>
    </section>
  );
}
