# swarm-site (production-only files)

`scripts/build-swarm-site.mjs` builds joinswarm.ai's legal pages in `public/swarm-site/` from `../a-core-glow/` and copies `swarm-site.js` in, which points their links at the files on preview hosts.

`structured-data.json` is the JSON-LD every Swarm page shares: the site's name, the organisation and the founder. Each page adds its own node (`jsonLd()` in its `page.tsx`).

Rebuild after any change to a legal page: `node scripts/build-swarm-site.mjs`. Do not edit `public/swarm-site/` by hand.
