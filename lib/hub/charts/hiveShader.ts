// The members' door's art (Dec 28, 2026; Jesus: "higher quality too like the burn pages", "it should feel like a swarm of
// information", "maybe in Bittensor colors"): Swarm's honeycomb as black glass tiles in Bittensor's black and white, TAO
// lit in the middle, a real subnet's own mark on every other tile, and sparks running in along the seams. One quad and one
// set of points in WebGL. Pure: the numbers and the GLSL; HiveField.tsx draws them.
//
// Everything is in units of the logo's own grid (public/brand/swarm/logo/swarm-mark.svg): cells 39 apart, rows 33.775, a
// tile's flat side 17.32 from its middle, the core at 0, 0. The art's box is HIVE_BOX of them high.

/** Where the art stands: its top edge and its bottom one, from the core. The words start under the bottom edge. */
export const HIVE_TOP = -97;
export const HIVE_BOTTOM = 115;
export const HIVE_BOX = HIVE_BOTTOM - HIVE_TOP;
/** The subnets whose marks are in the picture (public/brand/swarm/hive.webp, ten to a row), in its order after TAO's own at 0. */
export const HIVE_NETUIDS: readonly number[] = [64, 51, 4, 120, 8, 44, 53, 9, 3, 28, 75, 56, 93, 5, 11, 34, 24, 39, 107, 48, 19, 114, 2, 6, 10, 14, 15, 17, 18, 20, 21, 22, 23, 30, 32, 33, 35, 36, 38, 40, 41, 42, 47, 49, 50, 52, 58, 60, 61, 62, 63, 69, 70, 71, 77, 78, 80, 81, 82, 83, 85, 86, 88, 94, 95, 97, 100, 101, 102, 103, 105, 106, 112, 113, 116, 118, 124, 125, 126, 127, 130, 131, 132, 134, 135, 137, 140];
export const HIVE_MARKS = HIVE_NETUIDS.length;
export const HIVE_IMAGE = "/brand/swarm/hive.webp";
/** Buffer pixels per CSS px at the governor's four levels, never more than the screen has. */
export const HIVE_SCALE = [1, 1.25, 1.6, 2] as const;
export const HIVE_STILL_T = 4.6;
/** So far over its bottom edge the art goes out to black (HIVE_FS). */
const FADE = 34;
/** Half of a mark's own height and width. */
const MARK = 12.6;
const ROW = 33.775;
const COL = 39;
/** The comb's corners are this far from a cell's middle: the sparks' roads run between them. */
const CORNER = COL / Math.sqrt(3);
export const HIVE_TAIL = 9;

/**
 * Which mark each tile carries, nearest to the core first: a 32 by 32 table, a tile's column and row plus 16, 0 for none.
 * Only a tile whose mark is whole and in full light has one (Jesus, Dec 31, 2026: "some subnets on preview are being cut
 * off at the bottom"): two rows over the core and two under it, and none across the sides.
 */
export function hiveTable(halfWidth: number): Uint8Array<ArrayBuffer> {
  const cells: { d: number; a: number; at: number }[] = [];
  for (let r = -16; r < 16; r++) {
    for (let q = -16; q < 16; q++) {
      const x = COL * (q + r / 2);
      const y = ROW * r;
      if ((!q && !r) || Math.abs(x) + MARK > halfWidth || y - MARK < HIVE_TOP || y + MARK > HIVE_BOTTOM - FADE) continue;
      cells.push({ d: Math.hypot(x, y * 1.05), a: Math.atan2(y, x), at: (r + 16) * 32 + q + 16 });
    }
  }
  cells.sort((a, b) => a.d - b.d || a.a - b.a);
  const table = new Uint8Array(1024);
  cells.slice(0, HIVE_MARKS).forEach((c, i) => (table[c.at] = i + 1));
  return table;
}

type Corner = { x: number; y: number; d: number; to: Corner[] };
type Spark = { at: Corner; to: Corner; k: number; speed: number; light: number; age: number; tail: number[] };

/** The sparks: each runs from corner to corner of the comb, always on to the core, and starts again far out. */
export class HiveSparks {
  readonly points: Float32Array<ArrayBuffer>;
  private readonly far: Corner[];
  private readonly all: Spark[];
  private readonly rnd: () => number;
  constructor(halfWidth: number, count: number, rnd: () => number = Math.random) {
    this.rnd = rnd;
    const corners = new Map<string, Corner>();
    const near = (x: number, y: number): Corner => {
      const id = `${Math.round(x * 2)} ${Math.round(y * 2)}`;
      let c = corners.get(id);
      if (!c) corners.set(id, (c = { x, y, d: Math.hypot(x, y), to: [] }));
      return c;
    };
    for (let r = -5; r <= 4; r++) {
      for (let q = -24; q <= 24; q++) {
        const x = COL * (q + r / 2);
        if (Math.abs(x) > halfWidth + 40) continue;
        const six = [0, 1, 2, 3, 4, 5].map((k) => near(x + CORNER * Math.cos((Math.PI / 3) * k + Math.PI / 6), ROW * r + CORNER * Math.sin((Math.PI / 3) * k + Math.PI / 6)));
        six.forEach((c, k) => {
          for (const n of [six[(k + 1) % 6], six[(k + 5) % 6]]) if (n.d < c.d + 3 && !c.to.includes(n)) c.to.push(n);
        });
      }
    }
    for (const c of corners.values()) c.to.sort((a, b) => a.d - b.d);
    this.far = [...corners.values()].filter((c) => c.d > 70 && c.to.length);
    this.all = Array.from({ length: count }, () => this.born());
    this.points = new Float32Array(count * HIVE_TAIL * 4);
  }
  private born(): Spark {
    const at = this.far[Math.floor(this.rnd() * this.far.length)];
    return { at, to: this.on(at), k: 0, speed: (34 + this.rnd() * 40) / CORNER, light: 0.35 + this.rnd() * 0.65, age: 0, tail: [] };
  }
  private on(c: Corner): Corner {
    return c.to[this.rnd() < 0.72 ? 0 : Math.min(1, c.to.length - 1)];
  }
  step(dt: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const s = this.all[i];
      s.age += dt;
      s.k += s.speed * dt;
      if (s.k >= 1) {
        s.at = s.to;
        s.k = 0;
        // at the core's own edge it has arrived
        if (s.at.d < 24 || !s.at.to.length) {
          this.all[i] = this.born();
          continue;
        }
        s.to = this.on(s.at);
      }
      s.tail.unshift(s.at.x + (s.to.x - s.at.x) * s.k, s.at.y + (s.to.y - s.at.y) * s.k);
      // a tail as long in time at any frame rate
      s.tail.length = Math.min(s.tail.length, 2 * HIVE_TAIL * Math.max(1, Math.round(0.033 / Math.max(dt, 0.004))));
    }
  }
  /** x, y, size and light of every point, for the buffer. */
  fill(): Float32Array<ArrayBuffer> {
    let j = 0;
    for (const s of this.all) {
      const gap = Math.max(1, Math.floor(s.tail.length / 2 / HIVE_TAIL));
      for (let i = 0; i < HIVE_TAIL; i++) {
        const at = i * gap * 2;
        const on = at + 1 < s.tail.length;
        this.points[j++] = on ? s.tail[at] : 9999;
        this.points[j++] = on ? s.tail[at + 1] : 9999;
        this.points[j++] = i ? 3.4 - i * 0.2 : 6.5;
        this.points[j++] = on ? s.light * Math.min(1, s.age * 2) * (i ? 0.55 * (1 - i / HIVE_TAIL) : 1) : 0;
      }
    }
    return this.points;
  }
}

export const HIVE_UNIFORMS = ["uRes", "uC", "uU", "uT", "uTop", "uBot", "uTex", "uLut"] as const;
export const HIVE_VS = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
export const HIVE_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes,uC;uniform float uU,uT,uTop,uBot;uniform sampler2D uTex,uLut;
const float A=17.32;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030)+.07);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
float sdHex(vec2 p,out vec2 g){vec2 s=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.),q=p*s;float a=q.x,b=q.x*.5+q.y*.8660254;
  float r=3.;float k=A-r;float da=a-k,db=b-k;
  if(da>0.&&db>0.){vec2 v=q-vec2(k,k*.57735);float l=length(v);g=s*v/max(l,1e-3);return l-r;}
  if(da>db){g=vec2(s.x,0.);return da-r;}g=s*vec2(.5,.8660254);return db-r;}
vec2 axial(vec2 p){float r=p.y/33.775,q=p.x/39.-r*.5;vec3 c=vec3(q,-q-r,r),R=floor(c+.5),d=abs(R-c);
  if(d.x>d.y&&d.x>d.z)R.x=-R.y-R.z;else if(d.y>d.z)R.y=-R.x-R.z;else R.z=-R.x-R.y;return R.xz;}
vec2 mid(vec2 a){return vec2(39.*(a.x+a.y*.5),33.775*a.y);}
float wave(float r){float x=r-(1.-fract(uT/7.))*420.;return exp(-x*x/900.)*smoothstep(8.,60.,r);}
float env(vec3 R){float s=R.x*.8+R.y*.6;float a=s-.34+.12*sin(uT*.23),b=s+.42+.1*sin(uT*.17+1.);
  return exp(-a*a*90.)*1.1+exp(-b*b*40.)*.45+.10*smoothstep(-.2,-.9,R.y);}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 p=(px-uC)/uU;vec2 ax=axial(p),c=mid(ax),l=p-c,g;
  float d=sdHex(l,g),r=length(p),rc=length(c),e=h1(ax+3.),core=step(rc,1.);
  float w=wave(rc);
  // the tile: a flat top with its own slight lean, a round edge
  float bev=smoothstep(-4.2,0.,d);
  vec2 lean=(vec2(h1(ax+11.),h1(ax+23.))-.5)*.16+.03*vec2(sin(uT*.4+e*6.),cos(uT*.33+e*9.));
  float slot=floor(texture2D(uLut,(ax+16.5)/32.).r*255.+.5);
  vec2 uv=(vec2(mod(slot,10.),floor(slot/10.))*102.4+51.+clamp(l/mix(12.6,15.5,core),-1.,1.)*47.)/1024.;
  float m=slot>.5||core>.5?texture2D(uTex,uv).r:0.;
  vec2 dm=vec2(texture2D(uTex,uv+vec2(.0016,0.)).r-m,texture2D(uTex,uv+vec2(0.,.0016)).r-m)*step(.5,slot+core);
  vec3 N=normalize(vec3(g*bev*bev*1.25+lean-dm*.5,1.));
  vec3 V=normalize(vec3(-p/520.,1.));
  vec3 L=vec3(-p,20.);float D2=dot(L,L);L/=sqrt(D2);
  float att=1./(1.+r*r/2600.);
  vec3 H=normalize(L+V);
  float dif=max(dot(N,L),0.),sp=pow(max(dot(N,H),0.),38.);
  float fr=.05+.95*pow(1.-max(dot(N,V),0.),4.);
  vec3 R=reflect(-V,N);
  float refl=env(R)*(.10+.9*fr);
  float tile=.010+.012*e+dif*att*(.05+.5*bev)+sp*att*.85+refl*(.34+.5*bev)*(.35+.65/(1.+r*r/40000.));
  tile+=w*(.03+.35*bev);
  // the drawing: white inlay, lit from the core and by what passes
  float lit=.26+.85*att+.75*w+.12*env(R);
  tile=mix(tile,tile*.4+lit,m*(1.-core));
  // the seams: deep, with the core's light running out along them
  float seam=smoothstep(-.35,.35,d);
  float run=1.15*exp(-r/36.)+.07*exp(-r/140.)+.34*wave(r);
  float deep=run*(.35+.65*smoothstep(.0,1.8,d));
  float v=mix(tile,deep,seam);
  // the core
  float face=3.2-1.3*smoothstep(2.,18.,length(l-vec2(0.,-3.)));
  face=mix(face,.02,m);
  v=mix(v,face,core*(1.-seam));
  vec2 g0;float dc=max(sdHex(p,g0),0.);
  v+=(1.-core*(1.-seam))*(.7*exp(-dc/3.5)+.13*exp(-dc/24.));
  // out to black: under the bar, before the words, to the sides
  float y=p.y;
  float a=smoothstep(uBot,uBot-${FADE}.,y)*mix(.55,1.,smoothstep(uTop,uTop+30.,y))*(1.-smoothstep(.55,1.,abs(p.x)/(uRes.x*.5/uU))*.85);
  a*=1.-smoothstep(230.,430.,r)*.6;
  v=1.-exp(-v*1.55);v=pow(v,.92);
  vec3 col=v*vec3(.985,.992,1.);
  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;
  gl_FragColor=vec4(clamp(col,0.,1.)*a,a);
}`;
export const SPARK_VS = `attribute vec4 a;uniform vec2 uRes,uC;uniform float uU,uTop,uBot;varying float v;void main(){vec2 p=(uC+a.xy*uU)/uRes*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);gl_PointSize=a.z*uU;v=a.w*smoothstep(uBot,uBot-30.,a.y)*smoothstep(uTop-10.,uTop+20.,a.y);}`;
export const SPARK_FS = `precision mediump float;varying float v;void main(){float r=length(gl_PointCoord-.5)*2.;float k=exp(-r*r*5.)*(1.-smoothstep(.8,1.,r));gl_FragColor=vec4(vec3(k*v),0.);}`;
