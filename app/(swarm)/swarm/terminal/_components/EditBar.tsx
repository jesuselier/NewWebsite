"use client";

import Icon from "./Icon";
import { ask, useEditing } from "./editing";
import { useSaved } from "./store";

/** The Terminal's own buttons at the top right: Edit, and while the tiles are being arranged, what there is to do and Done. */
export default function EditBar() {
  const on = useEditing();
  const mine = useSaved().layout !== null;
  return (
    <div className="tm-tools">
      {on ? (
        <>
          {mine ? <button type="button" onClick={() => ask("over")}>Start over</button> : null}
          <button type="button" onClick={() => ask("add")}><Icon of="plus" size={20} />Add a tile</button>
          <button type="button" className="tm-done" onClick={() => ask("edit")}>Done</button>
        </>
      ) : (
        <>
          <button type="button" className="tm-ask" onClick={() => ask("help")}><span aria-hidden="true">?</span><span className="sr-only">How to read this</span></button>
          <button type="button" onClick={() => ask("edit")}><Icon of="pen" size={20} /><span>Edit</span></button>
        </>
      )}
    </div>
  );
}
