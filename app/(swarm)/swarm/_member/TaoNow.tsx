"use client";

import { usdPrice } from "@/lib/hub/format";
import { useLiveTao } from "../hub/_components/liveData";

/** TAO's price at this moment, in the members' menu beside the page it leads to. Nothing until the page has heard it. */
export default function TaoNow() {
  const usd = useLiveTao();
  return usd === null ? null : <i className="mn-px">{usdPrice(usd)}</i>;
}
