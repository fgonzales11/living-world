import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';

/**
 * Overhead lines. An overlay that says what carries it ("support": "tower" or "pole" in /city/o/meta.json) is not drawn
 * as a line over the city but built: a steel lattice tower or a wooden pole at every point of its lines, and silver
 * conductors hanging between them, with small glints of sun on the wires. Its file may give a height for each line
 * ("h", metres). Points that crowd each other are passed over and long gaps get supports of their own, so a line that
 * was drawn with few points still stands on something.
 *
 * It is lit, shadowed and hazed like the rest of the city. The place is cut into squares: a square near enough for a
 * tower or pole to be seen is built in full the first time it is, and every other square shows one thread a span, which
 * is all that many wires side by side come to from far off.
 */
export type Support = 'tower' | 'pole';
export interface StrungData { lines?: number[][]; h?: number[] }
type V = [number, number, number];
interface Parts { p: number[]; o: number[]; m: number[] }
interface Kind {
  geo: THREE.BufferGeometry; /** where the conductors hang, as shares of the support's height: [across, up] */ hang: [number, number][]; /** its height where the file gives none */ h: number;
  /** points nearer than this to the last support get none, and a gap longer than max is divided */ min: number; max: number;
  /** how far a wire sags, as a share of the span and at most this share of the height */ sag: [number, number]; /** straight pieces a hanging wire is drawn with */ cuts: number; /** a conductor's thickness, metres */ wire: number;
  /** a support this many pixels high is worth building */ px: number;
}

/** A straight member from a to b with `sides` faces, ra thick at a and rb at b. Kept as points on its centre line and their offsets from it, so the shader can keep it from thinning away. m: 0 wood, 1 steel, 2 an insulator. */
function member(g: Parts, a: V, b: V, ra: number, rb: number, sides: number, m: number, cap = false) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(1, 0, 0); if (Math.abs(d.x) > 0.9) u.set(0, 0, 1); u.cross(d).normalize(); const v = new THREE.Vector3().crossVectors(d, u);
  const ring = (r: number) => Array.from({ length: sides }, (_, i): V => { const t = ((i + 0.5) / sides) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s]; });
  const A = ring(ra), B = ring(rb), put = (c: V, o: V) => { g.p.push(...c); g.o.push(...o); g.m.push(m); };
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; put(a, A[i]); put(b, B[i]); put(b, B[j]); put(a, A[i]); put(b, B[j]); put(a, A[j]); }
  if (cap) for (let i = 1; i + 1 < sides; i++) { put(b, B[0]); put(b, B[i]); put(b, B[i + 1]); }
}
const finish = (g: Parts) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); b.setAttribute('off', new THREE.Float32BufferAttribute(g.o, 3)); b.setAttribute('made', new THREE.Float32BufferAttribute(g.m, 1)); b.computeBoundingSphere(); return b; };

/** A lattice tower for two circuits, one unit high: four legs that narrow to a waist, rings and bracing, three pairs of arms with an insulator at each tip, and a peak for the shield wire. x runs across the line. */
const ARMS: [number, number][] = [[0.6, 0.19], [0.735, 0.165], [0.87, 0.14]];
function tower(): THREE.BufferGeometry {
  const g: Parts = { p: [], o: [], m: [] }, w = (y: number) => (y <= 0.57 ? 0.105 - 0.073 * (y / 0.57) : 0.032 - 0.012 * ((y - 0.57) / 0.36));
  const at = (y: number, i: number): V => { const s = w(y); return [i === 0 || i === 3 ? s : -s, y, i < 2 ? s : -s]; };
  for (let i = 0; i < 4; i++) { member(g, at(0, i), at(0.57, i), 0.0075, 0.006, 3, 1); member(g, at(0.57, i), at(0.93, i), 0.006, 0.005, 3, 1); member(g, at(0.93, i), [0, 1, 0], 0.004, 0.003, 3, 1); }
  for (const y of [0.16, 0.3, 0.42, 0.51, 0.57, 0.6, 0.645, 0.735, 0.78, 0.87, 0.915, 0.93]) for (let i = 0; i < 4; i++) member(g, at(y, i), at(y, (i + 1) % 4), 0.0035, 0.0035, 3, 1);
  // bracing: crossed in the two lowest panels, a zigzag above
  ([[0, 0.16, 1], [0.16, 0.3, 1], [0.3, 0.42, 0], [0.42, 0.51, 0], [0.51, 0.57, 0], [0.645, 0.735, 0], [0.78, 0.87, 0]] as const).forEach(([y0, y1, both], k) => {
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, up = (k + i) % 2 === 0; if (both || up) member(g, at(y0, i), at(y1, j), 0.003, 0.003, 3, 1); if (both || !up) member(g, at(y0, j), at(y1, i), 0.003, 0.003, 3, 1); }
  });
  for (const [y, reach] of ARMS) for (const s of [1, -1]) {
    const tip: V = [s * reach, y + 0.012, 0];
    for (const z of [1, -1]) { member(g, [s * w(y), y, z * w(y)], tip, 0.004, 0.003, 3, 1); member(g, [s * w(y + 0.045), y + 0.045, z * w(y + 0.045)], tip, 0.004, 0.003, 3, 1); }
    member(g, tip, [s * reach, y - 0.05, 0], 0.0042, 0.0042, 4, 2);
  }
  return finish(g);
}
/** A wooden pole, one unit high: a shaft that tapers, a crossarm on two steel braces, and three insulators. */
function pole(): THREE.BufferGeometry {
  const g: Parts = { p: [], o: [], m: [] };
  member(g, [0, 0, 0], [0, 1, 0], 0.0145, 0.0095, 7, 0, true); member(g, [-0.115, 0.9, 0], [0.115, 0.9, 0], 0.0065, 0.0065, 4, 0, true); member(g, [0.115, 0.9, 0], [-0.115, 0.9, 0], 0.0065, 0.0065, 4, 0, true);
  for (const s of [1, -1]) { member(g, [s * 0.07, 0.895, 0.008], [0, 0.835, 0.012], 0.002, 0.002, 3, 1); member(g, [s * 0.1, 0.9, 0], [s * 0.1, 0.932, 0], 0.0045, 0.003, 5, 2, true); }
  member(g, [0, 1, 0], [0, 1.035, 0], 0.0045, 0.003, 5, 2, true);
  return finish(g);
}
let KINDS: Record<Support, Kind> | null = null;
const kinds = () => (KINDS ??= {
  tower: { geo: tower(), hang: [...ARMS.flatMap(([y, r]): [number, number][] => [[r, y - 0.05], [-r, y - 0.05]]), [0, 1]], h: 28, min: 25, max: 420, sag: [0.03, 0.25], cuts: 6, wire: 0.035, px: 12 },
  pole: { geo: pole(), hang: [[-0.1, 0.932], [0.1, 0.932], [0, 1.035]], h: 11, min: 12, max: 75, sag: [0.02, 0.12], cuts: 3, wire: 0.02, px: 7 },
});

// Towers and poles. A member is never drawn thinner than about a pixel, or a lattice would dissolve a few hundred metres off.
const structure = new THREE.ShaderMaterial({
  uniforms: { ...U }, side: THREE.DoubleSide,
  vertexShader: COMMON_VERT + /* glsl */ `
attribute vec3 off; attribute float made; uniform float uPx; varying vec3 vW; varying vec3 vL; varying float vM;
void main(){
  vec4 c=modelMatrix*instanceMatrix*vec4(position,1.); vec3 o=mat3(modelMatrix)*mat3(instanceMatrix)*off;
  float depth=-(viewMatrix*c).z; o*=max(1.,.6*uPx*depth/max(length(o),1e-5));
  vW=c.xyz+o; vL=position+off; vM=made; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec3 vL; varying float vM;
void main(){
  vec3 V=normalize(cameraPosition-vW), N=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(N,V)<0.) N=-N;
  vec3 alb; float shine;
  if(vM<.5){ ${'' /* wood: weathered brown with a long grain, darker where the pole meets the ground */}
    float g=h21(vec2(floor(atan(vL.x,vL.z)*4.),floor(vL.y*26.))), k=h21(vec2(floor(vL.y*210.),3.));
    alb=mix(vec3(.25,.17,.105),vec3(.40,.29,.19),g*.7+k*.3)*mix(.62,1.,smoothstep(0.,.16,vL.y)); shine=0.;
  } else if(vM<1.5){ ${'' /* galvanized steel: grey, a little uneven from member to member */}
    alb=vec3(.50,.53,.56)*(.88+.24*h21(floor(vL.xy*37.)+floor(vL.z*37.))); shine=1.;
  } else { alb=vec3(.20,.27,.27); shine=.7; }
  vec3 c=lit(alb,N,vW,1.);
  float ndl=max(dot(N,uSunDir),0.), fres=pow(1.-max(dot(N,V),0.),3.);
  c+=shine*(uSunCol*pow(max(dot(N,normalize(V+uSunDir)),0.),48.)*.55*step(.001,ndl)*cloudShadow(vW)+sky(reflect(-V,N))*(.06+.22*fres));
  if(uXray>.01) c=mix(c,c*.25,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`,
});
// Conductors: ribbons that face the eye, as wide as the wire is and never under a pixel and a half; fainter, not thinner, from far off.
// They leave no depth behind: the ambient shading reads depth, and takes a thread in the air for a crease to darken.
const wires = (wire: number, lift: number, faint: number, gain: number) => new THREE.ShaderMaterial({
  uniforms: { ...U, uWire: { value: wire }, uLift: { value: lift }, uFaint: { value: faint }, uGain: { value: gain } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
  vertexShader: COMMON_VERT + /* glsl */ `
attribute vec3 other; attribute float side; uniform vec2 uRes; uniform float uPx,uWire,uLift,uFaint; varying vec3 vW; varying float vA;
void main(){
  vec4 a=projectionMatrix*viewMatrix*vec4(position,1.), b=projectionMatrix*viewMatrix*vec4(other,1.);
  vec2 d=(b.xy/max(b.w,1e-3)-a.xy/max(a.w,1e-3))*uRes; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.);
  float px=uWire/(uPx*max(a.w,1.)), w=max(px,1.2); vA=mix(uFaint,1.,smoothstep(.04,.7,px));
  a.xy+=vec2(-d.y,d.x)*side*w/uRes*a.w; a.z-=uLift*a.w; vW=position; gl_Position=a; }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `
uniform float uGain; varying vec3 vW; varying float vA;
void main(){
  ${'' /* a round wire takes light from every side, and somewhere along its curve it always mirrors the sun: lit as if it faced half up and half to the sun, with that streak on top */}
  vec3 N=normalize(vec3(0.,1.,0.)+uSunDir*.8), c=lit(vec3(.58,.61,.65),N,vW,1.)+sky(vec3(0.,1.,0.))*.05;
  c+=uSunCol*.3*step(.02,uSunDir.y)*shadowAt(vW,N)*cloudShadow(vW); c*=uGain;
  if(uXray>.01) c=mix(c,c*.25,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),vA);
}`,
});
// Glints of sun on the wires: each lights up for a moment at its own pace, and they dim with the day.
const glints = new THREE.ShaderMaterial({
  uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: COMMON_VERT + /* glsl */ `
attribute float ph; uniform float uPx; varying float vI;
void main(){
  vec4 mv=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
  float on=pow(max(0.,sin(uTime*(.5+1.7*fract(ph*7.31))+ph*31.416)),30.); vI=on;
  ${'' /* never smaller than a few pixels, so from far off it is dimmed instead: a city of wires should glitter faintly, not turn to beads */}
  float s=1.8/(uPx*-mv.z); gl_PointSize=clamp(s,5.,13.); vI*=mix(.16,1.,smoothstep(.4,5.,s)); if(on<.02) gl_Position=vec4(2.,2.,2.,1.); }`,
  fragmentShader: /* glsl */ `precision highp float; uniform vec3 uSunCol; uniform float uMoon,uLamps,uXray; varying float vI;
void main(){
  vec2 p=gl_PointCoord*2.-1.; float core=exp(-dot(p,p)*11.), ray=exp(-abs(p.x)*16.-abs(p.y)*2.6)+exp(-abs(p.y)*16.-abs(p.x)*2.6);
  float day=clamp(dot(uSunCol,vec3(.2)),0.,1.)+uMoon*.1+uLamps*.05;
  gl_FragColor=vec4((uSunCol*.8+vec3(.6))*(core*9.+ray*3.)*vI*day*(1.-.75*uXray),1.); }`,
});

/** Ribbons for straight pieces of wire, six numbers each: ax, ay, az, bx, by, bz. */
function ribbons(s: number[], m: THREE.Material): THREE.Mesh {
  const n = s.length / 6, P = new Float32Array(n * 12), O = new Float32Array(n * 12), S = new Float32Array(n * 4), I = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    for (let v = 0; v < 4; v++) { const a = i * 6 + (v < 2 ? 0 : 3), b = i * 6 + (v < 2 ? 3 : 0); P.set([s[a], s[a + 1], s[a + 2]], i * 12 + v * 3); O.set([s[b], s[b + 1], s[b + 2]], i * 12 + v * 3); }
    // the far end looks back along the wire, so its sides are named the other way round
    S.set([1, -1, -1, 1], i * 4); I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('other', new THREE.BufferAttribute(O, 3)); g.setAttribute('side', new THREE.BufferAttribute(S, 1)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 44; return mesh;
}

interface Cell { at: THREE.Vector3; supports: number[]; spans: number[]; h: number; far: THREE.Object3D; near: THREE.Object3D | null }
const CELL = 4000;

export class Strung {
  readonly group = new THREE.Group(); private k: Kind; private cells: Cell[] = []; private mNear: THREE.Material; private mFar: THREE.Material;
  /** supports: x, ground, z, height, and the way their arms point (rx, rz) */ private S: number[] = []; /** spans: support a, the side its arms were met from, support b, likewise */ private T: number[] = [];

  constructor(support: Support, d: StrungData, private height: (x: number, z: number) => number) {
    const k = (this.k = kinds()[support]), seen = new Map<string, number>(), cells = new Map<string, Cell>(); this.mNear = wires(k.wire, 0, 0.34, 1); this.mFar = wires(k.wire, 0.0003, 0.9, 1.5);
    (d.lines ?? []).forEach((l, li) => {
      // the points that get a support: not the crowded ones, and new ones along a long gap
      const h = d.h?.[li] || k.h, P: [number, number][] = [];
      for (let i = 0; i + 1 < l.length; i += 2) {
        const x = l[i], z = -l[i + 1], q = P[P.length - 1]; if (!q) { P.push([x, z]); continue; }
        const len = Math.hypot(x - q[0], z - q[1]); if (len < k.min) continue; const n = Math.ceil(len / k.max); for (let j = 1; j <= n; j++) P.push([q[0] + ((x - q[0]) * j) / n, q[1] + ((z - q[1]) * j) / n]);
      }
      let last = -1, lastSide = 1;
      P.forEach(([x, z], i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / tl, rz = (b[0] - a[0]) / tl, key = `${Math.round(x)},${Math.round(z)}`;
        let s = seen.get(key); if (s === undefined) { s = this.S.length / 6; seen.set(key, s); this.S.push(x, this.height(x, z), z, h, rx, rz); }
        // a support two lines share keeps the heading of the first: the second meets its arms from whichever side matches
        const side = this.S[s * 6 + 4] * rx + this.S[s * 6 + 5] * rz < 0 ? -1 : 1; if (last >= 0 && last !== s) this.T.push(last, lastSide, s, side); last = s; lastSide = side;
      });
    });
    const cell = (s: number) => { const cx = Math.floor(this.S[s * 6] / CELL), cz = Math.floor(this.S[s * 6 + 2] / CELL), key = cx + ',' + cz; let c = cells.get(key); if (!c) cells.set(key, (c = { at: new THREE.Vector3((cx + 0.5) * CELL, this.S[s * 6 + 1], (cz + 0.5) * CELL), supports: [], spans: [], h: 0, far: this.group, near: null })); return c; };
    for (let s = 0; s < this.S.length / 6; s++) { const c = cell(s); c.supports.push(s); c.h = Math.max(c.h, this.S[s * 6 + 3]); }
    for (let t = 0; t < this.T.length / 4; t++) cell(this.T[t * 4]).spans.push(t);
    for (const c of cells.values()) { c.far = this.far(c); this.group.add(c.far); this.cells.push(c); }
  }

  /** Where conductor j hangs on support s, met from the given side. */
  private hang(s: number, side: number, j: number, out: V): V { const S = this.S, o = s * 6, h = S[o + 3], [a, u] = this.k.hang[j]; out[0] = S[o] + S[o + 4] * a * h * side; out[1] = S[o + 1] + u * h; out[2] = S[o + 2] + S[o + 5] * a * h * side; return out; }

  /** A square from far off: a thread a span, and the glints. */
  private far(c: Cell): THREE.Object3D {
    const g = new THREE.Group(), seg: number[] = [], pts: number[] = [], ph: number[] = [], k = this.k, A: V = [0, 0, 0], B: V = [0, 0, 0], up = k.hang.reduce((a, x) => a + x[1], 0) / k.hang.length;
    let seed = (c.at.x * 73856093) ^ (c.at.z * 19349663) ^ 0x9e3779b9; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (const t of c.spans) {
      const a = this.T[t * 4], b = this.T[t * 4 + 2], S = this.S; seg.push(S[a * 6], S[a * 6 + 1] + up * S[a * 6 + 3], S[a * 6 + 2], S[b * 6], S[b * 6 + 1] + up * S[b * 6 + 3], S[b * 6 + 2]);
      // glints sit on the wires themselves, a few a span
      const len = Math.hypot(S[b * 6] - S[a * 6], S[b * 6 + 2] - S[a * 6 + 2]), n = Math.min(18, Math.max(1, Math.round((len * k.hang.length) / 90)));
      for (let i = 0; i < n; i++) { const j = Math.floor(rnd() * k.hang.length), f = rnd(); this.hang(a, this.T[t * 4 + 1], j, A); this.hang(b, this.T[t * 4 + 3], j, B); pts.push(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f - this.sag(a, b, len) * 4 * f * (1 - f), A[2] + (B[2] - A[2]) * f); ph.push(rnd()); }
    }
    if (seg.length) { const m = ribbons(seg, this.mFar); m.name = 'threads'; g.add(m); }
    if (pts.length) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); b.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 1)); b.computeBoundingSphere(); const p = new THREE.Points(b, glints); p.renderOrder = 46; g.add(p); }
    return g;
  }
  private sag(a: number, b: number, len: number) { return Math.min(len * this.k.sag[0], Math.min(this.S[a * 6 + 3], this.S[b * 6 + 3]) * this.k.sag[1]); }

  /** A square from near: its towers or poles, and every conductor hanging between them. */
  private near(c: Cell): THREE.Object3D {
    const g = new THREE.Group(), k = this.k, S = this.S, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), seg: number[] = [], A: V = [0, 0, 0], B: V = [0, 0, 0];
    const im = new THREE.InstancedMesh(k.geo, structure, c.supports.length);
    c.supports.forEach((s, i) => { const o = s * 6, h = S[o + 3]; im.setMatrixAt(i, M.compose(new THREE.Vector3(S[o], S[o + 1], S[o + 2]), Q.setFromAxisAngle(Y, Math.atan2(-S[o + 5], S[o + 4])), new THREE.Vector3(h, h, h))); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); g.add(im);
    for (const t of c.spans) {
      const a = this.T[t * 4], b = this.T[t * 4 + 2], sag = this.sag(a, b, Math.hypot(S[b * 6] - S[a * 6], S[b * 6 + 2] - S[a * 6 + 2]));
      for (let j = 0; j < k.hang.length; j++) {
        this.hang(a, this.T[t * 4 + 1], j, A); this.hang(b, this.T[t * 4 + 3], j, B);
        // the shield wire on a tower's peak is drawn tighter than the conductors below it
        const dip = sag * (k.hang[j][0] === 0 && k.hang.length > 3 ? 0.6 : 1), at = (f: number): V => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f - dip * 4 * f * (1 - f), A[2] + (B[2] - A[2]) * f];
        for (let i = 0; i < k.cuts; i++) seg.push(...at(i / k.cuts), ...at((i + 1) / k.cuts));
      }
    }
    if (seg.length) g.add(ribbons(seg, this.mNear));
    return g;
  }

  /** Each frame: show in full the squares whose towers or poles the eye can make out, and thread the rest. One square is built a frame, so a sweep across the city does not stall. */
  tick(eye: THREE.Vector3) {
    let built = false;
    for (const c of this.cells) {
      let near = c.h / (U.uPx.value * Math.max(1, eye.distanceTo(c.at) - CELL * 0.71)) > this.k.px;
      if (near && !c.near) { if (built) near = false; else { this.group.add((c.near = this.near(c))); built = true; } }
      if (c.near) c.near.visible = near; const th = c.far.getObjectByName('threads'); if (th) th.visible = !near;
    }
  }
}
