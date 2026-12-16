// The Bubbles view's engine (app/(swarm)/swarm/hub/_components/charts/bubbleDraw.ts) driven in Node on a small fake
// DOM: a plot, a canvas and the ad link as event targets, fake requestAnimationFrame, IntersectionObserver, timers and
// clock. What the Dec 16, 2026 review found untested (its mutations of the engine passed CI): one loop that stops off
// screen, in a hidden tab and on destroy, every listener removed, the time step clamped, touchmove cancelled only while
// a bubble is held; and its gesture findings: a mouse released outside the field, a slow finger tap on the ad, a resting
// finger before a swipe (the long press is 500 ms), the ad's Enter after a drag, a swipe that is not a tap.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// the engine imports "@/lib/...": resolved to the repository's .ts files, as the app's tsconfig paths do
const ROOT = new URL("../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (s.startsWith("@/")) return next(${JSON.stringify(ROOT)} + s.slice(2) + ".ts", c);
      return next(s, c);
    }`),
);

// ---------- the fake DOM

let clock = 1000;
let timers = [];
let timerId = 0;
let frames = new Map();
let frameId = 0;
let observers = [];
/** every element made, so a test can see what each still listens to */
let made = [];

class FakeEl extends EventTarget {
  constructor(name, box) {
    super();
    this.name = name;
    this.box = box;
    this.style = {};
    this.children = [];
    this.captured = [];
    this.classList = { set: new Set(), add: (c) => this.classList.set.add(c), remove: (c) => this.classList.set.delete(c) };
    /** the listeners it holds now: type, capture and the function, as the DOM tells them apart */
    this.ls = [];
    made.push(this);
  }
  addEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture);
    if (!this.ls.some((l) => l.t === t && l.f === f && l.cap === cap)) this.ls.push({ t, f, cap });
    super.addEventListener(t, f, o);
  }
  removeEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture);
    this.ls = this.ls.filter((l) => !(l.t === t && l.f === f && l.cap === cap));
    super.removeEventListener(t, f, o);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, x: 0, y: 0, width: this.box.w, height: this.box.h, right: this.box.w, bottom: this.box.h };
  }
  contains(n) {
    return n === this || this.children.some((c) => c === n || c.contains(n));
  }
  closest(sel) {
    return sel === ".bb-ad" && this.name === "ad" ? this : null;
  }
  setPointerCapture(id) {
    this.captured.push(id);
  }
  appendChild() {}
}
class FakeWin extends FakeEl {}

const noop = () => {};
const ctx2d = new Proxy(
  {},
  {
    get: (t, k) => (k === "createRadialGradient" ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  },
);

function install() {
  clock = 1000;
  timers = [];
  frames = new Map();
  observers = [];
  made = [];
  const win = new FakeWin("window", { w: 1440, h: 900 });
  Object.assign(win, {
    devicePixelRatio: 1,
    __swarmBubbleStats: true,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    setTimeout: (f, ms) => {
      timers.push({ id: ++timerId, at: clock + ms, f });
      return timerId;
    },
    clearTimeout: (id) => {
      timers = timers.filter((t) => t.id !== id);
    },
  });
  const doc = new FakeEl("document", { w: 1440, h: 900 });
  doc.hidden = false;
  doc.createElement = (tag) => {
    const el = new FakeEl(tag, { w: 0, h: 0 });
    el.getContext = () => ctx2d;
    el.width = 0;
    el.height = 0;
    return el;
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = () => ({ fontFamily: "sans-serif", getPropertyValue: () => "" });
  globalThis.requestAnimationFrame = (f) => {
    frames.set(++frameId, f);
    return frameId;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.on = [];
      observers.push(this);
    }
    observe(el) {
      this.on.push(el);
    }
    disconnect() {
      this.on = [];
    }
    fire(yes) {
      if (this.on.length) this.cb([{ isIntersecting: yes }]);
    }
  };
  Object.defineProperty(globalThis, "performance", { value: { now: () => clock }, configurable: true, writable: true });
  return { win, doc };
}

/** Runs the queued animation frames once, at the clock. */
function frame() {
  const due = [...frames.entries()];
  frames.clear();
  for (const [, f] of due) f(clock);
  return due.length;
}
/** Moves the clock on, firing due timers and one animation frame per 16 ms. */
function advance(ms) {
  const end = clock + ms;
  while (clock < end) {
    clock = Math.min(end, clock + 16);
    for (const t of timers.filter((x) => x.at <= clock)) {
      timers = timers.filter((x) => x !== t);
      t.f();
    }
    frame();
  }
}

function ptr(target, type, o) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId: o.id ?? 1, pointerType: o.type ?? "mouse", clientX: o.x, clientY: o.y, button: 0, buttons: o.buttons ?? (type === "pointerup" ? 0 : 1) });
  Object.defineProperty(e, "timeStamp", { value: clock });
  Object.defineProperty(e, "target", { value: o.target ?? target });
  target.dispatchEvent(e);
  return e;
}
function touchmove(plot) {
  const e = new Event("touchmove", { cancelable: true });
  plot.dispatchEvent(e);
  return e.defaultPrevented;
}

const { createBubbleEngine, HOLD_MS } = await import("../app/(swarm)/swarm/hub/_components/charts/bubbleDraw.ts");

const STEPS = [0.03, 0.08];
const item = (key, change) => ({ key, label: key, change, weight: Math.sqrt(Math.abs(change) * 100), step: change > 0 ? 6 : 0, logo: false, src: null, letter: "" });
const ITEMS = [item("BTC", 0.02), item("ETH", -0.05), item("SOL", 0.09), item("HYPE", -0.12), item("DOGE", 0.01), item("XRP", -0.03)];

/** A field 1000 by 384 at (0, 0), with or without the ad, in view, its bodies known by key. */
function setup({ ad = true, inView = true } = {}) {
  const env = install();
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () => ctx2d;
  const link = ad ? new FakeEl("ad", { w: 120, h: 120 }) : null;
  plot.children = [canvas, ...(link ? [link] : [])];
  const tips = [];
  const acts = [];
  const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: link, onTip: (t) => tips.push(t), onActivate: (k) => acts.push(k) });
  e.setReduced(false);
  e.setSize(1000, 384);
  e.setItems(ITEMS, STEPS, "mkt|vol");
  if (inView) observers[0].fire(true);
  const at = (key) => plot.bubbleStats(true).at.find((b) => b.key === key);
  return { ...env, e, plot, canvas, link, tips, acts, at };
}

test("the first field is drawn at once (no empty frame), then one loop runs only while in view and the tab is shown", () => {
  const f = setup({ inView: false });
  assert.ok(f.plot.bubbleStats().draws >= 1, "drawn when the items arrive");
  assert.equal(frames.size, 0, "no loop before the field is in view");
  observers[0].fire(true);
  assert.equal(frames.size, 1);
  for (let i = 0; i < 20; i++) {
    clock += 16;
    assert.equal(frame(), 1, "one frame queued at a time");
  }
  f.doc.hidden = true;
  f.doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0, "a hidden tab stops it");
  f.doc.hidden = false;
  f.doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1, "shown again, it runs");
  observers[0].fire(false);
  assert.equal(frames.size, 0, "off screen stops it");
  observers[0].fire(true);
  f.e.destroy();
  assert.equal(frames.size, 0, "destroy stops it");
  assert.equal(observers[0].on.length, 0, "and lets go of the observer");
});

test("destroy removes every listener it added (plot, window, document)", () => {
  const f = setup();
  // a gesture in progress adds the window's pointerup listener
  const b = f.at("HYPE");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  assert.ok(f.win.ls.some((l) => l.t === "pointerup"), "a press listens for its release on the window");
  f.e.destroy();
  for (const el of made) assert.deepEqual(el.ls.map((l) => l.t), [], `${el.name} still listens`);
});

test("the time step is clamped: a long gap between frames runs at most 8 physics steps", () => {
  const f = setup();
  const s0 = f.plot.bubbleStats().steps;
  clock += 16;
  frame();
  clock += 5000;
  frame();
  assert.ok(f.plot.bubbleStats().steps - s0 <= 2 + 8, `${f.plot.bubbleStats().steps - s0} steps`);
});

test("touch: a finger resting on a bubble then swiping scrolls the page; only a 500 ms still press grabs it", () => {
  assert.equal(HOLD_MS, 500);
  const f = setup();
  const b = f.at("HYPE");
  // rests 300 ms: not held, the swipe's touchmove is the page's
  ptr(f.plot, "pointerdown", { type: "touch", x: b.x, y: b.y });
  advance(300);
  assert.equal(touchmove(f.plot), false, "not cancelled after 300 ms");
  ptr(f.plot, "pointermove", { type: "touch", x: b.x, y: b.y - 20 });
  assert.equal(touchmove(f.plot), false, "an upward swipe scrolls");
  ptr(f.plot, "pointercancel", { type: "touch", x: b.x, y: b.y - 20 });
  assert.equal(f.acts.length, 0, "a swipe opens nothing");
  // a still 520 ms press: held, so its drag is the bubble's
  const b2 = f.at("HYPE");
  const to = b2.y > 192 ? b2.y - 60 : b2.y + 60;
  ptr(f.plot, "pointerdown", { type: "touch", x: b2.x, y: b2.y });
  advance(520);
  assert.equal(touchmove(f.plot), true, "held: the drag is the bubble's");
  ptr(f.plot, "pointermove", { type: "touch", x: b2.x, y: to });
  advance(32);
  assert.ok(Math.abs(f.at("HYPE").y - to) < 2, "the bubble follows the finger");
  ptr(f.plot, "pointerup", { type: "touch", x: b2.x, y: to });
  assert.equal(touchmove(f.plot), false, "released: nothing cancelled");
  // a finger that creeps 6 px during the wait is not a long press
  const c = f.at("SOL");
  ptr(f.plot, "pointerdown", { type: "touch", x: c.x, y: c.y });
  advance(200);
  ptr(f.plot, "pointermove", { type: "touch", x: c.x, y: c.y - 6 });
  advance(400);
  assert.equal(touchmove(f.plot), false, "a moving finger is never grabbed");
});

test("touch: a sideways start drags at once; a tap pins the tip and activates; a swipe never does", () => {
  const f = setup();
  const b = f.at("ETH");
  ptr(f.plot, "pointerdown", { type: "touch", x: b.x, y: b.y });
  ptr(f.plot, "pointermove", { type: "touch", x: b.x + 12, y: b.y + 1 });
  assert.equal(touchmove(f.plot), true, "a sideways start is a drag");
  ptr(f.plot, "pointerup", { type: "touch", x: b.x + 12, y: b.y + 1 });
  assert.deepEqual(f.acts, [], "a drag is not a tap");
  const c = f.at("SOL");
  ptr(f.plot, "pointerdown", { type: "touch", x: c.x, y: c.y });
  advance(120);
  ptr(f.plot, "pointerup", { type: "touch", x: c.x + 2, y: c.y + 1 });
  assert.deepEqual(f.acts, ["SOL"], "a tap activates");
  assert.equal(f.tips.at(-1).via, "touch", "and pins its tip");
  // a pen stroke up from a bubble that the browser never cancels: not a tap
  const d = f.at("BTC");
  ptr(f.plot, "pointerdown", { type: "pen", x: d.x, y: d.y });
  for (let i = 1; i <= 8; i++) ptr(f.plot, "pointermove", { type: "pen", x: d.x, y: d.y - 10 * i });
  ptr(f.plot, "pointerup", { type: "pen", x: d.x, y: d.y - 80 });
  assert.deepEqual(f.acts, ["SOL"], "the swipe opened nothing");
});

test("the ad: a still press of any length is the link's (never grabbed); only a drag that moved it keeps its click", () => {
  const f = setup();
  const a = f.at("ad");
  for (const ms of [80, 300, 700]) {
    ptr(f.plot, "pointerdown", { type: "touch", x: a.x, y: a.y, target: f.link });
    advance(ms);
    assert.equal(touchmove(f.plot), false, `${ms} ms: not held`);
    ptr(f.plot, "pointerup", { type: "touch", x: a.x + 1, y: a.y, target: f.link });
    assert.equal(f.e.adDragged(), false, `${ms} ms: its click opens the link`);
  }
  assert.deepEqual(f.acts, [], "the ad is never a perp");
  // a sideways drag moves it; the click that ends it does not open the link; Enter a moment later does
  const p = f.at("ad");
  ptr(f.plot, "pointerdown", { type: "mouse", x: p.x, y: p.y, target: f.link });
  ptr(f.plot, "pointermove", { type: "mouse", x: p.x + 30, y: p.y, target: f.link });
  advance(32);
  ptr(f.plot, "pointerup", { type: "mouse", x: p.x + 30, y: p.y, target: f.link });
  assert.equal(f.e.adDragged(), true, "the drag's own click");
  advance(700);
  assert.equal(f.e.adDragged(), false, "Enter or a screen reader's activation after the drag opens it");
});

test("mouse: a release outside the field ends the gesture; a move back with no button held is a hover, not a drag", () => {
  const f = setup();
  const b = f.at("HYPE");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x - 2, y: b.y });
  // released outside: the window hears it, the field does not
  ptr(f.win, "pointerup", { x: -40, y: b.y, target: f.doc });
  ptr(f.plot, "pointermove", { x: b.x + 150, y: b.y + 20, buttons: 0 });
  advance(48);
  assert.notEqual(f.at("HYPE").hold, 2, "the bubble is not on the pointer");
  assert.ok(Math.abs(f.at("HYPE").x - b.x) < 20, "it did not follow");
  // the same with the release never heard at all (outside the window): the first move with no button ends it
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x + 1, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x + 150, y: b.y + 20, buttons: 0 });
  advance(48);
  assert.notEqual(f.at("HYPE").hold, 2);
  // and the next press starts afresh: a click activates
  const c = f.at("SOL");
  ptr(f.plot, "pointerdown", { x: c.x, y: c.y });
  ptr(f.plot, "pointerup", { x: c.x, y: c.y });
  assert.deepEqual(f.acts, ["SOL"], "the next click is not swallowed");
  // a press, a stale gesture (its up lost), then a new press with the same pointer: dropped and started again
  ptr(f.plot, "pointerdown", { x: c.x, y: c.y });
  ptr(f.plot, "pointerdown", { x: c.x, y: c.y });
  ptr(f.plot, "pointerup", { x: c.x, y: c.y });
  assert.deepEqual(f.acts, ["SOL", "SOL"]);
});

test("mouse: a drag takes pointer capture (from its start, not the press), and a fling glides then floats home", () => {
  const f = setup();
  const b = f.at("DOGE");
  const dir = b.x < 500 ? 1 : -1;
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  assert.deepEqual(f.plot.captured, [], "a press alone: no capture (a click on the ad stays the link's)");
  for (let i = 1; i <= 6; i++) {
    clock += 10;
    ptr(f.plot, "pointermove", { x: b.x + dir * 15 * i, y: b.y });
    frame();
  }
  assert.deepEqual(f.plot.captured, [1]);
  ptr(f.plot, "pointerup", { x: b.x + dir * 90, y: b.y });
  const after = f.at("DOGE");
  assert.ok(dir * after.vx > 200, `flung at ${after.vx.toFixed(0)} px/s`);
  advance(5000);
  const home = f.at("DOGE");
  assert.ok(Math.hypot(home.x - home.hx, home.y - home.hy) < 25, "home again within 5 s");
});

test("scrolling the page pauses the drawing (the physics runs on), unless a bubble is on the pointer", () => {
  const f = setup();
  advance(200);
  const d0 = f.plot.bubbleStats().draws;
  const s0 = f.plot.bubbleStats().steps;
  for (let i = 0; i < 10; i++) {
    f.win.dispatchEvent(new Event("scroll"));
    advance(32);
  }
  assert.equal(f.plot.bubbleStats().draws, d0, "no draw while the page scrolls");
  assert.ok(f.plot.bubbleStats().steps > s0, "the physics went on");
  advance(400);
  assert.ok(f.plot.bubbleStats().draws > d0, "drawing again once the scroll stops");
});

test("the ad link is moved in whole canvas pixels and only when that changes (each write costs the page a layerize)", () => {
  const f = setup();
  const writes = [];
  const st = {};
  f.link.style = new Proxy(st, {
    set(t, k, v) {
      writes.push([k, v]);
      t[k] = v;
      return true;
    },
  });
  const d0 = f.plot.bubbleStats().draws;
  advance(3000);
  const draws = f.plot.bubbleStats().draws - d0;
  const tr = writes.filter(([k]) => k === "transform");
  assert.ok(draws > 40, `${draws} draws`);
  assert.ok(tr.length > 0 && tr.length < draws / 2, `${tr.length} transform writes in ${draws} draws`);
  for (const [, v] of tr) assert.match(v, /^translate3d\(-?\d+\.00px, -?\d+\.00px, 0\)$/);
  for (let i = 1; i < tr.length; i++) assert.notEqual(tr[i][1], tr[i - 1][1], "never the same value twice");
  assert.ok(writes.filter(([k]) => k === "opacity").length <= 1, "opacity written once (it is shown at once)");
});

test("the debug stats exist only when the page opted in", () => {
  install();
  window.__swarmBubbleStats = undefined;
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () => ctx2d;
  const e = createBubbleEngine({ kind: "sn", plot, canvas, ad: null, onTip: noop, onActivate: noop });
  assert.equal(plot.bubbleStats, undefined);
  e.destroy();
});

test("logos: every bubble loads its image; a 1 px answer or an error shows the monogram; a logo is drawn smooth with its ring", () => {
  const env = install();
  // a context that records what each sprite draws
  const log = [];
  const rec = new Proxy(
    {},
    {
      get: (t, k) => {
        if (k === "createRadialGradient") return () => ({ addColorStop: noop });
        if (k in t) return t[k];
        return (...a) => log.push({ op: k, a, strokeStyle: t.strokeStyle, lineWidth: t.lineWidth, smooth: t.imageSmoothingQuality });
      },
      set: (t, k, v) => {
        t[k] = v;
        return true;
      },
    },
  );
  const made0 = env.doc.createElement;
  env.doc.createElement = (tag) => {
    const el = made0(tag);
    el.getContext = () => rec;
    return el;
  };
  const images = [];
  globalThis.Image = class {
    constructor() {
      this.naturalWidth = 0;
      this.onload = null;
      this.onerror = null;
      images.push(this);
    }
  };
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () => ctx2d;
  const e = createBubbleEngine({ kind: "sn", plot, canvas, ad: null, onTip: noop, onActivate: noop });
  e.setReduced(false);
  e.setSize(1000, 384);
  const mk = (key, change, letter, src) => ({ ...item(key, change), logo: true, src, letter });
  e.setItems([mk("SN1", 0.05, "A", "/l/1?v=1"), mk("SN2", -0.05, "B", "/l/2?v=1"), mk("SN3", 0.04, "C", "/l/3?v=1"), mk("SN4", 0.03, "D", null)], STEPS, "sn");
  observers[0].fire(true);
  advance(100);
  // the three with a logo load it, whatever their size; the fourth has none to load
  assert.deepEqual(images.map((i) => i.src).sort(), ["/l/1?v=1", "/l/2?v=1", "/l/3?v=1"]);
  assert.ok(images.every((i) => i.decoding === "async"));
  const at = (key) => plot.bubbleStats(true).at.find((b) => b.key === key);
  assert.equal(at("SN1").mark, "wait");
  assert.equal(at("SN4").mark, "mono");
  const img = (src) => images.find((i) => i.src === src);
  img("/l/1?v=1").naturalWidth = 96;
  img("/l/1?v=1").onload();
  img("/l/2?v=1").naturalWidth = 1;
  img("/l/2?v=1").onload();
  img("/l/3?v=1").onerror();
  log.length = 0;
  advance(200);
  assert.deepEqual(["SN1", "SN2", "SN3", "SN4"].map((k) => at(k).mark), ["img", "mono", "mono", "mono"]);
  assert.ok(at("SN1").logo > 0, "the image has its slot");
  const draws = log.filter((l) => l.op === "drawImage");
  assert.ok(draws.some((l) => l.a[0] === img("/l/1?v=1") && l.smooth === "high"), "drawn with the best resampling");
  assert.ok(!draws.some((l) => l.a[0] === img("/l/2?v=1") || l.a[0] === img("/l/3?v=1")), "a 1 px or failed image is never drawn");
  assert.ok(log.some((l) => l.op === "stroke" && l.strokeStyle === "rgba(238, 235, 228, 0.55)" && l.lineWidth === 1), "the 1 px light ring");
  // the monogram's letter on the bubbles big enough for it (r 44 and up), else their text (SN4's was drawn before)
  for (const [key, letter] of [["SN2", "B"], ["SN3", "C"]]) {
    if (at(key).logo) assert.ok(log.some((l) => l.op === "fillText" && l.a[0] === letter), `${key}: ${letter}`);
    else assert.equal(at(key).label, key);
  }
  // a new version of a logo loads afresh
  e.setItems([mk("SN1", 0.05, "A", "/l/1?v=2"), mk("SN2", -0.05, "B", "/l/2?v=1"), mk("SN3", 0.04, "C", "/l/3?v=1"), mk("SN4", 0.03, "D", null)], STEPS, "sn");
  advance(50);
  assert.ok(images.some((i) => i.src === "/l/1?v=2"));
  assert.equal(at("SN1").mark, "wait");
  e.destroy();
  delete globalThis.Image;
});

test("logos: the largest bubbles' images load first; an image is decoded before its first draw", async () => {
  install();
  const images = [];
  globalThis.Image = class {
    constructor() {
      this.naturalWidth = 0;
      this.onload = null;
      this.onerror = null;
      this.decoded = null;
      images.push(this);
    }
    decode() {
      return new Promise((done) => {
        this.decoded = done;
      });
    }
  };
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () => ctx2d;
  const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: null, onTip: noop, onActivate: noop });
  e.setReduced(false);
  e.setSize(1000, 384);
  const mk = (key, change) => ({ ...item(key, change), logo: true, src: `/c/${key}.webp`, letter: key[0] });
  e.setItems([mk("AAA", 0.01), mk("BBB", 0.2), mk("CCC", -0.05), mk("DDD", 0.1), mk("EEE", -0.002)], STEPS, "mkt");
  observers[0].fire(true);
  advance(32);
  const bodies = plot.bubbleStats(true).at;
  const bySize = [...bodies].sort((p, q) => q.r - p.r).map((b) => `/c/${b.key}.webp`);
  assert.deepEqual(images.map((i) => i.src), bySize, "biggest first");
  // loaded but not yet decoded: still waiting (nothing is decoded inside a frame); decoded: drawn
  const first = images[0];
  const key = bySize[0].slice(3, -5);
  first.naturalWidth = 96;
  first.onload();
  advance(32);
  assert.equal(plot.bubbleStats(true).at.find((b) => b.key === key).mark, "wait");
  first.decoded();
  await Promise.resolve();
  advance(32);
  assert.equal(plot.bubbleStats(true).at.find((b) => b.key === key).mark, "img");
  e.destroy();
  delete globalThis.Image;
});
