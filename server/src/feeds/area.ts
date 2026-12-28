import { userAgent } from '../core/plain.ts';
/** The square a map asks about, and how its answer is kept for the next asker. No city in it: these feeds serve any place. */
export interface Area { lat: number; lon: number; /** half the square's width, kilometres */ half: number }
export type Env = Record<string, string | undefined>;
export type Get = (url: string, headers?: Record<string, string>, timeoutMs?: number) => Promise<any>;

/** `at=lat,lon&half=km`, or nothing when that is not a place this map can show. */
export function areaOf(q: URLSearchParams): Area | undefined {
  const at = (q.get('at') ?? '').split(','), lat = Number(at[0]), lon = Number(at[1]), half = Number(q.get('half') ?? 12);
  if (at.length !== 2 || !at[0].trim() || !at[1].trim() || !(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180) || !(half >= 1 && half <= 16)) return;
  // to a hundredth of a degree, so that two people looking at one place share an answer
  return { lat: +lat.toFixed(2), lon: +lon.toFixed(2), half: Math.ceil(half) };
}
/** Is a point in the square, give or take the rounding of its middle? */
export function within(a: Area, lat: number, lon: number, padKm = 0.8): boolean {
  const r = a.half + padKm, dLon = ((lon - a.lon + 540) % 360) - 180;
  return Math.abs(lat - a.lat) * 111.2 <= r && Math.abs(dLon) * 111.2 * Math.cos((a.lat * Math.PI) / 180) <= r;
}

export class Failed extends Error { constructor(public status: number, message: string, public retryAfterMs = 0) { super(message); } }
export const get: Get = async (url, headers = {}, timeoutMs = 8000) => {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': userAgent(), ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Failed(r.status, `${new URL(url).host} answered ${r.status}`, (Number(r.headers.get('retry-after')) || 0) * 1000);
  return r.json();
};

/** One answer an area, asked for again once it is `ttl` old; those who ask meanwhile wait for the same request. */
export class Kept<T> {
  private m = new Map<string, { t: number; v?: T; busy?: Promise<T> }>();
  constructor(private ttl: number | ((v: T) => number), /** an answer this old is still better than none */ private stale: number, private most = 200) {}
  async of(key: string, make: () => Promise<T>, now = Date.now()): Promise<T> {
    let e = this.m.get(key); if (!e) { this.m.set(key, (e = { t: 0 })); if (this.m.size > this.most) this.m.delete(this.m.keys().next().value!); }
    if (e.v !== undefined && now - e.t < (typeof this.ttl === 'number' ? this.ttl : this.ttl(e.v))) return e.v;
    const k = e; k.busy ??= make().then((v) => { k.v = v; k.t = Date.now(); return v; }).finally(() => { k.busy = undefined; });
    try { return await k.busy; } catch (err) { if (k.v !== undefined && now - k.t < this.stale) return k.v; throw err; }
  }
}
