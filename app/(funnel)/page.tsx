import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { BOT, MEMBER_WIN, OFFER, WINS, type WinShot } from "@/lib/funnel";
import NewYearArt from "./_components/NewYearArt";

// The New Year offer on one screen (lib/funnel.ts holds its facts). The personal homepage that stood here is at /home,
// whose own navigation leads to the rest of the site.
const TITLE = "New Year, New You: a Free Month of Swarm | Jesus Martinez";
const DESCRIPTION = `Open a ${OFFER.exchange} account with my link, deposit ${OFFER.deposit} and get a free month of Swarm, my AI crypto trading community.`;
const OG_IMAGE = { url: "/media/new-year-og-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "2027 in gold honeycomb cells under fireworks. New year, new you." };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { siteName: "Jesus Martinez", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function Start() {
  return (
    <a className="ny-btn" href={OFFER.href} target="_blank" rel="sponsored noopener noreferrer">
      Open my account
    </a>
  );
}

/** A screenshot that opens bigger, its P/L in words under it (Jesus: "let ppl click on the images to see the p/ls higher
 *  quality"): an HTML popover, so it needs no script; Esc, a press outside or Close shuts it. */
function Shot({ shot: w }: { shot: WinShot }) {
  const id = `win-${w.id}`;
  const picture = (alt: string) => (
    <>
      {w.post && (
        <span className="ny-post">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/wins/jesus.webp" alt="" width={160} height={160} loading="lazy" />
          <span>
            <b>Jesus Martinez</b> <small>{w.post.sent}</small>
          </span>
          <span>
            {w.post.text} <i>{w.post.tag}</i>
          </span>
        </span>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ny-pic" src={`/media/wins/${w.id}.webp`} alt={alt} width={w.width} height={w.height} loading="lazy" />
      {w.post?.after && <span className="ny-after">{w.post.after}</span>}
    </>
  );
  return (
    <>
      <button type="button" className="ny-shot" popoverTarget={id} aria-label={`See it bigger. ${w.post ? `Jesus Martinez, ${w.post.sent}: ${w.post.text}. ` : ""}${w.alt}`} style={{ "--r": w.width / w.height } as CSSProperties}>
        {picture("")}
      </button>
      <div className="ny-big" id={id} popover="auto" role="dialog" aria-label={w.title} style={{ "--r": w.width / w.height, "--rest": w.post ? "310px" : "200px" } as CSSProperties}>
        {picture(w.alt)}
        <p className="ny-pl">
          <span>{w.title}</span>
          <strong>{w.result}</strong>
          <span>{w.line}</span>
        </p>
        <button type="button" popoverTarget={id} popoverTargetAction="hide">
          Close
        </button>
      </div>
    </>
  );
}

export default function FunnelPage() {
  return (
    <>
      <main id="main">
        <section className="ny-hero" aria-labelledby="ny-h1">
          <NewYearArt />
          <a className="ny-logo" href="https://www.joinswarm.ai/join">
            {/* A small vector file with its size set: next/image would add nothing but a loader. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/swarm/logo/swarm-horizontal-compact-for-dark-bg.svg" alt="Swarm" width={160} height={49} />
          </a>
          <div className="ny-mid">
            <p className="ny-year" data-year="" aria-hidden="true">
              2027
            </p>
            <h1 id="ny-h1">New year, new you.</h1>
            <p className="ny-lede">
              Get a <strong>free month of Swarm</strong>, my AI crypto trading community.
            </p>
            <ol className="ny-steps">
              <li>
                <h2>Sign up on {OFFER.exchange}</h2>
                <p>Use my link</p>
              </li>
              <li>
                <h2>Deposit {OFFER.deposit}</h2>
                <p>{OFFER.bonus}</p>
              </li>
              <li className="ny-win">
                <h2>1 month free</h2>
                {BOT.href ? (
                  <p>
                    <a href={BOT.href} target="_blank" rel="noopener noreferrer">
                      {BOT.label}
                    </a>
                  </p>
                ) : (
                  <p className="ny-todo">{BOT.placeholder}</p>
                )}
              </li>
            </ol>
            <Start />
          </div>
        </section>

        {WINS.length > 0 && (
          <section className="ny-wins" aria-labelledby="ny-w">
            <h2 id="ny-w">Wins inside Swarm</h2>
            <figure className="ny-member">
              <figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={MEMBER_WIN.avatar} alt="" width={160} height={160} loading="lazy" />
                <p>
                  <cite>{MEMBER_WIN.name}</cite> <time>{MEMBER_WIN.sent}</time>
                </p>
                <blockquote>{MEMBER_WIN.said}</blockquote>
              </figcaption>
              <div>
                {MEMBER_WIN.shots.map((w) => (
                  <Shot key={w.id} shot={w} />
                ))}
              </div>
            </figure>
            <ul>
              {WINS.map((w) => (
                <li key={w.id}>
                  <Shot shot={w} />
                </li>
              ))}
            </ul>
            <p className="ny-fine">These are the wins, not every trade. Past wins don&apos;t promise future ones.</p>
          </section>
        )}
      </main>

      <footer className="ny-foot">
        <nav aria-label="More from Jesus Martinez">
          <a href="/home">About me</a>
          <a href="/latest">Videos</a>
          <a href="/connect">Contact</a>
        </nav>
        <p>{OFFER.exchange}&apos;s terms apply. Crypto is risky and you can lose money. Swarm is education and research, not financial advice.</p>
      </footer>
    </>
  );
}
