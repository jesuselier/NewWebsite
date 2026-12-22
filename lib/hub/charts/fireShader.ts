// The burns page's fire (joinswarm.ai/burns, Dec 17, 2026; Jesus: "i want fire animations"): the WebGL flame field's
// shader source, its uniforms and the fire's colours. Pure: strings, numbers and small maths, no DOM; the engine is
// app/(swarm)/swarm/burns/_components/FireField.tsx, the share image design-lab/landing/burns-og/render.mjs.
//
// The look is the Inferno prototype's (scratchpad design-inferno, src/burns.js): one full-screen quad, two domain-warped
// value-noise fbm calls of 3 to 5 octaves (uOct, the governor's level), a height envelope that follows the burn rate
// (uHeat), a flare bump at a block (uFlare at uFX, decaying in 0.85 s), a shield ellipse over the hero's text (uSh) so
// the flames bow under the number, and tongues a set number of CSS px wide (uUnit) on any screen. The buffer is low
// resolution and upscaled by CSS; the output is premultiplied alpha with a faded top, so no canvas edge shows.
//
// Two changes from the prototype, both for the colour rule (gold only on the logo core and the one Join button, never
// in charts or the fire; tests/hub-burns-fire.test.mjs measures it):
// - the shader's colour ramp is FIRE_RAMP itself, written into the GLSL below at FIRE_RAMP_AT, so the test of the ramp
//   covers every colour the shader can draw (a piecewise linear mix of two neighbouring stops, times its alpha);
// - the prototype added its base glow and its flare glow as colours on top of the ramp, which moved orange pixels
//   towards gold (an orange plus a flare's orange read 36 from the gold in RGB). Both now raise the ramp coordinate
//   instead, so a glow is a hotter colour of the same ramp.
// The fire has room under its foot (Dec 22, 2026): the canvas goes on FIRE_FOOT px lower, behind the first panel, and
// only there does the white-hot base cool, to the ramp's second stop #5C1608, which the page goes on with (fire.css
// .fire-fx::after, burns.css .bh-spill). It used to end at a hard white line. Everything above the foot is as it was:
// cooling the flames themselves was tried first and took their heat away (Jesus: "why did u tame the flames so much").
// The spec's ramp and spark tints also each had one stop under the test's 60 RGB from the gold: #FFA772 (57.5, and 54
// at 73% of the way from #FF7B3A) became #FF9E78, and the spark tint #FF9A55 (48) became #FF8E5E, the nearest colours
// that keep 60 or more on every 1% mix with their neighbours.

/** The fire's colours, coolest first: deep ember, red, orange, peach, white-hot. Never gold. */
export const FIRE_RAMP = ["#2A0B05", "#5C1608", "#8E240C", "#CB4012", "#E8561C", "#FF7B3A", "#FF9E78", "#FFD7B5", "#FFF6EE"] as const;
/**
 * Where each FIRE_RAMP stop sits on the shader's heat coordinate (0 is no flame, transparent black): fitted to the
 * prototype's ramp by luminance, so the flames keep its curve from dark ember to white-hot.
 */
export const FIRE_RAMP_AT = [0.13, 0.26, 0.37, 0.52, 0.62, 0.745, 0.87, 0.94, 1] as const;
/** The block burst's streak tints by age: young, middle, old. */
export const SPARK_TINTS = ["#FFE2C6", "#FF8E5E", "#D9461A"] as const;

export type Rgb = readonly [number, number, number];

/** "#RRGGBB" to [r, g, b], 0 to 255. */
export function hexRgb(hex: string): Rgb {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!h) throw new Error(`not a colour: ${hex}`);
  const n = parseInt(h[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const RAMP_RGB: readonly Rgb[] = FIRE_RAMP.map(hexRgb);

/**
 * The ramp's colour at heat `x` (0 to 1), as the shader computes it: transparent black at 0, then a linear mix between
 * the two FIRE_RAMP stops around x. Used by the canvas 2D fallback's palette and by the tests.
 */
export function rampAt(x: number): Rgb {
  const v = Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
  let lo: Rgb = [0, 0, 0];
  let at = 0;
  for (let i = 0; i < RAMP_RGB.length; i++) {
    const hi = RAMP_RGB[i];
    const to = FIRE_RAMP_AT[i];
    if (v <= to) {
      const t = to > at ? (v - at) / (to - at) : 1;
      return [lo[0] + (hi[0] - lo[0]) * t, lo[1] + (hi[1] - lo[1]) * t, lo[2] + (hi[2] - lo[2]) * t];
    }
    lo = hi;
    at = to;
  }
  return RAMP_RGB[RAMP_RGB.length - 1];
}

const f3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const vec3 = (c: Rgb) => `vec3(${f3(c[0] / 255)},${f3(c[1] / 255)},${f3(c[2] / 255)})`;

/** The GLSL ramp: a chain of clamped mixes, one per stop, which is exactly a piecewise linear mix of neighbours. */
function glslRamp(): string {
  let s = "vec3 ramp(float x){vec3 c=vec3(0.);";
  let at = 0;
  for (let i = 0; i < RAMP_RGB.length; i++) {
    const to = FIRE_RAMP_AT[i];
    s += `c=mix(c,${vec3(RAMP_RGB[i])},clamp((x-${f3(at)})/${f3(to - at)},0.,1.));`;
    at = to;
  }
  return s + "return c;}";
}

/** The vertex shader: one quad over the canvas, v the 0 to 1 position with y up. */
export const FIRE_VS = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";

/**
 * The fragment shader. Uniforms: uCss the canvas's CSS size (px); uT the time (s); uHeat the height envelope (fireHeat);
 * uFlare the block flare (0 to 1.25) and uFX its x (0 to 1); uOct the fbm octaves (3 to 5); uUnit the tongue width
 * (fireUnit, CSS px); uBase the resting flame height (fireBase); uFoot the room under the flames (FIRE_FOOT, CSS px; 0
 * for a picture that ends at the foot, as the share image does); uSh the shield ellipse (fireShield: centre x, y and
 * radii, in the canvas's 0 to 1 space with y up).
 */
export const FIRE_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uCss;uniform float uT,uHeat,uFlare,uFX,uOct,uUnit,uBase,uFoot;uniform vec4 uSh;
float h12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
return mix(mix(h12(i),h12(i+vec2(1.,0.)),u.x),mix(h12(i+vec2(0.,1.)),h12(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);
for(int i=0;i<5;i++){if(float(i)>=uOct)break;s+=a*vn(p);p=m*p;a*=.5;}return s;}
${glslRamp()}
void main(){
float fh=uCss.y-uFoot;vec2 px=vec2(v.x*uCss.x,v.y*uCss.y-uFoot);vec2 p=px/uUnit;float t=uT;
vec2 uv=vec2(v.x,max(px.y,0.)/fh);
float w=vn(p*.5+vec2(0.,-t*.25))+.5*vn(p*1.05+vec2(4.,-t*.42));
vec2 r=p+vec2((w-.75)*.85,0.);
float n=fbm(r*vec2(1.9,1.)+vec2(0.,-t*1.3));
float n2=fbm(r*vec2(3.9,2.05)+vec2(7.3,-t*2.45));
float f=n*.6+n2*.4;
float x=uv.x;
float env=uHeat*(uBase+.12*sin(x*5.3+t*.31)+.08*sin(x*12.7-t*.57));
env+=uFlare*.62*exp(-pow((x-uFX)*3.,2.));
float y=uv.y/max(env,.08);
float k=f*1.62-y*1.05-.27;
k+=(1.-smoothstep(0.,.1,uv.y))*.2*(.4+f);
vec2 d=(v-uSh.xy)/uSh.zw;k-=(1.-smoothstep(.55,1.35,length(d)))*.45;
k-=smoothstep(.82,1.,uv.y)*.6;
float c=smoothstep(.0,.6,k);
float top=1.-smoothstep(.55,1.,uv.y);
c+=max(0.,exp(-uv.y*3.2)-.04)*.088*uHeat*top*(1.-c);
c+=uFlare*.30*exp(-pow((x-uFX)*2.2,2.))*pow(1.-uv.y,3.)*(.75-.45*c);
if(px.y<0.)c=mix(.26,c,smoothstep(0.,1.,v.y*uCss.y/uFoot));
vec3 col=ramp(c);
gl_FragColor=vec4(col,clamp(max(col.r,max(col.g,col.b)),0.,1.));
}`;

/** The fragment shader's uniforms, in the order the engine looks them up. */
export const FIRE_UNIFORMS = ["uCss", "uT", "uHeat", "uFlare", "uFX", "uOct", "uUnit", "uBase", "uFoot", "uSh"] as const;

/** How far the canvas goes on under the flames' foot, CSS px: fire.css --fire-foot, the hero's extra height. */
export const FIRE_FOOT = 72;

/** The tongue width (CSS px) for a canvas `w` CSS px wide: an eighth of it, at least 105 and at most 190. */
export function fireUnit(w: number): number {
  return Math.min(190, Math.max(105, (Number.isFinite(w) ? w : 0) / 8));
}

/**
 * The flames' resting height (the envelope's base, as a share of the canvas's height before uHeat): taller on a phone,
 * where the canvas is narrower, so the tips sit 80 to 140 px under the hero's fuse at 440 px (measured at heat 1 in the
 * harness), and the prototype's 0.5 on a desktop.
 */
export function fireBase(w: number): number {
  return w < 700 ? 1.2 : 0.5;
}

export { fireShield, type FireBox } from "./shield.ts";
