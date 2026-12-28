// The New Year page's art: a year built of honeycomb cells, whose last digit bursts and lands as the next one, under
// fireworks. Everything moves in the vertex shaders, from the clock alone, so a phone only ever draws a few hundred points.
// Pure: no imports (the share card's renderer and the tests load it on its own).

const HEAD = `
precision highp float;
uniform vec2 uRes;    // the canvas in CSS px
uniform float uDpr;
uniform float uT;     // seconds since the start
vec4 place(vec2 p){ return vec4(p.x/uRes.x*2.-1., 1.-p.y/uRes.y*2., 0., 1.); }
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
`;

/** The cells: a is the cell's place in the old year, b in the new one, r four random numbers. */
export const CELL_VS = `${HEAD}
attribute vec2 a; attribute vec2 b; attribute vec4 r;
uniform float uCell;  // a cell's width in CSS px
uniform float uIn;    // 0..1 the year comes in
uniform float uM;     // 0..1 the old year becomes the new one
uniform float uSoft;  // 1 for the glow pass
uniform vec4 uBox;    // the year's box: left, top, width, height
varying float vA; varying float vY; varying float vLit; varying float vPx;
void main(){
  float moves = step(.5, distance(a,b));
  float m = clamp((uM - r.x*.22)/.78, 0., 1.);
  float e = m*m*(3.-2.*m);
  vec2 p = mix(a, b, e);
  float fly = sin(3.14159*m)*moves;
  float ang = r.y*6.28318;
  p += vec2(cos(ang), sin(ang))*fly*(.25+r.z)*uBox.w*.17 + vec2(0., -fly*uBox.w*.05);
  float x = (p.x-uBox.x)/uBox.z;
  float i = clamp((uIn*1.6 - x*.6 - r.w*.12)/.5, 0., 1.);
  float pop = i*(1. + .5*sin(3.14159*i));
  p.y += (1.-i)*uBox.w*.22;
  float sweep = fract(uT/6.5)*2.2 - .5;
  float d = x + (p.y-uBox.y)/uBox.w*.18 - sweep;
  vLit = exp(-d*d*70.) + fly*.55 + .22*sin(uT*1.7 + r.w*40.)*r.z;
  vY = clamp((p.y-uBox.y)/uBox.w, 0., 1.);
  float size = uCell*pop*(1. + fly*.35)*mix(1., 4.6, uSoft);
  vA = i;
  vPx = max(size*uDpr, 1.);
  gl_Position = place(p);
  gl_PointSize = vPx;
}`;

export const CELL_FS = `
precision highp float;
uniform float uSoft;
varying float vA; varying float vY; varying float vLit; varying float vPx;
void main(){
  vec2 q = abs(gl_PointCoord-.5)*2.;
  vec3 gold = mix(vec3(1.,.93,.68), vec3(.925,.66,.16), smoothstep(0.,.95,vY));
  vec3 c = mix(gold, vec3(1.,.985,.93), clamp(vLit,0.,1.)*.8);
  if (uSoft > .5) {
    float g = max(0., 1.-length(q));
    gl_FragColor = vec4(c*g*g*.075*(1.+vLit*1.4)*vA, 0.);
    return;
  }
  float h = max(q.x, q.x*.5+q.y*.8660254);
  float cov = 1.-smoothstep(.86-2.6/vPx, .86+.4/vPx, h);
  c *= 1. + .12*(1.-h);
  gl_FragColor = vec4(c, 1.)*cov*vA;
}`;

/** The sky: s is a spark's angle, its height on the sphere, its speed and a random number; k its firework (under 0: a star). */
export const SPARK_VS = `${HEAD}
attribute vec4 s; attribute float k;
uniform float uSky;   // how far down the fireworks burst, 0..1 of the canvas
uniform float uGo;    // the clock's second from which they fly
uniform float uLag;   // seconds behind: the sparks' tails are the same points drawn again, late and dimmer
uniform float uDim;
varying vec4 vC;
vec3 hue(float n){
  if (n < .34) return vec3(1.,.80,.36);
  if (n < .52) return vec3(.70,.60,1.);
  if (n < .70) return vec3(.36,.86,.76);
  if (n < .86) return vec3(1.,.52,.50);
  return vec3(.92,.95,1.);
}
void main(){
  if (k < 0.) {
    vec2 p = vec2(s.x/6.28318, (s.y*.5+.5)*.8)*uRes;
    float a = (.3+.6*s.w)*(.65+.35*sin(uT*(.6+s.z)+s.w*50.))*step(uLag, 0.);
    vC = vec4(vec3(.86,.90,1.)*a, 0.);
    gl_Position = place(p); gl_PointSize = (1.4+1.7*s.z)*uDpr;
    return;
  }
  float per = 4.6 + h1(k+3.)*1.6;
  float at = (uT-uGo)/per - k*.23;
  float n = floor(at), t = max(0., (at-n)*per - uLag), seed = n*7.3+k*31.7;
  float up = .75;
  float side = mod(k+n, 2.) < 1. ? -1. : 1.;
  vec2 c = vec2(.5 + side*(.18+.28*h1(seed)), .10+(uSky-.10)*h1(seed+1.3))*uRes;
  float reach = min(uRes.x*1.25, 1000.)*(.19+.13*h1(seed+2.1));
  vec3 col = hue(h1(seed+4.4));
  float alive = step(0., at);
  if (t < up) {
    float f = t/up, back = s.w*.16;
    float g = clamp(f-back, 0., 1.);
    vec2 p = vec2(c.x + (1.-g)*side*18. , mix(uRes.y*.86, c.y, 1.-(1.-g)*(1.-g)));
    float a = (1.-s.w)*(1.-f*.5)*step(s.z, .3)*step(back, f)*alive;
    vC = vec4(vec3(1.,.86,.6)*a*uDim, 0.);
    gl_Position = place(p); gl_PointSize = 3.*uDpr;
    return;
  }
  float q = t-up, ring = sqrt(max(0., 1.-s.y*s.y));
  float r = reach*(.55+.45*s.z)*(1.-exp(-q*2.7));
  vec2 p = c + vec2(cos(s.x)*ring, s.y)*r + vec2(0., 20.*q*q);
  float a = exp(-q*.85)*(1.-smoothstep(2.3, 3.5, q))*alive*uDim*1.25;
  a *= .72+.28*sin(q*26.+s.w*60.)*smoothstep(.5,1.4,q);
  vC = vec4(mix(vec3(1.), col, smoothstep(0.,.35,q))*a, 0.);
  gl_Position = place(p);
  gl_PointSize = mix(7.5, 3.6, smoothstep(0.,2.,q))*uDpr;
}`;

export const SPARK_FS = `
precision highp float;
varying vec4 vC;
void main(){
  float d = max(0., 1.-length(gl_PointCoord-.5)*2.);
  gl_FragColor = vC*(d*d*.55 + smoothstep(.45,.8,d)*.6);
}`;

/** mulberry32: the same sky for everybody, and in the tests */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `bursts` fireworks of `each` sparks after `stars` stars, five floats a point (s, k). */
export function sparks(stars: number, bursts: number, each: number): Float32Array {
  const next = rng(2027);
  const out = new Float32Array((stars + bursts * each) * 5);
  for (let i = 0; i < stars + bursts * each; i++) {
    out.set([next() * Math.PI * 2, next() * 2 - 1, next(), next(), i < stars ? -1 : Math.floor((i - stars) / each)], i * 5);
  }
  return out;
}

/** The centres of a honeycomb's cells `w` wide whose middle is inside the letters (an alpha map `width` px wide). */
export function honeycomb(alpha: (x: number, y: number) => number, width: number, height: number, w: number): [number, number][] {
  const out: [number, number][] = [];
  const rise = w * 0.8660254;
  for (let row = 0, y = rise / 2; y < height; row++, y += rise) {
    for (let x = row % 2 ? w : w / 2; x < width; x += w) {
      let on = 0;
      for (const [dx, dy] of [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]]) on += alpha(x + dx * w, y + dy * w) > 0.5 ? 1 : 0;
      if (on >= 3) out.push([x, y]);
    }
  }
  return out;
}

/**
 * Pairs the old year's cells with the new one's, eight floats a cell (a, b, r). Cells both years share stay where they
 * are; the rest fly. With more cells on one side, some start or land on top of another.
 */
export function pairCells(from: [number, number][], to: [number, number][]): Float32Array {
  const key = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const next = rng(2026);
  const inTo = new Set(to.map(key)), inFrom = new Set(from.map(key));
  const stay = from.filter((p) => inTo.has(key(p)));
  const leave = from.filter((p) => !inTo.has(key(p))), land = to.filter((p) => !inFrom.has(key(p)));
  const pairs: [[number, number], [number, number]][] = stay.map((p) => [p, p]);
  const fly = Math.max(leave.length, land.length);
  const pool = leave.length ? leave : from, goal = land.length ? land : to;
  for (let i = 0; i < fly; i++) pairs.push([pool[Math.floor((i * pool.length) / fly)], goal[Math.floor((i * goal.length) / fly)]]);
  const out = new Float32Array(pairs.length * 8);
  pairs.forEach(([p, q], i) => out.set([p[0], p[1], q[0], q[1], next(), next(), next(), next()], i * 8));
  return out;
}
