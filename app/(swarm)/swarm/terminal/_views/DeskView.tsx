import type { ReactNode } from "react";
import { heatViewScript } from "@/lib/hub/charts/bubbleView";
import { partsScript } from "@/lib/hub/hubParts";
import type { HubLinks } from "@/lib/hub/links";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import "../../whales/_components/whales.css";
import DeskStart from "../_components/DeskStart";
import DeskSwitch from "../_components/DeskSwitch";
import EditBar from "../_components/EditBar";
import { OnTrade, TradeRoom } from "../_components/Rooms";
import TerminalDesk from "../_components/TerminalDesk";
import "../../trending/_components/trending.css";
import "../../portfolio/_components/portfolio.css";
import "../../portfolio/_components/worth.css";
import "../_components/terminal.css";

/**
 * The members' terminal (Dec 28, 2026). joinswarm.ai/terminal shows members this, and everyone else terminal/page.tsx. Its
 * numbers come after it (lib/hub/sources-desk.ts). On a computer the bar has the members' pages in it and the tiles start
 * right under it, so a whole screen of them shows at once (Dec 29, 2026). Since Dec 31 the hub is its other side, a switch
 * in the bar away (DeskSwitch.tsx): `children` is that side's panels (hub/HubPage.tsx), and next to nothing on Trade, whose
 * tiles are here, kept as they were while the panels are read (Rooms.tsx).
 */
export default function DeskView({ links, children }: { links: HubLinks; children: ReactNode }) {
  return (
    <>
      {/* which panel shows and how the heatmaps open, said before anything is drawn (hubParts.ts, bubbleView.ts); here and
          not in the hub's page, whose scripts would not run when a member comes to it from Trade */}
      <script dangerouslySetInnerHTML={{ __html: `${heatViewScript()};${partsScript()}` }} />
      <DeskStart js={`${heatViewScript()};${partsScript()}`} />
      <div className="gam sn wh tmv">
        <GammaBarTop links={links} live here="terminal" tabs={<><DeskSwitch trade={links.terminal} analytics={links.hub} /><MemberTabs links={links} /></>} tools={<OnTrade><EditBar /></OnTrade>} />
        <TradeRoom>
          <main>
            <div className="tm-in">
              <h1 className="sr-only">Terminal</h1>
              <TerminalDesk base={links.subnets} />
            </div>
          </main>
        </TradeRoom>
        <SubnetLife live />
      </div>
      {children}
    </>
  );
}
