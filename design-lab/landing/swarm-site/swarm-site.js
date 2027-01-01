/* Production-only behaviour for joinswarm.ai's legal pages. scripts/build-swarm-site.mjs copies this file into
   public/swarm-site/ and loads it on each of them; the design lab copies never load it. */
(() => {
  // Off joinswarm.ai (Vercel previews, localhost) the clean /terms, /privacy and /refunds addresses and Swarm's front
  // page at / do not exist, so those links point at the files and at /swarm instead.
  if (/(^|\.)joinswarm\.ai$/.test(location.hostname)) return;
  for (const a of document.querySelectorAll('a[href="/terms"], a[href="/privacy"], a[href="/refunds"]')) {
    a.href = `/swarm-site${a.getAttribute("href")}.html`;
  }
  for (const a of document.querySelectorAll('a[href="/"]')) a.href = "/swarm";
})();
