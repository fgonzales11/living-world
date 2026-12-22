import { createHash, randomBytes } from 'node:crypto';
import type { AdapterContext } from '../../core/adapter.ts';
import type { Entity } from '../../../../shared/model.ts';
import { vessel, type Fix, type Static } from './_ships.ts';
import { CITY } from '../../../../shared/city.ts';

/** The water ships are followed on: [south, west, north, east]. A city names it in city.json (the harbor and its approaches); without that, its bounds. */
export const SEA: readonly [number, number, number, number] = CITY.sea ?? [CITY.bounds.south, CITY.bounds.west, CITY.bounds.north, CITY.bounds.east];

export { clean, shipClass, type Fix, type Static } from './_ships.ts';

/** Position + static → entity. Small private boats are shown, but neither named nor numbered. */
export class Fleet {
  private salt: string;
  readonly statics: Map<string, Static>;
  private dirty = false; private saved = Date.now();
  constructor(private source: string, private ctx: AdapterContext) {
    this.salt = ctx.cacheGet<string>('salt') ?? randomBytes(12).toString('hex');
    ctx.cacheSet('salt', this.salt);
    this.statics = new Map(ctx.cacheGet<[string, Static][]>('static') ?? []);
  }
  learn(mmsi: string, s: Static) {
    const old = this.statics.get(mmsi) ?? {}, next: Static = { ...old, t: Date.now() };
    for (const [k, v] of Object.entries(s)) if (v !== undefined && v !== '' && v !== 0) (next as any)[k] = v;
    this.statics.delete(mmsi); this.statics.set(mmsi, next); this.dirty = true;
    if (this.statics.size > 3000) this.statics.delete(this.statics.keys().next().value!);
  }
  save(force = false) {
    if (!this.dirty || (!force && Date.now() - this.saved < 120e3)) return;
    this.ctx.cacheSet('static', [...this.statics], 30 * 864e5); this.dirty = false; this.saved = Date.now();
  }
  entity(f: Fix): Entity | undefined {
    const [s, w, n, e] = SEA;
    if (!(f.lat >= s && f.lat <= n && f.lon >= w && f.lon <= e)) return;
    return vessel(f, this.statics.get(f.mmsi) ?? {}, this.source, createHash('sha1').update(this.salt + f.mmsi).digest('hex').slice(0, 12));
  }
}
/** Boats a transit feed already draws (ferries that report their own position, route and destination), by name.
 *  An AIS feed skips them, so a ferry is one boat on the water and not two. */
export const transitBoats = new Map<string, number>();
export const boatKey = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const isTransitBoat = (name: unknown, now = Date.now()) => { const k = boatKey(name), t = k ? transitBoats.get(k) : undefined; return t != null && now - t < 15 * 60e3; };

/** Which vessels each feed saw last, so two feeds never draw the same ship twice. */
export const seen = new Map<string, { source: string; t: number }>();
export function claim(mmsi: string, source: string, t: number): boolean {
  const o = seen.get(mmsi);
  if (o && o.source !== source && t < o.t + 180e3) return false;
  seen.set(mmsi, { source, t });
  if (seen.size > 5000) seen.delete(seen.keys().next().value!);
  return true;
}
