/**
 * A members' page asks for its numbers as soon as its text arrives, while its code is still on the way; useDesk.ts takes the
 * answer. A script of its own words, not a preload link: a browser that will not hand a preloaded answer on asks twice
 * (WebKit did, tested Dec 28, 2026).
 */
export default function DeskFirst({ page }: { page: "terminal" | "whales" | "trending" }) {
  return <script dangerouslySetInnerHTML={{ __html: `(window.swarmDesk=fetch("/swarm/api/hub/desk/${page}")).catch(function(){})` }} />;
}
