import type { HubLinks } from "@/lib/hub/links";
import DeskFirst from "../../_member/DeskFirst";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import "../../whales/_components/whales.css";
import EditBar from "../_components/EditBar";
import TerminalDesk from "../_components/TerminalDesk";
import "../../trending/_components/trending.css";
import "../../portfolio/_components/portfolio.css";
import "../../portfolio/_components/worth.css";
import "../_components/terminal.css";

// The members' terminal (Dec 28, 2026). joinswarm.ai/terminal shows members this, and everyone else terminal/page.tsx.
// Its numbers come after it (lib/hub/sources-desk.ts). On a computer the bar has the members' pages in it and the tiles
// start right under it, so a whole screen of them shows at once (Dec 29, 2026).
export default function TerminalView({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh tmv">
      <DeskFirst page="terminal" next />
      <GammaBarTop links={links} live here="terminal" tabs={<MemberTabs links={links} here="terminal" />} tools={<EditBar />} />
      <main>
        <div className="tm-in">
          <h1 className="sr-only">Terminal</h1>
          <TerminalDesk base={links.subnets} />
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}
