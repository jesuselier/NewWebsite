// The Bubbles view's engine (charts/BubbleField.tsx creates one per mounted field, in an effect): one canvas, one
// requestAnimationFrame loop that runs the pure physics (lib/hub/charts/bubbles.ts step: each frame's time, snapped to
// whole display frames, in equal steps of at most 1/120 s, lib/hub/charts/bubbleGovernor.ts stepPlan) and draws each
// bubble from its own pre-rendered sprite, and the pointer handling (hover, tap, drag and fling with mouse, pen and
// touch). React never re-renders per frame: the loop writes the canvas directly, and tells the field only when a
// tooltip should show or go, or a bubble was activated.
// Smoothness on phones (Dec 16, 2026, Jesus on an iPhone 17 Pro Max: "The bubbles are quite laggy on mobile"): while
// anything moves every rAF frame draws (60 a second in Safari, 30 in Low Power Mode, 120 on ProMotion with Safari's
// flag off, where a calm drift draws every second frame), each bubble at its exact place (sub-pixel; a calm drift of 3
// to 5 px a second used to move in whole canvas pixels, 1.5 screen px about 7 times a second), on a canvas at the
// screen's own resolution (devicePixelRatio, at most 3; it was held at 2 and stretched 1.5 times on the phone). The page
// scrolling no longer stops the drawing (it froze the field for the whole scroll, then every bubble jumped); while the
// page scrolls, a field at a full tier below its best draws a calm drift at half rate, and one at a half-rate tier, or
// any field at 30 Hz (Low Power Mode), holds it still (no steps, no draws, no jump after). The quality governor
// (bubbleGovernor.ts) lowers the resolution, then a calm field's cadence (never under about 30 draws a second), only
// when this field's own cost on the device makes frames late, and comes back up when the better tier fits; a fast phone
// never leaves the top tier. A new field starts at the tier the last one ran at, better with time. The BTCC ad is drawn
// in the canvas with the bubbles (it glides with them), from its link's layout once the link has one, with BTCC's own
// logo (lib/hub/charts/bubbleAd.ts) from the file its resolution needs; its link stays, an empty circle over it, moved
// only when it is more than a few px off, and the ad is hit where it is drawn.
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
import { adLogo, adLogoFile, type AdLogo, type AdLogoFile } from "@/lib/hub/charts/bubbleAd";
import { BUBBLE_R_MIN, bubbleTier } from "@/lib/hub/charts/bubbleView";
import {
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
import { LATE_SHARE, drawEvery, frameInterval, govFrame, govQuiet, govStart, govTiers, learnedStart, pingCost, stepPlan, type GovState, type GovTier } from "@/lib/hub/charts/bubbleGovernor";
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
  /**
   * Whether the ad link's click that follows now must not open it: the last gesture that started on the ad dragged it,
   * or the press on the link was off the ad the canvas draws (the link may sit a few px off while the ad drifts).
   */
  adDragged(): boolean;
  destroy(): void;
};

type ItemState = {
  item: BubbleItem;
  sprite: HTMLCanvasElement | null;
  spriteKey: string;
  spriteR: number;
  /** the canvas resolution the sprite was built at (a governor change draws it scaled until it is built again) */
  spriteDpr: number;
  img: HTMLImageElement | null;
  /** the logo as it is drawn: the image on a small canvas of its own, seen to have pixels */
  art: CanvasImageSource | null;
  imgState: "wait" | "on" | "none";
  /** the label lines at the radius they were fitted for (bubbleLines is not run per frame) */
  lines: BubbleLines | null;
  linesKey: string;
  /** the sprite this bubble needs (its key and radius), worked out again only when what it is made of changes */
  wantKey: string;
  wantR: number;
  sigItem: BubbleItem | null;
  sigR: number;
  sigImg: string;
  sigGen: number;
  sigSteps: HeatSteps | null;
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
  /** the press landed on the ad's link (its own click follows a tap) */
  link: boolean;
};

/**
 * One line of the ad as its link lays it out (CSS px from the link's centre), for its sprite: the AD chip, BTCC's logo
 * (its box; its text and font the hidden name's, drawn in its place only until the image has decoded), the offer.
 */
type AdLine = { text: string; font: string; color: string; dx: number; dy: number; w: number; h: number; chip: boolean; logo: boolean; spacing: number; border: string; radius: number };
/** One of the logo's files as an image: loading, decoded, or failed. */
type AdImg = { file: AdLogoFile; img: HTMLImageElement; state: "wait" | "on" | "none" };

const PAD = 8;
/** A touch or pen press held this long (ms) within HOLD_SLOP px grabs a bubble: the platforms' long press. */
export const HOLD_MS = 500;
export const HOLD_SLOP = 4;
/** How far (CSS px) a press may move and still be a tap or a click; past it a mouse drags, a finger drags or scrolls. */
const SLOP = { mouse: 3, touch: 8 };
const slopOf = (type: string) => (type === "mouse" ? SLOP.mouse : SLOP.touch);
/** A click on the ad this soon (ms) after a drag of it ended is the drag's own, not a tap. */
const AD_DRAG_CLICK_MS = 600;
/**
 * The ad's link (an empty circle over the ad the canvas draws) is moved when the ad is more than this far (CSS px)
 * from it, and at rest exactly: about one write a second while it drifts, none during a drag (Dec 16, 2026 review: each
 * write of its transform cost the page a layerize, about 10 ms on a throttled phone).
 */
export const AD_LINK_SLOP = 4;
/** New sprites a frame may build (ms), at least one, the largest bubbles first; the rest draw as core and rim. */
const SPRITE_MS = 4;
/**
 * A field is calm (a half-rate tier may skip its frames) while every body is under this speed, px/s: at 30 draws a
 * second a step of at most 1.3 px (the drift is 3 to 5 px/s, a bubble on its way home up to about 30; a fling is
 * hundreds and always draws every frame).
 */
const CALM_SPEED = 40;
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

/** `top` at alpha `a` over the opaque `under` ("r, g, b" each), as an opaque rgb(): the ad's gradient on the field. */
function over(top: string, a: number, under: string): string {
  const t = top.split(",").map(Number);
  const u = under.split(",").map(Number);
  return `rgb(${t.map((v, i) => Math.round(v * a + (u[i] || 0) * (1 - a))).join(", ")})`;
}

type Colors = { rim: string[]; core: string; label: string; tick: string; field: string; ad: string; forced: boolean };

/**
 * The tier the last field ran at and when (performance.now ms), so the next one (the other heatmap, or this one
 * switched again) starts there, one tier better for each 30 s since (learnedStart); its own governor still recovers.
 */
let learnedTier = 0;
let learnedAt = -Infinity;
/**
 * The animation frame the fields' loops last ran in (its rAF time) and when the last of them finished: a field's cost
 * is its own work plus the rendering after every field's callback of that frame, not the other field's draw (Dec 16,
 * 2026 review: with both fields on screen, the first counted the second's draw as its own).
 */
const lastLoop = { ts: NaN, end: 0 };
/** A logo at its own size on a canvas in plain memory, "empty" when the browser has not painted it yet; the image itself where there is no such canvas. */
function logoArt(img: HTMLImageElement): CanvasImageSource | "empty" {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight || img.naturalWidth;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || typeof g.getImageData !== "function") return img;
  try {
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 16) return c;
    return "empty";
  } catch {
    return img;
  }
}

/** While the page scrolls (a scroll event within this long, ms), a field that is not at its best tier draws calm at half rate. */
const SCROLL_EASE_MS = 150;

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
  const opted = window as { __swarmBubbleStats?: unknown; __swarmBubbleTier?: unknown; MessageChannel?: typeof MessageChannel };
  let steps: HeatSteps = [0.03, 0.08];
  let scaleKey = "";
  let k: number | null = null;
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
  /** where the ad link was last put (CSS px) and its opacity: written only when they change */
  let adX = NaN;
  let adY = NaN;
  let adOp = "";
  let adSyncDue = true;
  let adSprite: HTMLCanvasElement | null = null;
  let adKey = "";
  let adSpriteR = 0;
  let adSpriteDpr = 0;
  /** what the ad's sprite drew for the logo: its file's path, "word" (the name in its place), or "" (no sprite yet) */
  let adSpriteLogo = "";
  /** the logo's files as images, by path: the one the sprite's resolution needs, loaded when it is first needed */
  const adImgs = new Map<string, AdImg>();
  /** the logo for the ad's radius and the file the canvas's resolution needs (worked out again when either changes) */
  let adLogoAt: { R: number; dpr: number; logo: AdLogo; want: AdLogoFile } | null = null;
  /** the needed file is still loading (adLogoPick) */
  let adLogoWait = false;
  let noHoverUntil = 0;
  let running = false;
  let raf = 0;
  let bootRaf = 0;
  let last = 0;
  let inView = false;
  let dirty = true;
  // logos to start loading on the next draw (set by setItems)
  let loadsDue = true;
  let pending = false;
  let font = "sans-serif";
  let builtEarly = false;
  /** bumped whenever every sprite must be built again: the colours, the font, the canvas resolution */
  let gen = 0;
  // the colours and the plot's size are read at the first draw (in the first animation frame, not in React's commit:
  // a forced style and layout of the whole page in the switch's task)
  let booted = false;
  let colors: Colors = { rim: Array.from({ length: 7 }, () => "#68686D"), core: "#0B0B0D", label: "#EEEBE4", tick: "#8E8A80", field: "#09090B", ad: "#EEEBE4", forced: false };
  // the canvas's resolution: the governor's tier of the screen's devicePixelRatio
  let deviceDpr = window.devicePixelRatio || 1;
  let tiers: GovTier[] = govTiers(deviceDpr);
  const born = performance.now();
  const pinAt = opted.__swarmBubbleTier;
  const pinned = typeof pinAt === "number" && Number.isFinite(pinAt) && opted.__swarmBubbleStats === true ? Math.max(0, Math.min(tiers.length - 1, Math.round(pinAt))) : null;
  // a desktop (a fine pointer) takes no overload evidence from a start's first half second (bubbleGovernor.ts govStart)
  const fine = typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;
  let gov: GovState = govStart(tiers.length, born, pinned !== null ? pinned : learnedStart(learnedTier, learnedAt, born), fine);
  let dpr = tiers[gov.tier].dpr;
  // the display's interval, from the last rAF deltas
  const deltas: number[] = [];
  let I = 1000 / 60;
  let sinceDraw = 0;
  let every = 1;
  /** a scroll is easing the calm cadence (and the ad link stays where it is until it ends) */
  let scrollEase = false;
  // the cost of a drawn frame: its work, then the rendering after it up to the next task (a message posted at the end of
  // the frame arrives once the browser has rendered it; one that arrives after the next frame's loop counts the work
  // only, bubbleGovernor.ts pingCost)
  const MC = typeof opted.MessageChannel === "function" ? opted.MessageChannel : null;
  const chan = MC ? new MC() : null;
  let pingWork = 0;
  let pingAt = 0;
  let pingTs = NaN;
  let costReady: number | null = null;
  let lastCost: number | null = null;
  if (chan) {
    chan.port1.onmessage = () => {
      if (!pingAt) return;
      // the rendering after the frame's last loop callback (the other field's, when it ran after this one's)
      costReady = pingCost(pingWork, pingAt, pingTs, performance.now(), lastLoop);
      pingAt = 0;
    };
  }
  /** the plot's box, read at a press and kept for the gesture (a scroll or a resize reads it again) */
  let rect: DOMRect | null = null;
  let rectAt = 0;
  const stats = { frames: 0, draws: 0, steps: 0, held: 0, workMs: 0, maxWorkMs: 0, builds: 0, adWrites: 0, tierDowns: 0, tierUps: 0 };
  // for measuring and checking in a browser, only when the page opted in before the field mounted (a test harness sets
  // window.__swarmBubbleStats; nothing on the site does): the loop's counters and the governor's state, and with `true`
  // each body's place, radius, velocity and home in the field's model units (W by H), its mark and the lines last drawn
  // (logo side, label). A harness may also pin the tier (window.__swarmBubbleTier, with the stats on).
  if (opted.__swarmBubbleStats === true) {
    Object.defineProperty(plot, "bubbleStats", {
      value: (all = false) => ({
        ...stats,
        bodies: world.bodies.length,
        running,
        W: world.W,
        H: world.H,
        tier: gov.tier,
        dpr,
        interval: I,
        every,
        probing: gov.probing,
        gov: gov.last,
        cost: lastCost,
        adLogo: adSpriteLogo,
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
      return { rim: Array.from({ length: 7 }, () => ink), core: bg, label: ink, tick: ink, field: bg, ad: ink, forced };
    }
    const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    return {
      rim: Array.from({ length: 7 }, (_, i) => v(`--bb-s${i}`, "#68686D")),
      core: v("--bb-core", "#0B0B0D"),
      label: v("--viz-label", "#EEEBE4"),
      tick: v("--viz-tick", "#8E8A80"),
      field: v("--bb-field", "#09090B"),
      ad: v("--bb-ad", "#EEEBE4"),
      forced,
    };
  }

  /** The ad link shows its own look (forced colours) or is the empty circle over the canvas's ad. */
  function adLook() {
    if (!ad || !ad.classList) return;
    if (colors.forced) ad.classList.remove("is-cv");
    else ad.classList.add("is-cv");
  }

  /** What the first draw needs from the page: the colours, the font, the plot's width. */
  function boot() {
    if (booted) return;
    booted = true;
    colors = readColors();
    gen++;
    measure();
    adLook();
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

  /** The canvas's box: read at a press and kept while the gesture lasts, else kept half a second (hover). */
  function boxOf(t: number): DOMRect {
    if (!rect || (!gesture && t - rectAt > 500)) {
      rect = canvas.getBoundingClientRect();
      rectAt = t;
    }
    return rect;
  }
  function toModel(e: PointerEvent): { x: number; y: number } {
    const r = boxOf(e.timeStamp);
    const s = r.width > 0 ? world.W / r.width : 1;
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * (r.height > 0 ? world.H / r.height : 1) };
  }
  const onAd = (e: Event) => !!(ad && e.target instanceof Element && e.target.closest(".bb-ad"));
  /**
   * Whether a point (model px) is on the ad the canvas draws. The ad is hit where it is drawn, not where its link is:
   * the link follows it only when it is more than AD_LINK_SLOP px off (Dec 16, 2026 review: a tap on the drawn ad's
   * edge could miss the link and do nothing, and one just outside it opened the sponsor's page).
   */
  const onAdBody = (p: { x: number; y: number }) => {
    const a = ad ? adBody() : null;
    return !!a && a.aT > 0 && Math.hypot(p.x - a.x, p.y - a.y) <= a.r;
  };

  function hoverAt(e: PointerEvent) {
    if (e.timeStamp < noHoverUntil) return;
    const p = toModel(e);
    const isAd = onAdBody(p);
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
      // the ad's link goes back over it at the drag's end
      if (b.ad) adSyncDue = true;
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
    rect = null;
    const p = toModel(e);
    const isAd = onAdBody(p);
    const body = isAd ? adBody() : pickBubble(world, p.x, p.y);
    adDragEnd = -Infinity;
    const g: Gesture = { id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, body, mode: "pending", grabbed: false, moved: 0, ox: body ? p.x - body.x : 0, oy: body ? p.y - body.y : 0, samples: [{ t: e.timeStamp, x: p.x, y: p.y }], timer: 0, link: onAd(e) };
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
    // a press on the link off the drawn ad: its click is not the ad's
    if (g.link && !(b && b.ad)) adDragEnd = performance.now();
    if (still) {
      if (b && b.ad) {
        // a tap on the drawn ad that missed its link (a few px off while it drifts) opens it as the link would
        if (!g.link && ad) ad.click();
      } else if (b) {
        if (g.type !== "mouse") pinTo(b);
        o.onActivate(b.key);
      } else if (g.type !== "mouse") unpin();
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
    if (gesture && !(gesture.body && gesture.body.ad && gesture.link)) e.preventDefault();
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

  // the listeners: pointer events never block a scroll; the one touch listener that can (touchmove, to keep a held
  // bubble's drag from scrolling the page) cancels only during a drag and is answered at once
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
  // a scroll moves the plot on the screen: the box a pointer is measured against is read again. The field keeps
  // drawing while the page scrolls (Dec 16, 2026: a pause during every scroll froze it, then every bubble jumped)
  let scrollAt = -Infinity;
  const onScroll = () => {
    rect = null;
    scrollAt = performance.now();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  const onForced = () => {
    if (booted) {
      colors = readColors();
      gen++;
      adLook();
    }
    dirty = true;
    adSyncDue = true;
    kick();
  };
  if (forcedMq) forcedMq.addEventListener("change", onForced);
  let fontsAlive = true;
  if (document.fonts && document.fonts.status !== "loaded") {
    document.fonts.ready.then(() => {
      if (!fontsAlive || !builtEarly) return;
      font = getComputedStyle(plot).fontFamily || font;
      gen++;
      dirty = true;
      kick();
    });
  }

  function canRun() {
    return inView && !document.hidden && world.W > 0 && world.bodies.length > 0;
  }
  /** nothing moves fast, is dragged, eases or fades: a calm drift (what a scroll may hold still) */
  function stillNow() {
    for (const b of world.bodies) {
      if (b.hold === 2 || b.vx * b.vx + b.vy * b.vy > CALM_SPEED * CALM_SPEED) return false;
      if (Math.abs(b.r - b.rT) > 0.3 || Math.abs(b.a - b.aT) > 0.01) return false;
    }
    return true;
  }
  function kick() {
    if (running || !canRun()) return;
    running = true;
    last = 0;
    sinceDraw = 0;
    if (pinned === null) gov = govQuiet(gov, performance.now());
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
    return `${it.step}|${lines.label}|${lines.change}|${lines.name}|${lines.logo ? s.imgState : "-"}|${r}|${gen}|${dpr}`;
  }

  /** What the bubble's mark is now (bubbleLines' layouts): none, the monogram, the image, or the image loading. */
  function markOf(s: ItemState): BubbleMark {
    if (!s.item.logo) return "none";
    if (!s.item.src || s.imgState === "none") return "mono";
    return s.imgState === "on" ? "img" : "wait";
  }

  /**
   * Whether the bubble's sprite is the one it needs. Its lines and key are worked out again only when what they are
   * made of changed (its data, its radius, its logo, the colours, font or resolution): no strings made per frame.
   */
  function fresh(st: ItemState, b: Body): boolean {
    const r = Math.max(BUBBLE_R_MIN / 2, Math.round(b.rT));
    const it = st.item;
    if (st.sigItem !== it || st.sigR !== r || st.sigImg !== st.imgState || st.sigGen !== gen + dpr * 1e6 || st.sigSteps !== steps) {
      st.sigItem = it;
      st.sigR = r;
      st.sigImg = st.imgState;
      st.sigGen = gen + dpr * 1e6;
      st.sigSteps = steps;
      const mark = markOf(st);
      const lk = `${mark}|${r}|${it.label}|${it.change}|${it.text ?? ""}|${it.name ?? ""}|${steps[0]}|${steps[1]}`;
      if (!st.lines || st.linesKey !== lk) {
        st.lines = bubbleLines(it, r, steps, mark);
        st.linesKey = lk;
      }
      st.wantKey = spriteKeyOf(st, st.lines, r);
      st.wantR = r;
    }
    return st.spriteKey === st.wantKey;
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
    // drawn once on a small canvas of its own, off the frame (Dec 16, 2026: a cold phone's first draw decoded the logos in
    // a 25 ms frame), and looked at: an iPhone says "loaded" before it can paint the picture, and every bubble had an empty
    // disc (Jesus, Dec 28, 2026: "all the bubbles are blank logos"). Empty: again a little later, then the letter
    const look = (tries: number) => {
      if (s.img !== img) return;
      const art = img.naturalWidth > 1 ? logoArt(img) : null;
      if (art === "empty" && tries > 0) setTimeout(() => look(tries - 1), 300);
      else {
        s.art = art === "empty" ? null : art;
        settle(!!s.art);
      }
    };
    img.onload = () => {
      let once = false;
      const go = () => {
        if (once) return;
        once = true;
        look(10);
      };
      // a decode that fails, or never says, still draws what loaded
      if (typeof img.decode === "function") {
        img.decode().then(go, go);
        setTimeout(go, 700);
      } else go();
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
      if (s.imgState === "on" && s.art) {
        // the image is 96 px with its backing baked in (transparent on the light disc, or flattened on the dark one);
        // drawn at the sprite's device pixels with the best resampling, clipped to the disc. The light ground ends 1 px
        // inside it: one as large shines through round a dark logo as a pale ring (Jesus, Dec 31, 2026)
        g.save();
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2 - 1, 0, TWO_PI);
        g.fillStyle = "#EEEBE4";
        g.fill();
        g.beginPath();
        g.arc(cx, ly + L / 2, L / 2, 0, TWO_PI);
        g.clip();
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(s.art, lx, ly, L, L);
        g.restore();
        if (colors.forced) {
          g.beginPath();
          g.arc(cx, ly + L / 2, L / 2 + 0.5, 0, TWO_PI);
          g.lineWidth = 1;
          g.strokeStyle = colors.label;
          g.stroke();
        }
      } else {
        // no image yet, or none at all: the monogram on a faint disc, never an empty one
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
    s.spriteDpr = dpr;
    stats.builds++;
    if (document.fonts && document.fonts.status !== "loaded") builtEarly = true;
  }

  /**
   * The ad's lines as its link lays them out (the chip, the logo, the offer), read from the page once per sprite; null
   * while the link is not laid out (the table view hides the figure, display: none: every box is 0, and a sprite built
   * then piled every line in the middle and kept it, Dec 16, 2026 review). The hidden name is no line of its own: its
   * word and font are the logo's stand-in until the logo's image has decoded.
   */
  function adLines(): AdLine[] | null {
    if (!ad) return [];
    const box = ad.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return null;
    const out: AdLine[] = [];
    let name: Element | null = null;
    const fontOf = (cs: CSSStyleDeclaration) => `${cs.fontWeight || "400"} ${cs.fontSize || "11px"} ${cs.fontFamily || font}`;
    for (const el of Array.from(ad.children || [])) {
      const cl = el.classList;
      if (cl && cl.contains("bb-ad-n")) {
        name = el;
        continue;
      }
      const logo = !!(cl && cl.contains("bb-ad-logo"));
      const r = el.getBoundingClientRect();
      if ((logo || el.textContent || "") && !(r.width > 0 && r.height > 0)) return null;
      const cs = getComputedStyle(el);
      out.push({
        text: logo ? "" : el.textContent || "",
        font: fontOf(cs),
        color: cs.color || colors.label,
        dx: r.left + r.width / 2 - (box.left + box.width / 2),
        dy: r.top + r.height / 2 - (box.top + box.height / 2),
        w: r.width,
        h: r.height,
        chip: !!(cl && cl.contains("bb-ad-chip")),
        logo,
        spacing: parseFloat(cs.letterSpacing) || 0,
        border: cs.borderTopColor || colors.label,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
      });
    }
    const L = out.find((l) => l.logo);
    if (L && name) {
      const cs = getComputedStyle(name);
      L.text = name.textContent || "";
      L.font = fontOf(cs);
      L.color = cs.color || colors.label;
    }
    return out;
  }

  /** Starts loading one of the logo's files (once; none where there is no Image, as in a test without one). */
  function adImgLoad(file: AdLogoFile) {
    if (adImgs.has(file.src) || typeof Image !== "function") return;
    const img = new Image();
    img.decoding = "async";
    const e: AdImg = { file, img, state: "wait" };
    adImgs.set(file.src, e);
    const settle = (on: boolean) => {
      if (adImgs.get(file.src) !== e) return; // the engine is gone
      e.state = on && img.naturalWidth > 1 ? "on" : "none";
      dirty = true;
      kick();
    };
    img.onload = () => {
      // decoded off the frame before the sprite draws it (as the bubbles' logos are)
      if (typeof img.decode === "function") img.decode().then(() => settle(true), () => settle(true));
      else settle(true);
    };
    img.onerror = () => settle(false);
    img.src = file.src;
  }

  /**
   * The logo's image for an ad sprite of radius R at the canvas's resolution now: the file that resolution needs
   * (bubbleAd.ts adLogoFile: never drawn larger than its own pixels), else a larger one already decoded (drawn smaller),
   * else none (adLogoWait while the needed file still loads). Starts the needed file's load. Once that file has failed
   * (a dropped connection, a missing file) and a smaller one has decoded, the largest of those, drawn larger: the only
   * case a file is enlarged, so the word never comes back once the logo has shown (Dec 17, 2026 review).
   */
  function adLogoPick(R: number): AdImg | null {
    if (!adLogoAt || adLogoAt.R !== R || adLogoAt.dpr !== dpr) {
      const logo = adLogo(R);
      adLogoAt = { R, dpr, logo, want: adLogoFile(logo, dpr) };
    }
    const { logo, want } = adLogoAt;
    adImgLoad(want);
    const w = adImgs.get(want.src);
    adLogoWait = false;
    if (w && w.state === "on") return w;
    for (const f of logo.files) {
      if (f.w < want.w) continue;
      const e = adImgs.get(f.src);
      if (e && e.state === "on") return e;
    }
    adLogoWait = !!w && w.state === "wait";
    if (w && w.state === "none") {
      let best: AdImg | null = null;
      for (const e of adImgs.values()) if (e.state === "on" && (!best || e.file.w > best.file.w)) best = e;
      return best;
    }
    return null;
  }

  /**
   * The ad bubble's sprite: the look its link had (charts-heatmap.css .bb-ad: a dark grey core, a cream glow rising to
   * the rim, a 1.5 px cream ring, a faint outer glow; the AD chip, BTCC's logo and the offer in the link's own fonts and
   * places), so it glides with the bubbles. Its gradient is laid on the field's colour (the link's was see-through). The
   * logo is `logo`'s image, pure white, its own proportions at the logo's width, on whole device pixels (at its own
   * resolution a copy of its pixels); without one, the name as a word in its place. Returns false, building nothing,
   * while the link is not laid out: the next draw tries again.
   */
  function buildAdSprite(R: number, key: string, logo: AdImg | null): boolean {
    const lines = adLines();
    if (!lines) return false;
    const side = Math.max(2, Math.ceil(2 * (R + PAD) * dpr));
    const c = adSprite || document.createElement("canvas");
    if (c.width !== side || c.height !== side) {
      c.width = side;
      c.height = side;
    }
    const g = c.getContext("2d");
    if (!g) return false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, side, side);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = R + PAD;
    const cream = rgbOf(colors.ad);
    const field = rgbOf(colors.field);
    const og = g.createRadialGradient(cx, cx, R, cx, cx, R + PAD);
    og.addColorStop(0, `rgba(${cream}, 0.12)`);
    og.addColorStop(0.4, `rgba(${cream}, 0.05)`);
    og.addColorStop(1, `rgba(${cream}, 0)`);
    g.beginPath();
    g.arc(cx, cx, R + PAD, 0, TWO_PI);
    g.arc(cx, cx, R, 0, TWO_PI, true);
    g.fillStyle = og;
    g.fill();
    const bg = g.createRadialGradient(cx, cx, 0, cx, cx, R);
    for (const [at, col] of [[0, "#18181B"], [0.55, "#18181B"], [0.78, over(cream, 0.05, field)], [0.9, over(cream, 0.16, field)], [1, over(cream, 0.42, field)]] as const) bg.addColorStop(at, col);
    g.beginPath();
    g.arc(cx, cx, R, 0, TWO_PI);
    g.fillStyle = bg;
    g.fill();
    g.beginPath();
    g.arc(cx, cx, Math.max(0.5, R - 0.75), 0, TWO_PI);
    g.lineWidth = 1.5;
    g.strokeStyle = `rgba(${cream}, 0.9)`;
    g.stroke();
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    let drew = "";
    for (const l of lines) {
      const x = cx + l.dx;
      const y = cx + l.dy;
      if (l.logo && logo && l.w > 0) {
        const w = l.w;
        const h = (w * logo.file.h) / logo.file.w;
        g.save();
        g.globalAlpha = 1;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(logo.img, Math.round((x - w / 2) * dpr) / dpr, Math.round((y - h / 2) * dpr) / dpr, w, h);
        g.restore();
        drew = logo.file.src;
        continue;
      }
      if (l.logo && l.text) drew = "word";
      if (l.chip && l.w > 0 && l.h > 0) {
        const x0 = x - l.w / 2 + 0.5;
        const y0 = y - l.h / 2 + 0.5;
        const w = l.w - 1;
        const h = l.h - 1;
        const rr = Math.min(l.radius, w / 2, h / 2);
        g.beginPath();
        g.moveTo(x0 + rr, y0);
        g.arcTo(x0 + w, y0, x0 + w, y0 + h, rr);
        g.arcTo(x0 + w, y0 + h, x0, y0 + h, rr);
        g.arcTo(x0, y0 + h, x0, y0, rr);
        g.arcTo(x0, y0, x0 + w, y0, rr);
        g.closePath();
        g.lineWidth = 1;
        g.strokeStyle = l.border;
        g.stroke();
      }
      if (!l.text) continue;
      g.font = l.font;
      g.fillStyle = l.color;
      // the line box's centre is where CSS puts the middle of the font's ascent and descent
      const m = g.measureText(l.text);
      const asc = m.fontBoundingBoxAscent;
      const desc = m.fontBoundingBoxDescent;
      const base = Number.isFinite(asc) && Number.isFinite(desc) ? y + (asc - desc) / 2 : y + 0.35 * parseFloat(l.font.split(" ")[1] || "11");
      // letter spacing as CSS adds it (after each letter), one letter at a time
      let wd = 0;
      const ws = Array.from(l.text, (ch) => {
        const cw = g.measureText(ch).width + l.spacing;
        wd += cw;
        return cw;
      });
      let lx = x - (l.spacing ? wd : m.width) / 2;
      if (!l.spacing) g.fillText(l.text, lx, base);
      else
        Array.from(l.text).forEach((ch, i) => {
          g.fillText(ch, lx, base);
          lx += ws[i];
        });
    }
    adSprite = c;
    adKey = key;
    adSpriteR = R;
    adSpriteDpr = dpr;
    adSpriteLogo = drew;
    stats.builds++;
    if (document.fonts && document.fonts.status !== "loaded") builtEarly = true;
    return true;
  }

  /**
   * The ad's link over the ad the canvas draws: moved when the ad is more than AD_LINK_SLOP px from it, never while it
   * is being dragged (a touch or pen keeps its capture, a mouse drag is the field's), and exactly when it rests (held
   * under the pointer or the keyboard's focus) or a drag of it ends. In forced colours the link is the ad itself, and
   * follows it at the canvas's pixels.
   */
  function syncAd(a: Body, sc: number) {
    if (!ad) return;
    const x = (a.x - a.r) * sc;
    const y = (a.y - a.r) * sc;
    const off = Math.hypot(x - adX, y - adY);
    const isDragged = !!gesture && gesture.mode === "drag" && gesture.body === a;
    let tx = x;
    let ty = y;
    let move: boolean;
    if (colors.forced) {
      tx = Math.round(x * dpr) / dpr;
      ty = Math.round(y * dpr) / dpr;
      move = tx !== adX || ty !== adY;
    } else move = !isDragged && (adSyncDue || (!(off <= AD_LINK_SLOP) && !scrollEase) || (a.hold === 1 && off > 0.25));
    if (move) {
      adSyncDue = false;
      adX = tx;
      adY = ty;
      ad.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`;
      stats.adWrites++;
    }
    const op = a.a >= 0.5 ? "1" : "0";
    if (op !== adOp) {
      adOp = op;
      ad.style.opacity = op;
    }
  }

  /** The bubbles in drawing order, small first (the largest on top): one array, sorted again each draw. */
  const order: Body[] = [];
  const bySize = (a: Body, b: Body) => a.r - b.r || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

  /** ms the last draw spent building sprites (not the governor's: a draw's own cost is the rest) */
  let buildMs = 0;
  /**
   * Draws the field; returns whether it sized the canvas (that frame's cost is not the governor's). The time it spent
   * building sprites is left in buildMs.
   */
  function draw(budgetEnd: number): boolean {
    buildMs = 0;
    if (!ctx) return false;
    if (!booted) boot();
    dirty = false;
    pending = false;
    stats.draws++;
    let heavy = false;
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(((cssW * world.H) / Math.max(1, world.W)) * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
      // the canvas's box a whole number of its own pixels: the compositor shows it 1:1 (no resampling)
      canvas.style.width = `${pw / dpr}px`;
      canvas.style.height = `${ph / dpr}px`;
      heavy = true;
      adSyncDue = true;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    // the bubbles in device pixels (model px times s), each at its exact place: a fractional copy glides (whole pixels
    // made a slow drift step 1.5 screen px a few times a second); a still bubble under the pointer, a pinned tip or the
    // keyboard, and a still field with reduced motion, are copied to whole pixels (crisp text)
    const s = pw / Math.max(1, world.W);
    const atRatio = Math.abs(s / dpr - 1) < 0.02;
    const d = dragged();
    const focus = !d && (hover || pin || keyBody) ? (hover || pin || keyBody) : null;
    order.length = 0;
    for (const b of world.bodies) if (!b.ad) order.push(b);
    order.sort(bySize);
    // every bubble with a logo loads it, whatever its size (a small one shows it alone), the largest first: on a slow
    // network the big bubbles' logos come before the small ones'
    if (loadsDue) {
      loadsDue = false;
      for (const b of order.slice().sort((p, q) => q.rT - p.rT)) {
        const st = items.get(b.key);
        if (st && st.item.logo && st.item.src && !st.img && st.imgState !== "none") loadLogo(st);
      }
    }
    // new sprites, the largest first, at most the frame's budget (at least one, so the field always fills in): the
    // first view's are built over a few frames, never in one long one
    let built = 0;
    for (let i = order.length - 1; i >= 0; i--) {
      const b = order[i];
      const st = items.get(b.key);
      if (!st || fresh(st, b)) continue;
      const tb = performance.now();
      if (built === 0 || tb < budgetEnd) {
        buildSprite(st, st.wantR, st.lines as BubbleLines, st.wantKey);
        built++;
        buildMs += performance.now() - tb;
      } else pending = true;
    }
    for (const b of order) {
      const st = items.get(b.key);
      if (!st) continue;
      if (b.r <= 0.5 || b.a <= 0.003) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, b.a * (focus && b !== focus ? 0.55 : 1)));
      if (!st.sprite) {
        // not built yet: its core and rim until it is (a frame or two)
        ctx.beginPath();
        ctx.arc(b.x * s, b.y * s, Math.max(0.5, b.r - 0.75) * s, 0, TWO_PI);
        ctx.fillStyle = colors.core;
        ctx.fill();
        ctx.lineWidth = 1.5 * s;
        ctx.strokeStyle = colors.rim[Math.max(0, Math.min(6, st.item.step))];
        ctx.stroke();
        continue;
      }
      if (atRatio && st.spriteDpr === dpr && Math.abs(b.r - st.spriteR) < 0.6) {
        const c = (st.spriteR + PAD) * dpr;
        let x = b.x * s - c;
        let y = b.y * s - c;
        if (b.hold === 1 || world.reduced) {
          x = Math.round(x);
          y = Math.round(y);
        }
        ctx.drawImage(st.sprite, x, y);
      } else {
        // easing to a new radius, or built at another resolution: scaled, its centre kept exact
        const q = b.r / st.spriteR;
        const kk = (q * s) / st.spriteDpr;
        const c = (st.spriteR + PAD) * q * s;
        ctx.drawImage(st.sprite, b.x * s - c, b.y * s - c, st.sprite.width * kk, st.sprite.height * kk);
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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const a = adBody();
    if (ad && a) {
      // the ad, on top as its link was: drawn here so it glides with the bubbles (the link's look in forced colours)
      if (!colors.forced && a.r > 0.5 && a.a > 0.003) {
        const R = Math.max(BUBBLE_R_MIN / 2, Math.round(a.rT));
        const use = adLogoPick(R);
        const key = `${R}|${gen}|${dpr}|${use ? use.file.src : "word"}`;
        // the logo's file for a new resolution or size still loading, while the sprite shows a logo: that sprite stays
        // (drawn scaled) until the file has decoded, then it is built again once. The word stands in for the logo only
        // before any of its files has decoded (no flash of the word once the logo has shown)
        const hold = !use && adLogoWait && !!adSprite && adSpriteLogo !== "" && adSpriteLogo !== "word";
        if (adKey !== key && !hold) {
          const tb = performance.now();
          // not laid out yet (the field drawn while the table hides it): drawn once it is
          if (!buildAdSprite(R, key, use)) pending = true;
          buildMs += performance.now() - tb;
        }
        if (adSprite) {
          ctx.globalAlpha = Math.max(0, Math.min(1, a.a));
          if (atRatio && adSpriteDpr === dpr && Math.abs(a.r - adSpriteR) < 0.6) {
            const c = (adSpriteR + PAD) * dpr;
            let x = a.x * s - c;
            let y = a.y * s - c;
            if (a.hold === 1 || world.reduced) {
              x = Math.round(x);
              y = Math.round(y);
            }
            ctx.drawImage(adSprite, x, y);
          } else {
            const q = a.r / adSpriteR;
            const kk = (q * s) / adSpriteDpr;
            const c = (adSpriteR + PAD) * q * s;
            ctx.drawImage(adSprite, a.x * s - c, a.y * s - c, adSprite.width * kk, adSprite.height * kk);
          }
          ctx.globalAlpha = 1;
        }
      }
      syncAd(a, pw / dpr / Math.max(1, world.W));
    }
    return heavy;
  }
  function frame(ts: number) {
    raf = 0;
    if (!canRun()) {
      running = false;
      return;
    }
    const t0 = performance.now();
    // the device's resolution can change (a window moved to another screen): the tiers with it
    const dd = window.devicePixelRatio || 1;
    if (dd !== deviceDpr) {
      deviceDpr = dd;
      tiers = govTiers(dd);
      gov = govStart(tiers.length, ts, pinned === null ? 0 : pinned, fine);
    }
    const dtMs = last ? ts - last : 0;
    last = ts;
    if (dtMs > 0) {
      deltas.push(dtMs);
      if (deltas.length > 16) deltas.shift();
      I = frameInterval(deltas);
    }
    // the tier (a resolution change waits for the gesture's end: its sprites are built again)
    const tier = tiers[Math.min(gov.tier, tiers.length - 1)];
    if (tier.dpr !== dpr && !gesture) {
      dpr = tier.dpr;
      gen++;
      dirty = true;
    }
    const scrolling = performance.now() - scrollAt < SCROLL_EASE_MS;
    const short = gov.tier > 0 || (gov.last !== null && gov.last.late >= LATE_SHARE);
    // while the page scrolls, a field at a half-rate tier (a phone short of time) holds a calm drift still: no steps and
    // no draws, so the scroll gets every frame, and the drift goes on from where it was once the scroll ends (no jump).
    // So does any field where half rate would not drop a draw (30 Hz, Low Power Mode), at any tier: there a calm drift
    // at the best tier drew a DPR 3 canvas every frame of the scroll. Anything moving fast, easing or new still draws.
    // (Dec 16, 2026 review: with 4x CPU the scroll's janky frames went from 7 to 28 when the field kept drawing a calm
    // drift through it; the verify that followed: at 30 Hz and the best tier the compositor's janky frames rose 3 to 7
    // times.)
    const holdable = tier.half || drawEvery({ dpr, half: true }, I, true) <= 1;
    if (scrolling && holdable && !gesture && !dirty && !pending && stillNow()) {
      scrollEase = true;
      stats.frames++;
      stats.held++;
      sinceDraw = 16;
      if (pinned === null) {
        gov = govFrame(gov, { t: ts, dt: dtMs, I, cost: costReady, drawn: false, gesture: true }, tiers);
        costReady = null;
        learnedTier = gov.tier;
        learnedAt = performance.now();
      }
      lastLoop.ts = ts;
      lastLoop.end = performance.now();
      raf = requestAnimationFrame(frame);
      return;
    }
    // the frame's time in equal steps (a 60 Hz frame is two steps of 1/120 s, every frame the same)
    const plan = stepPlan(dtMs, I);
    for (let i = 0; i < plan.n; i++) step(world, plan.h);
    stats.steps += plan.n;
    stats.frames++;
    // what moves: anything fast, held on the pointer, easing or fading draws every frame; a calm drift may skip
    // frames at a half-rate tier (never under about 30 draws a second)
    let calm = !gesture;
    let easing = false;
    let v2max = 0;
    for (const b of world.bodies) {
      const v2 = b.vx * b.vx + b.vy * b.vy;
      if (v2 > v2max) v2max = v2;
      if (b.hold === 2 || v2 > CALM_SPEED * CALM_SPEED) calm = false;
      if (Math.abs(b.r - b.rT) > 0.3 || Math.abs(b.a - b.aT) > 0.01) easing = true;
    }
    const moved = Math.sqrt(v2max) * plan.dt * dpr >= 0.02;
    const need = dirty || pending || easing || moved || !!gesture;
    // while the page scrolls, a field at a full tier below its best (or with late frames) draws a calm drift at half
    // rate: the scroll's frames come first on a phone that is short of time; a fast phone keeps every frame
    scrollEase = scrolling && short;
    const half = gov.probing === 1 || scrollEase;
    every = drawEvery(half ? { dpr, half: true } : tier, I, calm && !easing && !dirty && !pending);
    sinceDraw = Math.min(sinceDraw + 1, 16);
    let drew = false;
    let heavy = false;
    if (need && sinceDraw >= every) {
      heavy = draw(t0 + SPRITE_MS);
      drew = true;
      sinceDraw = 0;
    }
    const work = performance.now() - t0;
    stats.workMs += work;
    if (work > stats.maxWorkMs) stats.maxWorkMs = work;
    if (pinned === null) {
      // the governor: this frame, and the cost of the last drawn frame once its rendering is done (less the sprites it
      // built: those are paid once)
      if (drew && !heavy) {
        if (chan) {
          if (!pingAt) {
            pingWork = Math.max(0, work - buildMs);
            pingAt = performance.now();
            pingTs = ts;
            chan.port2.postMessage(0);
          }
        } else costReady = Math.max(0, work - buildMs);
      }
      const was = gov.tier;
      if (costReady !== null) lastCost = costReady;
      // (a scroll's eased frames draw half as often: no tier change is judged from them, as during a gesture)
      gov = govFrame(gov, { t: ts, dt: dtMs, I, cost: costReady, drawn: drew, gesture: !!gesture || scrollEase }, tiers);
      costReady = null;
      if (gov.tier !== was) {
        if (gov.tier > was) stats.tierDowns++;
        else stats.tierUps++;
      }
      learnedTier = gov.tier;
      learnedAt = performance.now();
    }
    lastLoop.ts = ts;
    lastLoop.end = performance.now();
    if (world.reduced && !gesture && !dirty && !pending && isSettled(world)) {
      for (const b of world.bodies) {
        b.vx = 0;
        b.vy = 0;
      }
      draw(t0 + SPRITE_MS);
      running = false;
      last = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  /** The first draw of a new field, in the next animation frame (in view or not: it is there when it is shown). */
  function bootFrame() {
    bootRaf = 0;
    if (!stats.draws && world.bodies.length && world.W > 0) draw(performance.now() + SPRITE_MS);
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
    rect = null;
  }

  function setSize(W: number, H: number) {
    // before the first draw the plot is measured there (no forced layout in React's commit)
    if (booted) measure();
    adSyncDue = true;
    if (pinned === null) gov = govQuiet(gov, performance.now());
    if (W === world.W && H === world.H) {
      dirty = true;
      kick();
      return;
    }
    const oldW = world.W;
    const oldH = world.H;
    world.W = W;
    world.H = H;
    if (!booted) cssW = W;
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
          s.art = null;
          s.imgState = it.src ? "wait" : "none";
        }
        s.item = it;
      } else
        items.set(it.key, {
          item: it,
          sprite: null,
          spriteKey: "",
          spriteR: 0,
          spriteDpr: 0,
          img: null,
          art: null,
          imgState: it.src ? "wait" : "none",
          lines: null,
          linesKey: "",
          wantKey: "",
          wantR: 0,
          sigItem: null,
          sigR: 0,
          sigImg: "",
          sigGen: -1,
          sigSteps: null,
        });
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
      // the first field: packed at its final sizes, shown at once (no fade from black: the tiles were there the frame
      // before), drawn in the next animation frame, the one that first paints it
      const ks = list.map((i) => i.key);
      const all = [...rs];
      if (ad) {
        ks.push("ad");
        all.push(tier.adR);
      }
      const pos = seedPack(all, ks, world.W, world.H, kind);
      world.bodies = pos.map((p, i) => makeBody(ks[i], p.x, p.y, all[i], ks[i] === "ad"));
      // the ad's logo starts loading now, a frame before its sprite is first built
      if (ad) adLogoPick(Math.round(tier.adR));
      if (!bootRaf && !stats.draws) bootRaf = requestAnimationFrame(bootFrame);
      applyHolds();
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
      if (on)
        for (const b of world.bodies) {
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
      if (bootRaf) cancelAnimationFrame(bootRaf);
      bootRaf = 0;
      endGesture();
      if (io) io.disconnect();
      if (chan) {
        chan.port1.onmessage = null;
        chan.port1.close();
        chan.port2.close();
      }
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
      if (adSprite) {
        adSprite.width = 0;
        adSprite.height = 0;
      }
      for (const e of adImgs.values()) {
        e.img.onload = null;
        e.img.onerror = null;
      }
      adImgs.clear();
      items.clear();
      world.bodies = [];
    },
  };
}
