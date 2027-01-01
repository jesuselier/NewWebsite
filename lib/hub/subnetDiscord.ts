// Where a subnet's people talk (Jan 1, 2027: two pages in three had no Discord link, and seven led to an invitation that had run out).
import { channelUrl } from "./discord.ts";
import { CHANNELS, CHANNELS_AT, DEAD_INVITES } from "./subnetChannels.ts";

/** An invitation's own part of its address; null for a channel's. */
export const inviteCode = (href: string): string | null => /^https:\/\/(?:www\.)?discord\.(?:gg|com\/invite)\/([\w-]+)\/?$/.exec(href)?.[1] ?? null;

/** What its team names on the chain (`own`), as long as that leads somewhere; else its channel in Bittensor's Discord. `since`: the block it took its number in. */
export function discordOf(n: number, since: number, own: string | undefined, list: Readonly<Record<number, string>> = CHANNELS, dead: readonly string[] = DEAD_INVITES, at = CHANNELS_AT): string | undefined {
  const ours = since <= at && list[n] ? channelUrl(list[n]) : undefined;
  if (!own) return ours;
  const code = inviteCode(own);
  // the channel the number's last subnet had is often still named on the chain
  const gone = code ? dead.includes(code) : ours !== undefined && own.startsWith(channelUrl("")) && !own.startsWith(ours);
  return gone ? ours : own;
}
