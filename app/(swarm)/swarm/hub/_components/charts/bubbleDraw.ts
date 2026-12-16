// The Bubbles view's engine (charts/BubbleField.tsx creates one per mounted field, in an effect): one canvas, one
// requestAnimationFrame loop that runs the pure physics (lib/hub/charts/bubbles.ts step, fixed 1/120 s steps) and
// draws each bubble from its own pre-rendered sprite, and the pointer handling (hover, tap, drag and fling with mouse,
// pen and touch). React never re-renders per frame: the loop writes the canvas and the ad's transform directly, and
// tells the field only when a tooltip should show or go, or a bubble was activated.
// The loop stops while the field is off screen (IntersectionObserver), while the tab is hidden, while the table view
// hides the figure (display: none reads as not intersecting), and with reduced motion once the field is still.
// Touch: the field is touch-action pan-y pinch-zoom, so a swipe that starts up or down scrolls the page (the browser
// takes it and sends pointercancel) and one that starts sideways drags the bubble; a 500 ms hold that stays within 4 px
// (the platforms' long press) grabs a bubble for a drag in any direction (a non-passive touchmove listener cancels the
// scroll only while a bubble is held). A finger that rests on a bubble and then swipes scrolls the page (Dec 16, 2026
// review: a 220 ms hold took the scroll of a thumb resting before a swipe). The ad is never grabbed by a hold: a tap on
// it of any length is the link's own (its native click), a sideways drag moves it.
// Mouse: a press on a bubble drags it past 3 px (pointer capture from then on); a release outside the field, or a move
// that comes back with no button held, ends the gesture (the review's stuck drag).
import { BUBBLE_R_MIN, bubbleTier } from "@/lib/hub/charts/bubbleView";
import {
  H_STEP,
  bubbleLines,
  bubbleRadius,
  emptiestPoint,
  flingVelocity,
  glowOf,
  isSettled,
  keepScale,
  makeBody,
  pickBubble,
  repack,
  seedPack,
  solveScale,
  step,
  type Body,
  type BubbleLines,
  type BubbleMark,
  type World,
} from "@/lib/hub/charts/bubbles";
import type { HeatSteps } from "@/lib/hub/charts/heatmap";

/** One bubble's data, as the field hands it over (the same tile as the treemap's). */
export type BubbleItem = {
  key: string;
  label: string;
  name?: string;
  change: number | null;
  text?: string;
  /** moveWeight of the change (0 for a "new" subnet: the floor) */
  weight: number;
  /** the tiles' colour step, 0 to 6 */
  step: number;
  /**
   * a mark: the logo image (subnets: our own logo route; perps: our static file), else the monogram; false: text only
   * (a perp with no logo file)
   */
  logo: boolean;
  src: string | null;
  letter: string;
};

/** Where the tooltip goes: the bubble's centre and radius (model px), and what showed it. */
export type TipAt = { key: string; x: number; y: number; r: number; via: "pointer" | "touch" | "key" };

export type BubbleEngine = {
  setSize(W: number, H: number): void;
  setItems(items: BubbleItem[], steps: HeatSteps, scaleKey: string): void;
  setSelected(key: string | null): void;
  setReduced(on: boolean): void;
  /** The keyboard's bubble (held and ringed while active); null releases it. Returns where its tip goes. */
  focusKey(key: string | null): TipAt | null;
  /** Escape: lets go of the hovered, pinned and keyboard bubbles. */
  release(): void;
  /** Whether the last gesture that started on the ad dragged it (its click then must not open the link). */
  adDragged(): boolean;
  destroy(): void;
};

type ItemState = {
  item: BubbleItem;
  sprite: HTMLCanvasElement | null;
  spriteKey: string;
  spriteR: number;
  img: HTMLImageElement | null;
  imgState: "wait" | "on" | "none";
  /** the label lines at the radius they were fitted for (bubbleLines is not run per frame) */
  lines: BubbleLines | null;
  linesKey: string;
};

type Gesture = {
  id: number;
  type: string;
  x0: number;
  y0: number;
  body: Body | null;
  mode: "pending" | "drag" | "scroll" | "none";
  grabbed: boolean;
  /** the farthest the pointer went from where it pressed (CSS px) */
  moved: number;
  ox: number;
  oy: number;
  samples: { t: number; x: number; y: number }[];
  timer: number;
};

const PAD = 8;
/** A touch or pen press held this long (ms) within HOLD_SLOP px grabs a bubble: the platforms' long press. */
export const HOLD_MS = 500;
export const HOLD_SLOP = 4;
/** How far (CSS px) a press may move and still be a tap or a click; past it a mouse drags, a finger drags or scrolls. */
const SLOP = { mouse: 3, touch: 8 };
const slopOf = (type: string) => (type === "mouse" ? SLOP.mouse : SLOP.touch);
/** A click on the ad this soon (ms) after a drag of it ended is the drag's own, not a tap. */
const AD_DRAG_CLICK_MS = 600;
const TWO_PI = Math.PI * 2;

/** "#RRGGBB" (or "#RGB", or an rgb() string) as "r, g, b". */
function rgbOf(c: string): string {
  const s = c.trim();
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  const m6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(s);
  if (m6) return `${parseInt(m6[1], 16)}, ${parseInt(m6[2], 16)}, ${parseInt(m6[3], 16)}`;
  if (m3) return `${parseInt(m3[1] + m3[1], 16)}, ${parseInt(m3[2] + m3[2], 16)}, ${parseInt(m3[3] + m3[3], 16)}`;
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(s);
  return m ? `${m[1]}, ${m[2]}, ${m[3]}` : "238, 235, 228";
}

type Colors = { rim: string[]; core: string; label: string; tick: string; forced: boolean };

export function createBubbleEngine(o: {
  kind: "mkt" | "sn";
  plot: HTMLDivElement;
  canvas: HTMLCanvasElement;
  ad: HTMLAnchorElement | null;
  onTip: (t: TipAt | null) => void;
  onActivate: (key: string) => void;
}): BubbleEngine {
  const { plot, canvas, ad, kind } = o;
  const ctx = canvas.getContext("2d");
  const world: World = { W: 0, H: 0, t: 0, bodies: [], reduced: false };
  const items = new Map<string, ItemState>();
  const forcedMq = typeof window.matchMedia === "function" ? window.matchMedia("(forced-colors: active)") : null;
  let steps: HeatSteps = [0.03, 0.08];
  let scaleKey = "";
  let k: number | null = null;
  let dpr = 1;
  let cssW = 0;
  let selected: string | null = null;
  let hover: Body | null = null;
  let pin: Body | null = null;
  let keyBody: Body | null = null;
  let adHover = false;
  let adFocus = false;
  let tipOwner: "hover" | "pin" | "key" | null = null;
  let gesture: Gesture | null = null;
  let adDragEnd = -Infinity;
  /** what the ad link's style was last given (a write only when it changes) */
  let adTr = "";
  let adOp = "";
  let noHoverUntil = 0;
  let running = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let frameNo = 0;
  let inView = false;
  let dirty = true;
  // logos to start loading on the next draw (set by setItems)
  let loadsDue = true;
  let pending = false;
  let font = "sans-serif";
  let fontGen = 0;
  let builtEarly = false;
  let colorGen = 0;
  let colors: Colors = readColors();
  const stats = { frames: 0, draws: 0, steps: 0, workMs: 0, maxWorkMs: 0, builds: 0 };
  // for measuring and checking in a browser, only when the page opted in before the field mounted (a test harness sets
  // window.__swarmBubbleStats; nothing on the site does): the loop's counters, and with `true` each body's place,
  // radius, velocity and home in the field's model units (W by H), its mark and the lines last drawn (logo side, label)
  if ((window as { __swarmBubbleStats?: unknown }).__swarmBubbleStats === true) {
    Object.defineProperty(plot, "bubbleStats", {
      value: (all = false) => ({
        ...stats,
        bodies: world.bodies.length,
        running,
        W: world.W,
        H: world.H,
        ...(all
          ? {
              at: world.bodies.map((b) => {
                const st = items.get(b.key);
                const ln = st ? st.lines : null;
                return {
                  key: b.key, x: b.x, y: b.y, r: b.r, vx: b.vx, vy: b.vy, hx: b.hx, hy: b.hy, hold: b.hold, ad: !!b.ad,
                  mark: st ? markOf(st) : null, logo: ln ? ln.logo : 0, label: ln ? ln.label : "", change: ln ? ln.change : "",
                };
              }),
            }
          : {}),
      }),
      configurable: true,
    });
  }

  function readColors(): Colors {
    const cs = getComputedStyle(plot);
    font = cs.fontFamily || font;
    const forced = !!(forcedMq && forcedMq.matches);
    if (forced) {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;color:CanvasText;background:Canvas";
      plot.appendChild(probe);
      const ps = getComputedStyle(probe);
      const ink = ps.color;
      const bg = ps.backgroundColor;
      probe.remove();
      return { rim: Array.from({ length: 7 }, () => ink), core: bg, label: ink, tick: ink, forced };
    }
    const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    return {
      rim: Array.from({ length: 7 }, (_, i) => v(`--bb-s${i}`, "#68686D")),
      core: v("--bb-core", "#0B0B0D"),
      label: v("--viz-label", "#EEEBE4"),
      tick: v("--viz-tick", "#8E8A80"),
      forced,
    };
  }

  // ---------- holds and tips

  const dragged = () => (gesture && gesture.mode === "drag" ? gesture.body : null);
  const adBody = () => world.bodies.find((b) => b.ad) || null;

  function applyHolds() {
    const d = dragged();
    for (const b of world.bodies) {
      b.hold = b === d ? 2 : b === hover || b === pin || b === keyBody || (b.ad && (adHover || adFocus)) ? 1 : 0;
    }
    dirty = true;
    kick();
  }

  const tipAt = (b: Body, via: TipAt["via"]): TipAt => ({ key: b.key, x: b.x, y: b.y, r: b.r, via });

  function setTip(owner: typeof tipOwner, b: Body | null) {
    if (owner && b) {
      tipOwner = owner;
      o.onTip(tipAt(b, owner === "pin" ? "touch" : owner === "key" ? "key" : "pointer"));
    } else if (tipOwner) {
      tipOwner = null;
      o.onTip(null);
    }
  }

  function onDocDown(e: PointerEvent) {
    if (pin && !plot.contains(e.target as Node)) unpin();
  }
  function unpin() {
    if (!pin) return;
    pin = null;
    document.removeEventListener("pointerdown", onDocDown);
    if (tipOwner === "pin") setTip(null, null);
    applyHolds();
  }
  function pinTo(b: Body) {
    if (!pin) document.addEventListener("pointerdown", onDocDown);
    pin = b;
    hover = null;
    keyBody = null;
    setTip("pin", b);
    applyHolds();
  }

  // ---------- pointer

  function toModel(e: PointerEvent): { x: number; y: number } {
    const r = canvas.getBoundingClientRect();
    const s = r.width > 0 ? world.W / r.width : 1;
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * (r.height > 0 ? world.H / r.height : 1) };
  }
  const onAd = (e: Event) => !!(ad && e.target instanceof Element && e.target.closest(".bb-ad"));

  function hoverAt(e: PointerEvent) {
    if (e.timeStamp < noHoverUntil) return;
    const isAd = onAd(e);
    const p = toModel(e);
    const b = isAd ? null : pickBubble(world, p.x, p.y);
    if (b === hover && isAd === adHover) return;
    adHover = isAd;
    hover = b;
    if (b) {
      if (pin && pin !== b) unpin();
      keyBody = null;
      setTip("hover", b);
    } else if (tipOwner === "hover") setTip(null, null);
    applyHolds();
  }

  function startDrag(g: Gesture) {
    if (!g.body) return;
    g.mode = "drag";
    window.clearTimeout(g.timer);
    // a mouse has no capture of its own: the field takes it, so the drag follows the pointer anywhere and its release
    // comes here; a finger or a pen is captured by what it pressed already (inside the field)
    if (g.type === "mouse") {
      try {
        plot.setPointerCapture(g.id);
      } catch {
        // the pointer is gone: the drag ends with its next event
      }
    }
    hover = null;
    keyBody = null;
    if (pin) unpin();
    if (tipOwner) setTip(null, null);
    plot.classList.add("is-drag");
    applyHolds();
  }

  function endDrag(g: Gesture, fling: { vx: number; vy: number }) {
    const b = g.body;
    endGesture();
    plot.classList.remove("is-drag");
    if (b) {
      b.hold = 0;
      b.fx = world.reduced ? 0 : fling.vx;
      b.fy = world.reduced ? 0 : fling.vy;
      b.vx = b.fx;
      b.vy = b.fy;
      // only a drag that moved the ad keeps its click from opening it (a press that never moved is a tap)
      if (b.ad && g.moved > slopOf(g.type)) adDragEnd = performance.now();
    }
    applyHolds();
  }

  /** The gesture is over: its hold timer and its window listener go with it. */
  function endGesture() {
    if (gesture) window.clearTimeout(gesture.timer);
    gesture = null;
    window.removeEventListener("pointerup", onWinUp, true);
  }

  // a mouse released outside the field (no capture before a drag starts): a drag ends there, anything else is dropped
  function onWinUp(e: PointerEvent) {
    const g = gesture;
    if (!g || g.id !== e.pointerId || plot.contains(e.target as Node)) return;
    if (g.mode === "drag") onUp(e);
    else cancel();
  }

  function onDown(e: PointerEvent) {
    if (gesture) {
      // a second finger (a pinch starting): the drag lets go where it is; the same pointer again (its release was
      // never seen): the old gesture is dropped and this press starts afresh
      const other = gesture.id !== e.pointerId;
      cancel();
      if (other) return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = toModel(e);
    const isAd = onAd(e);
    const body = isAd ? adBody() : pickBubble(world, p.x, p.y);
    adDragEnd = -Infinity;
    const g: Gesture = { id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, body, mode: "pending", grabbed: false, moved: 0, ox: body ? p.x - body.x : 0, oy: body ? p.y - body.y : 0, samples: [{ t: e.timeStamp, x: p.x, y: p.y }], timer: 0 };
    gesture = g;
    window.addEventListener("pointerup", onWinUp, true);
    // a long press grabs a bubble (never the ad: a press on it is its link's)
    if (body && !body.ad && e.pointerType !== "mouse") {
      g.timer = window.setTimeout(() => {
        if (gesture !== g || g.mode !== "pending" || g.moved > HOLD_SLOP) return;
        g.grabbed = true;
        startDrag(g);
      }, HOLD_MS);
    }
    kick();
  }

  function onMove(e: PointerEvent) {
    const g = gesture;
    if (g && g.type === "mouse" && g.id === e.pointerId && !(e.buttons & 1)) {
      // the button was let go where the field never heard it: the gesture is over, this is a hover again
      cancel();
    }
    if (!gesture) {
      if (e.pointerType === "mouse") hoverAt(e);
      return;
    }
    if (!g || g.id !== e.pointerId) return;
    const p = toModel(e);
    g.samples.push({ t: e.timeStamp, x: p.x, y: p.y });
    if (g.samples.length > 24) g.samples.splice(0, g.samples.length - 24);
    const dist = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
    if (dist > g.moved) g.moved = dist;
    if (g.mode === "pending") {
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      // a finger that moves is not holding still: no long press
      if (g.moved > HOLD_SLOP) window.clearTimeout(g.timer);
      if (dist <= slopOf(g.type)) return;
      window.clearTimeout(g.timer);
      if (!g.body) {
        g.mode = "none";
        return;
      }
      // touch and pen: a move that starts up or down is the page scrolling (the browser sends pointercancel)
      if (g.type !== "mouse" && Math.abs(dy) > Math.abs(dx)) {
        g.mode = "scroll";
        return;
      }
      startDrag(g);
    }
    if (g.mode === "drag" && g.body) {
      g.body.tx = p.x - g.ox;
      g.body.ty = p.y - g.oy;
      kick();
    }
  }

  function onUp(e: PointerEvent) {
    const g = gesture;
    if (!g || g.id !== e.pointerId) return;
    window.clearTimeout(g.timer);
    const dist = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
    if (dist > g.moved) g.moved = dist;
    const still = g.moved <= slopOf(g.type);
    if (g.mode === "drag" && !(g.grabbed && still)) {
      if (g.type === "mouse") noHoverUntil = e.timeStamp + 350;
      endDrag(g, flingVelocity(g.samples, e.timeStamp));
      return;
    }
    if (g.mode === "drag") endDrag(g, { vx: 0, vy: 0 });
    endGesture();
    // a tap or a click: a press that stayed within the slop (a long press that never moved counts); a swipe never
    // (a pen stroke, or a touch the browser did not cancel, ends here too)
    const b = g.body;
    if (still) {
      if (b && !b.ad) {
        if (g.type !== "mouse") pinTo(b);
        o.onActivate(b.key);
      } else if (!b && g.type !== "mouse") unpin();
    }
    applyHolds();
  }

  function cancel() {
    const g = gesture;
    if (!g) return;
    if (g.mode === "drag") endDrag(g, { vx: 0, vy: 0 });
    endGesture();
    applyHolds();
  }

  function onCancel(e: PointerEvent) {
    if (gesture && gesture.id === e.pointerId) cancel();
  }
  function onLeave(e: PointerEvent) {
    if (e.pointerType !== "mouse" || gesture) return;
    if (!hover && !adHover) return;
    hover = null;
    adHover = false;
    if (tipOwner === "hover") setTip(null, null);
    applyHolds();
  }
  function onTouchMove(e: TouchEvent) {
    // only while a bubble is held or dragged; never once the page has started to scroll (not cancelable then)
    if (gesture && gesture.mode === "drag" && e.cancelable) e.preventDefault();
  }
  function onContext(e: Event) {
    // no menu over a bubble being pressed or dragged; the ad keeps its link's own (a long press on a link)
    if (gesture && !(gesture.body && gesture.body.ad)) e.preventDefault();
  }
  function onLost(e: PointerEvent) {
    // the capture went (the field left the page under the pointer): the drag lets go where it is
    if (gesture && gesture.id === e.pointerId && gesture.mode === "drag" && gesture.type === "mouse") cancel();
  }
  function onAdFocus() {
    adFocus = true;
    applyHolds();
  }
  function onAdBlur() {
    adFocus = false;
    applyHolds();
  }

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onCancel);
  plot.addEventListener("pointerleave", onLeave);
  plot.addEventListener("lostpointercapture", onLost);
  plot.addEventListener("touchmove", onTouchMove, { passive: false });
  plot.addEventListener("contextmenu", onContext);
  if (ad) {
    ad.addEventListener("focus", onAdFocus);
    ad.addEventListener("blur", onAdBlur);
  }

  // ---------- pausing

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            const e = entries[entries.length - 1];
            inView = !!e && e.isIntersecting;
            if (inView) kick();
            else {
              if (pin) unpin();
              if (tipOwner === "hover") {
                hover = null;
                setTip(null, null);
              }
              stop();
            }
          },
          { rootMargin: "64px 0px" },
        )
      : null;
  if (io) io.observe(plot);
  else inView = true;
  const onVis = () => (document.hidden ? stop() : kick());
  document.addEventListener("visibilitychange", onVis);
  let scrollQuiet = 0;
  const onScroll = () => {
    scrollQuiet = performance.now() + 150;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  const onForced = () => {
    colors = readColors();
    colorGen++;
    dirty = true;
    kick();
  };
  if (forcedMq) forcedMq.addEventListener("change", onForced);
  let fontsAlive = true;
  if (document.fonts && document.fonts.status !== "loaded") {
    document.fonts.ready.then(() => {
      if (!fontsAlive || !builtEarly) return;
      font = getComputedStyle(plot).fontFamily || font;
      fontGen++;
      dirty = true;
      kick();
    });
  }

  function canRun() {
    return inView && !document.hidden && world.W > 0 && world.bodies.length > 0;
  }
  function kick() {
    if (running || !canRun()) return;
    running = true;
    last = 0;
    acc = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    running = false;
    last = 0;
  }

  // ---------- drawing

  function spriteKeyOf(s: ItemState, lines: BubbleLines, r: number) {
    const it = s.item;
    return `${it.step}|${lines.label}|${lines.change}|${lines.name}|${lines.logo ? s.imgState : "-"}|${r}|${colorGen}|${fontGen}|${dpr}`;
  }

  /** What the bubble's mark is now (bubbleLines' layouts): none, the monogram, the image, or the image loading. */
  function markOf(s: ItemState): BubbleMark {
    if (!s.item.logo) return "none";
    if (!s.item.src || s.imgState === "none") return "mono";
    return s.imgState === "on" ? "img" : "wait";
  }

  function loadLogo(s: ItemState) {
    if (s.img || !s.item.src) {
      if (!s.item.src) s.imgState = "none";
      return;
    }
    const img = new Image();
    img.decoding = "async";
    s.img = img;
    s.imgState = "wait";
    const settle = (on: boolean) => {
      if (s.img !== img) return; // a newer version took its place
      s.imgState = on ? "on" : "none";
      dirty = true;
      kick();
    };
    img.onload = () => {
      // decoded off the frame before it is first drawn (Dec 16, 2026: a cold phone's first draw decoded the logos in a
      // 25 ms frame); a decode that fails still draws what loaded
      const ok = () => settle(img.naturalWidth > 1);
      if (typeof img.decode === "function") img.decode().then(ok, ok);
      else ok();
    };
    img.onerror = () => settle(false);
    img.src = s.item.src;
  }

  function buildSprite(s: ItemState, r: number, lines: BubbleLines, key: string) {
    const side = Math.max(2, Math.ceil(2 * (r + PAD) * dpr));
    const c = s.sprite || document.createElement("canvas");
    if (c.width !== side || c.height !== side) {
      c.width = side;
      c.height = side;
    }
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, side, side);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = r + PAD;
    const rim = colors.rim[Math.max(0, Math.min(6, s.item.step))];
    const rgb = rgbOf(rim);
    const gl = glowOf(s.item.step);
    // the core, then the inner glow: dark inside, rising sharply at the rim (the reference's look)
    g.beginPath();
    g.arc(cx, cx, r, 0, TWO_PI);
    g.fillStyle = colors.core;
    g.fill();
    if (!colors.forced) {
      const ig = g.createRadialGradient(cx, cx, 0, cx, cx, r);
      for (const [at, a] of [[0, 0], [0.55, 0.04], [0.78, 0.12], [0.88, 0.3], [0.95, 0.58], [1, 0.85]] as const) ig.addColorStop(at, `rgba(${rgb}, ${a * gl})`);
      g.fillStyle = ig;
      g.fill();
      // a soft outer glow, faint
      const og = g.createRadialGradient(cx, cx, r, cx, cx, r + PAD);
      og.addColorStop(0, `rgba(${rgb}, ${0.35 * gl})`);
      og.addColorStop(1, `rgba(${rgb}, 0)`);
      g.beginPath();
      g.arc(cx, cx, r + PAD, 0, TWO_PI);
      g.arc(cx, cx, r, 0, TWO_PI, true);
      g.fillStyle = og;
      g.fill();
    }
    g.beginPath();
    g.arc(cx, cx, Math.max(0.5, r - 0.75), 0, TWO_PI);
    g.lineWidth = 1.5;
    g.strokeStyle = rim;
    g.stroke();
    // the logo (subnets): our own route's image on a light disc, else the monogram
    if (lines.logo) {
      const L = lines.logo;
      const lx = cx - L / 2;
      const ly = cx + lines.y.logo;
      if (s.imgState === "on" && s.img) {
        // the image is 96 px with its backing baked in (transparent on the light disc, or flattened on the dark one);
        // drawn at the sprite's device pixels with the best resampling, clipped to the disc, then the hub's 1 px ring
        g.save();
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2, 0, TWO_PI);
        g.fillStyle = "#EEEBE4";
        g.fill();
        g.clip();
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(s.img, lx, ly, L, L);
        g.restore();
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2 + 0.5, 0, TWO_PI);
        g.lineWidth = 1;
        g.strokeStyle = colors.forced ? colors.label : "rgba(238, 235, 228, 0.55)";
        g.stroke();
      } else if (s.imgState === "wait") {
        // its slot while the image loads: the monogram's faint disc, no letter
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2, 0, TWO_PI);
        g.fillStyle = colors.forced ? colors.core : "rgba(238, 235, 228, 0.08)";
        g.fill();
      } else if (s.imgState === "none") {
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2, 0, TWO_PI);
        g.fillStyle = colors.forced ? colors.core : "rgba(238, 235, 228, 0.14)";
        g.fill();
        if (s.item.letter) {
          g.fillStyle = colors.label;
          g.font = `700 ${Math.max(8, Math.round(L * 0.48))}px ${font}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(s.item.letter, cx, ly + L / 2 + 0.5);
        }
      }
    }
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    if (lines.label) {
      g.fillStyle = colors.label;
      g.font = `700 ${lines.f}px ${font}`;
      g.fillText(lines.label, cx, cx + lines.y.label + lines.f * 0.8);
    }
    if (lines.name) {
      g.fillStyle = colors.tick;
      g.font = `500 ${lines.fn}px ${font}`;
      g.fillText(lines.name, cx, cx + lines.y.name + lines.fn * 0.8);
    }
    if (lines.change) {
      g.fillStyle = colors.label;
      g.font = `600 ${lines.fc}px ${font}`;
      g.fillText(lines.change, cx, cx + lines.y.change + lines.fc * 0.8);
    }
    s.sprite = c;
    s.spriteKey = key;
    s.spriteR = r;
    stats.builds++;
    if (document.fonts && document.fonts.status !== "loaded") builtEarly = true;
  }

  function draw(budgetEnd: number) {
    if (!ctx) return;
    dirty = false;
    pending = false;
    stats.draws++;
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(((cssW * world.H) / Math.max(1, world.W)) * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    // the bubbles in device pixels (model px times s); a sprite at its own size is copied to a whole pixel, the cheap
    // copy (no resampling), unless its radius is still easing or the canvas is not at the sprites' ratio
    const s = pw / Math.max(1, world.W);
    const atRatio = Math.abs(s / dpr - 1) < 0.02;
    const d = dragged();
    const focus = !d && (hover || pin || keyBody) ? (hover || pin || keyBody) : null;
    const order = world.bodies.filter((b) => !b.ad).sort((a, b) => a.r - b.r || (a.key < b.key ? -1 : 1));
    // every bubble with a logo loads it, whatever its size (a small one shows it alone), the largest first: on a slow
    // network the big bubbles' logos come before the small ones'
    if (loadsDue) {
      loadsDue = false;
      for (const b of order.slice().sort((p, q) => q.rT - p.rT)) {
        const st = items.get(b.key);
        if (st && st.item.logo && st.item.src && !st.img && st.imgState !== "none") loadLogo(st);
      }
    }
    let built = 0;
    for (const b of order) {
      const st = items.get(b.key);
      if (!st) continue;
      const r = Math.max(BUBBLE_R_MIN / 2, Math.round(b.rT));
      const it = st.item;
      // its mark picks the layout (a loading logo holds the image's layout, its slot empty)
      const mark = markOf(st);
      const lk = `${mark}|${r}|${it.label}|${it.change}|${it.text ?? ""}|${it.name ?? ""}|${steps[0]}|${steps[1]}`;
      if (!st.lines || st.linesKey !== lk) {
        st.lines = bubbleLines(it, r, steps, mark);
        st.linesKey = lk;
      }
      const lines = st.lines;
      const key = spriteKeyOf(st, lines, r);
      // at most the frame's budget of new sprites (at least one, so the field always fills in): the first view's 60
      // are built over a few frames, never in one long one
      if (st.spriteKey !== key) {
        if (built === 0 || performance.now() < budgetEnd) {
          buildSprite(st, r, lines, key);
          built++;
        } else pending = true;
      }
      if (b.r <= 0.5 || b.a <= 0.003) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, b.a * (focus && b !== focus ? 0.55 : 1)));
      if (!st.sprite) {
        // not built yet: its core and rim until it is (a frame or two)
        ctx.beginPath();
        ctx.arc(b.x * s, b.y * s, Math.max(0.5, b.r - 0.75) * s, 0, TWO_PI);
        ctx.fillStyle = colors.core;
        ctx.fill();
        ctx.lineWidth = 1.5 * s;
        ctx.strokeStyle = colors.rim[Math.max(0, Math.min(6, it.step))];
        ctx.stroke();
        continue;
      }
      if (atRatio && Math.abs(b.r - st.spriteR) < 0.6) {
        const c = (st.spriteR + PAD) * dpr;
        ctx.drawImage(st.sprite, Math.round(b.x * s - c), Math.round(b.y * s - c));
      } else {
        const q = b.r / st.spriteR;
        const half = (st.spriteR + PAD) * q * s;
        ctx.drawImage(st.sprite, b.x * s - half, b.y * s - half, 2 * half, 2 * half);
      }
    }
    // rings: the hovered, pinned, keyboard, dragged and open (selected) bubbles
    ctx.globalAlpha = 1;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.strokeStyle = colors.label;
    ctx.lineWidth = 2;
    for (const b of order) {
      if (b !== hover && b !== pin && b !== keyBody && b !== d && b.key !== selected) continue;
      const grow = d === b && gesture && gesture.grabbed ? 1.04 : 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, (b.r + 2) * grow, 0, TWO_PI);
      ctx.stroke();
    }
    const a = adBody();
    if (ad && a) {
      // the link moves in whole canvas pixels, as the bubbles' copies do, and is written only when that changes: every
      // write of its transform costs the whole page a layerize, about 10 ms on a phone (Dec 16, 2026 review: half the
      // field's main-thread time at 4x CPU went there)
      const sc = cssW / Math.max(1, world.W);
      const px = (v: number) => (Math.round(v * sc * dpr) / dpr).toFixed(2);
      const tr = `translate3d(${px(a.x - a.r)}px, ${px(a.y - a.r)}px, 0)`;
      if (tr !== adTr) {
        adTr = tr;
        ad.style.transform = tr;
      }
      const op = String(Math.round(a.a * 1000) / 1000);
      if (op !== adOp) {
        adOp = op;
        ad.style.opacity = op;
      }
    }
  }

  function frame(ts: number) {
    raf = 0;
    if (!canRun()) {
      running = false;
      return;
    }
    const t0 = performance.now();
    const dt = last ? Math.min(1 / 15, (ts - last) / 1000) : 1 / 60;
    last = ts;
    acc += dt;
    let n = 0;
    while (acc >= H_STEP && n < 8) {
      step(world);
      acc -= H_STEP;
      n++;
    }
    if (n === 8) acc = 0;
    stats.steps += n;
    stats.frames++;
    frameNo++;
    let fast = false;
    let easing = false;
    for (const b of world.bodies) {
      if (b.hold || Math.hypot(b.vx, b.vy) > 20) fast = true;
      if (Math.abs(b.r - b.rT) > 0.3 || Math.abs(b.a - b.aT) > 0.01) easing = true;
    }
    // a calm drift (3 to 5 px a second) draws every third frame, about 20 a second, each a quarter pixel on: smooth, and
    // a third of the canvas work; the physics still runs the whole time. While the page scrolls (and 150 ms after) no
    // drawing at all unless a bubble is on the pointer: the scroll gets the main thread (Dec 16, 2026 review: on a
    // throttled phone the bubbles cost the page's scroll frames)
    const scrolling = !gesture && t0 < scrollQuiet;
    if (!scrolling && (fast || easing || dirty || pending || frameNo % 3 === 0)) draw(t0 + 6);
    const work = performance.now() - t0;
    stats.workMs += work;
    if (work > stats.maxWorkMs) stats.maxWorkMs = work;
    if (world.reduced && !gesture && !dirty && !pending && isSettled(world)) {
      for (const b of world.bodies) {
        b.vx = 0;
        b.vy = 0;
      }
      draw(t0 + 6);
      running = false;
      last = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  // ---------- data

  function tierNow() {
    return bubbleTier(world.W);
  }

  function solve(list: BubbleItem[]) {
    const tier = tierNow();
    const adArea = ad ? Math.PI * tier.adR * tier.adR : 0;
    k = solveScale(
      list.map((i) => i.weight),
      tier,
      world.W,
      world.H,
      adArea,
    );
  }

  function radii(list: BubbleItem[]) {
    const tier = tierNow();
    return list.map((i) => bubbleRadius(i.weight, k ?? 0, tier));
  }

  function measure() {
    const r = plot.getBoundingClientRect();
    cssW = r.width || world.W;
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  }

  function setSize(W: number, H: number) {
    measure();
    if (W === world.W && H === world.H) {
      dirty = true;
      kick();
      return;
    }
    const oldW = world.W;
    const oldH = world.H;
    world.W = W;
    world.H = H;
    if (oldW > 0 && world.bodies.length) {
      for (const b of world.bodies) {
        b.x = (b.x * W) / oldW;
        b.y = (b.y * H) / oldH;
        b.hx = (b.hx * W) / oldW;
        b.hy = (b.hy * H) / oldH;
        b.tx = b.x;
        b.ty = b.y;
      }
      const list = [...items.values()].map((s) => s.item).filter((it) => world.bodies.some((b) => b.key === it.key && b.aT > 0));
      solve(list);
      const rs = radii(list);
      list.forEach((it, i) => {
        const b = world.bodies.find((x) => x.key === it.key);
        if (b) b.rT = rs[i];
      });
      const a = adBody();
      if (a) a.rT = tierNow().adR;
      if (world.reduced) for (const b of world.bodies) b.r = b.rT;
      repack(world);
    }
    dirty = true;
    kick();
  }

  function setItems(list: BubbleItem[], st: HeatSteps, sk: string) {
    steps = st;
    if (!world.W) return;
    const keys = new Set(list.map((i) => i.key));
    const cur = world.bodies.filter((b) => !b.ad && b.aT > 0);
    const same = cur.length === list.length && cur.every((b) => keys.has(b.key));
    for (const it of list) {
      const s = items.get(it.key);
      if (s) {
        // a new logo (its version changed): load it afresh
        if (s.item.src !== it.src) {
          if (s.img) {
            s.img.onload = null;
            s.img.onerror = null;
          }
          s.img = null;
          s.imgState = it.src ? "wait" : "none";
        }
        s.item = it;
      } else items.set(it.key, { item: it, sprite: null, spriteKey: "", spriteR: 0, img: null, imgState: it.src ? "wait" : "none", lines: null, linesKey: "" });
    }
    loadsDue = true;
    const tier = tierNow();
    // a live price keeps the scale while the newly solved one is close (keepScale), so the field does not breathe
    const held = k;
    solve(list);
    const scaled = held === null || sk !== scaleKey || !same || !keepScale(held, k as number, list.map((i) => i.weight), tier);
    if (!scaled) k = held;
    scaleKey = sk;
    const rs = radii(list);
    if (!world.bodies.length) {
      // the first field: packed at its final sizes, fading in (at once with reduced motion)
      const ks = list.map((i) => i.key);
      const all = [...rs];
      if (ad) {
        ks.push("ad");
        all.push(tier.adR);
      }
      // shown at once (no fade from black: the tiles were there the frame before)
      const pos = seedPack(all, ks, world.W, world.H, kind);
      world.bodies = pos.map((p, i) => makeBody(ks[i], p.x, p.y, all[i], ks[i] === "ad"));
      applyHolds();
      draw(performance.now() + 6);
      return;
    } else {
      list.forEach((it, i) => {
        const b = world.bodies.find((x) => x.key === it.key);
        if (b) {
          b.rT = rs[i];
          b.aT = 1;
          if (world.reduced) b.r = b.rT;
          return;
        }
        const p = emptiestPoint(world, rs[i]);
        const nb = makeBody(it.key, p.x, p.y, world.reduced ? rs[i] : rs[i] * 0.5);
        nb.rT = rs[i];
        nb.a = world.reduced ? 1 : 0;
        world.bodies.push(nb);
      });
      for (const b of world.bodies) {
        if (b.ad || keys.has(b.key)) continue;
        b.aT = 0;
        b.rT = 0;
        if (world.reduced) b.a = 0;
        if (b === hover) hover = null;
        if (b === pin) unpin();
        if (b === keyBody) keyBody = null;
      }
      for (const key of [...items.keys()]) if (!keys.has(key) && !world.bodies.some((b) => b.key === key)) items.delete(key);
      if (ad && !adBody()) {
        const p = emptiestPoint(world, tier.adR);
        const nb = makeBody("ad", p.x, p.y, tier.adR, true);
        nb.a = world.reduced ? 1 : 0;
        world.bodies.push(nb);
      }
      // a new set or scale: new homes for everyone, packed from where they are (a live price alone keeps them)
      if (scaled) repack(world);
    }
    applyHolds();
  }

  return {
    setSize,
    setItems,
    setSelected(key) {
      selected = key;
      dirty = true;
      kick();
    },
    setReduced(on) {
      world.reduced = on;
      if (on) for (const b of world.bodies) {
        b.vx = 0;
        b.vy = 0;
        b.fx = 0;
        b.fy = 0;
      }
      dirty = true;
      kick();
    },
    focusKey(key) {
      const b = key === null ? null : world.bodies.find((x) => x.key === key && !x.ad && x.aT > 0) || null;
      keyBody = b;
      if (b) {
        hover = null;
        if (pin) unpin();
        tipOwner = "key";
      } else if (tipOwner === "key") tipOwner = null;
      applyHolds();
      return b ? tipAt(b, "key") : null;
    },
    release() {
      hover = null;
      keyBody = null;
      if (pin) unpin();
      tipOwner = null;
      applyHolds();
    },
    adDragged: () => performance.now() - adDragEnd < AD_DRAG_CLICK_MS,
    destroy() {
      fontsAlive = false;
      stop();
      endGesture();
      if (io) io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerdown", onDocDown);
      if (forcedMq) forcedMq.removeEventListener("change", onForced);
      plot.removeEventListener("pointerdown", onDown);
      plot.removeEventListener("pointermove", onMove);
      plot.removeEventListener("pointerup", onUp);
      plot.removeEventListener("pointercancel", onCancel);
      plot.removeEventListener("pointerleave", onLeave);
      plot.removeEventListener("lostpointercapture", onLost);
      plot.removeEventListener("touchmove", onTouchMove);
      plot.removeEventListener("contextmenu", onContext);
      if (ad) {
        ad.removeEventListener("focus", onAdFocus);
        ad.removeEventListener("blur", onAdBlur);
      }
      for (const s of items.values()) {
        if (s.img) {
          s.img.onload = null;
          s.img.onerror = null;
        }
        if (s.sprite) {
          s.sprite.width = 0;
          s.sprite.height = 0;
        }
      }
      items.clear();
      world.bodies = [];
    },
  };
}
