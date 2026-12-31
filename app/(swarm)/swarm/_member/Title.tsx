import type { ReactNode } from "react";
import "./desk.css";

/** A members' page's name, and what the page is set to on the same line, so its numbers start right under it (Dec 30, 2026).
    On a phone the bar over it has said the name (tabbar.css). */
export default function Title({ name, children }: { name: string; children?: ReactNode }) {
  return <header className="tm-title"><h1>{name}</h1>{children}</header>;
}
