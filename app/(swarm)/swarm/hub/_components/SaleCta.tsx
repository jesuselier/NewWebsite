import { signInHref } from "@/lib/hub/links";
import { REGULAR_COPY, SALE_COPY, saleState } from "@/lib/hub/sale";
import { previewSwitch } from "@/lib/member/session";
import "../../_member/member.css";

/** The pitch page's revolving ring around a gold button (core-glow.css, ported in hub.css). */
export function Ring() {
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
 * Sale, before 2027-01-01T05:00:00Z: Year End Sale, $99/mo struck, gold $49.99/mo, "through Dec 31". Regular, from that
 * instant: $99/mo. Both buttons open the pitch page at the top (`join`: /join, same tab, December 3, 2026), whose
 * embedded checkout picks the Whop plan by the same instant, so the link itself never changes.
 * A page rendered after the instant carries the regular state only, shown whatever the visitor's clock says. Screen readers hear "Price from Jan 1: $99/mo, now $49.99/mo": Swarm has never
 * been sold at $99/mo, so the struck price is not announced as a former ("was") price.
 * `signIn` (Dec 28, 2026): the page a member comes back to, under the button as "Sign in with Whop". One gold button; the
 * sign-in is a plain link beside it.
 */
export default function SaleCta({ renderedAt, join, signIn }: { renderedAt: number; join: string; signIn?: string }) {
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
            <span className="sr-only">Price from Jan 1: </span>
            <s className="was">{SALE_COPY.was}</s>
            <span className="sr-only">, now </span>
            <span className="now gold">{SALE_COPY.now}</span>
          </p>
          {/* "Dec 31" never breaks across lines */}
          <p className="cta-note">{SALE_COPY.note.replace("Dec 31", "Dec 31")}</p>
          <a className="btn-gold cta-btn" href={join} data-join="">
            <Ring />
            <span className="bl">{SALE_COPY.button}</span>
          </a>
        </div>
      )}
      <div className="cta-row" data-bf-show={ended ? undefined : "regular"}>
        <p className="cta-price">
          <span className="now">{REGULAR_COPY.price}</span>
        </p>
        <a className="btn-gold cta-btn" href={join} data-join="">
          <Ring />
          <span className="bl">{REGULAR_COPY.button}</span>
        </a>
      </div>
      {signIn ? (
        <p className="cta-in">
          Already a member? <a href={signInHref(signIn)} rel="nofollow">Sign in with Whop</a>
          {previewSwitch(process.env) ? <small>On this preview it opens the member view straight away.</small> : null}
        </p>
      ) : null}
    </section>
  );
}
