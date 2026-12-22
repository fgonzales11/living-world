import { MPS_PER_KNOT } from '../../core/plain.ts';
import type { Entity } from '../../../../shared/model.ts';

/** What a ship says of itself over AIS, and how the map shows it. Knows nothing of the city in use. */
export interface Static { name?: string; type?: number; length?: number; beam?: number; dest?: string; call?: string; imo?: number; draught?: number; t?: number;
  /** metres from the antenna, whose position is the one sent, to the ship's bow, stern, port and starboard sides */ ant?: [number, number, number, number] }
export interface Fix { mmsi: string; lat: number; lon: number; sog?: number; cog?: number; hdg?: number; nav?: number; t: number }

const NAV: Record<number, string> = {
  0: 'Under way', 1: 'At anchor', 2: 'Not under command', 3: 'Restricted maneuverability', 4: 'Constrained by draft', 5: 'Moored',
  6: 'Aground', 7: 'Fishing', 8: 'Under sail', 11: 'Towing astern', 12: 'Pushing ahead or towing alongside', 14: 'Distress beacon active',
};
const BOXES = /^(MSC|MAERSK|COSCO|EVER |OOCL|CMA CGM|ZIM|ONE |YM |HAPAG|APL |HMM)/;

/** Among the longest cargo ships only those for containers are slender: a bulk carrier of 300 m is 50 m wide, and none passes 365 m. */
const boxy = (len: number, beam?: number) => len > 365 || (len >= 270 && !!beam && len / beam > 6.8);

/** Ship-and-cargo type (ITU-R M.1371) to the renderer's classes. */
export function shipClass(s: Static): { class: string; kindName: string } {
  const t = s.type ?? 0, len = s.length ?? 0, n = s.name ?? '';
  if (t === 30) return { class: 'fishing', kindName: 'Fishing vessel' };
  if (t === 31 || t === 32) return { class: 'tug', kindName: 'Towing vessel' };
  if (t === 33) return { class: 'other', kindName: 'Dredger' };
  if (t === 34) return { class: 'other', kindName: 'Dive vessel' };
  if (t === 35) return { class: 'other', kindName: 'Military vessel' };
  if (t === 36) return { class: 'sailing', kindName: 'Sailing vessel' };
  if (t === 37) return { class: 'pleasure', kindName: 'Pleasure craft' };
  if (t >= 40 && t <= 49) return { class: 'ferry', kindName: 'High-speed craft' };
  if (t === 50) return { class: 'pilot', kindName: 'Pilot boat' };
  if (t === 51) return { class: 'other', kindName: 'Search and rescue vessel' };
  if (t === 52) return { class: 'tug', kindName: 'Tug' };
  if (t === 55) return { class: 'other', kindName: 'Law enforcement vessel' };
  if (t === 58) return { class: 'other', kindName: 'Medical transport' };
  if (t >= 60 && t <= 69) return len >= 150 ? { class: 'cruise', kindName: 'Cruise ship' } : { class: 'passenger', kindName: 'Passenger vessel' };
  if (t >= 70 && t <= 79) return len >= 130 && (BOXES.test(n) || boxy(len, s.beam)) ? { class: 'container', kindName: 'Container ship' } : { class: 'cargo', kindName: 'Cargo ship' };
  if (t >= 80 && t <= 89) return { class: 'tanker', kindName: 'Tanker' };
  return { class: /^(R\/?V|RV) /.test(n) ? 'research' : 'other', kindName: t >= 90 ? 'Vessel' : 'Vessel (type not reported)' };
}

/** The longest there is of a class, metres, with a little to spare: a tug that says 200 m has counted the barges it pushes. */
const LONGEST: Record<string, number> = { tug: 75, pilot: 45, fishing: 145, sailing: 145, pleasure: 185, passenger: 240, ferry: 240, research: 170 };
/**
 * The size a ship reports, or nothing where it cannot be true. Crews type these numbers in: some leave zeros, some leave
 * the largest the field holds (1,022 m by 126 m). No ship afloat is longer than about 400 m or wider than about 75 m
 * but for a few platforms, and none is nearly as wide as it is long.
 */
export function shipSize(length?: number, beam?: number, cls = 'other'): { length?: number; beam?: number } {
  const L = length && length >= 3 && length <= (LONGEST[cls] ?? 405) && !(cls === 'pleasure' && length > 60 && !beam) ? length : undefined; // 13.0 m typed as 130
  return { length: L, beam: L && beam && beam >= 1 && (beam <= 75 || (L > 350 && beam <= 124)) && L / beam >= 1.6 && L / beam <= 14 ? beam : undefined };
}

/** The middle of the hull. The position a ship sends is its antenna's, on a large ship as much as 150 m from there. */
export function middle(lat: number, lon: number, hdg: number | undefined, st: Static): [number, number] {
  const [bow, stern, port, star] = st.ant ?? []; if (hdg == null || !st.length || !bow || !stern || !port || !star) return [lat, lon]; // a zero says the place is not known
  const fwd = (bow - stern) / 2, right = st.beam ? (star - port) / 2 : 0, h = (hdg * Math.PI) / 180;
  return [lat + (fwd * Math.cos(h) - right * Math.sin(h)) / 111200, lon + (fwd * Math.sin(h) + right * Math.cos(h)) / (111200 * Math.cos((lat * Math.PI) / 180))];
}

/** Position + static → entity. Small private boats are shown, but neither named nor numbered. `id` must not give the ship's number away. */
export function vessel(f: Fix, given: Static, source: string, id: string): Entity | undefined {
  if (!/^[2-7]\d{8}$/.test(f.mmsi)) return; // ships only: no shore stations, aids, SAR aircraft or beacons
  const c = shipClass({ ...given, ...shipSize(given.length, given.beam) }), st = { ...given, ...shipSize(given.length, given.beam, c.class) };
  const priv = (c.class === 'pleasure' || c.class === 'sailing' || !st.type) && !((st.length ?? 0) >= 24);
  const still = f.nav === 1 || f.nav === 5 || (f.sog ?? 0) < 0.3, knots = f.sog != null && f.sog < 102 ? f.sog : undefined;
  const hdg = f.hdg != null && f.hdg < 360 ? f.hdg : f.cog != null && f.cog < 360 && (knots ?? 0) > 0.5 ? f.cog : undefined;
  const [lat, lon] = middle(f.lat, f.lon, hdg, st);
  return {
    id: `${source}:${id}`,
    kind: 'vessel', source, basis: 'observed', label: priv || !st.name ? c.kindName : nice(st.name),
    lat, lon, heading: hdg, speed: knots == null ? undefined : knots * MPS_PER_KNOT, t: f.t,
    expires: f.t + (still ? 60 : 12) * 60e3,
    props: {
      class: c.class, type: c.kindName, status: f.nav != null ? NAV[f.nav] : undefined, length: st.length, beam: st.beam,
      ...(priv ? {} : { mmsi: f.mmsi, imo: st.imo, call: st.call, dest: st.dest ? nice(st.dest) : undefined, draft: st.draught }),
    },
  };
}
/** AIS text is upper case, @-padded and free-form. */
export const clean = (s: unknown) => String(s ?? '').replace(/@+.*$/, '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim() || undefined;
export const nice = (s: string) => s.toLowerCase().replace(/(^|[\s.(/>-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Msc|Cma|Cgm|Usns|Uscgc|Rv|Ii|Iii|Iv|Us)\b/g, (x) => x.toUpperCase());

