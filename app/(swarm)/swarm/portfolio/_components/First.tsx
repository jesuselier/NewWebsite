"use client";

import { AddWallet } from "./Wallets";

/** Before anything is known to be held: the page's and the Terminal's. */
export default function First({ onHand }: { onHand: () => void }) {
  return (
    <section className="pf-first">
      <h2>Add your wallet</h2>
      <AddWallet first />
      <button type="button" className="btn-out pf-hand" onClick={onHand}>Add coins by hand</button>
    </section>
  );
}
