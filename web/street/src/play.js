import { quality, setLevel, setVegetation, nextLevel, createPace } from './style/quality.js';
import { namedMotion } from './style/avatar-motion.js';
// Walk, run and jump inside the town. The render loop, camera, character GLB loading, recording and GLB export are here too.
import { SEATS, makeWalker } from './walker.js';
import { makeRider } from './rider.js';
import { makeRide, stepRide, fits, RIDES } from './ride.js';
import { makeMount } from './mounts.js';
import { FLIGHT, landingRoute, stepFlight, stepLanding } from './flight.js';
import { createAirspace } from './airspace.js';
import { roofPicture } from './roof-picture.js';
import { craftLevel, loadSpacecar } from './spacecar.js';
import { createStreetLife } from './street-life.js';
import { createSoundscape } from './soundscape.js';
import { makePlayer, peopleStats } from './people.js';
import { withAnimals } from './animals.js';
import { buildCodeSigns } from './code-signs.js';
import { streetGrain, streetAt } from './style/code-look.js';
import { characterFill } from './style/street-light.js';
import { surfaceFinish } from './style/surfaces.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { C } from './surface.js';
import { t } from './i18n.js';
import { createWarm } from './style/warm.js';
import { lighten, restored, unsent, unsentPictures, setCard } from './style/lighten.js';
import { createPostPipeline, stabiliseSunShadow } from './style/post-pipeline.js';
import { turnDepth } from './style/depth.js';
import { whoMoves } from './style/over-time.js';
import { KINDS } from './vehicle-kinds.js';
import { holdWall } from './style/street-glass.js';
import { createSkyDome, advanceWind } from './style/sky.js';
import { createFutureSky, FUTURE_LIGHT } from './style/future-sky.js';
import { futureSteps, advanceFuture } from './future-city.js';
import { finish as finishSteps } from './steps.js';
import { createPuffs, leafMark, lifeTime, wind } from './life.js';
import { createFollowRig } from './style/follow-rig.mjs';
import { createCoasterRide } from './boardwalk/aboard.js';

// What a finish changes in the light itself, per weather: sky colours, sun (key), sky light (fill), reflections (env). See also FINISH_LOOK in post-pipeline.js.
export const FINISH_LIGHT = {
  real: {
    sunny: { sky: { clearDay: true }, sun: 1.84, fill: 1.2, env: .52, bounce: '#cbbda9', skyMix: ['#dde3ea', .78] },
    rain: { fill: 1.12, env: .85, bounce: '#b3aca0' },
    night: { fill: .84, env: .72, bounce: '#6b594b', sun:.78 },
  },
  // 'crisp': a deeper blue overhead, a stronger sun against a little less light from the sky, and warm light coming back up off the sunlit ground
  crisp: { sunny: { sky: { top: '#2a78dc', horizon: '#b4d8f0' }, sun: 1.55, fill: 1.15, env: 0.5, bounce: '#d8c9a8', skyMix: ['#efe9df', 0.7] } },
};

/** Metres from its gate within which one can get on the roller coaster. */
export const DIPPER_NEAR = 110;
const MOVE_KEYS = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };

// finish: 'takabounce' = post-processing (ambient shading, glow, colour grading) and a painted sky / 'anime' = the same plus outlines and colour steps / 'plain' = none (lighter)
export function createGame(view, { onStatus = () => {}, onQuality = () => {}, finish = 'crisp', style = null, lite = false } = {}) {   // lite: a device with little memory (see app.js)
  const code = style === 'code';                                       // the night written over in characters, with a rider who starts on a motorcycle (code-look.js, rider.js)
  const future = style === 'future';                                   // a night to come: a sky full of ribbons of light over it, lines of light, screens and craft in it (future-sky.js, future-city.js)
  // 'high-performance': on a laptop with two graphics chips (most Windows laptops with a GeForce or Radeon) the browser otherwise gives a page the
  // weak one built into the processor. This was written and tuned on one fast Mac; nothing in it is Mac-only, but it never asked for the fast chip.
  const renderer = new THREE.WebGLRenderer({ antialias: !lite, preserveDrawingBuffer: true, powerPreference: 'high-performance', reversedDepthBuffer: true });   // (depth: style/depth.js)
  setCard(renderer);
  const sharpness = () => Math.min(window.devicePixelRatio, lite ? 1.5 : quality.pixels);   // (a phone's own screen has three pixels to one; it starts at the lowest level for its memory's sake, not its speed)
  setLevel(lite ? 'low' : 'ultra', { lite });
  let reflections = true, lightOn = lite, qualityLock = false;                              // lightOn: the lowest level (style/quality.js); qualityLock: the highest, and it stays (setAuto)
  renderer.setPixelRatio(sharpness());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Which graphics chip the browser gave this page (shown on the page, so that someone whose laptop has a fast chip can see when it is not the one in
  // use), and whether it is no chip at all: a software renderer draws a frame or two a second, so there the page starts in 'run lighter' at once.
  const gpu = (() => { try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); const raw = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
      const name = (raw.match(/ANGLE \([^,]*,\s*([^,]+?)(?:\s+Direct3D|\s+\(0x|,|\)|$)/)?.[1] || raw).replace(/\s+/g, ' ').trim().slice(0, 48);
      return { name, software: /swiftshader|llvmpipe|software|basic render/i.test(raw), integrated: /intel|uhd|iris|radeon\(tm\) graphics|vega \d|adreno|mali/i.test(raw) && !/arc|rtx|gtx|geforce|radeon rx|radeon pro|apple/i.test(raw) }; } catch { return { name: '', software: false, integrated: false }; } })();
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', t('canvas.label'));
  view.prepend(canvas);
  const scene3 = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 6000); turnDepth(renderer, camera);
  let baseFov = 50, heading = 0, stuckTime = 0;
  const rig = createFollowRig();                                         // Follows as TakaBounce Campus 3D does (height follows with a lag, the view widens a little when running, the body leans)
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.minDistance = 2.5; controls.maxPolarAngle = Math.PI * (future ? 0.62 : 0.495);
  // under the sky to come one looks over the character's head and a little upwards, and can drag the eye down to the ground to see more of it; elsewhere, down over the shoulder
  const AIM = future ? 2.2 : 1.3; let aim = AIM; const eyeAt = back => future ? -0.7 : 1.2 + back * 0.22;
  const pipeline = createPostPipeline(renderer, { code, future });
  const warm = createWarm(renderer, pipeline, scene3, camera);       // what loads late is made ready for the graphics card before it is shown (style/warm.js)
  let skyDome = null, finishMode = finish;
  const applyFinish = () => {
    const on = finishMode !== 'plain';
    const post = on || code;                                                                // (the 'code' style is itself a pass: it stays when the rest is switched off)
    renderer.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;       // with post-processing on, tone mapping happens inside it
    pipeline.configure({ post, ao: on, bloom: on, msaa: on ? quality.msaa : 0, overTime: on && quality.overTime });
    leafMark.value = post ? 0.2 : 1;
  };
  const resize = () => { const w = view.clientWidth || 1, h = view.clientHeight || 1; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); pipeline.resize(); };
  applyFinish(); new ResizeObserver(resize).observe(view); resize();

  // the character (walker.js, until a GLB is opened)
  const player = new THREE.Group(), avatar = new THREE.Group();
  player.add(avatar); scene3.add(player);
  const walker = code ? makeRider() : makePlayer(makeWalker({ jointsOnly: true }), { lite, warm, ground: (x, z, y) => world ? surface().groundAt(x, z, y) : y, mount: () => mount?.group }), proxy = walker.group, was = new THREE.Vector3(); avatar.add(proxy);
  const fill = characterFill(player.matrixWorld); fill.install(proxy);
  const lantern = new THREE.PointLight('#ffd8a8', 0, 13, 1.5);           // A small light near the character at night. It is not a child of the character, so the number of lights stays the same when the reflection is drawn

  // What can be ridden: a motorcycle, a car and a horse, and in the futuristic streets a space car, each made when it is first asked for. `mount` is the one in use, a thing of its own in the scene:
  // ridden, it carries the character; left, it stands where it was left. The 'code' style starts on the motorcycle, the others on foot and without one.
  const mounts = {}, ride = makeRide(), headlight = code ? new THREE.SpotLight('#ffeccb', 90, 46, 0.5, 0.7, 1.5) : null, pose = {};
  let kind = 'motorcycle', mount = null, riding = code, seat = code ? 1 : 0, alight = false, parkedAt = null, dragged = 0, clock = 0, grain = null, lane = null, laneTimer = 0, slowTo = Infinity, onRide = () => {};
  if (code) scene3.add(headlight, headlight.target);
  let request = 0;
  // The space car (futuristic streets only) flies: flight.js, airspace.js. to: where it is coming down, [x, y, z, heading]; then: what happens once it stands; landed: it stands with someone in it; rise: seconds of the first lift;
  // high, below: metres over what lies under it, and the height of that; view: seconds left in which the camera finds its new place
  const flight = { to: null, then: null, landed: false, rise: 0, high: 0, below: 0, view: 0, let: true }, flying = () => riding && kind === 'spacecar', OWN = future ? Object.keys(RIDES) : Object.keys(RIDES).filter(k => k !== 'spacecar');
  /** The air over a town (airspace.js), made when it is first flown in. */
  const airOf = town => town.air ??= (() => { const bases = new Map(), hung = [], s = town.surface; for (const l of town.lots || []) if (l.front && Number.isFinite(l.front.y)) bases.set(l.index, l.front.y);
    town.city.getObjectByName('Hung bridges')?.traverse(o => { const p = o.geometry?.getAttribute('position')?.array; if (p) for (const v of p) hung.push(v); });
    return createAirspace({ surface: s, buildings: town.scene.buildings, baseOf: (i, ring) => Math.max(bases.get(i) ?? -Infinity, ...ring.map(p => s.heightAt(p[0], p[1])).filter(Number.isFinite)), hung, raised: town.city.getObjectByName('Railway')?.userData.raised || [],
      roofs: roofPicture(renderer, town.city.getObjectByName('Buildings'), town.scene.size, lite), blocks: (x, z, y) => life.blocks(x, z, y, player.position, 1.1) }); })();
  // the craft of the sky have the same shape: plain ones fly until the file is there
  let craft = null; if (future) loadSpacecar().then(async model => { const g = new THREE.Group(), white = new THREE.Color('#fff'); for (const level of lite ? [2] : [1, 2]) for (const { geometry, material, tinted } of craftLevel(model, level)) { const i = new THREE.InstancedMesh(geometry, material, 1); i.setMatrixAt(0, new THREE.Matrix4()); if (tinted) i.setColorAt(0, white); g.add(i); }
    await warm(g).catch(() => {}); for (const i of g.children) i.dispose(); craft = model; world?.future?.userData.dress(craft); }).catch(error => console.warn('The craft stay plain:', error?.message || error));
  function prepareMount(next) {
    if (mounts[next]) return mounts[next];
    const m = mounts[next] = makeMount(next, { code });
    fill.install(m.group);
    m.whenReal?.(g => { fill.install(g); return warm(g); });
    m.group.rotation.order = 'YXZ';
    m.group.visible = false;
    scene3.add(m.group);
    return m;
  }
  function take(next) {
    if (mount && kind !== next) { unpark(); mount.group.visible = false; }
    kind = next;
    mount = prepareMount(next); mount.group.visible = true;
  }
  // the few people and cars that are about (street-life.js)
  const life = withAnimals(createStreetLife({ lite, code, warm }), { lite, code, warm }), me = { x: 0, y: 0, z: 0, heading: 0, v: 0, half: 0.3, long: 0.3 }; scene3.add(life.group); const sound = createSoundscape({ lite }), heard = {}, sexOf = o => life.folk?.states.get(o.id)?.rig.body.info.sex, crackle = { of: null, arc: null };

  // the roller coaster on Santa Cruz's Boardwalk (boardwalk/): aboard, the train carries the eye and the character waits at the gate
  const dipper = createCoasterRide({ camera, canvas }); let dipperWorld = null, dipperFrom = null, onDipper = () => {};
  const dipperGroup = () => world?.environment.getObjectByName('Santa Cruz Beach Boardwalk');
  const trainsNear = () => { const b = world?.boardwalk; if (!b || Math.hypot(b.gate[0] - me.x, b.gate[1] - me.z) > 260) return null; const o = dipperGroup().position; return b.boardwalk.heard().map(t => ({ ...t, x: t.x + o.x, y: t.y + o.y, z: t.z + o.z })); };
  function boardDipper() {
    if (dipper.on || !world?.boardwalk || !spawn) return false; if (flying() && !flight.landed) return land(() => { dismount(); if (!riding) boardDipper(); }); if (riding) { ride.v = 0; dismount(); if (riding) return false; }
    if (!dipper.board(world.boardwalk.boardwalk, dipperGroup())) return false; keys.clear(); jumpRequested = false; velocity = 0; grounded = true; dipperFrom = [player.position.x, player.position.z]; player.visible = false; controls.enabled = false; onDipper('aboard'); return true;
  }
  dipper.onEnd = () => {
    player.visible = true; controls.enabled = true; camera.up.set(0, 1, 0); camera.fov = baseFov; camera.updateProjectionMatrix(); const b = world?.boardwalk, h = world ? world.scene.size / 2 - 3 : 0, near = b && Math.abs(b.out[0]) < h && Math.abs(b.out[1]) < h;
    if (near) { goTo(...b.out); face(-b.look[0], -b.look[1], true); } else if (dipperFrom) goTo(...dipperFrom); onDipper('left'); };
  let world = null, policy = 'free', spawn = null, following = true;
  let mixer = null, actions = {}, active = null, mode = null, model = null, modelTurn = 0, loadVersion = 0;
  let velocity = 0, grounded = true, jumpRequested = false, recording = null, avatarCredit = '';
  let sky = null;                                                        // the planes overhead, which the page brings (api.sky)
  const keys = new Set(), stick = { x: 0, y: 0 };                         // stick: a thumb on the screen, -1 to 1 to the right and ahead (setStick)
  const steering = () => keys.size > 0 || stick.x !== 0 || stick.y !== 0;

  function animate(next) {
    if (mode === next) return;
    const previous = active;
    mode = next;
    active = actions[next] || (next === 'run' ? actions.walk : null) || actions.idle || null;
    if (previous === active) return;
    previous?.fadeOut(0.12);
    active?.reset().setEffectiveWeight(1).fadeIn(0.12).play();
  }
  const surface = () => world.walkSurface || world.surface;
  function free(x, z, y) {
    const s = surface();
    if (!s.canWalk(x, z, y, policy) || life.blocks(x, z, y, player.position)) return false;
    const r = 0.35;                                                      // keep a body's width away from buildings
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      if (Math.abs(x + dx) >= s.half || Math.abs(z + dz) >= s.half) return false;
      if (s.classAt(x + dx, z + dz) === C.BUILDING && !s.deck.at(x + dx, z + dz)) return false;
    }
    return true;
  }
  // how far you can go from (x, z) in the direction (dx, dz) without hitting a building
  function clearRun(x, z, dx, dz, limit) {
    const s = surface();
    for (let d = 0.5; d <= limit; d += 0.5) {
      const px = x + dx * d, pz = z + dz * d;
      if (Math.abs(px) >= s.half || Math.abs(pz) >= s.half) return limit;
      if (s.classAt(px, pz) === C.BUILDING && !s.deck.at(px, pz)) return d - 0.5;
    }
    return limit;
  }
  const rideFree = (x, z) => free(x, z, player.position.y);
  const unpark = () => { for (const p of parkedAt || []) p.off = true; parkedAt = null; };
  /** The ground under a mount: its height, and how it tilts along and across. */
  function footing(x, z, facing) { const s = surface(), y = player.position.y, long = kind === 'spacecar' ? 1.25 : kind === 'car' ? 1.17 : 0.72, wide = kind === 'spacecar' ? 0.95 : kind === 'car' ? 0.75 : 0, sin = Math.sin(facing), cos = Math.cos(facing), at = (l, w) => s.groundAt(x + sin * l + cos * w, z + cos * l - sin * w, y), fore = at(long, 0), aft = at(-long, 0);
    return { y: (fore + aft) / 2, pitch: Math.max(-0.5, Math.min(0.5, -Math.atan2(fore - aft, long * 2))), roll: wide ? Math.max(-0.3, Math.min(0.3, Math.atan2(at(0, wide) - at(0, -wide), wide * 2))) : 0 }; }
  /** up: in the air already, at that height, where there is no room to stand (the space car). */
  function getOn(up = null) {
    unpark(); riding = true; alight = false; const { position: p, rotation: r } = mount.group;
    player.position.set(p.x, up ?? surface().groundAt(p.x, p.z, player.position.y), p.z);
    Object.assign(ride, { v: 0, heading: r.y, steer: 0, lean: 0, roll: 0, pitch: r.x, climb: 0 }); Object.assign(flight, { to: null, then: null, landed: false, rise: kind === 'spacecar' && up === null ? 0.9 : 0 }); if (kind === 'spacecar') { flight.view = 1.6; wantDistance = 10; } player.rotation.y = heading = ride.heading;
    velocity = 0; grounded = true; mount.parked(false); walker.helmetOn(kind === 'motorcycle'); onRide('riding', kind);
  }
  function park(x, z, facing) {
    unpark(); const on = footing(x, z, facing), g = mount.group, long = { motorcycle: 0, car: 1.1, horse: 0.6, spacecar: 1.7 }[kind], solids = surface().solids, sin = Math.sin(facing), cos = Math.cos(facing);
    g.position.set(x, on.y, z); g.rotation.set(on.pitch, facing, kind === 'motorcycle' ? -0.13 : on.roll);                                    // (the motorcycle leans to the left, on its stand)
    parkedAt = (long ? [-long, 0, long] : [0]).map(l => solids?.circle(x + sin * l, z + cos * l, kind === 'spacecar' ? 1.15 : kind === 'car' ? 0.82 : 0.4, kind === 'horse' ? 1.7 : kind === 'spacecar' ? 1.4 : 0.95, on.y)).filter(Boolean); mount.parked(true); if (g.position.y > -400) mount.update(0, 0, 0);
  }
  function dismount() {
    const { x, z } = player.position, f = [Math.sin(ride.heading), Math.cos(ride.heading)], w = kind === 'spacecar' ? 2.15 : kind === 'car' ? 1.5 : 0.95, l = kind === 'spacecar' ? 2.4 : kind === 'car' ? 1.7 : 1;
    const beside = [[f[1] * w, -f[0] * w], [-f[1] * w, f[0] * w], [-f[0] * 1.45 * l, -f[1] * 1.45 * l], [f[0] * 1.5 * l, f[1] * 1.5 * l]].map(([a, b]) => [x + a, z + b]).find(([a, b]) => free(a, b, player.position.y));
    alight = false; if (!beside) return;                                  // no room to step off
    riding = false; ride.v = 0; park(x, z, ride.heading); player.position.x = beside[0]; player.position.z = beside[1]; player.position.y = surface().groundAt(beside[0], beside[1], player.position.y); walker.helmetOn(false); if (kind === 'spacecar') { flight.view = 1.6; wantDistance = 8; } onRide('walking', kind);
  }
  /** A place near the character where a mount of this kind has room, as [x, z, heading]: with the street if it can be, and close by. */
  function roomNear(k, from = 0) {
    const { x, y, z } = player.position, way = streetAt(world.scene.roads, x, z), along = Math.atan2(way[0], way[1]), turned = Math.cos(along - heading) < 0 ? along + Math.PI : along, ok = (a, b) => free(a, b, y) && Math.abs(surface().groundAt(a, b, y) - y) < 1.6;
    for (let r = from; r <= 14; r += r < 3 ? 0.75 : 1.5) for (let i = 0, n = r ? Math.max(8, Math.round(r * 4)) : 1; i < n; i++) { const a = heading + i / n * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; for (const h of [turned, heading, turned + Math.PI / 2]) if (fits(RIDES[k], px, pz, h, 0, ok)) return [px, pz, h]; }
    return null;
  }
  /** Where the space car can come down: the nearest place with room to stand and to step off, and nothing over it, up to where it flies now or comes from above (straight down under a bridge will do; a quay higher than it flies as well). [x, y, z, heading] or null. */
  function landingPlace(reach = 90) {
    const { x, y, z } = player.position, air = airOf(world), s = surface(), way = streetAt(world.scene.roads, x, z), along = Math.atan2(way[0], way[1]), turned = Math.cos(along - heading) < 0 ? along + Math.PI : along;
    for (const roomy of [true, false]) for (let r = 0; r <= (roomy ? Math.min(reach, 30) : reach); r += r < 12 ? 1.5 : 3) for (let i = 0, n = r ? Math.max(8, Math.round(r * 2)) : 1; i < n; i++) { const a = heading + i / n * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; if (Math.max(Math.abs(px), Math.abs(pz)) > s.half - 4) continue; const g = s.groundAt(px, pz, null); if (g > y + 25 || s.wet.at(px, pz) && !s.deck.at(px, pz)) continue;
      const ok = (u, v) => { const h = s.groundAt(u, v, null); return Math.abs(h - g) < 0.55 && free(u, v, h); };
      for (const h of r ? [turned, heading, turned + Math.PI / 2] : [heading, turned]) { if (!fits(RIDES.spacecar, px, pz, h, 0, ok)) continue; const sin = Math.sin(h), cos = Math.cos(h); const sides = [[cos * 2.3, -sin * 2.3], [-cos * 2.3, sin * 2.3]].filter(([u, v]) => ok(px + u, pz + v)).length; if (sides < (roomy ? 2 : 1)) continue;          // (by a wall only where there is nothing better)
        const under = r ? Math.max(y, air.top(px, pz, 4) + 1.5) : y; let open = true; for (let up = g + 0.6; open && up < under; up += 1.4) open = air.clear(px, up, pz, h); if (open) return [px, g, pz, h]; } }
    return null;
  }
  /** Comes down by itself, and does `then` when it stands: steps out, unless something else is asked. */
  function land(then = null) {
    if (flight.landed) return (then || dismount)(); if (flight.to) { flight.then = then; return true; }
    const at = landingPlace(), way = at && landingRoute(ride, at, player.position, airOf(world)); if (!way) { onRide('nowhere', kind); return false; } flight.to = Object.assign(at, way); flight.then = then; flight.let = false; flight.rise = 0; if (!then) onRide('landing', kind); return true;
  }
  const appear = (x, z, h) => { park(x, z, h); puffs.userData.emit('road', x, mount.group.position.y, z, 14, [0, 0], 1.5); };
  /** F: step off (it brakes first), get on when it is near, or have it brought when it is not. */
  function toggleRide() {
    request++;
    if (dipper.on) return dipper.leave();
    if (!world || !spawn) return;
    if (flying()) return void land();
    if (riding) { alight = true; return; }
    if (!grounded) return;
    if (mount && Math.hypot(mount.group.position.x - player.position.x, mount.group.position.z - player.position.z) < (kind === 'spacecar' ? 4.2 : kind === 'car' ? 3.4 : 2.8) && Math.abs(mount.group.position.y - player.position.y) < 3) return getOn();
    unpark(); const at = roomNear(kind, kind === 'spacecar' ? 3 : kind === 'car' ? 1.9 : 1.5); if (at) { take(kind); appear(...at); onRide('near', kind); } else { putBack(); onRide('tight', kind); }
  }
  const putBack = () => { const g = mount?.group; if (g && g.position.y > -400) park(g.position.x, g.position.z, g.rotation.y); };
  /** Straight into another saddle, or into the first: what was ridden before is put away. */
  function chooseRide(next) {
    if (!OWN.includes(next) || !world || !spawn || !grounded || dipper.on) return false;
    const id = ++request;
    if (riding && next === kind) return true;
    if (flying() && !flight.landed) { prepareMount(next); return land(() => chooseRide(next)); }          // down first, then into the other saddle
    const m = prepareMount(next);
    if (m.ready) {
      onRide('loading', next);
      m.ready.then(() => {
        m.ready = null;
        if (id !== request) return;
        if (!grounded || dipper.on) onRide(riding ? 'riding' : 'walking', kind);
        else chooseRide(next);
      }, error => {
        scene3.remove(m.group);
        delete mounts[next];
        console.warn('Could not load ride', next, error);
        if (id === request) onRide('failed', next);
      });
      return true;
    }
    const v = riding ? ride.v : 0; unpark(); const facing = heading, at = riding && fits(RIDES[next], player.position.x, player.position.z, heading, 0, rideFree) ? [player.position.x, player.position.z, facing] : roomNear(next);
    if (!at && next === 'spacecar') {                                     // no room to stand here: it waits overhead, and one is in it
      const { x, y, z } = player.position, air = airOf(world); let up = y + 3; while (up < y + 60 && !air.clear(x, up, z, facing)) up += 1.5;
      if (air.clear(x, up, z, facing)) { take(next); mount.group.position.set(x, up, z); mount.group.rotation.set(0, facing, 0); getOn(up); return true; } }
    if (!at) { if (!riding) putBack(); onRide('tight', next); return false; }
    take(next); appear(...at); getOn(); ride.v = Math.max(0, Math.min(v, RIDES[next].top)); return true;
  }
  let wantDistance = 8, lastDistance = -1;
  function resetPosition() {
    spawn = surface().spawn(policy);
    player.visible = Boolean(spawn);
    if (!spawn) return onStatus('status.noSpawn');
    player.position.set(spawn[0], surface().groundAt(spawn[0], spawn[1], null), spawn[1]);
    velocity = 0; grounded = true; player.rotation.y = heading = 0; if (code || riding) { take(kind); mount.group.position.copy(player.position); getOn(); } else if (mount) { unpark(); mount.group.position.y = -500; }
    if (following) setCamera('follow');
  }
  function setCamera(kind) {
    following = kind === 'follow';
    controls.enablePan = !following;
    if (world) world.fog.density = world.fogDensity * (following ? 1 : 0.3);
    if (following) {
      controls.maxDistance = 60;
      controls.target.copy(player.position).add(new THREE.Vector3(0, aim, 0));
      if (flying() && !flight.landed) { const back = 10, b = heading + Math.PI; camera.position.copy(controls.target).add(new THREE.Vector3(Math.sin(b) * back, back * 0.2, Math.cos(b) * back)); player.rotation.y = heading; rig.reset({ x: player.position.x, y: player.position.y, z: player.position.z, heading }); wantDistance = camera.position.distanceTo(controls.target); lastDistance = -1; controls.update(); return; }
      // Put the camera in the direction with the clearest view so buildings do not hide it, and face the character the other way (where it will go)
      let best = 0, bestRun = -1;
      const walkRun = (dx, dz, limit) => { for (let d = 0.6; d <= limit; d += 0.6) if (!surface().canWalk(player.position.x + dx * d, player.position.z + dz * d, null, policy)) return d - 0.6; return limit; };
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, run = Math.min(8, clearRun(player.position.x, player.position.z, Math.sin(a), Math.cos(a), 14)) + walkRun(-Math.sin(a), -Math.cos(a), 30) * 0.6; if (run > bestRun) { bestRun = run; best = a; } }
      const back = Math.min(7.5, Math.max(2.5, clearRun(player.position.x, player.position.z, Math.sin(best), Math.cos(best), 14) - 0.6));
      camera.position.copy(controls.target).add(new THREE.Vector3(Math.sin(best) * back, eyeAt(back), Math.cos(best) * back));
      player.rotation.y = heading = best + Math.PI;
      if (riding) { ride.heading = heading; ride.v = 0; }
      rig.reset({ x: player.position.x, y: player.position.y, z: player.position.z, heading });
      wantDistance = camera.position.distanceTo(controls.target); lastDistance = -1;
    } else {
      const size = world.scene.size;
      controls.maxDistance = size * 3;
      controls.target.set(0, surface().heightAt(0, 0), 0);
      camera.position.set(size * 0.55, size * 0.6, size * 0.75);
    }
    controls.update();
  }
  /** Whether two towns have the same sky to the eye, so that the dome can go on from one square into the next. (In Real time a town takes the place of itself as the light changes, and by then the sky has other colours.) */
  const sameSky = (a, b) => {
    const far = (p, q) => { const c = new THREE.Color(p), d = new THREE.Color(q); return Math.max(Math.abs(c.r - d.r), Math.abs(c.g - d.g), Math.abs(c.b - d.b)) > 0.03; };
    return Boolean(a) && a.cover === b.cover && !a.moon?.moonUp === !b.moon?.moonUp && Math.abs((a.dusk || 0) - (b.dusk || 0)) < 0.1 && !['top', 'horizon', 'ground', 'cloud'].some(k => far(a[k], b[k]));
  };
  function dressWorld(quiet = false) {
    world.urbanNight?.(finishMode === 'real');
    fill.update(world);
    surfaceFinish(world.city, finishMode === 'real');                                              // swap the sky and ambient light to match the current finish
    if (skyDome && !(quiet && (future || finishMode !== 'plain' && sameSky(skyDome.tint, world.skyTint)))) { scene3.remove(skyDome.mesh); skyDome.dispose(); skyDome = null; }
    const on = finishMode !== 'plain';
    world.paintedSky.visible = !on && !future;
    if (future) { skyDome ??= createFutureSky(renderer, world.sunDirection, { weather: world.preset.conditions?.weather, lite }); scene3.add(skyDome.mesh); for (const name of ['Sky show', 'Stars']) { const o = world.environment.getObjectByName(name); if (o) o.visible = false; } }   // (this sky stays when the finish is switched off: it is the look itself)
    if (on) {
      const L = { ...(future ? FUTURE_LIGHT : FINISH_LIGHT[finishMode]?.[world.look] || {}), ...(globalThis.hakoniwaLook?.light || {}) };      // (hakoniwaLook: tuning from the console; call game.setFinish again to apply)
      skyDome ??= createSkyDome(renderer, world.look, world.sunDirection, { ...world.skyTint, ...(L.sky || {}) });
      skyDome.tint ??= { ...world.skyTint }; scene3.add(skyDome.mesh);
      scene3.environment = skyDome.environment; scene3.environmentIntensity = skyDome.intensity * 0.7 * (L.env ?? 1);   // less light from all round, so that shadows read as shadows
      const fill = 0.82 * (L.fill ?? 1), key = L.sun ?? 1;
      world.hemi.intensity *= fill / (world.hemi.userData.scale ?? 1); world.hemi.userData.scale = fill;
      world.sun.intensity *= key / (world.sun.userData.scale ?? 1); world.sun.userData.scale = key;
      world.hemi.userData.bounce = L.bounce || null; world.hemi.userData.skyMix = L.skyMix || null; { const h = world.hemi; h.userData.baseSky ??= h.color.clone(); h.color.copy(h.userData.baseSky); if (L.skyMix) h.color.lerp(new THREE.Color(L.skyMix[0]), L.skyMix[1]); }   // (the light in the shade: a pale sky, not a blue one)
      if (L.bounce) world.hemi.groundColor.set(L.bounce);
      pipeline.setWeather(world.look, finishMode, world.sunDirection);
    } else { scene3.environment = null; world.hemi.intensity /= (world.hemi.userData.scale ?? 1); world.hemi.userData.scale = 1; world.sun.intensity /= (world.sun.userData.scale ?? 1); world.sun.userData.scale = 1; world.hemi.userData.bounce = null; world.hemi.userData.skyMix = null; if (world.hemi.userData.baseSky) world.hemi.color.copy(world.hemi.userData.baseSky); }
  }
  let backdropOn = null;                                              // The backdrop is off by default (the page's checkbox turns it on). While null, the preset decides
  function setWorld(next, { keep = false, shift = null, quiet = false } = {}) {   // quiet: the new town was made ready beforehand (see ready), and the ride goes straight on into it
    if (quiet && world && spawn && next.look === world.look && (flying() || next.surface.canWalk(player.position.x + shift[0], player.position.z + shift[1], null, policy))) return moveInto(next, shift);                // shift [x, z]: the new town is the same ground seen from another middle, so the character carries on where they were
    const stay = keep && world && spawn ? { x: player.position.x, z: player.position.z, offset: camera.position.clone().sub(controls.target), target: controls.target.clone(), facing: heading, high: flying() ? player.position.y - surface().heightAt(player.position.x, player.position.z) : null } : null;
    if (stay && shift) { stay.x += shift[0]; stay.z += shift[1]; stay.target.x += shift[0]; stay.target.z += shift[1]; }
    const old = world; if (world) { scene3.remove(world.city, world.environment); }
    // Reflection uniforms belong to the old town. Release unused render
    // targets on a weather or map change, even if their size is unchanged.
    wetView.u = lastGlass.uniforms = null;
    if (!next.ground?.wetReflection) pavementTarget.dispose();
    if (!next.water?.userData.reflection) mirror.target.dispose();
    auto.pace.reset();   // a new town is measured afresh
    world = next; if (stay && shift) world.comeFrom?.(old); if (backdropOn != null) world.setBackdrop?.(backdropOn); world.setQuality?.();
    lighten(renderer.getContext(), world.city, world.environment);   // the big shapes are kept by the graphics card alone from here on
    background(sendAhead(world)).catch(() => {});
    if (code) { if (!world.signed) world.environment.add(buildCodeSigns(world.lots || [], world.scene.buildings)); grain = streetGrain(world.scene.roads); }
    if (future && !world.future) world.environment.add(world.future = finishSteps(futureSteps(world, { lite, from: old?.future, shift: stay && shift, model: craft })));
    parkedAt = null; life.enter(world, shift && stay ? [...shift, 0] : null);
    scene3.add(world.city, world.environment);
    scene3.fog = world.fog;
    renderer.toneMappingExposure = world.exposure;
    dressWorld(); pipeline.forget();
    lantern.intensity = world.look === 'night' ? (world.lightField ? .65 : 7) : 0;                      // at night, light the surroundings of the character softly
    const aloft = stay && stay.high !== null && Math.max(Math.abs(stay.x), Math.abs(stay.z)) < surface().half - 2; flight.to = flight.then = null; if (aloft) flight.landed = false;
    const at = aloft ? [stay.x, stay.z] : stay && surface().nearestFree(stay.x, stay.z, policy, 12);
    if (at) {                                                            // if only time, weather or season changed, keep the same place and heading and change only the scenery
      spawn = at; player.visible = true;
      player.position.set(at[0], aloft ? surface().heightAt(at[0], at[1]) + stay.high : surface().groundAt(at[0], at[1], null), at[1]);
      heading = stay.facing; velocity = 0; grounded = true;
      if (mount && !riding) { const b = mount.group.position, x = b.x + (shift?.[0] || 0), z = b.z + (shift?.[1] || 0); if (b.y > -400 && surface().canWalk(x, z, null, policy)) park(x, z, mount.group.rotation.y); else { b.set(x, -500, z); } }   // out of the new square: F brings it
      if (following) { controls.target.copy(player.position).add(new THREE.Vector3(0, aim, 0)); camera.position.copy(controls.target).add(stay.offset); rig.reset({ x: at[0], y: player.position.y, z: at[1], heading }); lastDistance = -1; }
      else { controls.target.copy(stay.target); camera.position.copy(stay.target).add(stay.offset); }
      world.fog.density = world.fogDensity * (following ? 1 : 0.3);
      controls.update();
      return;
    }
    resetPosition();
    setCamera(following ? 'follow' : 'orbit');
  }
  /** The same moment, in the next square: everything that has a place is moved by the difference between the two, and nothing else changes. */
  function moveInto(next, [sx, sz]) {
    const { x, y, z } = player.position, before = surface().groundAt(x, z, y), old = world; world = next; world.comeFrom?.(old);
    let rise = surface().groundAt(x + sx, z + sz, null) - before;
    if (flying()) {                                                       // over roofs and rivers the ground right below may differ: by what most of the ground both squares hold differs
      const s = old.surface, by = []; for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) { const a = x + i * 9, b = z + k * 9; if (Math.max(Math.abs(a), Math.abs(b)) < s.half - 2 && Math.max(Math.abs(a + sx), Math.abs(b + sz)) < surface().half - 2) by.push(surface().heightAt(a + sx, b + sz) - s.heightAt(a, b)); }
      if (by.length) rise = by.sort((p, q) => p - q)[by.length >> 1]; if (flight.to) { flight.to[0] += sx; flight.to[1] += rise; flight.to[2] += sz; if (flight.to.over !== undefined) flight.to.over += rise; if (flight.to.via) { flight.to.via[0] += sx; flight.to.via[1] += sz; } if (Math.max(Math.abs(flight.to[0]), Math.abs(flight.to[2])) > surface().half - 4) flight.to = flight.then = null; } }
    const by = new THREE.Vector3(sx, rise, sz);
    scene3.remove(old.city, old.environment); wetView.u = lastGlass.uniforms = null; auto.last = 0;
    scene3.add(world.city, world.environment); scene3.fog = world.fog; renderer.toneMappingExposure = world.exposure;
    if (backdropOn != null) world.setBackdrop?.(backdropOn); world.setQuality?.(); dressWorld(true); if (craft) world.future?.userData.dress(craft);
    lantern.intensity = world.look === 'night' ? (world.lightField ? .65 : 7) : 0;
    for (const p of [player.position, was, camera.position, controls.target]) p.add(by);
    life.enter(world, [sx, sz, rise]); if (code) pipeline.shiftCode?.(by); pipeline.shift(by);
    if (mount) { const b = mount.group.position; b.add(by); if (!riding) { parkedAt = null; if (b.y > -400 && Math.max(Math.abs(b.x), Math.abs(b.z)) < surface().half - 1 && surface().canWalk(b.x, b.z, null, policy)) park(b.x, b.z, mount.group.rotation.y); else b.y = -500; } }   // out of the new square: F brings it
    if (rig.state) { rig.state.x += sx; rig.state.z += sz; rig.state.y += rise; rig.state.cameraY += rise; }
    spawn = [player.position.x, player.position.z]; world.fog.density = world.fogDensity * (following ? 1 : 0.3); controls.update();
  }
  // Work that can wait goes between the frames: a job (see steps.js) gets a few milliseconds of each, more when it is wanted soon.
  const chores = [], WAIT = 'wait'; let hurry = false;                  // (a job that says WAIT has nothing to do until the next frame)
  /** Runs a job a little in every frame. Resolves with what it returns; stop() abandons it. */
  function background(job) { const chore = { job, stopped: false, longest: 0, spent: 0 }, done = new Promise((ok, no) => { chore.ok = ok; chore.no = no; }); chores.push(chore); return Object.assign(done, { stop() { chore.stopped = true; }, chore }); }
  function work(until) {
    while (chores.length) { const c = chores[0]; if (c.stopped) { chores.shift(); c.job.return(); c.ok(null); continue; }
      do { const t = performance.now(); let r; try { r = c.job.next(); } catch (error) { chores.shift(); c.no(error); return; }
        if (r.value === WAIT) return; const ms = performance.now() - t; c.spent += ms; c.longest = Math.max(c.longest, ms); globalThis.hakoniwaTrace?.push([r.done ? 'end' : r.value, ms]);
        if (r.done) { chores.shift(); c.ok(r.value); return; } } while (performance.now() < until);
      return; }
  }
  /** The sphere round a shape's box, read straight from its numbers (three.js takes ten times as long, inside a frame). */
  function ball(p) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let far = 0;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    const [a, b, c] = lo.map((v, k) => (v + hi[k]) / 2); for (let i = 0; i < p.length; i += 3) { const x = p[i] - a, y = p[i + 1] - b, z = p[i + 2] - c, d = x * x + y * y + z * z; if (d > far) far = d; }
    return new THREE.Sphere(new THREE.Vector3(a, b, c), Math.sqrt(far)); }
  /** Makes a town ready to be drawn while another is on screen: its shaders, textures and shapes go to the graphics card one by one, and the ground is painted finely where one will arrive. */
  // The first town of a visit: its big shapes that nobody has looked at yet are sent to the graphics card one by one, each drawn alone into a picture of four
  // by four, so that the page can let go of its copy of them too (style/lighten.js). Towns made ready on the way are sent whole by ready().
  function* sendAhead(town) {
    for (let i = 0; i < 30; i++) { yield WAIT; if (town !== world) return; }   // (the first pictures first: they make the programs)
    for (const v of unsentPictures(town.city, town.environment)) { if (town !== world || renderer.getContext().isContextLost()) return; renderer.initTexture(v); yield 'texture'; }
    const list = unsent(town.city, town.environment); if (!list.length) return;
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), eye = new THREE.PerspectiveCamera(50, 1, 0.2, 6000), lights = [];
    scene3.traverse(o => { if (o.isLight) lights.push(o); });
    try {
      for (const o of list) {
        if (town !== world || !renderer.getContext() || renderer.getContext().isContextLost()) return;
        const was = [o.visible, o.frustumCulled, scene3.children, scene3.matrixWorldAutoUpdate, scene3.onBeforeRender, scene3.onAfterRender], shadows = renderer.shadowMap.autoUpdate, into = renderer.getRenderTarget();
        o.visible = true; o.frustumCulled = false; renderer.shadowMap.autoUpdate = false; scene3.children = [...lights, o]; scene3.matrixWorldAutoUpdate = false; scene3.onBeforeRender = scene3.onAfterRender = () => {};
        try { renderer.setRenderTarget(target); renderer.render(scene3, eye); }
        finally { [o.visible, o.frustumCulled, scene3.children, scene3.matrixWorldAutoUpdate, scene3.onBeforeRender, scene3.onAfterRender] = was; renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(into); }
        yield 'upload';
      }
    } finally { target.dispose(); }
  }
  function* ready(next, shift) {
    if (code) { next.environment.add(buildCodeSigns(next.lots || [], next.scene.buildings)); next.signed = true; yield 'signs'; }
    if (future) next.environment.add(next.future = yield* futureSteps(next, { lite, from: world.future, shift, model: craft }));
    if (flying()) { airOf(next); yield 'air'; }
    life.prepare(next); yield 'traffic'; for (const step of life.prepareKerb(next)) yield step;   // (where cars may stand along its kerbs: in small pieces)
    lighten(renderer.getContext(), next.city, next.environment); yield 'lighten';
    surfaceFinish(next.city, finishMode === 'real'); next.urbanNight?.(finishMode === 'real'); next.setQuality?.(); yield 'finish';
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), eye = new THREE.PerspectiveCamera(50, 1, 0.2, 6000), lights = [], solids = [], seen = new Set();
    next.city.updateMatrixWorld(); next.environment.updateMatrixWorld(); yield 'matrices';
    for (const root of [next.city, next.environment]) root.traverse(o => { if (o.isLight) lights.push(o); else if (o.isMesh || o.isPoints || o.isLine || o.isSprite) solids.push(o); });
    scene3.traverse(o => { if (o.isLight && o !== world.sun && o !== world.hemi && !world.environment.getObjectById(o.id)) lights.push(o); });
    // Each thing is made ready in the scene itself, holding for that moment only the lights and the thing: three.js keeps a material's program by the scene's own
    // account of its lights, and one made ready in another scene was looked up afresh, every material of the town, in the frame that first drew it (0.5 s and more).
    const staged = (list, draw) => { const was = [scene3.children, scene3.fog, scene3.matrixWorldAutoUpdate, scene3.onBeforeRender, scene3.onAfterRender]; scene3.children = list; scene3.fog = next.fog; scene3.matrixWorldAutoUpdate = false; scene3.onBeforeRender = scene3.onAfterRender = () => {};
      try { return draw(); } finally { [scene3.children, scene3.fog, scene3.matrixWorldAutoUpdate, scene3.onBeforeRender, scene3.onAfterRender] = was; } };
    try {
      // the shaders first, and time for the graphics card to make them on its own
      const met = new Set(), waits = []; let left = 0;
      for (const o of solids) for (const m of [o.material].flat()) if (m && !met.has(m)) { met.add(m); const into = renderer.getRenderTarget(); left++;
        try { renderer.setRenderTarget(target); waits.push(staged(lights, () => renderer.compileAsync(o, eye, scene3)).catch(() => {}).then(() => { left--; })); } finally { renderer.setRenderTarget(into); } yield 'shader'; }
      for (const until = performance.now() + 6000; left > 0 && performance.now() < until;) yield WAIT;
      for (const o of solids) {
        for (const m of [o.material].flat()) for (const v of [m?.map, m?.emissiveMap, m?.normalMap, m?.roughnessMap, m?.aoMap]) if (v?.isTexture && v.image && !seen.has(v)) { seen.add(v); renderer.initTexture(v); yield 'texture'; }
        // and the pictures its shader takes besides (the ground has a good many: sent all in one, with its first drawing, they took 70 ms)
        for (const m of [o.material].flat()) for (const u of Object.values(m && renderer.properties.get(m).uniforms || {})) for (const v of [u?.value].flat()) if (v?.isTexture && !v.isRenderTargetTexture && !v.isDepthTexture && v.image && !seen.has(v)) { seen.add(v); renderer.initTexture(v); yield 'texture'; }
        if (o.isMesh && !o.isInstancedMesh && !o.geometry.boundingSphere) { o.geometry.boundingSphere = ball(o.geometry.attributes.position.array); yield 'ball'; }
        // drawn once, alone, into a picture of four by four that nobody sees
        const was = [o.visible, o.frustumCulled, o.castShadow], shadows = renderer.shadowMap.autoUpdate, into = renderer.getRenderTarget();
        o.visible = true; o.frustumCulled = false; renderer.shadowMap.autoUpdate = false;
        try { renderer.setRenderTarget(target); staged([...lights, o], () => renderer.render(scene3, eye)); }
        finally { [o.visible, o.frustumCulled, o.castShadow] = was; renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(into); }
        yield globalThis.hakoniwaTrace ? 'upload ' + o.name : 'upload';
      }
    } finally { target.dispose(); }
    const p = player.position, prime = next.ground?.userData.update?.prime; if (prime) { yield* prime({ x: p.x + shift[0], z: p.z + shift[1] }); for (const l of next.ground.userData.levels) { renderer.initTexture(l.texture); yield 'near texture'; } }
    next.update(0, p.clone().add(new THREE.Vector3(shift[0], 0, shift[1])), camera.position.clone().add(new THREE.Vector3(shift[0], 0, shift[1]))); yield 'first update';
    while (next.foliage && !next.foliage.ready) { next.foliage.bake(renderer); yield 'tree pictures'; } world?.foliage?.adopt?.(next.foliage, shift);                     // or the trees past the leaves' reach are missing for the first frames
  }
  function setFinish(mode) { finishMode = mode; applyFinish(); pipeline.setToon(mode === 'anime' ? 1 : 0); if (world) dressWorld(); }

  const goes = code => code in MOVE_KEYS || ['ShiftLeft', 'ShiftRight', 'Space'].includes(code) || (flying() && (code === 'KeyE' || code === 'KeyQ'));      // (E and Q: up and down)
  canvas.addEventListener('pointerdown', () => canvas.focus());
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!goes(event.code)) return;
    event.preventDefault();
    if (event.code === 'Space' && !event.repeat) jumpRequested = true;
    keys.add(event.code);
  });
  {
    window.addEventListener('keydown', event => { const t = event.target, pick = { Digit1: 'motorcycle', Digit2: 'car', Digit3: 'horse', Digit4: future ? 'spacecar' : undefined }[event.code]; if ((event.code !== 'KeyF' && !pick) || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return; event.preventDefault(); if (pick) chooseRide(pick); else toggleRide(); });
    window.addEventListener('keydown', event => { const t = event.target; if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
      if (event.code === 'KeyR' && !dipper.on && api.coaster.far < DIPPER_NEAR) boardDipper(); else if (event.code === 'KeyC' && dipper.on) { dipper.view(); onDipper('view'); } else if (event.code === 'Escape' && dipper.on && !document.body.classList.contains('photo')) dipper.leave(); });
    controls.addEventListener('start', () => { dragged = Infinity; }); controls.addEventListener('end', () => { dragged = 1.6; });
  }
  window.addEventListener('keyup', event => keys.delete(event.code));
  const clearKeys = () => { keys.clear(); jumpRequested = false; };
  canvas.addEventListener('blur', clearKeys); window.addEventListener('blur', clearKeys);
  // After a setting is changed (time of day, weather, a slider, opening a file) the keyboard goes back to the view. Otherwise it stays on the control
  // just used, and the arrow keys change that control instead of moving the character — which looks as if the character had stopped working.
  document.addEventListener('change', event => { const t = event.target; if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && ['range', 'checkbox', 'file', 'radio', 'color'].includes(t.type))) canvas.focus({ preventScroll: true }); });
  // Movement keys pressed while nothing in particular has the keyboard (the page itself, or a button just clicked) also go to the character
  window.addEventListener('keydown', event => { const t = event.target; if (t === canvas || event.ctrlKey || event.metaKey || event.altKey) return;
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
    if (!goes(event.code)) return;
    if (event.code === 'Space' && t instanceof HTMLButtonElement) return;                                   // (Space on a button presses the button)
    event.preventDefault(); if (event.code === 'Space' && !event.repeat) jumpRequested = true; keys.add(event.code); });

  // Loads the character GLB. height is the character's height in the game (m).
  // Uses animations whose names start with idle / walk / run / jump (Idle_preview, Walk and so on).
  async function loadAvatar(buffer, { height: wanted = 1.7 } = {}) {
    const version = ++loadVersion;
    const data = await new GLTFLoader().parseAsync(buffer, '');
    if (version !== loadVersion) return null;
    const incoming = data.scene, box = new THREE.Box3().setFromObject(incoming, true), height = box.max.y - box.min.y;
    if (!Number.isFinite(height) || height < 1e-5) throw new Error(t('status.noHeight'));
    const center = box.getCenter(new THREE.Vector3()), scale = wanted / height, holder = new THREE.Group();
    holder.scale.setScalar(scale);
    holder.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    holder.add(incoming);
    fill.install(incoming, wanted);
    incoming.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    mixer?.stopAllAction();
    if (model) avatar.remove(model);
    model = holder; avatar.add(model); proxy.visible = false; avatar.rotation.y = modelTurn = 0;
    mixer = new THREE.AnimationMixer(incoming); actions = {};
    const assigned = {};
    const bindClip = (state, clip) => {
      assigned[state] = data.animations.indexOf(clip);
      if (!clip) return;
      // Movement comes from the keys. If a clip carries the body forward, only that horizontal travel is removed (the bob stays).
      const inPlace = clip.clone();
      for (const track of inPlace.tracks) {
        if (!track.name.endsWith('.position') || track.getValueSize() !== 3) continue;
        const v = track.values, last = v.length - 3;
        if (Math.hypot(v[last] - v[0], v[last + 2] - v[2]) * scale < wanted * 0.12) continue;
        for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
      }
      const action = mixer.clipAction(inPlace);
      if (state === 'jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      actions[state] = action;
    };
    for (const [state, patterns] of Object.entries({ idle: [/^idle/i, /stand/i], walk: [/^walk/i, /^jog/i], run: [/^run/i, /^jog/i], jump: [/^jump/i, /jump/i] })) {
      const clip = patterns.map(p => data.animations.find(a => p.test(a.name))).find(Boolean) || namedMotion(data.animations, state);
      bindClip(state, clip);
    }
    const owner = mixer;
    api.avatarMotions = {
      names: data.animations.map(a => a.name), assigned,
      assign(state, index) {
        if (owner !== mixer || !Object.hasOwn(assigned, state) || !Number.isInteger(index) ||
            index < -1 || index >= data.animations.length) return;
        const next = mode || 'idle';
        const old = actions[state];
        if (old) {
          old.stop();
          mixer.uncacheClip(old.getClip());
          delete actions[state];
        }
        bindClip(state, data.animations[index]);
        mode = null;
        animate(next);
        return Object.keys(actions);
      }
    };
    const extras = data.parser.json.asset?.extras;                       // if the motion needs a licence notice, put it in recordings
    avatarCredit = extras?.motion_license ? [extras.motion_credit || extras.credit || 'Character motion', extras.motion_license].join(' · ') : '';
    mode = active = null; animate('idle');
    return Object.keys(actions);
  }
  const turnAvatar = () => { modelTurn += Math.PI; avatar.rotation.y = modelTurn; };

  // load and place the scene spec's extras.models (GLBs of landmarks and so on)
  async function loadModels(models = []) {
    const loaded = [];
    for (const item of models) {
      try {
        const data = await new GLTFLoader().loadAsync(new URL(item.url, document.baseURI).href);
        const object = data.scene, y = item.y ?? surface().heightAt(item.x, item.z);
        object.position.set(item.x, y, item.z); object.rotation.y = (item.rot || 0) * Math.PI / 180; object.scale.setScalar(item.scale || 1);
        object.name = item.name || 'Model'; object.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        world.city.add(object); loaded.push(object.name);
        const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());                 // placed models are solid too (approximated by a cylinder around the outline)
        surface().solids.circle(item.x, item.z, Math.max(0.2, Math.min(size.x, size.z) / 2), size.y, y);
      } catch (error) { onStatus('status.modelFailed', { url: item.url, message: error.message }); }
    }
    return loaded;
  }

  // Saves the current view as a photo (PNG), with the credits small at the bottom right.
  function takePhoto(credits = []) {
    frame(performance.now());
    const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
    const ctx = out.getContext('2d'); ctx.drawImage(canvas, 0, 0);
    const lines = [...credits, avatarCredit].filter(Boolean);
    if (lines.length) {
      const size = Math.max(11, Math.round(out.height / 68)), leading = size * 1.34;
      ctx.font = `${size}px system-ui, sans-serif`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const w = Math.min(out.width, Math.max(...lines.map(line=>ctx.measureText(line).width)) + size*1.4);
      const h = lines.length * leading + size*.6;
      ctx.fillStyle = 'rgba(0,0,0,0.57)';
      ctx.fillRect(out.width-w, out.height-h, w, h);
      ctx.fillStyle = '#fff';
      lines.forEach((line,i)=>ctx.fillText(line,out.width-size*.7,out.height-size*.38-(lines.length-1-i)*leading,Math.max(1,w-size*1.4)));
    }
    return new Promise(resolve => out.toBlob(resolve, 'image/png'));
  }

  async function exportGLB() { return restored(renderer, world.city, () => new GLTFExporter().parseAsync(world.city, { binary: true })); }   // (style/lighten.js)

  function startRecording(credits = []) {
    if (recording) return;
    if (!window.MediaRecorder) throw new Error(t('status.noRecorder'));
    const target = document.createElement('canvas'), scale = Math.min(1, 1280 / canvas.width);
    target.width = Math.round(canvas.width * scale); target.height = Math.round(canvas.height * scale);
    const context = target.getContext('2d', { alpha: false }), stream = target.captureStream(0), [track] = stream.getVideoTracks();
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 }), chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise(resolve => { recorder.onstop = () => { stream.getTracks().forEach(t => t.stop()); recording = null; resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'video/webm' }) : null); }; });
    recorder.start(1000);
    const timer = setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 180000);
    if (avatarCredit) credits = [...credits, avatarCredit];
    recording = { target, context, track, credits, last: -Infinity, stop: () => { clearTimeout(timer); if (recorder.state !== 'inactive') recorder.stop(); return done; }, done };
    return recording;
  }

  const puffs = createPuffs(); scene3.add(puffs, lantern);
  const sunPoint = new THREE.Vector3(); let blur = 0;
  // Reflection on water: the town is drawn once more (at half resolution) from a camera flipped in the water surface, and shown on the water material
  const mirror = { on: true, target: new THREE.WebGLRenderTarget(2, 2), camera: new THREE.PerspectiveCamera(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    clipOn: [], clipOff: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)],       // keep exactly one clipping plane at all times (adding and removing one each frame switches materials, which causes flicker and load)
    bias: new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), look: new THREE.Vector3(), up: new THREE.Vector3() };
  turnDepth(renderer, mirror.camera); mirror.clipOn.push(mirror.plane); renderer.clippingPlanes = mirror.clipOff;
  const pavementTarget = new THREE.WebGLRenderTarget(2,2, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType
  });
  // Keep the projection paired with its image. Never interpolate between
  // different cameras. A small walking step may share one wet-road pass.
  const wetView={position:new THREE.Vector3(),person:new THREE.Vector3(),q:new THREE.Quaternion(),u:null};
  function renderMirror(pavement=false) {
    const water = world.water, ground = world.ground;
    const u = pavement ? ground?.wetReflection : water?.userData.reflection;
    if (!u) return;
    const target=pavement ? pavementTarget : mirror.target;
    const level=pavement ? world.surface.heightAt(player.position.x,player.position.z) : water.userData.level;
    if(pavement){
      if(lightOn || !Number.isFinite(level) || camera.position.y-level>14){
        u.uReflStrength.value=lightOn && finishMode==='real' && camera.position.y-level<14 ? -1 : 0;return;}
      u.uWetLevel.value=level;
    }
    if (!mirror.on || camera.position.y < level + 0.3) { u.uReflStrength.value = 0; return; }
    const tw = Math.max(2, Math.round(canvas.width / 2)), th = Math.max(2, Math.round(canvas.height / 2));
    if (target.width !== tw || target.height !== th) target.setSize(tw, th);
    if(pavement){
      const reuse=wetView.u===u && u.uReflStrength.value>0 && finishMode==='real' &&
        filmClock==null && quality.level==='medium' && !recording &&
        previous-wetView.time<65 && previous>wetView.time &&
        wetView.width===tw && wetView.height===th && camera.fov===wetView.fov &&
        Math.abs(level-wetView.level)<.032 &&
        camera.position.distanceToSquared(wetView.position)<.036 &&
        player.position.distanceToSquared(wetView.person)<.032 &&
        Math.abs(camera.quaternion.dot(wetView.q))>.99994;
      wetView.u=null;
      if(reuse){ u.uWetLevel.value=wetView.level; return; }
      if(filmClock==null && quality.level==='medium' && !recording && finishMode==='real'){
        wetView.position.copy(camera.position); wetView.person.copy(player.position);
        wetView.q.copy(camera.quaternion);
        wetView.time=previous; wetView.level=level; wetView.u=u;
        wetView.width=tw; wetView.height=th; wetView.fov=camera.fov;
      }
    }
    const v = mirror.camera;
    camera.getWorldDirection(mirror.look).add(camera.position); mirror.look.y = 2 * level - mirror.look.y;
    v.position.set(camera.position.x, 2 * level - camera.position.y, camera.position.z);
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion); mirror.up.y *= -1;
    v.up.copy(mirror.up); v.lookAt(mirror.look);
    v.near = camera.near; v.far = camera.far; v.projectionMatrix.copy(camera.projectionMatrix); v.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert();
    u.uReflMatrix.value.copy(mirror.bias).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    mirror.plane.constant = -(level + 0.03);
    const auto = renderer.shadowMap.autoUpdate, hidden = pavement ? [water,ground,puffs].filter(Boolean) : [water,puffs,player,...(mount?[mount.group]:[])];
    // The distant ocean shares the water shader. It must not sample its
    // own reflection target during this pass.
    if(water?.userData.seaBeyond){
      const sea=world.environment.getObjectByProperty('uuid',water.userData.seaBeyond);
      if(sea)hidden.push(sea);
    }
    renderer.shadowMap.autoUpdate = false; renderer.clippingPlanes = mirror.clipOn;
    for (const o of hidden) o.userData.wasVisible = o.visible, o.visible = false;
    const parentTarget=renderer.getRenderTarget();
    try { renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene3, v); }
    finally {
      renderer.setRenderTarget(parentTarget);
      for(const o of hidden)o.visible=o.userData.wasVisible;
      renderer.clippingPlanes=mirror.clipOff; renderer.shadowMap.autoUpdate=auto;
    }
    u.uRefl.value = target.texture; u.uReflStrength.value = pavement && finishMode === 'real' ? 1 : world.look === 'night' ? 1.0 : 0.75;
  }
  // One planar pass, independent of pane count. Choose a front-facing
  // street elevation near the centre of the view. Distant glass uses the sky.
  const streetTarget=new THREE.WebGLRenderTarget(2,2);
  const paneCentre=new THREE.Vector3(), paneNormal=new THREE.Vector3(), toPane=new THREE.Vector3();
  const facadePlane=new THREE.Plane(), heldWall={plane:new THREE.Plane(),on:0,has:false,at:null};
  // Glazing quads are static in city coordinates. Reduce them to one record
  // per pane once, keeping the cache lifetime tied to the geometry.
  const paneCache = new WeakMap();
  function paneData(g){
    if(paneCache.has(g))return paneCache.get(g);
    const {position,normal}=g.attributes, data=new Float32Array(Math.floor(position.count/6)*7);
    for(let i=0,k=0;i+5<position.count;i+=6,k+=7){
      paneCentre.fromBufferAttribute(position,i);
      toPane.fromBufferAttribute(position,i+2);
      data[k+6]=Math.min(4,paneCentre.distanceTo(toPane));
      paneCentre.lerp(toPane,.5).toArray(data,k);
      paneNormal.fromBufferAttribute(normal,i).toArray(data,k+3);
    }
    paneCache.set(g,data);
    return data;
  }
  // Preserve the original UVs and pixel density. Crop both the frustum
  // (object culling) and the viewport (raster work), never the sample matrix.
  const cropMatrix=new THREE.Matrix4(),corner=new THREE.Vector4();
  const cornerIndices=[0,1,2,5], mainClip=new THREE.Matrix4();
  function cropGlazing(sheet,v,project,w,h){
    const plane=facadePlane,n=plane.normal;
    const shift=18/(9+Math.abs(plane.distanceToPoint(camera.position)));
    camera.updateMatrixWorld();
    mainClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const guard=steering()?1.16:1.012;
    let left=1,right=0,bottom=1,top=0;
    for(const mesh of sheet.meshes){
      if(!mesh.visible)continue;
      const g=mesh.geometry;
      if(Math.abs(plane.distanceToPoint(g.boundingSphere.center))>g.boundingSphere.radius+.51)continue;
      const data=paneData(g),pos=g.attributes.position;
      for(let k=0,i=0;k<data.length;k+=7,i+=6){
        // Match the shader's alignment and plane falloff, including panes
        // which cross the edge of the reflection band.
        const dot=Math.abs(n.x*data[k+3]+n.y*data[k+4]+n.z*data[k+5]);
        if(dot<.969)continue;
        let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
        let d0=Infinity,d1=-Infinity,behind=0,outside=15,unseen=15;
        for(const j of cornerIndices){
          paneCentre.fromBufferAttribute(pos,i+j);
          const d=plane.distanceToPoint(paneCentre);
          d0=Math.min(d0,d);d1=Math.max(d1,d);
          // The virtual camera can see panes that never contribute a
          // fragment to the main view. Keep a guard for the next step.
          corner.set(paneCentre.x,paneCentre.y,paneCentre.z,1).applyMatrix4(mainClip);
          const edge=corner.w*guard;
          unseen&=(corner.x< -edge?1:0)|(corner.x>edge?2:0)|
                  (corner.y< -edge?4:0)|(corner.y>edge?8:0);
          paneCentre.addScaledVector(n,-d*shift);
          corner.set(paneCentre.x,paneCentre.y,paneCentre.z,1).applyMatrix4(project);
          outside &= (corner.x<0?1:0)|(corner.x>corner.w?2:0)|
                     (corner.y<0?4:0)|(corner.y>corner.w?8:0);
          if(corner.w<=.001){behind++;continue;}
          const x=corner.x/corner.w,y=corner.y/corner.w;
          x0=Math.min(x0,x);x1=Math.max(x1,x);
          y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        if(unseen||outside||d0>.51||d1<-.51||behind===4)continue;
        // A panel spanning the camera plane needs homogeneous clipping.
        // Keep the full projection in this rare close-up case.
        if(behind){left=bottom=0;right=top=1;break;}
        if(x1<=0||y1<=0||x0>=1||y0>=1)continue;
        left=Math.min(left,x0);right=Math.max(right,x1);
        bottom=Math.min(bottom,y0);top=Math.max(top,y1);
      }
    }
    if(left>=right||bottom>=top)return false;
    // Guard pixels for bilinear filtering and the slight bend in shop glass.
    const pad=steering()?34:4;
    const x=Math.max(0,Math.floor(left*w)-pad), y=Math.max(0,Math.floor(bottom*h)-pad);
    const width=Math.min(w,Math.ceil(right*w)+pad)-x;
    const height=Math.min(h,Math.ceil(top*h)+pad)-y;
    // Peripheral glass borrows this pass but must never sample pixels
    // left in the target from an earlier view.
    sheet.uniforms.uStreetBounds.value.set((x+1.5)/w,(y+1.5)/h,(x+width-1.5)/w,(y+height-1.5)/h);
    streetTarget.viewport.set(x,y,width,height);
    streetTarget.scissor.copy(streetTarget.viewport);
    streetTarget.scissorTest=true;
    cropMatrix.set(w/width,0,0,(w-2*x-width)/width,
                   0,h/height,0,(h-2*y-height)/height,
                   0,0,1,0, 0,0,0,1);
    v.projectionMatrix.premultiply(cropMatrix);
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    return true;
  }
  // The reflected texture is projected in world coordinates. During a small
  // walking step the previous projection can be reused for up to two intervening
  // frames. The main camera, character, shadows and glazing are always live.
  const lastGlass={uniforms:null,reused:0,position:new THREE.Vector3(),eye:new THREE.Vector3(),
    rotation:new THREE.Quaternion(),time:-Infinity,projection:new THREE.Matrix4()};
  // At walking speed a light-budget frame may sample the preceding
  // shadow transform. Never reuse after turning, jumping or changing maps.
  const shadowSample={eye:new THREE.Vector3(),foot:new THREE.Vector3(),
    rotation:new THREE.Quaternion(),sun:null,paused:false};
  function prepareShadow(){
    const sun=world.sun,shadow=sun.shadow;
    const sample=shadowSample;
    const enabled=lightOn && following && !qualityLock && !recording && filmClock==null &&
      shadow.autoUpdate && !shadow.needsUpdate && shadow.map && grounded;
    if(enabled && sun===sample.sun && model===sample.model &&
        previous-sample.time>0 && previous-sample.time<58 && sample.size===shadow.mapSize.x &&
        sample.eye.distanceToSquared(camera.position)<.075 &&
        sample.foot.distanceToSquared(player.position)<.058 &&
        Math.abs(sample.rotation.dot(camera.quaternion))>.9997){
      shadow.autoUpdate=false;
      sample.paused=true;
      sample.sun=null;
      return;
    }
    sample.sun=enabled?sun:null;
    if(enabled){
      sample.eye.copy(camera.position);sample.foot.copy(player.position);
      sample.rotation.copy(camera.quaternion);sample.size=shadow.mapSize.x;
      sample.time=previous; sample.model=model;
    }
  }
  // Keep reflection cameras, export and shadow casters independent.
  scene3.onBeforeRender=(_renderer,_scene,view)=>{
    if(world)fill.contact(world,player,model,finishMode==='real');
    if(view===camera && world){
      prepareShadow();
      world.visibility?.hide(view);
    }
    else if(view===mirror.camera)
      world?.visibility?.hide(view,mirror.plane);
  };
  scene3.onAfterRender=(_renderer,_scene,view)=>{
    if(view===camera && shadowSample.paused){
      world.sun.shadow.autoUpdate=true;
      shadowSample.paused=false;
    }
    if(view===camera || view===mirror.camera)world?.visibility?.restore();
  };
  function reflectStreet(){
    const sheet=world.glazing;
    if(!sheet)return;
    const u=sheet.uniforms;
    u.uStreetOn.value=0;
    if(!qualityLock||lightOn||!mirror.on){heldWall.has=false;return;}
    const look=camera.getWorldDirection(mirror.look);
    let best=.035;
    for(const mesh of sheet.meshes){
      if(!mesh.visible) continue;
      const g=mesh.geometry;
      if(!g.boundingSphere)g.computeBoundingSphere();
      if(g.boundingSphere.distanceToPoint(camera.position)>23)continue;
      if(g.boundingBox && g.boundingBox.distanceToPoint(camera.position)>23)continue;
      const panes=paneData(g);
      for(let i=0;i<panes.length;i+=7){
        paneCentre.fromArray(panes,i);
        toPane.subVectors(camera.position,paneCentre);
        const d2=toPane.lengthSq();
        if(d2>529||d2<.36)continue;
        const distance=Math.sqrt(d2), extent=panes[i+6];
        toPane.divideScalar(distance);
        paneNormal.fromArray(panes,i+3);
        const face=toPane.dot(paneNormal), aim=-look.dot(toPane);
        if(aim<.75||face<.35)continue;
        const previous=u.uStreetPlane.value;
        const stable=Math.abs(previous.x*paneCentre.x+previous.y*paneCentre.y+previous.z*paneCentre.z+previous.w)<.1;
        const score=face*(aim-.75)*extent/distance*(stable?1.4:1);
        if(score>best){best=score;facadePlane.setFromNormalAndCoplanarPoint(paneNormal,paneCentre);}
      }
    }
    const strength=holdWall(heldWall,best===.035?null:facadePlane,camera.position,previous);
    if(!strength)return;
    facadePlane.copy(heldWall.plane);
    const n=facadePlane.normal,v=mirror.camera;
    const w=Math.min(1024,Math.ceil(canvas.width/2)),h=Math.ceil(w/camera.aspect);
    const plane=u.uStreetPlane.value;
    const elapsed=previous-lastGlass.time;
    const canReuse=lastGlass.uniforms===u && !recording && grounded &&
      elapsed>0 && elapsed<=85 && lastGlass.reused<2 && player.position.distanceToSquared(lastGlass.position)<.1024 &&
      camera.position.distanceToSquared(lastGlass.eye)<.1024 &&
      Math.abs(camera.quaternion.dot(lastGlass.rotation))>.99997 &&
      Math.abs(camera.projectionMatrix.elements[0]-lastGlass.projection.elements[0])<.009 &&
      Math.abs(camera.projectionMatrix.elements[5]-lastGlass.projection.elements[5])<.009 &&
      streetTarget.width===w && streetTarget.height===h &&
      Math.abs(plane.w-facadePlane.constant)<.003 && n.dot(plane)>.999999 &&
      Math.abs(facadePlane.distanceToPoint(camera.position))>3 &&
      (stick.x||stick.y||Array.from(keys).some(code=>MOVE_KEYS[code]));
    if(canReuse){lastGlass.reused++;u.uStreetOn.value=strength;return;}
    lastGlass.uniforms=null;lastGlass.reused=0;
    if(streetTarget.width!==w||streetTarget.height!==h)streetTarget.setSize(w,h);
    v.position.copy(camera.position).addScaledVector(n,-2*facadePlane.distanceToPoint(camera.position));
    v.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(n);
    v.lookAt(look.reflect(n).add(v.position));
    v.near=camera.near;v.far=camera.far;
    v.projectionMatrix.copy(camera.projectionMatrix);
    v.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    v.updateMatrixWorld();
    u.uStreetProject.value.copy(mirror.bias).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    if(!cropGlazing(sheet,v,u.uStreetProject.value,w,h))return;
    u.uStreetPlane.value.set(n.x,n.y,n.z,facadePlane.constant);
    const prev=renderer.getRenderTarget(),clip=renderer.clippingPlanes,auto=renderer.shadowMap.autoUpdate;
    const hidden=sheet.meshes.filter(m=>m.visible);
    try{
      for(const m of hidden)m.visible=false;
      mirror.plane.copy(facadePlane);mirror.plane.constant-=.14;
      renderer.clippingPlanes=mirror.clipOn;renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(streetTarget);renderer.clear();renderer.render(scene3,v);
      u.uStreet.value=streetTarget.texture;u.uStreetOn.value=strength;
      lastGlass.uniforms=u;lastGlass.time=previous;
      lastGlass.position.copy(player.position);lastGlass.eye.copy(camera.position);
      lastGlass.rotation.copy(camera.quaternion);lastGlass.projection.copy(camera.projectionMatrix);
    }finally{
      for(const m of hidden)m.visible=true;
      mirror.plane.normal.set(0,1,0);renderer.setRenderTarget(prev);
      renderer.clippingPlanes=clip;renderer.shadowMap.autoUpdate=auto;
    }
  }

  let wasGrounded = true, puffTimer = 0;
  let previous = performance.now();
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), direction = new THREE.Vector3(), shift = new THREE.Vector3();
  let lastBegan = previous;
  function frame(now) {
    const began = performance.now();
    const dt = Math.min(Math.max((now - previous) / 1000, 0), 0.05);
    previous = now;
    if (world) {
      world.walkSurface?.prepare(player.position);
      let mx = 0, mz = 0;
      if (dipperWorld !== world) { if (dipper.on) dipper.carry(world.boardwalk?.boardwalk, dipperGroup()); else if (dipperWorld?.boardwalk && world.boardwalk) world.boardwalk.boardwalk.clock = dipperWorld.boardwalk.boardwalk.clock; dipperWorld = world; if (dipper.on) player.visible = false; }
      if (!dipper.on) for (const code of keys) if (MOVE_KEYS[code]) { mx += MOVE_KEYS[code][0]; mz += MOVE_KEYS[code][1]; }
      if (dipper.on) jumpRequested = false; else { mx += stick.x; mz += stick.y; }
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.92, moving = Boolean(mx || mz);
      if (spawn && flying()) {
        jumpRequested = false; const air = airOf(world), p = player.position, up = keys.has('Space') || keys.has('KeyE'), down = keys.has('KeyQ'); let lift = (up ? 1 : 0) - (down ? 1 : 0), out = 1, r = null; if (!up) flight.let = true;
        if (flight.to && up && flight.let) { flight.to = flight.then = null; onRide('riding', kind); }                                   // (up again: it does not come down after all)
        if (flight.landed && (lift > 0 || Math.abs(mz) > 0.3)) { flight.landed = false; flight.rise = 0.9; }
        if (flight.to) { r = stepLanding(ride, flight.to, dt, p, air); out = p.y - flight.to[1] < 7 ? 1 : 0; }
        else if (!flight.landed) { if ((flight.rise -= dt) > 0) lift = Math.max(lift, down ? -1 : 0.5); r = stepFlight(ride, { throttle: Math.abs(mz) < 0.3 ? 0 : Math.max(-1, Math.min(1, mz)), steer: Math.max(-1, Math.min(1, mx)), lift, boost: run, limit: slowTo }, dt, p, air); out = 0; }
        if (r) { p.set(r.x, r.y, r.z); flight.below = r.floor; } heading = ride.heading; flight.high = Math.max(0, p.y - flight.below); ride.roll = 0;
        const on = flight.high < 9 ? footing(p.x, p.z, heading) : null; if (flight.landed || r?.done) { ride.pitch = on.pitch; ride.roll = on.roll; }
        mount.group.position.copy(p); mount.group.rotation.set(ride.pitch, heading, ride.lean + ride.roll); mount.update(ride.v * dt, ride.steer, dt, true, { high: flight.high, down: out, climb: ride.climb, v: ride.v, push: ride.push, slope: on && [on.pitch, on.roll] });
        if (r?.struck) puffs.userData.emit('dust', p.x + Math.sin(heading) * 2.7, p.y + 0.6, p.z + Math.cos(heading) * 2.7, 12, [0, 0], 1.3);
        if (flight.high < 2.4 && dt > 0 && !flight.landed && (puffTimer -= dt) <= 0) { puffTimer = 0.09; const a = Math.random() * 6.28, c = Math.cos(a), d = Math.sin(a); puffs.userData.emit('dust', p.x + c * 1.8, flight.below + 0.1, p.z + d * 1.8, 1, [-c * 5, -d * 5], 0.8); }      // (what its fans blow up)
        if (r?.done) { const then = flight.then; Object.assign(flight, { to: null, then: null, landed: true }); puffs.userData.emit('dust', p.x, p.y, p.z, 16, [0, 0], 1.8); (then || dismount)(); }
        wasGrounded = grounded = true; animate('idle');
      } else if (spawn && riding) {
        const how = RIDES[kind]; if (jumpRequested && how.jump && grounded && !alight) { velocity = how.jump; grounded = false; } jumpRequested = false;
        if (alight && grounded && Math.abs(ride.v) < 0.6) dismount();
        else {
          const from = { x: player.position.x, z: player.position.z };
          const to = stepRide(ride, { throttle: alight || Math.abs(mz) < 0.3 ? 0 : Math.sign(mz), steer: Math.max(-1, Math.min(1, mx)), boost: run, stop: alight || (!how.jump && keys.has('Space')), limit: slowTo }, dt, from, rideFree, how);
          player.position.x = to.x; player.position.z = to.z; heading = ride.heading;
          const on = footing(to.x, to.z, heading), y = player.position.y;
          if (!grounded) { velocity -= 14 * dt; player.position.y += velocity * dt; if (player.position.y <= on.y) { grounded = true; velocity = 0; puffs.userData.emit('road', to.x, on.y, to.z, 10, [0, 0], 1.3); } }
          if (grounded) player.position.y += (on.y - y) * Math.min(1, dt * 18); wasGrounded = grounded;
          ride.pitch = (ride.pitch || 0) + ((grounded ? on.pitch : -velocity * 0.035) - (ride.pitch || 0)) * Math.min(1, dt * (grounded ? 12 : 6)); ride.roll = (ride.roll || 0) + (on.roll - (ride.roll || 0)) * Math.min(1, dt * 10);
          mount.group.position.copy(player.position); mount.group.rotation.set(ride.pitch, heading, ride.lean + ride.roll); mount.update(ride.v * dt, ride.steer, dt, !grounded);
          if (to.struck) puffs.userData.emit('dust', to.x + Math.sin(heading), player.position.y + 0.4, to.z + Math.cos(heading), 10, [0, 0], 1.2);
          animate('idle');
        }
      } else if (spawn) {
        if (jumpRequested && grounded) { velocity = 6.2; grounded = false; }
        jumpRequested = false;
        if (moving) {
          camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
          right.set(-forward.z, 0, forward.x);
          direction.copy(forward).multiplyScalar(mz).addScaledVector(right, mx).normalize();
          heading = Math.atan2(direction.x, direction.z); if (!following) player.rotation.y = heading;
          const distance = (run ? 10 : 4.6) * dt, { x, y, z } = player.position;
          if (free(x + direction.x * distance, z, y)) player.position.x += direction.x * distance;
          if (free(player.position.x, z + direction.z * distance, y)) player.position.z += direction.z * distance;
          // trying to move but not moving at all means stuck: put the player at a nearby place with room
          if (player.position.x === x && player.position.z === z) { if ((stuckTime += dt) > 0.5 && !surface().roomy(x, z, policy)) { const out = surface().nearestFree(x, z, policy); if (out) { player.position.set(out[0], surface().groundAt(out[0], out[1], null), out[1]); } stuckTime = 0; } } else stuckTime = 0;
        }
        const groundY = surface().groundAt(player.position.x, player.position.z, player.position.y);
        if (!grounded) { velocity -= 16 * dt; player.position.y += velocity * dt; if (player.position.y <= groundY) { grounded = true; velocity = 0; } }
        if (grounded) player.position.y += (groundY - player.position.y) * Math.min(1, dt * 18);
        // Underfoot effects: running kicks up particles that suit the ground, landing scatters them in a ring
        const underfoot = () => { const v = surface().classAt(player.position.x, player.position.z), w = world.preset.conditions?.weather; return w === 'snow' ? 'snow' : w === 'rain' ? 'splash' : (v === C.GRASS || v === C.WOOD || v === C.PLAY || v === C.FARM) ? 'grass' : (v === C.LOT || v === C.SAND || v === C.FOOTPATH || v === C.CEMETERY) ? 'dust' : 'road'; };
        if (grounded && !wasGrounded) puffs.userData.emit(underfoot(), player.position.x, player.position.y, player.position.z, 14, [0, 0], 1.5);
        if (grounded && moving && run && (puffTimer -= dt) <= 0) { puffTimer = 0.07; puffs.userData.emit(underfoot(), player.position.x, player.position.y, player.position.z, 2, [direction.x * 10, direction.z * 10]); }
        wasGrounded = grounded;
        animate(!grounded ? 'jump' : moving ? (run ? 'run' : 'walk') : 'idle');
      }
      if (mount && !riding && mount.group.position.y > -400) mount.update(0, 0, dt);
      seat += ((riding ? 1 : 0) - seat) * (1 - Math.exp(-dt * 12)); if (seat < 0.002) seat = 0;
      if (!model && dt > 0) { const went = Math.hypot(player.position.x - was.x, player.position.z - was.z) / dt; walker.update(dt, went < 25 ? went : 0, !grounded, seat, ride.steer, Object.assign(pose, SEATS[kind], { x: mount?.seatX || 0, y: SEATS[kind].y + (mount?.lift || 0), chest: SEATS[kind].chest - (mount?.rock || 0) * 0.7 })); } was.copy(player.position);
      avatar.position.y = model && riding ? { motorcycle: 0, car: -0.35, horse: 0.62, spacecar: -0.3 }[kind] : 0;                                // (a character of one's own has no sitting pose: it stands in the car and on the horse)
      mixer?.update(dt);
      Object.assign(me, player.position, { heading, lamps: riding && !code && kind !== 'horse' && !(flying() && flight.high > 7), aloft: flying() && flight.high > 3, ground: flying() ? player.position.y - flight.high : undefined, pitch: flying() ? 0 : ride.pitch || 0, v: riding ? ride.v : 0, half: riding ? { motorcycle: 0.4, car: 0.85, horse: 0.4, spacecar: 1.5 }[kind] : 0.3, long: riding ? { motorcycle: 1, car: 1.9, horse: 1.3, spacecar: 2.8 }[kind] : 0.3 }); life.update(dt, me, camera);
      if (sound.on) { if (crackle.of !== world) { crackle.of = world; crackle.arc = world.incident ? world.environment.getObjectByName('Incident')?.userData.arc : null; }          // what there is to hear of all that (soundscape.js)
        sound.update(dt, Object.assign(heard, { coaster: dipper.on ? dipper.now : null, trains: trainsNear(), world, me, camera, cars: life.sim.cars, people: life.sim.people, standing: life.folk?.standing || [], barks: life.sim.barks.heard, now: life.sim.clock, sexOf, ride: riding ? kind : null, push: ride.push || 0, climb: ride.climb || 0, above: flying() ? flight.high : 0, grounded, wind: wind.value, time: lifeTime.value, arc: crackle.arc?.level || 0, plane: api.planeHeard?.() || null })); }
      pipeline.movers = whoMoves(avatar, me, life.sim.cars, life.sim.people, KINDS);
      puffs.userData.update(dt);
      if (following && spawn && !dipper.on) {
        const r = rig.update({ x: player.position.x, y: player.position.y, z: player.position.z, heading }, dt, { grounded });
        if (flying()) { r.cameraDelta.y += player.position.y - rig.state.cameraY; rig.state.cameraY = player.position.y; }                 // (the eye keeps to a craft that climbs, and does not trail below it)
        shift.set(r.cameraDelta.x, r.cameraDelta.y, r.cameraDelta.z); { const by = ((flying() ? 1.5 : AIM) - aim) * (1 - Math.exp(-dt * 3)); aim += by; shift.y += by; }
        controls.target.add(shift); camera.position.add(shift);
        player.rotation.y = r.heading; avatar.rotation.set(r.pitch, modelTurn, r.roll, 'YXZ');
        if (riding) {                                                                                // the character sits as the machine leans, and the view swings round behind it
          player.rotation.y = heading; avatar.rotation.set(ride.pitch || 0, modelTurn, ride.lean + (ride.roll || 0), 'YXZ');
          if (!flying() && (dragged -= dt) <= 0 && ride.v > 0.8) { shift.copy(camera.position).sub(controls.target); const now3 = Math.atan2(shift.x, shift.z); let d = heading + Math.PI - now3; d = Math.atan2(Math.sin(d), Math.cos(d));
            shift.applyAxisAngle(camera.up, d * (1 - Math.exp(-dt * Math.min(3.2, ride.v * 0.5)))); camera.position.copy(controls.target).add(shift); }
        }
        // behind the space car and a little over it, so that one sees where it goes; when one has just stepped in or out the eye finds its place by itself
        if (flying()) dragged -= dt; if (dragged > 0 && dragged < Infinity && flight.view < 0) flight.view = 0;
        if (((flight.view -= dt) > 0 && dragged < 0.5) || (flying() && dragged <= 0 && (ride.v > 0.8 || flight.to))) {
          shift.copy(camera.position).sub(controls.target); const far = shift.length(), was = Math.atan2(shift.x, shift.z), tilt = Math.asin(Math.max(-1, Math.min(1, shift.y / (far || 1)))), aside = Math.atan2(Math.sin(heading + Math.PI - was), Math.cos(heading + Math.PI - was)), k = 1 - Math.exp(-dt * (flight.view > 0 ? 3 : Math.min(2.6, 0.6 + ride.v * 0.2)));
          const to = flying() ? 0.2 + Math.max(-0.22, Math.min(0.3, -(ride.climb || 0) * 0.022)) + (flight.to ? 0.12 : 0) : future ? -0.09 : 0.35, a = was + (flying() ? aside * k : 0), t = tilt + (to - tilt) * k; camera.position.set(controls.target.x + Math.sin(a) * Math.cos(t) * far, controls.target.y + Math.sin(t) * far, controls.target.z + Math.cos(a) * Math.cos(t) * far);
        }
        const fov = baseFov + (r.fov - rig.config.baseFov) + (riding ? Math.abs(ride.v) * (flying() ? 0.3 : 0.4) : 0);
        if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
        // if a building comes between the camera and the character, bring the camera in front of it (and back out once clear)
        shift.copy(camera.position).sub(controls.target);
        const now3 = shift.length(), flat = Math.hypot(shift.x, shift.z);
        if (lastDistance < 0 || Math.abs(now3 - lastDistance) > 0.02) wantDistance = now3;       // the user zoomed
        if (flat > 0.5 && shift.y / now3 < 0.75) {                                                // do not pull in when looking down from almost straight above
          const open = flying() ? airOf(world).sight(controls.target.toArray(), [controls.target.x + shift.x / now3 * (wantDistance + 0.6), controls.target.y + shift.y / now3 * (wantDistance + 0.6), controls.target.z + shift.z / now3 * (wantDistance + 0.6)]) * flat / now3 : clearRun(controls.target.x, controls.target.z, shift.x / flat, shift.z / flat, wantDistance * flat / now3 + 0.5);
          const allowed = Math.max(flying() ? 4.2 : 1.6, (open - 0.4) * now3 / flat), next = Math.min(wantDistance, allowed);
          const eased = next < now3 ? next : now3 + (next - now3) * Math.min(1, dt * 4);
          camera.position.copy(controls.target).addScaledVector(shift, eased / now3);
          lastDistance = eased;
        } else lastDistance = now3;
      }
      if (riding && !following && spawn) { player.rotation.y = heading; avatar.rotation.set(ride.pitch || 0, modelTurn, ride.lean + (ride.roll || 0), 'YXZ'); } else if (!following) avatar.rotation.set(0, modelTurn, 0, 'YXZ');   // seen from the overview too, the rider sits as the machine stands
      if (dipper.on) { world.boardwalk.update(dt); const now = dipper.update(dt); if (now) { controls.target.copy(camera.getWorldDirection(direction)).multiplyScalar(camera.userData.reach).add(camera.position); const wide = (dipper.outside ? 50 : 64 + now.v * 0.75) * (camera.aspect < 1 ? 1.22 : 1); if (Math.abs(camera.fov - wide) > 0.05) { camera.fov += (wide - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } } }
      world.update(dt, dipper.on ? controls.target : following ? player.position : controls.target, camera.position);
      world.foliage?.bake(renderer);                                             // the far pictures of the trees, a kind a frame (style/foliage.js)
      if (finishMode !== 'plain') stabiliseSunShadow(world.sun);
      advanceWind(dt); skyDome?.update(camera); if (future) { advanceFuture(dt); world.future?.userData.update(camera.position, flying() ? player.position : null); }
    }
    if (!dipper.on) controls.update();
    if (world && !dipper.on) {                                                              // Keep the camera above the ground and the water (when following and when orbiting). Also lift it by what the near clipping plane needs
      const s = surface(), reach = camera.near * 1.3 + 0.6; let floor = -Infinity;
      for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = camera.position.x + ox * reach, z = camera.position.z + oz * reach; floor = Math.max(floor, s.wet.at(x, z) ? s.originalAt(x, z) : s.heightAt(x, z)); }
      floor += 0.45 + camera.near * 0.75;
      if (camera.position.y < floor) camera.position.y = floor;
    }
    { const d = camera.position.distanceTo(controls.target), near = Math.min(12, Math.max(0.2, d * 0.03)); if (Math.abs(camera.near - near) > near * 0.05) { camera.near = near; camera.updateProjectionMatrix(); } }   // seen from far away, raise the near plane to stop overlapping faces flickering
    if (code) {
      const on = mount?.group || player, a = on.rotation.y; clock += dt; if ((laneTimer -= dt) <= 0) { laneTimer = 0.4; lane = streetAt(world?.scene.roads || [], player.position.x, player.position.z, lane || grain || undefined); }
      pipeline.setCode(player.position, clock, grain, lane);
      headlight.position.set(on.position.x + Math.sin(a) * 0.75, on.position.y + 0.95, on.position.z + Math.cos(a) * 0.75); headlight.target.position.set(on.position.x + Math.sin(a) * 9, on.position.y - 0.2, on.position.z + Math.cos(a) * 9); headlight.target.updateMatrixWorld(); headlight.intensity = kind === 'horse' ? 34 : riding ? 90 : 26;
    }
    // the planes in the sky: placed for this picture, and the eye turned up to one that is watched. For this picture only: afterwards the camera is where it was
    const eyeBack = world && spawn ? sky?.({ dt, camera, world, me, moving: steering(), aboard: dipper.on, above: riding ? { motorcycle: 1.9, car: 1.95, horse: 3, spacecar: 1.9 }[kind] : 1.72, tall: canvas.height }) : null;
    lantern.position.set(player.position.x, player.position.y + 2.3, player.position.z);
    if (world) {
      // Background blur: focus at the distance of the character (or of the orbit target in the overview)
      const reach = camera.position.distanceTo(controls.target);
      pipeline.setFocus(blur > 0 ? { distance: reach, range: reach * 0.7 + 1.5, strength: blur * 16 } : null);
      // Light shafts: when the sun is low and in or near the frame
      const dir = world.sunDirection, low = Math.min(1, Math.max(0, (0.55 - dir.y) / 0.35)), c = world.preset.conditions || {};
      sunPoint.copy(camera.position).addScaledVector(dir, 2000).project(camera);
      const ahead = camera.getWorldDirection(direction).dot(dir) > 0 && Math.abs(sunPoint.x) < 1.6 && Math.abs(sunPoint.y) < 1.6;
      pipeline.setShafts(sunPoint.x * 0.5 + 0.5, sunPoint.y * 0.5 + 0.5, ahead && world.look === 'sunny' && c.weather !== 'cloudy' ? low * 0.85 * Math.min(1, (1.6 - Math.max(Math.abs(sunPoint.x), Math.abs(sunPoint.y))) / 0.5) : 0, world.sun.color);
    }
    if (world) { reflectStreet(); renderMirror(); if(world.ground?.wetReflection) renderMirror(true); }
    pipeline.render(scene3, camera, now); eyeBack?.();
    // Sample live frames only. Ignore scene warmup, tab switches, fixed-step
    // capture and recording. The player can still lock full quality explicitly.
    if (world && filmClock == null && auto.on && !recording && !auto.done &&
        !globalThis.hakoniwaNoAutoLight && !chores.length && document.visibilityState === 'visible') {
      const fps = auto.last ? auto.pace.add(now - auto.last) : 0;
      auto.last = now;
      if (fps) {
        const next = nextLevel(quality.level, fps);
        if (next !== quality.level) { api.setQuality(next); onQuality(next, Math.round(fps)); }
        else if (quality.level === 'low' && fps < 20) { auto.done = true; setFinish('plain'); onQuality('plain', Math.round(fps)); }
      }
    } else auto.last = now;
    if (recording && now - recording.last >= 32) {
      const { target, context, track, credits } = recording;
      context.drawImage(canvas, 0, 0, target.width, target.height);
      if (credits.length) {
        context.font = '13px system-ui'; context.fillStyle = 'rgba(255,255,255,0.9)';
        context.fillRect(0, target.height - credits.length * 19 - 7, target.width, credits.length * 19 + 7);
        context.fillStyle = '#172d33';
        credits.forEach((c, i) => context.fillText(c, 8, target.height - (credits.length - i - 1) * 19 - 8, target.width - 16));
      }
      track.requestFrame(); recording.last = now;
    }
    if (chores.length) work(performance.now() + (hurry ? 10 : Math.min(6, Math.max(4, 12 - (performance.now() - began)))));   // a fixed few milliseconds: a share of the frame grew with a slow frame and made the next one slower still
  }
  renderer.setAnimationLoop(frame);
  // Advance exactly `ms` and draw one frame, with the normal loop stopped. For filming frame by frame (smooth video however slow the machine is).
  let filmClock = null;
  function stepFrame(ms = 1000 / 30) { if (filmClock == null) { renderer.setAnimationLoop(null); filmClock = previous; } filmClock += ms; frame(filmClock); }

  const auto = { on: true, done: false, last: 0, pace: createPace() };
  // goTo(x, z): put the character down at a place in the town (east x, south z, as the bottom bar shows them). up: start from that height, so that one lands
  // on a deck or a platform there instead of on the ground beneath it.
  function goTo(x, z, up = null) { if (!world || !Number.isFinite(x) || !Number.isFinite(z)) return false; const half = world.scene.size / 2 - 1; x = Math.max(-half, Math.min(half, x)); z = Math.max(-half, Math.min(half, z));
    if (flying()) { Object.assign(flight, { to: null, then: null, landed: false }); player.position.set(x, airOf(world).top(x, z, 5) + 8, z); ride.v = ride.climb = 0; setCamera('follow'); return true; }          // (it stays in the air)
    let at = [x, z]; if (!surface().canWalk(x, z, surface().groundAt(x, z, up), policy)) { const out = surface().nearestFree(x, z, policy); if (out) at = out; }
    player.position.set(at[0], surface().groundAt(at[0], at[1], up), at[1]); velocity = 0; grounded = true; setCamera('follow'); return true; }
  // face(dx, dz): turn the character to look that way (dx to the east, dz to the south). The camera is left where it is, unless view is set: then it
  // is brought round behind the character, as far back as it was and no further than there is room, so that one sees what the character is turned to.
  function face(dx, dz, view = false) { if (!Number.isFinite(dx) || !Number.isFinite(dz) || !(dx || dz)) return false; heading = Math.atan2(dx, dz); player.rotation.y = heading;
    if (view && following && world) { const sin = Math.sin(heading), cos = Math.cos(heading), was = Math.hypot(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const back = Math.min(Math.max(was, 2.5), Math.max(2.5, clearRun(player.position.x, player.position.z, -sin, -cos, 14) - 0.6));
      camera.position.set(controls.target.x - sin * back, controls.target.y + eyeAt(back), controls.target.z - cos * back); wantDistance = camera.position.distanceTo(controls.target); lastDistance = -1; controls.update(); }
    rig.reset({ x: player.position.x, y: player.position.y, z: player.position.z, heading }); return true; }
  const api = { sound, renderer, camera, controls, pipeline, player, canvas, setWorld, goTo, face, background, ready, scene: scene3, planeHeard: null,
    /** sky({ dt, camera, world, me, moving, aboard, above, tall }): called before each picture, when the camera is where it will be. It may move it, and returns what puts it back. */
    set sky(f) { sky = f; }, set hurry(on) { hurry = on; },
    /** The way one is going, as [x, z] in metres a second. */
    get going() { return dipper.on ? [0, 0] : riding ? [Math.sin(ride.heading) * ride.v, Math.cos(ride.heading) * ride.v] : steering() && spawn ? [Math.sin(heading) * 4.6, Math.cos(heading) * 4.6] : [0, 0]; },
    /** What one rides. kind: 'motorcycle', 'car', 'horse' or, in the futuristic streets, 'spacecar'. toggle(): get on or off (F); choose(kind): straight into that saddle. onRide is told what happened, 'riding', 'walking',
     *  'near' (it was brought), 'tight' (there is no room for it here), 'landing' (it comes down) or 'nowhere' (it finds no place to), and the kind. */
    ride: { get on() { return riding; }, get kind() { return kind; }, kinds: OWN, /** whether it is in the air, and how high over what lies below it */ get flying() { return flying() && !flight.landed; }, get high() { return flying() ? flight.high : 0; }, get speed() { return ride.v; }, /** no faster than this under power, for a stretch that is not built yet */ set limit(v) { slowTo = v; }, get bike() { return mount?.group || null; }, toggle: toggleRide, choose: chooseRide, set onRide(f) { onRide = f; } },
    /** The roller coaster on Santa Cruz's Boardwalk. here: whether this town has it; far: metres to its gate; on: whether one is aboard. onChange is told 'aboard' or 'left'. */
    coaster: { get here() { return Boolean(world?.boardwalk); }, get on() { return dipper.on; }, get outside() { return dipper.outside; }, get now() { return dipper.now; }, get gate() { return world?.boardwalk?.gate || null; }, near: DIPPER_NEAR, get far() { const g = world?.boardwalk?.gate; return g ? Math.hypot(g[0] - player.position.x, g[1] - player.position.z) : Infinity; },
      board: boardDipper, leave() { dipper.leave(); }, view: next => dipper.view(next), set onChange(f) { onDipper = f; } },
    /** The people and cars about: share is how much of the usual number there is, 0 for none. */
    people: { stats: peopleStats, get folk() { return life.folk; }, get player() { return walker; }, get drawing() { return { ...renderer.info.memory, ...renderer.info.render }; } },
    life: { get sim() { return life.sim; }, get cars() { return life.sim.cars; }, get fleet() { return life.fleet; }, get kerb() { return life.kerb; }, get people() { return life.sim.people; }, get lanes() { return life.sim.lanes; }, get walks() { return life.sim.walks; }, get share() { return life.sim.share; }, set share(v) { life.sim.share = v; }, group: life.group, animals: life.animals },
    /** Where the thumb is on the stick, and a button held: 'Space' jumps, or stops the motorcycle. */
    setStick(x, y) { stick.x = x; stick.y = y; },
    press(code, down) { if (!down) return void keys.delete(code); if (code === 'Space') jumpRequested = true; keys.add(code); },
    /** Draws at one of LEVELS (style/quality.js) from the next frame on. Nothing is built again. */
    setQuality(level) { setLevel(level); lightOn = quality.level === 'low'; qualityLock = !auto.on && quality.level === 'ultra'; auto.pace.reset(); auto.last = 0;
      mirror.on = quality.mirror && reflections; renderer.setPixelRatio(sharpness()); applyFinish(); resize(); world?.setQuality?.(); life.setQuality?.(); },
    /** Whether it steps down a level by itself when frames come slowly. */
    setAuto(on) { auto.on = !!on; auto.done = false; api.setQuality(quality.level); },
    /** Metres to which trees and plants are drawn; null: as the level has it. */
    setVegetation(metres) { setVegetation(metres); },
    get quality() { return quality; }, setCamera, resetPosition, loadAvatar, turnAvatar, exportGLB, takePhoto, loadModels, startRecording, setFinish, stepFrame, keys, setBackdrop(on) { backdropOn = on; world?.setBackdrop?.(on); }, setOutline(amount) { pipeline.setOutline(amount); }, setReflections(on) { reflections = on; mirror.on = on && quality.mirror; }, setBlur(amount) { blur = amount; }, setFov(deg) { baseFov = deg; if (!following) { camera.fov = deg; camera.updateProjectionMatrix(); } }, previewTime(hour) { if (!world) return; const T = world.previewTime(hour); renderer.toneMappingExposure = T.exposure; if (T.sky && !T.night && world.look !== 'night') skyDome?.follow?.(world.sunDirection); },
    setPolicy(next) { policy = next; if (world && !flying() && !surface().canWalk(player.position.x, player.position.z, player.position.y, policy)) { const out = surface().nearestFree(player.position.x, player.position.z, policy); if (out) player.position.set(out[0], surface().groundAt(out[0], out[1], null), out[1]); else resetPosition(); } },
    gpu, get world() { return world; }, get following() { return following; }, get recording() { return recording; }, renderOnce: () => frame(performance.now()) };
  return api;
}
