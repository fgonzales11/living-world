// How high a building stands. Its ground floor lies at the height of the street it opens on, not at the middle height of its corners: on a hill that put the
// front door metres above or below the pavement. Its walls go down to the lowest ground round it, and into the water where they stand at its edge; a building
// out in the water stands on piles, or floats. Used by buildings.js to build it, by surface.js to level its plot, and by tools/check-heights.mjs.
import { distToPolyline } from './geo.js';

/** The points of a ring every so many metres, its corners included, each with the direction out of the building: [x, z, nx, nz]. */
function rimOf(ring, step) {
  const out = [], m = ring.length; let turn = 0; for (let i = 0; i < m; i++) { const p = ring[i], q = ring[(i + 1) % m]; turn += p[0] * q[1] - q[0] * p[1]; } const s = turn > 0 ? 1 : -1;
  for (let i = 0; i < m; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % m], len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue; const k = Math.max(1, Math.round(len / step)), nx = (bz - az) / len * s, nz = -(bx - ax) / len * s; for (let j = 0; j < k; j++) out.push([ax + (bx - ax) * j / k, az + (bz - az) * j / k, nx, nz]); }
  return out;
}
const middle = l => { const s = l.slice().sort((a, b) => a - b); return s[s.length >> 1]; };

/**
 * { base: height of the ground floor, low: how far down its walls go, street: the ground at its front, deck: stands in water ('piles', 'hull' or 'wall'), water: the level there }.
 * s: { heightAt, wet, waterAt, half, classAt?, pierAt? }; road: the road it faces, if any.
 */
export function footing(s, ring, road = null) {
  const lim = s.half - 0.6, rim = rimOf(ring, ring.length > 40 ? 3 : 1.5).filter(p => Math.abs(p[0]) < lim && Math.abs(p[1]) < lim); if (!rim.length) { const h = s.heightAt(ring[0][0], ring[0][1]); return { base: h, low: h - 0.5, street: h, deck: null, water: NaN }; }
  let water = -Infinity, wets = 0, near = Infinity, lowest = Infinity; const dry = []; for (const p of rim) { const x = p[0] + p[2] * 0.6, z = p[1] + p[3] * 0.6; if (s.wet.at(x, z) || s.wet.at(p[0], p[1])) { wets++; const w = s.waterAt(p[0], p[1]); if (!Number.isNaN(w)) water = Math.max(water, w); continue; } const h = s.heightAt(x, z), shut = s.classAt?.(p[0] + p[2] * 0.8, p[1] + p[3] * 0.8) === 30, d = shut ? Infinity : road ? distToPolyline(x, z, road.points) : 0; dry.push([h, d]); near = Math.min(near, d); lowest = Math.min(lowest, h, s.heightAt(p[0], p[1])); }   // (a wall against the next house has no front)
  const share = wets / rim.length;
  if (share > 0.62 && water > -Infinity) {                                                                    // out in the water: a house on piles, a boat house, a houseboat beside its landing stage
    const afloat = rim.some(p => [1.5, 3, 5].some(d => s.pierAt?.(p[0] + p[2] * d, p[1] + p[3] * d) === 2)), shore = dry.length ? middle(dry.map(q => q[0])) : -Infinity, base = afloat ? water + 0.55 : Math.max(water + 1.15, Math.min(water + 3.4, shore));
    return { base, low: afloat ? water - 0.5 : Math.min(base - 0.45, lowest - 0.5), street: base, deck: afloat ? 'hull' : 'piles', water }; }
  const front = dry.filter(q => q[1] < near + 1.5), street = middle((front.length ? front : dry).map(q => q[0]));
  const base = water > -Infinity ? Math.max(street, water + 0.45) : street; return { base, low: Math.min(lowest, base, water > -Infinity ? water - 0.9 : Infinity) - 0.5, street, deck: wets ? 'wall' : null, water: water > -Infinity ? water : NaN };
}
