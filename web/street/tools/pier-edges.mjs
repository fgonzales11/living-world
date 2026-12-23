// The edges of piers: is the coping along each side one line, or does it come in pieces? Builds the ground of real places (town-in-node.mjs) and measures
// what buildQuays would build along the outline of every pier. Run: npx tsx web/street/tools/pier-edges.mjs [place or lat,lon ...]   (RAW: a folder of towns)
// pieces: runs of edge along piers; short: those under two metres; bare: metres of a pier's outline over water with no edge within a metre; off: how far
// the edge lies from the mapped outline (nine tenths of it are nearer).
import { rawTown, loadPreset, stubPictures } from './town-in-node.mjs';
import { PLACES } from './height-places.mjs';
import { buildScene } from '../src/spec.js';
import { buildSurface } from '../src/surface.js';
import { quayLines } from '../src/quays.js';
import { finish } from '../src/steps.js';
import { distToSegment, pointInPolygon } from '../src/geo.js';

// (piers that run askew to the map's squares, and some that do not)
const PIERS = { 'pier-14': [37.792646, -122.391314], 'pier-7': [37.7990, -122.3960], 'pier-39': PLACES['pier-39'], 'santa-monica': [34.0083, -118.4986], brighton: [50.8165, -0.1367], sydney: PLACES.sydney, 'sydney-walsh-bay': [-33.8555, 151.2050], 'boston-harbor': PLACES['boston-harbor'] };
export function pierEdges(scene, surface) {
  const lines = finish(quayLines(scene, surface)), rings = scene.areas.filter(a => a.pier && a.pier !== 'float').map(a => a.rings[0]), half = surface.half - 4, inPier = (x, z) => rings.some(r => pointInPolygon(x, z, [r])), segs = [], off = []; let pieces = 0, short = 0, bare = 0, length = 0;
  for (const l of lines) { let L = 0, on = 0; for (let k = 1; k < l.points.length; k++) { const a = l.points[k - 1], b = l.points[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; L += d; if (Math.abs(x) < half && Math.abs(z) < half && rings.some(r => r.some((p, i) => distToSegment(x, z, ...p, ...r[(i + 1) % r.length]) < 1.2))) { on += d; } if (l.kind !== 'revetted') segs.push([...a.slice(0, 2), ...b.slice(0, 2)]); } if (on > L / 2) { pieces++; if (L < 2) short++; } }
  for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 6) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    for (let d = 2; d < L - 2; d += 0.5) { const x = a[0] + ux * d, z = a[1] + uz * d; if (Math.abs(x) > half || Math.abs(z) > half) continue; const s = [1, -1].find(q => !inPier(x - uz * q, z + ux * q)); if (!s || !surface.pierAt?.(x + uz * s * 1.2, z - ux * s * 1.2) || ![1.5, 3, 5].every(o => surface.wet.at(x - uz * s * o, z + ux * s * o)) || surface.deck.at(x, z) || surface.deck.at(x - uz * s * 2, z + ux * s * 2)) continue;
      length += 0.5; const e = Math.min(9, ...segs.map(q => distToSegment(x, z, ...q))); if (e > 1) bare += 0.5; else off.push(e); } });
  off.sort((p, q) => p - q); return { pieces, short, length, bare, off: off[Math.floor(off.length * 0.9)] || 0 };
}
if (process.argv[1]?.endsWith('pier-edges.mjs')) { stubPictures(); const names = process.argv.slice(2); for (const name of names.length ? names : Object.keys(PIERS)) { const at = PIERS[name] || PLACES[name] || name.split(',').map(Number), raw = await rawTown(at, { size: 500, cache: process.env.RAW }), preset = loadPreset(raw.region.preset), scene = buildScene(raw, preset), r = pierEdges(scene, buildSurface(scene, preset));
  console.log(name.padEnd(18), `pieces ${r.pieces}, short ${r.short}; outline ${r.length.toFixed(0)} m, bare ${r.bare.toFixed(0)} m; off ${r.off.toFixed(2)} m`); } }
