import type { CSSProperties, ReactNode } from "react";
import "./waiting.css";

/**
 * A members' page until its numbers are there, in its own shape: its tabs and headings, and a bar where each number will
 * stand (Dec 31, 2026; it was a line of words over an empty slab, and the page jumped into place after it). It is in the
 * page's own text, so it is on screen before any code has run. Nothing in it can be used, and a screen reader hears one line.
 */
export default function Waiting({ failed, what = "chain", hush, children }: { failed: boolean; what?: "chain" | "market"; /** Only for somebody whose browser keeps a wallet (deskAsk.ts BAGS). */ hush?: boolean; children: ReactNode }) {
  return (
    <>
      <p role="status" className={failed ? "wt-say" : "sr-only"}>{failed ? `The ${what} didn’t answer. Trying again.` : `Reading the ${what}`}</p>
      <div className="wt" data-hush={hush || undefined} inert>{children}</div>
    </>
  );
}

/** Where a word or a number will be. */
export const Bar = ({ w, h }: { w: number; h?: number }) => <i className="wt-b" style={{ width: w, height: h }} />;

/** Beside the side menu: the room of the switch between dollars and TAO, whose side is only known once the code is there. */
export const UnitRoom = () => <i className="wt-b wt-wide wt-u" />;

/** Rows as high as the real ones (`wide`: beside the side menu). `logo` 0: they have none. `more`: numbers a wide screen has between the two ends. */
export function Rows({ n, high, wide = high, logo = 36, more = 0 }: { n: number; high: number; wide?: number; logo?: number; more?: number }) {
  return (
    <ul className="wt-rows" style={{ "--high": `${high}px`, "--wide": `${wide}px`, "--logo": `${logo}px` } as CSSProperties}>
      {Array.from({ length: n }, (_, i) => <li key={i}>{logo ? <i /> : null}<span />{Array.from({ length: more }, (_, k) => <u key={k} />)}<b /></li>)}
    </ul>
  );
}

/** Numbers under each other's names, two or three bars each. */
export const Nums = ({ n }: { n: number }) => <>{Array.from({ length: n }, (_, i) => <div className="wt-n" key={i}><Bar w={64} /><Bar w={80} h={20} /></div>)}</>;

/** For a choice that can't be made yet. */
export const none = () => {};
