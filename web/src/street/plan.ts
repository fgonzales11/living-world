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

export interface Plan { /** [width, x0, z0, x1, z1, …] */ roads: number[][]; rails: number[][]; water: Pt[][][]; green: Pt[][][]; pier: Pt[][][];
  /** The streets by name: every unbroken stretch, with the width it is drawn in. */ names: { name: string; width: number; line: Pt[] }[] }
const r1 = (v: number) => Math.round(v * 10) / 10;

const LAST: Record<string, string> = { Street: 'St', Avenue: 'Ave', Boulevard: 'Blvd', Road: 'Rd', Drive: 'Dr', Lane: 'Ln', Place: 'Pl', Square: 'Sq', Court: 'Ct', Terrace: 'Ter', Highway: 'Hwy', Parkway: 'Pkwy' };
/** A name as English street signs shorten it: "West 44th Street" → "W 44th St". Others stay as they are. */
export function shorter(name: string): string {
  const w = name.split(/\s+/), n = w.length; if (n < 2 || !LAST[w[n - 1]]) return name; w[n - 1] = LAST[w[n - 1]];
  if (n > 2 && /^(North|South|East|West)$/.test(w[0])) w[0] = w[0][0]; return w.join(' ');
}
/** The stretches of a street that meet end to end, as one: the map holds it in pieces, most of them shorter than its name. */
export function joined(list: Plan['names']): Plan['names'] {
  const out: Plan['names'] = [], by = new Map<string, Plan['names']>(), meet = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6; for (const s of list) by.set(s.name, [...(by.get(s.name) ?? []), s]);
  for (const left of by.values()) while (left.length) {
    const s = left.pop()!; let line = s.line, width = s.width;
    for (let i = 0; i < left.length;) {
      const o = left[i].line, a = line[0], b = line[line.length - 1], c = o[0], d = o[o.length - 1];
      const next = meet(b, c) ? [...line, ...o.slice(1)] : meet(b, d) ? [...line, ...[...o].reverse().slice(1)] : meet(a, d) ? [...o, ...line.slice(1)] : meet(a, c) ? [...[...o].reverse(), ...line.slice(1)] : null;
      if (next) { line = next; width = Math.max(width, left[i].width); left.splice(i, 1); i = 0; } else i++;
    }
    out.push({ name: s.name, width, line });
  }
  return out;
}

export function planCollector(half: number) {
  const far = half + PAST, plan: Plan = { roads: [], rails: [], water: [], green: [], pier: [], names: [] };
  const lines = (to: number[][], points: Pt[], width: number) => { for (const l of clipLineRect(points, -far, -far, far, far)) if (l.length > 1) to.push([width, ...l.flat().map(r1)]); };
  const area = (to: Pt[][][], rings: Pt[][]) => { const c = clipPolygonRect(rings, -far, -far, far, far); if (c) to.push(c.map((r) => r.map(([x, z]) => [r1(x), r1(z)] as Pt))); };
  return {
    road(points: Pt[], cls: string, service = '', name?: unknown) {
      if (BESIDE.has(service)) return; const width = WIDTH[cls] ?? 4; lines(plan.roads, points, width);
      this.name(points, name, width);
    },
    name(points: Pt[], name: unknown, width = 8) { if (typeof name === 'string' && name.trim()) for (const l of clipLineRect(points, -far, -far, far, far)) if (l.length > 1) plan.names.push({ name: shorter(name.trim()), width, line: l.map(([x, z]) => [r1(x), r1(z)]) }); },
    rail(points: Pt[]) { lines(plan.rails, points, 2.5); },
    water(rings: Pt[][]) { area(plan.water, rings); },
    pier(rings: Pt[][]) { area(plan.pier, rings); },
    land(rings: Pt[][], cls: string) { if (GREEN.has(cls)) area(plan.green, rings); },
    /** The narrow ways first, so that the streets lie over them. */
    finish(): Plan { plan.roads.sort((a, b) => a[0] - b[0]); plan.names = joined(plan.names); return plan; },
  };
}
/** The plan of a town that was not read here (a file, the sample town): what the square itself holds. */
export function planOf(raw: { size: number; roads?: any[]; rails?: any[]; water?: any[]; areas?: any[]; osm?: any }): Plan {
  const p = planCollector(raw.size / 2);
  for (const r of raw.roads ?? []) if (r.brunnel !== 'tunnel') p.road(r.points, r.class, r.service);
  for (const w of raw.osm?.ways ?? []) p.name(w.points, w.name);
  for (const r of raw.rails ?? []) if (r.brunnel !== 'tunnel') p.rail(r.points);
  for (const w of raw.water ?? []) p.water(w.rings); for (const a of raw.areas ?? []) if (a.class === 'pier') p.pier(a.rings); else p.land(a.rings, a.class);
  return p.finish();
}
