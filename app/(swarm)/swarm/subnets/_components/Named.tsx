import type { ReactNode } from "react";

/** A subnet's name with what it does in two words after it (subnetTags.ts). Where both do not fit on the line, the name
    stands alone: a cut word says less than none. */
export default function Named({ name, tag }: { name: string; tag?: string }) {
  return <span className="nt"><b>{name}</b>{tag ? <small>{tag}</small> : null}</span>;
}

/** The same two words on the line under the name, after its number or its age: the line has more room for them. */
export function Under({ tag, children }: { tag?: string; children: ReactNode }) {
  return <span className="nt nt-u"><i>{children}</i>{tag ? <small>{tag}</small> : null}</span>;
}
