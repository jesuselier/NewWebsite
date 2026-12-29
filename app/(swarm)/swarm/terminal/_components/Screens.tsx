"use client";

import { SCREENS, type ScreenKey } from "@/lib/hub/terminal";
import Pick from "../../subnets/_components/Pick";
import { Choose } from "./bits";

/** The five screens: side by side where there is room, one menu on a phone, so its tiles start a row higher (terminal.css shows one of the two). */
export default function Screens({ on, onPick }: { on: ScreenKey; onPick: (key: ScreenKey) => void }) {
  return (
    <>
      <Pick label="Screen" value={on} options={SCREENS} onPick={onPick} />
      <Choose label="Screen" value={on} options={SCREENS} onPick={onPick} />
    </>
  );
}
