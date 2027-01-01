"use client";

import type { ReactNode } from "react";
import type { VeniceCharts, VeniceView } from "@/lib/hub/venice";
import type { PaidDay } from "@/lib/hub/venicePaid";
import { Credits, Days, Ledger, Months, Plans, Price, Revenue, Said, Supply, Tokenomics, Usage } from "./Panels";
import VeniceHero from "./VeniceHero";
import { useVenice } from "./useVenice";

/** The page's numbers: the server's whole in the HTML, then moved by the chain itself (useVenice.ts), all from one state. */
export default function VeniceBoard({ view, charts, paid, children }: { view: VeniceView; charts: VeniceCharts; paid: readonly PaidDay[]; children: ReactNode }) {
  const now = useVenice(view);
  return (
    <>
      <VeniceHero view={view} now={now} />
      <div className="ga-wrap">
        <p className="ga-what">Venice AI is a private AI app with its own token, VVV. When people pay for Venice, some VVV is burned.</p>
        <div className="ga-grid vn-grid">
          <Said sales={now.sales} />
          <Days bars={now.bars} />
          <Tokenomics view={view} />
          <Usage />
          <Plans days={paid} />
          <Credits days={paid} />
          <Revenue />
          <Months months={view.months} usdNow={now.usd} />
          <Supply months={view.months} />
          <Ledger feed={now.feed} monthly={view.monthly} price={now.price} />
          <Price view={view} now={now} charts={charts} />
        </div>
        {children}
      </div>
    </>
  );
}
