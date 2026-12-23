/**
 * The towers and cables of a suspension or cable-stayed bridge at a town's square, worked out as for the map (stream/cables.ts). The street view
 * gives its bridges heights of its own, lower than the map's, so everything is handed over as heights above the deck (street/src/hung-bridges.js).
 */
import { makeFrame } from '../stream/frame.ts';
import { Source } from '../stream/source.ts';
import { Ground, makeFields } from '../stream/field.ts';
import { Builder } from '../stream/build.ts';
import { decode } from '../stream/decode.ts';
import type { Paint } from '../stream/cables.ts';

const HEX: Record<Paint, string> = { steel: '#a9adad', vermilion: '#c4472b', amber: '#d9a83a', skyblue: '#8eb4d2', palegreen: '#7f9f86', offwhite: '#e6e3dc', granite: '#b9ae97', darksteel: '#55585b' };
export interface HungTown { mesh: { color: string; /** x, height over the deck, z, the x and z of the deck it is over, and that deck's height above the sea on the map */ v: number[]; i: number[] }[]; towers: Set<string> }
const r2 = (v: number) => Math.round(v * 100) / 100;
/** How far from the middle of the square a bridge is still drawn. */
const REACH = 1100;

export async function hungAbout(lat: number, lon: number, size: number): Promise<HungTown | null> {
  if (typeof OffscreenCanvas === 'undefined') return null; const f = makeFrame(lat, lon, 4), src = new Source(f, 60), h = size / 2;
  // most squares have no such bridge, and are done with here
  const near = await src.hung([-h, -h, h, h]); if (!near.span.some((s) => s.pts.some(([x, n]) => Math.abs(x) < 3000 && Math.abs(n) < 3000))) return null;
  const { fields } = await makeFields(f, src, decode), { mesh, towers } = await new Builder(f, new Ground(f, fields), src).rigsAbout(0, 0, size, REACH); if (!mesh.length) return null;
  return { towers: new Set(towers), mesh: mesh.map((m) => { const v: number[] = []; for (let k = 0; k < m.v.length; k += 6) v.push(r2(m.v[k]), r2(m.v[k + 2]), r2(-m.v[k + 1]), r2(m.v[k + 3]), r2(-m.v[k + 4]), r2(m.v[k + 5])); return { color: HEX[m.paint], v, i: m.i }; }) };
}
