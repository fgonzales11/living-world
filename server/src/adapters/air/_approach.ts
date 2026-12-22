import { bearing, distM } from '../../core/plain.ts';
import type { RunwayPair } from '../../../../shared/city.ts';

export interface RunwayEnd { id: string; lat: number; lon: number; hdg: number; len: number }
export const runwayEnds = (pairs: RunwayPair[]): RunwayEnd[] => pairs.flatMap(([a, alat, alon, b, blat, blon]) => {
  const len = distM(alat, alon, blat, blon);
  return [{ id: a, lat: alat, lon: alon, hdg: bearing(alat, alon, blat, blon), len }, { id: b, lat: blat, lon: blon, hdg: bearing(blat, blon, alat, alon), len }];
});

/** `alt` is metres above the airport; a city at sea level may give its height above the sea. */
export interface Fix { lat: number; lon: number; alt: number; track: number; gs: number; vr: number }
/** Which runway, if any, this low fix is flying an approach to or climbing out from. */
export function classify(f: Fix, runways: RunwayEnd[]): { op: 'arr' | 'dep'; rwy: string } | undefined {
  if (f.alt > 1100 || f.gs < 45) return;
  let best: { op: 'arr' | 'dep'; rwy: string; score: number } | undefined;
  for (const r of runways) {
    const turn = Math.abs(((f.track - r.hdg + 540) % 360) - 180);
    if (turn > 12) continue;
    const d = distM(r.lat, r.lon, f.lat, f.lon), brg = bearing(r.lat, r.lon, f.lat, f.lon) - r.hdg, k = Math.PI / 180;
    const along = d * Math.cos(brg * k), cross = Math.abs(d * Math.sin(brg * k)); // along: metres past the threshold
    // final approach: before the threshold, descending or very low, near a 3 degree path
    if (along < 300 && along > -16000 && f.vr < 1 && f.alt < -along * 0.075 + 160 && cross < 180 + -along * 0.02) {
      const s = cross + turn * 25; if (!best || s < best.score) best = { op: 'arr', rwy: r.id, score: s };
    }
    // initial climb: past most of the runway, climbing
    else if (along > r.len * 0.35 && along < r.len + 4500 && f.vr > 2.5 && cross < 200 + Math.max(0, along - r.len) * 0.12) {
      const s = cross + turn * 25; if (!best || s < best.score) best = { op: 'dep', rwy: r.id, score: s };
    }
  }
  return best && { op: best.op, rwy: best.rwy };
}
