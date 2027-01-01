// Builds joinswarm.ai's legal pages (/terms, /privacy and /refunds, next.config.ts) in public/swarm-site/ from the design
// lab copies in design-lab/landing/a-core-glow/, with the fonts every Swarm page uses. The pitch page that stood at /join,
// with Whop's checkout inside it, was built here too until January 1, 2027 (Jesus: "I actually don't like the /join page
// at all. I think the main page joinswarm.ai is fine"): /join leads to the main page now, and the only checkout is Whop's.
// Its lab copy stays in that folder, and how it was built is in git (main at 2de38da).
// Usage: node scripts/build-swarm-site.mjs [--refetch-fonts]
// The fonts are fetched once into public/swarm-site/fonts and kept between runs, so the pages load nothing from third parties.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const src = `${root}design-lab/landing/a-core-glow/`;
const photos = `${root}design-lab/landing/assets/`;
const out = `${root}public/swarm-site/`;
const BASE = "/swarm-site";
const ORIGIN = "https://www.joinswarm.ai";
// Whop's Apple Pay domain association file (see the copy step below).
const APPLE_PAY_FILE = "apple-developer-merchantid-domain-association";
const APPLE_PAY_SHA256 = "5d3b5ecee0a3778d40f056bf81bb80dbd36f47e83435a5b41b963f5d414def4c";
// Bricolage Grotesque and Host Grotesk since December 28, 2026 (Jesus: "Yes, new font everywhere"). Unbounded and Hanken
// Grotesk are still downloaded, for martinezaccess.com's front page (app/(funnel)/layout.tsx) and the share pictures drawn
// in design-lab, but fonts.css no longer declares them.
const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@200..800&family=Host+Grotesk:wght@300..800&family=JetBrains+Mono:wght@500&family=Unbounded:wght@600&family=Hanken+Grotesk:wght@400;600&display=swap";
// Host Grotesk draws a hyphen as long as a dash (0.49 em); this one is Hanken Grotesk's (0.33 em), alone in its file.
const HYPHEN = "hyphen.woff2";
const FILES_ONLY = new Set(["Unbounded", "Hanken Grotesk"]);
// Google serves woff2 only to browsers it recognises.
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const PAGES = { "terms.html": "/terms", "privacy.html": "/privacy", "refunds.html": "/refunds" };
// Sitemap dates for app/(swarm)/swarm/sitemap.xml/route.ts, from each page's own "Last updated" (see writeSitemapDates).
const SITEMAP_DATES = `${root}lib/swarm-pages.json`;
const refetchFonts = process.argv.includes("--refetch-fonts");

function fail(message) {
  throw new Error(`build-swarm-site: ${message}`);
}

function replaceOnce(text, find, replacement, label) {
  if (!text.includes(find)) fail(`expected text not found (${label}); update this script to match the page.`);
  return text.replace(find, replacement);
}

async function download(url, file) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) fail(`${url} returned ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function fetchFonts() {
  const dir = `${out}fonts/`;
  if (!refetchFonts && existsSync(`${out}fonts.css`) && existsSync(dir)) return;
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f !== HYPHEN) rmSync(`${dir}${f}`);
  const res = await fetch(FONTS_URL, { headers: { "User-Agent": UA } });
  if (!res.ok) fail(`Google Fonts returned ${res.status}`);
  const css = await res.text();
  const files = new Map();
  const faces = [];
  for (const [, subset, body] of css.matchAll(/\/\* ([\w-]+) \*\/\s*@font-face \{([^}]+)\}/g)) {
    const family = body.match(/font-family: '([^']+)'/)[1];
    const weight = body.match(/font-weight: (\d+(?: \d+)?)/)[1];
    const url = body.match(/url\((https:[^)]+\.woff2)\)/)[1];
    const range = body.match(/unicode-range: ([^;]+);/)[1];
    // One variable file serves several weights; download it once.
    if (!files.has(url)) files.set(url, `${family.toLowerCase().replace(/ /g, "-")}-${subset}.woff2`);
    if (FILES_ONLY.has(family)) continue;
    const display = family === "Bricolage Grotesque" ? "block" : "swap";
    faces.push(
      `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:${display};` +
        `src:url(${BASE}/fonts/${files.get(url)}) format('woff2');unicode-range:${range}}`,
    );
  }
  faces.push(
    `@font-face{font-family:'Host Grotesk';font-style:normal;font-weight:300 800;font-display:swap;src:url(${BASE}/fonts/${HYPHEN}) format('woff2');unicode-range:U+002D}`,
  );
  if (faces.length < 2) fail("no @font-face rules in the Google Fonts response");
  for (const [url, name] of files) await download(url, `${dir}${name}`);
  writeFileSync(`${out}fonts.css`, `/* Bricolage Grotesque, Host Grotesk and JetBrains Mono (SIL Open Font License), self-hosted. */\n${faces.join("\n")}\n`);
}

const ANALYTICS = `<!-- This standalone page bypasses the Next.js layout and needs its own tracker. -->
<script>
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va("beforeSend", function (event) {
    const url = new URL(event.url);
    url.hash = "";
    url.search = "";
    return { ...event, url: url.href };
  });
</script>
<script defer src="/swarm-analytics.js"></script>
<script defer src="${BASE}/swarm-site.js"></script>`;

// The Whop Pixel (Jesus, November 20, 2026), pasted exactly as Whop's dashboard gives it for account biz_qENtbnvHPGkjkS.
// Whop's guide (docs.whop.com/developer/ads/pixel) puts it inside the <head> of every page, so every built page gets
// it. It goes on the production build only: the lab copy is a design preview and must not
// send page views to Whop. Don't reformat it; the check at the end of this script compares it character for character.
const WHOP_PIXEL = "<script>!function(w,d,s,u,n,a,b){if(w[n])return;a=w[n]={q:[],t:+new Date,s:[],o:u,track:function(){a.q.push([+new Date].concat([].slice.call(arguments)))},setScope:function(){a.s=[].slice.call(arguments).filter(function(x){return typeof x===\"string\"});a.q.push([+new Date,\"setScope\"].concat(a.s))},scope:function(){var c=[].slice.call(arguments);return{track:function(){a.q.push([+new Date].concat([].slice.call(arguments)).concat([{__scope:c}]))}}}};b=d.createElement(s);b.async=1;b.src=u+\"/s.js\";d.getElementsByTagName(s)[0].parentNode.insertBefore(b,d.getElementsByTagName(s)[0])}(window,document,\"script\",\"https://t.whop.tw\",\"whop\");whop.setScope(\"biz_qENtbnvHPGkjkS\");whop.track(\"page\");</script>";

function transformPage(name, html) {
  html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, "");
  html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.g[^"]*"[^>]*>\n/g, "");
  let fontsLinked = false;
  html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^"]*">\n/g, () => {
    if (fontsLinked) return "";
    fontsLinked = true;
    return `<link rel="stylesheet" href="${BASE}/fonts.css">\n`;
  });
  if (!fontsLinked) fail(`${name}: no Google Fonts stylesheet to replace`);
  html = html.replaceAll('href="../brand/swarm/swarm-tokens.css"', `href="${BASE}/swarm-tokens.css"`);
  html = html.replaceAll("../brand/", "/brand/");
  html = html.replace(/(href|src)="([\w-]+\.(?:css|js))"/g, `$1="${BASE}/$2"`);
  html = html.replace(/href="(index|terms|privacy|refunds)\.html(#[^"]*)?"/g, (_, page, hash = "") =>
    `href="${page === "index" ? "/" : `/${page}`}${hash}"`,
  );
  if (!html.includes('rel="canonical"')) {
    html = replaceOnce(html, "</title>\n", `</title>\n<link rel="canonical" href="${ORIGIN}${PAGES[name]}">\n`, `${name} title`);
  }
  if (name === "privacy.html") html = fixPrivacy(html);
  // The [CONFIRM ...] and [Data needed ...] notes and the legal pages' draft badge are for Jesus; they stay in the lab copy and never show on the live
  // site (Jesus, October 17). The build still lists them below, read from the lab copy.
  // A note may only follow wording that is complete without it, never stand in for a missing value: once stripped,
  // "no more than [CONFIRM: usage limit] of Swarm" went live as "no more than of Swarm".
  for (const [, before] of html.matchAll(/\b(\w+)\s*<span class="(?:cf|dn)">\[(?:CONFIRM|DATA NEEDED)/gi)) {
    if (/^(?:than|of|within|the|a|an|to|by|for|is|are|at|about|under|over|least|most|up|and|or)$/i.test(before)) {
      fail(`${name}: a [CONFIRM] or [Data needed] note stands in for a missing value after "${before}"`);
    }
  }
  html = html.replace(/ ?<span class="(?:cf|dn)">\[(?:CONFIRM|DATA NEEDED)[^\]]*\]<\/span>/gi, "");
  html = html.replace(/\s*<span class="lg-draft">[^<]*<\/span>/g, "");
  html = replaceOnce(html, "</head>", `${WHOP_PIXEL}\n</head>`, `${name} head (Whop Pixel)`);
  return replaceOnce(html, "</body>", `${ANALYTICS}\n</body>`, `${name} body`);
}

// The lab copy loads fonts and Three.js from CDNs and links the video out to YouTube.
// Production self-hosts both and plays the video in a youtube-nocookie player after a click,
// so the policy says what the production page actually does.
function fixPrivacy(html) {
  html = html.replace(/ ?<span class="cf">\[CONFIRM: production embeds youtube-nocookie\]<\/span>/g, "");
  html = replaceOnce(
    html,
    "<p>The site loads its fonts from Google Fonts and a 3D graphics library from jsDelivr, so those services receive your IP address when the page loads.</p>",
    "<p>The site serves its fonts and its 3D graphics library from its own host, so no font or code service learns about your visit.</p>",
    "privacy fonts paragraph",
  );
  html = replaceOnce(html, "\n        <li><strong>jsDelivr</strong> for a code library the website loads.</li>", "", "privacy jsDelivr list item");
  return replaceOnce(
    html,
    "<li><strong>Google</strong> for fonts, and YouTube for the intro video after you press play.</li>",
    "<li><strong>Google</strong> for YouTube, which plays the intro video after you press play.</li>",
    "privacy Google list item",
  );
}

// A page's lastmod is its visible "Last updated" date. Google trusts lastmod only while it is accurate.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function writeSitemapDates() {
  const pages = Object.entries(PAGES).map(([name, path]) => {
    const shown = readFileSync(`${out}${name}`, "utf8").match(/<span class="lg-date">Last updated (\w+) (\d{1,2}), (\d{4})<\/span>/);
    if (!shown) fail(`${name}: no "Last updated" date for the sitemap`);
    const month = MONTHS.indexOf(shown[1]) + 1;
    if (!month) fail(`${name}: unreadable "Last updated" month ${shown[1]}`);
    return { path, lastmod: `${shown[3]}-${String(month).padStart(2, "0")}-${shown[2].padStart(2, "0")}` };
  });
  writeFileSync(SITEMAP_DATES, `${JSON.stringify(pages, null, 2)}\n`);
}

function stripCssComments(css) {
  return `${css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*\n+/g, "\n").trim()}\n`;
}

mkdirSync(out, { recursive: true });
// Everything except the downloaded fonts is rebuilt from the lab copies on every run.
for (const entry of readdirSync(out)) {
  if (!["fonts", "fonts.css"].includes(entry)) rmSync(`${out}${entry}`, { recursive: true, force: true });
}
await fetchFonts();

for (const name of Object.keys(PAGES)) {
  writeFileSync(`${out}${name}`, transformPage(name, readFileSync(`${src}${name}`, "utf8")));
}
cpSync(`${src}legal.css`, `${out}legal.css`);
cpSync(`${root}design-lab/landing/swarm-site/swarm-site.js`, `${out}swarm-site.js`);
// Whop's Apple Pay domain file (December 3, 2026, for the checkout that stood on /join), byte for byte from
// https://whop.com/.well-known/apple-platform-integrator/apple-developer-merchantid-domain-association. It stays: it
// costs nothing, and a checkout on this site would need it again. next.config.ts serves it at Apple's path.
{
  const bytes = readFileSync(`${root}design-lab/landing/swarm-site/${APPLE_PAY_FILE}`);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== APPLE_PAY_SHA256) fail(`${APPLE_PAY_FILE}: not Whop's Apple Pay file (sha256 ${sha}); download it again from Whop`);
  writeFileSync(`${out}${APPLE_PAY_FILE}`, bytes);
}
writeFileSync(
  `${out}swarm-tokens.css`,
  stripCssComments(readFileSync(`${root}public/brand/swarm/swarm-tokens.css`, "utf8")),
);
// the founder's picture, which every page's structured data names
mkdirSync(`${out}img`);
const shared = readFileSync(`${root}design-lab/landing/swarm-site/structured-data.json`, "utf8");
for (const file of new Set([...shared.matchAll(/\/swarm-site\/img\/([\w.-]+)/g)].map((m) => m[1]))) cpSync(`${photos}${file}`, `${out}img/${file}`);

// Checks: nothing points back at the lab, the old site or a CDN, no internal note shows, and every local file exists.
const problems = [];
const blockers = [];
// What Whop sells (lib/hub/sale.ts has the month's price for every other page): the month, the year, and what members who
// joined at the early bird price keep. Any other "$" amount on a legal page fails, matched whole ($69.9, $69 and $670.00
// included), and so do "locked in" and "Coming soon".
const PRICES = ["$49.99", "$69.99", "$670"];
const SP = String.raw`(?:\s|[-\u2010\u2011]|&nbsp;|&#0*160;|&#x0*a0;)+`;
const NEVER = [
  ['"locked in"', new RegExp(`locked${SP}in`, "i")],
  ['"Coming soon"', new RegExp(`coming${SP}soon`, "i")],
  ["an em or en dash", /[\u2013\u2014]/],
  ["an internal [CONFIRM] or [Data needed] note", /\[(?:CONFIRM|DATA NEEDED)|review before launch/i],
  ["the old founding offer", /\b50 (?:founding )?seats\b|founding (?:seats?|members?|price|monthly)|\$49(?!\.99)\b/i],
  // the pages may link Whop's own pages, never a Swarm plan: the Join button says where Swarm is sold (lib/hub/joinWhop.ts)
  ["a Swarm plan on Whop", /whop\.com\/swarmai|\bplan_[A-Za-z0-9]/i],
  ["a Content Security Policy", /http-equiv="Content-Security-Policy"/i],
];
for (const entry of readdirSync(out, { recursive: true })) {
  if (!/\.(html|css|js)$/.test(entry)) continue;
  const text = readFileSync(`${out}${entry}`, "utf8");
  if (/martinezaccess/i.test(text)) problems.push(`${entry}: mentions martinezaccess`);
  if (text.includes("../")) problems.push(`${entry}: still has a ../ path`);
  if (/fonts\.g(oogleapis|static)\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/.test(text)) problems.push(`${entry}: still loads from a CDN`);
  for (const [, ref] of text.matchAll(/(?:href|src)="(\/(?:swarm-site|brand)\/[^"#?]+)"/g)) {
    if (!existsSync(`${root}public${decodeURIComponent(ref)}`)) problems.push(`${entry}: missing ${ref}`);
  }
  if (!entry.endsWith(".html")) continue;
  for (const [, ref] of text.matchAll(/<meta (?:property|name)="(?:og:image|twitter:image)" content="https:\/\/www\.joinswarm\.ai(\/[^"#?]+)"/g)) {
    if (!existsSync(`${root}public${decodeURIComponent(ref)}`)) problems.push(`${entry}: share image ${ref} is missing`);
  }
  for (const [amount] of text.matchAll(/\$\s?\d(?:[\d.,]*\d)?/g)) {
    if (!PRICES.includes(amount)) problems.push(`${entry}: shows ${amount}; the only prices are ${PRICES.join(", ")}`);
  }
  for (const [label, re] of NEVER) if (re.test(text)) problems.push(`${entry}: shows ${label}`);
  // the Whop Pixel exactly once, unaltered, inside <head>
  if (text.split(WHOP_PIXEL).length !== 2 || text.indexOf(WHOP_PIXEL) > text.indexOf("</head>")) problems.push(`${entry}: needs the Whop Pixel exactly once, inside <head>`);
}
for (const name of Object.keys(PAGES)) {
  for (const [chip] of readFileSync(`${src}${name}`, "utf8").matchAll(/\[(?:CONFIRM|DATA NEEDED)[^\]]*\]/gi)) {
    if (!chip.includes("youtube-nocookie")) blockers.push(`${name}: ${chip}`); // resolved by fixPrivacy
  }
}
if (problems.length) fail(`\n  ${problems.join("\n  ")}`);
writeSitemapDates();
console.log(`Built ${out}`);
if (blockers.length) {
  console.log(`\nOpen items, hidden on the live site until resolved (${blockers.length}):\n  ${blockers.join("\n  ")}`);
}
