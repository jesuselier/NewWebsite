import { Fragment, type ReactNode } from "react";
import type { Block, Inline } from "@/lib/hub/discordText";

/** A link in a post's text: http(s) only (lib/hub/discordText.ts safeHref), in a new tab, followed by no one. */
const POST_LINK_REL = "noopener noreferrer nofollow ugc";

/** A text's line breaks as <br>. */
function withBreaks(v: string, key: string): ReactNode {
  const parts = v.split("\n");
  if (parts.length === 1) return v;
  return parts.map((p, k) => (
    <Fragment key={`${key}-${k}`}>
      {k ? <br /> : null}
      {p}
    </Fragment>
  ));
}

function inline(nodes: Inline[], key: string, preview: boolean): ReactNode[] {
  return nodes.map((n, k) => {
    const id = `${key}.${k}`;
    switch (n.t) {
      case "text":
        return <Fragment key={id}>{withBreaks(n.v, id)}</Fragment>;
      case "code":
        return <code key={id}>{n.v}</code>;
      case "b":
        return <strong key={id}>{inline(n.c, id, preview)}</strong>;
      case "i":
        return <em key={id}>{inline(n.c, id, preview)}</em>;
      case "u":
        return <u key={id}>{inline(n.c, id, preview)}</u>;
      case "s":
        return <s key={id}>{inline(n.c, id, preview)}</s>;
      case "a":
        return (
          <a key={id} href={n.href} target="_blank" rel={POST_LINK_REL} tabIndex={preview ? -1 : undefined}>
            {inline(n.c, id, preview)}
          </a>
        );
    }
  });
}

/**
 * A Bittensor announcement's text (the panel's one place for prose, by Jesus's request, Dec 15, 2026), from the parsed
 * blocks of lib/hub/discordText.ts: React elements only, never HTML from the message. Paragraphs, bold heading lines,
 * bullet lists, quotes and code blocks; inside them bold, italic, underline, strike, code, line breaks and http(s)
 * links. A server component: nothing here reaches the browser but the rendered text.
 *
 * `preview`: the clamped copy of the newest post (Announcements.tsx), whose links stay clickable but are out of the Tab
 * order, so keyboard focus never lands on a link the clamp hides; the full copy, shown by "Show all", has them in it.
 */
export default function DiscordText({ blocks, preview = false }: { blocks: Block[]; preview?: boolean }) {
  return (
    <>
      {blocks.map((b, k) => {
        const id = `b${k}`;
        switch (b.t) {
          case "p":
            return <p key={id}>{inline(b.c, id, preview)}</p>;
          case "h":
            return (
              <p key={id} className="an-hd">
                <strong>{inline(b.c, id, preview)}</strong>
              </p>
            );
          case "ul":
            return (
              <ul key={id} className="an-ul">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${id}.${j}`, preview)}</li>
                ))}
              </ul>
            );
          case "quote":
            return (
              <blockquote key={id} className="an-q">
                <p>{inline(b.c, id, preview)}</p>
              </blockquote>
            );
          case "pre":
            return (
              <pre key={id} className="an-pre">
                <code>{b.v}</code>
              </pre>
            );
        }
      })}
    </>
  );
}
