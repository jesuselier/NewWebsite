import type { Announcement } from "@/lib/hub/discord";
import DiscordText from "./DiscordText";

/** The post's time (UTC) and, when it is signed, its author. */
function Meta({ p }: { p: Announcement }) {
  return (
    <div className="an-meta">
      <time dateTime={new Date(p.ts).toISOString()}>{p.when}</time>
      {p.author ? <span className="an-by">{p.author}</span> : null}
    </div>
  );
}

function OpenInDiscord({ url }: { url: string }) {
  return (
    <a className="an-open" href={url} target="_blank" rel="noopener noreferrer">
      Open in Discord<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * Bittensor announcements (Jesus, Dec 15, 2026: "id like this on the site"): the posts of Bittensor's #announce on
 * Discord, read every ten minutes on the server (lib/hub/sources-discord.ts, lib/hub/discord.ts; every minute until Dec
 * 16, 2026). The hub's one panel with prose, kept compact and quiet: the newest post (its date, its signature, its
 * first line that is not a greeting as the headline, then its text clamped to a few lines with a native "Show all", and
 * a link to it on Discord), then up to four earlier posts as one row each (date, headline) that open in place. Native
 * details only: the same with JavaScript off, and nothing moves after load (the text is the server's; opening is the
 * reader's own action). No tiles, no chart, no accent colour. Without posts (no token, Discord down with nothing
 * cached) the panel is not rendered at all.
 *
 * A text that can be clamped comes twice: the clamped preview (an-clamp), its links out of the Tab order, and the whole
 * text (an-full), shown instead of it by "Show all" (announce.css). So Tab never reaches a link the clamp hides, and
 * nothing can scroll the clamped box (overflow: clip).
 */
export default function Announcements({ posts }: { posts: Announcement[] }) {
  if (!posts.length) return null;
  const [top, ...rest] = posts;
  // "Show all" only where the text can be longer than its clamp (announce.css: "m" only on narrow panels)
  const more = top.body.length > 0 && top.size !== "s";
  return (
    <section className="panel full an-p" id="announcements" aria-labelledby="announcements-t">
      <div className="p-head">
        <h3 className="p-title" id="announcements-t">
          Bittensor announcements
        </h3>
        <p className="c-src an-src">Bittensor Discord, #announce</p>
      </div>
      <div className="p-body">
        <div className="an-b">
          <article className="an-top" data-size={top.size} aria-labelledby="an-top-h">
            <Meta p={top} />
            {/* the post's own first line, styled as a headline but not a heading (Dec 16, 2026): the page's outline keeps
                to its sections and panels, not Discord's wording; it still names the article. A div, not a p: the
                panels' paragraphs are their meta, source and status lines only (tests/hub-shell.test.mjs) */}
            <div className="an-hl" id="an-top-h">
              {top.headline}
            </div>
            {more ? (
              <>
                <div className="an-text an-clamp">
                  <DiscordText blocks={top.body} preview />
                </div>
                <div className="an-text an-full">
                  <DiscordText blocks={top.body} />
                </div>
              </>
            ) : top.body.length ? (
              <div className="an-text">
                <DiscordText blocks={top.body} />
              </div>
            ) : null}
            <div className="an-acts">
              {more ? (
                <details className="an-all">
                  <summary>
                    <span className="an-more">Show all</span>
                    <span className="an-less">Show less</span>
                  </summary>
                </details>
              ) : null}
              <OpenInDiscord url={top.url} />
            </div>
          </article>
          {rest.length ? (
            <div className="an-earlier">
              <h4 className="an-eh" id="an-earlier-h">
                Earlier
              </h4>
              <ul className="an-list" aria-labelledby="an-earlier-h">
                {rest.map((p) => (
                  <li key={p.id}>
                    <details className="an-row">
                      <summary>
                        <time className="an-day" dateTime={new Date(p.ts).toISOString()}>
                          {p.day}
                        </time>
                        <span className="an-rh">{p.headline}</span>
                      </summary>
                      <div className="an-rb">
                        <Meta p={p} />
                        {p.body.length ? (
                          <div className="an-text">
                            <DiscordText blocks={p.body} />
                          </div>
                        ) : null}
                        <OpenInDiscord url={p.url} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
