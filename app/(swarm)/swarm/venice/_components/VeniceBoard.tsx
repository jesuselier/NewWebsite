"use client";

import type { ReactNode } from "react";
import type { VeniceCharts, VeniceView } from "@/lib/hub/venice";
import { Days, Ledger, Months, Price, Revenue, Supply } from "./Panels";
import VeniceHero from "./VeniceHero";
import { useVenice } from "./useVenice";

/** The page's numbers: the server's whole in the HTML, then moved by the chain itself (useVenice.ts), all from one state. */
export default function VeniceBoard({ view, charts, renderedAt, children }: { view: VeniceView; charts: VeniceCharts; renderedAt: number; children: ReactNode }) {
  const now = useVenice(view);
  return (
    <>
      <VeniceHero view={view} now={now} />
      <div className="ga-wrap">
        <p className="ga-what">Venice AI is a private AI app with its own token, VVV. When people pay for Venice, some VVV is burned.</p>
        <div className="ga-grid vn-grid">
          <Days bars={now.bars} />
          <Revenue />
          <Months months={view.months} usdNow={now.usd} />
          <Supply months={view.months} renderedAt={renderedAt} />
          <Ledger feed={now.feed} monthly={view.monthly} price={now.price} />
          <Price view={view} now={now} charts={charts} />
        </div>
        {children}
      </div>
    </>
  );
}
