// Something that has happened in the street, set out to be looked at. One kind for now, 'downed-line': on a windy day a limb has broken off a tree
// and taken down one of the three bare conductors of an overhead distribution line. The live end lies on the ground and arcs: a flickering blue-white light, sparks, a little
// smoke, a scorched patch. The other two still hang, and swing in the wind with the wires of the spans on either side.
//
// The line is built as a three-phase, three-wire medium-voltage line is: a wooden pole with a crossarm square to the line, held by two flat braces, a
// pin insulator near each end of the arm and one on the pole top, and a conductor tied in the groove of each. No wire touches wood.
//
// The map brings it (scene.incident, from raw.incident): { kind, at: [x, z], along: [dx, dz] | null }. `at` is where the live end lies and `along` the
// way the line runs; without it the line follows the nearest street. Nothing here is surveyed: the poles, the tree and the limb are placed by rule.
// layIncident is only arithmetic (tests/incident.mjs); buildIncident makes what is drawn and what moves.
import * as THREE from 'three';
import { C } from './surface.js';
import { WIND_DIR, addSway } from './life.js';
import { growTree, leafAtlas } from './style/tree-model.js';

/** Metres: a pole above the ground, pole to pole, from the pole behind to the live end, a span's sag in still air; the crossarm's length, its middle below
 *  the pole top, how far out its insulators stand; the groove a conductor lies in, above the wood its insulator stands on. */
export const LINE = { pole: 10.4, span: 44, back: 14, sag: 0.85, arm: 3.05, drop: 0.62, out: 1.37, groove: 0.42 };
const ARM = [0.1, 0.12], FACE = 0.17;   // the arm's thickness and depth; how far its middle stands off the pole's, along the line
/** Where a conductor lies on a pole: k is -1 or 1 for the insulator at that end of the crossarm, 0 for the one on the pole top. */
export const groove = (p, dir, k) => k ? [p.x + dir[0] * FACE - dir[1] * LINE.out * k, p.top - LINE.drop + ARM[1] / 2 + LINE.groove, p.z + dir[1] * FACE + dir[0] * LINE.out * k] : [p.x, p.top + LINE.groove, p.z];
const clampIn = (v, half) => Math.max(-half, Math.min(half, v));
const unit = (x, z) => { const l = Math.hypot(x, z); return l > 1e-6 ? [x / l, z / l] : null; };

/** The way the nearest street runs at a point, or null where there is none within `reach` metres. */
function streetWay(scene, x, z, reach = 120) {
  let best = null, d = reach * reach;
  for (const road of scene.roads || []) { if (road.kind === 'rail' || !road.points) continue; const p = road.points;
    for (let i = 0; i + 1 < p.length; i++) { const ax = p[i][0], az = p[i][1], bx = p[i + 1][0] - ax, bz = p[i + 1][1] - az, l2 = bx * bx + bz * bz; if (l2 < 1) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2)), q = (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2; if (q < d) { d = q; best = unit(bx, bz); } } }
  return best;
}

/**
 * Where everything stands, in the town's metres (x east, z south, y up). Returns null when the incident is not in this square.
 * { at, dir, side, phase, poles: [{ x, y, z, top }], hot, dead, spans: [{ a, b, k }], tree, limb, scar, tip, stand, look }
 */
export function layIncident(scene, surface) {
  const inc = scene.incident; if (!inc || inc.kind !== 'downed-line' || !Array.isArray(inc.at)) return null;
  const half = scene.size / 2, edge = half - 6; if (!(Math.abs(inc.at[0]) <= half && Math.abs(inc.at[1]) <= half)) return null;
  const dir = (inc.along && unit(inc.along[0], inc.along[1])) || streetWay(scene, inc.at[0], inc.at[1]) || [1, 0], n = [-dir[1], dir[0]];
  const cls = (x, z) => surface.classAt(clampIn(x, half - 1), clampIn(z, half - 1));
  const hard = v => v === C.BUILDING || v === C.WATER || v === C.RAIL, road = v => v >= C.ALLEY && v <= C.ARTERIAL;
  // A line drawn down the middle of a street stands on its verge: the whole run is moved sideways, as little as will do, until its poles and the live end are off the carriageway and out of the houses.
  const runs = [-LINE.back - LINE.span, -LINE.back, LINE.span - LINE.back, 2 * LINE.span - LINE.back];
  const inside = (x, z) => Math.abs(x) < half - 2 && Math.abs(z) < half - 2;
  const fault = k => { const x0 = clampIn(inc.at[0], edge) + n[0] * k, z0 = clampIn(inc.at[1], edge) + n[1] * k; let bad = hard(cls(x0, z0)) ? 8 : road(cls(x0, z0)) ? 2 : 0;
    for (const s of runs) { const x = x0 + dir[0] * s, z = z0 + dir[1] * s; if (!inside(x, z)) continue; const v = cls(x, z); bad += hard(v) ? 3 : road(v) ? 1 : 0; }
    for (const s of [-10, -6, -3]) { const v = cls(x0 + dir[0] * s, z0 + dir[1] * s); bad += hard(v) ? 3 : 0; } return bad; };
  let shift = 0, least = fault(0);
  for (let k = 2; k <= 10 && least > 0; k++) for (const s of [k, -k]) { const f = fault(s); if (f < least) { least = f; shift = s; } }
  const at = [clampIn(inc.at[0], edge) + n[0] * shift, clampIn(inc.at[1], edge) + n[1] * shift].map(v => clampIn(v, edge));
  const ground = (x, z) => surface.groundAt(clampIn(x, half - 1), clampIn(z, half - 1), null), along = (s, k = 0) => [at[0] + dir[0] * s + n[0] * k, at[1] + dir[1] * s + n[1] * k];
  const poles = []; for (const s of runs) { const [x, z] = along(s); if (!inside(x, z)) continue; const y = ground(x, z); poles.push({ x, y, z, top: y + LINE.pole, s }); }
  const A = poles.find(p => p.s === -LINE.back) || null, B = poles.find(p => p.s === LINE.span - LINE.back) || null;
  // the tree stands on the side the wind comes from, so that what it drops is carried on to the line
  const cross = WIND_DIR[0] * n[0] + WIND_DIR[1] * n[1], side = cross > 0 ? -1 : 1, free = ([x, z]) => inside(x, z) && !hard(cls(x, z)) && !road(cls(x, z));
  let treeAt = null; for (const s of [side, -side]) { for (const far of [5.5, 4.5, 7, 8.5]) { for (const a of [-4, -7, -1]) { const p = along(a, s * far); if (free(p)) { treeAt = { p, s, a }; break; } } if (treeAt) break; } if (treeAt) break; }
  treeAt ||= { p: along(-4, side * 5.5), s: side, a: -4 };
  const height = 11, tree = { x: treeAt.p[0], z: treeAt.p[1], y: ground(...treeAt.p), height };
  // the limb lies where it fell: its butt towards the tree, its crown over the wire and past it
  const butt = along(-2.2, treeAt.s * 2.6), crown = along(-2.6, -treeAt.s * 2.2), limb = { x: butt[0], z: butt[1], y: ground(...butt), to: [crown[0] - butt[0], crown[1] - butt[1]], length: 4.8 };
  const toLine = unit(at[0] + dir[0] * treeAt.a - tree.x, at[1] + dir[1] * treeAt.a - tree.z) || n, scar = { x: tree.x + toLine[0] * 0.2, y: tree.y + height * 0.47, z: tree.z + toLine[1] * 0.2, way: toLine };
  // the wire that came down, from the pole it still hangs on: through the air, then on the ground to its live end
  const tip = [at[0], ground(at[0], at[1]) + 0.12, at[1]], drift = [WIND_DIR[0] - dir[0] * (WIND_DIR[0] * dir[0] + WIND_DIR[1] * dir[1]), WIND_DIR[1] - dir[1] * (WIND_DIR[0] * dir[0] + WIND_DIR[1] * dir[1])];
  const phase = treeAt.s;   // the conductor on the tree's side of the arm came down
  const fallen = (from, sign, reach, lies, power) => { const tied = groove(from, dir, phase), pts = [tied], top = tied[1] - from.y;
    for (let i = 1; i <= 14; i++) { const t = i / 14, d = FACE * sign * (1 - t) + reach * t, blown = 0.7 * Math.sin(Math.PI * t), [x, z] = along(from.s + sign * d, LINE.out * phase * (1 - t)); pts.push([x + drift[0] * blown, ground(x, z) + Math.max(0.04, top * (1 - t) ** power), z + drift[1] * blown]); }
    for (let i = 1; i <= lies * 2; i++) { const d = reach + i / 2, w = 0.13 * Math.sin(d * 1.3 + from.s), [x, z] = along(from.s + sign * d, w); pts.push([x, ground(x, z) + 0.04, z]); }
    return pts; };
  const hot = A ? [...fallen(A, 1, 7, LINE.back - 7.5, 1.9), tip] : [[tip[0] - dir[0] * 3, tip[1] - 0.08, tip[2] - dir[1] * 3], tip], dead = B ? fallen(B, -1, 5, 8, 1.7) : null;
  // the spans that still hang: all three conductors, but for the one between the two poles where it broke
  const spans = []; for (let i = 0; i + 1 < poles.length; i++) { const a = poles[i], b = poles[i + 1], broken = a === A && b === B;
    for (const k of [-1, 0, 1]) if (!(broken && k === phase)) spans.push({ a: groove(a, dir, k), b: groove(b, dir, k), k }); }
  // whoever comes to look stands on the far side of the line from the tree, past the live end, and looks back at it
  const stand = along(9, -treeAt.s * 6.5), look = along(-2);
  return { at, dir, n, side: treeAt.s, phase, shift, poles, hot, dead, spans, tree, limb, scar, tip, stand: stand.map(v => clampIn(v, edge)), look };
}

// ---------------------------------------------------------------- what is drawn
/** A thin tube through points [x, y, z]. */
function rope(pts, r, sides = 5) {
  const pos = [], idx = [], d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), east = new THREE.Vector3(1, 0, 0), n = pts.length;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)]; d.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize(); a.crossVectors(d, Math.abs(d.y) > 0.9 ? east : up).normalize(); b.crossVectors(d, a);
    for (let s = 0; s < sides; s++) { const t = s / sides * Math.PI * 2, cx = Math.cos(t) * r, sx = Math.sin(t) * r; pos.push(p[0] + a.x * cx + b.x * sx, p[1] + a.y * cx + b.y * sx, p[2] + a.z * cx + b.z * sx); } }
  for (let i = 0; i + 1 < n; i++) for (let s = 0; s < sides; s++) { const p = i * sides + s, q = i * sides + (s + 1) % sides; idx.push(p, q, p + sides, q, q + sides, p + sides); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** A span between two points, hanging `sag` metres at its middle, as points relative to its first end. */
export function hang(a, b, sag, n = 12) { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([(b[0] - a[0]) * t, (b[1] - a[1]) * t - sag * 4 * t * (1 - t), (b[2] - a[2]) * t]); } return pts; }

/** A porcelain pin insulator turned on its axis, the groove for the wire at its origin: two skirts that shed the rain, a waist and a crown. */
function insulator() {
  const outline = [[0.03, -0.27], [0.1, -0.29], [0.135, -0.26], [0.12, -0.22], [0.07, -0.18], [0.075, -0.165], [0.115, -0.15], [0.105, -0.11], [0.062, -0.07], [0.052, -0.03], [0.045, 0], [0.056, 0.03], [0.05, 0.05], [0, 0.058]];
  return new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 18);
}

/** Sparks and smoke: points that are thrown, fall and fade, kept and used again. Drawn as the dust underfoot is (createPuffs in life.js). */
function motes(capacity, additive) {
  const pos = new Float32Array(capacity * 3), vel = new Float32Array(capacity * 3), life = new Float32Array(capacity), span = new Float32Array(capacity), size = new Float32Array(capacity), alpha = new Float32Array(capacity), col = new Float32Array(capacity * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1)); geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexColors: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: 'attribute float aSize; attribute float aAlpha; varying float vA; varying vec3 vC; void main(){ vA = aAlpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * 620.0 / max(0.1, -mv.z); }',
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }' });
  const points = new THREE.Points(geometry, material); points.frustumCulled = false;
  let next = 0;
  return { points, pos, vel, life, span, size, alpha, col, capacity, take() { const i = next; next = (next + 1) % capacity; return i; }, sent() { for (const name of ['position', 'aSize', 'aAlpha', 'color']) geometry.attributes[name].needsUpdate = true; } };
}

/** The arc at the live end: when it burns and how brightly. It strikes, gutters and goes out for a moment, as an arc to earth does. */
export function arcClock(random = Math.random) {
  let on = true, left = 0.8, level = 1, surge = 0;
  return { get on() { return on; }, get level() { return on ? level : 0; },
    step(dt) { left -= dt; if (left <= 0) { on = !on; left = on ? 0.25 + random() * 1.35 : 0.08 + random() * 0.6; if (on) surge = 0.12; }
      surge = Math.max(0, surge - dt); level = on ? Math.min(1.5, 0.45 + 0.55 * random() + (surge > 0 ? 0.5 : 0)) : 0; return level; } };
}

const dot = () => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(200,225,255,0.85)'); g.addColorStop(0.55, 'rgba(120,170,255,0.25)'); g.addColorStop(1, 'rgba(90,140,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

/**
 * The incident as a group for the town's environment, or null when the town has none. group.userData: { lay, update(dt, eye), arc }.
 * Poles and the tree's trunk are solid; the wires are not.
 */
export function buildIncident(scene, preset, surface) {
  const lay = layIncident(scene, surface); if (!lay) return null;
  const c = preset.conditions || {}, blow = c.wind ?? 1, night = Boolean(preset.mood?.night), group = new THREE.Group(); group.name = 'Incident';
  const cast = m => { m.castShadow = true; m.receiveShadow = true; return m; }, wood = new THREE.MeshStandardMaterial({ color: '#5b4736', roughness: 0.94 }), steel = new THREE.MeshStandardMaterial({ color: '#8a8f93', roughness: 0.6, metalness: 0.5 }),
    glaze = new THREE.MeshStandardMaterial({ color: '#7a4a35', roughness: 0.22 }), sawn = new THREE.MeshStandardMaterial({ color: '#77685a', roughness: 0.92 }), wire = new THREE.MeshStandardMaterial({ color: '#83888b', roughness: 0.5, metalness: 0.45 });   // bare aluminium, weathered
  // ---- poles: a wooden pole, the crossarm bolted to its face, two flat braces under it, and three pin insulators
  const shed = insulator(), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-lay.n[1], lay.n[0])), dirX = lay.dir[0], dirZ = lay.dir[1];
  const bar = (a, b, w, t, material) => { const m = cast(new THREE.Mesh(new THREE.BoxGeometry(w, 1, t), material)), d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); m.scale.y = d.length();
    d.normalize(); const along = new THREE.Vector3(dirX, 0, dirZ), across = new THREE.Vector3().crossVectors(d, along); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, d, along)); group.add(m); return m; };
  for (const p of lay.poles) {
    const pole = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.16, LINE.pole + 0.6, 10), wood)); pole.position.set(p.x, p.y + LINE.pole / 2 - 0.3, p.z); group.add(pole);
    const fx = p.x + dirX * FACE, fz = p.z + dirZ * FACE, armY = p.top - LINE.drop, at = (k, y, f = 0) => [fx + lay.n[0] * k + dirX * f, y, fz + lay.n[1] * k + dirZ * f];
    const arm = cast(new THREE.Mesh(new THREE.BoxGeometry(LINE.arm, ARM[1], ARM[0]), sawn)); arm.position.set(fx, armY, fz); arm.quaternion.copy(turn); arm.name = 'Crossarm'; group.add(arm);
    for (const s of [-1, 1]) bar(at(0.7 * s, armY - 0.03, 0.055), at(0.03 * s, armY - 0.66, -0.03), 0.045, 0.01, steel);
    const bolt = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), steel)); bolt.position.set(p.x + dirX * 0.06, armY, p.z + dirZ * 0.06); bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dirX, 0, dirZ)); group.add(bolt);
    for (const k of [-1, 0, 1]) { const [x, y, z] = groove(p, lay.dir, k), foot = y - LINE.groove;
      const pin = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.3, 8), steel)); pin.position.set(x, foot + 0.1, z); group.add(pin);
      const body = cast(new THREE.Mesh(shed, glaze)); body.position.set(x, y, z); body.name = 'Insulator'; group.add(body); }
    surface.solids?.circle(p.x, p.z, 0.2, LINE.pole);
  }
  // ---- the spans that still hang: each swings about the line between its two ends, further in a gust
  const swings = [];
  for (const s of lay.spans) { const m = cast(new THREE.Mesh(rope(hang(s.a, s.b, LINE.sag, 20), 0.016), wire)); m.receiveShadow = false;   // (thicker than life, as a wire against the sky reads)
    const axis = new THREE.Vector3(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]).normalize(), holder = new THREE.Group(); holder.position.set(...s.a); holder.add(m); group.add(holder);
    swings.push({ holder, axis, across: WIND_DIR[0] * axis.z - WIND_DIR[1] * axis.x, phase: s.a[0] * 0.31 + s.a[2] * 0.27 + s.k * 0.4 }); }
  // ---- the wire that came down, and the dead end hanging from the next pole
  const hot = cast(new THREE.Mesh(rope(lay.hot, 0.018), wire)); hot.name = 'Downed wire'; group.add(hot);
  if (lay.dead) group.add(cast(new THREE.Mesh(rope(lay.dead, 0.018), wire)));
  // ---- the tree, the scar where the limb tore off, and the limb where it fell
  const sp = preset.trees?.species?.broadleaf || Object.values(preset.trees?.species || {}).find(s => s.shape === 'round') || {}, spec = { trunk: sp.trunk || '#6b5a48', leaves: sp.leaves || ['#4f8a3c', '#5a9645', '#467c36'], bare: sp.bare, height: [9, 12] };
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), leafMap = typeof document === 'undefined' ? null : leafAtlas();
  const leafy = flutter => addSway(new THREE.MeshStandardMaterial({ vertexColors: true, map: leafMap, alphaTest: leafMap ? 0.5 : 0, side: THREE.DoubleSide, roughness: 0.86 }), { strength: flutter ? 0.004 : 0.034, flutter: flutter || 0.02 });
  const plant = (g, x, y, z, size, mat) => { const trunk = cast(new THREE.Mesh(g.wood, bark)), crown = cast(new THREE.Mesh(g.leaves, mat)), t = new THREE.Group(); crown.receiveShadow = false; t.add(trunk, crown); t.position.set(x, y, z); t.scale.setScalar(size); group.add(t); return t; };
  const standing = plant(growTree('round', spec, 41, lay.tree.height), lay.tree.x, lay.tree.y, lay.tree.z, lay.tree.height, leafy(0)); standing.name = 'Tree that lost a limb';
  surface.solids?.circle(lay.tree.x, lay.tree.z, 0.45, 4);
  const pale = new THREE.MeshStandardMaterial({ color: '#e2cfa3', roughness: 0.8 }), stub = cast(new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.7, 7), pale));
  stub.position.set(lay.scar.x + lay.scar.way[0] * 0.3, lay.scar.y, lay.scar.z + lay.scar.way[1] * 0.3); stub.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(lay.scar.way[0], 0.35, lay.scar.way[1]).normalize()); stub.name = 'Torn stub'; group.add(stub);
  const fallen = plant(growTree('round', spec, 58, lay.limb.length), lay.limb.x, lay.limb.y + 0.45, lay.limb.z, lay.limb.length, leafy(0.012)); fallen.name = 'Fallen limb';
  fallen.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(lay.limb.to[0], 0.6, lay.limb.to[1]).normalize());
  const butt = cast(new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 7), pale)); butt.position.set(lay.limb.x, lay.limb.y + 0.42, lay.limb.z); butt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-lay.limb.to[0], -0.4, -lay.limb.to[1]).normalize()); group.add(butt);
  // ---- the arc: a scorched patch, a glare, short bolts to the ground, a light on what is near, sparks and smoke
  const [tx, ty, tz] = lay.tip, floor = ty - 0.12;
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24), new THREE.MeshBasicMaterial({ color: '#12100d', transparent: true, opacity: 0.6, depthWrite: false })); scorch.rotation.x = -Math.PI / 2; scorch.position.set(tx, floor + 0.035, tz); scorch.name = 'Scorched ground'; group.add(scorch);
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color: '#cfe3ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glare.position.set(tx, ty + 0.1, tz); glare.name = 'Arc glare'; group.add(glare);
  const boltAt = new Float32Array(12 * 3), boltG = new THREE.BufferGeometry(); boltG.setAttribute('position', new THREE.BufferAttribute(boltAt, 3));
  const bolts = new THREE.LineSegments(boltG, new THREE.LineBasicMaterial({ color: '#eaf3ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); bolts.frustumCulled = false; bolts.name = 'Arc'; group.add(bolts);
  const light = new THREE.PointLight('#a9ccff', 0, 26, 2); light.position.set(tx, ty + 0.5, tz); light.name = 'Arc light'; group.add(light);
  const sparks = motes(260, true), smoke = motes(40, false); sparks.points.name = 'Sparks'; smoke.points.name = 'Arc smoke'; group.add(sparks.points, smoke.points);
  const arc = arcClock(), peak = night ? 16 : 46, groundAt = (x, z) => { const h = scene.size / 2 - 1; return surface.groundAt(clampIn(x, h), clampIn(z, h), null); };
  const strike = () => { for (let path = 0; path < 2; path++) { let x = tx, y = ty, z = tz; const a = Math.random() * Math.PI * 2, far = 0.15 + Math.random() * 0.45, ex = tx + Math.cos(a) * far, ez = tz + Math.sin(a) * far, ey = floor + 0.02;
    for (let k = 0; k < 3; k++) { const t = (k + 1) / 3, j = k === 2 ? 0 : 0.09, nx = tx + (ex - tx) * t + (Math.random() - 0.5) * j, ny = ty + (ey - ty) * t + (Math.random() - 0.5) * j, nz = tz + (ez - tz) * t + (Math.random() - 0.5) * j, o = (path * 3 + k) * 6;
      boltAt.set([x, y, z, nx, ny, nz], o); x = nx; y = ny; z = nz; } } boltG.attributes.position.needsUpdate = true; };
  const throwSpark = () => { const i = sparks.take(), a = Math.random() * Math.PI * 2, tilt = Math.random() ** 0.6 * 1.15, v = 2.2 + Math.random() * 5.2;
    sparks.pos.set([tx, ty + 0.05, tz], i * 3); sparks.vel.set([Math.cos(a) * Math.sin(tilt) * v + WIND_DIR[0] * blow * 0.9, Math.cos(tilt) * v, Math.sin(a) * Math.sin(tilt) * v + WIND_DIR[1] * blow * 0.9], i * 3);
    sparks.life[i] = sparks.span[i] = 0.35 + Math.random() * 0.75; sparks.size[i] = 0.045 + Math.random() * 0.045; sparks.alpha[i] = 1; };
  const puff = () => { const i = smoke.take(); smoke.pos.set([tx + (Math.random() - 0.5) * 0.3, ty + 0.1, tz + (Math.random() - 0.5) * 0.3], i * 3); smoke.vel.set([WIND_DIR[0] * (0.6 + blow * 0.9), 0.7 + Math.random() * 0.5, WIND_DIR[1] * (0.6 + blow * 0.9)], i * 3);
    smoke.life[i] = smoke.span[i] = 1.6 + Math.random() * 1.2; smoke.size[i] = 0.35 + Math.random() * 0.25; smoke.alpha[i] = 0.22; const s = 0.5 + Math.random() * 0.12; smoke.col.set([s, s, s * 1.03], i * 3); };
  let clock = 0, struck = 0, owed = 0, smoked = 0;
  const update = (dt, eye) => {
    clock += dt;
    for (const s of swings) { const gust = 0.55 + 0.45 * Math.sin(clock * 0.55 - s.phase * 0.14) + 0.35 * Math.max(0, Math.sin(clock * 0.21 - s.phase * 0.04));
      s.holder.quaternion.setFromAxisAngle(s.axis, s.across * blow * (0.07 * gust + 0.035 * Math.sin(clock * 1.9 + s.phase) + 0.012 * Math.sin(clock * 4.3 + s.phase * 2))); }
    if (eye && (eye.x - tx) ** 2 + (eye.z - tz) ** 2 > 400 * 400) { light.intensity = 0; glare.visible = bolts.visible = false; return; }   // out of sight: nothing burns for nobody
    const level = arc.step(dt), on = level > 0;
    light.intensity = peak * level; glare.visible = bolts.visible = on; if (on) { const k = 0.5 + level * 0.9; glare.scale.set(k, k, 1); glare.material.opacity = Math.min(1, 0.55 + level * 0.4); }
    if (on && (struck -= dt) <= 0) { struck = 0.04; strike(); }
    if (on) { owed += dt * 150 * level; while (owed >= 1) { owed--; throwSpark(); } if ((smoked -= dt) <= 0) { smoked = 0.13; puff(); } }
    for (let i = 0; i < sparks.capacity; i++) { if (sparks.life[i] <= 0) { sparks.alpha[i] = 0; continue; } sparks.life[i] -= dt; const o = i * 3;
      sparks.vel[o + 1] -= 9.8 * dt; sparks.pos[o] += sparks.vel[o] * dt; sparks.pos[o + 1] += sparks.vel[o + 1] * dt; sparks.pos[o + 2] += sparks.vel[o + 2] * dt;
      if (sparks.vel[o + 1] < 0) { const g = groundAt(sparks.pos[o], sparks.pos[o + 2]) + 0.02; if (sparks.pos[o + 1] < g) { sparks.pos[o + 1] = g; sparks.vel[o + 1] *= -0.35; sparks.vel[o] *= 0.6; sparks.vel[o + 2] *= 0.6; } }   // it skips once or twice on the ground
      const t = Math.max(0, sparks.life[i] / sparks.span[i]); sparks.alpha[i] = Math.min(1, t * 1.6); sparks.col.set([1, 0.45 + 0.5 * t, 0.12 + 0.6 * t * t], o); }   // white-hot, then yellow, then a dull orange
    for (let i = 0; i < smoke.capacity; i++) { if (smoke.life[i] <= 0) { smoke.alpha[i] = 0; continue; } smoke.life[i] -= dt; const o = i * 3;
      smoke.pos[o] += smoke.vel[o] * dt; smoke.pos[o + 1] += smoke.vel[o + 1] * dt; smoke.pos[o + 2] += smoke.vel[o + 2] * dt; smoke.size[i] += dt * 0.7; smoke.alpha[i] = Math.min(smoke.alpha[i], Math.max(0, smoke.life[i] / smoke.span[i]) * 0.5); }
    sparks.sent(); smoke.sent();
  };
  group.userData = { lay, update, arc, sparks, smoke, light };
  return group;
}
