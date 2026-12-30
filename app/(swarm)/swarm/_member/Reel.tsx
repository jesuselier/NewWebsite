/** What is inside, in pictures (Jesus, Dec 28, 2026: "a reel of different features right under it"): the members' own pages as
    they were that day (Crypto: Dec 29), a name under each. Pictures only: nothing of today's numbers is on this page. */
const REEL = [
  { file: "terminal", name: "Terminal" },
  { file: "whales", name: "Whale Watch" },
  { file: "crypto", name: "Crypto momentum" },
  { file: "scores", name: "Trade or Hold scores" },
  { file: "heatmap", name: "Heatmaps" },
  { file: "compare", name: "Compare subnets" },
  { file: "flow", name: "Stake flow" },
  { file: "screener", name: "Subnet screener" },
] as const;

/** The strip runs by on its own and stops under a finger or a pointer; the second copy closes the loop. */
export default function Reel() {
  return (
    <div className="mp-reel">
      <div className="mp-run">
        {[0, 1].map((copy) => (
          <ul key={copy} aria-label={copy ? undefined : "Inside Swarm"} aria-hidden={copy ? true : undefined}>
            {REEL.map((r) => (
              <li key={r.file}>
                {/* Small finished pictures with their size set: next/image would add nothing but a loader. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/brand/swarm/reel/${r.file}.webp`} alt="" width={720} height={450} loading="lazy" decoding="async" />
                <span>{r.name}</span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
