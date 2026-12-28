// The price page's art (joinswarm.ai/, Dec 28, 2026; Jesus of the candles that stood here: "looks terrible. Something more
// TAO would be appropriate"): TAO's own sign in polished metal over a dark mirror, and the subnets in orbit round it. The
// biggest carry their own mark (the picture of hiveShader.ts), edged green or red as their price moved in 24 hours; every
// other subnet is one small light in its color. The floor takes TAO's own day.
// Pure: strings, numbers and small maths, no DOM; the engine is app/(swarm)/swarm/price/_components/PriceField.tsx.
//
// The sign is a signed distance field, marched (a box test first, so only its own pixels and its mirror image cost).
// Units: the sign is 2 high, its middle at 0; the camera stands 6.4 away, where one unit is uU px.

import { HIVE_NETUIDS } from "./hiveShader.ts";

/** What the art needs of the day: the biggest subnets as [place in the picture, size 0 to 1, up], and all others as up or not. */
export type Orbit = { big: [slot: number, size: number, up: 0 | 1][]; rest: (0 | 1)[] };
export const ORBIT_BIG = 30;

/** From the page's own subnets: market cap, and the change over 24 hours. A subnet without both is not drawn. */
export function orbitOf(items: readonly { n: number; cap: number | null; open: boolean; day: number | null }[]): Orbit {
  const all = items.filter((x) => x.open && x.cap !== null && x.cap > 0 && x.day !== null).sort((a, b) => b.cap! - a.cap!);
  const top = all.length ? all[0].cap! : 1;
  const out: Orbit = { big: [], rest: [] };
  for (const x of all) {
    const up = x.day! >= 0 ? 1 : 0;
    const slot = HIVE_NETUIDS.indexOf(x.n) + 1;
    if (slot && out.big.length < ORBIT_BIG) out.big.push([slot, Math.round(Math.sqrt(x.cap! / top) * 100) / 100, up]);
    else out.rest.push(up);
  }
  return out;
}

/** The art's place in a canvas `w` wide and `h` high: px a unit, and the sign's middle from the top. */
export function taoPlace(w: number, h: number): { u: number; cy: number; wide: number } {
  const u = Math.max(48, Math.min(124, h * 0.3, w * 0.25));
  return { u, cy: h * 0.46, wide: Math.max(2, Math.min(7.5, w / 2 / u)) };
}

/** One thing's way round: how far out (x and z), its height, where it starts and how fast it goes. */
export type Lane = { x: number; z: number; y: number; at: number; v: number };
const depth = (x: number) => Math.min(x, 1.5 + 0.12 * x);

/** How many of the biggest fit without a crowd. */
export const bigShown = (wide: number, n: number): number => Math.min(n, Math.round(8 + wide * 3));

/** Lanes for the marks: three rings, evenly spaced on each, so that none runs into the next on its own ring. */
export function bigLanes(n: number, wide: number): Lane[] {
  return Array.from({ length: n }, (_, i) => {
    const r = i % 3;
    const x = [1.9, 2.1 + 0.22 * wide, 2.45 + 0.54 * wide][r];
    const on = Math.ceil((n - r) / 3);
    return { x, z: depth(x), y: -0.74 + 0.1 * Math.sin(i * 2.3), at: (Math.floor(i / 3) / on) * 2 * Math.PI + [0.35, 1.25, 0.8][r], v: [0.13, 0.095, 0.07][r] };
  });
}
/** And for the small lights, spread out to the page's edges. */
export function restLanes(n: number, wide: number): Lane[] {
  return Array.from({ length: n }, (_, i) => {
    const x = 1.7 + ((i + 0.5) / n) * wide * 1.15;
    return { x, z: depth(x) * 1.15, y: -0.85 + 0.6 * Math.abs(Math.sin(i * 1.7)), at: i * 2.39996 + 0.6, v: 0.3 / x ** 1.1 };
  });
}
/** A mark's half height, in units. */
export const bigSize = (size: number): number => 0.135 + 0.05 * size;

/** Vertices of the trails and lights that never change: the shader moves them. Seven numbers for the way, four for the look. */
export const TRAIL_ATTRS = [["aO", 4], ["aV", 3], ["aE", 4]] as const;
export const TRAIL_STRIDE = 11;
const SEGS = 14;
/** Trails as triangles: aO x, z, y, start; aV speed, length, how bright; aE place along it, the next place, side, up. */
export function trailData(ways: readonly { lane: Lane; up: 0 | 1; big: boolean }[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(ways.length * SEGS * 6 * TRAIL_STRIDE);
  let j = 0;
  for (const { lane: l, up, big } of ways) {
    const len = (big ? 1.5 : 0.9) / l.x;
    for (let s = 0; s < SEGS; s++) {
      for (const [k, side] of [[s, -1], [s, 1], [s + 1, -1], [s + 1, -1], [s, 1], [s + 1, 1]]) {
        out.set([l.x, l.z, l.y, l.at, l.v, len, big ? 0.8 : 0.5, k / SEGS, (k + 1) / SEGS, side, up], j);
        j += TRAIL_STRIDE;
      }
    }
  }
  return out;
}
/** The small lights' heads, one point each, in the same layout. */
export function headData(ways: readonly { lane: Lane; up: 0 | 1 }[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(ways.length * TRAIL_STRIDE);
  ways.forEach(({ lane: l, up }, i) => out.set([l.x, l.z, l.y, l.at, l.v, 0, 0.9, 0, 0, 0, up], i * TRAIL_STRIDE));
  return out;
}

export const MARK_ATTRS = [["aP", 4], ["aL", 3]] as const;
export const MARK_STRIDE = 7;
/** The marks where they are at `t`, the furthest first: x, y, z and half height; place in the picture, light, up. */
export function markData(big: Orbit["big"], lanes: readonly Lane[], t: number, out: Float32Array<ArrayBuffer>): number {
  const all = lanes.map((l, i) => {
    const a = l.at + t * l.v;
    return { x: Math.cos(a) * l.x, y: l.y + 0.05 * Math.sin(a + l.at), z: Math.sin(a) * l.z, m: big[i] };
  });
  all.sort((a, b) => a.z - b.z);
  let behind = 0;
  all.forEach((p, i) => {
    if (p.z < 0) behind++;
    out.set([p.x, p.y, p.z, bigSize(p.m[1]), p.m[0], Math.min(1, Math.max(0.1, 0.66 + p.z * 0.2)), p.m[2]], i * MARK_STRIDE);
  });
  return behind;
}

const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const CAM = "vec3 ro=vec3(0.,.62,6.4),w=normalize(-ro),u=normalize(cross(w,vec3(0.,1.,0.))),v=cross(u,w);";
/** The two lights of a day, Apple's green and red a little deeper, so that they stay themselves on bright metal. */
const DAY = "vec3 dayOf(float up){return mix(vec3(1.,.11,.13),vec3(.06,.80,.27),up);}";
const EDGE = "vec3 edgeOf(float up){return mix(vec3(1.,.26,.27),vec3(.19,.82,.35),up);}";

export const SIGN_VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
/** uC the sign's middle and uU a unit, in buffer px; uTop the canvas's height there; uT the time; uUp TAO's day, 1 up; uTick seconds since the price moved; uIn the art's start, 0 to 1. */
export const SIGN_UNIFORMS = ["uC", "uU", "uTop", "uT", "uUp", "uTick", "uIn"] as const;
export const SIGN_FS = `${HEAD}uniform vec2 uC;uniform float uU,uTop,uT,uUp,uTick,uIn;
const float FL=-1.06;
vec3 uDay;
${DAY}
float h12(vec2 q){vec3 r=fract(vec3(q.xyx)*.1031);r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);}
float bx(vec2 p,vec2 c,vec2 b){vec2 q=abs(p-c)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float cor(vec2 q,float r,float d){return q.x>0.&&q.y>0.?max(d,length(q)-r):d;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
// TAO's sign on its own 256 grid (docs.learnbittensor.org/media-assets): the bar, the stem and the stem's tail
float sgn(vec2 p){p=vec2(p.x*74.+127.5,129.-p.y*74.);
float a=bx(p,vec2(127.5,67.5),vec2(69.5,12.5));a=cor(vec2(84.,80.)-p,25.5,a);a=cor(p-vec2(171.,55.),25.5,a);
float s=bx(p,vec2(128.5,140.),vec2(13.5,63.));s=cor(vec2(p.x-115.,107.-p.y),27.,s);
float t=bx(p,vec2(136.5,190.),vec2(21.5,13.));t=max(t,20.-length(p-vec2(162.,180.)));
s=smin(s,t,3.);s=cor(vec2(142.-p.x,p.y-176.),27.,s);
return smin(a,s,5.)/74.;}
const float H=.2,R=.125;
float map(vec3 p){vec2 w=vec2(sgn(p.xy)+R,abs(p.z)-H+R);return length(max(w,0.))+min(max(w.x,w.y),0.)-R;}
// the studio round it: a wide light above with a soft edge, two tall ones, a thin one low in front, the day's light behind
vec3 env(vec3 d){
float top=smoothstep(.30,.62,d.y)*(1.-.55*smoothstep(.75,1.,d.y));
vec3 c=vec3(1.45,1.47,1.5)*top;
c+=vec3(1.7)*smoothstep(.16,.08,abs(d.x-.66))*smoothstep(-.55,-.2,d.y);
c+=vec3(1.05)*smoothstep(.12,.05,abs(d.x+.70))*smoothstep(-.55,-.1,d.y);
c+=vec3(.86,.88,.92)*smoothstep(.95,.1,abs(d.y-.12))*smoothstep(.45,1.,d.z);
c+=uDay*1.15*smoothstep(-.22,-.7,d.y);
return c+.03;}
// what a ray meets of the sign: its color and how much of the pixel it covers
vec4 hit(vec3 ro,vec3 rd,mat3 m){
ro=m*ro;rd=m*rd;rd+=step(abs(rd),vec3(1e-5))*2e-5;
vec3 iv=1./rd,n=-iv*ro,k=abs(iv)*vec3(1.,1.06,.24);float t0=max(max(n.x-k.x,n.y-k.y),n.z-k.z),t1=min(min(n.x+k.x,n.y+k.y),n.z+k.z);
if(t0>t1||t1<0.)return vec4(0.);
float t=max(t0,0.),d=1.,px=1./(6.4*uU),mn=9.,tm=t;
for(int i=0;i<48;i++){d=map(ro+rd*t);float e=d/(t*px);if(e<mn){mn=e;tm=t;}if(e<.12||t>t1)break;t+=d*.94;}
float cover=1.-smoothstep(.12,1.1,mn);
if(cover<=0.)return vec4(0.);
vec3 p=ro+rd*tm;vec2 e=vec2(.0035,-.0035);
vec3 N=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx))*m,V=-(rd*m),P=p*m;
float f=pow(1.-clamp(dot(N,V),0.,1.),5.),ao=smoothstep(-1.2,-.2,P.y);
vec3 c=env(normalize(reflect(-V,N)+vec3(P.x*.22,P.y*.2,0.)))*mix(.78,1.,f)*mix(.62,1.,ao);
c+=vec3(.1,.105,.11)*max(N.z,0.);
// a light that crosses it now and then
float s=P.x*.7+P.y*.45-mod(uT*.6,7.)+2.;
c+=.9*exp(-s*s*30.)*(.25+.75*max(N.z,0.));
c+=uDay*(.35*f+.7*exp(-uTick*1.6)*(.25+f));
return vec4(c,cover);}
void main(){
uDay=dayOf(uUp);
vec2 q=(gl_FragCoord.xy-uC)/uU;
${CAM}
vec3 rd=normalize(q.x*u+q.y*v+6.4*w);
float y=.42*sin(uT*.45),cy=cos(y),sy=sin(y);mat3 m=mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy);
vec4 s=hit(ro,rd,m);
vec2 g=q-vec2(0.,-.2);
vec3 col=uDay*.13*exp(-dot(g,g*vec2(.5,.9))*.6);
if(rd.y<0.&&s.a<1.){float t=(FL-ro.y)/rd.y;vec3 p=ro+rd*t;float r=length(p.xz),nr=smoothstep(26.,7.,t);
vec4 k=hit(p+vec3(0.,.002,0.),reflect(rd,vec3(0.,1.,0.)),m);
vec3 fc=uDay*(.4*exp(-r*r*.42)+.15*exp(-r*.7));
// the ring that runs out over the floor when the price moves
fc+=uDay*step(uTick,4.)*.6*exp(-pow((r-1.-uTick*2.2)*2.4,2.))*exp(-uTick*.9);
vec2 f=p.xz*vec2(1.5,2.4);
fc*=1.-.7*exp(-dot(f,f)*2.)*(1.-k.a);
col=mix(col,fc,nr);
col=mix(col,k.rgb*.34*exp(-max(p.z,0.)*.5),k.a*nr*.8);}
col=mix(col,s.rgb,s.a);
col=(1.-exp(-col*1.5))*uIn;
// it is gone before the words above it
float air=smoothstep(0.,40.,(uTop-gl_FragCoord.y)*(100./uU));
col=max(col*air+(h12(gl_FragCoord.xy)-.5)/255.,0.);
gl_FragColor=vec4(col,max(clamp(max(max(col.r,col.g),col.b),0.,1.),s.a*uIn*air));}`;

const VIEW = `uniform vec2 uRes,uC;uniform float uU,uT,uFar;vec3 ro,w,u,v;void cam(){ro=vec3(0.,.62,6.4);w=normalize(-ro);u=normalize(cross(w,vec3(0.,1.,0.)));v=cross(u,w);}
vec3 way(vec4 o,float a){return vec3(cos(a)*o.x*uFar,o.z+.05*sin(a+o.w),sin(a)*o.y);}
vec3 scr(vec3 p){p-=ro;float z=dot(p,w);return vec3(uC+vec2(dot(p,u),dot(p,v))/z*6.4*uU,z);}`;

/** uRes the buffer, uC and uU as above, uT the time, uFar how far out everything still is at the start, uPx buffer px a CSS px, uSide 1 draws what is before the sign and -1 what is behind it. */
export const TRAIL_UNIFORMS = ["uRes", "uC", "uU", "uT", "uFar", "uPx", "uSide", "uIn"] as const;
export const TRAIL_VS = `attribute vec4 aO,aE;attribute vec3 aV;varying vec4 c;varying vec2 e;uniform float uPx;
${VIEW}
void main(){cam();float a=aO.w+uT*aV.x;vec3 p=way(aO,a-aE.x*aV.y),n=way(aO,a-aE.y*aV.y);
vec2 s=scr(p).xy,d=normalize(scr(n).xy-s+1e-4);float k=uPx*1.1+1.;s+=vec2(-d.y,d.x)*aE.z*k;
gl_Position=vec4(s/uRes*2.-1.,0.,1.);
c=vec4(mix(vec3(1.,.26,.28),vec3(.19,.88,.38),aE.w),aV.z*pow(1.-aE.x,1.6)*clamp(.62+p.z*.2,.1,1.));e=vec2(aE.z*k,p.z);}`;
export const TRAIL_FS = `${HEAD}varying vec4 c;varying vec2 e;uniform float uPx,uSide,uIn;
void main(){if(e.y*uSide<0.)discard;gl_FragColor=vec4(c.rgb*c.a*smoothstep(uPx*.55+.9,uPx*.55-.3,abs(e.x))*uIn,0.);}`;
export const HEAD_VS = `attribute vec4 aO,aE;attribute vec3 aV;varying vec4 c;varying vec2 e;uniform float uPx;
${VIEW}
void main(){cam();vec3 p=way(aO,aO.w+uT*aV.x),s=scr(p);gl_Position=vec4(s.xy/uRes*2.-1.,0.,1.);
float px=clamp(.45*uU/s.z,9.*uPx,16.*uPx);gl_PointSize=px;
c=vec4(mix(vec3(1.,.26,.28),vec3(.19,.88,.38),aE.w),aV.z*clamp(.62+p.z*.2,.1,1.));e=vec2(px,p.z);}`;
export const HEAD_FS = `${HEAD}varying vec4 c;varying vec2 e;uniform float uSide,uIn;
void main(){float r=length(gl_PointCoord*2.-1.);if(r>1.||e.y*uSide<0.)discard;
float aa=2./e.x,k=smoothstep(.2+aa,.2-aa,r);
gl_FragColor=vec4(mix(c.rgb,vec3(1.),.62)*k+c.rgb*pow(1.-r,3.)*.42,k)*c.a*uIn;}`;

export const MARK_UNIFORMS = ["uRes", "uC", "uU", "uT", "uFar", "uTex", "uIn"] as const;
export const MARK_VS = `attribute vec4 aP;attribute vec3 aL;varying vec3 l;varying vec2 z;
${VIEW}
void main(){cam();vec3 s=scr(vec3(aP.x*uFar,aP.yz));gl_Position=vec4(s.xy/uRes*2.-1.,0.,1.);
float px=aP.w*6.4/s.z*uU*2.;gl_PointSize=px;l=aL;float x=s.x/uRes.x;z=vec2(px,smoothstep(0.,.05,min(x,1.-x)));}`;
export const MARK_FS = `${HEAD}varying vec3 l;varying vec2 z;uniform sampler2D uTex;uniform float uIn;
${EDGE}
void main(){vec2 q=gl_PointCoord*2.-1.;float aa=2.4/z.x;vec2 p=abs(q);
float h=max(p.x,p.y*.866+p.x*.5)/.86;
float body=smoothstep(1.,1.-aa,h);if(body<=0.)discard;
float rim=smoothstep(.86-aa*.6,.86+aa*.6,h);
vec3 col=mix(vec3(.05,.052,.058),vec3(.135,.14,.15),smoothstep(.7,-.8,q.y));
float n=floor(l.x+.5);vec2 at=(vec2(mod(n,10.),floor(n/10.))+.5+clamp(q*.78,-.48,.48))/10.;
col=mix(col,vec3(.97),texture2D(uTex,at).r*(1.-rim));
col=mix(col,edgeOf(l.z)*(.55+.6*smoothstep(.6,-.9,q.y)),rim);
gl_FragColor=vec4(col*l.y,1.)*body*z.y*uIn;}`;

/** Buffer px per CSS px at the governor's four levels, never more than the screen has. */
export const taoScale = (level: number, w: number, dpr: number): number => Math.min(dpr, [0.75, 1, 1.4, 1.8][level] * (w < 700 && dpr >= 2 ? 1.1 : 1));
/** The time of the one still frame under reduced motion. */
export const TAO_STILL_T = 9;
