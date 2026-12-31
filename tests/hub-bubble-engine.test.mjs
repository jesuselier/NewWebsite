// The Bubbles view's engine (app/(swarm)/swarm/hub/_components/charts/bubbleDraw.ts) driven in Node on a small fake
// DOM: a plot, a canvas and the ad link as event targets, fake requestAnimationFrame, IntersectionObserver, timers and
// clock. What the Dec 16, 2026 review found untested (its mutations of the engine passed CI): one loop that stops off
// screen, in a hidden tab and on destroy, every listener removed, the time step clamped, touchmove cancelled only while
// a bubble is held; and its gesture findings: a mouse released outside the field, a slow finger tap on the ad, a resting
// finger before a swipe (the long press is 500 ms), the ad's Enter after a drag, a swipe that is not a tap. And the
// smoothness pass for phones (Dec 16, 2026): every frame drawn at sub-pixel places, two equal steps per 60 Hz frame,
// the screen's own resolution, no pause while the page scrolls, the ad drawn in the canvas with its link moved rarely.
// And that pass's review: the ad's sprite built only from a laid-out link, the ad hit where it is drawn, a new field
// starting at the tier the last one ran at (better with time), each field's cost without the other's draw, a calm
// drift eased while a slow phone scrolls (held still at a half-rate tier), and 60 calm draws a second at 120 Hz. And the
// merged field (Dec 16, 2026, with hub-bsize): 100 bodies in the taller desktop field at the size rule's radii, at the DPR.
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
    this.classList = { set: new Set(), add: (c) => this.classList.set.add(c), remove: (c) => this.classList.set.delete(c), contains: (c) => this.classList.set.has(c) };
    this.textContent = "";
    /** the listeners it holds now: type, capture and the function, as the DOM tells them apart, and whether passive */
    this.ls = [];
    made.push(this);
  }
  addEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture);
    if (!this.ls.some((l) => l.t === t && l.f === f && l.cap === cap)) this.ls.push({ t, f, cap, passive: !!(o && typeof o === "object" && o.passive) });
    super.addEventListener(t, f, o);
  }
  removeEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture);
    this.ls = this.ls.filter((l) => !(l.t === t && l.f === f && l.cap === cap));
    super.removeEventListener(t, f, o);
  }
  getBoundingClientRect() {
    this.reads = (this.reads || 0) + 1;
    const l = this.box.x || 0;
    const t = this.box.y || 0;
    return { left: l, top: t, x: l, y: t, width: this.box.w, height: this.box.h, right: l + this.box.w, bottom: t + this.box.h };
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

function install({ dpr = 1, mc = false } = {}) {
  // the clock only goes forward (as performance.now does), ten minutes on for each test: a tier one test's field
  // learned has long decayed by the next
  clock = Math.max(1000, clock) + 600000;
  timers = [];
  frames = new Map();
  observers = [];
  made = [];
  const win = new FakeWin("window", { w: 1440, h: 900 });
  Object.assign(win, {
    devicePixelRatio: dpr,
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
  // a MessageChannel whose messages the test delivers (posted, they wait for deliver(): the browser's rendering first)
  const msgs = [];
  if (mc)
    win.MessageChannel = class {
      constructor() {
        const port1 = { onmessage: null, close: noop };
        this.port1 = port1;
        this.port2 = { postMessage: () => msgs.push(port1), close: noop };
      }
    };
  const deliver = () => {
    for (const p of msgs.splice(0)) if (p.onmessage) p.onmessage({});
  };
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
  return { win, doc, deliver };
}

/** Runs the queued animation frames once, at the clock (or at `ts`, a browser's frame time). */
function frame(ts = clock) {
  const due = [...frames.entries()];
  frames.clear();
  for (const [, f] of due) f(ts);
  return due.length;
}
/** A 2D context that records what is drawn on it: each clearRect (a draw of the field) and drawImage. */
function recCtx() {
  const log = [];
  const ctx = new Proxy(
    {},
    {
      get: (t, k) => {
        if (k === "createRadialGradient") return () => ({ addColorStop: noop });
        if (k === "measureText") return () => ({ width: 10 });
        if (k in t) return t[k];
        if (k === "clearRect" || k === "drawImage") return (...a) => log.push({ op: k, a, alpha: t.globalAlpha });
        return noop;
      },
      set: (t, k, v) => {
        t[k] = v;
        return true;
      },
    },
  );
  return { ctx, log };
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
function setup({ ad = true, inView = true, dpr = 1, ctx = ctx2d, before = noop, kids = [] } = {}) {
  const env = install({ dpr });
  before(env.win, env);
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () => ctx;
  const link = ad ? new FakeEl("ad", { w: 120, h: 120 }) : null;
  if (link) link.children = kids;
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

test("the first field is drawn in the next animation frame (not in React's commit), then one loop runs only while in view and the tab is shown", () => {
  const f = setup({ inView: false });
  assert.equal(f.plot.bubbleStats().draws, 0, "nothing drawn when the items arrive (React's commit)");
  assert.equal(f.canvas.reads || 0, 0, "and no layout read there");
  assert.equal(frames.size, 1, "its first draw is queued");
  clock += 16;
  frame();
  assert.equal(f.plot.bubbleStats().draws, 1, "drawn in the next frame, in view or not (it is there when it is shown)");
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

test("scrolling the page never stops the drawing (no freeze, then no jump); the plot's box is read again at the next press", () => {
  const f = setup();
  advance(200);
  const d0 = f.plot.bubbleStats().draws;
  const prev = new Map(f.plot.bubbleStats(true).at.map((b) => [b.key, b]));
  let jump = 0;
  const reads0 = f.canvas.reads || 0;
  for (let i = 0; i < 30; i++) {
    f.win.dispatchEvent(new Event("scroll"));
    advance(16);
    for (const b of f.plot.bubbleStats(true).at) {
      const p = prev.get(b.key);
      jump = Math.max(jump, Math.hypot(b.x - p.x, b.y - p.y));
      prev.set(b.key, b);
    }
  }
  assert.equal(f.plot.bubbleStats().draws - d0, 30, "a draw in every frame of the scroll");
  assert.ok(jump < 0.5, `at most ${jump.toFixed(2)} px a frame`);
  assert.equal(f.canvas.reads || 0, reads0, "a scroll reads no layout");
  const b = f.at("HYPE");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  assert.equal(f.canvas.reads, reads0 + 1, "the press reads the box once");
  ptr(f.plot, "pointermove", { x: b.x + 1, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x + 2, y: b.y });
  assert.equal(f.canvas.reads, reads0 + 1, "and keeps it for the gesture");
  ptr(f.plot, "pointerup", { x: b.x + 2, y: b.y });
});

test("the ad is drawn in the canvas; its link moves only when 4 px off or at rest, never during its drag (each write costs a layerize)", () => {
  const { ctx, log } = recCtx();
  const f = setup({ ctx });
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
  const tr = () => writes.filter(([k]) => k === "transform").map(([, v]) => v);
  assert.ok(draws > 150, `${draws} draws`);
  assert.ok(tr().length <= draws / 20, `${tr().length} transform writes in ${draws} draws`);
  for (const v of tr()) assert.match(v, /^translate\(-?\d+\.\d\dpx, -?\d+\.\d\dpx\)$/);
  assert.equal(f.plot.bubbleStats().adWrites, tr().length);
  assert.ok(f.link.classList.set.has("is-cv"), "the link is the empty circle over the canvas's ad");
  // the canvas draws the ad (its sprite is the last image of each draw: on top)
  const lastDraw = log.map((l) => l.op).lastIndexOf("clearRect");
  const imgs = log.slice(lastDraw).filter((l) => l.op === "drawImage");
  assert.ok(imgs.length >= ITEMS.length + 1, "every bubble and the ad");
  // the link is within the slop of the ad the canvas drew
  const xy = (v) => v.match(/-?\d+\.\d+/g).map(Number);
  const a = f.at("ad");
  const [lx, ly] = xy(tr().at(-1));
  assert.ok(Math.hypot(lx - (a.x - a.r), ly - (a.y - a.r)) <= 4.5, "the link's box stays over the ad");
  // dragged: never written; let go: put exactly over it
  const n0 = tr().length;
  ptr(f.plot, "pointerdown", { type: "mouse", x: a.x, y: a.y, target: f.link });
  for (let i = 1; i <= 20; i++) {
    ptr(f.plot, "pointermove", { type: "mouse", x: a.x + 3 * i, y: a.y, target: f.link });
    advance(16);
  }
  assert.equal(tr().length, n0, "no write while it is dragged");
  ptr(f.plot, "pointerup", { type: "mouse", x: a.x + 60, y: a.y, target: f.link });
  advance(16);
  assert.equal(tr().length, n0 + 1, "one write at the drag's end");
  const e = f.at("ad");
  const [ex, ey] = xy(tr().at(-1));
  assert.ok(Math.abs(ex - (e.x - e.r)) < 0.6 && Math.abs(ey - (e.y - e.r)) < 0.6, "exactly over it");
  assert.ok(writes.filter(([k]) => k === "opacity").length <= 1, "opacity written once (it is shown at once)");
});

/** Runs `n` frames at a display interval of `ms`, as WebKit stamps them (floored to 1 ms, with up to ±`jit` ms of jitter). */
function frames60(n, ms = 1000 / 60, jit = 0) {
  const t0 = clock;
  for (let i = 1; i <= n; i++) {
    const j = jit ? ((i * 7919) % 5) / 2 - 1 : 0;
    const ts = Math.floor(t0 + i * ms + j * jit);
    clock = ts;
    for (const t of timers.filter((x) => x.at <= clock)) {
      timers = timers.filter((x) => x !== t);
      t.f();
    }
    frame(ts);
  }
}

test("every frame draws while the field moves, at 60 Hz and at 30 Hz (Low Power Mode), each 60 Hz frame two equal steps", () => {
  const f = setup();
  advance(500);
  let d0 = f.plot.bubbleStats().draws;
  let s0 = f.plot.bubbleStats().steps;
  frames60(120, 1000 / 60, 1);
  assert.equal(f.plot.bubbleStats().draws - d0, 120, "a draw in each of 120 frames (no frame skipped while it drifts)");
  assert.equal(f.plot.bubbleStats().steps - s0, 240, "two steps in each, with floored and jittered timestamps");
  assert.equal(Math.round(f.plot.bubbleStats().interval * 100) / 100, 16.67);
  d0 = f.plot.bubbleStats().draws;
  s0 = f.plot.bubbleStats().steps;
  frames60(60, 1000 / 30, 3);
  assert.equal(f.plot.bubbleStats().draws - d0, 60, "a draw in each 30 Hz frame");
  assert.equal(f.plot.bubbleStats().steps - s0, 240, "four steps in each");
  assert.equal(f.plot.bubbleStats().tier, 0, "no quality lost to a 30 Hz screen");
});

test("bubbles are drawn at their exact (sub-pixel) places; a bubble under the mouse at whole pixels (crisp text)", () => {
  const { ctx, log } = recCtx();
  const f = setup({ ctx });
  advance(500);
  log.length = 0;
  frames60(10);
  const plain = log.filter((l) => l.op === "drawImage" && l.a.length === 3);
  assert.ok(plain.length >= 60, `${plain.length} copies`);
  const frac = plain.filter((l) => l.a[1] % 1 !== 0 || l.a[2] % 1 !== 0).length;
  assert.ok(frac > plain.length * 0.8, `${frac} of ${plain.length} at fractional places`);
  // one frame's copy of a bubble: the drawImage whose centre is its centre
  const copyOf = (b, from) => {
    let best = null;
    for (const l of log.slice(from)) {
      if (l.op !== "drawImage" || l.a.length !== 3) continue;
      const d = Math.hypot(l.a[1] + l.a[0].width / 2 - b.x, l.a[2] + l.a[0].height / 2 - b.y);
      if (!best || d < best.d) best = { l, d };
    }
    return best;
  };
  const b = f.at("HYPE");
  ptr(f.plot, "pointermove", { x: b.x, y: b.y, buttons: 0 });
  frames60(1);
  const from = log.map((l) => l.op).lastIndexOf("clearRect");
  const h = copyOf(f.at("HYPE"), from);
  assert.ok(h && h.d < 1, "found its copy");
  assert.ok(Number.isInteger(h.l.a[1]) && Number.isInteger(h.l.a[2]), "hovered: whole pixels");
  assert.ok(h.l.alpha === 1, "and the others dimmed, not it");
});

test("the canvas is drawn at the screen's own resolution: 3 canvas pixels per CSS px on a DPR 3 phone", () => {
  const f = setup({ dpr: 3 });
  advance(100);
  assert.equal(f.canvas.width, 3000);
  assert.equal(f.canvas.height, 1152);
  assert.equal(f.canvas.style.width, "1000px");
  assert.equal(f.canvas.style.height, "384px");
  assert.equal(f.plot.bubbleStats().dpr, 3);
  assert.equal(f.plot.bubbleStats().tier, 0);
});

test("a dragged bubble is drawn where the pointer is in the frame after the move (at most one frame behind)", () => {
  const { ctx, log } = recCtx();
  const f = setup({ ctx });
  advance(300);
  const b = f.at("ETH");
  const dir = b.x < 500 ? 1 : -1;
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  for (let i = 1; i <= 8; i++) {
    const px = b.x + dir * 7 * i;
    const py = b.y + 0.5 * i;
    ptr(f.plot, "pointermove", { x: px, y: py });
    log.length = 0;
    frames60(1);
    const now = f.at("ETH");
    assert.ok(Math.abs(now.x - px) < 1e-6 && Math.abs(now.y - py) < 1e-6, `move ${i}: on the pointer`);
    const copies = log.filter((l) => l.op === "drawImage");
    const at = copies.map((l) => Math.hypot(l.a[1] + (l.a.length === 5 ? l.a[3] : l.a[0].width) / 2 - px, l.a[2] + (l.a.length === 5 ? l.a[4] : l.a[0].height) / 2 - py));
    assert.ok(Math.min(...at) < 0.6, `move ${i}: drawn there in that frame`);
  }
  ptr(f.plot, "pointerup", { x: b.x + dir * 56, y: b.y + 4 });
});

test("listeners: only touchmove can hold up a scroll (cancelled only during a drag); no touchstart or wheel; the window's scroll is passive", () => {
  const f = setup();
  const all = made.flatMap((el) => el.ls.map((l) => ({ el: el.name, ...l })));
  assert.deepEqual(all.filter((l) => /^(touchstart|touchend|wheel|mousewheel)$/.test(l.t)), []);
  const blocking = all.filter((l) => l.t.startsWith("touch") && !l.passive);
  assert.deepEqual(blocking.map((l) => `${l.el}:${l.t}`), ["plot:touchmove"]);
  const scroll = all.filter((l) => l.t === "scroll");
  assert.deepEqual(scroll.map((l) => `${l.el}:${l.passive}`), ["window:true"]);
  assert.equal(touchmove(f.plot), false, "nothing held: the page scrolls");
});

test("no DOM writes per frame: the canvas's size once, the ad link's place rarely, nothing else", () => {
  const f = setup();
  advance(200);
  const writes = [];
  const spy = (el) => {
    const st = el.style;
    el.style = new Proxy(st, {
      set(t, k, v) {
        writes.push(`${el.name}.style.${String(k)}`);
        t[k] = v;
        return true;
      },
    });
    for (const k of ["width", "height"]) {
      let v = el[k];
      Object.defineProperty(el, k, {
        get: () => v,
        set: (x) => {
          writes.push(`${el.name}.${k}`);
          v = x;
        },
        configurable: true,
      });
    }
  };
  spy(f.canvas);
  spy(f.plot);
  const cls = [];
  for (const el of [f.plot, f.link]) {
    const { add, remove } = el.classList;
    el.classList.add = (c) => (cls.push(c), add(c));
    el.classList.remove = (c) => (cls.push(c), remove(c));
  }
  const d0 = f.plot.bubbleStats().draws;
  const w0 = f.plot.bubbleStats().adWrites;
  frames60(240);
  assert.equal(f.plot.bubbleStats().draws - d0, 240);
  assert.deepEqual(writes, [], "the canvas and the plot untouched");
  assert.deepEqual(cls, [], "no class changes");
  assert.ok(f.plot.bubbleStats().adWrites - w0 <= 6, `${f.plot.bubbleStats().adWrites - w0} ad link moves in 4 s`);
});

test("a page busy elsewhere (late frames) never lowers the quality while the field's own cost is small", () => {
  const f = setup({ dpr: 3 });
  advance(500);
  // 10 s with every third frame a long one (another script's work, not the field's)
  for (let i = 0; i < 600; i++) frames60(1, i % 3 === 2 ? 40 : 1000 / 60);
  assert.equal(f.plot.bubbleStats().tier, 0);
  assert.equal(f.plot.bubbleStats().tierDowns, 0);
  assert.equal(f.canvas.width, 3000);
});

test("a harness can pin the tier (with the stats on): a half-rate tier still draws a calm drift 30 times a second", () => {
  const f = setup({ dpr: 3, before: (w) => (w.__swarmBubbleTier = 2) });
  advance(2000);
  assert.equal(f.plot.bubbleStats().tier, 2);
  assert.equal(f.plot.bubbleStats().dpr, 2);
  assert.equal(f.canvas.width, 2000);
  const d0 = f.plot.bubbleStats().draws;
  frames60(60);
  const n = f.plot.bubbleStats().draws - d0;
  assert.ok(n >= 29 && n <= 31, `${n} draws in a second`);
  // a fling draws every frame again
  const b = f.at("SOL");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x + 20, y: b.y });
  const d1 = f.plot.bubbleStats().draws;
  frames60(10);
  assert.equal(f.plot.bubbleStats().draws - d1, 10, "a drag: every frame");
  ptr(f.plot, "pointerup", { x: b.x + 20, y: b.y });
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
  assert.ok(!log.some((l) => l.op === "stroke" && l.strokeStyle === "rgba(238, 235, 228, 0.55)"), "no pale ring round a logo (Jesus, Dec 31, 2026)");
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

// ---------- the review of the smoothness pass (Dec 16, 2026)

/**
 * The ad link's lines as charts-heatmap.css lays them out in a 120 px link: the AD chip, BTCC's logo (66 px wide), the
 * name as a visually hidden word (a 1 px box), the offer.
 */
function adKids() {
  const mk = (cls, text, x, y, w, h) => {
    const el = new FakeEl("span", { x, y, w, h });
    el.textContent = text;
    if (cls) el.classList.add(cls);
    el.real = { x, y, w, h };
    return el;
  };
  return [mk("bb-ad-chip", "AD", 50, 20, 20, 12), mk("bb-ad-logo", "", 27, 40, 66, 16), mk("bb-ad-n", "BTCC", 0, 0, 1, 1), mk("bb-ad-big", "$30,000", 25, 70, 70, 20)];
}

test("the ad's sprite is built only from a laid-out link: Bubbles picked while the table hides the field draws it right once shown", () => {
  const texts = [];
  const strokes = [];
  const kids = adKids();
  const f = setup({
    inView: false,
    kids,
    before: (win, env) => {
      const make = env.doc.createElement;
      env.doc.createElement = (tag) => {
        const el = make(tag);
        const rec = new Proxy(
          {},
          {
            get: (t, k) => {
              if (k === "createRadialGradient") return () => ({ addColorStop: noop });
              if (k === "measureText") return () => ({ width: 10 });
              if (k in t) return t[k];
              if (k === "fillText") return (text, x, y) => texts.push({ text, x, y });
              if (k === "arcTo") return () => strokes.push(k);
              return noop;
            },
            set: (t, k, v) => {
              t[k] = v;
              return true;
            },
          },
        );
        el.getContext = () => rec;
        return el;
      };
    },
  });
  // the table view is open: the figure is display: none, every box 0 (the link's and its lines')
  const hide = (on) => {
    for (const el of [f.link, ...kids]) el.box = on ? { x: 0, y: 0, w: 0, h: 0 } : el.real || { w: 120, h: 120 };
  };
  hide(true);
  clock += 16;
  frame();
  assert.equal(f.plot.bubbleStats().draws, 1, "the first draw ran (in the next frame, in view or not)");
  assert.deepEqual(texts.filter((t) => t.text === "BTCC"), [], "no ad sprite from a link with no layout");
  // the table closes: the figure is laid out and comes into view
  hide(false);
  observers[0].fire(true);
  advance(100);
  const y = (text) => {
    const all = texts.filter((t) => t.text === text);
    assert.equal(all.length, 1, `${text} drawn once`);
    return all[0].y;
  };
  // (no Image here: the name as a word stands in the logo's place, as it does until the logo's image has decoded)
  const [chip, name, offer] = [y("AD"), y("BTCC"), y("$30,000")];
  // each line where the link lays it out: the chip's centre 34 px above the link's, the logo's 12 above, the offer's 20
  // below
  assert.ok(Math.abs(name - chip - 22) < 0.01, `the name ${(name - chip).toFixed(2)} px under the chip`);
  assert.ok(Math.abs(offer - name - 32) < 0.01, `the offer ${(offer - name).toFixed(2)} px under the name`);
  assert.equal(strokes.length, 4, "the AD chip's box drawn");
});

/** A fake Image whose load and decode the test answers; every one made is kept. */
function fakeImages() {
  const made = [];
  class FakeImage {
    constructor() {
      this.naturalWidth = 0;
      this.onload = null;
      this.onerror = null;
      this.decoded = null;
      made.push(this);
    }
    decode() {
      return new Promise((done) => {
        this.decoded = done;
      });
    }
  }
  /** loads and decodes the image of `src` (its file's own width) and lets the decode's promise settle */
  const ready = async (src, w) => {
    const img = made.find((i) => i.src === src);
    assert.ok(img, `${src} was requested`);
    img.naturalWidth = w;
    img.onload();
    img.decoded();
    await new Promise((r) => setImmediate(r));
    return img;
  };
  return { FakeImage, made, ready };
}

/** Records what the ad's sprite canvas draws: each fillText's text and each drawImage, with the state it drew with. */
function spriteRecorder(env, ops) {
  const make = env.doc.createElement;
  env.doc.createElement = (tag) => {
    const el = make(tag);
    const rec = new Proxy(
      {},
      {
        get: (t, k) => {
          if (k === "createRadialGradient") return () => ({ addColorStop: noop });
          if (k === "measureText") return () => ({ width: 10 });
          if (k in t) return t[k];
          if (k === "fillText") return (text) => ops.push({ op: k, text });
          if (k === "drawImage")
            return (img, x, y, w, h) => ops.push({ op: k, img, x, y, w, h, alpha: t.globalAlpha, comp: t.globalCompositeOperation, filter: t.filter, smooth: t.imageSmoothingEnabled });
          return noop;
        },
        set: (t, k, v) => {
          t[k] = v;
          return true;
        },
      },
    );
    el.getContext = () => rec;
    return el;
  };
}

const { adLogo } = await import("../lib/hub/charts/bubbleAd.ts");

test("the ad's logo: the word until BTCC's logo has decoded, then one rebuild with the file DPR 3 needs, 1:1, untinted, on whole device pixels; never the word again", async () => {
  const fi = fakeImages();
  const ops = [];
  const f = setup({
    dpr: 3,
    kids: adKids(),
    before: (win, env) => {
      globalThis.Image = fi.FakeImage;
      spriteRecorder(env, ops);
    },
  });
  const logo = adLogo(60);
  const file3 = logo.files[2];
  // the field's first items start the file DPR 3 needs (the 1000 px field's ad: radius 60, the 66 px logo), only that one
  assert.deepEqual(
    fi.made.map((i) => i.src),
    [file3.src],
  );
  assert.equal(fi.made[0].decoding, "async");
  advance(200);
  const builds = () => ops.filter((o) => o.op === "fillText" && o.text === "AD").length;
  const words = () => ops.filter((o) => o.op === "fillText" && o.text === "BTCC").length;
  const logos = () => ops.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage);
  assert.equal(builds(), 1, "the ad's sprite built once");
  assert.equal(words(), 1, "with the name as a word in the logo's place (its image not loaded yet)");
  assert.equal(f.plot.bubbleStats().adLogo, "word");
  // loaded but not decoded: still the word (nothing is decoded inside a frame)
  fi.made[0].naturalWidth = file3.w;
  fi.made[0].onload();
  advance(100);
  assert.equal(builds(), 1);
  assert.equal(logos().length, 0);
  // decoded: built again once, with the logo
  fi.made[0].decoded();
  await new Promise((r) => setImmediate(r));
  advance(300);
  assert.equal(builds(), 2, "one rebuild once the logo decoded");
  assert.equal(words(), 1, "no word after the logo");
  const [d] = logos();
  assert.equal(logos().length, 1);
  assert.equal(d.img.src, file3.src);
  assert.equal(f.plot.bubbleStats().adLogo, file3.src);
  // 66 CSS px wide at DPR 3: the 198 px file's own pixels, its own proportions, on whole device pixels
  assert.equal(d.w, 66);
  assert.equal(d.w * 3, file3.w, "1:1 at DPR 3 (never drawn larger than the file)");
  assert.ok(Math.abs(d.h - (66 * file3.h) / file3.w) < 1e-9, `${d.h} px tall`);
  for (const v of [d.x, d.y]) assert.ok(Math.abs(v * 3 - Math.round(v * 3)) < 1e-9, `${v} on a whole device pixel`);
  // pure white as the file is: full alpha, the normal composite, no filter (nothing tints it)
  assert.equal(d.alpha, 1);
  assert.ok(d.comp === undefined || d.comp === "source-over", `composite ${d.comp}`);
  assert.ok(d.filter === undefined || d.filter === "none", `filter ${d.filter}`);
  assert.equal(d.smooth, true);
  // more frames, a new item set: no rebuild for nothing
  advance(500);
  assert.equal(builds(), 2);
  f.e.destroy();
  delete globalThis.Image;
});

test("the ad's logo at a new resolution: a larger file already decoded is drawn smaller at once, then the file it needs; a smaller one is never drawn larger (the old sprite waits)", async () => {
  // down: DPR 3 to 2 (a window moved to another screen; a tier change builds the sprite the same way)
  {
    const fi = fakeImages();
    const ops = [];
    const f = setup({
      dpr: 3,
      kids: adKids(),
      before: (win, env) => {
        globalThis.Image = fi.FakeImage;
        spriteRecorder(env, ops);
      },
    });
    const logo = adLogo(60);
    advance(100);
    await fi.ready(logo.files[2].src, logo.files[2].w);
    advance(200);
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[2].src);
    const words0 = ops.filter((o) => o.op === "fillText" && o.text === "BTCC").length;
    const n0 = ops.length;
    f.win.devicePixelRatio = 2;
    advance(200);
    assert.equal(f.plot.bubbleStats().dpr, 2);
    assert.deepEqual(
      fi.made.map((i) => i.src),
      [logo.files[2].src, logo.files[1].src],
      "the 2x file requested",
    );
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[2].src, "the 3x file drawn smaller meanwhile");
    // built again at DPR 2 at once with the decoded 3x file, drawn smaller (66 CSS px is 132 device px of its 198), not
    // the DPR 3 sprite held and scaled (Dec 17, 2026 review: no test told the two apart)
    const mid = ops.slice(n0);
    assert.equal(mid.filter((o) => o.op === "fillText" && o.text === "AD").length, 1, "one rebuild before the 2x file decodes");
    const midLogos = mid.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage);
    assert.deepEqual(
      midLogos.map((o) => o.img.src),
      [logo.files[2].src],
    );
    assert.ok(midLogos[0].w * 2 < logo.files[2].w, `${midLogos[0].w * 2} device px of the ${logo.files[2].w} px file`);
    await fi.ready(logo.files[1].src, logo.files[1].w);
    advance(200);
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[1].src, "then the 2x file, 1:1");
    const last = ops.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage).at(-1);
    assert.equal(last.w * 2, logo.files[1].w);
    assert.equal(ops.filter((o) => o.op === "fillText" && o.text === "BTCC").length, words0, "no word in between");
    f.e.destroy();
    delete globalThis.Image;
  }
  // up: DPR 1 to 3: the 1x sprite stays (drawn scaled) until the 3x file has decoded; never the word, never 1x drawn larger
  {
    const fi = fakeImages();
    const ops = [];
    const f = setup({
      dpr: 1,
      kids: adKids(),
      before: (win, env) => {
        globalThis.Image = fi.FakeImage;
        spriteRecorder(env, ops);
      },
    });
    const logo = adLogo(60);
    assert.deepEqual(
      fi.made.map((i) => i.src),
      [logo.files[0].src],
    );
    advance(100);
    await fi.ready(logo.files[0].src, logo.files[0].w);
    advance(200);
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[0].src);
    const n0 = ops.length;
    const adBuilds = (from) => ops.slice(from).filter((o) => o.op === "fillText" && o.text === "AD").length;
    f.win.devicePixelRatio = 3;
    advance(300);
    assert.equal(f.plot.bubbleStats().dpr, 3);
    assert.equal(adBuilds(n0), 0, "no ad sprite built while the 3x file loads (the 1x sprite drawn scaled)");
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[0].src);
    await fi.ready(logo.files[2].src, logo.files[2].w);
    advance(200);
    const after = ops.slice(n0);
    assert.deepEqual(
      after.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage).map((o) => o.img.src),
      [logo.files[2].src],
      "one rebuild, with the 3x file",
    );
    assert.equal(adBuilds(n0), 1);
    assert.equal(after.filter((o) => o.op === "fillText" && o.text === "BTCC").length, 0, "never the word");
    assert.equal(f.plot.bubbleStats().adLogo, logo.files[2].src);
    f.e.destroy();
    delete globalThis.Image;
  }
});

test("the ad's logo: a file that fails to load leaves the name as a word (no Image at all: the word too)", async () => {
  const fi = fakeImages();
  const ops = [];
  const f = setup({
    dpr: 2,
    kids: adKids(),
    before: (win, env) => {
      globalThis.Image = fi.FakeImage;
      spriteRecorder(env, ops);
    },
  });
  advance(100);
  fi.made[0].onerror();
  advance(200);
  assert.equal(f.plot.bubbleStats().adLogo, "word");
  assert.equal(ops.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage).length, 0);
  f.e.destroy();
  delete globalThis.Image;
});

test("the ad's logo: a file that fails once the logo has shown leaves the logo (the largest decoded file, drawn larger), never the word again", async () => {
  // DPR 2 to 3 (a window moved to a DPR 3 screen): the 3x file fails to load; the 2x sprite is held while it loads, then
  // built again from the 2x file, the only case a file is enlarged (Dec 17, 2026 review: the word came back)
  const fi = fakeImages();
  const ops = [];
  const f = setup({
    dpr: 2,
    kids: adKids(),
    before: (win, env) => {
      globalThis.Image = fi.FakeImage;
      spriteRecorder(env, ops);
    },
  });
  const logo = adLogo(60);
  advance(100);
  await fi.ready(logo.files[1].src, logo.files[1].w);
  advance(200);
  assert.equal(f.plot.bubbleStats().adLogo, logo.files[1].src);
  const n0 = ops.length;
  f.win.devicePixelRatio = 3;
  advance(200);
  assert.equal(f.plot.bubbleStats().dpr, 3);
  assert.equal(f.plot.bubbleStats().adLogo, logo.files[1].src, "held while the 3x file loads");
  const img3 = fi.made.find((i) => i.src === logo.files[2].src);
  assert.ok(img3, "the 3x file requested");
  img3.onerror();
  advance(200);
  const after = ops.slice(n0);
  assert.equal(f.plot.bubbleStats().adLogo, logo.files[1].src);
  assert.equal(after.filter((o) => o.op === "fillText" && o.text === "BTCC").length, 0, "never the word");
  const logos = after.filter((o) => o.op === "drawImage" && o.img instanceof fi.FakeImage);
  assert.deepEqual(
    logos.map((o) => o.img.src),
    [logo.files[1].src],
    "one rebuild at DPR 3, from the 2x file",
  );
  assert.equal(logos[0].w, 66, "at the logo's own width");
  // a file that never loaded at all is still the word (the first test of a failed load, above)
  f.e.destroy();
  delete globalThis.Image;
});

test("the ad's logo with reduced motion: a file that decodes after the still field has stopped draws it (the loop starts once, then stops)", async () => {
  const fi = fakeImages();
  const ops = [];
  const f = setup({
    dpr: 3,
    kids: adKids(),
    before: (win, env) => {
      globalThis.Image = fi.FakeImage;
      spriteRecorder(env, ops);
    },
  });
  f.e.setReduced(true);
  advance(3000);
  assert.equal(f.plot.bubbleStats().running, false, "the still field has stopped");
  assert.equal(f.plot.bubbleStats().adLogo, "word");
  const draws0 = f.plot.bubbleStats().draws;
  const file3 = adLogo(60).files[2];
  await fi.ready(file3.src, file3.w);
  assert.equal(f.plot.bubbleStats().running, true, "the decode starts the loop");
  advance(500);
  assert.equal(f.plot.bubbleStats().adLogo, file3.src, "the logo, not the word, on the still field");
  assert.equal(f.plot.bubbleStats().running, false, "and it stops again");
  assert.ok(f.plot.bubbleStats().draws > draws0);
  f.e.destroy();
  delete globalThis.Image;
});

test("the ad's logo: a decode that ends after destroy() asks for no frame and draws nothing", async () => {
  const fi = fakeImages();
  const ops = [];
  const f = setup({
    dpr: 3,
    kids: adKids(),
    before: (win, env) => {
      globalThis.Image = fi.FakeImage;
      spriteRecorder(env, ops);
    },
  });
  advance(100);
  const img = fi.made[0];
  img.naturalWidth = img.naturalWidth || 198;
  img.onload();
  const draws = f.plot.bubbleStats().draws;
  f.e.destroy();
  assert.equal(img.onload, null);
  assert.equal(img.onerror, null);
  const n0 = ops.length;
  img.decoded();
  await new Promise((r) => setImmediate(r));
  assert.equal(frames.size, 0, "no animation frame asked for");
  advance(200);
  assert.equal(ops.length, n0, "nothing drawn");
  assert.equal(f.plot.bubbleStats().draws, draws);
  delete globalThis.Image;
});

test("the ad is hit where the canvas draws it: a tap on its edge that misses the link opens it, a press on the link off the ad does not", () => {
  const f = setup();
  let clicks = 0;
  f.link.click = () => clicks++;
  advance(200);
  const a = f.at("ad");
  // a tap inside the drawn ad that lands on the canvas (the link a few px behind): opened through the link
  ptr(f.plot, "pointerdown", { type: "touch", x: a.x + a.r - 2, y: a.y, target: f.canvas });
  advance(80);
  ptr(f.plot, "pointerup", { type: "touch", x: a.x + a.r - 2, y: a.y, target: f.canvas });
  assert.equal(clicks, 1, "the drawn ad's edge opens it");
  assert.deepEqual(f.acts, [], "and is no bubble's tap");
  // a tap on the link: its own click opens it (the engine adds none), and nothing blocks it
  ptr(f.plot, "pointerdown", { type: "touch", x: a.x, y: a.y, target: f.link });
  ptr(f.plot, "pointerup", { type: "touch", x: a.x, y: a.y, target: f.link });
  assert.equal(clicks, 1);
  assert.equal(f.e.adDragged(), false, "the link's own click opens it");
  // a press on the link just off the drawn ad (the link a few px ahead of it): the link's click must not open it
  const b = f.at("ad");
  ptr(f.plot, "pointerdown", { type: "touch", x: b.x, y: b.y - b.r - 2, target: f.link });
  ptr(f.plot, "pointerup", { type: "touch", x: b.x, y: b.y - b.r - 2, target: f.link });
  assert.equal(clicks, 1);
  assert.equal(f.e.adDragged(), true, "its click is blocked");
  advance(700);
  assert.equal(f.e.adDragged(), false, "Enter later opens it");
  // a mouse over the drawn ad's edge rests it and puts its link exactly over it
  const c = f.at("ad");
  ptr(f.plot, "pointermove", { x: c.x - c.r + 1, y: c.y, buttons: 0, target: f.canvas });
  advance(32);
  assert.equal(f.at("ad").hold, 1, "hovered: held still");
});

test("a new field starts at the tier the last field ran at, one tier better for each 30 s since; the debug pin overrides it", () => {
  // field A on a slow device: each draw takes 45 ms of the main thread, so its governor steps down from DPR 3
  const env = install({ dpr: 3 });
  const slow = new Proxy(
    {},
    {
      get: (t, k) => (k === "clearRect" ? () => (clock += 45) : k === "createRadialGradient" ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
      set: (t, k, v) => {
        t[k] = v;
        return true;
      },
    },
  );
  const field = (ctx) => {
    const plot = new FakeEl("plot", { w: 1000, h: 384 });
    const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
    canvas.getContext = () => ctx;
    const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: null, onTip: noop, onActivate: noop });
    e.setReduced(false);
    e.setSize(1000, 384);
    e.setItems(ITEMS, STEPS, "mkt");
    observers.at(-1).fire(true);
    return { e, plot, canvas };
  };
  const A = field(slow);
  for (let i = 0; i < 40; i++) frames60(1, 50);
  const learned = A.plot.bubbleStats().tier;
  assert.ok(learned >= 1, `A stepped down to tier ${learned}`);
  A.e.destroy();
  void env;
  // field B (the other heatmap) a moment later: starts there, at its resolution, no run of frames at DPR 3
  const B = field(ctx2d);
  assert.equal(B.plot.bubbleStats().tier, learned);
  clock += 16;
  frame();
  assert.ok(B.canvas.width < 3000, `B's first canvas ${B.canvas.width} px wide, not 3000`);
  B.e.destroy();
  // 35 s later, nothing running: one tier better
  clock += 35000;
  const C = field(ctx2d);
  assert.equal(C.plot.bubbleStats().tier, learned - 1);
  C.e.destroy();
  // a harness's pin wins
  window.__swarmBubbleTier = 0;
  const D = field(ctx2d);
  assert.equal(D.plot.bubbleStats().tier, 0);
  D.e.destroy();
  delete window.__swarmBubbleTier;
  // a long while later: the best tier
  clock += 300000;
  const E = field(ctx2d);
  assert.equal(E.plot.bubbleStats().tier, 0);
  E.e.destroy();
});

test("each field's cost is its own work and the rendering after the frame, not the other field's draw in the same frame", () => {
  const env = install({ mc: true });
  const timed = (ms) =>
    new Proxy(
      {},
      {
        get: (t, k) => (k === "clearRect" ? () => (clock += ms) : k === "createRadialGradient" ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
        set: (t, k, v) => {
          t[k] = v;
          return true;
        },
      },
    );
  const field = (ms) => {
    const plot = new FakeEl("plot", { w: 1000, h: 384 });
    const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
    canvas.getContext = () => timed(ms);
    const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: null, onTip: noop, onActivate: noop });
    e.setReduced(false);
    e.setSize(1000, 384);
    e.setItems(ITEMS, STEPS, "mkt");
    return { e, plot };
  };
  // A's frame callback runs first, then B's (its draw 10 ms), then the browser renders for 2 ms, then the messages
  const A = field(1);
  const B = field(10);
  for (const o of observers) o.fire(true);
  for (let i = 0; i < 30; i++) {
    clock += 16;
    frame();
    clock += 2;
    env.deliver();
  }
  const a = A.plot.bubbleStats().cost;
  const b = B.plot.bubbleStats().cost;
  assert.ok(Math.abs(a - 3) < 0.01, `A: ${a} ms (its 1 ms draw and the 2 ms render, not B's 10)`);
  assert.ok(Math.abs(b - 12) < 0.01, `B: ${b} ms`);
  A.e.destroy();
  B.e.destroy();
});

test("a desktop (a fine pointer) takes no overload evidence from a start's first frames; a phone leaves full resolution at once", () => {
  // the first 300 ms draw in 45 ms (every sprite built and uploaded on a desktop without canvas acceleration), then 2 ms
  const run = (fine) => {
    const { win } = install({ dpr: 2 });
    win.matchMedia = (q) => ({ matches: fine && q === "(pointer: fine)", addEventListener: noop, removeEventListener: noop });
    let heavy = true;
    const ctx = new Proxy(
      {},
      {
        get: (t, k) => (k === "clearRect" ? () => (clock += heavy ? 45 : 2) : k === "createRadialGradient" ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
        set: (t, k, v) => {
          t[k] = v;
          return true;
        },
      },
    );
    const plot = new FakeEl("plot", { w: 1000, h: 384 });
    const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
    canvas.getContext = () => ctx;
    const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: null, onTip: noop, onActivate: noop });
    e.setReduced(false);
    e.setSize(1000, 384);
    e.setItems(ITEMS, STEPS, "mkt");
    observers[0].fire(true);
    const t0 = clock;
    while (clock - t0 < 300) {
      clock += 16;
      frame();
    }
    const early = plot.bubbleStats().tierDowns;
    heavy = false;
    while (clock - t0 < 4000) {
      clock += 16;
      frame();
    }
    const st = plot.bubbleStats();
    e.destroy();
    return { early, downs: st.tierDowns, tier: st.tier, dpr: st.dpr };
  };
  const phone = run(false);
  assert.ok(phone.early >= 1, `a phone steps down in the first 300 ms (${phone.early})`);
  const desk = run(true);
  assert.deepEqual(desk, { early: 0, downs: 0, tier: 0, dpr: 2 }, "a desktop keeps DPR 2 once its start's frames are done");
});

test("a ping that arrives after the next frame's loop counts the frame's own work only: a browser that delivers late never steps a light field down", () => {
  const env = install({ mc: true, dpr: 3 });
  const plot = new FakeEl("plot", { w: 1000, h: 384 });
  const canvas = new FakeEl("canvas", { w: 1000, h: 384 });
  canvas.getContext = () =>
    new Proxy(
      {},
      {
        get: (t, k) => (k === "clearRect" ? () => (clock += 2) : k === "createRadialGradient" ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
        set: (t, k, v) => {
          t[k] = v;
          return true;
        },
      },
    );
  const e = createBubbleEngine({ kind: "mkt", plot, canvas, ad: null, onTip: noop, onActivate: noop });
  e.setReduced(false);
  e.setSize(1000, 384);
  e.setItems(ITEMS, STEPS, "mkt");
  observers[0].fire(true);
  // 60 Hz, a 2 ms draw; each frame's message is delivered only after the next frame's loop has run (a frame and more
  // after the ping): it timed the wait for that frame, not this frame's rendering
  for (let i = 0; i < 6 * 60; i++) {
    clock += 16;
    frame();
    if (i % 2) {
      clock += 1;
      env.deliver();
    }
  }
  const st = plot.bubbleStats();
  assert.ok(Math.abs(st.cost - 2) < 0.01, `cost ${st.cost} ms (the 2 ms draw, not the wait for the next frame)`);
  assert.equal(st.tier, 0, "still the best tier (DPR 3)");
  assert.equal(st.tierDowns, 0);
  e.destroy();
});

test("while the page scrolls, a field below its best tier draws a calm drift at half rate and leaves its ad link; at the best tier, every frame", () => {
  for (const [tier, want] of [[1, 30], [0, 60]]) {
    const f = setup({ dpr: 3, before: (w) => (w.__swarmBubbleTier = tier) });
    const writes = [];
    const st = {};
    f.link.style = new Proxy(st, {
      set(t, k, v) {
        if (k === "transform") writes.push(v);
        t[k] = v;
        return true;
      },
    });
    advance(2000);
    const d0 = f.plot.bubbleStats().draws;
    const w0 = writes.length;
    // two seconds of scrolling: a scroll event every frame
    for (let i = 0; i < 120; i++) {
      f.win.dispatchEvent(new Event("scroll"));
      frames60(1);
    }
    const n = (f.plot.bubbleStats().draws - d0) / 2;
    assert.ok(Math.abs(n - want) <= 1, `tier ${tier}: ${n} draws a second while scrolling`);
    if (tier > 0) assert.equal(writes.length, w0, "no ad link move during the scroll");
    // the scroll ends: every frame again (tier 1 is full rate)
    frames60(20);
    const d1 = f.plot.bubbleStats().draws;
    frames60(60);
    assert.equal(f.plot.bubbleStats().draws - d1, 60, `tier ${tier}: every frame after the scroll`);
    f.e.destroy();
    delete window.__swarmBubbleTier;
  }
});

test("while the page scrolls, a field at a half-rate tier (or any field at 30 Hz) holds a calm drift still (no steps, no draws) and goes on from there; a fling still draws", () => {
  const f = setup({ dpr: 3, before: (w) => (w.__swarmBubbleTier = 2) });
  advance(2000);
  const s0 = f.plot.bubbleStats();
  const p0 = new Map(f.plot.bubbleStats(true).at.map((b) => [b.key, b]));
  // a second of scrolling: a scroll event every frame
  for (let i = 0; i < 60; i++) {
    f.win.dispatchEvent(new Event("scroll"));
    frames60(1);
  }
  const s1 = f.plot.bubbleStats();
  assert.equal(s1.draws - s0.draws, 0, "no draw while the page scrolls");
  assert.equal(s1.steps - s0.steps, 0, "and no physics step: the drift holds still");
  assert.ok(s1.held - s0.held >= 59, `${s1.held - s0.held} frames held`);
  for (const b of f.plot.bubbleStats(true).at) {
    const p = p0.get(b.key);
    assert.ok(Math.hypot(b.x - p.x, b.y - p.y) < 1e-9, `${b.key} did not move`);
  }
  // the scroll ends (150 ms after its last event): the drift goes on from where it was (no jump), at the tier's half
  // rate
  let prev = new Map(f.plot.bubbleStats(true).at.map((b) => [b.key, b]));
  let jump = 0;
  let d1 = 0;
  for (let i = 0; i < 72; i++) {
    if (i === 12) d1 = f.plot.bubbleStats().draws;
    frames60(1);
    for (const b of f.plot.bubbleStats(true).at) {
      const p = prev.get(b.key);
      jump = Math.max(jump, Math.hypot(b.x - p.x, b.y - p.y));
    }
    prev = new Map(f.plot.bubbleStats(true).at.map((b) => [b.key, b]));
  }
  const n = f.plot.bubbleStats().draws - d1;
  assert.ok(n >= 29 && n <= 31, `${n} draws in the second after the scroll`);
  assert.ok(jump < 0.5, `at most ${jump.toFixed(2)} px a frame after the scroll`);
  // a fling (anything faster than a calm drift) draws through a scroll
  const b = f.at("SOL");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  for (let i = 1; i <= 6; i++) {
    clock += 10;
    ptr(f.plot, "pointermove", { x: b.x + 15 * i, y: b.y });
    frame();
  }
  ptr(f.plot, "pointerup", { x: b.x + 90, y: b.y });
  const d2 = f.plot.bubbleStats().draws;
  for (let i = 0; i < 10; i++) {
    f.win.dispatchEvent(new Event("scroll"));
    frames60(1);
  }
  assert.ok(f.plot.bubbleStats().draws - d2 >= 9, "a flung bubble draws while the page scrolls");
  f.e.destroy();
  delete window.__swarmBubbleTier;
  // at 30 Hz (Low Power Mode) half rate drops no draw, so any tier holds still, the best one too (Dec 16, 2026 verify:
  // at the best tier a calm drift drew a DPR 3 canvas every frame of the scroll, and the compositor's janky frames rose
  // 3 to 7 times); the drift goes on from where it was after, with no jump, every frame
  for (const tier of [1, 0]) {
    const g = setup({ dpr: 3, before: (w) => (w.__swarmBubbleTier = tier) });
    frames60(60, 1000 / 30);
    const d = g.plot.bubbleStats().draws;
    const st = g.plot.bubbleStats().steps;
    for (let i = 0; i < 30; i++) {
      g.win.dispatchEvent(new Event("scroll"));
      frames60(1, 1000 / 30);
    }
    const n = g.plot.bubbleStats().draws - d;
    assert.ok(n <= 1, `30 Hz, tier ${tier}: ${n} draws in a second of scrolling`);
    assert.ok(g.plot.bubbleStats().steps - st <= 4, `30 Hz, tier ${tier}: ${g.plot.bubbleStats().steps - st} physics steps (held)`);
    let prev = new Map(g.plot.bubbleStats(true).at.map((b) => [b.key, b]));
    let jumped = 0;
    for (let i = 0; i < 10; i++) {
      frames60(1, 1000 / 30);
      for (const b of g.plot.bubbleStats(true).at) {
        const p = prev.get(b.key);
        jumped = Math.max(jumped, Math.hypot(b.x - p.x, b.y - p.y));
      }
      prev = new Map(g.plot.bubbleStats(true).at.map((b) => [b.key, b]));
    }
    assert.ok(jumped < 0.5, `30 Hz, tier ${tier}: at most ${jumped.toFixed(2)} px a frame after the scroll`);
    const d3 = g.plot.bubbleStats().draws;
    frames60(30, 1000 / 30);
    assert.equal(g.plot.bubbleStats().draws - d3, 30, `30 Hz, tier ${tier}: every frame after the scroll`);
    g.e.destroy();
    delete window.__swarmBubbleTier;
  }
  // at 60 Hz the best tier still draws every frame through a scroll (the test above: 60 a second)
});

test("120 Hz: a calm drift draws every second frame (60 a second), a drag every frame", () => {
  const f = setup({ dpr: 3 });
  advance(2000);
  frames60(60, 1000 / 120);
  const d0 = f.plot.bubbleStats().draws;
  frames60(240, 1000 / 120);
  const n = f.plot.bubbleStats().draws - d0;
  assert.ok(n >= 118 && n <= 122, `${n} draws in 240 frames at 120 Hz`);
  assert.equal(f.plot.bubbleStats().tier, 0);
  const b = f.at("SOL");
  ptr(f.plot, "pointerdown", { x: b.x, y: b.y });
  ptr(f.plot, "pointermove", { x: b.x + 20, y: b.y });
  const d1 = f.plot.bubbleStats().draws;
  frames60(24, 1000 / 120);
  assert.equal(f.plot.bubbleStats().draws - d1, 24, "a drag: every frame");
  ptr(f.plot, "pointerup", { x: b.x + 20, y: b.y });
});

// ---------- the merged field (Dec 16, 2026: hub-smooth's engine with hub-bsize's desktop field, 100 bubbles and size rule)

const { gunzipSync } = await import("node:zlib");
const { readFileSync } = await import("node:fs");
const { bubbleTier } = await import("../lib/hub/charts/bubbleView.ts");
const { bubbleRadius, bubbleSet, ruleWeight, shownMove, sizeRule, solveScale, worstOverlap } = await import("../lib/hub/charts/bubbles.ts");
const { heatHeights } = await import("../lib/hub/charts/heatmap.ts");
/** The hub page's own tiles of Dec 16, 2026, 16:14 UTC (tests/hub-bubble-size.test.mjs's fixture). */
const LIVE = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bubble-live-2026-12-16.json.gz", import.meta.url))).toString("utf8"))
  .reads.find((r) => r.at === "16:14")
  .cases.map((c) => ({
    kind: c.kind,
    win: c.win,
    tiles: c.tiles.map(([key, size, change, text]) => ({ key, label: key, size, change, ...(text ? { text } : {}) })),
    must: c.must || [],
  }));

/**
 * BubbleField's path at a plot width (the tier, the set, the size rule, the items it hands the engine), then the engine
 * on a plot of that width and the tier's height at a screen's DPR, run for a second at 60 Hz.
 */
function mergedField(c, W, dpr) {
  const tier = bubbleTier(W);
  const ad = c.kind === "mkt";
  const adArea = ad ? Math.PI * tier.adR ** 2 : 0;
  const set = bubbleSet(c.tiles, tier.n, c.must);
  const rule = sizeRule(set.map((t) => (t.text ? 0 : shownMove(t.change))), tier, W, tier.h, adArea);
  const items = set.map((t) => ({ key: t.key, label: t.label, change: t.change, text: t.text, weight: t.text ? 0 : ruleWeight(t.change, rule), step: 3, logo: false, src: null, letter: "" }));
  const k = solveScale(items.map((i) => i.weight), tier, W, tier.h, adArea);
  const want = new Map(items.map((i) => [i.key, bubbleRadius(i.weight, k, tier)]));
  install({ dpr });
  const plot = new FakeEl("plot", { w: W, h: tier.h });
  const canvas = new FakeEl("canvas", { w: W, h: tier.h });
  canvas.getContext = () => ctx2d;
  const link = ad ? new FakeEl("ad", { w: 2 * tier.adR, h: 2 * tier.adR }) : null;
  plot.children = [canvas, ...(link ? [link] : [])];
  const e = createBubbleEngine({ kind: c.kind, plot, canvas, ad: link, onTip: noop, onActivate: noop });
  e.setReduced(false);
  e.setSize(W, tier.h);
  e.setItems(items, STEPS, `${c.kind}|${c.win}|${rule.p}|${rule.floor}`);
  const packed = plot.bubbleStats(true).at;
  observers[0].fire(true);
  advance(1000);
  return { tier, set, rule, want, adArea, e, plot, canvas, packed, stats: plot.bubbleStats(true) };
}

test("merged: the desktop field holds 100 bodies at the taller height, sized by the size rule, on a canvas at the screen's DPR", () => {
  for (const c of LIVE) {
    for (const [W, dpr, H] of [
      [1518, 2, 640],
      [1038, 1.5, 560],
      [1174, 1.25, 587],
    ]) {
      const f = mergedField(c, W, dpr);
      const id = `${c.kind} ${c.win} at ${W}, DPR ${dpr}`;
      assert.equal(f.tier.n, 100, id);
      assert.equal(f.set.length, 100, `${id}: 100 in the set`);
      assert.equal(f.stats.bodies, f.set.length + (c.kind === "mkt" ? 1 : 0), `${id}: 100 bodies (and the ad)`);
      assert.equal(f.stats.W, W);
      assert.equal(f.stats.H, H, `${id}: the taller desktop field`);
      assert.ok(H > heatHeights(W).tiles, id);
      // hub-smooth's resolution: the governor's best tier, the screen's own DPR, a canvas of whole device pixels
      assert.equal(f.stats.tier, 0, id);
      assert.equal(f.stats.dpr, dpr, id);
      assert.equal(f.canvas.width, Math.round(W * dpr), id);
      assert.equal(f.canvas.height, Math.round(H * dpr), id);
      // hub-bsize's size rule: each body at the radius its rule weight gives, the field filled to the tier's share
      let area = f.adArea;
      for (const b of f.stats.at) {
        if (b.ad) {
          assert.equal(b.r, f.tier.adR, `${id}: the ad`);
          continue;
        }
        assert.ok(Math.abs(b.r - f.want.get(b.key)) < 1e-6, `${id}: ${b.key} r ${b.r} for ${f.want.get(b.key)}`);
        area += Math.PI * b.r * b.r;
      }
      assert.ok(area / (W * H) >= f.tier.fill * 0.999, `${id}: fill ${(area / (W * H)).toFixed(3)}`);
      // the first packing has no overlap (seedPack keeps a 2 px gap); nothing ever leaves the walls; a second of drift
      // at 60 Hz (two equal steps of 1/120 s a frame, the physics hub-bsize measured) keeps any overlap under 2 px
      // (hub-bsize's HUB-NOTES: neighbours drifting into each other, at most 1.9 px)
      assert.ok(worstOverlap(f.packed) <= 0, `${id}: first packing overlap ${worstOverlap(f.packed).toFixed(2)} px`);
      for (const b of f.stats.at) assert.ok(b.x >= b.r - 1e-6 && b.x <= W - b.r + 1e-6 && b.y >= b.r - 1e-6 && b.y <= H - b.r + 1e-6, `${id}: ${b.key} inside`);
      assert.ok(worstOverlap(f.stats.at) < 2, `${id}: overlap ${worstOverlap(f.stats.at).toFixed(2)} px`);
      f.e.destroy();
    }
  }
});

test("merged: a 440 px phone at DPR 3 keeps 30 bodies at the tiles' height on a DPR 3 canvas; the tablet 45", () => {
  for (const c of LIVE.filter((x) => x.win === "1d" || x.win === "vol")) {
    for (const [W, dpr, n] of [
      [374, 3, 30],
      [760, 2, 45],
    ]) {
      const f = mergedField(c, W, dpr);
      const id = `${c.kind} ${c.win} at ${W}`;
      assert.equal(f.stats.bodies, n + (c.kind === "mkt" ? 1 : 0), id);
      assert.equal(f.stats.H, heatHeights(W).tiles, id);
      assert.equal(f.stats.dpr, dpr, id);
      assert.equal(f.canvas.width, Math.round(W * dpr), id);
      f.e.destroy();
    }
  }
});
