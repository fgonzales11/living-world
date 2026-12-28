// The animals of a town: dogs on a lead beside some of the people of traffic.js, pigeons and sparrows on pavements and squares that fly up from whoever comes too near and settle elsewhere, ducks
// and geese where there is water, gulls over it. They live round the one who plays, come and go out of sight, and go along into the next square. creatures.js moves them, animal-models.js draws them.
// `quality.animals` is the most dogs and waterfowl at once, `quality.birds` the most small birds. Nothing is fetched before the level asks for it.
import * as THREE from 'three';
import { loadAnimal, Herd, coat, plumage } from './animal-models.js';
import { Quadruped, Bird, BIRDS } from './creatures.js';
import { quality } from './style/quality.js';
import { C } from './surface.js';

const { sin, cos, hypot, min, max, abs, PI, atan2, random } = Math, frac = v => v - Math.floor(v), away = (a, b) => { const d = b - a; return atan2(sin(d), cos(d)); }, pick = list => list[Math.floor(random() * list.length)], tint = c => new THREE.Color(c);
/** seen: metres to which each kind is drawn; most: how many a herd can hold. */
const DRAWN = { shepherd: { seen: 120, most: 10 }, beagle: { seen: 90, most: 10 }, pigeon: { seen: 70, most: 56 }, sparrow: { seen: 38, most: 28 }, mallard: { seen: 90, most: 12 }, hen: { seen: 90, most: 12, of: 'mallard' }, goose: { seen: 120, most: 8 }, gull: { seen: 260, most: 8 } };
const COATS = { shepherd: ['#ffffff', '#c9b9a8', '#8f8a86', '#fff0d8'], beagle: ['#ffffff', '#f3e6d6', '#d9cdbf', '#fff6ea'] }, FEATHERS = { pigeon: ['#ffffff', '#f2f4f8', '#c8ccd4', '#8d929c', '#e8d6c8', '#a4a8b0'], sparrow: ['#ffffff', '#e8dccb', '#d8cdbd'] };
const ROADWAY = new Set([C.RAIL, C.ALLEY, C.LANE, C.STREET, C.ARTERIAL]);
const FOOTING = new Set([C.SIDEWALK, C.PROMENADE, C.PLAZA, C.FOOTPATH, C.PLAY, C.SAND, C.ALLEY]);   // (not the lawns: the grass there is taller than a sparrow)

export function createAnimals({ sim, lite = false, warm = null }) {
  const group = new THREE.Group(); group.name = 'Animals'; const herds = {}, asked = {}, dogs = new Map(), flocks = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), V = new THREE.Vector3(), frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1), leash = leads(DRAWN.shepherd.most * 2); group.add(leash.group);
  let town = null, world = null, clock = 0, search = 0, eye = null, wet = [];
  const sees = (x, y, z, r = 1.5) => { ball.center.set(x, y, z); ball.radius = r; return frustum.intersectsSphere(ball); }, hidden = (x, y, z) => hypot(x - eye.x, z - eye.z) > 110 || !sees(x, y, z, 2);
  /** The herd of a kind, or null while its model is on its way. */
  function herd(kind) {
    if (herds[kind] || asked[kind]) return herds[kind] || null; asked[kind] = true; const { most, of = kind } = DRAWN[kind];
    loadAnimal(of, { small: lite, coat: kind === of ? null : kind }).then(async model => { const dog = kind === 'shepherd' || kind === 'beagle', h = new Herd(model, most, { dress: m => dog ? coat(m, kind === 'shepherd' ? { fine: 620, deep: 0.42, legs: 0.34 } : { fine: 900, deep: 0.22, legs: 0.2 }) : plumage(m, kind) }); try { await warm?.(h.group); } catch { /* drawn all the same */ } group.add(h.group); herds[kind] = h; }).catch(e => console.warn('No ' + kind + ':', e.message));
    return null;
  }
  const canStand = (x, z, y) => abs(x) < town.half - 1.5 && abs(z) < town.half - 1.5 && town.walkable(x, z, y), ground = (x, z, y) => town.ground(x, z, y);
  const waterAt = (x, z) => { if (abs(x) > town.half - 1 || abs(z) > town.half - 1) return NaN; return world.surface.wet.at(x, z) ? world.surface.waterAt(x, z) : NaN; };

  // ------------------------------------------------------------------ dogs
  const dogOf = p => { const k = frac(p.look * 57.31); return k < 0.34 ? (frac(p.look * 91.7) < 0.52 ? 'shepherd' : 'beagle') : null; };
  function dogsOut(first) {
    const most = Math.round(quality.animals * 0.6); for (const [p, d] of dogs) if (!sim.people.includes(p)) dogs.delete(p); else if (dogs.size > most && hidden(d.x, d.y, d.z)) dogs.delete(p);
    for (const p of sim.people) { if (dogs.size >= most) break; if (dogs.has(p) || p.alone || p.with || p.goal || p.carry === 'phone' || !dogOf(p)) continue; const kind = dogOf(p), h = herd(kind); if (!h || !(first || !p.metDog && clock < 1 || hidden(p.x, p.y, p.z))) continue;
      const side = frac(p.look * 13.7) < 0.7 ? 1 : -1, x = p.x + cos(p.heading) * side * 0.6, z = p.z - sin(p.heading) * side * 0.6; if (!canStand(x, z, p.y)) continue;
      p.dog = true; dogs.set(p, { kind, body: new Quadruped(kind, h.model.joints, frac(p.look * 7.7)), side, color: tint(COATS[kind][Math.floor(frac(p.look * 41.3) * 4)]), x, z, y: ground(x, z, p.y), h: p.heading, v: p.v, still: 0, mood: 0, state: {}, lead: frac(p.look * 3.3), ahead: 0.25 + frac(p.look * 19) * 0.45 }); }
  }
  function walkDog(d, p, dt, me) {
    // where it would like to be: beside its owner, a little ahead, on the other side when a wall or the kerb's furniture is in the way
    const s = sin(p.heading), c = cos(p.heading), spot = side => [p.x + c * side * 0.58 + s * d.ahead, p.z - s * side * 0.58 + c * d.ahead]; const firm = ROADWAY.has(world.surface.classAt(p.x, p.z)) ? canStand : (x, z, y) => canStand(x, z, y) && !ROADWAY.has(world.surface.classAt(x, z)); /* (a dog keeps to the pavement its owner is on: it does not walk, wait or sit in the road beside it) */ let [tx, tz] = spot(d.side); if (!firm(tx, tz, p.y)) { const [ox, oz] = spot(-d.side); if (firm(ox, oz, p.y)) { d.side = -d.side; tx = ox; tz = oz; } else { tx = p.x - s * 0.7; tz = p.z - c * 0.7; } }
    const dx = tx - d.x, dz = tz - d.z, off = hypot(dx, dz), going = p.v > 0.25; d.still = going ? 0 : d.still + dt; let want = 0, face = d.h;
    if (going) { const along = dx * s + dz * c; want = max(0, p.v + along * 1.3); face = atan2(dx + s * max(0.7, p.v * 1.1), dz + c * max(0.7, p.v * 1.1)); d.mood = 0; }
    else if (off > 0.55 && d.still < 6) { want = min(0.8, off); face = atan2(dx, dz); }
    if (off > 6) { d.x = tx; d.z = tz; d.body.step.set = false; }
    d.v += max(-5 * dt, min(3 * dt, want - d.v)); if (d.v < 0.04 && !want) d.v = 0; const turn = away(d.h, face), rate = d.v > 0.05 ? max(-2.6, min(2.6, turn * 3.4)) : 0; d.h += rate * dt;
    const nx = d.x + sin(d.h) * d.v * dt, nz = d.z + cos(d.h) * d.v * dt; if (canStand(nx, nz, d.y)) { d.x = nx; d.z = nz; } else if (going) { const k = min(1, dt * 3); d.x += dx * k; d.z += dz * k; }
    const y = ground(d.x, d.z, d.y); d.y += (y - d.y) * min(1, dt * 14); const reach = d.kind === 'shepherd' ? 0.3 : 0.2, fore = ground(d.x + sin(d.h) * reach, d.z + cos(d.h) * reach, d.y), aft = ground(d.x - sin(d.h) * reach, d.z - cos(d.h) * reach, d.y);
    // when its owner stands it sniffs about, or sits down and waits; whoever comes near is looked at, and wagged at
    if (d.still > 0.9 && !d.mood) d.mood = random() < 0.55 ? 1 : random() < 0.7 ? 2 : 3; const mx = me.x - d.x, mz = me.z - d.z, near = hypot(mx, mz) < 5 && abs(me.y - d.y) < 2, a = away(d.h, atan2(mx, mz)), st = d.state; d.pitch = (d.pitch || 0) + (max(-0.45, min(0.45, -atan2(fore - aft, reach * 2))) - (d.pitch || 0)) * min(1, dt * 9);
    Object.assign(st, { x: d.x, y: d.y, z: d.z, h: d.h, v: d.v, turn: -rate * 0.5, pitch: d.pitch, ground: d.feet ??= (x, z) => ground(x, z, d.y), sit: d.v < 0.06 && d.mood === 1 && !ROADWAY.has(world.surface.classAt(d.x, d.z)), sniff: d.v < 0.06 && d.mood === 2 || (going && frac(clock * 0.021 + d.lead) < 0.06 && d.v < 1.3), wag: near ? 1 : going ? 0.25 : 0.1, look: near && abs(a) < 1.9 ? max(-1, min(1, a)) : 0, pant: d.kind === 'shepherd' && d.lead > 0.4 });
    d.body.update(dt, st);
  }

  // ------------------------------------------------------------------ small birds
  const share = () => (world.look === 'night' ? 0.3 : world.look === 'rain' || world.look === 'snow' ? 0.5 : 1), birds = () => flocks.reduce((n, f) => n + (f.kind === 'pigeon' || f.kind === 'sparrow' ? f.birds.length : 0), 0), water = () => flocks.reduce((n, f) => n + (f.afloat ? f.birds.length : 0), 0);
  /** A stretch of pavement or square where a flock can sit, `from` to `to` metres from (x, z). */
  function perch(x, z, from, to, { near = null, unseen = false } = {}) {
    for (let k = 0; k < 14; k++) { const a = random() * PI * 2, r = from + random() * (to - from), px = x + sin(a) * r, pz = z + cos(a) * r; if (abs(px) > town.half - 5 || abs(pz) > town.half - 5 || !FOOTING.has(world.surface.classAt(px, pz))) continue; const y = ground(px, pz, null); if (!canStand(px, pz, null) || !canStand(px + 1, pz, null) || !canStand(px, pz + 1, null) || !canStand(px - 1, pz, null) || !canStand(px, pz - 1, null)) continue;
      if (near && hypot(px - near.x, pz - near.z) < 13 || unseen && !hidden(px, y, pz) || sim.people.some(p => hypot(p.x - px, p.z - pz) < 2.5) || flocks.some(f => hypot(f.x - px, f.z - pz) < 7)) continue; return [px, y, pz]; }
    return null;
  }
  const settle = (f, b) => { for (let k = 0; k < 6; k++) { const a = random() * PI * 2, r = Math.sqrt(random()) * f.wide, x = f.x + sin(a) * r, z = f.z + cos(a) * r; if (canStand(x, z, f.y) && FOOTING.has(world.surface.classAt(x, z)) && !f.birds.some(o => o !== b && hypot((o.tx ?? o.x) - x, (o.tz ?? o.z) - z) < 0.22)) return [x, z]; } return [f.x, f.z]; };
  function flockOut(me, first) {
    const kind = random() < 0.62 ? 'pigeon' : 'sparrow', h = herd(kind), room = Math.round(quality.birds * share()) - birds(); if (!h || room < 3) return; const at = perch(me.x, me.z, first ? 7 : 14, first ? 30 : 48, { unseen: !first }); if (!at) return;
    const n = min(room, h.most - flocks.reduce((s, f) => s + (f.kind === kind ? f.birds.length : 0), 0), kind === 'pigeon' ? 5 + Math.floor(random() * 10) : 4 + Math.floor(random() * 6)); if (n < 2) return; const f = { kind, x: at[0], y: at[1], z: at[2], wide: 0.7 + n * 0.12, birds: [], calm: 0 }; flocks.push(f);
    for (let i = 0; i < n; i++) { const b = { x: 0, z: 0, y: 0, h: random() * PI * 2, v: 0, wait: random() * 2, doing: 'look', body: new Bird(kind, h.model.joints, random()), color: tint(pick(FEATHERS[kind])).multiplyScalar(kind === 'sparrow' ? 1.7 : 1), size: 0.93 + random() * 0.14, state: { mode: 'ground' } }; [b.x, b.z] = settle(f, b); b.y = ground(b.x, b.z, f.y); f.birds.push(b); }
  }
  /** Something comes too near: they are off, those nearest to it first. */
  function scatter(f, x, z, me) {
    let at = null; for (let k = 0; k < 5 && !at; k++) { at = perch(f.x, f.z, 16, 46, { near: { x, z } }); if (at && !clearWay(f.x, f.z, at[0], at[2])) at = null; } f.calm = 5 + random() * 4; if (at) { f.x = at[0]; f.y = at[1]; f.z = at[2]; } else { const a = atan2(f.x - x, f.z - z); f.x += sin(a) * 130; f.z += cos(a) * 130; f.y += 26; f.gone = true; }
    for (const b of f.birds) { b.tx = undefined; const [tx, tz] = f.gone ? [f.x + (random() - 0.5) * 9, f.z + (random() - 0.5) * 9] : settle(f, b); b.tx = tx; b.tz = tz; b.ty = f.gone ? f.y : ground(tx, tz, f.y); b.delay = min(0.7, hypot(b.x - x, b.z - z) * 0.07) + random() * 0.22; b.doing = 'start'; }
  }
  function takeOff(b, f) { const d = hypot(b.tx - b.x, b.tz - b.z), a = atan2(b.tx - b.x, b.tz - b.z), swing = (random() - 0.5) * 0.9, top = max(b.y, b.ty) + 2 + min(7, d * 0.16) * (0.7 + random() * 0.6); b.doing = 'fly'; b.t = 0; b.long = max(1.2, d / (f.kind === 'pigeon' ? 8.5 : 7)); b.path = [[b.x, b.y, b.z], [b.x + sin(a + swing) * d * 0.22, top, b.z + cos(a + swing) * d * 0.22], [b.tx - sin(a - swing) * d * 0.3, top - 0.5, b.tz - cos(a - swing) * d * 0.3], [b.tx, b.ty, b.tz]]; }
  function flyBird(b, f, dt) {
    const s = b.state, ease = b.t < 0.12 ? 0.55 + b.t * 3.75 : b.t > 0.84 ? max(0.24, 1 - (b.t - 0.84) * 4.75) : 1; b.t = min(1, b.t + dt * ease * 1.1 / b.long); const t = b.t, w = 1 - t, [p0, p1, p2, p3] = b.path, at = k => w * w * w * p0[k] + 3 * w * w * t * p1[k] + 3 * w * t * t * p2[k] + t * t * t * p3[k], x = at(0), y = at(1), z = at(2), vx = x - b.x, vy = y - b.y, vz = z - b.z, flat = hypot(vx, vz), h = flat > 1e-4 ? atan2(vx, vz) : b.h, d = away(b.h, h);
    b.h += d * min(1, dt * 8); b.x = x; b.y = y; b.z = z; Object.assign(s, { mode: 'fly', climb: max(-0.5, min(0.8, vy / max(1e-4, flat + abs(vy)))), flare: t > 0.86 ? min(1, (t - 0.86) * 9) : 0, glide: f.kind === 'pigeon' ? (t > 0.6 && t < 0.84 ? 0.8 : 0) : sin(clock * 9 + b.size * 90) > 0.35 && t > 0.15 && t < 0.85 ? 1 : 0, bank: (s.bank || 0) + (max(-0.6, min(0.6, -d * 5)) - (s.bank || 0)) * min(1, dt * 6), peck: 0, hop: 0, look: 0 });
    if (t >= 1) { b.doing = 'look'; b.wait = 0.4 + random(); s.mode = 'ground'; s.bank = s.climb = s.flare = s.glide = 0; b.tx = undefined; }
  }
  function sitBird(b, f, dt) {
    const s = b.state, sparrow = f.kind === 'sparrow'; b.wait -= dt; s.v = 0; s.mode = 'ground';
    if (b.doing === 'walk') { const dx = b.gx - b.x, dz = b.gz - b.z, d = hypot(dx, dz), a = away(b.h, atan2(dx, dz)); b.h += max(-5 * dt, min(5 * dt, a * 6 * dt)); 
      if (sparrow) { b.hop = (b.hop || 0) + dt / 0.17; if (b.hop < 1) { const v = min(0.55, d / 0.17); b.x += sin(b.h) * v * dt; b.z += cos(b.h) * v * dt; s.hop = b.hop; } else { s.hop = 0; if (b.hop > 1.5 + random()) b.hop = 0; } } else { const v = abs(a) < 1 ? 0.3 + b.size * 0.08 : 0.08; b.x += sin(b.h) * v * dt; b.z += cos(b.h) * v * dt; s.v = v; }
      if (d < 0.07 || b.wait < 0) { b.doing = 'look'; b.wait = 0.15 + random() * 0.5; s.hop = 0; } }
    else if (b.wait < 0) { const k = random(); s.peck = 0; if (k < 0.55) { b.doing = 'peck'; b.wait = 0.16 + random() * 0.16; b.more = (b.more ?? 0) > 0 ? b.more - 1 : Math.floor(random() * 4); s.peck = 1; } else if (k < 0.82) { const [x, z] = settle(f, b), far = hypot(x - b.x, z - b.z), r = min(1, (0.25 + random() * 0.6) / max(far, 1e-3)); b.gx = b.x + (x - b.x) * r; b.gz = b.z + (z - b.z) * r; b.doing = 'walk'; b.wait = 3.5; } else { b.doing = 'look'; b.wait = 0.3 + random() * 1.6; s.look = (random() - 0.5) * 2; } }
    else if (b.doing === 'peck' && b.wait < 0.05) { s.peck = 0; if (b.more > 0) { b.more--; b.wait = 0.2 + random() * 0.25; s.peck = 0; b.doing = 'again'; } }
    else if (b.doing === 'again' && b.wait < 0.08) { b.doing = 'peck'; b.wait = 0.2; s.peck = 1; }
    if (!canStand(b.x, b.z, f.y)) { b.x += (f.x - b.x) * dt; b.z += (f.z - b.z) * dt; } b.y = ground(b.x, b.z, b.y);
  }

  // ------------------------------------------------------------------ on the water, and over it
  /** Metres to the nearest building round about, 60 at most. */
  const open = (x, z) => { for (let r = 6; r < 60; r += 6) for (let k = 0; k < 16; k++) if (world.surface.classAt(x + sin(k * PI / 8) * r, z + cos(k * PI / 8) * r) === C.BUILDING) return r; return 60; }, clearWay = (ax, az, bx, bz) => { for (let k = 1; k < 16; k++) if (world.surface.classAt(ax + (bx - ax) * k / 16, az + (bz - az) * k / 16) === C.BUILDING) return false; return true; };
  function* waters() { const list = [], n = 26; for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n * 2 - 1) * (town.half - 6), z = ((j + 0.5) / n * 2 - 1) * (town.half - 6); if ([[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([a, b]) => waterAt(x + a, z + b) > -1e5)) list.push([x, z, open(x, z)]); } yield 'water'; } return list; }
  function afloat(me, first) {
    const room = Math.round(quality.animals * 0.45) - water(), near = wet.filter(([x, z]) => { const d = hypot(x - me.x, z - me.z); return d > (first ? 6 : 18) && d < 85; }); if (!near.length || room < 2) return; const [x, z] = pick(near), y = waterAt(x, z); if (!(first || hidden(x, y, z)) || flocks.some(f => f.afloat && hypot(f.x - x, f.z - z) < 14)) return;
    const geese = random() < 0.3, kinds = geese ? ['goose', 'goose', 'goose'] : ['mallard', 'hen', 'hen', 'mallard', 'hen']; for (const k of new Set(kinds)) if (!herd(k)) return; const f = { kind: 'water', afloat: true, x, y, z, h: random() * PI * 2, birds: [] }; flocks.push(f);
    for (const kind of kinds.slice(0, room)) f.birds.push({ kind, x: x + (random() - 0.5) * 4, z: z + (random() - 0.5) * 4, y, h: f.h + random() - 0.5, v: 0.2, own: random() * 9, body: new Bird(kind === 'hen' ? 'mallard' : kind, herds[kind].model.joints, random()), color: tint('#ffffff'), size: 0.94 + random() * 0.12, state: { mode: 'swim' } });
  }
  function swim(f, dt, me) {
    const flee = hypot(f.x - me.x, f.z - me.z) < 8; f.h += sin(clock * 0.13 + f.birds[0].own) * 0.12 * dt; if (flee) f.h += max(-1, min(1, away(f.h, atan2(f.x - me.x, f.z - me.z)))) * dt * 1.5; const v = flee ? 0.7 : 0.16, ahead = waterAt(f.x + sin(f.h) * 5, f.z + cos(f.h) * 5); if (!(ahead > -1e5)) f.h += dt * 0.9; else { f.x += sin(f.h) * v * dt; f.z += cos(f.h) * v * dt; }
    f.birds.forEach((b, i) => { const s = b.state, a = i * 2.4 + b.own, tx = f.x + sin(a + clock * 0.03) * (0.6 + i * 0.55), tz = f.z + cos(a + clock * 0.03) * (0.6 + i * 0.55), dx = tx - b.x, dz = tz - b.z, d = hypot(dx, dz), duck = b.kind !== 'goose', under = duck && sin(clock * 0.21 + b.own * 3) > 0.93 && !flee, want = under ? 0 : min(flee ? 1 : 0.42, d * 0.35 + 0.03); b.v += (want - b.v) * min(1, dt * 1.6); if (d > 0.3) b.h += max(-0.9, min(0.9, away(b.h, atan2(dx, dz)))) * dt * (flee ? 2.5 : 1.1);
      for (const o of f.birds) if (o !== b) { const ox = b.x - o.x, oz = b.z - o.z, q = hypot(ox, oz); if (q < 0.7 && q > 0.01) { b.x += ox / q * dt * 0.2; b.z += oz / q * dt * 0.2; } }
      const nx = b.x + sin(b.h) * b.v * dt, nz = b.z + cos(b.h) * b.v * dt, l = waterAt(nx + sin(b.h) * 0.6, nz + cos(b.h) * 0.6); if (l > -1e5) { b.x = nx; b.z = nz; f.y = b.y = b.y + (l - b.y) * min(1, dt * 3); } else b.h += dt * 1.6;
      const wave = world.waveAt?.(b.x, b.z) || 0; b.up = wave; Object.assign(s, { v: b.v, dabble: under ? 1 : 0, look: sin(clock * 0.4 + b.own * 5) * 0.5, y0: -(BIRDS[b.body.kind].draught / BIRDS[b.body.kind].scale) }); });
  }
  function gulls(me, first) { if (flocks.some(f => f.kind === 'gull')) return; const near = wet.filter(w => w[2] > 21 && hypot(w[0] - me.x, w[1] - me.z) < 150); if (!near.length || !herd('gull')) return; const [x, z, clear] = pick(near), y = waterAt(x, z); if (!first && !hidden(x, y + 14, z)) return; const n = min(6, 2 + Math.floor(quality.birds / 12)); flocks.push({ kind: 'gull', x, y, z, birds: Array.from({ length: n }, () => ({ r: min(clear - 13, 12 + random() * 26), up: 9 + random() * 15, w: (random() < 0.5 ? -1 : 1) * (0.17 + random() * 0.08), a: random() * 7, own: random() * 40, x, y: y + 12, z, h: 0, body: new Bird('gull', herds.gull.model.joints, random()), color: tint('#ffffff'), size: 0.95 + random() * 0.25, state: { mode: 'fly' } })) }); }
  function soar(f, dt, me) {
    for (const b of f.birds) { b.a += b.w * dt; const x = f.x + sin(b.a) * b.r + sin(clock * 0.11 + b.own) * 5, z = f.z + cos(b.a) * b.r + cos(clock * 0.09 + b.own) * 5, y = f.y + b.up + sin(clock * 0.23 + b.own) * 3, vx = x - b.x, vz = z - b.z, vy = y - b.y; if (hypot(vx, vz) > 1e-4 && dt) b.h = atan2(vx, vz); b.x = x; b.y = y; b.z = z; Object.assign(b.state, { climb: max(-0.3, min(0.4, vy / max(1e-3, hypot(vx, vz)))), glide: sin(clock * 0.31 + b.own) > -0.25 ? 1 : 0, bank: -Math.sign(b.w) * 0.32, look: sin(clock * 0.5 + b.own) * 0.4 }); }
  }

  // ------------------------------------------------------------------ all of them
  function threats(f, me) {                                                 // what makes a flock fly up: the one who plays, sooner the faster; cars; a dog; not the people who only walk past at some distance
    const near = (x, z, r) => { const d = hypot(f.x - x, f.z - z) - f.wide; return d < r; }; if (abs(me.y - f.y) < 4 && near(me.x, me.z, 1.7 + min(6, abs(me.v || 0) * 0.55))) return me; for (const c of sim.cars) if (c.v > 1 && near(c.x, c.z, 2.2 + c.v * 0.25) && abs(c.y - f.y) < 3) return c; for (const d of dogs.values()) if (near(d.x, d.z, 1.6)) return d; for (const p of sim.people) if (hypot(f.x - p.x, f.z - p.z) < f.wide * 0.6 + 0.3) return p; return null;
  }
  function populate(me, first) {
    dogsOut(first); const most = Math.round(quality.birds * share());
    for (let i = flocks.length - 1; i >= 0; i--) { const f = flocks[i], b = f.birds[0]; if (!b || (hypot(b.x - me.x, b.z - me.z) > (f.kind === 'gull' ? 230 : f.afloat ? 130 : 95)) || (f.gone && f.birds.every(o => o.doing !== 'fly' && o.doing !== 'start')) || (f.kind === 'gull' ? !quality.birds : f.afloat ? !quality.animals : birds() > most + 4 && f.birds.every(o => hidden(o.x, o.y, o.z)))) flocks.splice(i, 1); }
    if (birds() < most - 2) flockOut(me, first); if (wet.length && !lite) { if (quality.animals > 2) afloat(me, first); if (quality.birds && world.look !== 'night') gulls(me, first); }
  }
  const shown = (kind, x, y, z, r) => { const d = hypot(x - eye.x, y - eye.y, z - eye.z); return d > DRAWN[kind].seen || (d > 14 && !sees(x, y, z, r)) ? -1 : d; }, level = (d, k) => quality.lite ? 1 : d < quality.near * 0.32 * k ? 0 : d < quality.near * 1.6 * k ? 1 : 2;
  function draw() {
    for (const h of Object.values(herds)) h.begin(); leash.begin();
    for (const [p, d] of dogs) { const e = shown(d.kind, d.x, d.y, d.z, 1.2); if (e < 0) continue; herds[d.kind].put(d.body.sk, M.compose(P.set(d.x, d.y, d.z), Q.setFromEuler(E.set(0, d.h, 0)), V.setScalar(1)), level(e, 1), d.color); if (e < 45) leash.put(d, p, M); }
    for (const f of flocks) for (const b of f.birds) { const kind = b.kind || f.kind, e = shown(kind, b.x, b.y, b.z, 0.8); if (e < 0) continue; const k = BIRDS[b.body.kind].scale * b.size; herds[kind].put(b.body.sk, M.compose(P.set(b.x, b.y + (b.up && f.afloat ? b.up : 0), b.z), Q.setFromEuler(E.set(0, b.h, 0)), V.setScalar(k)), e < quality.near * 0.22 ? 0 : 1, b.color); }
    for (const h of Object.values(herds)) h.end(); leash.end();
  }
  return { group, dogs, flocks, herds,
    /** Into another town; with a shift, everyone who has a place in it goes on from where they are. */
    enter(next, shift = null) {
      world = next; town = next.life; wet = []; clock = shift ? clock : 0; search = 0; const job = waters(); job.town = next; (this.job = job);
      if (!shift) { dogs.clear(); flocks.length = 0; return; } const [sx, sz, sy = 0] = shift, move = o => { o.x += sx; o.z += sz; o.y += sy; };
      for (const d of dogs.values()) { move(d); d.body.step.shift(sx, sy, sz); }
      for (const f of flocks) { move(f); for (const b of f.birds) { move(b); b.body.step?.shift(sx, sy, sz); if (b.tx !== undefined) { b.tx += sx; b.tz += sz; b.ty += sy; } if (b.gx !== undefined) { b.gx += sx; b.gz += sz; } for (const p of b.path || []) { p[0] += sx; p[2] += sz; p[1] += sy; } } }
      for (let i = flocks.length - 1; i >= 0; i--) { const f = flocks[i]; if (f.kind !== 'gull' && (max(abs(f.x), abs(f.z)) > town.half - 4 || (f.afloat && !(waterAt(f.x, f.z) > -1e5)))) flocks.splice(i, 1); }
    },
    update(dt, me, camera) {
      if (!town || dt <= 0) return; if (!quality.animals && !quality.birds && !dogs.size && !flocks.length) return; clock += dt; eye = camera.position; frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), undefined, camera.reversedDepth);
      if (this.job) { const r = this.job.next(); if (r.done) { wet = r.value; this.job = null; } }                                      // (where the water is: looked up a row at a time)
      const first = clock < 2.5; if ((search -= dt) <= 0) { search = first ? 0.1 : 0.6; populate(me, first); }
      for (const [p, d] of dogs) walkDog(d, p, dt, me);
      for (const f of flocks) { if (f.kind === 'gull') soar(f, dt, me); else if (f.afloat) swim(f, dt, me); else { f.calm -= dt; if (!f.gone && f.calm < 0) { const by = threats(f, me); if (by) scatter(f, by.x, by.z, me); }
          for (const b of f.birds) { if (b.doing === 'start' && (b.delay -= dt) < 0) takeOff(b, f); if (b.doing === 'fly') flyBird(b, f, dt); else if (b.doing !== 'start') sitBird(b, f, dt); } }
        for (const b of f.birds) { const s = b.state; s.x = b.x; s.y = b.y; s.z = b.z; s.h = b.h; s.ground = b.feet ??= (x, z) => ground(x, z, b.y); b.body.update(dt, s); } }
      draw();
    } };
}

/** The leads and collars: a thin strap from the dog's neck to its owner's hand, hanging a little when it is slack. */
function leads(most) {
  const PARTS = 8, group = new THREE.Group(), strap = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 5, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.7 }), most * PARTS), collar = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.09, 6, 22), new THREE.MeshStandardMaterial({ roughness: 0.55 }), most), up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), s = new THREE.Vector3(), color = new THREE.Color(), at = [0, 0, 0], HUES = ['#7a2420', '#1f2b3d', '#2b2b2b', '#5a3a22', '#2f5a46', '#8a6a2a']; let n = 0;
  for (const o of [strap, collar]) { o.count = 0; o.frustumCulled = false; o.castShadow = true; o.setColorAt(0, color); group.add(o); } group.name = 'Leads';
  const RING = { shepherd: { at: [0, 0.6, 0.355], r: 0.098, tilt: 0.75, clip: [0, 0.69, 0.33] }, beagle: { at: [0, 0.372, 0.186], r: 0.066, tilt: 0.62, clip: [0, 0.43, 0.158] } };
  return { group, begin() { n = 0; },
    put(dog, owner, matrix) { if (n >= most) return; const R = RING[dog.kind], sk = dog.body.sk, j = sk.index.Neck1, o = j * 12, k = sk.m; color.set(HUES[Math.floor(dog.lead * 5.99)]);
      m.set(k[o], k[o + 1], k[o + 2], 0, k[o + 4], k[o + 5], k[o + 6], 0, k[o + 8], k[o + 9], k[o + 10], 0, 0, 0, 0, 1); q.setFromRotationMatrix(m); sk.point(j, R.at, at); q.multiply(TILT.setFromAxisAngle(X, PI / 2 - R.tilt)); collar.setMatrixAt(n, m.compose(a.fromArray(at), q, s.set(R.r, R.r * 1.12, R.r * 2.2)).premultiply(matrix)); collar.setColorAt(n, color);
      a.fromArray(sk.point(j, R.clip, at)).applyMatrix4(matrix); const c = cos(owner.heading), e = sin(owner.heading), tall = owner.tall || 1; b.set(owner.x + c * dog.side * 0.27 + e * 0.12, owner.y + 0.86 * tall, owner.z - e * dog.side * 0.27 + c * 0.12); const slack = max(0, 1.25 - a.distanceTo(b)) * 0.3, drop = t => -4 * slack * t * (1 - t); let px = a.x, py = a.y, pz = a.z;
      for (let i = 1; i <= PARTS; i++) { const t = i / PARTS, x = a.x + (b.x - a.x) * t, y = max(owner.y + 0.02, a.y + (b.y - a.y) * t + drop(t)), z = a.z + (b.z - a.z) * t; d.set(x - px, y - py, z - pz); const l = d.length() || 1e-4; q.setFromUnitVectors(up, d.divideScalar(l)); strap.setMatrixAt(n * PARTS + i - 1, m.compose(P2.set((x + px) / 2, (y + py) / 2, (z + pz) / 2), q, s.set(1, l * 1.03, 1))); strap.setColorAt(n * PARTS + i - 1, color); px = x; py = y; pz = z; } n++; },
    end() { collar.count = n; strap.count = n * PARTS; for (const o of [strap, collar]) { o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; } } } };
}
const X = new THREE.Vector3(1, 0, 0), TILT = new THREE.Quaternion(), P2 = new THREE.Vector3();

/** Street life with animals in it: the same calls as street-life.js. The 'code' style has none. */
export function withAnimals(life, { lite = false, code = false, warm = null } = {}) {
  if (code) return life; const animals = createAnimals({ sim: life.sim, lite, warm }), { enter, update } = life; life.group.add(animals.group); life.animals = animals;
  life.enter = function (world, shift = null) { enter.call(life, world, shift); animals.enter(world, shift); }; life.update = function (dt, me, camera) { update.call(life, dt, me, camera); animals.update(dt, me, camera); }; return life;
}
