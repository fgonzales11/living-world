// The picture of traffic.js: the cars and people it moves, drawn as a handful of instanced shapes without textures, once for the whole visit (nothing is
// built or freed from town to town). The people are this project's own, made of the same simple shapes as walker.js; the cars are the town's parked ones.
import * as THREE from 'three';
import { mergeColored } from './mesh.js';
import { sedan, keiVan } from './scatter.js';
import { C } from './surface.js';
import { keepClear } from './style/code-look.js';
import { makeTraffic, plan, TRAFFIC, TRAFFIC_LITE } from './traffic.js';
import { createPeople, lightPeople } from './people.js';
import { crowd } from './manners.js';
import { createFleet, drawCar } from './vehicles.js';
import { KINDS } from './vehicle-kinds.js';
import { townFlow } from './town-flow.js';
import { quality, QUALITY } from './style/quality.js';
import { KERB, kerbSteps, chooseSlots, kerbMost, carryKerb, joinKerb, away, touch } from './kerb-parking.js';

const PAINTS = ['#e9ecee', '#c9cdd1', '#3a4048', '#7d868c', '#7b2a2c', '#2c4a6b', '#d3c9ae', '#4d6a5a'], NIGHT_PAINTS = ['#2a2e31', '#3c4246', '#1d2022', '#565d61', '#23302b'];
const COATS = ['#7a4b3a', '#33506b', '#5b6a4a', '#b58a3f', '#6b3c55', '#8c8f94', '#2f3438', '#c9bfae', '#3f7a78', '#a8483a'], LEGS = ['#2b3038', '#3d4654', '#5a5145', '#23262b', '#6d6a62', '#39424a'], SKINS = ['#f0c9a8', '#d9a47c', '#b97f57', '#8d5a3b', '#5f3b28'], HAIRS = ['#1d1714', '#3a2820', '#6b4a2f', '#a88a5a', '#8f9094', '#2a211c'];
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
const at = (list, k) => list[Math.min(list.length - 1, Math.floor(k * list.length))], frac = v => v - Math.floor(v);

/** One material for all of it: what is modelled in white takes the colour of its instance, everything else keeps its own. */
function paint(options) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...options });
  m.onBeforeCompile = shader => { shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `vColor = vec4(color, 1.0);
    #ifdef USE_INSTANCING_COLOR
      if (min(color.r, min(color.g, color.b)) > 0.97) vColor.xyz *= instanceColor.xyz;
    #endif`); };
  m.customProgramCacheKey = () => 'street-life-paint'; return m;
}
/** The parts of a person, each hanging from its own joint. */
function figure() {
  const ball = (r, a = 10, b = 8) => new THREE.SphereGeometry(r, a, b), limb = (r0, r1, len) => { const g = new THREE.CylinderGeometry(r0, r1, len, 8); g.translate(0, -len / 2, 0); return g; }, W = '#ffffff', part = (...list) => mergeColored(list.map(([geometry, color, matrix = M(0, 0, 0)]) => ({ geometry, color, matrix, smooth: true })));
  const coat = new THREE.LatheGeometry([[0.001, -0.14], [0.17, -0.14], [0.176, -0.06], [0.16, 0.08], [0.17, 0.22], [0.184, 0.34], [0.165, 0.43], [0.09, 0.49], [0.001, 0.5]].map(p => new THREE.Vector2(...p)), 14);
  return {
    trunk: part([coat, W, M(0, 0, 0, 1.06, 1, 0.7)], [new THREE.TorusGeometry(0.066, 0.026, 6, 12), W, M(0, 0.49, 0, 1, 1, 1, Math.PI / 2 - 0.2)]),
    head: part([ball(0.108, 14, 10), W, M(0, 0.67, 0.012, 0.88, 1.12, 0.98)], [new THREE.CylinderGeometry(0.048, 0.054, 0.14, 8), W, M(0, 0.54, 0)], [new THREE.ConeGeometry(0.016, 0.034, 5), W, M(0, 0.655, 0.122, 1, 1, 1, 0.9)], [ball(0.009, 6, 4), '#1c1512', M(-0.036, 0.68, 0.112)], [ball(0.009, 6, 4), '#1c1512', M(0.036, 0.68, 0.112)]),
    hair: part([new THREE.SphereGeometry(0.119, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), W, M(0, 0.684, -0.002, 0.93, 1.08, 1, -0.42)]),
    knot: part([ball(0.058), W, M(0, 0.71, -0.13)], [new THREE.CapsuleGeometry(0.075, 0.08, 4, 10), W, M(0, 0.6, -0.065, 1.1, 1, 0.6)]),
    thigh: part([ball(0.078), W], [limb(0.08, 0.058, 0.43), W]), shin: part([ball(0.058), W], [limb(0.058, 0.048, 0.38), W], [new THREE.CapsuleGeometry(0.043, 0.14, 3, 8), '#2a2522', M(0, -0.415, 0.05, 1.05, 1, 1, Math.PI / 2)]),
    upper: part([ball(0.062), W], [limb(0.058, 0.048, 0.28), W]), fore: part([ball(0.048), W], [limb(0.048, 0.04, 0.23), W]), hand: part([ball(0.04, 8, 6), W, M(0, -0.265, 0.006, 0.8, 1.25, 1)]),
    bag: part([new THREE.BoxGeometry(0.09, 0.24, 0.3), W, M(0.235, -0.12, 0)], [new THREE.BoxGeometry(0.012, 0.62, 0.03), W, M(0.13, 0.24, 0)]),
  };
}

export function createStreetLife({ lite = false, code = false, warm = null } = {}) {
  const limits = Object.defineProperty({ ...(lite ? TRAFFIC_LITE : TRAFFIC) }, 'cars', { get: () => quality.cars }), most = QUALITY.ultra.cars, sim = makeTraffic(limits), group = new THREE.Group(); group.name = 'Street life';   // as many cars as the level of realism allows, whenever it changes
  const skin = m => code ? keepClear(m) : m, body = skin(paint({ roughness: 0.42, metalness: 0.12 })), cloth = skin(paint({ roughness: 0.85 })), glass = skin(new THREE.MeshStandardMaterial({ color: '#3f5160', roughness: 0.08, metalness: 0.85, envMapIntensity: 1.2, side: THREE.DoubleSide }));
  const front = skin(new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#fff0cf', emissiveIntensity: 0, roughness: 0.4 })), tail = new THREE.MeshStandardMaterial({ color: '#7a1512', emissive: '#ff2a18', emissiveIntensity: 0, roughness: 0.4 });
  tail.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  #ifdef USE_INSTANCING_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n  #endif'); }; tail.customProgramCacheKey = () => 'street-life-brake'; const back = skin(tail);   // (brighter when braking)
  const pool = new THREE.MeshBasicMaterial({ color: '#ffe6bd', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: beamMap(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
  const batch = (name, geometry, material, count, shadow = true) => { const m = new THREE.InstancedMesh(geometry, material, count); m.name = name; m.count = 0; m.frustumCulled = false; m.castShadow = shadow && !lite; m.receiveShadow = shadow; group.add(m); return m; };
  // the cars. Lamps are shapes of their own, so that they can be lit
  const lampPair = (x, y, z, w, h) => mergeColored([-1, 1].map(s => ({ geometry: new THREE.BoxGeometry(w, h, 0.03), color: '#ffffff', matrix: M(s * x, y, z) })));
  const van = keiVan(0.66), car = sedan(), big = new THREE.Matrix4().makeScale(1.2, 1.16, 1.2); van.body.applyMatrix4(big); van.glass.applyMatrix4(big);
  const kinds = {}; for (const [kind, shape, f, b] of [['sedan', car, [0.5, 0.7, 2.13, 0.24, 0.08], [0.52, 0.76, -2.16, 0.3, 0.07]], ['van', van, [0.5, 0.86, 1.99, 0.24, 0.13], [0.72, 1.0, -2.08, 0.12, 0.3]]]) kinds[kind] = {
    n: 0, body: batch(`Moving ${kind}`, shape.body, body, most), glass: batch(`Moving ${kind} glass`, shape.glass, glass, most, false), front: batch(`Moving ${kind} headlamps`, lampPair(...f), front, most, false), back: batch(`Moving ${kind} tail lamps`, lampPair(...b), back, most, false) };
  const beams = batch('Headlight on the road', new THREE.PlaneGeometry(5.2, 11).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.07, 7.4), pool, most + 1, false); beams.receiveShadow = false; beams.renderOrder = 2;
  const fleet = createFleet({ lite, skin }); group.add(fleet.group); let side = 'right', plainCars = [];   // the modelled vehicles (vehicles.js), moving and parked; until they are there no car is drawn (the shapes above used to stand in, and are what is drawn should the models not load)
  // the people
  const shapes = figure(), pairs = new Set(['thigh', 'shin', 'upper', 'fore', 'hand']), parts = {}; for (const [name, g] of Object.entries(shapes)) { parts[name] = batch(`People ${name}`, g, cloth, limits.people * (pairs.has(name) ? 2 : 1)); }
  for (const m of [...Object.values(parts), ...Object.values(kinds).flatMap(k => [k.body, k.back])]) { m.setColorAt(0, new THREE.Color()); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }

  let town = null, night = 0, lamps = 0, kerb = { slots: [], shown: [], at: null, level: null, fixed: [] }; const here = { x: 0, z: 0 };   /* (here: where the one who plays was at the last look) */ const color = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), none = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), root = new THREE.Matrix4(), joint = new THREE.Matrix4(), hips = new THREE.Matrix4(), chest = new THREE.Matrix4(), knee = new THREE.Matrix4(), frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 3);
  const turn = (into, parent, x, y, z, rx, rz = 0) => into.multiplyMatrices(parent, joint.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, 0, rz)), one)), eye = { x: 0, z: 0, sees(x, z, y) { ball.center.set(x, (y ?? 0) + 1, z); return frustum.intersectsSphere(ball); } };

  // as people (people.js) once their bodies are there, and nobody until then; the simple figures in the 'code' style only
  const folk = code ? null : createPeople({ lite, warm, sim }), figures = limits.people; if (folk) group.add(folk.group);
  function drawPeople(dt) {
    let n = 0; for (const o of folk ? [] : sim.people) {
      const look = o.look, tone = k => frac(look * k), swing = Math.min(1, o.v / 1.2) * 0.5; o.phase = (o.phase ?? look * 6) + dt * o.v / (0.67 * o.tall);
      root.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(0, o.heading, 0)), one).scale(p.set(o.tall * (0.94 + tone(31) * 0.14), o.tall, o.tall * (0.94 + tone(31) * 0.14)));
      turn(hips, root, 0, 0.9 - swing * 0.05 + Math.abs(Math.cos(o.phase)) * swing * 0.05, 0, 0); turn(chest, hips, 0, 0.05, 0, 0.02 + swing * 0.05);
      const set = (name, i, m, c) => { parts[name].setMatrixAt(i, m); if (c) parts[name].setColorAt(i, color.set(c)); }, coat = at(COATS, tone(7)), hair = at(HAIRS, tone(13)), trousers = at(LEGS, tone(17)), hue = at(SKINS, tone(23));
      set('trunk', n, chest, coat); set('head', n, chest, hue); set('hair', n, chest, hair); set('knot', n, tone(41) < 0.45 ? chest : none, hair); set('bag', n, tone(53) < 0.4 ? chest : none, at(LEGS, tone(59)));
      for (const s of [-1, 1]) { const i = n * 2 + (s > 0 ? 1 : 0), a = Math.sin(o.phase + (s > 0 ? Math.PI : 0)), lift = Math.max(0, Math.cos(o.phase + (s > 0 ? Math.PI : 0)));
        turn(knee, hips, s * 0.082, -0.02, 0, -a * swing); set('thigh', i, knee, trousers); turn(knee, knee.clone(), 0, -0.42, 0, lift * swing * 1.9 + 0.04); set('shin', i, knee, trousers);
        turn(knee, chest, s * 0.2, 0.41, 0, a * swing * 0.8 + 0.03, s * 0.1); set('upper', i, knee, coat); turn(knee, knee.clone(), 0, -0.27, 0, -0.18 - swing * 0.4); set('fore', i, knee, coat); set('hand', i, knee, hue); }
      n++; }
    for (const [name, m] of Object.entries(parts)) { m.count = pairs.has(name) ? n * 2 : n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function drawCars(me, dt, camera) {
    for (const k of Object.values(kinds)) k.n = 0; let n = 0; const fine = fleet.ready, plain = fleet.failed; fleet.begin(camera); if (plain && plainCars.length) { for (const m of plainCars) m.visible = true; plainCars = []; }   // (the town's own parked shapes come back only if the models never will)
    for (const c of sim.cars) { root.compose(p.set(c.x, c.y + 0.02, c.z), q.setFromEuler(e.set(c.pitch, c.heading, 0)), one); if (night && (fine || plain)) beams.setMatrixAt(n++, root);
      if (fine) { drawCar(fleet, c, dt, { night: lamps, code, side }); continue; } if (!plain) continue;
      const k = kinds[c.kind] || (KINDS[c.kind]?.long > 2.4 ? kinds.van : kinds.sedan), i = k.n++; for (const m of [k.body, k.glass, k.front, k.back]) m.setMatrixAt(i, root); k.body.setColorAt(i, color.set(at(code ? NIGHT_PAINTS : PAINTS, c.tint)));
      k.back.setColorAt(i, color.setScalar(c.brake ? 1 : night ? 0.35 : 0.05)); }
    if (night && me.lamps) beams.setMatrixAt(n++, root.compose(p.set(me.x, (me.ground ?? me.y) + 0.02, me.z), q.setFromEuler(e.set(me.pitch, me.heading, 0)), one));   // those of whoever is being played
    for (const k of Object.values(kinds)) for (const m of [k.body, k.glass, k.front, k.back]) { m.count = k.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } beams.count = n; beams.instanceMatrix.needsUpdate = true; fleet.end(lamps);
  }
  /** Which cars stand along the kerb now: those of the town's places that are near, as many as the level of quality allows. A car that stands stays until it is left well behind, and a new one comes far off (chooseSlots). */
  const inView = o => eye.sees(o.x, o.z, o.y);
  function stand(me) {
    if (!fleet.ready) return;                                                // (nothing that cannot be drawn yet is solid: see load in vehicles.js)
    const most = kerbMost(quality.level, lite); if (!kerb.slots.length || (kerb.at && kerb.level === most && Math.hypot(me.x - kerb.at[0], me.z - kerb.at[1]) < 12 && !(kerb.shown.length < most && ++kerb.idle > 90))) return; kerb.idle = 0;   // (asked again every dozen metres, and now and then while fewer stand than may: one may come where nobody looks)
    if (!kerb.at) kerb.slots = kerb.slots.filter(o => o.carried || away(o, me.x, me.z) > 1.5);   // (nobody finds a car parked on top of them when they arrive)
    const first = !kerb.at && !kerb.carried, shown = chooseSlots(kerb.slots, me.x, me.z, most, undefined, first ? null : kerb.shown, inView);   // (a first look at a town: by rank alone; after that nothing comes or goes in view)
    if (!kerb.at) for (const o of kerb.slots) o.fresh = false; kerb.at = [me.x, me.z]; kerb.level = most; if (shown.length === kerb.shown.length && shown.every((o, i) => o === kerb.shown[i])) return;
    kerb.shown = town.standing = shown; fleet.park([...kerb.fixed, ...shown]);
  }
  return { group, sim, folk, fleet, get kerb() { return kerb; },
    /** What the simulation needs to know of a town. */
    describe(world) { const s = world.surface, c = world.preset?.conditions || {}; return { hour: c.hour, weather: c.weather, /* what is usual on its roads at this hour and season */ flow: townFlow({ center: world.scene.center, country: world.scene.region?.country, roads: world.scene.roads, conditions: c }), /* a live wire on the ground, as a line: nobody goes near it */ danger: () => world.incident ? [world.incident.at, ...world.incident.hot.map(p => [p[0], p[2]])] : null, graph: world.roadGraph(), roads: world.scene.roads, side: world.scene.region?.side === 'right' ? 'right' : 'left', half: s.half, /* doors people come out of and go in at, the fronts of shops, awnings to stand under (buildings.js) */ doors: world.scene.simEntrances || null, windows: world.scene.simWindows || null, awnings: world.scene.simAwnings || null, origin: world.scene.origin || null, ground: (x, z, y) => s.groundAt(x, z, y), kind: (x, z) => s.classAt(x, z), level: s.levelOn, walkable: (x, z, y) => s.canWalk(x, z, y ?? null, 'free') && !s.railAt(x, z) && [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([a, b]) => s.classAt(x + a, z + b) !== C.BUILDING), rail: s.railAt, signals: () => world.signals(), crossings: () => world.levelCrossings(), movers: s.solids.movers }; },
    /** Beforehand, for the next town: its routes (see ready in play.js). */
    prepare(world) { world.life = this.describe(world); world.lifeRoutes = plan(world.life); },
    /** What kerb-parking.js is told of a town: its map, what stands in it already, and settle(place): whether its ground lets a car stand there (which also gives the place its height and lean). */
    kerbTown(world) {
      const town = world.life, s = world.surface, routes = world.lifeRoutes || (world.lifeRoutes = plan(town)); let parked = [], buses = [], noParking = [];
      world.city?.traverse(o => { if (o.userData.parked) parked = o.userData.parked; if (o.userData.buses) buses = o.userData.buses; if (o.userData.noParking) noParking = o.userData.noParking; });
      const settle = o => { const sin = Math.sin(o.heading), cos = Math.cos(o.heading), hs = [];      // the nine points under a car: all on the carriageway, nothing built or standing there, the kerb beside it
        for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const x = o.x + sin * a * o.long + cos * b * o.half, z = o.z + cos * a * o.long - sin * b * o.half, c = s.classAt(x, z); if (!(c >= C.ALLEY && c <= C.ARTERIAL) || s.deck?.at(x, z) || s.railAt?.(x, z) || s.solids?.hit(x, z, null, 0.3)) return false; hs.push(s.groundAt(x, z, null)); }
        const kx = o.kerb[0], kz = o.kerb[1], beyond = s.classAt(o.x + kx * (o.half + 0.9), o.z + kz * (o.half + 0.9)); if (beyond >= C.ALLEY && beyond <= C.ARTERIAL) return false;   // (the road is wider here than the map says: that is no kerb)
        const along = (hs[6] + hs[7] + hs[8] - hs[0] - hs[1] - hs[2]) / 3 / (2 * o.long), across = (hs[2] + hs[5] + hs[8] - hs[0] - hs[3] - hs[6]) / 3 / (2 * o.half); if (Math.abs(along) > 0.14 || Math.abs(across) > 0.1 || !hs.every(Number.isFinite)) return false;
        const n = Math.hypot(sin * along + cos * across, 1, cos * along - sin * across); o.y = (hs[0] + hs[2] + hs[6] + hs[8]) / 4 + 0.015; o.up = [-(sin * along + cos * across) / n, 1 / n, -(cos * along - sin * across) / n]; return true; };
      const fixedCars = [...parked.map(c => ({ x: c.x, z: c.z, heading: c.rot || 0, long: 2.3, half: 1 })), ...buses.map(c => ({ x: c.x, z: c.z, heading: c.rot || 0, long: 5.6, half: 1.4 }))];
      return { settle, fixedCars, parked, buses, ask: { graph: town.graph, side: town.side, routes: routes.lanes, crossings: world.pedestrianCrossings || [], clear: noParking, skip: r => Boolean(town.roads[r.source]?.raised || town.roads[r.source]?.tunnel), taken: fixedCars, free: settle } };
    },
    /** Beforehand too, in pieces of a few places each (a job for between the frames: ready in play.js): where cars may stand along the town's kerbs. Left on the town as world.kerbOwn, for enter. */
    *prepareKerb(world) { if (!world.life) this.prepare(world); const k = this.kerbTown(world); yield 'kerb'; try { world.kerbOwn = yield* kerbSteps(k.ask); } catch (error) { world.kerbOwn = []; console.warn('No cars along the kerb:', error?.message || error); } },
    enter(world, shift = null) { if (!world.life) this.prepare(world); sim.enter(town = world.life, shift, world.lifeRoutes); town.fresh = !shift; lightPeople(world); folk?.enter(town, sim.walks, shift, world.city); town.still = folk?.standing || null;   // (those who stand about are in the way of those who walk)
      side = town.side; plainCars = []; let parked = [], buses = []; world.city?.traverse(o => { if (o.userData.parked) parked = o.userData.parked; if (o.userData.buses) buses = o.userData.buses; if (o.isMesh && /^(Cars |Terminal bus|Bus running lights)/.test(o.name)) { plainCars.push(o); o.visible = false; } }); fleet.park([...parked, ...buses]); fleet.load(warm);
      // cars along the kerb (kerb-parking.js): where they may stand was worked out beforehand (prepareKerb) or is now, behind the curtain of a first town; which of them stand is chosen as one moves
      const s = world.surface, { settle, fixedCars } = this.kerbTown(world);
      // walking on into the next square, the cars that stood near go on standing: each in its own place, the same car in the same paint (carryKerb), wherever this square's ground has room for it
      const carried = shift && kerb.shown.length ? carryKerb(kerb.shown, shift, s.half, o => settle(o) && !fixedCars.some(t => touch(o, t, KERB.apart))) : [], last = shift && kerb.half ? { shift, half: kerb.half, level: kerb.level } : null;
      kerb = { slots: carried, shown: carried, at: null, level: last && carried.length ? last.level : null, fixed: [...parked, ...buses], carried: Boolean(last), half: s.half }; town.standing = carried; if (carried.length) fleet.park([...kerb.fixed, ...carried]);
      try { if (!world.kerbOwn) for (const step of this.prepareKerb(world)) void step; const own = world.kerbOwn;
        kerb.slots = last ? joinKerb(carried, own, here.x + last.shift[0], here.z + last.shift[1], last.shift, last.half) : own; } catch (error) { console.warn('No cars along the kerb:', error?.message || error); }
      night = world.look === 'night' ? 1 : world.look === 'rain' || world.look === 'snow' ? 0.35 : 0; lamps = night; front.emissiveIntensity = 5 * night; back.emissiveIntensity = 2.6; pool.opacity = 0.16; if (night < 1) night = 0; },
    /** me: see step in traffic.js; lamps: whether one rides something that lights the road, pitch: how it tilts. */
    update(dt, me, camera) { if (!town) return; here.x = (me || camera.position).x; here.z = (me || camera.position).z; camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), undefined, camera.reversedDepth); eye.x = camera.position.x; eye.z = camera.position.z; const first = town.fresh; town.fresh = false; if (folk) limits.people = Math.round(folk.most(figures) * crowd(town.hour, town.weather)); if (first) sim.step(1 / 60, me, eye, true); else sim.step(dt, me, eye); stand(me || eye); drawCars(me, dt, camera); folk?.update(dt, sim.people, camera, frustum, me); drawPeople(dt); },
    blocks: (x, z, y, from, body) => sim.blocks(x, z, y, from, body) || Boolean(folk?.blocks(x, z, y, from, body)) };
}
/** The light of a pair of headlamps on the road before a car: brightest near it, fading ahead and to the sides. */
function beamMap() {
  const w = 32, h = 64, data = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = j / (h - 1), u = Math.abs(i / (w - 1) - 0.5) * 2, wide = 0.35 + 0.6 * v, k = Math.max(0, 1 - (u / wide) ** 2) * Math.min(1, v * 9) * (1 - v) ** 1.4, o = (j * w + i) * 4; data.fill(Math.round(255 * k), o, o + 3); data[o + 3] = 255; }
  const t = new THREE.DataTexture(data, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
