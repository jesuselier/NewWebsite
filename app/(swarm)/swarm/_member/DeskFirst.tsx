import { firstScript, type DeskPage } from "@/lib/hub/deskAsk";

/**
 * A members' page asks for its numbers as soon as its text arrives, while its code is still on the way; useDesk.ts takes the
 * answer. A script of its own words, not a preload link: a browser that will not hand a preloaded answer on asks twice
 * (WebKit did, tested Dec 28, 2026). The Terminal asks for what its open screen reads at the same time, not after its numbers.
 */
export default function DeskFirst({ page, next = false }: { page: DeskPage; /** The Terminal: what its open screen reads, too. */ next?: boolean }) {
  return <script dangerouslySetInnerHTML={{ __html: firstScript(page, next) }} />;
}
