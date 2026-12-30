import { notFound } from "next/navigation";

// next.config.ts rewrites every joinswarm.ai address that is no page here, so a mistyped or retired one is a real 404 (not
// a redirect to the front page, which Google takes for one) with a way on: ../not-found.tsx. Until Dec 30, 2026 this was a
// file of the pitch page's that said only "Back to Swarm".
export const dynamic = "force-static";

export default function PageNotFound(): never {
  notFound();
}
