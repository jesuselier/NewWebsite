// The Venice page's art (joinswarm.ai/venice; Jesus, Dec 28, 2026: "similar art style to our burn for TAO"): the burns
// page's kind of fire, here in Venetian red, standing on a dark lagoon that carries its light. Each burn drops into the
// water: a ring spreads from it, the reflection breaks along the ring, and the flames over it flare.
// Pure: strings, numbers and small maths, no DOM; the engine is app/(swarm)/swarm/venice/_components/VeniceField.tsx and
// the share image design-lab/landing/venice-og/render.mjs.
//
// One full-screen quad. Over the waterline (uWater, CSS px from the foot) the flames: two warped value-noise fbm calls,
// as the burns page's, on this page's own ramp. Under it the same flames upside down, read through moving ripples that
// lie flatter towards the horizon, broken into streaks and dimmer towards the viewer, until the water is the page's own
// ground at the canvas's foot, so there is no edge. The ellipse uSh keeps the light off the words. Output is premultiplied
// alpha.

/** The fire's colours, coolest first: wine, Venetian red, coral, white-hot. Never gold, never the burns page's orange. */
export const VENICE_RAMP = ["#22040A", "#4C0812", "#80101D", "#B81B29", "#DE2F36", "#F8574A", "#FF917E", "#FFD2C4", "#FFF5F0"] as const;
/** Where each VENICE_RAMP stop sits on the shader's heat (0 is none, transparent black). */
export const VENICE_RAMP_AT = [0.12, 0.25, 0.37, 0.51, 0.62, 0.745, 0.87, 0.945, 1] as const;

const f3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const vec3 = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `vec3(${f3(((n >> 16) & 255) / 255)},${f3(((n >> 8) & 255) / 255)},${f3((n & 255) / 255)})`;
};

/** The ramp in GLSL: one clamped mix per stop, so a colour is always between two neighbours. */
function glslRamp(): string {
  let s = "vec3 ramp(float x){vec3 c=vec3(0.);";
  let at = 0;
  VENICE_RAMP.forEach((hex, i) => {
    s += `c=mix(c,${vec3(hex)},clamp((x-${f3(at)})/${f3(VENICE_RAMP_AT[i] - at)},0.,1.));`;
    at = VENICE_RAMP_AT[i];
  });
  return s + "return c;}";
}

export const VENICE_VS = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";

/** Rings on the water at once, and how long one is seen (s). */
export const VENICE_RINGS = 5;
export const VENICE_RING_S = 5;

/**
 * Uniforms: uCss the canvas's CSS size (px); uT the time (s); uHeat how high the flames stand (veniceHeat); uOct the
 * noise's octaves (the governor's level); uUnit a tongue's width (CSS px); uWater the water's height (CSS px); uSh the
 * dark ellipse behind the words (centre and radii, 0 to 1, y up); uR the rings: x (CSS px), depth (0 at the horizon, 1 at
 * the foot), age (s; negative for none) and size (0 to 1).
 */
export const VENICE_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uCss;uniform float uT,uHeat,uOct,uUnit,uWater;uniform vec4 uSh;uniform vec4 uR[${VENICE_RINGS}];
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h12(i),h12(i+vec2(1.,0.)),f.x),mix(h12(i+vec2(0.,1.)),h12(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);
for(int i=0;i<5;i++){if(float(i)>=uOct)break;s+=a*vn(p);p=m*p;a*=.5;}return s;}
${glslRamp()}
// the flames' heat at q: CSS px from the middle of the waterline, y up
float fire(vec2 q){
float fh=uCss.y-uWater;vec2 p=q/uUnit;float t=uT,x=q.x/uCss.x+.5,y=max(q.y,0.)/fh;
float w=vn(p*.5+vec2(0.,-t*.22))+.5*vn(p*1.05+vec2(4.,-t*.38));
vec2 r=p+vec2((w-.75)*.85,0.);
float f=fbm(r*vec2(1.9,.95)+vec2(0.,-t*1.15))*.6+fbm(r*vec2(3.9,1.95)+vec2(7.3,-t*2.2))*.4;
float env=uHeat*(1.+.24*sin(x*5.3+t*.27)+.16*sin(x*12.7-t*.5));
for(int i=0;i<${VENICE_RINGS};i++){vec4 g=uR[i];if(g.z<0.)continue;
env+=.42*g.w*smoothstep(0.,.18,g.z)*exp(-g.z*1.5)*exp(-pow((x-g.x/uCss.x)*max(3.,uCss.x/260.),2.));}
float k=f*1.62-y/max(env,.05)*1.02-.27+(1.-smoothstep(0.,.1,y))*.2*(.4+f);
float c=smoothstep(0.,.9,k);
return c+max(0.,exp(-y*3.4)-.04)*.1*(1.-c);}
void main(){
vec2 px=vec2((v.x-.5)*uCss.x,v.y*uCss.y-uWater);
vec2 e=(v-uSh.xy)/uSh.zw;float dark=1.-smoothstep(.62,1.4,length(e));
float c=0.;
if(px.y>=0.){
c=fire(px);
c-=dark;
c*=1.-smoothstep(.8,1.,v.y);
// embers: slow, few, over the flames
for(int j=0;j<2;j++){float f=float(j),sz=46.+30.*f;
vec2 m=vec2(px.x+10.*sin(uT*.5+px.y*.012+f*2.),px.y-uT*(30.+18.*f))/sz+f*17.3;
vec2 id=floor(m),u=fract(m)-.5;float a=h12(id);u-=(vec2(h12(id+3.1),h12(id+8.7))-.5)*.7;
c+=(1.-dark)*smoothstep(.6,1.,a)*exp(-dot(u,u)*sz*sz*.2/(1.+f))*.85*(.6+.4*sin(uT*2.6+a*50.))*exp(-px.y/(uCss.y*.42));}
}else{
float d=-px.y/uWater,z=1./(.12+d),s=.25+d;
// the swell, in the water's own plane, so it lies flat at the horizon and opens towards the viewer
vec2 g=vec2(px.x*z*.011,z*2.4);
float n1=vn(g*vec2(.5,1.1)+vec2(uT*.16,uT*.4))-.5,n2=vn(g*vec2(1.1,2.3)+vec2(-uT*.24,uT*.7)+9.)-.5,n3=(vn(g*vec2(2.6,4.6)+vec2(uT*.3,-uT*.95)+23.)-.5)*smoothstep(.02,.2,d);
float sx=(n1*54.+n2*38.+n3*16.)*s,sy=(n1*96.+n2*74.+n3*44.)*s,lit=0.;
for(int i=0;i<${VENICE_RINGS};i++){vec4 r=uR[i];if(r.z<0.)continue;
vec2 q=vec2(px.x+uCss.x*.5-r.x,(px.y+r.y*uWater)*3.4);float l=length(q),R=6.+r.z*(46.+44.*r.w);
float a=(l-R)/(7.+5.*r.z),b=sin(a*2.2)*exp(-a*a*.5)*exp(-r.z*.62)*smoothstep(0.,.12,r.z)*(.4+.6*r.w);
sx+=b*26.*q.x/max(l,1.);sy+=b*34.;lit+=max(b,0.);}
float up=-px.y*(uCss.y-uWater)*uHeat*.82/uWater+sy;
c=fire(vec2(px.x+sx,abs(up)));
// broken into streaks, and dimmer towards the viewer
float br=vn(vec2(px.x*z*.012+n1*2.,z*5.+uT*.45))*.62+vn(vec2(px.x*z*.03,z*11.-uT*.7)+4.)*.38;
c*=mix(1.,smoothstep(.24,.6,br),.2+.55*d)*(.84-.3*d);
c+=lit*(.52+.4*c)*(1.-.4*d);
// a dark line where the fire meets the water, then the water's end in the page's own ground
c*=smoothstep(0.,3.,-px.y)*.35+.65;
c*=1.-smoothstep(.5,1.,d);
}
vec3 col=ramp(clamp(c,0.,1.));
col+=(h12(gl_FragCoord.xy)-.5)/255.*step(.004,c);
col=max(col,0.);
gl_FragColor=vec4(col,clamp(max(col.r,max(col.g,col.b)),0.,1.));
}`;

export const VENICE_UNIFORMS = ["uCss", "uT", "uHeat", "uOct", "uUnit", "uWater", "uSh", "uR"] as const;

/** A tongue's width (CSS px) on a canvas `w` CSS px wide: the burns page's rule. */
export const veniceUnit = (w: number): number => Math.min(180, Math.max(104, w / 8));

/** The water's height (CSS px) on a canvas `w` by `h` CSS px: lower on a wide one, where the small numbers come further down. */
export const veniceWater = (h: number, w = 0): number => Math.round(w >= 900 ? Math.min(180, Math.max(120, h * 0.15)) : Math.min(200, Math.max(140, h * 0.21)));

/**
 * How high the flames stand, as a share of the canvas over the water: up to the words' foot, which is `below` CSS px over
 * the canvas's foot. On a wide canvas (`w`) they stand up on both sides of the words, which the dark ellipse keeps clear.
 */
export function veniceHeat(h: number, below: number, w = 0): number {
  const water = veniceWater(h, w);
  const over = h - water;
  const room = Math.max(120, below - water);
  return over > 0 ? Math.min(1.5, Math.max(w >= 900 ? 1.15 : 0, (room / over) * 1.95)) : 0.6;
}

/** The governor's levels, worst first (fireGovernor.ts decides which): buffer pixels per CSS px, and the noise's octaves. */
export const VENICE_LEVELS = [
  { scale: 0.3, oct: 3 },
  { scale: 0.42, oct: 3 },
  { scale: 0.6, oct: 4 },
  { scale: 0.8, oct: 5 },
] as const;

/** The still frame's time (reduced motion), and its one ring. */
export const VENICE_STILL_T = 11.2;
