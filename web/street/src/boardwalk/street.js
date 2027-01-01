// The Boardwalk in a walkable town: where it stands in the square, what is solid in it, and how the street view paints it.
import { lampsOn } from '../almanac.js';
import * as THREE from 'three';
import { boardwalkIn, inTheWay } from './clearing.js';
import { parts, surveyedGround } from './parts.js';
import { LENGTH, trackAt } from './track.js';
import { buildModel } from './model.js';
import { quality } from '../style/quality.js';

let solid = null; const plan = () => solid ||= parts(surveyedGround, 0.5);   // (worked out only in a town that has it)
/** { x, y, z, near } - where the model's own metres begin in this square, or null where none of it could be seen. */
export function placeBoardwalk(scene, surface) {
  const at = Array.isArray(scene.center) && boardwalkIn(scene.center[0], scene.center[1], scene.size / 2 + 900); if (!at) return null;
  // the map's heights and the survey's are measured from much the same sea; what is between them is taken up here, so that the posts stand on the map's ground
  const base = scene.terrain?.minElevation ?? 0, half = scene.size / 2 - 3, off = []; for (let x = 90; x <= 280; x += 12) for (let z = -85; z <= -12; z += 12) { const X = x + at[0], Z = z + at[1]; if (Math.abs(X) < half && Math.abs(Z) < half) off.push(surface.heightAt(X, Z) - (surveyedGround(x, z) - base)); }
  off.sort((a, b) => a - b); const shift = off.length > 5 ? off[off.length >> 1] : scene.terrain ? 0 : -3.6 + base;
  return { x: at[0], y: shift - base, z: at[1] };
}
/** What of it is solid, and the ground on which nothing else is to be set out. Called before anything is planted or placed. */
export function layBoardwalk(scene, surface) {
  const at = placeBoardwalk(scene, surface); if (!at) return null; const half = scene.size / 2, SOLID = plan(), within = (x, z, m = 0) => Math.abs(x) < half - m && Math.abs(z) < half - m, solids = surface.solids.as('coaster');
  for (const [ax, az, bx, bz, r] of SOLID.solids) if (within(ax + at.x, az + at.z) && within(bx + at.x, bz + at.z)) solids.segment(ax + at.x, az + at.z, bx + at.x, bz + at.z, r, 30);
  solids.as('other'); const clear = scene.clear ||= []; for (let s = 0; s < LENGTH; s += 3.5) { const p = trackAt(s).p; if (within(p[0] + at.x, p[2] + at.z, -6)) clear.push({ x: p[0] + at.x, z: p[2] + at.z, r: 3.2 }); }
  { const { a, b } = SOLID.front; for (let t = 0; t <= 1; t += 0.1) clear.push({ x: a[0] + (b[0] - a[0]) * t + at.x, z: a[1] + (b[1] - a[1]) * t + at.z, r: 4.2 }); }
  if (scene.trees) scene.trees = scene.trees.filter(t => { const x = t.x ?? t[0], z = t.z ?? t[1]; return !Number.isFinite(x) || !inTheWay(x - at.x, z - at.z); }); return at;
}
/** The model, in the square's own metres; userData: { boardwalk, update(dt), gate, out, look }. */
export function buildBoardwalk(scene, preset, surface, at) {
  if (!at) return null; const night = Boolean(preset.mood?.night), evening = lampsOn(preset.conditions);
  const paint = (color, { rough = 0.8, metal = 0, glow = 0 } = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(glow || 0 ? { emissive: color, emissiveIntensity: glow } : {}) });
  const model = buildModel({ paint, fine: quality.lite || quality.level === 'low' ? 0.5 : 1, night: night || evening }), group = model.group, front = model.front; group.position.set(at.x, at.y, at.z);
  const half = scene.size / 2; for (const [ax, az, , , r, h] of model.solids.slice(plan().solids.length)) { const x = ax + at.x, z = az + at.z; if (Math.abs(x) < half - 1 && Math.abs(z) < half - 1) surface.solids.as('ride').circle(x, z, r, h); } surface.solids.as('other');
  Object.assign(group.userData, { boardwalk: model, update: dt => model.update(dt), gate: [front.gate[0] + at.x, front.gate[2] + at.z], out: [front.out[0] + at.x, front.out[2] + at.z], look: [front.look[0], front.look[2]] }); return group;
}
