import { liveScript } from "@/lib/hub/deskAsk";
import { DISCORD_JS } from "@/lib/member/discordKept";
import Discord from "./Discord";
import Still from "./Still";

/** The line about a chain that stands still, in room kept for it, and before it the script that asks for the live prices. Under it a member's own: their Discord is not connected. */
export default function StillRoom({ welcome }: { welcome: string }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: `${liveScript()};${DISCORD_JS}` }} />
      <div className="still-room">
        <Still />
      </div>
      <Discord href={welcome} />
    </>
  );
}
