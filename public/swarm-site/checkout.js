/* Swarm A, Core Glow: the embedded Whop checkout (December 3, 2026). Jesus, about his reference site: "it doesn't take
   people to the whop page it has a checkout directly there", then "yes do the checkout on the site".
   Whop Elements' Checkout element (Whop's docs: "Embed a Checkout" and the Checkout element reference, links in
   NOTES.md) renders Whop's whole checkout in a frame from Whop's CDN inside #checkout-mount. It needs only a plan id.
   - The plan follows the head clock in index.html, the one source of the sale state: html[data-eb] "ended" (from END)
     is PLAN.ended, every other state PLAN.sale. Since January 1, 2027 (Jesus: "i just increased whop pricing") both are
     the plan Whop's page sells at $69.99 every 30 days: no price after this one is known. The $49.99 plan stays with the
     members who have it, and is not sold here any more.
     Every option is fixed once the checkout is created, so once the two differ and the clock flips a tab left open
     across END, the checkout on the first is destroyed and created again on the second.
   - Whop's script (about 650 KB) is never loaded on first paint: it loads when #checkout comes within 900px of the
     viewport, when any link to #checkout is clicked (the page's Join Swarm buttons), or when the page opens at #checkout.
   - The "Pay on Whop" link under the mount point is the fallback, in the HTML by default (readers without JavaScript),
     and hidden only while a checkout is mounted (#checkout[data-co="mounted"]). While Whop's script loads it is a small
     link under "Loading secure checkout" (core-glow.css), and it is the gold button again, for good, if Whop's script
     has not loaded within 10 s, fails to load, if WhopElements throws, or if the element reports an error. The head
     clock knows it by its address, like the year's link in the price card.
   - With JavaScript the box keeps the height of Whop's frame from the start (core-glow.css), so nothing under it moves
     when the frame arrives and sizes itself. "Loading secure checkout" stays until the frame has a height
     (#checkout[data-co-sized], set from a ResizeObserver on the mount point).
   - A finished checkout sends the tab to https://www.joinswarm.ai/welcome (returnUrl; Whop adds payment and status).
     onComplete is not used: the Whop Pixel must not record a Whop sale a second time, and Whop records the sale itself.
   - Attribution: the page's utm_* parameters (named keys only, at most 10 besides Whop's five, plain values up to 200
     characters) and ?a= (Whop's affiliate code). The hub's Join Swarm buttons carry both from the hub's own URL. A page
     without any takes the ones this visit came with (the site's other pages keep them in the tab: _member/joinLinks.ts),
     and "Pay on Whop" and the year's link take them along too (Jan 1, 2027).
   Clicking a link to #checkout scrolls there (CSS smooth scroll, none with reduced motion) and focuses the checkout
   heading, so keyboard users continue from the checkout. The focus waits a task: the browser's own jump to #checkout
   runs after the click handlers and moves focus to the page itself (the section is not focusable). A page opened at
   #checkout (the hub's buttons) focuses the heading once it has loaded, and jumps there without the smooth scroll
   (index.html's head script). scripts/build-swarm-site.mjs runs this file with the head clock in node:vm (plans at every edge, a tab
   left open across END) and tests/swarm-checkout.test.mjs covers the rest. */
(() => {
  'use strict';
  const PLAN = { sale: 'plan_tdbMr6iww3bwi', ended: 'plan_tdbMr6iww3bwi' };
  const SCRIPT = 'https://cdn.whop.com/elements/amber/elements.js';
  const RETURN_URL = 'https://www.joinswarm.ai/welcome';
  const WAIT = 10000;
  // Dark, with Whop's accent closest to Swarm gold #F5C542, "amber". On December 3 Whop drew its pay button near white
  // (#EEEEEE, text #111111) all the same: amber showed nowhere without interacting, so the price is the view's only gold.
  const APPEARANCE = { theme: { appearance: 'dark', accentColor: 'amber', grayColor: 'gray' }, variables: { '--radius': '14px' } };
  const UTM = { utm_source: 'utmSource', utm_medium: 'utmMedium', utm_campaign: 'utmCampaign', utm_term: 'utmTerm', utm_content: 'utmContent' };
  const UTM_KEY = /^utm_[a-z0-9_]{1,40}$/i;
  const UTM_VALUE = /^[\p{L}\p{N} ._~:/+@%,&()!?=-]{1,200}$/u;
  const UTM_MORE = 10;
  const SIZED = 120; // px: the mount point is taller than this once Whop's frame has sized itself

  const d = document, html = d.documentElement;
  const box = d.getElementById('checkout'), slot = d.getElementById('checkout-mount'), heading = d.getElementById('checkout-h');
  if (!box || !slot) return;

  let phase = 'idle', elements = null, handle = null, plan = '', timer = 0, sizer = null;
  const set = (p) => { phase = p; box.dataset.co = p; };
  const planNow = () => (html.dataset.eb === 'ended' ? PLAN.ended : PLAN.sale);

  // the page's own codes, or the ones this visit came with
  const FROM = 'swarm-from';
  function from() {
    const own = /[?&](a|utm_[a-z0-9_]{1,40})=/i.test(location.search);
    try {
      if (own) sessionStorage.setItem(FROM, location.search);
      else return sessionStorage.getItem(FROM) || '';
    } catch (e) { /* a browser that keeps nothing */ }
    return location.search;
  }
  // "Pay on Whop" and the year's link with the same codes: on the click, once the head clock has had its turn, which knows
  // them by their plain address
  function code(pay) {
    const keep = new URLSearchParams();
    new URLSearchParams(from()).forEach((v, k) => {
      v = v.trim().slice(0, 200);
      if (k === 'a' ? /^[\w.-]{1,64}$/.test(v) : UTM_KEY.test(k) && UTM_VALUE.test(v) && keep.size !== 20) keep.append(k, v);
    });
    const q = keep.toString();
    if (q) pay.href = `${pay.href.split('?')[0]}?${q}`;
  }
  d.querySelectorAll('#checkout .co-fallback a, .uc-year a').forEach((a) => {
    ['click', 'auxclick'].forEach((t) => a.addEventListener(t, () => code(a)));
  });

  // Where the buyer came from: the page's utm_* parameters (Whop's attribution) and ?a= (Whop's affiliate code). A
  // crafted link can't send Whop a huge or odd attribution: keys are utm_ plus up to 40 letters, digits or _, at most
  // UTM_MORE keys besides Whop's five, values plain text (letters, digits, spaces, ._~:/+@%,&()!?=-) cut to 200.
  function options(p) {
    const q = new URLSearchParams(from());
    const o = { plan: p, returnUrl: RETURN_URL, metadata: { source: 'joinswarm.ai/join' }, appearance: APPEARANCE };
    const at = {}, other = {};
    q.forEach((v, k) => {
      v = v.trim().slice(0, 200);
      if (!UTM_KEY.test(k) || !UTM_VALUE.test(v)) return;
      if (UTM[k]) at[UTM[k]] = v;
      else if (Object.keys(other).length < UTM_MORE) other[k] = v;
    });
    if (Object.keys(other).length) at.utm = other;
    if (Object.keys(at).length) o.attribution = at;
    const a = (q.get('a') || '').trim();
    if (/^[\w.-]{1,64}$/.test(a)) o.affiliateCode = a;
    return o;
  }

  function drop() {
    const h = handle;
    handle = null; plan = '';
    if (sizer) { sizer.disconnect(); sizer = null; }
    delete box.dataset.coSized;
    if (h) { try { h.destroy(); } catch (e) { /* already gone */ } }
    slot.replaceChildren();
  }

  // "Loading secure checkout" stays until Whop's frame has a height (it mounts at 0px and sizes itself a moment later).
  function watchSize() {
    if (typeof window.ResizeObserver !== 'function') { box.dataset.coSized = ''; return; }
    const ro = new window.ResizeObserver(() => {
      if (slot.offsetHeight <= SIZED) return;
      ro.disconnect();
      if (sizer === ro) { sizer = null; box.dataset.coSized = ''; }
    });
    sizer = ro;
    ro.observe(slot);
  }

  function fail() {
    clearTimeout(timer);
    drop();
    set('failed');
  }

  function mount() {
    const p = planNow();
    try {
      elements = elements || window.WhopElements();
      const h = elements.checkout.create(options(p));
      handle = h; plan = p;
      h.create('checkout', { onError: () => { if (handle === h) fail(); } }).mount(slot);
      set('mounted');
      watchSize();
    } catch (e) {
      fail();
    }
  }

  function start() {
    if (phase !== 'idle') return;
    set('loading');
    if (typeof window.WhopElements === 'function') { mount(); return; }
    const s = d.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.setAttribute('data-whop-elements', '');
    s.onload = () => {
      clearTimeout(timer);
      if (phase !== 'loading') return;
      if (typeof window.WhopElements === 'function') mount(); else fail();
    };
    s.onerror = () => { if (phase === 'loading') fail(); };
    timer = setTimeout(() => { if (phase === 'loading') fail(); }, WAIT);
    d.head.appendChild(s);
  }

  set('idle');

  // The head clock rewrites html[data-eb] when the state changes (and on every re-check): from END a checkout on
  // PLAN.sale is replaced by one on PLAN.ended, if that is another plan.
  new MutationObserver(() => {
    if (phase === 'mounted' && plan !== planNow()) { drop(); mount(); }
  }).observe(html, { attributes: true, attributeFilter: ['data-eb'] });

  d.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href="#checkout"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    start();
    if (heading) setTimeout(() => heading.focus({ preventScroll: true }), 0);
  });

  // Arriving at /join#checkout (the hub's Join Swarm buttons): load at once, and start keyboard users at the checkout.
  // The focus waits for the page to load: the browser's own jump to the fragment resets focus to the page until then.
  // It leaves alone a reader who has already moved focus somewhere.
  if (location.hash === '#checkout') {
    start();
    if (heading) {
      window.addEventListener('load', () => setTimeout(() => {
        const at = d.activeElement;
        if (at && at !== d.body && at !== html) return;
        // no focus ring for this one (core-glow.css): nobody pressed a key on this page yet
        heading.dataset.quiet = '';
        heading.addEventListener('blur', () => { delete heading.dataset.quiet; }, { once: true });
        heading.focus({ preventScroll: true });
      }, 0));
    }
  }
  if (typeof window.IntersectionObserver === 'function') {
    const io = new window.IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) { io.disconnect(); start(); }
    }, { rootMargin: '900px 0px' });
    io.observe(box);
  } else {
    start();
  }
})();
