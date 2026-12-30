// What the futuristic streets have that the town does not (street.html?basemap=futuristic): lines of light along the edges of tall buildings, screens on some
// fronts, light that runs along the kerbs, and small craft that fly over the streets. All imagined, like the roof gardens and the raised line of the
// futuristic map, whose colours these are. They belong to the surroundings, not the town: no collision, and not in the exported model.
//
// Like everything made up for a town they are counted from scene.origin, so that they are the same in the next square one walks into.
import * as THREE from 'three';
import { hash2 } from './geo.js';
import { SCREEN_PICTURES } from './style/screen-pictures.js';
import { OVER } from './style/depth.js';
import { finish } from './steps.js';
import { craftLevel, PAINTS } from './spacecar.js';

export const TONES = { cyan: '#2cc6ff', violet: '#7d4dff', white: '#dbe9ff', amber: '#ffb45e' };
/** How bright the lines are: over the threshold of the glow (FUTURE_GRADE). */
const GLOW = 1.7;
/** How far the lines stand out from the wall, metres: past sills and mullions. */
const OUT = 0.42;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A number for a place that is the same in every square that shows it. */
const placeHash = (x, z, origin) => hash2(Math.round((x + (origin?.[0] || 0)) / 3), Math.round((z + (origin?.[1] || 0)) / 3));
const middle = ring => { let x = 0, z = 0; for (const p of ring) { x += p[0]; z += p[1]; } return [x / ring.length, z / ring.length]; };

/**
 * The lines of light: [{ a: [x, y, z], b: [x, y, z], tone, wide }]. Most buildings over 11 m with a flat roof have one round the roof and one over the ground floor, where it is seen from
 * the street; those over 24 m have others up their corners, and two in three of them also up their walls, as on the futuristic map. Nothing is drawn along the edge of the square, where a building is cut through.
 */
export function edgeLines(buildings, half, baseOf, origin = null, limit = 4200) {
  const out = [], names = Object.keys(TONES);
  buildings.forEach((b, index) => {
    if (b.height < 11 || b.roofPlanes?.length || b.cityRoof || (b.style?.roofShape && b.style.roofShape !== 'flat') || out.length >= limit) return;
    const ring = b.rings[0], n = ring.length; if (n < 3) return;
    const [mx, mz] = middle(ring), cut = p => Math.max(Math.abs(p[0]), Math.abs(p[1])) > half - 0.6, h = placeHash(mx, mz, origin);
    if (h % 100 >= (b.height > 40 ? 88 : 72)) return;
    const pick = (h >>> 9) % 10, tone = TONES[names[pick < 5 ? 0 : pick < 8 ? 1 : pick < 9 ? 2 : 3]], base = baseOf(index, ring), top = base + b.height, wide = b.height > 60 ? 0.24 : 0.16, fins = b.height >= 24 && (h >>> 13) % 3 > 0, every = 4.5 + (h >>> 17) % 4, foot = base + 5.2;
    let area = 0; for (let i = 0; i < n; i++) { const p = ring[i], q = ring[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; } const turn = area > 0 ? 1 : -1;
    const corners = [];
    for (let i = 0; i < n; i++) {
      const o = ring[(i + n - 1) % n], p = ring[i], q = ring[(i + 1) % n], l0 = Math.hypot(p[0] - o[0], p[1] - o[1]), l1 = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l1 > 1.2 && !(cut(p) && cut(q))) {
        const ox = (q[1] - p[1]) / l1 * turn, oz = -(q[0] - p[0]) / l1 * turn, on = (t, y) => [p[0] + (q[0] - p[0]) * t + ox * OUT, y, p[1] + (q[1] - p[1]) * t + oz * OUT];      // (o: out of the wall)
        out.push({ a: on(0, top + 0.12), b: on(1, top + 0.12), tone, wide }, { a: on(0, foot), b: on(1, foot), tone, wide: 0.1 });
        const n1 = fins && l1 > every * 1.5 ? Math.round(l1 / every) : 0; for (let k = 1; k < n1; k++) out.push({ a: on(k / n1, foot), b: on(k / n1, top), tone, wide: 0.1 });
      }
      if (b.height < 24 || l0 < 3 || l1 < 3 || cut(p)) continue;
      const ux = (p[0] - o[0]) / l0, uz = (p[1] - o[1]) / l0, vx = (q[0] - p[0]) / l1, vz = (q[1] - p[1]) / l1, bend = (ux * vz - uz * vx) * turn; if (bend < 0.5) continue;      // (only corners that stand out)
      const nx = (uz + vz) * turn, nz = -(ux + vx) * turn, l = Math.hypot(nx, nz) || 1; corners.push([p[0] + nx / l * OUT * 1.3, p[1] + nz / l * OUT * 1.3]);
    }
    if (corners.length <= 8) for (const c of corners) out.push({ a: [c[0], foot, c[1]], b: [c[0], top + 0.12, c[1]], tone, wide });
  });
  return out.slice(0, limit);
}

/** Where screens hang: on the street fronts of some buildings over 13 m, at least 26 m apart. */
export function screenPlaces(lots, buildings, half, origin = null, limit = 26) {
  const out = [];
  for (const lot of lots) {
    const f = lot.front, tall = buildings[lot.index]?.height || 0; if (!f || tall < 13 || f.len < 9 || Math.max(Math.abs(f.x), Math.abs(f.z)) > half - f.len / 2) continue;
    const h = placeHash(f.x, f.z, origin); if (h % 100 >= 60 || out.some(p => Math.hypot(p.x - f.x, p.z - f.z) < 26)) continue;
    const wide = Math.min(f.len * 0.62, 17), high = Math.min(tall - 8, wide * (0.75 + ((h >>> 8) % 100) / 90)); if (high < 4) continue;
    out.push({ x: f.x + f.nx * 0.75, z: f.z + f.nz * 0.75, y: f.y + 6.4 + high / 2, wide, high, nx: f.nx, nz: f.nz, seed: (h >>> 16) % 97 }); if (out.length >= limit) break;
  }
  return out;
}

/** The streets craft fly over: [{ points, at: metres along to each point, long, phase }]. The phase is counted on ground that all squares share, along the way the street runs. */
export function airways(roads, origin = null, most = 14) {
  const out = [];
  for (const r of roads) {
    if (r.kind !== 'street' && r.kind !== 'arterial') continue; let p = r.points; if (!p || p.length < 2) continue;
    let dx = p.at(-1)[0] - p[0][0], dz = p.at(-1)[1] - p[0][1]; const far = Math.hypot(dx, dz); if (Math.abs(dx) > Math.abs(dz) ? dx < 0 : dz < 0) { p = [...p].reverse(); dx = -dx; dz = -dz; }
    const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const long = at.at(-1); if (long < 90 || far < long * 0.8) continue;
    out.push({ points: p, at, long, wide: r.width || 8, phase: ((p[0][0] + (origin?.[0] || 0)) * dx + (p[0][1] + (origin?.[1] || 0)) * dz) / far });
  }
  return out.sort((a, b) => b.long * b.wide - a.long * a.wide).slice(0, most);
}
/** Walking on into the next square: a street that both show keeps its count, also where it bends, so that the craft over it fly on. shift: what is added to a place in the old square to have it in the new. */
export function carryAirways(ways, old, [sx, sz]) {
  for (const w of ways) search: for (const o of old) for (let i = 0; i < w.points.length; i++) for (const [m, at] of [[w.points[i], w.at[i]], ...(i ? [[[(w.points[i][0] + w.points[i - 1][0]) / 2, (w.points[i][1] + w.points[i - 1][1]) / 2], (w.at[i] + w.at[i - 1]) / 2]] : [])]) for (let j = 1; j < o.points.length; j++) {
    const ax = o.points[j - 1][0] + sx, az = o.points[j - 1][1] + sz, dx = o.points[j][0] + sx - ax, dz = o.points[j][1] + sz - az, l = Math.hypot(dx, dz); if (l < 0.5) continue; const t = ((m[0] - ax) * dx + (m[1] - az) * dz) / (l * l); if (t < 0 || t > 1 || Math.hypot(ax + dx * t - m[0], az + dz * t - m[1]) > 0.6) continue;
    const n = Math.min(w.points.length - 1, Math.max(1, i)), ux = w.points[n][0] - w.points[n - 1][0], uz = w.points[n][1] - w.points[n - 1][1]; if ((ux * dx + uz * dz) / (l * (Math.hypot(ux, uz) || 1)) < 0.9) continue;      // (a street that crosses it, or one counted the other way)
    w.phase = o.phase + o.at[j - 1] + t * l - at; w.old = { lanes: o.lanes, by: at - o.at[j - 1] - t * l, x: m[0], z: m[1] }; break search;
  }
  return ways;
}
/** Where one is `s` metres along a street in the stream that goes with it (sign 1) or against it (-1), a little to its own side: calls put(x, z, ux, uz), u: the way the street runs. */
function along(way, sign, s, put) {
  let i = 1; while (i < way.at.length - 1 && way.at[i] < s) i++; const p = way.points[i - 1], q = way.points[i], l = way.at[i] - way.at[i - 1] || 1, t = (s - way.at[i - 1]) / l, ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, side = way.wide * 0.22 * sign;
  return put(p[0] + (q[0] - p[0]) * t - uz * side, p[1] + (q[1] - p[1]) * t + ux * side, ux, uz);
}
/** Every stream keeps to one level height, and the heights are STOREY metres apart. Over the ground, whatever stands on it below a house and any bridge: ABOVE; over a roof within BESIDE metres of the middle of a craft: ROOF. Two streams
 *  that come nearer each other than APART are not on one height; nor is a craft ever over the first or the last metre of its stretch, where it has shrunk to nothing. */
export const STOREY = 7, ABOVE = 20, ROOF = 6, BESIDE = 5.5, APART = 10; const STEP = 3, MOST = 14, SHORT = 60;
const near = (ring, x, z) => { let inside = false, d = Infinity; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[j], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); if ((az > z) !== (bz > z) && x < ax + (z - az) / dz * dx) inside = !inside; } return inside ? 0 : d; };
/**
 * Gives each way its two lanes ({ level, from, to: metres along, y } or null), a piece at a time. A stream takes the lowest height at which nearly all of its street is free of hills, houses and other streams, and flies over the free part only;
 * where no height will do there are no craft. Those that come from the square before (way.old, carryAirways) keep their height, and first of all the stretch they had.
 * topOf(x, z): the ground or the highest bridge there; houses: [{ ring, top }], also the towers and cables of bridges; zero: the height of level 0; half: of the square, whose very edge is left alone, because of the houses past it.
 */
export function* laneSteps(ways, topOf, houses, zero = 0, half = Infinity) {
  const CELL = 24, key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), put = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); }, built = new Map(), taken = new Map();
  for (const h of houses) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of h.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let x = Math.floor((x0 - BESIDE) / CELL); x <= Math.floor((x1 + BESIDE) / CELL); x++) for (let z = Math.floor((z0 - BESIDE) / CELL); z <= Math.floor((z1 + BESIDE) / CELL); z++) put(built, x * 4096 + z, h); }
  const streams = [];
  for (const way of ways) { way.lanes = [null, null];
    for (const k of [0, 1]) { const n = Math.ceil(way.long / STEP), spots = [];
      for (let i = 0; i <= n; i++) { const s = Math.min(way.long, i * STEP); along(way, k ? -1 : 1, s, (x, z, ux, uz) => { let least = Math.max(Math.abs(x), Math.abs(z)) > half - 4 ? Infinity : -Infinity;
        for (const [a, b] of [[0, 0], [BESIDE, 0], [-BESIDE, 0], [0, BESIDE], [0, -BESIDE]]) { const y = topOf(x + a * uz + b * ux, z - a * ux + b * uz); if (y > least) least = y; } least += ABOVE;
        for (const h of built.get(key(x, z)) || []) if (h.top + ROOF > least && near(h.ring, x, z) < BESIDE) least = h.top + ROOF; spots.push({ s, x, z, least }); }); }
      streams.push({ way, k, spots, was: way.old?.lanes?.[k] || null }); } yield 'airways'; }
  const free = (me, level, p) => { if (p.least > zero + level * STOREY) return false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of taken.get(key(p.x + a * CELL, p.z + b * CELL)) || []) if (o.me !== me && o.level === level && Math.hypot(o.x - p.x, o.z - p.z) < APART) return false; return true; };
  const stretches = (me, level) => { const out = []; let run = null; for (const p of me.spots) if (free(me, level, p)) { if (run) run.to = p.s; else out.push(run = { from: p.s, to: p.s }); } else run = null; return out; };
  const take = (me, level, { from, to }) => { me.way.lanes[me.k] = { level, from, to, y: zero + level * STOREY }; for (const p of me.spots) if (p.s >= from && p.s <= to) put(taken, key(p.x, p.z), { me, level, x: p.x, z: p.z }); };
  const shared = (me, r) => Math.min(r.to, me.was.to + me.way.old.by) - Math.max(r.from, me.was.from + me.way.old.by), kept = streams.filter(m => m.was);
  for (const again of [false, true]) for (const me of kept) { if (again && !me.way.lanes[me.k]) continue; const best = stretches(me, me.was.level).sort((a, b) => shared(me, b) - shared(me, a))[0]; if (!best || shared(me, best) <= 0) continue;
    if (again) { if (best.to - best.from >= SHORT) take(me, me.was.level, best); else me.way.lanes[me.k] = null; } else take(me, me.was.level, { from: Math.max(best.from, me.was.from + me.way.old.by), to: Math.min(best.to, me.was.to + me.way.old.by) }); }
  yield 'airways';
  for (const me of streams) { if (me.way.lanes[me.k]) continue; let low = Infinity, best = null, on = 0; for (const p of me.spots) low = Math.min(low, p.least); if (!Number.isFinite(low)) continue;
    for (let level = Math.ceil((low - zero) / STOREY), end = level + MOST; level < end; level++) { for (const r of stretches(me, level)) if (r.to - r.from > (best ? (best.to - best.from) * 1.05 : 0)) { best = r; on = level; } if (best && best.to - best.from >= me.way.long * 0.85) break; }
    if (best && best.to - best.from >= SHORT) take(me, on, best); yield 'airways'; }
  return ways;
}
export const setLanes = (...of) => finish(laneSteps(...of));
const GAP = 46, PACE = [15, 21], FEW = 0.248;                               // (FEW: how many of the places in a stream have a craft)
/** Where many long streets come together, fewer still: no more than `most` craft at a time, as a rule. */
export function thin(ways, most) { const usual = ways.reduce((n, w) => n + w.lanes.reduce((m, l) => m + (l ? (l.to - l.from) / GAP * FEW : 0), 0), 0); for (const w of ways) w.few = FEW * Math.min(1, most / (usual || 1)); return ways; }
/** The craft over one street after `time` seconds: calls put(x, y, z, heading, size, own: a number of its own, that it keeps) for each. One stream each way, in the lanes of laneSteps; all in a stream go equally fast, at least 28 m apart. */
export function fly(way, time, put) {
  for (const k of [0, 1]) {
    const lane = way.lanes?.[k]; if (!lane) continue;
    const sign = k ? -1 : 1, run = sign * PACE[k] * time, first = Math.ceil((way.phase - run) / GAP) - 1, last = Math.floor((way.phase + way.long - run) / GAP) + 1;
    for (let n = first; n <= last; n++) {
      const h = hash2(n * 7 + k, 91 + k * 13); if (h % 1000 >= (way.few ?? FEW) * 1000) continue;
      const s = n * GAP + run - way.phase + ((h >>> 7) % 100) / 100 * 18 - 9; if (s <= lane.from || s >= lane.to) continue;
      const size = smooth(0, 22, s - lane.from) * smooth(0, 22, lane.to - s);
      along(way, sign, s, (x, z, ux, uz) => put(x, lane.y + Math.sin(time * 0.7 + h % 10) * 0.35, z, Math.atan2(ux * sign, uz * sign), size, h));
    }
  }
}

/** The light along the kerbs, just inside the edge of the carriageway: runs of [x, y, z, metres along], broken off where another road joins. onRoad(x, z): whether a place is carriageway. */
export function kerbLines(roads, half, onRoad, heightOf) {
  const runs = [], STEP = 2;
  for (const r of roads) {
    if (!['street', 'arterial', 'lane'].includes(r.kind) || r.bridge || r.raised || r.tram || !r.width) continue;
    for (const side of [-1, 1]) {
      let run = [], along = 0; const end = () => { if (run.length > 3) runs.push(run); run = []; };
      for (let i = 1; i < r.points.length; i++) {
        const [ax, az] = r.points[i - 1], [bx, bz] = r.points[i], l = Math.hypot(bx - ax, bz - az); if (l < 0.05) continue; const ux = (bx - ax) / l, uz = (bz - az) / l, nx = -uz * side, nz = ux * side, n = Math.max(1, Math.round(l / STEP));
        for (let k = 0; k <= n; k++) { const t = k / n * l, off = r.width / 2 - 0.28, x = ax + ux * t + nx * off, z = az + uz * t + nz * off;
          if (Math.max(Math.abs(x), Math.abs(z)) > half - 1 || !onRoad(x - nx * 0.7, z - nz * 0.7) || onRoad(x + nx * 1.1, z + nz * 1.1)) { end(); continue; }
          const y = heightOf(x, z), was = run.at(-1); if (was && Math.hypot(was[0] - x, was[2] - z) < 0.3) continue; if (was && (x - was[0]) * ux + (z - was[2]) * uz < 0) continue; if (was && (Math.abs(was[1] - y) > 0.8 || Math.hypot(was[0] - x, was[2] - z) > STEP * 2)) end();
          run.push([x, y, z, along + t, nx, nz]); }
        along += l;
      }
      end();
    }
  }
  return runs;
}

const clock = { value: 0 };
/** Moves on what moves, once a frame, whichever town is shown. */
export const advanceFuture = dt => { clock.value += dt; };

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
function buildEdges(lines) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(GLOW) }), Math.max(1, lines.length)), tone = new THREE.Color(); mesh.count = lines.length; mesh.name = 'Edge lights';
  lines.forEach((e, i) => { D.set(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]); const l = D.length() || 1; Q.setFromUnitVectors(Z, D.divideScalar(l)); mesh.setMatrixAt(i, M.compose(P.set((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2), Q, S.set(e.wide, e.wide, l + e.wide))); mesh.setColorAt(i, tone.set(e.tone)); });
  return mesh;
}
const BITS = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;
function buildScreens(places) {
  const group = new THREE.Group(), n = places.length, case_ = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.5, metalness: 0.4 }), Math.max(1, n)); case_.count = n; group.add(case_); group.name = 'Screens';
  const g = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(1, 1), face = new Float32Array(n * 3); g.index = sheet.index; g.setAttribute('position', sheet.getAttribute('position')); g.setAttribute('uv', sheet.getAttribute('uv'));
  const pictures = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: clock }, toneMapped: false,
    vertexShader: 'attribute vec3 face; varying vec2 vU; varying vec3 vF; void main(){ vU=uv; vF=face; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; uniform float uTime; varying vec2 vU; varying vec3 vF;${BITS}${SCREEN_PICTURES}
void main(){
  vec2 m=vU*vF.xy, cell=vec2(.09); float px=max(length(dFdx(m)),length(dFdy(m))), led=smoothstep(.055,.016,px); vec2 mm=mix(m,(floor(m/cell)+.5)*cell,led), p=mm/vF.x; p.y=mm.y/vF.y;
  float s=vF.z, t=uTime+s*13., T=t/18.; int k=int(mod(floor(T)+floor(s),5.)), n=int(mod(floor(T)+floor(s)+1.,5.)); float w=smoothstep(.94,1.,fract(T));
  vec3 c=show(k,p,s,t); if(w>0.) c=mix(c,show(n,p,s,t),smoothstep(-.1,.1,w*1.2-.1-p.y));
  vec2 g=abs(fract(m/cell)-.5); c*=mix(1.,1.2*smoothstep(.5,.34,max(g.x,g.y)),led);
  vec2 e=min(m,vF.xy-m); c=mix(vec3(.31,.75,1.)*1.2,c,smoothstep(.07,.07+px,min(e.x,e.y)));
  gl_FragColor=vec4(c*c*.95,1.);
  #include <colorspace_fragment>
}` }), Math.max(1, n)); pictures.count = n;
  places.forEach((p, i) => { Q.setFromAxisAngle(Y, Math.atan2(p.nx, p.nz)); case_.setMatrixAt(i, M.compose(P.set(p.x - p.nx * 0.16, p.y, p.z - p.nz * 0.16), Q, S.set(p.wide + 0.5, p.high + 0.5, 0.3))); pictures.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q, S.set(p.wide, p.high, 1))); face.set([p.wide, p.high, p.seed], i * 3); });
  g.setAttribute('face', new THREE.InstancedBufferAttribute(face, 3)); group.add(pictures); return group;
}
function buildKerbs(runs) {
  const pos = [], along = [], idx = [];
  for (const run of runs) run.forEach(([x, y, z, t, nx, nz], i) => { const o = pos.length / 3; pos.push(x - nx * 0.04, y + 0.035, z - nz * 0.04, x + nx * 0.04, y + 0.035, z + nz * 0.04); along.push(t, t); if (i) idx.push(o - 2, o - 1, o, o, o - 1, o + 1); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: clock }, side: THREE.DoubleSide, toneMapped: false, transparent: true, depthWrite: false, ...OVER,
    vertexShader: 'attribute float along; varying float vT, vFar; void main(){ vT=along; vec4 v=modelViewMatrix*vec4(position,1.); vFar=length(v.xyz); gl_Position=projectionMatrix*v; }',
    fragmentShader: `precision highp float; uniform float uTime; varying float vT, vFar;
void main(){ float f=fract((vT-uTime*7.)/38.), pulse=smoothstep(.72,1.,f)*(1.-smoothstep(.995,1.,f)); vec3 c=mix(vec3(.10,.55,.95),vec3(.72,.62,1.6),pulse)*(.62+1.7*pulse);
  gl_FragColor=vec4(c,(.75+.25*pulse)*exp(-vFar*.006));
  #include <colorspace_fragment>
}` })); mesh.name = 'Kerb lights'; mesh.renderOrder = 2; return mesh;
}
/** One craft, nose to +z: a dark hull with a pale canopy, lit from below, white lamps in front and a red bar behind; and the light it trails. */
function craftShapes() {
  const pos = [], col = [], tone = new THREE.Color(), add = (g, color, power, ...m) => { const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(M.compose(P.set(m[0], m[1], m[2]), Q.identity(), S.set(m[3], m[4], m[5]))); const a = f.getAttribute('position'), n = f.getAttribute('normal'); tone.set(color).multiplyScalar(power);
    for (let i = 0; i < a.count; i++) { const lit = power < 1 ? 0.55 + 0.45 * n.getY(i) + 0.35 * Math.abs(n.getX(i)) : 1; pos.push(a.getX(i), a.getY(i), a.getZ(i)); col.push(tone.r * lit, tone.g * lit, tone.b * lit); } };
  const ball = () => new THREE.SphereGeometry(1, 12, 8), box = () => new THREE.BoxGeometry(1, 1, 1);
  add(ball(), '#6a5a70', 0.5, 0, 0, 0, 1.05, 0.42, 2.7); add(ball(), '#c9a7b8', 0.55, 0, 0.26, 0.35, 0.68, 0.36, 1.25); for (const s of [-1, 1]) { add(box(), '#5a4c60', 0.5, s * 1.18, -0.05, -1.0, 0.34, 0.24, 1.9); add(box(), TONES.cyan, 1.9, s * 1.18, -0.2, -1.0, 0.24, 0.07, 1.7); add(box(), '#fff2dc', 3, s * 0.55, -0.02, 2.36, 0.34, 0.1, 0.16); }
  add(box(), '#ff3f6a', 2.6, 0, 0.05, -2.62, 1.5, 0.09, 0.12);
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const tail = new THREE.BufferGeometry(), tp = [], tc = [], ti = []; for (const s of [-1, 1]) { const o = tp.length / 3; tp.push(s * 1.06, -0.15, -2, s * 1.3, -0.15, -2, s * 1.18, -0.15, -17); tc.push(0.16, 0.6, 1, 0.16, 0.6, 1, 0, 0, 0); ti.push(o, o + 1, o + 2); }
  tail.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tail.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); tail.setIndex(ti); return { hull, tail };
}
const CLEAR = 3.4;                                                           // (half of STOREY: it never comes into the stream above or below)
/** How far a craft should move up or down to let one who flies there by: `beside` metres off, `over` metres higher than them by its own height (or lower, below 0); way: the side it has taken, 1 or -1. */
export const giveWay = (beside, over, way) => Math.max(0, Math.min(CLEAR, CLEAR - over * way)) * way * (1 - smooth(9, 32, beside));
/** From here on a craft is drawn with the plainer of its two shapes, metres. */
const FAR = 75;
function buildCraft(ways, lite) {
  const most = ways.reduce((n, w) => n + w.lanes.reduce((m, l) => m + (l ? Math.ceil((l.to - l.from) / GAP) + 2 : 0), 0), 1);
  const group = new THREE.Group(), { hull, tail } = craftShapes(), some = (g, m, name) => { const i = new THREE.InstancedMesh(g, m, most); i.name = name; i.frustumCulled = false; i.castShadow = i.receiveShadow = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.count = 0; return i; }; group.name = 'Craft';
  let plain = some(hull, new THREE.MeshBasicMaterial({ vertexColors: true }), 'Craft, plain'); const tails = some(tail, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }), 'Craft trails'); group.add(plain, tails);
  const fine = [], sides = new Map(), paints = PAINTS.map(c => new THREE.Color(c)), counts = [0, 0]; let then = clock.value;
  const put = (list, n, tint) => { for (const { mesh, tinted } of list) { mesh.setMatrixAt(n, M); if (tinted) mesh.setColorAt(n, tint); } };
  /** Their modelled shapes (spacecar.js), once the file is there: until then, and if it never comes, they are the plain ones. */
  group.userData.dress = model => { if (!plain) return; for (const level of lite ? [2] : [1, 2]) fine.push(craftLevel(model, level).map(({ geometry, material, tinted }) => { const mesh = some(geometry, material, 'Craft ' + level); if (tinted) mesh.setColorAt(0, paints[0]); group.add(mesh); return { mesh, tinted }; })); group.remove(plain); plain.geometry.dispose(); plain.material.dispose(); plain = null; group.userData.update(); };
  /** eye: where it is seen from; me: { x, y, z } of one who flies among them, whom they let by. */
  group.userData.update = (eye = null, me = null) => { let n = 0; counts.fill(0); const dt = Math.min(0.1, Math.max(0, clock.value - then)); then = clock.value;
    for (const w of ways) fly(w, clock.value, (x, y, z, heading, size, own) => { if (n >= most || size < 0.02) return;
      if (me || sides.size) { const key = own + '|' + Math.round(heading * 9), beside = me ? Math.hypot(x - me.x, z - me.z) : Infinity; let at = sides.get(key);
        if (!at && beside < 32) sides.set(key, at = { off: 0, way: y >= me.y ? 1 : -1 });
        if (at) { const over = me ? y - me.y : 0; if (over * at.way < -2.5) at.way = -at.way; const want = beside < 32 ? giveWay(beside, over, at.way) : 0; at.off += Math.max(-9 * dt, Math.min(9 * dt, want - at.off)); y += at.off; if (beside >= 32 && Math.abs(at.off) < 0.01) sides.delete(key); } }
      Q.setFromAxisAngle(Y, heading); M.compose(P.set(x, y, z), Q, S.setScalar(size)); tails.setMatrixAt(n++, M); if (plain) { plain.setMatrixAt(n - 1, M); return; }
      M.compose(P.set(x, y - 0.75, z), Q, S.setScalar(size)); const k = lite || (eye && Math.hypot(x - eye.x, y - eye.y, z - eye.z) < FAR) ? 0 : 1; put(fine[k], counts[k]++, paints[own % 97 % paints.length]); });
    if (plain) { plain.count = n; plain.instanceMatrix.needsUpdate = true; } tails.count = n; tails.instanceMatrix.needsUpdate = true;
    fine.forEach((list, k) => { for (const { mesh, tinted } of list) { mesh.count = counts[k]; mesh.instanceMatrix.needsUpdate = true; if (tinted) mesh.instanceColor.needsUpdate = true; } }); };
  group.userData.update(); return group;
}

/** Made out here, because it is kept with the square: made inside futureSteps it would hold on to all that is there, the square before included, and that one to the one before it. */
const heightsOf = surface => (x, z) => surface.heightAt(x, z);
/** Everything of the above for a town, a piece at a time (steps.js). from, shift: that of the square one comes from, and what is added to its places. model: that of the craft, if it is there (spacecar.js). Returns a group for its surroundings; userData.update moves the craft. */
export function* futureSteps(world, { lite = false, from = null, shift = null, model = null } = {}) {
  const { scene, surface, lots = [] } = world, half = scene.size / 2, origin = scene.origin || null, group = new THREE.Group(); group.name = 'Future city';
  const bases = new Map(); for (const l of lots) if (l.front && Number.isFinite(l.front.y)) bases.set(l.index, l.front.y);
  const baseOf = (i, ring) => bases.get(i) ?? Math.max(...ring.map(p => surface.heightAt(p[0], p[1])).filter(Number.isFinite), 0);
  group.add(buildEdges(edgeLines(scene.buildings, half, baseOf, origin, lite ? 900 : 4200))); yield 'edge lights';
  group.add(buildScreens(screenPlaces(lots, scene.buildings, half, origin, lite ? 8 : 26))); yield 'screens';
  const road = (x, z) => { const v = surface.classAt(x, z); return v >= 14 && v <= 17; };                                           // (C.ALLEY to C.ARTERIAL, surface.js)
  group.add(buildKerbs(kerbLines(scene.roads, half, road, (x, z) => surface.heightAt(x, z)))); yield 'kerb lights';
  const all = airways(scene.roads, origin, Infinity), before = from?.userData; if (before?.ways && shift) carryAirways(all, before.ways, shift);
  const ways = [...all.filter(w => w.old), ...all.filter(w => !w.old)].slice(0, lite ? 5 : 14);                                      // (first the streets that had craft in the square before, or those would vanish before one's eyes)
  // the two squares may count heights from different zeros: what one ground lies above the other
  const rises = ways.filter(w => w.old).map(w => surface.heightAt(w.old.x, w.old.z) - before.heightAt(w.old.x - shift[0], w.old.z - shift[1])).filter(Number.isFinite).sort((a, b) => a - b), zero = rises.length ? before.zero + rises[rises.length >> 1] : 0;
  const heightAt = heightsOf(surface), inside = v => Math.min(half - 0.5, Math.max(0.5 - half, v)), topOf = (x, z) => surface.groundAt(inside(x), inside(z), 1e4);
  const houses = scene.buildings.map((b, i) => ({ ring: b.rings[0], top: Math.max(baseOf(i, b.rings[0]), ...b.rings[0].map(p => heightAt(p[0], p[1])).filter(Number.isFinite)) + b.height + (b.roofPlanes?.length ? 4 : 0) }));
  world.city?.getObjectByName('Hung bridges')?.traverse(o => { const p = o.geometry?.getAttribute('position')?.array; if (p) for (let i = 0; i < p.length; i += 9) if (Math.abs(p[i]) < half && Math.abs(p[i + 2]) < half) houses.push({ ring: [[p[i], p[i + 2]], [p[i + 3], p[i + 5]], [p[i + 6], p[i + 8]]], top: Math.max(p[i + 1], p[i + 4], p[i + 7]) }); });
  yield* laneSteps(ways, topOf, houses, zero, half);
  for (const w of ways) delete w.old;
  const craft = buildCraft(thin(ways, lite ? 9 : 35), lite); if (model) craft.userData.dress(model); group.add(craft);
  Object.assign(group.userData, { update: craft.userData.update, dress: craft.userData.dress, ways, zero, heightAt });
  for (const top of group.children) top.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = false; if (o.isInstancedMesh) o.instanceMatrix.needsUpdate = true; if (o.name !== 'Kerb lights') o.frustumCulled = false; });
  return group;
}
