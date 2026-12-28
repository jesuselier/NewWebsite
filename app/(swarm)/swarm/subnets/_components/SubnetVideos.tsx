import Image from "next/image";
import { clock, videoHref, type SubnetVideo } from "@/lib/hub/subnetPages";

// JM Crypto's own videos about the subnet (Dec 27, 2026; approved Dec 26): the long one and the Short, side by side, each
// a link to YouTube, the long one at this subnet's own chapter. The picture comes through our own image route, so
// YouTube hears nothing until a video is opened; without it the card is still a card.
export default function SubnetVideos({ name, videos }: { name: string; videos: SubnetVideo[] }) {
  return (
    <section className="sv" aria-labelledby="sv-h">
      <h2 id="sv-h">Watch: {name}</h2>
      <div className="sv-row">
        {videos.map((v) => (
          <a key={v.id} className="sv-c" data-short={v.short ? "" : undefined} href={videoHref(v)} target="_blank" rel="noopener">
            <span className="sv-pic">
              <Image src={`https://i.ytimg.com/vi/${v.id}/${v.short ? "hqdefault" : "hq720"}.jpg`} alt="" fill sizes={v.short ? "240px" : "(max-width: 767px) 100vw, 640px"} />
              <i className="sv-play" aria-hidden="true" />
              <i className="sv-t">{v.short ? "Short" : clock(v.secs)}</i>
            </span>
            <b>{v.title}</b>
            <span className="sv-by">JM Crypto on YouTube{v.on ? `, ${v.on}` : ""}{v.at ? `. ${name} starts at ${clock(v.at)}` : ""}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
