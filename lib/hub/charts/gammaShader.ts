// The gamma page's art (joinswarm.ai/gamma; Jesus, Dec 21, 2026: "gamma site should have some sort of art like the burn
// site did"): a reactor core under the number, glowing the blue a real one does under water (Cherenkov light). Its rods
// are hexagons, Swarm's own shape. Pure: strings, numbers and small maths, no DOM; the engine is
// app/(swarm)/swarm/gamma/_components/GammaField.tsx and the share image design-lab/landing/gamma-og/render.mjs.
//
// One full-screen quad. A ray from the camera meets a field of hexagonal rods, each its own height, by stepping from
// cell to cell (uSteps of them at most, the governor's level): a rod's top is dark with a lit rim, its side is lit from
// below. Light falls off from the core's middle; over it are the water's haze, slow shafts and rising motes. A purchase
// sends a ring out over the rods (uPulse, seconds since). The rounded box uSh keeps the page's words on a dark ground.
// Output is premultiplied alpha, so the page's own ground shows where there is no light.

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

/**
 * Uniforms: uCss the canvas's CSS size (px); uT the time (s); uGlow the light's strength (gammaGlow); uPulse seconds since
 * the last purchase's ring began (large when none); uSteps the cells a ray may cross; uCam the camera (gammaCam: focal
 * length and horizon, px, height, the core's distance); uSh the dark box behind the words (centre and half sizes, 0 to 1, y up).
 */
export const GAMMA_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uCss;uniform float uT,uGlow,uPulse,uSteps;uniform vec4 uCam,uSh;
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h12(vec2(i,7.)),h12(vec2(i+1.,7.)),f);}
${glslRamp()}
const vec2 S=vec2(1.,1.7320508);
vec4 cell(vec2 p){vec4 c=floor(vec4(p,p-vec2(.5,.8660254))/S.xyxy)+.5;
vec4 h=vec4(p-c.xy*S,p-vec2(.5,.8660254)-c.zw*S);
return dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,p-h.xy):vec4(h.zw,p-h.zw);}
float ring(float r){float w=uPulse*7.5;return exp(-pow((r-w)*.62,2.))*exp(-uPulse*.75)*step(uPulse,8.);}
float tall(vec2 c,float r){float n=h12(floor(c*4.+.5));
return .34+.42*n+.26*sin(uT*(.35+n*.5)+n*40.)+.18*sin(c.x*.55+uT*.6)*cos(c.y*.45-uT*.4)+.8*ring(r);}
void main(){
vec2 px=vec2((v.x-.5)*uCss.x,v.y*uCss.y);
float F=uCam.x,hy=uCam.y,H=uCam.z,z0=uCam.w;
vec3 rd=vec3(px.x/F,(px.y-hy)/F,1.);
float L=0.;
// the highest a rod stands: rays start there, so none is spent on empty water
float TOP=1.24+.7*step(uPulse,3.);
if(rd.y<-.012){
float t=(H-TOP)/-rd.y,lit=0.;vec2 d=rd.xz;L=-1.;
for(int i=0;i<14;i++){
if(float(i)>=uSteps)break;
vec2 p=d*(t+.0006);vec4 c=cell(p);vec2 id=c.zw;
float r=length((id-vec2(0.,z0))*vec2(1.,.92));
float h=clamp(tall(id,r),.05,TOP);
lit=uGlow*(.95*exp(-r*r*.024)+1.5*exp(-r*r*.13))*(.62+.62*h12(floor(id*4.+9.5)))+1.3*ring(r)*exp(-r*.07);
float y=H+rd.y*t;
vec3 q=vec3(c.x,.5*c.x+.8660254*c.y,-.5*c.x+.8660254*c.y);
vec3 e=vec3(d.x,.5*d.x+.8660254*d.y,-.5*d.x+.8660254*d.y);
vec3 o=(sign(e)*.5-q)/(e+sign(e)*1e-5);
float dt=max(min(o.x,min(o.y,o.z)),0.)+.0006;
if(y<h){
float s=clamp(y/h,0.,1.);
L=lit*(.07+1.25*exp(-y*2.5)+.3*smoothstep(.82,1.,s));break;}
float y2=y+rd.y*dt;
if(y2<h){
float th=(H-h)/-rd.y;vec2 l=d*th-id;vec3 a=abs(vec3(l.x,.5*l.x+.8660254*l.y,-.5*l.x+.8660254*l.y));
float g=max(a.x,max(a.y,a.z)),w=max(.035,1.6*th/F);
float rim=smoothstep(.47-w*1.6,.47,g);
L=lit*(.075+.6*rim+.13*exp(-dot(l,l)*14.))+.06*rim*exp(-r*.12);break;}
t+=dt;}
// out of steps: the light between far rods
if(L<0.)L=lit*.42;
L*=smoothstep(.012,.075,-rd.y);
}
float cy=hy-H*F/z0;
vec2 g=vec2(px.x,px.y-cy);
float rx=6.6*F/z0;
float haze=exp(-length(g/vec2(rx*1.05,rx*(g.y>0.?.78:.42)))*1.75);
L+=uGlow*haze*.5*(1.-.5*min(L,1.));
float an=g.x/(g.y+rx*1.15);
float sh=vn(an*7.+uT*.11)*vn(an*15.-uT*.17+9.);
L+=uGlow*sh*.5*smoothstep(-.02*rx,.5*rx,g.y)*exp(-abs(an)*1.9)*exp(-max(g.y,0.)/(rx*1.25));
for(int k=0;k<2;k++){
float fk=float(k),sz=46.+30.*fk;
vec2 m=vec2(px.x+9.*sin(uT*.4+px.y*.012+fk*2.),px.y-uT*(17.+11.*fk))/sz+fk*17.3;
vec2 id=floor(m),f=fract(m)-.5;float n=h12(id);
vec2 o=(vec2(h12(id+3.1),h12(id+8.7))-.5)*.7;
float b=smoothstep(.62,1.,n)*exp(-dot(f-o,f-o)*sz*sz*.18/(1.+fk*1.4));
L+=uGlow*b*(.55+.45*sin(uT*2.+n*50.))*1.1*exp(-abs(g.x)/(rx*.9))*exp(-max(g.y,0.)/(rx*1.5))*smoothstep(0.,40.,g.y+30.);
}
vec2 s=(v-uSh.xy)/uSh.zw;s*=s;
L*=1.-.86*(1.-smoothstep(.75,2.8,dot(s,s)));
L*=smoothstep(1.,.82,v.y);
L=1.-exp(-L*1.32);
vec3 col=ramp(clamp(L*1.12,0.,1.));
col+=(h12(gl_FragCoord.xy)-.5)/255.;
col=max(col,0.);
gl_FragColor=vec4(col,clamp(max(col.r,max(col.g,col.b)),0.,1.));
}`;

export const GAMMA_UNIFORMS = ["uCss", "uT", "uGlow", "uPulse", "uSteps", "uCam", "uSh"] as const;

/**
 * The camera for a canvas `w` by `h` CSS px whose words end `below` px over its foot: [focal length, horizon, height,
 * the core's distance]. The rods start just under the words, and take 200 to 400 px.
 */
export function gammaCam(w: number, h: number, below: number): [number, number, number, number] {
  const F = Math.min(900, Math.max(560, w * 0.62 + 200));
  const horizon = Math.min(400, h * 0.6, Math.max(200, below + 14));
  return [F, horizon, (horizon * (w < 700 ? 9 : 9.6)) / F, 14];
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
  { scale: 0.4, steps: 6 },
  { scale: 0.55, steps: 8 },
  { scale: 0.75, steps: 10 },
  { scale: 0.9, steps: 12 },
] as const;

/** Buffer pixels per CSS px at a level: a sharp phone's small screen takes half as many again, or the rims go soft. */
export const gammaScale = (level: number, w: number, dpr: number): number => GAMMA_LEVELS[level].scale * (w < 700 && dpr >= 2 ? 1.5 : 1);

/** The still frame's time (reduced motion). */
export const GAMMA_STILL_T = 7.3;
