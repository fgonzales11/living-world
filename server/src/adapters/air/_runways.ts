import { runwayEnds, type RunwayEnd } from './_approach.ts';
import { CITY } from '../../../../shared/city.ts';

/** The city's main airport, if it names one in city.json. Without it aircraft are still drawn; runway use is not worked out. */
export const AIRPORT = CITY.airport;
/** Its runway ends (OurAirports publishes them, public domain): ident, threshold lat, lon. Pairs are opposite ends. */
const PAIRS = AIRPORT?.runways ?? [];
export const RUNWAYS: RunwayEnd[] = runwayEnds(PAIRS);

/** Rolling record of who used which runway; a movement counts once two fixes agree. */
export class RunwayLog {
  private seen = new Map<string, { t: number; n: number; op: 'arr' | 'dep'; rwy: string }>();
  add(hex: string, op: 'arr' | 'dep', rwy: string, t: number) {
    const k = hex + op + rwy, p = this.seen.get(k);
    if (!p) this.seen.set(k, { t, n: 1, op, rwy });
    else if (t > p.t) { p.t = t; p.n++; }
  }
  summary(now = Date.now(), windowMs = 45 * 60e3) {
    const arr: Record<string, number> = {}, dep: Record<string, number> = {}; let last = 0;
    for (const [k, s] of this.seen) {
      if (now - s.t > windowMs) { this.seen.delete(k); continue; }
      if (s.n < 2) continue;
      const o = s.op === 'arr' ? arr : dep; o[s.rwy] = (o[s.rwy] ?? 0) + 1; last = Math.max(last, s.t);
    }
    const ids = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([r]) => r);
    return { arrivals: ids(arr), departures: ids(dep), arrivalCounts: arr, departureCounts: dep, windowMin: windowMs / 60e3, last };
  }
}
