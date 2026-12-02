import { Fragment } from "react";
import type { Words } from "@/lib/hub/charts/liqLevels";

/**
 * A sentence from a whale chart's pure layout (lib/hub/charts/*.ts `Words`): plain parts as text, number parts as
 * <b class="num"> (tabular mono, text colour, never a data colour). Text nodes only.
 */
export default function WhaleWords({ words }: { words: Words }) {
  return (
    <>
      {words.map((p, i) =>
        p.b ? (
          <b key={i} className="num">
            {p.t}
          </b>
        ) : (
          <Fragment key={i}>{p.t}</Fragment>
        ),
      )}
    </>
  );
}
