import { liveScript } from "@/lib/hub/deskAsk";
import Still from "./Still";

/** The line about a chain that stands still, in room kept for it, and before it the script that asks for the live prices. */
export default function StillRoom() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: liveScript() }} />
      <div className="still-room">
        <Still />
      </div>
    </>
  );
}
