"use client";

import { useState, type FormEvent } from "react";

const WORDS = {
  sent: "Check your email to confirm. Already on the list? You're all set.",
  bad: "That email doesn't look right. Please check it.",
  slow: "Too many tries. Please try again in a few minutes.",
  down: "That didn't go through. Please try again.",
  off: "Sign-ups aren't switched on yet.",
} as const;
type Say = keyof typeof WORDS;

/** The free newsletter's box (Dec 28, 2026): an email address, and Mailchimp's own mail asks if it is really them. */
export default function Newsletter() {
  const [say, setSay] = useState<Say | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const next = await fetch("/swarm/api/hub/newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), site: form.get("site") }) })
      .then((r) => r.json() as Promise<{ say?: string }>)
      .then((x) => (x.say && x.say in WORDS ? (x.say as Say) : "down"), (): Say => "down");
    setSay(next);
    setBusy(false);
  };
  return (
    <section className="nl" aria-labelledby="nl-h">
      <div>
        <h2 id="nl-h">Free newsletter</h2>
        <p>Bittensor and AI crypto, from Jesus Martinez.</p>
      </div>
      {say === "sent" ? (
        <p className="nl-say" role="status">{WORDS.sent}</p>
      ) : (
        <form onSubmit={send}>
          <input type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="Your email" aria-label="Your email" aria-describedby="nl-say" aria-invalid={say === "bad" || undefined} />
          <input className="nl-x" type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <button type="submit" disabled={busy}>{busy ? "Sending" : "Sign up"}</button>
          <p id="nl-say" className="nl-say" role="status">{say ? WORDS[say] : null}</p>
        </form>
      )}
    </section>
  );
}
