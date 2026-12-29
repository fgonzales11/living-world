/**
 * Which cars stand where on the roads: one rule, worked out twice, in the ground's shader (paint and lamps, any distance) and here (the bodies
 * of engine/vehicles.ts, close to), so that both have the same cars in the same places.
 *
 * A lane is cut into cells that slide along it at the speed of its traffic. Each cell holds a car or none, by a hash of its number against how
 * dense traffic is there; two cells side by side may together hold one truck or bus. Nothing is remembered between frames. The hash is of whole
 * numbers in 32 bits, which a graphics card and JavaScript reckon alike, and how far each lane has gone is added up on the CPU (web/src/live/traffic.ts),
 * so that a change of speed moves nothing but the speed.
 */
import * as THREE from 'three';

/** Metres of lane to a cell, by class: 0 street, 1 arterial, 2 motorway. A little more than a standing car takes, so that a jam can be a jam. */
export const CELL = [9, 9, 12];
/** The cells are numbered round and round, this many. */
export const ROUND = 4096;
/** Kinds of vehicle, and how long, wide and high they are. */
export const KIND = { saloon: 0, suv: 1, van: 2, moto: 3, truck: 4, artic: 5, bus: 6, taxi: 7 };
export const DIM: [number, number, number][] = [[4.7, 1.84, 1.45], [4.6, 1.92, 1.7], [5.7, 2.02, 2.35], [2.15, 0.8, 1.55], [8.8, 2.45, 3.3], [15.8, 2.5, 3.95], [12, 2.5, 3.1], [4.8, 1.86, 1.5]];
/** What cars are painted, in linear light, about as often as they are seen: white, black and greys, then blues, reds and the odd green or sand. */
export const PAINT: [number, number, number][] = [[.78, .78, .76], [.74, .75, .75], [.70, .70, .68], [.80, .80, .79], [.022, .023, .026], [.03, .031, .035], [.018, .018, .02], [.42, .44, .46], [.36, .37, .39], [.15, .155, .165], [.10, .105, .115], [.045, .10, .24], [.03, .06, .13], [.34, .03, .025], [.06, .10, .075], [.42, .35, .25]];
/** What the boxes of trucks are painted. */
export const BOX: [number, number, number][] = [[.76, .76, .74], [.70, .71, .72], [.66, .64, .58], [.30, .33, .37]];

const vecs = (n: number, f: () => THREE.Vector4) => Array.from({ length: n }, f);
export const T = {
  /** vehicles on a metre of one lane, by class: inbound and outbound in the middle of the city, inbound and outbound at its edge */
  uFlowD: { value: vecs(3, () => new THREE.Vector4(.01, .01, .01, .01)) },
  /** how far each lane's cells have gone, by class and lane from the kerb: whole cells, and the part of one */
  uGo: { value: Array.from({ length: 12 }, () => new THREE.Vector2()) },
  /** by class: how many pairs of cells hold one long vehicle, how many of those are buses, and the shares of taxis and of two wheels */
  uMixT: { value: vecs(3, () => new THREE.Vector4(.05, .3, .03, .02)) },
  /** the middle of the city (x, z), how far it reaches, and 1 where traffic keeps to the left */
  uHub: { value: new THREE.Vector4(0, 0, 9000, 0) },
  /** where vehicles have bodies: x, z, how far from there, and how much (0..1) */
  uBodies: { value: new THREE.Vector4(0, 0, 1, 0) },
  /** the colour of a taxi, or less than 0 where they are any colour, and of a bus */
  uTaxi: { value: new THREE.Vector3(-1, 0, 0) }, uBus: { value: new THREE.Vector3(.66, .69, .72) },
  /** by class, for the lights that run along the streets of the night basemaps: how far they have gone, and how busy it is (0..1) */
  uRun: { value: new THREE.Vector3() }, uBusy: { value: new THREE.Vector3(.5, .5, .5) },
};

const g1 = (v: number) => { const s = String(+v.toFixed(4)); return /\./.test(s) ? s : s + '.'; }, v3s = (l: [number, number, number][]) => l.map((v) => `vec3(${v.map(g1).join(',')})`).join(',');
export const TRAFFIC_GLSL = /* glsl */ `
precision highp int; uniform vec4 uFlowD[3],uMixT[3],uHub,uBodies; uniform vec2 uGo[12]; uniform vec3 uTaxi,uBus,uRun,uBusy;
const float CELL[3]=float[3](${CELL.map(g1).join(',')}); const vec3 DIM[8]=vec3[8](${v3s(DIM)}); const vec3 PAINT[16]=vec3[16](${v3s(PAINT)}); const vec3 BOX[4]=vec3[4](${v3s(BOX)});
uint th(uint a,uint b){ a=(a*374761393u)^(b*668265263u); a=(a^(a>>13))*1274126177u; a=(a^(a>>16))*2246822519u; return a^(a>>15); }
// which way a lane runs along its road, 1 or -1. info holds the lanes (0-15), one way (16), a slip road (32) and one way against the line (64)
float laneDir(float ln,float n,float info){ if(mod(info,32.)>15.5) return mod(info,128.)>63.5?-1.:1.; if(n<1.5) return 1.; return (ln>=n*.5)==(uHub.w<.5)?1.:-1.; }
int fromKerb(float ln,float n,float info,float dir){ float k=mod(info,32.)>15.5?((dir>0.)==(uHub.w<.5)?n-1.-ln:ln):min(ln,n-1.-ln); return int(clamp(k,0.,3.)); }
// vehicles on a metre of lane at a place, for a lane that runs along t
float dense(int c,vec2 p,vec2 t){ vec2 r=uHub.xy-p; float a=length(r), mid=exp(-a*a/(uHub.z*uHub.z)), in1=clamp(dot(t,r)/max(a,uHub.z*.35),-1.,1.)*.5+.5; vec4 q=uFlowD[c]; return mix(mix(q.w,q.z,in1),mix(q.y,q.x,in1),mid); }
// the chance that a cell holds a car. On arterials they come as the lights let them go, close together at the head of a green and few after it; on motorways in loose bunches
float full(int c,uint road,int cell,float den){ float f=clamp(den*CELL[c],0.,.97), w=1.; if(c>0){ uint b=th(uint(cell>>5)+7919u,road); w=c==1?((cell&31)>=22-int(b&7u)?1.9:.4):.65+.7*float(b&255u)/255.; } return 1.-pow(1.-f,w); }
struct Car{ float o,x,show,end; int kind; uint h; };
// the car of the cell at s metres along a lane: how far ahead of its middle s is, how far to the right it keeps, how much of it there is, and how far on its cells end
Car carAt(int c,float s,float ln,int k,float dir,float info,float den){
  uint road=uint(c)|(uint(info+.5)&63u)<<2|(dir>0.?256u:0u), lane=road|uint(ln+.5)<<9; float G=CELL[c]; vec2 go=uGo[c*4+k]; float f=s/G-go.y, fl=floor(f); int cell=(int(fl)-int(go.x+.5))&4095, two=cell>>1; float x=(f-fl)*G, room=G, r;
  Car q; uint h=th(uint(two)+40503u,lane); float p=full(c,road,two*2,den);
  if(float(h&4095u)<uMixT[c].x*4096.){ r=float((h>>12)&4095u)/4096.; p=1.-(1.-p)*(1.-p); x+=float(cell&1)*G; room=2.*G; q.h=th(h,77u); q.kind=float(h>>24)<uMixT[c].y*256.?6:c==2&&(q.h&16u)>0u?5:4; }
  else { h=th(uint(cell)+9176u,lane); r=float(h&4095u)/4096.; q.h=th(h,77u); float t=float(h>>20)/4096.; uint v=(q.h>>8)&15u; q.kind=t<uMixT[c].z?7:t>1.-uMixT[c].w?3:v<2u?2:v<9u?1:0; }
  q.show=clamp((p-r)*240.,0.,1.); q.end=room-x; float L=DIM[q.kind].x; q.o=x-.6-L*.5-float((q.h>>16)&255u)/255.*(room-1.2-L); q.x=(float(q.h>>24)/255.-.5)*.5; return q;
}
vec3 coat(Car q){ return q.kind==7&&uTaxi.x>=0.?uTaxi:q.kind==6?uBus:PAINT[int(q.h&15u)]; }
`;

// ------------------------------------------------------------------ the same on the CPU
export const th = (a: number, b: number) => { a = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); a = Math.imul(a ^ (a >>> 13), 1274126177); a = Math.imul(a ^ (a >>> 16), 2246822519); return (a ^ (a >>> 15)) >>> 0; };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export function laneDir(ln: number, n: number, info: number, left: boolean): 1 | -1 { if (info & 16) return info & 64 ? -1 : 1; if (n < 2) return 1; return ln >= n * 0.5 === !left ? 1 : -1; }
export function fromKerb(ln: number, n: number, info: number, dir: number, left: boolean) { return Math.min(3, info & 16 ? (dir > 0 === !left ? n - 1 - ln : ln) : Math.min(ln, n - 1 - ln)); }
/** Metres of a road's width that its lanes do not take. */
export const MARGIN = [2, 1.6, 2.4];
export function dense(c: number, x: number, z: number, tx: number, tz: number) {
  const H = T.uHub.value, q = T.uFlowD.value[c], rx = H.x - x, rz = H.y - z, a = Math.hypot(rx, rz), mid = Math.exp(-(a * a) / (H.z * H.z)), i = clamp((tx * rx + tz * rz) / Math.max(a, H.z * 0.35), -1, 1) * 0.5 + 0.5;
  return (q.w + (q.z - q.w) * i) * (1 - mid) + (q.y + (q.x - q.y) * i) * mid;
}
export function full(c: number, road: number, cell: number, den: number) {
  const f = clamp(den * CELL[c], 0, 0.97); let w = 1; if (c > 0) { const b = th((cell >> 5) + 7919, road); w = c === 1 ? ((cell & 31) >= 22 - (b & 7) ? 1.9 : 0.4) : 0.65 + (0.7 * (b & 255)) / 255; }
  return 1 - Math.pow(1 - f, w);
}
export interface Car { /** metres along the lane, in the way it runs */ s: number; /** to the right of the lane's middle, seen along the road's line */ x: number; show: number; kind: number; h: number }
const one: Car = { s: 0, x: 0, show: 0, kind: 0, h: 0 };
/** Every car whose middle is between s0 and s1 metres along a lane (in the way it runs: from -end to -start where that is against the line). `den` gives the density at a distance. */
export function carsOn(c: number, s0: number, s1: number, ln: number, k: number, dir: number, info: number, den: (s: number) => number, out: (q: Car) => void) {
  const road = c | ((info & 63) << 2) | (dir > 0 ? 256 : 0), lane = road | (ln << 9), G = CELL[c], go = T.uGo.value[c * 4 + k], M = T.uMixT.value[c]; let fl = Math.floor(s0 / G - go.y); if ((fl - go.x) & 1) fl--;
  for (; (fl + go.y) * G < s1; fl += 2) {
    const at = (fl + go.y) * G, cell = (fl - go.x) & (ROUND - 1), d = den(at + G); if (d < 0) continue; const h = th((cell >> 1) + 40503, lane), p = full(c, road, cell, d);
    if ((h & 4095) < M.x * 4096) put(h, 1 - (1 - p) * (1 - p), ((h >>> 12) & 4095) / 4096, at, 2 * G, true);
    else for (let e = 0; e < 2; e++) { const q = th(cell + e + 9176, lane); put(q, p, (q & 4095) / 4096, at + e * G, G, false); }
  }
  function put(h: number, p: number, r: number, at: number, room: number, long: boolean) {
    if (p <= r) return; const q = th(h, 77); let kind: number;
    if (long) kind = h >>> 24 < M.y * 256 ? 6 : c === 2 && q & 16 ? 5 : 4; else { const t = (h >>> 20) / 4096, v = (q >>> 8) & 15; kind = t < M.z ? 7 : t > 1 - M.w ? 3 : v < 2 ? 2 : v < 9 ? 1 : 0; }
    const L = DIM[kind][0], s = at + 0.6 + L * 0.5 + (((q >>> 16) & 255) / 255) * (room - 1.2 - L); if (s < s0 || s >= s1) return;
    one.s = s; one.x = ((q >>> 24) / 255 - 0.5) * 0.5; one.show = Math.min(1, (p - r) * 240); one.kind = kind; one.h = q; out(one);
  }
}

// ------------------------------------------------------------------ the roads themselves
/** A road as it is drawn: v holds, for each step of its strip, the middle (x, y, z), the metres along it, and half its width as a vector to its right (x, z). */
export interface Strip { v: Float32Array; c: number; info: number; /** metres wide */ w: number; x: number; y: number; z: number; r: number; /** its two ends go on into a road just like it, whose cars are the same */ on: [boolean, boolean]; /** the stretches (BIN metres each) that lie under a ramp, whose cars are the ramp's */ under: Uint8Array | null }
const Q = 1 / 16;   // metres to a number of a tile
/** The driven roads of a ground tile, read back from the strips it draws (two corners a step, left and right of the middle) before they go to the graphics card: those on the ground, and the decks and ramps. */
export function strips(s: Record<string, any>, cx: number, cz: number, street = 30): Strip[] {
  const out: Strip[] = [];
  for (const pre of ['s', 'o']) {
    const P: Int16Array | undefined = s[pre + 'p'], A: Uint8Array = s[pre + 'a']; if (!P) continue; const decks = pre === 'o' ? out.slice() : []; const n = A.length >> 2; let run: number[] = [], mat = 0, info = 0, w8 = 0;
    const end = () => { if (run.length >= 12) out.push(strip(Float32Array.from(run), mat - street, info, w8 / 4)); run = []; };
    for (let v = 0; v + 1 < n; v++) {
      const a = v * 4, b = a + 4, m = A[a]; if (m < street || m > street + 2 || A[a + 1] !== 0 || A[b + 1] !== 255 || A[b] !== m || P[a + 3] !== P[b + 3]) { if (run.length) end(); continue; }
      const x = cx + (P[a] + P[b]) * Q / 2, y = (P[a + 1] + P[b + 1]) * Q / 2, z = cz + (P[a + 2] + P[b + 2]) * Q / 2, at = P[a + 3] / 4, k = run.length - 6;
      // the next strip in the buffer may be of the same kind: it is another road unless it goes on from here
      if (k >= 0 && (m !== mat || A[a + 3] !== info || A[a + 2] !== w8 || at <= run[k + 3] || Math.abs(Math.hypot(x - run[k], z - run[k + 2]) - (at - run[k + 3])) > 1.2)) end();
      mat = m; info = A[a + 3]; w8 = A[a + 2]; run.push(x, y, z, at, (P[b] - P[a]) * Q / 2, (P[b + 2] - P[a + 2]) * Q / 2); v++;
    }
    if (run.length) end();
    // a ramp stands on the road it raises, which is still drawn beneath it: the same road, so the same distance along it at the same place
    if (decks.length) {
      const over = new Map<number, number>(), key = (x: number, z: number) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
      for (const d of decks) walk(d, (x, _y, z, a) => { for (const i of [-2, 2]) for (const j of [-2, 2]) over.set(key(x + i, z + j) * 4096 + (Math.floor(a / 4) & 4095), d.c); });
      for (let i = decks.length; i < out.length; i++) { const q = out[i]; walk(q, (x, _y, z, a, k) => { const h = key(x, z) * 4096, b = Math.floor(a / 4); if ([b, b - 1, b + 1].some((e) => over.get(h + (e & 4095)) === q.c)) (q.under ??= new Uint8Array(Math.ceil((q.v[q.v.length - 3] - q.v[3]) / BIN) + 1))[k] = 1; }); }
    }
  }
  return out;
}
function strip(v: Float32Array, c: number, info: number, w: number): Strip {
  let a = Infinity, b = -Infinity, e = Infinity, f = -Infinity, y = 0; const n = v.length / 6; for (let i = 0; i < v.length; i += 6) { a = Math.min(a, v[i]); b = Math.max(b, v[i]); e = Math.min(e, v[i + 2]); f = Math.max(f, v[i + 2]); y += v[i + 1] / n; }
  return { v, c, info, w, x: (a + b) / 2, y, z: (e + f) / 2, r: Math.hypot(b - a, f - e) / 2 + w, on: [false, false], under: null };
}
/** Every BIN metres of a strip from its start: where, how far along the road, and which one it is. */
export const BIN = 2;
function walk(s: Strip, f: (x: number, y: number, z: number, a: number, k: number) => void) { const v = s.v, a0 = v[3]; let i = 0; for (let k = 0, a = a0 + BIN / 2; a < v[v.length - 3]; k++, a += BIN) { while (v[i + 9] <= a) i += 6; const t = (a - v[i + 3]) / (v[i + 9] - v[i + 3]); f(v[i] + (v[i + 6] - v[i]) * t, v[i + 1] + (v[i + 7] - v[i + 1]) * t, v[i + 2] + (v[i + 8] - v[i + 2]) * t, a, k); } }
/** Find which strips go on into one another (cut at a tile's edge, or a road the map records in pieces), so that a car crosses from one to the next without fading. */
export function join(all: Iterable<Strip>) {
  const ends = new Map<string, [Strip, 0 | 1][]>(), key = (x: number, z: number) => Math.round(x / 2) + '_' + Math.round(z / 2), at = (s: Strip, e: number) => (e ? s.v.length - 6 : 0), L: Strip[] = [...all];
  for (const s of L) for (const e of [0, 1] as const) { const o = at(s, e), k = key(s.v[o], s.v[o + 2]), l = ends.get(k); s.on[e] = false; if (l) l.push([s, e]); else ends.set(k, [[s, e]]); }
  for (const s of L) for (const e of [0, 1] as const) { const o = at(s, e), x = s.v[o], z = s.v[o + 2];
    look: for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const [q, f] of ends.get(key(x + i * 2, z + j * 2)) ?? []) { if (q === s || f === e || q.c !== s.c || q.info !== s.info) continue; const p = at(q, f); if (Math.hypot(q.v[p] - x, q.v[p + 2] - z) < 0.7 && Math.abs(q.v[p + 3] - s.v[o + 3]) < 0.8) { s.on[e] = true; break look; } } }
}
