import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { NEXT_PLAN, WHOP_ELEMENTS_URL, checkoutSandbox, headClock, withNextPlan } from "../scripts/swarm-checkout-sandbox.mjs";

// The embedded Whop checkout on /join (design-lab/landing/a-core-glow/checkout.js), run with the page's head clock in
// node:vm against the fake page in scripts/swarm-checkout-sandbox.mjs. scripts/build-swarm-site.mjs runs the same
// model at every edge of the sale; these tests cover the rest: what loads when, the options Whop gets, the fallback.
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const PAGE = read("design-lab/landing/a-core-glow/index.html");
const HEAD = headClock(PAGE);
const CHECKOUT = read("design-lab/landing/a-core-glow/checkout.js");
// the monthly plan on Whop's page since Jan 1, 2027, and a stand-in for what comes after it (the sandbox says why)
const PLAN = { now: "plan_tdbMr6iww3bwi", next: NEXT_PLAN };
const END = Date.UTC(2100, 0, 1, 5); // no end is set (lib/hub/sale.ts)
const SALE_DAY = "2026-12-10T17:00:00Z"; // Thu Dec 10, noon ET
const OPTIONS = {
  plan: PLAN.now,
  returnUrl: "https://www.joinswarm.ai/welcome",
  metadata: { source: "joinswarm.ai/join" },
  appearance: { theme: { appearance: "dark", accentColor: "amber", grayColor: "gray" }, variables: { "--radius": "14px" } },
};

/** A /join tab at `iso`, parsed (checkout.js run, DOMContentLoaded fired); nothing near the viewport yet. */
function tab(iso = SALE_DAY, page = {}) {
  const c = checkoutSandbox({ head: HEAD, checkout: withNextPlan(CHECKOUT), iso, ...page });
  c.boot();
  c.fire("DOMContentLoaded");
  return c;
}
/** The tab's options as plain data (they were made in another realm). */
const plain = (x) => JSON.parse(JSON.stringify(x));

test("nothing from Whop loads on first paint; the checkout waits until it is within 900px of the viewport", () => {
  const c = tab();
  assert.equal(c.scripts.length, 0);
  assert.equal(c.box.dataset.co, "idle");
  assert.equal(c.observers.length, 1);
  assert.deepEqual(plain(c.observers[0].options), { rootMargin: "900px 0px" });
  c.near();
  assert.equal(c.scripts.length, 1);
  const s = c.scripts[0];
  assert.equal(s.tag, "script");
  assert.equal(s.src, WHOP_ELEMENTS_URL);
  assert.equal(s.async, true);
  assert.deepEqual(plain(s.attrs), { "data-whop-elements": "" });
  assert.equal(c.box.dataset.co, "loading");
  assert.ok(c.observers[0].off, "the observer stops after the first report");
  // a second request (a Join Swarm click while loading) does not add the script again
  c.click("#checkout");
  assert.equal(c.scripts.length, 1);
});

test("a Join Swarm click loads the checkout at once and moves focus to its heading", () => {
  const c = tab();
  c.click("#checkout");
  assert.equal(c.scripts.length, 1);
  // after the browser's own jump to #checkout, which runs after the click handlers and resets focus
  assert.equal(c.focused, null);
  c.wait(c.now);
  assert.deepEqual(plain(c.focused), { id: "checkout-h", options: { preventScroll: true } });
  c.load();
  assert.equal(c.box.dataset.co, "mounted");
  assert.deepEqual(c.plans(), [PLAN.now]);
});

test("clicks that open a new tab or window, or that another script handled, load nothing", () => {
  for (const extra of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
    const c = tab();
    c.click("#checkout", extra);
    c.wait(c.now);
    assert.equal(c.scripts.length, 0, JSON.stringify(extra));
    assert.equal(c.focused, null, JSON.stringify(extra));
  }
  const other = tab();
  other.click("#faq");
  assert.equal(other.scripts.length, 0);
});

test("a page opened at /join#checkout, or in a browser without IntersectionObserver, loads it at once", () => {
  const arrival = tab(SALE_DAY, { hash: "#checkout" });
  assert.equal(arrival.scripts.length, 1);
  // keyboard users start at the checkout (the welcome page's retry link opens /join#checkout), once the page has loaded
  // (the browser's jump to the fragment resets focus until then)
  assert.equal(arrival.focused, null);
  arrival.fire("load");
  arrival.wait(arrival.now);
  assert.deepEqual(plain(arrival.focused), { id: "checkout-h", options: { preventScroll: true } });
  const faq = tab(SALE_DAY, { hash: "#faq" });
  faq.fire("load");
  faq.wait(faq.now);
  assert.equal(faq.scripts.length, 0);
  assert.equal(faq.focused, null);
  const old = tab(SALE_DAY, { intersectionObserver: false });
  assert.equal(old.scripts.length, 1);
  old.load();
  assert.deepEqual(old.plans(), [PLAN.now]);
});

test("the checkout Whop gets: the plan, the welcome page, the source, dark with the amber accent, no onComplete", () => {
  const c = tab();
  c.near();
  c.load();
  assert.equal(c.handles.length, 1);
  const h = c.handles[0];
  assert.deepEqual(plain(h.options), OPTIONS);
  assert.equal(h.element, "checkout");
  assert.deepEqual(Object.keys(h.props), ["onError"]);
  assert.equal(h.target, c.slot);
  assert.equal(c.slot.children, 1);
  assert.equal(c.box.dataset.co, "mounted");
});

test("Whop's script already on the page: the checkout mounts without loading it again", () => {
  const c = tab();
  c.define();
  c.near();
  assert.equal(c.scripts.length, 0);
  assert.deepEqual(c.plans(), [PLAN.now]);
});

test("utm_* parameters become Whop's attribution and ?a= its affiliate code", () => {
  const c = tab(SALE_DAY, {
    search: "?utm_source=youtube&utm_medium=video&utm_campaign=%20launch%20&utm_term=swarm&utm_content=desc&utm_id=42&utm_empty=&ref=x&a=jm_crypto",
  });
  c.near();
  c.load();
  assert.deepEqual(plain(c.handles[0].options), {
    ...OPTIONS,
    attribution: {
      utmSource: "youtube",
      utmMedium: "video",
      utmCampaign: "launch",
      utmTerm: "swarm",
      utmContent: "desc",
      utm: { utm_id: "42" },
    },
    affiliateCode: "jm_crypto",
  });
  // no parameters: neither key
  const bare = tab();
  bare.near();
  bare.load();
  assert.ok(!("attribution" in bare.handles[0].options) && !("affiliateCode" in bare.handles[0].options));
  // a long value is cut to 200 characters; an affiliate code that is not a plain code is dropped
  const odd = tab(SALE_DAY, { search: `?utm_source=${"y".repeat(300)}&a=${encodeURIComponent("<script>")}` });
  odd.near();
  odd.load();
  assert.equal(odd.handles[0].options.attribution.utmSource.length, 200);
  assert.ok(!("affiliateCode" in odd.handles[0].options));
  for (const a of ["", "a b", "x".repeat(65), "jm/crypto"]) {
    const t = tab(SALE_DAY, { search: `?a=${encodeURIComponent(a)}` });
    t.near();
    t.load();
    assert.ok(!("affiliateCode" in t.handles[0].options), JSON.stringify(a));
  }
});

test("a visit that came with a code keeps it: on the checkout, and on Pay on Whop (Jan 1, 2027)", () => {
  const plainPay = "https://whop.com/swarmai/earlybirdvip/";
  // the code on the page's own address: kept for the visit, and on the fallback once it is pressed
  const own = tab(SALE_DAY, { search: "?a=jm_crypto&utm_source=youtube&ref=x" });
  assert.equal(own.pay.href, plainPay, "the head clock knows the link by its plain address until then");
  own.pay.on.click();
  assert.equal(own.pay.href, `${plainPay}?a=jm_crypto&utm_source=youtube`);
  own.pay.on.auxclick();
  assert.equal(own.pay.href, `${plainPay}?a=jm_crypto&utm_source=youtube`, "once, however often");
  assert.equal(own.kept["swarm-from"], "?a=jm_crypto&utm_source=youtube&ref=x");
  // none on the address: the one another page of the site kept
  const later = tab(SALE_DAY, { kept: { "swarm-from": "?a=jm_crypto" } });
  later.near();
  later.load();
  assert.equal(later.handles[0].options.affiliateCode, "jm_crypto");
  later.pay.on.click();
  assert.equal(later.pay.href, `${plainPay}?a=jm_crypto`);
  // the year's link in the price card, which leads to Whop too
  later.year.on.click();
  assert.equal(later.year.href, `${plainPay}?a=jm_crypto`);
  // nobody's visit: nothing changes
  const none = tab();
  none.pay.on.click();
  assert.equal(none.pay.href, plainPay);
  // and every free page puts the same code on its Join buttons
  const carry = read("app/(swarm)/swarm/_member/joinLinks.ts");
  assert.ok(carry.includes('const KEY = "swarm-from";') && CHECKOUT.includes("const FROM = 'swarm-from';"));
  for (const f of ["subnets/_components/SubnetLife.tsx", "gamma/_components/GammaPageLife.tsx", "burns/_components/BurnsClient.tsx", "hub/_components/HubClient.tsx"]) assert.match(read(`app/(swarm)/swarm/${f}`), /^ {4}carryCampaign\(\);$/m);
});

test("a crafted link can't send Whop a huge or odd attribution", () => {
  const options = (search) => {
    const t = tab(SALE_DAY, { search });
    t.near();
    t.load();
    return plain(t.handles[0].options);
  };
  // markup or control characters: the value is dropped, the rest stays
  const marked = options(`?utm_source=${encodeURIComponent("<script>alert(1)</script>")}&utm_medium=${encodeURIComponent("a\u0000b")}&utm_campaign=ok`);
  assert.deepEqual(marked.attribution, { utmCampaign: "ok" });
  // plain words, accents and the usual punctuation pass
  assert.deepEqual(options(`?utm_campaign=${encodeURIComponent("Año nuevo: 50% off, Dec 31!")}`).attribution, { utmCampaign: "Año nuevo: 50% off, Dec 31!" });
  // keys: utm_ plus 1 to 40 letters, digits or _
  const keys = options(`?utm_${"k".repeat(41)}=v&utm_=v&utm-x=v&utm_k.1=v&utm_${"k".repeat(40)}=v`);
  assert.deepEqual(Object.keys(keys.attribution.utm), [`utm_${"k".repeat(40)}`]);
  // at most 10 keys besides Whop's five
  const many = options(`?${Array.from({ length: 300 }, (_, i) => `utm_k${i}=${i}`).join("&")}&utm_source=yt`);
  assert.equal(Object.keys(many.attribution.utm).length, 10);
  assert.equal(many.attribution.utmSource, "yt");
  // nothing usable: no attribution at all
  assert.ok(!("attribution" in options(`?utm_source=${encodeURIComponent("<b>")}`)));
});

test("the fallback stays when Whop's script has not loaded in 10 s, and a late load changes nothing", () => {
  const c = tab();
  const start = c.now;
  c.near();
  assert.ok(c.asked.includes(10000));
  c.wait(start + 9999);
  assert.equal(c.box.dataset.co, "loading");
  c.wait(start + 10000);
  assert.equal(c.box.dataset.co, "failed");
  c.load();
  assert.equal(c.handles.length, 0);
  assert.equal(c.box.dataset.co, "failed");
  c.click("#checkout");
  assert.equal(c.scripts.length, 1, "no second try in the same page view");
});

test("the fallback stays when the script fails, defines nothing, or WhopElements throws", () => {
  const failed = tab();
  failed.near();
  failed.fail();
  assert.equal(failed.box.dataset.co, "failed");

  const empty = tab();
  empty.near();
  empty.load({ defines: false });
  assert.equal(empty.box.dataset.co, "failed");

  for (const refuse of ["constructor", "create", "mount"]) {
    const c = tab();
    c.near();
    c.refuse = refuse;
    c.load();
    assert.equal(c.box.dataset.co, "failed", refuse);
    assert.equal(c.live().length, 0, refuse);
    assert.equal(c.slot.children, 0, refuse);
  }
});

test("'Loading secure checkout' stays until Whop's frame has a height, and comes back for a new checkout at the end", () => {
  const c = tab(new Date(END - 60000).toISOString(), { resizeObserver: true });
  c.near();
  c.load();
  assert.equal(c.box.dataset.co, "mounted");
  assert.ok(!("coSized" in c.box.dataset), "not sized while the frame is 0px tall");
  c.resize(0);
  c.resize(120);
  assert.ok(!("coSized" in c.box.dataset));
  c.resize(970);
  assert.equal(c.box.dataset.coSized, "");
  assert.ok(c.sizers[0].off, "the observer stops once the frame has sized");
  // the frame shrinking for a moment afterwards (seen on phones) does not bring the line back
  c.resize(661);
  assert.equal(c.box.dataset.coSized, "");
  // at the end the new checkout on Swarm Monthly waits for its own frame
  c.wait(END + 20);
  assert.deepEqual(c.plans(), [PLAN.next]);
  assert.ok(!("coSized" in c.box.dataset));
  c.resize(986);
  assert.equal(c.box.dataset.coSized, "");
  // a failure clears it, so the gold fallback stands alone
  c.elementError();
  assert.equal(c.box.dataset.co, "failed");
  assert.ok(!("coSized" in c.box.dataset));
  // without ResizeObserver the frame counts as sized at once
  const old = tab();
  old.near();
  old.load();
  assert.equal(old.box.dataset.coSized, "");
});

test("an error from the checkout element removes it and brings the fallback back", () => {
  const c = tab();
  c.near();
  c.load();
  assert.equal(c.box.dataset.co, "mounted");
  c.elementError();
  assert.equal(c.box.dataset.co, "failed");
  assert.equal(c.live().length, 0);
  assert.equal(c.slot.children, 0);
});

test("a tab left open across the end replaces the checkout with the next plan's, once", () => {
  const c = tab(new Date(END - 60000).toISOString());
  c.near();
  c.load();
  assert.deepEqual(c.plans(), [PLAN.now]);
  // re-checks before the end (tab shown again, back from the cache) change nothing
  c.fire("visibilitychange");
  c.fire("pageshow");
  assert.equal(c.handles.length, 1);
  c.wait(END - 1);
  assert.deepEqual(c.plans(), [PLAN.now]);
  c.wait(END + 20);
  assert.equal(c.state(), "ended");
  assert.deepEqual(c.plans(), [PLAN.next]);
  assert.equal(c.handles.length, 2);
  assert.ok(c.handles[0].destroyed);
  assert.deepEqual(plain(c.handles[1].options), { ...OPTIONS, plan: PLAN.next });
  assert.equal(c.slot.children, 1);
  assert.equal(c.box.dataset.co, "mounted");
  // later re-checks write the same state: no new checkout
  c.fire("visibilitychange");
  c.fire("pageshow");
  c.wait(END + 86400000);
  assert.equal(c.handles.length, 2);
});

test("from the end a new tab sells the next plan; a checkout still loading at the end mounts on it", () => {
  const after = tab(new Date(END + 86400000).toISOString());
  after.near();
  after.load();
  assert.deepEqual(after.plans(), [PLAN.next]);

  const late = tab(new Date(END - 3000).toISOString());
  late.near();
  late.wait(END + 5000);
  late.load();
  assert.deepEqual(late.plans(), [PLAN.next]);
  assert.equal(late.handles.length, 1);
});

test("a tab whose checkout failed keeps the fallback across the end (the head clock has that link)", () => {
  const c = tab(new Date(END - 5000).toISOString());
  c.near();
  c.fail();
  c.wait(END + 20);
  assert.equal(c.state(), "ended");
  assert.equal(c.handles.length, 0);
  assert.equal(c.box.dataset.co, "failed");
});

test("the page: the fallback is in the HTML and hidden only while a checkout is mounted; one gold button in view", () => {
  const section = PAGE.match(/<section class="checkout" id="checkout"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(section, "no section#checkout");
  const body = section[1];
  assert.match(body, /<h3 class="co-h" id="checkout-h" tabindex="-1">/);
  assert.match(body, /<p class="co-wait">Loading secure checkout…<\/p>\s*<div class="co-mount" id="checkout-mount"><\/div>/);
  assert.match(body, /<p class="co-fallback"><a class="btn-gold" href="https:\/\/whop\.com\/swarmai\/earlybirdvip\/">[\s\S]*?<span class="bl">Pay on Whop<\/span><\/a><\/p>/);
  assert.match(body, /<p class="co-note">Secure checkout by Whop\.<\/p>/);
  assert.equal(body.split("btn-gold").length - 1, 1, "the fallback is the checkout's only gold button");
  assert.ok(!/Opens whop\.com/.test(PAGE));
  // the price card next to it has no gold button of its own: Whop's pay button is the primary one there
  const buy = PAGE.slice(PAGE.indexOf('<div class="buy">'), PAGE.indexOf('<section class="checkout"'));
  assert.ok(buy.includes('class="ucard"') && !buy.includes("btn-gold"));
  const css = read("design-lab/landing/a-core-glow/core-glow.css");
  // rules that hide the fallback itself (its ring hides while it is a small link, the link stays)
  const hides = css.split("\n").filter((l) => /\.co-fallback\s*\{[^}]*display:\s*none/.test(l));
  assert.deepEqual(hides, ['.checkout[data-co="mounted"] .co-fallback { display: none; }']);
  // with checkout.js running the box keeps the frame's height from the start; while loading "Pay on Whop" is a small
  // link with no ring, and the gold button is back only for no JavaScript and "failed"
  assert.match(css, /\.checkout:is\(\[data-co="idle"\], \[data-co="loading"\], \[data-co="mounted"\]\)::before \{[^}]*min-height: var\(--co-frame\)/);
  assert.match(css, /\.checkout:is\(\[data-co="idle"\], \[data-co="loading"\]\) \.co-fallback \.btn-gold \{[^}]*background: none;/);
  assert.match(css, /\.checkout:is\(\[data-co="idle"\], \[data-co="loading"\]\) \.co-fallback \.ring \{ display: none; \}/);
  assert.match(css, /\.checkout:is\(\[data-co="idle"\], \[data-co="loading"\], \[data-co="mounted"\]:not\(\[data-co-sized\]\)\) \.co-wait \{ display: block; \}/);
  assert.ok(!/failed/.test(css.split("\n").filter((l) => /co-fallback \.btn-gold \{/.test(l)).join("\n")), "the gold fallback is never restyled for failed");
  // Whop's script is never in the HTML; checkout.js loads it
  assert.ok(!PAGE.includes(WHOP_ELEMENTS_URL));
  assert.ok(PAGE.includes('<script src="checkout.js"></script>'));
  // every Join Swarm button on the page goes to the checkout
  const joins = [...PAGE.matchAll(/<a\b[^>]*class="(?:btn-gold|btn-line)[^"]*"[^>]*>[\s\S]*?<\/a>/g)].map(([a]) => a).filter((a) => a.includes(">Join Swarm</span>"));
  assert.ok(joins.length >= 5, `only ${joins.length} Join Swarm buttons found`);
  for (const a of joins) assert.match(a, /href="#checkout"/);
});

test("no built page or script fires a Whop Pixel event but the page view (a Whop sale would count twice)", () => {
  const dir = new URL("../public/swarm-site/", import.meta.url);
  const files = readdirSync(dir).filter((f) => /\.(html|js)$/.test(f));
  assert.ok(files.includes("index.html") && files.includes("terms.html") && files.includes("checkout.js"));
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), "utf8");
    const calls = [...text.matchAll(/\bwhop\s*(?:\.\s*track|\[\s*["'`]track["'`]\s*\])\s*\(([^)]*)\)/g)].map((m) => m[1].trim());
    for (const args of calls) assert.equal(args, '"page"', `${f}: whop.track(${args})`);
    assert.ok(!/\bonComplete\b/.test(text.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "")), `${f}: onComplete`);
  }
});

test("checkout.js sells the plan on Whop's page and no older one, and never records a sale itself", () => {
  assert.deepEqual([...new Set(CHECKOUT.match(/plan_[A-Za-z0-9]+/g))], [PLAN.now]);
  assert.match(CHECKOUT, /const PLAN = \{ sale: 'plan_tdbMr6iww3bwi', ended: 'plan_tdbMr6iww3bwi' \};/);
  assert.ok(!/onComplete\s*[:(]|whop\.track|window\.whop\b|fbq|gtag/.test(CHECKOUT.replace(/\/\*[\s\S]*?\*\//g, "")));
  // $49.99, $99 a month and $850 a year: plans of before
  assert.ok(!/plan_s0q2KX44Mir3X|plan_BYjKfLju3VFs1|plan_Nr25obpwQ1lTz/.test(PAGE + CHECKOUT));
});

test("the page says what Whop's page says: the month, the year, and that who joined at $49.99 keeps it (Jan 1, 2027)", () => {
  const now = (html) => html.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, "").replace(/<(span|p)\b[^>]*data-eb-show="(?:waitlist|ended)"[^>]*>[\s\S]*?<\/\1>/g, "").replace(/&nbsp;/g, " ");
  const seen = now(PAGE);
  assert.match(seen, /<s class="uc-was">\$139\.98<span class="sr-only">\/mo full price,<\/span><\/s>/);
  assert.match(seen, /<span class="uc-amt">\$69\.99<\/span><span class="uc-unit">\/mo<\/span>/);
  assert.match(seen, /<p class="uc-year">Or <a href="https:\/\/whop\.com\/swarmai\/earlybirdvip\/">\$670 a year on Whop<\/a>\.<\/p>/);
  assert.deepEqual([...seen.matchAll(/[^.>]*\$49\.99[^.<]*/g)].map(([s]) => s.trim()), ["If you joined at the early bird price of $49.99/mo, you keep it as long as you stay subscribed"]);
  for (const f of ["terms", "refunds"]) {
    const text = read(`design-lab/landing/a-core-glow/${f}.html`);
    for (const x of ["$69.99 a month", "$670", "1 Year (Crypto)", "$49.99 a month"]) assert.ok(text.includes(x), `${f}: ${x}`);
    assert.ok(!/\$99\b|\$850/.test(text), f);
  }
  assert.match(read("design-lab/landing/a-core-glow/terms.html"), /pay \$49\.99 a month for as long as their membership stays active/);
});
