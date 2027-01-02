/** What is inside, in pictures (Jesus, Dec 28, 2026: "a reel of different features right under it"), a name under each:
    drawings, never the pages themselves (Dec 30: "don't leak the exact screenshots"; scripts/build-feature-art.mjs). */
const REEL = [
  { file: "terminal", name: "Terminal" },
  { file: "portfolio", name: "Portfolio" },
  { file: "whales", name: "Whale Watch" },
  { file: "trending", name: "Trending" },
  { file: "signals", name: "Signals" },
  { file: "scores", name: "Trade or Hold" },
  { file: "crypto", name: "Crypto" },
  { file: "news", name: "News" },
] as const;

/** The strip runs by on its own and stops under a finger, a pointer or the keyboard; the second copy closes the loop. */
export default function Reel() {
  return (
    <div className="mp-reel" tabIndex={0} role="region" aria-label="Inside Swarm">
      <div className="mp-run">
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy ? true : undefined}>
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
