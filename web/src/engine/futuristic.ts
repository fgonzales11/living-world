/**
 * What the futuristic basemap builds, beside what the shaders repaint (uFut in buildings.ts, ground.ts, water.ts, trees.ts, sky.ts):
 *
 *   gardens   trees on flat roofs, on the same roofs the building shader plants (futGarden in env.ts)
 *   screens   moving pictures on a face or two of some tall buildings
 *   Transit   a raised line of light over a town's main streets, with ring-shaped stations and trains
 *
 * All three are imagined, and all are worked out from the engine's own tiles, so they appear in any city, baked or streamed,
 * and come out the same each time. Nothing here is drawn, and no tile is read for it, under another basemap.
 */
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import type { Sections } from './codec.ts';
import { MATS } from './ground.ts';
import { treeMaterial } from './trees.ts';
import { codeMaterial } from './matrix.ts';

/** A repeatable random number from two numbers. */
const hash = (a: number, b: number) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ------------------------------------------------------------------ roof gardens and screens
/** futGarden() in env.ts, in the same whole numbers. */
export const hasGarden = (r: number, H: number, st: number) => H > 13.5 && st !== 0 && st !== 6 && st !== 8 && (r * 37) % 100 < (H > 40 ? 56 : 34);
/** Buildings with a screen: some of those over 30 m. */
const hasScreen = (r: number, H: number, st: number) => H >= 30 && st !== 8 && (r * 53) % 100 < 26;
/** Trees a tile's roofs may hold, and square metres of roof to each. */
const MAX_TREES = 1600, PER_TREE = 46;

/** The gardens' trees and the screens of one tile of full buildings, as objects about the tile's middle. With `code`, for the Matrix basemap, there are no gardens and the screens show falling code. */
export function dress(s: Sections, tree: THREE.BufferGeometry, code = false): THREE.Object3D[] {
  const P: Int16Array | undefined = s.p, A: Uint8Array = s.a, I: Uint16Array | Uint32Array = s.i; if (!P) return [];
  const trees: number[] = [], pos: number[] = [], uv: number[] = [], face: number[] = [], idx: number[] = [];
  for (let k = 0; k < I.length; k += 3) {
    const v = [I[k], I[k + 1], I[k + 2]], a0 = v[0] * 4, st = A[a0], r = A[a0 + 1], H = A[a0 + 2]; if (H < 14 || A[a0 + 3]) continue;
    const garden = !code && hasGarden(r, H, st), screen = hasScreen(r, H, st); if (!garden && !screen) continue;
    const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = v.flatMap((q) => [P[4 * q] / 16, P[4 * q + 1] / 16, P[4 * q + 2] / 16]);
    const nx = (y1 - y0) * (z2 - z0) - (z1 - z0) * (y2 - y0), ny = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0), nz = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0), L = Math.hypot(nx, ny, nz); if (L < 1) continue;
    if (garden && Math.abs(ny) > 0.985 * L && P[a0 + 3] / 8 > 12) {
      // a share of the roof's trees for this triangle, the fraction left over to chance
      const want = L / 2 / PER_TREE, n = Math.floor(want + hash(P[a0] + k, P[a0 + 2]));
      for (let t = 0; t < n && trees.length < MAX_TREES * 4; t++) {
        let u = hash(P[a0] + t * 31, P[a0 + 2] + k), w = hash(P[a0 + 2] + t * 17, P[a0] - k); if (u + w > 1) { u = 1 - u; w = 1 - w; }
        // a little toward the middle of the triangle, so that crowns stay over the roof
        const m = 0.86, e = (1 - m) / 3, ba = e + m * (1 - u - w), bb = e + m * u, bc = e + m * w;
        trees.push(Math.round((x0 * ba + x1 * bb + x2 * bc) * 16), Math.round((Math.max(y0, y1, y2) - 0.2) * 16), Math.round((z0 * ba + z1 * bb + z2 * bc) * 16), Math.round((3.2 + 4.2 * hash(t + k, P[a0])) * 10));
      }
    } else if (screen && Math.abs(ny) < 0.05 * L) {
      // of the two triangles of a wall, the one with two corners at the foot spans the whole of it
      const ys = [y0, y1, y2], lo = Math.min(...ys), hi = Math.max(...ys), foot = [0, 1, 2].filter((q) => ys[q] - lo < 0.3); if (foot.length !== 2) continue;
      const xs = [x0, x1, x2], zs = [z0, z1, z2], [p, q] = foot, W = Math.hypot(xs[q] - xs[p], zs[q] - zs[p]); if (W < 13 || W > 90) continue;
      const ground = lo - P[4 * v[p] + 3] / 8, from = Math.max(lo, ground + 7), room = hi - from - 3; if (room < 16 || hash(Math.round(xs[p] + xs[q]), Math.round(zs[p] + zs[q])) > 0.5) continue;
      const w = Math.min(W * 0.84, 46), h = Math.min(room, w * (1.1 + 1.3 * hash(r, H))), top = hi - 3 - (room - h) * hash(H, r) * 0.7, bot = top - h, mx = (xs[p] + xs[q]) / 2, mz = (zs[p] + zs[q]) / 2;
      const ox = (nx / L) * 0.7, oz = (nz / L) * 0.7, tx = -nz / L, tz = nx / L, seed = hash(Math.round(mx), Math.round(mz)) * 97, o = pos.length / 3;
      for (const [a, b] of [[1, 0], [-1, 0], [-1, 1], [1, 1]]) { pos.push(mx + ox + (tx * a * w) / 2, b ? top : bot, mz + oz + (tz * a * w) / 2); uv.push(0.5 - a / 2, b); face.push(w, h, seed); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const out: THREE.Object3D[] = [], sphere = () => new THREE.Sphere(new THREE.Vector3(0, 100, 0), 1500), put = (o: THREE.Mesh, kind: 'garden' | 'screen' | 'code', order: number) => { o.userData.look = kind; o.renderOrder = order; o.visible = false; o.matrixAutoUpdate = false; o.frustumCulled = false; out.push(o); };
  if (trees.length) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', tree.getAttribute('position')); g.setAttribute('inst', new THREE.InstancedBufferAttribute(Int16Array.from(trees, (v) => Math.max(-32767, Math.min(32767, v))), 4, true)); g.instanceCount = trees.length / 4; g.boundingSphere = sphere();
    const o = new THREE.Mesh(g, treeMaterial); o.userData.n = trees.length / 4; put(o, 'garden', 8);
  }
  if (idx.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('face', new THREE.Float32BufferAttribute(face, 3)); g.setIndex(idx); g.boundingSphere = sphere();
    put(new THREE.Mesh(g, code ? codeMaterial : screenMaterial), code ? 'code' : 'screen', 7);
  }
  return out;
}

/** A screen's pictures are drawn, not loaded: a mountain lake, an aurora, drifting ribbons and a reef of bubbles, each for a while. */
const screenMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + 'attribute vec3 face; varying vec3 vW; varying vec2 vU; varying vec3 vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vU=uv; vF=face; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec2 vU; varying vec3 vF;
vec3 lake(vec2 p,float s,float t){
  float shore=.30; bool under=p.y<shore; vec2 q=p; if(under){ q.y=2.*shore-p.y; q.x+=(noise(vec2(p.x*.4,p.y*2.6-t*.03))-.5)*.05; }
  vec3 c=mix(vec3(.62,.34,.95),vec3(.05,.20,.85),smoothstep(shore,1.25,q.y)); c=mix(c,vec3(1.,.52,.62),exp(-pow((q.y-shore-.10)*5.,2.))*.75);
  c+=vec3(1.,.86,.70)*smoothstep(.10,.085,length(q-vec2(.35+.3*fract(s),shore+.62)))*.8; c+=vec3(.9)*smoothstep(.50,.8,noise(vec2(q.x*.22+t*.004+s,q.y*.7)))*.16;
  float a=shore+.10+.55*noise(vec2(q.x*.17+s*.31,.13)), b=shore+.02+.34*noise(vec2(q.x*.23+s*.77,.61)); float snow=smoothstep(.25,.42,q.y-shore+.1*noise(q*.8));
  c=mix(c,mix(vec3(.16,.20,.55),vec3(.80,.86,1.),snow),smoothstep(.006,-.006,q.y-a)); c=mix(c,vec3(.05,.12,.34),smoothstep(.006,-.006,q.y-b));
  return under?c*vec3(.42,.62,.95):c; }
vec3 aurora(vec2 p,float s,float t){
  vec3 c=mix(vec3(.01,.03,.12),vec3(.03,.01,.10),p.y); for(int i=0;i<3;i++){ float f=float(i), x=p.x*.16+f*.37+s, y=.25+.2*f+.5*(noise(vec2(x+t*.004,f*.3+t*.002))-.3); float d=p.y-y; c+=mix(vec3(.05,1.,.72),vec3(.55,.22,1.),clamp(d*2.4+f*.2,0.,1.))*smoothstep(-.02,.03,d)*exp(-max(d,0.)*3.6)*(.35+.65*noise(vec2(p.x*1.3+f,t*.01)))*.9; } return c; }
vec3 ribbons(vec2 p,float s,float t){
  vec3 c=vec3(.02,.03,.16); for(int i=0;i<5;i++){ float f=float(i), y=.12+.19*f+.17*sin(p.x*(1.6+f*.35)+t*(.22+.05*f)+s+f*1.9); float d=abs(p.y-y); c+=mix(vec3(.10,.55,1.),vec3(.95,.22,.80),fract(f*.37+s*.1+p.x*.12))*(exp(-d*d*260.)*.9+exp(-d*9.)*.18); } return c; }
vec3 reef(vec2 p,float s,float t){
  vec3 c=mix(vec3(.01,.10,.34),vec3(.03,.50,.78),p.y*.8); for(int i=0;i<3;i++){ float f=float(i)+1.; vec2 q=p*(1.6+f*1.1)+vec2(s+f*3.1,-t*(.05+.03*f)); vec2 k=floor(q); vec2 o=vec2(h21(k+s),h21(k+7.+s)); float R=.10+.22*h21(k+3.), d=length(fract(q)-.5-(o-.5)*.4); c+=mix(vec3(.2,.9,1.),vec3(1.,.45,.75),h21(k+11.))*(smoothstep(R,R-.02,d)*.22+smoothstep(.035,0.,abs(d-R))*.55)/f; } return c; }
vec3 show(int k,vec2 p,float s,float t){ return k==0||k==3?lake(p,s,t):k==1?aurora(p,s,t):k==2?ribbons(p,s,t):reef(p,s,t); }
void main(){
  REFLCLIP
  float px=max(length(dFdx(vW)),length(dFdy(vW))); vec2 m=vU*vF.xy; float led=smoothstep(.16,.05,px); vec2 cell=.30*vec2(1.); vec2 mm=mix(m,(floor(m/cell)+.5)*cell,led);
  vec2 p=mm/vF.x; p.y=mm.y/vF.y; float s=vF.z, t=uTime+s*13., T=t/18.; int k=int(mod(floor(T)+floor(s),5.)), n=int(mod(floor(T)+floor(s)+1.,5.));
  float w=smoothstep(.94,1.,fract(T)); vec3 c=show(k,p,s,t); if(w>0.) c=mix(c,show(n,p,s,t),smoothstep(-.1,.1,w*1.2-.1-p.y));
  vec2 g=abs(fract(m/cell)-.5); c*=mix(1.,1.25*smoothstep(.5,.34,max(g.x,g.y)),led);
  vec2 e=min(m,vF.xy-m); float b=min(e.x,e.y), fr=max(.35,px*.9); c=mix(vec3(.30,.55,1.)*.5,c,smoothstep(fr*.5,fr,b));
  float face=abs(dot(normalize(cross(dFdx(vW),dFdy(vW))),normalize(cameraPosition-vW)));
  gl_FragColor=vec4(fog(c*c*(1.15+.35*face)*uFut,vW,cameraPosition),1.); }`,
});

// ------------------------------------------------------------------ the raised line
/** A stretch of main street in the engine's metres, x and z by turns, and how readily the line takes it (1 best). */
export interface Way { p: Float32Array; cost: number }
/** The streets drawn in a ground tile, read back from its ribbons: two corners a step, left and right of the middle. Points a straight line passes within a metre of are left out. */
export function streets(s: Sections, cx: number, cz: number): Way[] {
  const P: Int16Array | undefined = s.op, A: Uint8Array = s.oa, out: Way[] = []; if (!P) return out;
  let run: number[] = [], mat = -1, at = 0, lx = 0, lz = 0; const cost = (m: number) => (m === MATS.avenue ? 1 : m === MATS.street ? 2.2 : 0);
  const end = () => { if (run.length >= 4) out.push({ p: Float32Array.from(run), cost: cost(mat) }); run = []; };
  const push = (x: number, z: number) => {
    const n = run.length; if (n >= 4) { const ax = run[n - 4], az = run[n - 3], dx = x - ax, dz = z - az, L = Math.hypot(dx, dz) || 1; if (L < 250 && Math.abs((run[n - 2] - ax) * dz - (run[n - 1] - az) * dx) / L < 1) { run[n - 2] = x; run[n - 1] = z; return; } }
    run.push(x, z);
  };
  for (let v = 0; v + 1 < P.length / 4; v++) {
    const a = v * 4, b = a + 4, m = A[a]; if (!cost(m) || A[b] !== m || A[a + 1] !== 0 || A[b + 1] !== 255 || P[a + 3] !== P[b + 3]) { if (!cost(m)) end(); continue; }
    // the next strip in the buffer is another street unless it goes on from here
    const x = cx + (P[a] + P[b]) / 32, z = cz + (P[a + 2] + P[b + 2]) / 32;
    if (run.length && (m !== mat || P[a + 3] <= at || Math.hypot(x - lx, z - lz) > (P[a + 3] - at) / 4 + 2)) end(); mat = m; at = P[a + 3]; lx = x; lz = z; push(x, z); v++;
  }
  end(); return out;
}

/** The line's stops lie on a net this wide, metres, each moved to the nearest main street within REACH. */
const NET = 1100, REACH = 380, /** a square of the net needs this much street, metres, to be town enough */ TOWN = 7500, DECK = 13, HALF = 3.6;
interface Stop { x: number; z: number }

/** The shortest way between two points along the streets, main ones for choice, or null where there is none worth taking. Streets are joined where they cross and where one ends near another. */
export function route(ways: Way[], from: Stop, to: Stop): number[] | null {
  const M = 350, x0 = Math.min(from.x, to.x) - M, x1 = Math.max(from.x, to.x) + M, z0 = Math.min(from.z, to.z) - M, z1 = Math.max(from.z, to.z) + M, JOIN = 14;
  const S: { ax: number; az: number; bx: number; bz: number; c: number; t: number[] }[] = [];
  for (const { p, cost } of ways) for (let i = 0; i + 3 < p.length; i += 2) { const [ax, az, bx, bz] = [p[i], p[i + 1], p[i + 2], p[i + 3]]; if (Math.max(ax, bx) > x0 && Math.min(ax, bx) < x1 && Math.max(az, bz) > z0 && Math.min(az, bz) < z1) S.push({ ax, az, bx, bz, c: cost, t: [0, 1] }); }
  const touch = (s: (typeof S)[0], x: number, z: number) => { const dx = s.bx - s.ax, dz = s.bz - s.az, t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1); if (t > 0 && t < 1 && Math.hypot(s.ax + dx * t - x, s.az + dz * t - z) < JOIN) s.t.push(t); };
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const a = S[i], b = S[j]; if (Math.max(a.ax, a.bx) + JOIN < Math.min(b.ax, b.bx) || Math.max(b.ax, b.bx) + JOIN < Math.min(a.ax, a.bx) || Math.max(a.az, a.bz) + JOIN < Math.min(b.az, b.bz) || Math.max(b.az, b.bz) + JOIN < Math.min(a.az, a.bz)) continue;
    const ux = a.bx - a.ax, uz = a.bz - a.az, vx = b.bx - b.ax, vz = b.bz - b.az, d = ux * vz - uz * vx;
    if (Math.abs(d) > 1e-3) { const t = ((b.ax - a.ax) * vz - (b.az - a.az) * vx) / d, u = ((b.ax - a.ax) * uz - (b.az - a.az) * ux) / d; if (t > 0 && t < 1 && u > 0 && u < 1) { a.t.push(t); b.t.push(u); } }
    touch(a, b.ax, b.az); touch(a, b.bx, b.bz); touch(b, a.ax, a.az); touch(b, a.bx, a.bz);
  }
  const X: number[] = [], Z: number[] = [], cells = new Map<string, number[]>(), links: { to: number; w: number }[][] = [];
  const node = (x: number, z: number) => {
    const i = Math.floor(x / JOIN), j = Math.floor(z / JOIN); let best = -1, bd = JOIN;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const n of cells.get(a + '_' + b) ?? []) { const d = Math.hypot(X[n] - x, Z[n] - z); if (d < bd) { bd = d; best = n; } }
    if (best < 0) { best = X.length; X.push(x); Z.push(z); links.push([]); const k = i + '_' + j, l = cells.get(k); if (l) l.push(best); else cells.set(k, [best]); } return best;
  };
  const A = node(from.x, from.z), B = node(to.x, to.z);
  for (const s of S) { let p = -1; for (const t of s.t.sort((a, b) => a - b)) { const n = node(s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t); if (p >= 0 && n !== p) { const w = Math.hypot(X[n] - X[p], Z[n] - Z[p]) * s.c; links[p].push({ to: n, w }); links[n].push({ to: p, w }); } p = n; } }
  // Dijkstra, with a heap of [distance, node]
  const D = new Float64Array(X.length).fill(Infinity), prev = new Int32Array(X.length).fill(-1), heap: [number, number][] = [[0, A]]; D[A] = 0;
  while (heap.length) {
    const [d, n] = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ; ) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } }
    if (n === B) break; if (d > D[n]) continue;
    for (const { to, w } of links[n]) if (d + w < D[to]) { D[to] = d + w; prev[to] = n; heap.push([d + w, to]); for (let i = heap.length - 1; i; ) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } }
  }
  if (!Number.isFinite(D[B])) return null; const out: number[] = []; let len = 0; for (let n = B; n >= 0; n = prev[n]) { if (out.length) len += Math.hypot(X[n] - out[1], Z[n] - out[0]); out.unshift(X[n], Z[n]); }
  // unshift puts x first: [x, z, x, z …] from A to B
  len = 0; for (let i = 2; i < out.length; i += 2) len += Math.hypot(out[i] - out[i - 2], out[i + 1] - out[i - 1]);
  return len < 1.55 * Math.hypot(from.x - to.x, from.z - to.z) + 100 ? out : null;
}

/** A line as points STEP metres apart, its corners rounded to curves a train could take; its ends stay where they are. */
const STEP = 9;
function smooth(p: number[]): number[] {
  const q: number[] = [p[0], p[1]]; let over = 0;
  for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], L = Math.hypot(dx, dz); let d = STEP - over; for (; d < L; d += STEP) q.push(p[i - 2] + (dx * d) / L, p[i - 1] + (dz * d) / L); over = L - (d - STEP); }
  if (over > STEP / 2) q.push(p[p.length - 2], p[p.length - 1]); else { q[q.length - 2] = p[p.length - 2]; q[q.length - 1] = p[p.length - 1]; }
  for (let k = 0; k < 5; k++) { let ax = q[0], az = q[1]; for (let i = 2; i + 3 < q.length; i += 2) { const x = q[i], z = q[i + 1]; q[i] = (ax + 2 * x + q[i + 2]) / 4; q[i + 1] = (az + 2 * z + q[i + 3]) / 4; ax = x; az = z; } }
  return q;
}

interface Land { quality: number; height(x: number, z: number): number; waysIn(tx: number, ty: number): Way[] | null; meta: { gx0: number; gn0: number; gw: number; gh: number; cell: number } }
/** Plans the line a stretch at a time about the view, once the ground tiles there are in, and draws it. */
export class Transit {
  group = new THREE.Group(); /** stretches still to be planned about the view */ pending = 0;
  private done = new Map<string, THREE.Mesh | null>(); private stops = new Map<string, Stop | null>(); private laid = new Set<string>(); private rung = new Set<string>(); private tick = 0;
  constructor(private land: Land) { this.group.visible = false; }
  /** The streets about a box, or null while a tile there is not in. */
  private ways(x0: number, z0: number, x1: number, z1: number): Way[] | null {
    const out: Way[] = []; let all = true; for (let tx = Math.floor(x0 / 1000); tx <= Math.floor(x1 / 1000); tx++) for (let ty = Math.floor(-z1 / 1000); ty <= Math.floor(-z0 / 1000); ty++) { const w = this.land.waysIn(tx, ty); if (!w) all = false; else for (const q of w) out.push(q); } return all ? out : null;
  }
  /** The stop at a knot of the net: on the nearest main street, where there is town enough about it. undefined while its tiles are not in. */
  private stop(i: number, j: number): Stop | null | undefined {
    const k = i + '_' + j, had = this.stops.get(k); if (had !== undefined) return had; const x = i * NET, z = j * NET, R = NET / 2, ways = this.ways(x - R, z - R, x + R, z + R); if (!ways) return undefined;
    let best: Stop | null = null, bd = REACH, len = 0;
    for (const { p, cost } of ways) for (let q = 0; q + 3 < p.length; q += 2) {
      const mx = (p[q] + p[q + 2]) / 2, mz = (p[q + 1] + p[q + 3]) / 2; if (Math.abs(mx - x) > R || Math.abs(mz - z) > R) continue; len += Math.hypot(p[q + 2] - p[q], p[q + 3] - p[q + 1]);
      const d = Math.hypot(p[q] - x, p[q + 1] - z) * (cost > 1 ? 1.8 : 1); if (d < bd) { bd = d; best = { x: p[q], z: p[q + 1] }; }
    }
    if (len < TOWN) best = null; this.stops.set(k, best); return best;
  }
  /** The deck's height, a rule of place alone so that stretches meet: clear of the ground about it, and slow to change. */
  private deck(x: number, z: number): number {
    let sum = 0, top = -1e9; for (let r = 0; r < 3; r++) for (let a = 0; a < 8; a++) { const R = 30 + r * 45, t = (a + r * 0.5) * (Math.PI / 4), h = Math.max(0, this.land.height(x + Math.cos(t) * R, z + Math.sin(t) * R)); sum += h; if (!r) top = Math.max(top, h); }
    return Math.max(sum / 24 + DECK, top + 8);
  }
  update(focus: THREE.Vector3, dist: number, on: boolean) {
    this.group.visible = U.uFut.value > 0.02 && dist < 24000; if (!on || !this.land.meta) { this.pending = 0; return; } if (++this.tick % 3) return;
    const R = Math.min(this.land.quality < 0.6 ? 2600 : 6000, 2000 + dist * 0.8), n = Math.ceil(R / NET), ci = Math.round(focus.x / NET), cj = Math.round(focus.z / NET); const left: [number, number, number, number, number][] = [];
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) for (const [di, dj] of [[1, 0], [0, 1]] as const) {
      const k = `${i}_${j}_${di}`; if (this.done.has(k)) continue; const d = Math.hypot((i + di / 2) * NET - focus.x, (j + dj / 2) * NET - focus.z); if (d > R) continue; left.push([d, i, j, di, dj]);
    }
    // the nearest first; the few nearest have their tiles asked for, and the first whose tiles are in is planned
    this.pending = left.length; left.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, di, dj] of left.slice(0, 6)) if (this.ways(i * NET - 750, j * NET - 750, (i + di) * NET + 750, (j + dj) * NET + 750)) { this.plan(i, j, di, dj); break; }
    if (this.done.size > 700) for (const [k, m] of this.done) { const [i, j] = k.split('_').map(Number); if (Math.hypot(i * NET - focus.x, j * NET - focus.z) > 16000) this.clear(k, m); }
  }
  /** Forget a stretch far from the view; what it had laid is laid again when the view comes back. */
  private clear(k: string, m: THREE.Mesh | null) { this.done.delete(k); if (!m) return; for (const l of m.userData.laid) this.laid.delete(l); for (const l of m.userData.rung) this.rung.delete(l); this.group.remove(m); m.geometry.dispose(); }
  private plan(i: number, j: number, di: number, dj: number) {
    const k = `${i}_${j}_${di}`, a = this.stop(i, j), b = this.stop(i + di, j + dj); this.done.set(k, null); if (!a || !b || hash(i * 7 + di, j * 13 + 5) > 0.88) return;
    const x0 = Math.min(a.x, b.x) - 350, x1 = Math.max(a.x, b.x) + 350, z0 = Math.min(a.z, b.z) - 350, z1 = Math.max(a.z, b.z) + 350, ways = this.ways(x0, z0, x1, z1), way = ways && route(ways, a, b); if (!way) return;
    const g = new Built(), laid: string[] = [], rung: string[] = []; let run: number[] = [];
    // a street another stretch already runs along is not built over twice
    const flush = () => { if (run.length >= 4) this.lay(g, run, rung); run = []; };
    for (let q = 0; q + 3 < way.length; q += 2) { const key = `${Math.round((way[q] + way[q + 2]) / 16)}_${Math.round((way[q + 1] + way[q + 3]) / 16)}`; if (this.laid.has(key)) { flush(); continue; } this.laid.add(key); laid.push(key); if (!run.length) run.push(way[q], way[q + 1]); run.push(way[q + 2], way[q + 3]); }
    flush(); for (const s of [a, b]) this.station(g, s.x, s.z, rung); if (!g.p.length) return;
    const m = new THREE.Mesh(g.done(), lineMaterial); m.renderOrder = 6; m.matrixAutoUpdate = false; m.userData.laid = laid; m.userData.rung = rung; this.group.add(m); this.done.set(k, m);
  }
  private lay(g: Built, way: number[], rung: string[]) {
    const p = smooth(way), n = p.length / 2; if (n < 3) return; const y = Array.from({ length: n }, (_, i) => this.deck(p[2 * i], p[2 * i + 1])); g.deck(p, y);
    for (let i = 3; i < n - 1; i += 5) { const x = p[2 * i], z = p[2 * i + 1]; g.post(x, Math.max(-2, this.land.height(x, z) - 1), y[i] - 1, z, 0.75); }
    for (let i = 60; i < n - 30; i += 60) this.station(g, p[2 * i], p[2 * i + 1], rung, 0.8);
  }
  private station(g: Built, x: number, z: number, rung: string[], size = 1) {
    // one ring to a place, however many stretches meet there
    const key = `${Math.round(x / 240)}_${Math.round(z / 240)}`; if (this.rung.has(key)) return; this.rung.add(key); rung.push(key); g.station(x, this.deck(x, z), z, size);
  }
}

/** The line's mesh as it is put together. For each corner: a point on a centre line, its offset from it (which the shader widens when it would fall under a pixel), and [distance along, across, part, 0]. */
class Built {
  p: number[] = []; o: number[] = []; d: number[] = []; i: number[] = [];
  private v(x: number, y: number, z: number, ox: number, oy: number, oz: number, along: number, across: number, part: number) { this.p.push(x, y, z); this.o.push(ox, oy, oz); this.d.push(along, across, part); return this.p.length / 3 - 1; }
  private quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** part 0 the top, 1 the sides, 2 the underside */
  deck(p: number[], y: number[]) {
    const n = y.length; let s = 0; const T = 1.3, rows: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = p[2 * b] - p[2 * a], dz = p[2 * b + 1] - p[2 * a + 1], L = Math.hypot(dx, dz) || 1, rx = (-dz / L) * HALF, rz = (dx / L) * HALF; if (i) s += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
      const at = (side: number, low: number, part: number) => this.v(p[2 * i], y[i], p[2 * i + 1], rx * side * (low ? 0.7 : 1), -low, rz * side * (low ? 0.7 : 1), s, side, part);
      rows.push([at(-1, 0, 0), at(1, 0, 0), at(-1, 0, 1), at(-1, T, 1), at(1, 0, 1), at(1, T, 1), at(-1, T, 2), at(1, T, 2)]);
    }
    for (let i = 0; i + 1 < n; i++) { const a = rows[i], b = rows[i + 1]; for (const [u, w] of [[0, 1], [2, 3], [4, 5], [6, 7]]) this.quad(a[u], a[w], b[w], b[u]); }
  }
  post(x: number, y0: number, y1: number, z: number, r: number) {
    if (y1 - y0 < 2) return; const N = 5, ring = (y: number, k: number) => Array.from({ length: N }, (_, i) => { const t = (i / N) * Math.PI * 2; return this.v(x, y, z, Math.cos(t) * r * k, 0, Math.sin(t) * r * k, y - y0, 0, 3); }), a = ring(y0, 1), b = ring(y1, 1.5);
    for (let i = 0; i < N; i++) this.quad(a[i], b[i], b[(i + 1) % N], a[(i + 1) % N]);
  }
  /** A stop: a round platform about the deck, a ring of light standing over it on four struts, and a mast down to the street. */
  station(x: number, y: number, z: number, k: number) {
    const N = 40, R = 13 * k, disc = (r0: number, r1: number, h: number, part: number) => { let u = -1, w = -1, u0 = -1, w0 = -1; for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), a = this.v(x + c * r0, y + h, z + s * r0, 0, 0, 0, i, -1, part), b = this.v(x + c * r1, y + h, z + s * r1, 0, 0, 0, i, 1, part); if (u >= 0) this.quad(u, w, b, a); else { u0 = a; w0 = b; } u = a; w = b; } void u0; void w0; };
    disc(3.9, R, 0.5, 4); disc(0, R, -1.6, 2);
    const tor = (r: number, tube: number, h: number, part: number) => { const M = 6; let last: number[] | null = null; for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), row = Array.from({ length: M + 1 }, (_, q) => { const f = (q / M) * Math.PI * 2; return this.v(x + c * r, y + h, z + s * r, c * Math.cos(f) * tube, Math.sin(f) * tube, s * Math.cos(f) * tube, i, 0, part); }); if (last) for (let q = 0; q < M; q++) this.quad(last[q], row[q], row[q + 1], last[q + 1]); last = row; } };
    tor(R, 0.8, 0, 6); tor(R * 0.82, 1.0, 9.5 * k, 5);
    for (let i = 0; i < 4; i++) { const t = (i + 0.5) * (Math.PI / 2), px = x + Math.cos(t) * R * 0.86, pz = z + Math.sin(t) * R * 0.86; this.post(px, y, y + 9.5 * k, pz, 0.28); }
  }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('off', new THREE.Float32BufferAttribute(this.o, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(this.d, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

const lineMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U }, side: THREE.DoubleSide,
  vertexShader: COMMON_VERT + /* glsl */ `
attribute vec3 off; attribute vec3 info; uniform float uPx; varying vec3 vW; varying vec3 vI;
void main(){ vec4 c=modelMatrix*vec4(position,1.); float depth=-(viewMatrix*c).z, l=length(off), least=(info.z>4.5?.9:info.z>2.5?0.:1.3)*uPx*depth; vec3 o=l>0.?off*max(1.,least/l):off;
  vW=c.xyz+o; vI=info; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec3 vI;
void main(){
  REFLCLIP
  vec3 V=normalize(cameraPosition-vW), N=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(N,V)<0.) N=-N; float px=max(length(dFdx(vW)),length(dFdy(vW))); int k=int(vI.z+.5);
  vec3 blue=vec3(.07,.34,1.), cyan=vec3(.16,.78,1.), alb=vec3(.10,.11,.14), e=vec3(0.);
  if(k==0){
    ${'' /* the deck: a line of light down each edge, a dark bed between, and a train each way now and then, drawn as the light it leaves */}
    float x=vI.y, ax=abs(x), aa=clamp(px/3.6,.02,.6), edge=smoothstep(.80-aa,.90,ax), far=smoothstep(1.,5.,px); e=mix(blue,cyan,.35)*mix(edge*1.5+.07,.95,far);
    float dir=x>0.?1.:-1., s=dir*vI.x-uTime*24., c=(fract(s/640.+(dir>0.?.0:.37))-.5)*640., body=smoothstep(34.,31.,abs(c))*smoothstep(.13,.20,ax)*smoothstep(.74,.66,ax), trail=smoothstep(-260.,-30.,c)*step(c,-30.)*smoothstep(.50,.05,abs(ax-.44));
    e=mix(e,vec3(.78,.92,1.)*1.7,body); e+=mix(blue,vec3(.55,.80,1.),.5)*trail*.9*(1.-body);
  } else if(k==1) e=mix(blue,cyan,.45)*.85;
  else if(k==2) e=blue*.10;
  else if(k==3){ alb=vec3(.16,.16,.18); e=blue*.05+vec3(1.,.45,.12)*.05*exp(-vI.x/4.); }
  else if(k==4){ float rad=vI.y*.5+.5; alb=vec3(.14,.17,.19); e=vec3(.06,.42,.60)*(.10+.5*smoothstep(.80,1.,rad))+vec3(.9,.8,.6)*.25*step(.82,fract(vI.x*.5))*smoothstep(.45,.5,rad)*smoothstep(.7,.65,rad); }
  else if(k==5) e=vec3(.34,.95,1.)*1.7;
  else e=mix(cyan,vec3(.10,.95,.85),.5)*.8;
  vec3 c=lit(alb,N,vW,1.)+e*uFut; if(uXray>.01) c=mix(c,c*.3,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`,
});
