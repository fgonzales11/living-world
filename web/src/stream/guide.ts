/**
 * The guided tour of a place the site knows (stops.ts), put on the map in view: the landmarks that fall on it as a tour
 * (live/tours.ts), as views under Places, which ambient mode goes through too, and as names on the map that the search finds.
 */
import type { Pose } from '../engine/camera.ts';
import type { Tour, TourStop } from '../live/tours.ts';
import { makeFrame, toN, toX } from './frame.ts';
import { FLIGHT, GUIDES } from './stops.ts';

export interface Shown { tour: Tour; views: [string, Partial<Pose>][]; poi: { n: string; k: string; x: number; y: number; w: number; a: number }[] }

/** Stands on the hill in letters of its own (sign.ts), so the search finds it but no label is laid over it. */
export const SIGN = 'Hollywood Sign';
/** How near the middle of the map a guide's own middle has to be, and how far inside the map's edge a stop has to be, metres. */
const NEAR = 5000, MARGIN = 900, TILT = 24;

export function guideFor(lat: number, lon: number, half: number): Shown | null {
  const f = makeFrame(lat, lon, half), off = (g: { lat: number; lon: number }) => Math.hypot(toX(f, g.lon), toN(f, g.lat));
  const g = Object.entries(GUIDES).sort((a, b) => off(a[1]) - off(b[1]))[0]; if (off(g[1]) > NEAR) return null;
  const stops: TourStop[] = [], views: Shown['views'] = [], poi: Shown['poi'] = [], reach = half * 1000 - MARGIN;
  for (const s of g[1].stops) {
    if (s === FLIGHT) { stops.push({ n: 'A plane overhead', x: 0, z: 0, p: { dist: 5200, az: 20, tilt: 22 }, live: 'plane', t: 'This stop follows a plane that is over the map now. There is none at the moment. If one comes, the camera will go to it.' }); continue; }
    const [n, kind, la, lo, dist, az, t, tilt = TILT] = s, x = Math.round(toX(f, lo)), y = Math.round(toN(f, la)); if (Math.max(Math.abs(x), Math.abs(y)) > reach) continue;
    const p = { dist, az, tilt }; stops.push({ n, x, z: -y, t, p }); views.push([n, { x, z: -y, ...p }]); poi.push({ n, k: 'tour=' + kind.toLowerCase(), x, y, w: n === SIGN ? 0 : 2, a: 1e5 });
  }
  if (views.length < 3) return null;
  return { tour: { id: g[0], title: 'Guided tour', about: '', credit: '', paced: true, stops }, views, poi };
}
