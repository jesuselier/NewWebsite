// The three steps on joinswarm.ai/welcome (Dec 30, 2026, asked for by Jesus's business partner): Whop gives the Swarm role
// on Discord only to a member whose Discord is connected there, so whoever skips that never gets in by themselves. The
// order is Whop's own ("you must first attach an existing Discord account", then "Claim Access":
// docs.whop.com/memberships-and-access/access-discord-server/access-a-discord-server).
// Step 1 is the member's orders and not whop.com/joined/swarmai: signed out, that one opens the sales page with a Join
// button, and a member could pay twice. Every address here asks a signed-out person to sign in first, then goes on.
// Pure: no run-time imports (the tests load it with Node's type stripping).

export const CLAIM = [
  { name: "Log in to Whop", line: "Use the email you paid with. Swarm is in your orders.", go: "Log in", href: "https://whop.com/@me/settings/orders/" },
  { name: "Connect Discord", line: "Press Connect, then Authorize. Your Swarm role comes from this.", go: "Connect Discord", href: "https://whop.com/@me/settings/external-accounts/" },
  { name: "Claim your access", line: "Pick your Discord account and press Claim Access. The server opens.", go: "Claim access", href: "https://whop.com/swarmai/exp_ixzX6p4Xb7RTP5/app/" },
] as const;

/**
 * Whop sends a buyer to /welcome after a payment that needed a page of its own too, whatever came of it, with
 * ?status=succeeded, failed or canceled (its "Embed checkout" guide); any other word means the charge is still going
 * through. The page's words follow html[data-pay] (welcome.css): "no" or "wait"; without it, or without JavaScript, the
 * welcome. It is only the look: Whop alone gives access.
 */
export const PAY_JS = `(function(){var m=/[?&]status=([^&]*)/.exec(location.search);if(m&&m[1]&&m[1]!=="succeeded")document.documentElement.dataset.pay=/^(failed|canceled)$/.test(m[1])?"no":"wait"})()`;
