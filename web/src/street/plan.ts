/**
 * What the small round map (minimap.ts) draws: the streets, railways, water and green of a square and a little past its edges, so that the map does not end
 * where the square does. Collected while the square's own tiles are read (raw.ts); its buildings are already in the town (raw.buildings, raw.around).
 */
import { clipLineRect, clipPolygonRect, type Pt } from '../../street/src/geo.js';

/** How far past the edge of a square its plan goes, in metres: as far as the round map shows from there. */
export const PAST = 140;
/** How wide a road is drawn, by its class (raw.ts, ROAD). */
const WIDTH: Record<string, number> = { motorway: 15, trunk: 14, primary: 13, secondary: 12, tertiary: 10, minor: 8, busway: 7, service: 4.5, track: 3, path: 2.5 };
/** Pavements and crossings run beside and over every street of a mapped city, and would only thicken it. */
const BESIDE = new Set(['sidewalk', 'crosswalk']);
const GREEN = new Set(['grass', 'meadow', 'garden', 'park', 'recreation_ground', 'golf', 'farmland', 'wood', 'cemetery', 'pitch', 'playground']);

export interface Plan { /** [width, x0, z0, x1, z1, …] */ roads: number[][]; rails: number[][]; water: Pt[][][]; green: Pt[][][]; pier: Pt[][][] }
const r1 = (v: number) => Math.round(v * 10) / 10;

export function planCollector(half: number) {
  const far = half + PAST, plan: Plan = { roads: [], rails: [], water: [], green: [], pier: [] };
  const lines = (to: number[][], points: Pt[], width: number) => { for (const l of clipLineRect(points, -far, -far, far, far)) if (l.length > 1) to.push([width, ...l.flat().map(r1)]); };
  const area = (to: Pt[][][], rings: Pt[][]) => { const c = clipPolygonRect(rings, -far, -far, far, far); if (c) to.push(c.map((r) => r.map(([x, z]) => [r1(x), r1(z)] as Pt))); };
  return {
    road(points: Pt[], cls: string, service = '') { if (!BESIDE.has(service)) lines(plan.roads, points, WIDTH[cls] ?? 4); },
    rail(points: Pt[]) { lines(plan.rails, points, 2.5); },
    water(rings: Pt[][]) { area(plan.water, rings); },
    pier(rings: Pt[][]) { area(plan.pier, rings); },
    land(rings: Pt[][], cls: string) { if (GREEN.has(cls)) area(plan.green, rings); },
    /** The narrow ways first, so that the streets lie over them. */
    finish(): Plan { plan.roads.sort((a, b) => a[0] - b[0]); return plan; },
  };
}
/** The plan of a town that was not read here (a file, the sample town): what the square itself holds. */
export function planOf(raw: { size: number; roads?: any[]; rails?: any[]; water?: any[]; areas?: any[] }): Plan {
  const p = planCollector(raw.size / 2);
  for (const r of raw.roads ?? []) if (r.brunnel !== 'tunnel') p.road(r.points, r.class, r.service);
  for (const r of raw.rails ?? []) if (r.brunnel !== 'tunnel') p.rail(r.points);
  for (const w of raw.water ?? []) p.water(w.rings); for (const a of raw.areas ?? []) if (a.class === 'pier') p.pier(a.rings); else p.land(a.rings, a.class);
  return p.finish();
}
