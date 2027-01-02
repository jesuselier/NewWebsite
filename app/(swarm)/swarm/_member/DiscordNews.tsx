"use client";

import { DISCORD_MARK } from "../subnets/_components/LinkIcons";
import { keptList } from "./kept";

// What was written on Discord is left out of the news until a member asks for it (Jesus, Jan 2, 2027: "make discord
// messages not show up by default on news & have to be toggled on if you want them"). One switch for the Terminal's News
// and every subnet's own, kept in this browser.
const wanted = keptList("swarm-news-discord", (x): x is true => x === true, 1);
export const useDiscord = (): boolean => wanted.use()?.[0] ?? false;

export function DiscordSwitch() {
  const on = useDiscord();
  return (
    <div className="sn-pick dc-pick">
      <button type="button" aria-pressed={on} aria-label="Show Discord messages" onClick={() => wanted.put(on ? [] : [true])}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={DISCORD_MARK} fill="currentColor" /></svg>
        <span>Discord</span>
      </button>
    </div>
  );
}
