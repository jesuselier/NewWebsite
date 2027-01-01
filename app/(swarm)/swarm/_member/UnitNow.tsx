"use client";

import { setUnit, useUnit } from "../subnets/_components/unit";

/** On a phone the currency is one button in the page's bar, the same place on every page, and not a switch among each page's own. */
export default function UnitNow() {
  const unit = useUnit();
  const other = unit === "usd" ? "TAO" : "USD";
  return <button type="button" className="ga-unit" aria-label={`${unit === "usd" ? "USD" : "TAO"}, show amounts in ${other}`} onClick={() => setUnit(unit === "usd" ? "tao" : "usd")}>{unit === "usd" ? "USD" : "TAO"}</button>;
}
