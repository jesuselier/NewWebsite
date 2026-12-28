// The price page's art (joinswarm.ai/, Dec 28, 2026; Jesus: "I'd want the Bittensor price watch to look like the gamma,
// burn pages / Design wise"): TAO's real daily candles as a river of light. The oldest is far away at the horizon, each
// day comes nearer, and the last 24 hours stand in front, in the middle of the page, over their reflection. Green when a day closed
// higher, red when lower; the ground takes the last 24 hours' color.
// Pure: strings, numbers and small maths, no DOM; the engine is app/(swarm)/swarm/price/_components/PriceField.tsx.
//
// Two programs. The ground (one full-screen quad): a pool of light under today's candle, the ring that runs out from it,
// a thin mist and a few sparks. The candles: one quad each for the light on the floor, the reflection and the candle, a
// few hundred triangles in all, each pixel a rounded box and a line, so the art stays sharp and light on a phone.
// One light runs down the river when the page opens (uIn, the candles stand up as it passes) and a smaller one runs up it
// from today's candle when the price moves (uTick); nothing else moves but the mist, the sparks and today's own candle.

import type { ArtBar } from "../taoPrice";

/** The two lights, dimmest first: from the page's ground through Apple's green and red to white. */
export const PRICE_UP = ["#041208", "#0B3A1C", "#168038", "#30D158", "#A3F0BA", "#F3FFF6"] as const;
export const PRICE_DN = ["#160506", "#4A1012", "#A3242A", "#FF4245", "#FFAFA6", "#FFF5F3"] as const;
const AT = [0.08, 0.24, 0.44, 0.64, 0.86, 1] as const;

const f3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const vec3 = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `vec3(${f3(((n >> 16) & 255) / 255)},${f3(((n >> 8) & 255) / 255)},${f3((n & 255) / 255)})`;
};
/** A light's color in GLSL: one clamped mix a stop, so it is always between two neighbours. */
function ramp(name: string, stops: readonly string[]): string {
  let s = `vec3 ${name}(float x){vec3 c=vec3(0.);`;
  let at = 0;
  stops.forEach((hex, i) => {
    s += `c=mix(c,${vec3(hex)},clamp((x-${f3(at)})/${f3(AT[i] - at)},0.,1.));`;
    at = AT[i];
  });
  return s + "return c;}";
}

const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uCss;uniform vec4 uSh;
${ramp("rampUp", PRICE_UP)}
${ramp("rampDn", PRICE_DN)}
vec3 lit(float x,float up){x=clamp(x,0.,1.);return mix(rampDn(x),rampUp(x),up);}
// how much light may be at a place: none behind the words, and it thins out to the sides of the screen
float room(vec2 p){vec2 v=p/uCss,s=(v-uSh.xy)/uSh.zw;s*=s;
return smoothstep(.9,3.6,dot(s,s))*smoothstep(1.,.82,v.y)*smoothstep(0.,.14,v.x)*smoothstep(0.,.14,1.-v.x);}
`;

export const GROUND_VS = "attribute vec2 a;varying vec2 p;uniform vec2 uCss;void main(){p=(a*.5+.5)*uCss;gl_Position=vec4(a,0.,1.);}";

/**
 * Uniforms: uCss the canvas's CSS size (px); uSh the dark box behind the words (shield.ts); uT the time (s); uNow
 * today's candle on the floor (px from the left and the foot, and one unit there in px); uSky the horizon's height (px);
 * uUp 1 when TAO is up over 24 hours; uGlow the light's strength; uTick seconds since the price moved.
 */
export const GROUND_FS = `${HEAD}varying vec2 p;
uniform float uT,uSky,uUp,uGlow,uTick;uniform vec3 uNow;
float h12(vec2 q){vec3 r=fract(vec3(q.xyx)*.1031);r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);}
float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
return mix(mix(h12(i),h12(i+vec2(1.,0.)),f.x),mix(h12(i+vec2(0.,1.)),h12(i+1.),f.x),f.y);}
void main(){
float air=room(p);
if(air<.004){gl_FragColor=vec4(0.);return;}
float U=uNow.z;vec2 d=(p-uNow.xy)/U;
// the floor, seen flat: a step away from the eye is less of the screen the nearer it is to the horizon
float down=max(uSky-p.y,1.),z=(uSky-uNow.y)/down;
vec2 g=vec2(d.x*z,(z-1.)*2.6);
float r=length(g),fl=step(p.y,uSky);
float L=fl*(.22*exp(-r*r*1.4)+.17*exp(-r*1.15)*smoothstep(.0,.25,down/uSky));
// the light over today's candle, and the mist that climbs out of it
float up=max(d.y,0.),ax=abs(d.x);
L+=.17*exp(-(ax*ax*.6+pow(d.y-.6,2.)*.45));
// a thread of it runs straight up, as the core's does on the gamma page
L+=(.34*exp(-ax*ax*900.)+.12*exp(-ax*ax*26.))*exp(-up*.62)*smoothstep(-.05,.25,d.y);
vec2 m=vec2(d.x*.42+.8*(vn(vec2(d.x*.4+7.,up*.4-uT*.35))-.5),up*.42-uT*.32);
float mist=vn(m)*.62+vn(m*2.3+vec2(4.,-uT*.3))*.38;
L+=.24*smoothstep(.34,.86,mist)*exp(-ax*ax*.34-up*.34)*smoothstep(-.9,.9,d.y);
// the ring that runs out over the floor when the price moves
float R=uTick*2.4;
L+=fl*step(uTick,3.4)*.5*exp(-pow((r-R)*3.2,2.))*exp(-uTick*1.15)*smoothstep(0.,.25,uTick);
for(int j=0;j<2;j++){float f=float(j),sz=46.+26.*f;
vec2 q=vec2(p.x+9.*sin(uT*.5+p.y*.013+f*2.),p.y-uT*(20.+13.*f))/sz+f*17.3;
vec2 id=floor(q),u=fract(q)-.5;float a=h12(id);u-=(vec2(h12(id+3.1),h12(id+8.7))-.5)*.7;
L+=smoothstep(.55,1.,a)*exp(-dot(u,u)*sz*sz*.18/(1.+f*1.4))*1.2*(.6+.4*sin(uT*2.+a*50.))*exp(-ax*.34-up*.2)*smoothstep(-.6,.4,d.y);}
L=1.-exp(-L*air*uGlow*1.25);
vec3 col=lit(L,uUp);
col=max(col+(h12(gl_FragCoord.xy)-.5)/255.,0.)*smoothstep(0.,.02,L);
gl_FragColor=vec4(col,clamp(max(col.r,max(col.g,col.b)),0.,1.));
}`;

/** How far over the floor the lowest price is, and the price now, in units. */
const FOOT = 0.1;
const NOW_AT = 0.9;

/** What a candle's three quads are, in the order they are drawn. */
const SPOT = 0;
const MIRROR = 1;
const BOX = 2;

/**
 * A corner of a quad: aC the corner (-1 or 1); aK which quad; aP the candle's foot (px from the canvas's middle and its
 * foot) and one unit there in px; aB its body and aW its wick, bottom and top, in units; aU 1 for a green one; aA its
 * place in the river, 0 today to 1 the oldest.
 */
export const CANDLE_VS = `attribute vec2 aC,aB,aW;attribute vec3 aP;attribute float aK,aU,aA;
uniform vec2 uCss;uniform float uIn,uTick;
varying vec2 d,q;varying vec4 k;varying vec3 m;varying float vK;
void main(){
// the first light comes down the river to today; the candles stand up as it passes
float head=1.15-uIn*.62,rise=smoothstep(0.,.22,aA-head),
near=exp(-pow((aA-head)*9.,2.))*step(uIn,3.),
back=exp(-pow((aA-uTick*.75)*8.,2.))*exp(-uTick*1.1)*step(uTick,3.);
rise=rise*rise*(3.-2.*rise);
float U=aP.z,g=.42;
vec2 lo,hi;
if(aK<.5){lo=vec2(-.9,-.3);hi=vec2(.9,.3);}
else{lo=vec2(-.5,min(0.,aW.x*rise-g));hi=vec2(.5,aW.y*rise+g);if(aK<1.5){lo.y=0.;}}
d=mix(lo,hi,aC*.5+.5);k=vec4(aB,aW)*rise;vK=aK;
m=vec3(aU,mix(1.,.34,pow(aA,.6))*rise+.8*near+.7*back,U);
vec2 at=vec2(aP.x+uCss.x*.5+d.x*U,aP.y+(aK>.5&&aK<1.5?-d.y*.8:d.y)*U);
q=at;gl_Position=vec4(at/uCss*2.-1.,0.,1.);}`;

export const CANDLE_FS = `${HEAD}varying vec2 d,q;varying vec4 k;varying vec3 m;varying float vK;uniform float uPx;
void main(){
float air=room(q);if(air<.004)discard;
float U=m.z,px=uPx/U;vec3 col;float a=0.,L;
if(vK<.5){L=.5*m.y*exp(-dot(d*vec2(2.6,8.),d*vec2(2.6,8.)));col=lit(L,m.x)*smoothstep(0.,.05,L);}
else{
float hw=.1,soft=vK<1.5?.05+d.y*.09:px;
vec2 c=vec2(0.,(k.x+k.y)*.5),h=vec2(hw,max((k.y-k.x)*.5,.012));
float r=min(.045,h.y*.9);vec2 e=abs(d-c)-h+r;
float box=length(max(e,0.))+min(max(e.x,e.y),0.)-r;
float w=max(abs(d.x)-max(.012,.8*px),max(k.z-d.y,d.y-k.w));
float in1=smoothstep(soft,-soft,box),in2=smoothstep(soft,-soft,w);
float t=clamp((d.y-k.x)/max(k.y-k.x,.02),0.,1.);t=mix(1.-t,t,m.x);
// glass: dark at the open, lit at the close, its edge the brightest
float rim=smoothstep(-.05,-.004,box);
float body=in1*(.42+.28*t+.36*rim);
L=max(body,in2*.72*(1.-in1))+.36*exp(-max(min(box,w*2.6),0.)*9.)*(1.-in1);
float edge=smoothstep(.5,.3,abs(d.x))*smoothstep(0.,.3,min(d.y-k.z+.42,k.w+.42-d.y));
if(vK<1.5){L*=.42*exp(-d.y*1.1)*edge;}else{L*=edge;a=in1*.94;
// a thread down to its light on the floor
L=max(L,.2*smoothstep(1.4*px,0.,abs(d.x))*step(0.,d.y)*step(d.y,k.z));}
L*=m.y;col=lit(L,m.x)*smoothstep(0.,.05,L);a*=min(1.,m.y*2.2);}
col*=air;a*=air;
gl_FragColor=vec4(col,clamp(max(a,max(col.r,max(col.g,col.b))),0.,1.));
}`;

export const GROUND_UNIFORMS = ["uCss", "uSh", "uT", "uNow", "uSky", "uUp", "uGlow", "uTick"] as const;
export const CANDLE_UNIFORMS = ["uCss", "uSh", "uIn", "uTick", "uPx"] as const;
/** The candles' attributes in one buffer, with how many numbers each takes; STRIDE of them a corner. */
export const CANDLE_ATTRS = [["aC", 2], ["aK", 1], ["aP", 3], ["aB", 2], ["aW", 2], ["aU", 1], ["aA", 1]] as const;
export const STRIDE = CANDLE_ATTRS.reduce((a, [, n]) => a + n, 0);

export type PriceScene = {
  /** Today's candle's foot (px from the canvas's left and foot) and one unit there (px). */
  now: [number, number, number];
  sky: number;
  /** The candles' corners, far to near, ready for one buffer. */
  data: Float32Array;
  corners: number;
};

/**
 * The river for a canvas `w` px wide whose words end `below` px over its foot, from the bars (oldest first, the last one
 * the last 24 hours): fewer days on a phone, each nearer and wider than the last, swaying from side to side and ending in the middle.
 * Every candle is a real day.
 */
export function priceScene(bars: readonly ArtBar[], w: number, below: number): PriceScene {
  const phone = w < 700;
  const use = bars.slice(-(phone ? 32 : 56));
  const n = use.length;
  const room = Math.max(170, below);
  const sky = room * 0.7;
  const foot = room * (phone ? 0.27 : 0.2);
  const unit = Math.min(phone ? 120 : 168, room * 0.46);
  const sway = Math.min(w * 0.4, 560);
  const quads: number[] = [];
  const kinds = [SPOT, MIRROR, BOX];
  const at = use.map((b, j) => {
    const a = n > 1 ? (n - 1 - j) / (n - 1) : 0;
    const z = 1 + 6.4 * a ** 1.12;
    const s = 1 / z;
    // the first bend is the widest; far away the river narrows
    const x = sway * Math.sin(a ** 0.95 * Math.PI * (phone ? 3.6 : 4.2)) * (0.22 + 0.78 * s ** 0.55) * Math.min(1, a * 9 + 0.2);
    return { b, a, x, base: sky - (sky - foot) * s, u: unit * s };
  });
  // Two scales, or one steep month would press every candle flat: a candle's own size is the day's real range, a usual
  // day about half a unit tall, and the height it hangs at is the price against the price now, as steep as fits between
  // the floor and the words.
  const now = Math.log(use[n - 1][3]);
  const days = use.map((b) => Math.log(b[1] / b[2])).sort((x, y) => x - y);
  const day = Math.min(30, 0.5 / Math.max(0.005, days[n >> 1]));
  const trend = Math.min(
    8,
    ...at.map(({ b, base, u }) => {
      const mid = Math.log(b[3]) - now;
      const over = day * Math.log(b[1] / b[3]);
      const under = day * Math.log(b[3] / b[2]);
      return mid > 0 ? Math.max(0, (room * 0.93 - base) / u - NOW_AT - over) / mid : mid < 0 ? Math.max(0, NOW_AT - FOOT - under) / -mid : 8;
    }),
  );
  for (const kind of kinds) {
    for (const { b, a, x, base, u } of at) {
      const [o, h, l, c] = b;
      const y = (v: number) => Math.max(FOOT, NOW_AT + (Math.log(c) - now) * trend + Math.log(v / c) * day);
      const body = [y(Math.min(o, c)), y(Math.max(o, c))];
      for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) {
        quads.push(cx, cy, kind, x, base, u, body[0], body[1], y(l), y(h), c >= o ? 1 : 0, a);
      }
    }
  }
  return { now: [w / 2, foot, unit], sky, data: new Float32Array(quads), corners: quads.length / STRIDE };
}

/** Buffer pixels per CSS px at the governor's level (fireGovernor.ts), never more than the screen has. */
export const priceScale = (level: number, w: number, dpr: number): number => Math.min(dpr, [0.6, 0.85, 1.2, 1.6][level] * (w < 700 && dpr >= 2 ? 1.35 : 1));

/** The still frame's time (reduced motion), with every candle standing. */
export const PRICE_STILL_T = 6;
