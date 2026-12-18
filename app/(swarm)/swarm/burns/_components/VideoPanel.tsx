"use client";

import { pct, rateText } from "@/lib/hub/burns";
import { useBurns } from "./burnsStore";
import { useSplit } from "./Sources";
import { Tile } from "./Tiles";

/** Jesus's post on X with the video: a plain link, never loaded by the page (no embed, no script, no frame). */
export const VIDEO_POST = "https://x.com/JesusMartinez/status/2133342010111082552";
/** The video and its poster (the frame at 0.5 s), our own files: 1280 by 720, H.264 and AAC, 77.8 s, moov first. */
export const VIDEO_SRC = "/brand/swarm/video/tao-pool-tax-bathtub.mp4";
export const VIDEO_POSTER = "/brand/swarm/video/tao-pool-tax-bathtub-poster.webp";

/**
 * Why TAO is burning (Dec 18, 2026, Jesus: "include a video to my explanation"): his bathtub explainer of the pool tax,
 * the first panel under the fire, so a reader from his post sees it without scrolling far. The browser's own player:
 * nothing loads but the poster until play is pressed, it plays inline on an iPhone, and it works without JavaScript.
 * Beside it, labels only: the title, who and how long (1:17, as the players show 77.8 s), the tax's rate and the pool
 * tax's share of all TAO burned, named so it never reads as a share of TAO (the store's, as Pool tax and Where it comes
 * from show them), and the post on X. No gold (burns.css .bs-vid). The section's id is the How's link to it
 * (HowBurns.tsx, "#burns-video").
 */
export default function VideoPanel() {
  const bps = useBurns((s) => s.pools.bps);
  const split = useSplit();
  const share = split ? split.taxShare : null;
  return (
    <section className="panel bs-vid" id="burns-video" aria-labelledby="burns-vid">
      <header className="p-head">
        <h2 className="p-title" id="burns-vid">
          Why TAO is burning
        </h2>
        <p className="p-meta">
          <span>Jesus Martinez · 1:17</span>
        </p>
      </header>
      <div className="bv-media">
        <video
          className="bv-video"
          controls
          playsInline
          preload="none"
          poster={VIDEO_POSTER}
          width={1280}
          height={720}
          aria-label="Jesus Martinez explains Bittensor's pool tax with a bathtub"
          src={VIDEO_SRC}
        />
      </div>
      <div className="p-body">
        <div className="c-body">
          {bps > 0 || share !== null ? (
            <dl className="tiles bs-t2">
              {bps > 0 ? <Tile k="Pool tax" v={rateText(bps).replace(" a year", "")} u="a year" /> : null}
              {share !== null ? <Tile k="Pool tax share" v={pct(share)} s="of TAO burned" /> : null}
            </dl>
          ) : null}
          <a className="btn-out bv-x" href={VIDEO_POST} target="_blank" rel="noopener">
            Watch on X<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </section>
  );
}
