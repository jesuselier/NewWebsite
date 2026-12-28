"use client";

import { useState } from "react";
import { LABEL_MAX } from "@/lib/hub/whales";
import { setLabel, useLabels } from "./labels";
import "./window.css";

/** Names a wallet, for this member only. `onDone`: saved, or the label taken off. */
export default function LabelForm({ w, onDone }: { w: string; onDone: () => void }) {
  const was = useLabels()[w] ?? "";
  const [name, setName] = useState(was);
  const save = (to: string) => {
    setLabel(w, to);
    onDone();
  };
  return (
    <form className="lb" onSubmit={(e) => { e.preventDefault(); save(name); }}>
      <label>
        <span>Label, only you see it</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LABEL_MAX} placeholder="Name this wallet" autoComplete="off" autoFocus enterKeyHint="done" />
      </label>
      <button type="submit" disabled={!name.trim() && !was}>Save</button>
      {was ? <button type="button" className="lb-off" onClick={() => save("")}>Remove</button> : null}
    </form>
  );
}
