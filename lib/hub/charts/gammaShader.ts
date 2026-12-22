// The gamma page's art (joinswarm.ai/gamma; Jesus, Dec 21, 2026: "gamma site should have some sort of art like the burn
// site did", then "on phone the gamma website isn't centered, make it satisfying to see like the burn one"): a glowing
// core on the page's centre line, and around it a floor of hexagons, Swarm's own shape, that rises and settles in rings.
// Pure: strings, numbers and small maths, no DOM; the engine is app/(swarm)/swarm/gamma/_components/GammaField.tsx and
// the share image design-lab/landing/gamma-og/render.mjs.
//
// One full-screen quad. The camera looks down at the floor, the core's rod in the exact middle of the screen, and every
// rod's height and light depend only on its distance from the core, so left and right are mirror images at every moment
// (only the mist and the small sparks drift freely). A ray steps from cell to cell (uSteps at most, the governor's level) until it meets a
// rod: a dark glass top with a lit rim, or a side lit from its upper edge. Every GAMMA_BEAT seconds the core sends out a
// ring; a new block and a purchase send a taller one (uPulse, seconds since), and a touch one of its own from where it fell (uTap).
// Light climbs from the core up the centre line, and a thinner mist of it off the floor, as soft at its edges as the
// burns page's flames, so the floor melts into the dark under the words and has no edge there (Jesus, Dec 22, 2026: "it's
// the color on the text and the way it blends with the fire"). The rounded box uSh keeps the words on a dark ground. Output is
// premultiplied alpha, so the page's own ground shows where there is no light.

/** The glow's colours, dimmest first: the hub's blue ramp carried down to the page's ground and up to white. */
export const GAMMA_RAMP = ["#050D1C", "#0A2347", "#164A85", "#2D74BE", "#579DE2", "#A6D2FA", "#F1F9FF"] as const;
/** Where each GAMMA_RAMP stop sits on the shader's light (0 is none, transparent black). */
export const GAMMA_RAMP_AT = [0.08, 0.2, 0.36, 0.52, 0.68, 0.86, 1] as const;

const f3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const vec3 = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `vec3(${f3(((n >> 16) & 255) / 255)},${f3(((n >> 8) & 255) / 255)},${f3((n & 255) / 255)})`;
};

/** The ramp in GLSL: one clamped mix per stop, so a colour is always between two neighbours. */
function glslRamp(): string {
  let s = "vec3 ramp(float x){vec3 c=vec3(0.);";
  let at = 0;
  GAMMA_RAMP.forEach((hex, i) => {
    s += `c=mix(c,${vec3(hex)},clamp((x-${f3(at)})/${f3(GAMMA_RAMP_AT[i] - at)},0.,1.));`;
    at = GAMMA_RAMP_AT[i];
  });
  return s + "return c;}";
}

export const GAMMA_VS = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";

/** Seconds from one ring to the next: slow enough to rest the eye on, far under any flashing. */
export const GAMMA_BEAT = 2.4;
/** The floor's touches kept at once. */
export const GAMMA_TAPS = 3;

/**
 * Uniforms: uCss the canvas's CSS size (px); uT the time (s); uGlow the light's strength (gammaGlow); uPulse seconds since
 * the last block's or purchase's ring began (large when none); uSteps the cells a ray may cross; uCam the camera (gammaCam); uTap the
 * last touches (place on the floor, seconds since); uSh the dark box behind the words (centre and half sizes, 0 to 1, y up).
 */
export const GAMMA_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uCss;uniform float uT,uGlow,uPulse,uSteps;uniform vec4 uCam,uSh;uniform vec3 uTap[${GAMMA_TAPS}];
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h12(i),h12(i+vec2(1.,0.)),f.x),mix(h12(i+vec2(0.,1.)),h12(i+1.),f.x),f.y);}
${glslRamp()}
const vec2 S=vec2(1.,1.7320508);
vec4 cell(vec2 p){vec4 c=floor(vec4(p,p-vec2(.5,.8660254))/S.xyxy)+.5;
vec4 h=vec4(p-c.xy*S,p-vec2(.5,.8660254)-c.zw*S);
return dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,p-h.xy):vec4(h.zw,p-h.zw);}
float hexd(vec2 p){p=abs(p);return max(p.x,.5*p.x+.8660254*p.y);}
// a ring passing: up quickly, down slowly (g: seconds since it arrived)
float bump(float g){return smoothstep(0.,.32,g)*(1.-smoothstep(.36,1.4,g));}
// the rod at c: its height and its light; where rings meet, the tallest and the brightest stand
vec2 rod(vec2 c){float d=mix(hexd(c),length(c),.25);
float w=bump(mod(uT-d*.2,${f3(GAMMA_BEAT)}));
float p=bump(uPulse-d*.11)*exp(-d*.03);
// the light thins out towards the screen's sides, so the floor ends in the dark and not at an edge
float R=uCss.x*.5*uCam.w/uCam.x,far=exp(-d*d*1.15/(R*R));
float h=max(1.3*w*exp(-d*.06),1.9*p),l=max(1.35*uGlow*w*far,1.4*p*sqrt(far));
for(int i=0;i<${GAMMA_TAPS};i++){vec3 k=uTap[i];if(k.z<3.){float e=hexd(c-k.xy);float q=bump(k.z-e*.14)*exp(-e*.12);h=max(h,1.5*q);l=max(l,1.45*q);}}
return vec2(.3+h,l+uGlow*(.34*far*exp(-d*.07)+.5*exp(-d*d*.6)));}
// a rod's top at l from its middle, in light b; w is a pixel's width there
float top(vec2 l,float b,float w){vec3 a=abs(vec3(l.x,.5*l.x+.8660254*l.y,-.5*l.x+.8660254*l.y));
float rim=smoothstep(.45-max(.05,2.3*w),.475,max(a.x,max(a.y,a.z)));
return b*(.1+1.05*rim+.24*exp(-dot(l,l)*9.))+.04*rim;}
void main(){
vec2 px=vec2((v.x-.5)*uCss.x,v.y*uCss.y);
float F=uCam.x,cy=uCam.y,k=uCam.z,z0=uCam.w,H=k*z0;
// behind the words, and at the canvas's top, no light: nothing is drawn there at all. The floor comes up out of that dark
// slowly (lamp); the light rising off it reaches nearer to the words (air)
vec2 s=(v-uSh.xy)/uSh.zw;s*=s;
float e4=dot(s,s),top1=smoothstep(1.,.8,v.y),air=smoothstep(.8,3.4,e4)*top1,lamp=smoothstep(.9,6.5,e4)*top1;
if(air<.004){gl_FragColor=vec4(0.);return;}
vec3 rd=vec3(px.x/F,(px.y-cy)/F-k,1.);
float L=0.;
if(rd.y<-.05){
// the highest a rod stands: rays start there, so none is spent on empty air
float TOP=1.65+.6*step(uPulse,4.)+.2*step(min(uTap[0].z,min(uTap[1].z,uTap[2].z)),3.);
float t=(H-TOP)/-rd.y,lit=0.,edge=0.;vec2 d=rd.xz;L=-1.;
for(int i=0;i<16;i++){
if(float(i)>=uSteps)break;
vec2 p=d*(t+.0006)-vec2(0.,z0);vec4 c=cell(p);vec2 r=rod(c.zw);float h=min(r.x,TOP);lit=r.y;
float y=H+rd.y*t;
vec3 q=vec3(c.x,.5*c.x+.8660254*c.y,-.5*c.x+.8660254*c.y);
vec3 e=vec3(d.x,.5*d.x+.8660254*d.y,-.5*d.x+.8660254*d.y);
vec3 o=(sign(e)*.5-q)/(e+sign(e)*1e-5);
float dt=max(min(o.x,min(o.y,o.z)),0.)+.0006;
if(y<h){L=lit*(.12+1.15*exp(-(h-y)*1.7));break;}
if(y+rd.y*dt<h){
float th=(H-h)/-rd.y;L=top(d*th-vec2(0.,z0)-c.zw,lit,th/F);break;}
// a ray that only just clears a rod's far edge takes some of that edge's light: no stairs along it
edge=max(edge,lit*1.1*(1.-smoothstep(0.,1.8*t/F,y+rd.y*dt-h)));
t+=dt;}
// out of steps: the ray was over rods at rest, so it falls on one of those
if(L<0.){float th=(H-.3)/-rd.y;vec4 c=cell(d*th-vec2(0.,z0));L=top(c.xy,rod(c.zw).y,th/F);}
L=max(L,edge)*lamp;
}
// the core's own light, in rods from its middle: a halo, and plasma climbing the centre line
vec2 g=vec2(px.x,px.y-cy)*z0/F;
float beat=bump(mod(uT,${f3(GAMMA_BEAT)})),ax=abs(g.x),up=max(g.y,0.);
float r=length(g*vec2(1.,g.y>0.?.8:1.25));
L+=air*uGlow*((.16+.2*beat)*exp(-r*r*.45)+(.24+.1*beat)*exp(-r*.36));
float n=vn(vec2(ax*1.6-uT*.35,up*.7-uT*2.3))*.6+vn(vec2(ax*3.2-uT*.5,up*1.5-uT*3.7))*.4;
float bw=.5+.13*up;
L+=air*uGlow*(.7+.3*beat)*exp(-ax*ax/(bw*bw))*smoothstep(-.4,.5,g.y)*exp(-up*.17)*smoothstep(.2,.74,n+.3*exp(-up*.5));
// and thinner, wider, off the floor around it, as soft at its edges as a flame
vec2 m1=vec2(g.x*.5+.9*(vn(vec2(g.x*.45+7.,up*.4-uT*.9))-.5),up*.3-uT*.95);
float mist=vn(m1)*.62+vn(m1*2.3+vec2(4.,-uT*.7))*.38,mw=2.2+.42*up;
L+=air*uGlow*(.5+.3*beat)*exp(-ax*ax/(mw*mw))*smoothstep(-1.2,1.6,g.y)*exp(-up*.12)*smoothstep(.3,.86,mist);
for(int j=0;j<2;j++){
float f=float(j),sz=40.+26.*f;
vec2 m=vec2(px.x+8.*sin(uT*.6+px.y*.014+f*2.),px.y-uT*(38.+22.*f))/sz+f*17.3;
vec2 id=floor(m),u=fract(m)-.5;float a=h12(id);
u-=(vec2(h12(id+3.1),h12(id+8.7))-.5)*.7;
L+=air*uGlow*smoothstep(.45,1.,a)*exp(-dot(u,u)*sz*sz*.16/(1.+f*1.4))*1.6*(.6+.4*sin(uT*3.+a*50.))*exp(-ax*.14-up*.05)*smoothstep(-3.,1.,g.y);
}
L=1.-exp(-L*1.35);
vec3 col=ramp(clamp(L*1.12,0.,1.));
col+=(h12(gl_FragCoord.xy)-.5)/255.;
col=max(col,0.);
gl_FragColor=vec4(col,clamp(max(col.r,max(col.g,col.b)),0.,1.));
}`;

export const GAMMA_UNIFORMS = ["uCss", "uT", "uGlow", "uPulse", "uSteps", "uCam", "uSh", "uTap"] as const;

export type GammaCam = [number, number, number, number];

/**
 * The camera for a canvas `w` CSS px wide whose words end `below` px over its foot: [focal length, the core's height over
 * the foot, how steeply it looks down, the core's distance in rods]. The core stands midway between the words and the
 * foot; a rod there is 36 px wide on a phone and 50 on a desk.
 */
export function gammaCam(w: number, below: number): GammaCam {
  const phone = w < 700;
  const F = phone ? 620 : 1000;
  return [F, Math.min(phone ? 230 : 250, Math.max(105, below * 0.47)), phone ? 0.82 : 0.7, F / (phone ? 36 : 50)];
}

/** Where a touch at `x` px from the centre line and `y` px over the canvas's foot falls on the floor, in rods from the core. */
export function gammaFloor([F, cy, k, z0]: GammaCam, x: number, y: number): [number, number] {
  const t = (k * z0 - 0.3) / Math.max(0.05, k - (y - cy) / F);
  return [(x / F) * t, t - z0];
}

/** How bright the core is: 1 at the usual pace, up to 1.2 when the last 7 days beat the days before, down to 0.85. */
export function gammaGlow(days: readonly number[]): number {
  const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  if (days.length < 14) return 1;
  const was = mean(days.slice(0, -7));
  return was > 0 ? Math.min(1.2, Math.max(0.85, 0.8 + 0.2 * (mean(days.slice(-7)) / was))) : 1;
}

/** The governor's levels, worst first (fireGovernor.ts decides which): buffer pixels per CSS px, and cells a ray crosses. */
export const GAMMA_LEVELS = [
  { scale: 0.45, steps: 10 },
  { scale: 0.6, steps: 12 },
  { scale: 0.8, steps: 14 },
  { scale: 1, steps: 16 },
] as const;

/** Buffer pixels per CSS px at a level: a sharp phone's small screen takes half as many again, or the rims go soft. */
export const gammaScale = (level: number, w: number, dpr: number): number => GAMMA_LEVELS[level].scale * (w < 700 && dpr >= 2 ? 1.5 : 1);

/** The still frame's time (reduced motion). */
export const GAMMA_STILL_T = 8.45;
