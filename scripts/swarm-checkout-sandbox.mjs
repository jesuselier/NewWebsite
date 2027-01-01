// The /join page's head clock and its embedded Whop checkout (design-lab/landing/a-core-glow/checkout.js), run together
// in node:vm against a small fake page. Used by scripts/build-swarm-site.mjs (its clock guard) and by the tests
// (tests/swarm-checkout.test.mjs, tests/hub-sale.test.mjs). No browser and no network: Whop's script is never fetched.
//
// What is modelled, and how it differs from a browser:
// - One clock for both scripts: Date.now() and setTimeout read `c.now`; a delay is kept as a 32-bit signed integer, as
//   browsers keep it (a longer one wraps and runs at once). `c.wait(until)` runs every timer due, in order.
// - html[data-eb]: MutationObserver callbacks run as soon as the attribute is written (a browser delivers them a
//   moment later, as a microtask; nothing here depends on that).
// - The page's #checkout box, its mount point and its heading; the <script> elements the page appends, which load
//   (`c.load()`) or fail (`c.fail()`) only when told; IntersectionObserver, which reports #checkout near the viewport
//   only when told (`c.near()`); clicks on links (`c.click(href)`), and the document's other events (`c.fire(type)`).
// - A fake WhopElements that records every checkout handle created, its options, the element mounted and whether it
//   was destroyed. `c.live()` lists the handles not destroyed.
// - ResizeObserver, only when asked for (`resizeObserver: true`): Whop's frame sizing itself is `c.resize(px)`, the
//   mount point's new height. Without it checkout.js treats the frame as sized at once.
import { createContext, runInContext } from "node:vm";

export const WHOP_ELEMENTS_URL = "https://cdn.whop.com/elements/amber/elements.js";

/**
 * What checkout.js sells from END, as a stand-in. Since January 1, 2027 PLAN.sale and PLAN.ended hold the same plan (no
 * price after this one is known), and whether a tab left open changes its checkout at END can be seen only with two.
 */
export const NEXT_PLAN = "plan_StandIn";
export function withNextPlan(checkout) {
  const two = checkout.replace(/(\bended: ')plan_[A-Za-z0-9]+(?=')/, `$1${NEXT_PLAN}`);
  if (two === checkout) throw new Error("checkout.js names no plan for END");
  return two;
}

/** The first <script> in a page's <head>: the sale clock. */
export function headClock(html) {
  const head = html.slice(0, html.indexOf("</head>"));
  const first = head.match(/<script\b[^>]*>([\s\S]*?)<\/script>/);
  if (!first) throw new Error("no script in <head>");
  return first[1];
}

/**
 * @param {{ head: string, checkout: string, iso: string, search?: string, hash?: string, intersectionObserver?: boolean }} page
 *   the head clock's code, checkout.js's code, the clock's start time, the page URL's search and hash, and whether the
 *   browser has IntersectionObserver; `kept`: what the tab's session storage holds.
 */
export function checkoutSandbox({ head, checkout, iso, search = "", hash = "", intersectionObserver = true, resizeObserver = false, kept = {} }) {
  const c = {
    now: Date.parse(iso),
    timers: new Map(),
    asked: [],
    scripts: [],
    handles: [],
    observers: [],
    sizers: [],
    focused: null,
    // set before c.load() to make the fake WhopElements refuse: "constructor" or "create" throws, "mount" throws
    refuse: null,
    // the "Pay on Whop" link: what a click on it does to its address (the head clock's own turn comes first, in the page)
    pay: { href: "https://whop.com/swarmai/earlybirdvip/", on: {}, addEventListener(type, fn) { this.on[type] = fn; } },
    // the year's link in the price card, the same way
    year: { href: "https://whop.com/swarmai/earlybirdvip/", on: {}, addEventListener(type, fn) { this.on[type] = fn; } },
    kept,
  };
  let timerId = 0;
  const listeners = {};
  const on = (type, fn) => (listeners[type] ||= []).push(fn);
  const mutationFns = [];
  const dataset = new Proxy(
    {},
    {
      set(target, key, value) {
        target[key] = String(value);
        if (key === "eb") mutationFns.forEach((fn) => fn([{ type: "attributes", attributeName: "data-eb" }]));
        return true;
      },
    },
  );
  const element = (id) => ({
    id,
    dataset: {},
    children: 0,
    offsetHeight: 0,
    replaceChildren() {
      this.children = 0;
      this.offsetHeight = 0;
    },
    focus(options) {
      c.focused = { id, options };
    },
    addEventListener() {},
  });
  const box = element("checkout");
  const slot = element("checkout-mount");
  const heading = element("checkout-h");
  const byId = { checkout: box, "checkout-mount": slot, "checkout-h": heading };
  const body = { id: "body" };
  const document = {
    documentElement: { dataset },
    body,
    get activeElement() {
      return c.focused ? byId[c.focused.id] : body;
    },
    head: { appendChild: (node) => (c.scripts.push(node), node) },
    addEventListener: on,
    getElementById: (id) => byId[id] || null,
    createElement: (tag) => ({
      tag,
      attrs: {},
      setAttribute(name, value) {
        this.attrs[name] = String(value);
      },
    }),
    // the head clock's link flip at END finds no links here; the build's own clock check covers the links
    querySelectorAll: (s) => (s === "#checkout .co-fallback a, .uc-year a" ? [c.pay, c.year] : []),
  };
  class MutationObserver {
    constructor(fn) {
      this.fn = fn;
    }
    observe(target, options) {
      if (target !== document.documentElement || !options || !options.attributes) return;
      if (options.attributeFilter && !options.attributeFilter.includes("data-eb")) return;
      mutationFns.push(this.fn);
    }
    disconnect() {
      const i = mutationFns.indexOf(this.fn);
      if (i !== -1) mutationFns.splice(i, 1);
    }
  }
  class IntersectionObserver {
    constructor(fn, options) {
      this.fn = fn;
      this.options = options;
      this.targets = [];
      this.off = false;
      c.observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    disconnect() {
      this.off = true;
    }
  }
  class ResizeObserver {
    constructor(fn) {
      this.fn = fn;
      this.targets = [];
      this.off = false;
      c.sizers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    disconnect() {
      this.off = true;
    }
  }
  const window = { addEventListener: on };
  if (intersectionObserver) window.IntersectionObserver = IntersectionObserver;
  if (resizeObserver) window.ResizeObserver = ResizeObserver;
  const sandbox = {
    document,
    window,
    location: { search, hash },
    URLSearchParams,
    sessionStorage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = String(v)) },
    MutationObserver,
    addEventListener: on,
    setTimeout: (fn, ms) => {
      c.asked.push(Number(ms));
      c.timers.set(++timerId, { fn, at: c.now + Math.max(0, Number(ms) | 0) });
      return timerId;
    },
    clearTimeout: (id) => c.timers.delete(id),
    Date: { UTC: Date.UTC, now: () => c.now },
  };
  createContext(sandbox);
  runInContext(head, sandbox);

  const fakeWhop = () => {
    if (c.refuse === "constructor") throw new Error("WhopElements refused");
    return {
      checkout: {
        create(options) {
          if (c.refuse === "create") throw new Error("checkout.create refused");
          const h = {
            options,
            element: null,
            props: null,
            target: null,
            destroyed: false,
            destroy() {
              h.destroyed = true;
            },
            create(name, props) {
              h.element = name;
              h.props = props;
              return {
                mount(target) {
                  if (c.refuse === "mount") throw new Error("mount refused");
                  h.target = target;
                  target.children = 1;
                },
              };
            },
          };
          c.handles.push(h);
          return h;
        },
      },
    };
  };

  /** Runs checkout.js (it sits at the end of <body>, before the page is parsed). */
  c.boot = () => runInContext(checkout, sandbox);
  c.state = () => dataset.eb;
  c.box = box;
  c.slot = slot;
  c.live = () => c.handles.filter((h) => !h.destroyed);
  c.plans = () => c.live().map((h) => h.options.plan);
  /** IntersectionObserver reports #checkout near the viewport. */
  c.near = () => {
    for (const io of c.observers) if (!io.off && io.targets.includes(box)) io.fn([{ isIntersecting: true, target: box }], io);
  };
  /** A click on a link with this href (no modifier keys). */
  c.click = (href, extra = {}) => {
    const a = { href, closest: (selector) => (selector === `a[href="${href}"]` ? a : null) };
    (listeners.click || []).forEach((fn) => fn({ target: a, button: 0, defaultPrevented: false, ...extra }));
  };
  /** Whop's frame changes the mount point's height to `px`. */
  c.resize = (px) => {
    slot.offsetHeight = px;
    for (const ro of c.sizers) if (!ro.off && ro.targets.includes(slot)) ro.fn([{ target: slot }], ro);
  };
  c.fire = (type) => (listeners[type] || []).forEach((fn) => fn({ type, persisted: type === "pageshow" }));
  /** The last script the page appended finishes loading; Whop's script defines WhopElements unless told not to. */
  c.load = ({ defines = true } = {}) => {
    const s = c.scripts.at(-1);
    if (!s) throw new Error("no script was appended");
    if (defines) window.WhopElements = fakeWhop;
    if (typeof s.onload === "function") s.onload({ type: "load" });
  };
  /** Whop's script is already on the page (WhopElements defined before checkout.js asks for it). */
  c.define = () => {
    window.WhopElements = fakeWhop;
  };
  c.fail = () => {
    const s = c.scripts.at(-1);
    if (!s) throw new Error("no script was appended");
    if (typeof s.onerror === "function") s.onerror({ type: "error" });
  };
  /** The checkout element reports an error (Whop's onError), on the live handle. */
  c.elementError = () => {
    const h = c.live().at(-1);
    if (h && h.props && typeof h.props.onError === "function") h.props.onError({ message: "failed to load" });
  };
  /** Runs the timers due up to `until`, each at its own time, then leaves the clock at `until`. */
  c.wait = (until) => {
    for (let i = 0; ; i++) {
      if (i > 2000) throw new Error("its timers keep rescheduling themselves");
      const [id, due] = [...c.timers].filter(([, x]) => x.at <= until).sort((x, y) => x[1].at - y[1].at)[0] || [];
      if (!due) break;
      c.timers.delete(id);
      c.now = due.at;
      due.fn();
    }
    c.now = until;
  };
  return c;
}
