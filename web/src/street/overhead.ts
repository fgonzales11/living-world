/**
 * The planes in the sky over the street: those that are there now, where the map's own feed (/feed/air: server/src/feeds/) says they are, at their true size, height
 * and bearing. Nothing here is made up but what dresses a plane that is real: its lights, and the trail behind one that flies high in clear weather.
 * The street view looks along the street and not up, so `watch` lends it another eye for as long as one likes: from where one stands, turned to a plane and drawn nearer.
 */
import * as THREE from 'three';
import type { Entity } from '../../../shared/model.ts';
import { noFeed } from '../live/ask.ts';
import { livery } from '../live/liveries.ts';
import { MODELS } from '../live/models.ts';
import { aircraftModel, aircraftSize } from '../live/sizes.ts';
import { makeFrame, toN, toX, type Frame } from '../stream/frame.ts';
import { hidden, onShell, spotOf, tell, type Spot, type Wall } from './sightline.ts';

const EVERY = 5000, KEEP = 60e3, MOST = 30, LIGHTS = 6, BITS = 10, TRAIL_FROM = 8500;
interface Town { center?: number[]; size: number; terrain?: { minElevation?: number } | null; buildings?: { height?: number | null; rings: [number, number][][] }[]; around?: { buildings: { list: number[][] } } }
/** What play.js hands over before each picture; `aboard`: on the roller coaster, `above`: metres from the ground to the eye of whoever walks or rides;
 *  `tall`: the picture's height in pixels. */
export interface Moment { camera: THREE.PerspectiveCamera; world: any; me: Spot; moving: boolean; aboard: boolean; above: number; tall: number }
export interface Heard extends Spot { far: number; prop: boolean }
export interface Row { id: string; name: string; more: string; seen: boolean }
interface Track { e: Entity; at: Spot; hd: number; bank: number; model: string; len: number; wide: number; colour: string; seed: number; mesh: THREE.Mesh | null; drawn: string; now: Spot; far: number; seen: boolean; fresh: boolean; born: number }

/** A miniature of the map's, its livery painted on, with its cabin windows marked so that they can be lit. */
const shapes = new Map<string, THREE.BufferGeometry>();
function shape(model: string, colour: string): THREE.BufferGeometry {
  const key = model + colour; let g = shapes.get(key); if (g) return g;
  const from = MODELS[model].geo, col = from.getAttribute('col'), tint = new THREE.Color(colour), paint = new Float32Array(col.count * 3);
  for (let i = 0; i < col.count; i++) { const a = col.getW(i); paint[i * 3] = col.getX(i) * (1 - a + a * tint.r); paint[i * 3 + 1] = col.getY(i) * (1 - a + a * tint.g); paint[i * 3 + 2] = col.getZ(i) * (1 - a + a * tint.b); }
  g = new THREE.BufferGeometry(); g.setAttribute('position', from.getAttribute('position')); g.setAttribute('normal', from.getAttribute('normal')); g.setAttribute('glow', from.getAttribute('glow')); g.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  shapes.set(key, g); return g;
}
const lit = { value: 0 };
function skin(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1, fog: false, transparent: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLit = lit; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit; varying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (abs(vGlow - 1.0) < 0.25) totalEmissiveRadiance += vec3(1.0, 0.8, 0.5) * uLit;');
  };
  m.customProgramCacheKey = () => 'overhead'; return m;
}
const soft = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createOverhead(scene: THREE.Scene, townNow: () => Town | null | undefined, onWatch: (row: Row | null) => void) {
  const group = new THREE.Group(), tracks = new Map<string, Track>(); group.name = 'Planes overhead'; scene.add(group);
  let frame: Frame | null = null, state: 'asking' | 'ok' | 'error' | 'none' = 'asking', ahead = -Infinity, good = 0, fails = 0, timer = 0, busy = false, walls: Wall[] = [], wallsOf: object | null = null, look = 0, turns = 0, watched: string | null = null, seenIds = new Set<string>(), near = 0, zoom = 45, clock = 0, heard: Heard | null = null;
  const eye: Spot = { x: 0, y: 0, z: 0 }, E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), M = new THREE.Matrix4(), aim = new THREE.Vector3(), at = new THREE.Vector3();

  // the lights: a point each, never smaller than one can see
  const lamps = new THREE.BufferGeometry(), trails = new THREE.BufferGeometry(), attr = (g: THREE.BufferGeometry, name: string, n: number, k: number) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const lp = attr(lamps, 'position', MOST * LIGHTS, 3), lc = attr(lamps, 'lamp', MOST * LIGHTS, 4), ls = attr(lamps, 'size', MOST * LIGHTS, 1);
  const points = new THREE.Points(lamps, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 lamp; attribute float size; varying vec4 vL; void main(){ vL=lamp; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size; }', fragmentShader: 'varying vec4 vL; void main(){ float d=length(gl_PointCoord*2.-1.); float a=exp(-d*d*4.5)*(1.-smoothstep(.75,1.,d)); if(a<.004) discard; gl_FragColor=vec4(vL.rgb*vL.a*a,1.); }' }));
  // the trails: a ribbon each, turned to the eye
  const tp = attr(trails, 'position', MOST * BITS * 6, 3), ta = attr(trails, 'across', MOST * BITS * 6, 2);
  const ribbons = new THREE.Mesh(trails, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tone: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'attribute vec2 across; varying vec2 vA; void main(){ vA=across; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 tone; varying vec2 vA; void main(){ float a=(1.-vA.x*vA.x)*vA.y; gl_FragColor=vec4(tone,a); }' }));
  for (const o of [points, ribbons]) { o.frustumCulled = false; o.renderOrder = 3; group.add(o); }

  // ---------------------------------------------------------------- asking
  const next = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(ask, ms); };
  async function ask() {
    const c = townNow()?.center; if (!c) return next(1000);                                  // (no town yet, or one that is nowhere on earth)
    if (document.hidden || busy) return; busy = true;
    try {
      const r = await fetch(`/feed/air?${new URLSearchParams({ at: `${c[0].toFixed(2)},${c[1].toFixed(2)}`, half: '12' })}`, { signal: AbortSignal.timeout(30e3) }); if (noFeed(r)) { state = 'none'; return; }
      const d = await r.json().catch(() => ({})) as { now: number; entities: Entity[]; error?: string }; if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
      ahead = Math.max(ahead, d.now - Date.now()); good = Date.now(); fails = 0; state = 'ok'; take(d.entities, c); next(EVERY);
    } catch { fails++; if (Date.now() - good > KEEP) { state = 'error'; for (const id of [...tracks.keys()]) drop(id); } next(Math.min(120e3, EVERY * 2 ** Math.min(fails, 6))); }
    finally { busy = false; }
  }
  const drop = (id: string) => { const t = tracks.get(id); if (!t) return; if (t.mesh) { group.remove(t.mesh); (t.mesh.material as THREE.Material).dispose(); } tracks.delete(id); if (watched === id) stop(); };
  function take(list: Entity[], c: number[]) {
    if (!frame || Math.hypot(toX(frame, c[1]), toN(frame, c[0])) > 30e3) { for (const id of [...tracks.keys()]) drop(id); frame = makeFrame(c[0], c[1], 1); }
    const told = new Set<string>();
    for (const e of list) {
      if (e.kind !== 'aircraft' && e.kind !== 'helicopter') continue; told.add(e.id); const old = tracks.get(e.id); if (old) { old.e = e; continue; }
      const type = String(e.props.type ?? ''), model = e.kind === 'helicopter' ? 'heli' : aircraftModel(type, String(e.props.category ?? '')), size = aircraftSize(type), m = MODELS[model];
      tracks.set(e.id, { e, at: spotOf(e, frame, 0, (Date.now() + ahead - e.t) / 1000), hd: e.heading ?? 0, bank: 0, model, len: size?.len ?? m.len, wide: size?.span ?? m.wide, colour: livery(String(e.props.callsign ?? '')) ?? (e.kind === 'helicopter' ? '#c25b3a' : '#7d8a94'), seed: Math.random(), mesh: null, drawn: '', now: { x: 0, y: 0, z: 0 }, far: Infinity, seen: false, fresh: true, born: clock });
    }
    for (const id of [...tracks.keys()]) if (!told.has(id)) drop(id);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state !== 'none') next(0); });
  void ask();

  // ---------------------------------------------------------------- drawing
  /** The buildings that can hide a plane, in the metres of the square one is in. */
  function wallsIn(town: Town, world: any) {
    if (wallsOf === town) return; wallsOf = town; const s = world.surface, half = town.size / 2 - 1, ground = (x: number, z: number) => s.heightAt(Math.max(-half, Math.min(half, x)), Math.max(-half, Math.min(half, z)));
    walls = (town.buildings ?? []).map((b) => ({ top: ground(...b.rings[0][0]) + (b.height || 9), ring: b.rings[0] }));
    for (const b of town.around?.buildings.list ?? []) { const ring: number[][] = []; for (let i = 7; i < b.length; i += 2) ring.push([b[i], b[i + 1]]); if (ring.length > 2) walls.push({ top: ground(ring[0][0], ring[0][1]) + (b[0] || b[2] * 3.2 || 8), ring }); }
  }
  /** Draws them for this picture, and turns the eye if a plane is watched. What it returns puts the eye back. */
  function draw(dt: number, { camera, world, me, moving, aboard, above, tall }: Moment): (() => void) | null {
    const town = townNow(), pixels = tall / 900; clock += dt; heard = null; group.visible = Boolean(town?.center && frame); if (!town?.center || !frame) return null;
    if (watched && (moving || aboard)) stop();
    const ox = toX(frame, town.center[1]), oz = -toN(frame, town.center[0]), base = town.terrain?.minElevation ?? 0, night = world.look === 'night', c = world.preset?.conditions ?? {}, grey = c.weather === 'rain' || c.weather === 'snow' ? 2 : c.weather === 'cloudy' ? 1 : 0, sight = [30e3, 16e3, 9e3][grey], half = town.size / 2 - 1, blink = clock % 1.1;
    // one looks from the eye that is lent as well as from behind the figure: for things kilometres off they are the same place
    eye.x = me.x; eye.y = me.y + above; eye.z = me.z; lit.value = night ? 1.6 : 0; wallsIn(town, world); const check = (look -= dt) <= 0; if (check) look = 0.7;
    const list = [...tracks.values()], turnOf = list.length ? list[(turns = (turns + 1) % list.length)] : null; let nl = 0, nt = 0;
    for (const t of list) {
      const e = t.e, ground = e.props.onGround === true, to = spotOf(e, frame, 0, (Date.now() + ahead - e.t) / 1000), v = e.speed ?? 0, h = ((e.heading ?? t.hd) * Math.PI) / 180, k = 1 - Math.exp(-dt * 1.6);
      if (Math.hypot(to.x - t.at.x, to.z - t.at.z) > 4000) Object.assign(t.at, to); else { t.at.x += Math.sin(h) * v * dt; t.at.z -= Math.cos(h) * v * dt; t.at.x += (to.x - t.at.x) * k; t.at.y += (to.y - t.at.y) * k; t.at.z += (to.z - t.at.z) * k; }
      const turn = ((((e.heading ?? t.hd) - t.hd) % 360) + 540) % 360 - 180; t.hd += turn * (1 - Math.exp(-dt * 2)); t.bank += (Math.max(-0.45, Math.min(0.45, turn * 0.05)) - t.bank) * Math.min(1, dt * 1.5);
      const p = t.now; p.x = t.at.x - ox; p.z = t.at.z - oz; const floor = world.surface.heightAt(Math.max(-half, Math.min(half, p.x)), Math.max(-half, Math.min(half, p.z))); p.y = ground ? floor + 0.1 : Math.max(t.at.y - base, floor + 0.1); t.far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      if (t === turnOf || t.fresh) { t.fresh = false; t.seen = t.far < sight * 1.1 && !hidden(p, eye, walls); }          // (one a picture: there may be five thousand buildings to look past)
    }
    list.sort((a, b) => a.far - b.far);
    list.forEach((t, i) => {
      const ground = t.e.props.onGround === true, on = i < MOST && t.far < sight * 1.3 && !(ground && t.far > 2500); if (!on) { if (t.mesh) t.mesh.visible = false; return; }
      const p = t.now, s = onShell(p, camera.position), vy = Number(t.e.props.vr ?? 0) || 0, up = p.y - eye.y, heli = t.e.kind === 'helicopter', jet = !heli && t.model !== 'ga' && t.model !== 'prop', down = MODELS[t.model + '+'] && (ground || up < (vy > 1 ? 120 : 600)) ? t.model + '+' : t.model;
      if (t.drawn !== down) { t.drawn = down; const g = shape(down, t.colour); if (t.mesh) t.mesh.geometry = g; else { t.mesh = new THREE.Mesh(g, skin()); t.mesh.frustumCulled = false; t.mesh.renderOrder = 2; group.add(t.mesh); } }
      const m = t.mesh!, size = MODELS[down], fade = Math.exp(-t.far / sight) * Math.min(1, (clock - t.born) * 0.7), climb = ground ? 0 : Math.atan2(vy, Math.max(30, t.e.speed ?? 0)); m.visible = true; (m.material as THREE.MeshStandardMaterial).opacity = Math.min(1, fade * 1.35);
      E.set(ground ? 0 : Math.max(-0.12, Math.min(0.3, climb + (heli ? 0 : up < 900 ? 0.09 : 0.03))), (-t.hd * Math.PI) / 180, ground ? 0 : -t.bank); m.rotation.copy(E); m.position.set(s.x, s.y, s.z); m.scale.set(t.wide / size.wide, t.len / size.len, t.len / size.len).multiplyScalar(s.k); m.updateMatrixWorld(); M.copy(m.matrixWorld);
      // lights, where they are on the wings and the tail; a landing light is seen from ahead
      const lamp = (x: number, y: number, z: number, r: number, g: number, b: number, a: number, px: number) => { if (a < 0.02 || nl >= MOST * LIGHTS) return; V.set(x, y, z).applyMatrix4(M); lp.setXYZ(nl, V.x, V.y, V.z); lc.setXYZW(nl, r, g, b, a * Math.min(1, fade * 1.6)); ls.setX(nl++, px * pixels); };
      const w = size.wide / 2, l = size.len / 2, body = heli ? 2.4 : l * 0.13, big = 1 + 5 * soft(6000, 500, t.far), flash = Math.abs(((blink + t.seed) % 1.1) - 0.05) < 0.04 || Math.abs(((blink + t.seed) % 1.1) - 0.2) < 0.03 ? 1 : 0, lx = Math.sin((t.hd * Math.PI) / 180), lz = -Math.cos((t.hd * Math.PI) / 180), toward = Math.max(0, (lx * (eye.x - p.x) + lz * (eye.z - p.z)) / Math.max(1, t.far));
      if (night) { lamp(-w, body, l * 0.2, 1, 0.08, 0.05, 0.9, 2.6 * big); lamp(w, body, l * 0.2, 0.1, 1, 0.35, 0.9, 2.6 * big); lamp(0, body * 1.3, l, 1, 0.95, 0.85, 0.7, 2.4 * big); }
      lamp(0, body * 0.4, 0, 1, night ? 0.25 : 0.7, night ? 0.2 : 0.65, flash * (night ? 1.6 : 0.7), (night ? 5 : 3) * big);
      if (!ground && !heli && up < 3200) lamp(0, body * 0.7, -l * 0.4, 1, 0.96, 0.86, soft(0.75, 0.99, toward) * (night ? 2 : 1.1), (night ? 9 : 5.5) * big);
      // a trail, where jets commonly draw one: high up, in clear weather
      if (jet && !grey && (t.e.alt ?? 0) > TRAIL_FROM) {
        const run = (t.e.speed ?? 230) * 28, vx = p.x - eye.x, vyy = p.y - eye.y, vz = p.z - eye.z; V.set(-lz * vyy, lz * vx - lx * vz, lx * vyy).normalize(); const sx = V.x, sy = V.y, sz = V.z;
        const at = (n: number, across: number) => { const f = n / BITS, back = t.len * 1.2 + run * f ** 1.6, wide = (6 + back * 0.012) * across, q = onShell({ x: p.x - lx * back + sx * wide, y: p.y + sy * wide, z: p.z - lz * back + sz * wide }, camera.position); tp.setXYZ(nt, q.x, q.y, q.z); ta.setXY(nt++, across, (night ? 0.12 : 0.62) * fade * (1 - f) ** 1.3 * soft(-0.05, 0.06, f)); };
        for (let n = 0; n < BITS; n++) { at(n, -1); at(n, 1); at(n + 1, 1); at(n, -1); at(n + 1, 1); at(n + 1, -1); }
      }
      if (!ground && (!heard || t.far < heard.far)) heard = { ...p, far: t.far, prop: !jet };
    });
    lamps.setDrawRange(0, nl); trails.setDrawRange(0, nt); points.visible = nl > 0; ribbons.visible = nt > 0; for (const a of [lp, lc, ls, tp, ta]) a.needsUpdate = true;
    if (night) ribbons.material.uniforms.tone.value.setRGB(0.35, 0.42, 0.55); else ribbons.material.uniforms.tone.value.setRGB(1, 1, 1);
    if (check && watched) onWatch(rowOf(tracks.get(watched)!));
    return lend(dt, camera);
  }

  // ---------------------------------------------------------------- watching one
  const rowOf = (t: Track): Row => ({ id: t.e.id, ...tell(t.e, t.now, eye), seen: t.seen });
  function stop() { if (watched) { watched = null; onWatch(null); } seenIds.clear(); }
  function lend(dt: number, camera: THREE.PerspectiveCamera): (() => void) | null {
    const t = watched ? tracks.get(watched) : undefined, still = matchMedia('(prefers-reduced-motion: reduce)').matches; near = still ? (t ? 1 : 0) : Math.min(1, Math.max(0, near + (t ? dt : -dt) * 1.4)); if (near <= 0) return null;
    // from the head of whoever stands there, a little to the front, so that it is not in the picture
    if (t) { const { x, y, z } = t.now, flat = Math.hypot(x - eye.x, z - eye.z) || 1, want = Math.max(2.5, Math.min(45, (t.len / t.far) * 57.3 * 6)); zoom += (want - zoom) * (still ? 1 : 1 - Math.exp(-dt * 1.8)); aim.set(x, y, z); V.set(eye.x + ((x - eye.x) / flat) * 0.35, eye.y, eye.z + ((z - eye.z) / flat) * 0.35); at.copy(V); }
    const k = near * near * (3 - 2 * near), was = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, near: camera.near };
    // turned about the upright and then up or down, so that the horizon stays level on the way
    camera.getWorldDirection(V); const yaw = Math.atan2(-V.x, -V.z), tip = Math.asin(Math.max(-1, Math.min(1, V.y))); V.copy(aim).sub(at).normalize(); const round = Math.atan2(-V.x, -V.z) - yaw;
    E.set(tip + (Math.asin(Math.max(-1, Math.min(1, V.y))) - tip) * k, yaw + Math.atan2(Math.sin(round), Math.cos(round)) * k, 0); camera.quaternion.setFromEuler(E); camera.position.lerp(at, k); camera.fov += (zoom - camera.fov) * k; camera.near = 0.2; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    return () => { camera.position.copy(was.p); camera.quaternion.copy(was.q); camera.fov = was.fov; camera.near = was.near; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
  }
  const up = () => [...tracks.values()].filter((t) => t.e.props.onGround !== true && t.far < Infinity).sort((a, b) => Number(b.seen) - Number(a.seen) || b.len / b.far - a.len / a.far);
  return {
    draw, stop, tracks,
    get heard() { return heard; }, get state() { return state; }, get watching() { return watched; },
    /** Those in the air, the ones that can be seen from here first, the largest to the eye before the others. */
    rows: () => up().map(rowOf),
    /** Turns to a plane that can be seen from here: this one, or the next that has not been looked at yet. False when there is none, and after the last. */
    watch(id?: string): boolean {
      // (rather one that stays in view for the next ten seconds than one about to go behind a roof)
      const fresh = up().filter((q) => q.seen && !seenIds.has(q.e.id)), stays = (q: Track) => { const h = (q.hd * Math.PI) / 180, v = (q.e.speed ?? 0) * 10; return !hidden({ x: q.now.x + Math.sin(h) * v, y: q.now.y + (Number(q.e.props.vr ?? 0) || 0) * 10, z: q.now.z - Math.cos(h) * v }, eye, walls); };
      const t = id ? tracks.get(id) : fresh.find(stays) ?? fresh[0]; if (!t?.seen) { stop(); return false; }
      if (!watched && near === 0) zoom = 45; watched = t.e.id; seenIds.add(watched); onWatch(rowOf(t)); return true;
    },
  };
}
