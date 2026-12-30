import type { HubLinks } from "@/lib/hub/links";
import SaleCta from "../hub/_components/SaleCta";
import Glyph from "./Glyph";
import { ROWS, TILES, type ShowKind } from "./shows";
import "./member.css";

/**
 * Where a free page stops and the members' begins (Jesus, Dec 28, 2026: "the rest of the info gated into the swarm
 * subscription"): what is inside, by name, then Join Swarm and "Sign in with Whop". A member never sees it on a page
 * they are signed in on (member.css, html[data-in]). A server component; nothing here is a member's number.
 */
export default function MembersOnly({ show, name, links, back, renderedAt }: { show: ShowKind; name?: string; links: HubLinks; back: string; renderedAt: number }) {
  const tiles = TILES[show];
  const rows = ROWS[show];
  return (
    <section className="mo" aria-labelledby="mo-h">
      <h2 id="mo-h"><i className="mo-lock" aria-hidden="true" />{name ? `The rest of ${name}` : show === "front" ? "Also inside" : "Inside Swarm"}</h2>
      {tiles ? (
        <ul className="mo-tiles">
          {tiles.map((t) => (
            <li key={t.name}>
              <Glyph icon={t.icon} />
              <b>{t.name}</b>
              <span>{t.line}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {rows ? (
        <ul className="mo-rows">
          {rows.map((r) => (
            <li key={r}>
              <b>{r}</b>
              <i aria-hidden="true" />
            </li>
          ))}
        </ul>
      ) : null}
      <SaleCta renderedAt={renderedAt} join={links.join} signIn={back} />
    </section>
  );
}
