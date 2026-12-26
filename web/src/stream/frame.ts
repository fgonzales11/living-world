/**
 * The frame of a place made in the browser: the same local metric frame the bake uses (tools/bake/geo.py), about a point
 * chosen when the page opens. x is metres east and n metres north of the centre; the engine's z is -n.
 */
export const TILE = 1000, CELL = TILE / 32, Q = 16;
/** How many cells of the grid of piers and beaches go to a side of one of the height grid's (some 8 m each). */
export const PIER = 4;
export interface Frame {
  lat0: number; lon0: number; mLat: number; mLon: number;
  /** half the frame's width, in whole kilometres: tiles run from -half to half - 1 each way */
  half: number;
  gx0: number; gn0: number; gw: number; gh: number;
  /** the frame's edges, metres */
  x0: number; n0: number; x1: number; n1: number;
}
export function makeFrame(lat0: number, lon0: number, half: number): Frame {
  const p = (lat0 * Math.PI) / 180;
  const mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), mLon = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  const e = half * TILE;
  return { lat0, lon0, mLat, mLon, half, gx0: -e, gn0: -e, gw: 2 * half * 32 + 1, gh: 2 * half * 32 + 1, x0: -e, n0: -e, x1: e, n1: e };
}
export const toLon = (f: Frame, x: number) => x / f.mLon + f.lon0, toLat = (f: Frame, n: number) => n / f.mLat + f.lat0;
export const toX = (f: Frame, lon: number) => (lon - f.lon0) * f.mLon, toN = (f: Frame, lat: number) => (lat - f.lat0) * f.mLat;

// Web Mercator tiles, as fractions of a tile
export const lonToTx = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
export const latToTy = (lat: number, z: number) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };
export const txToLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const tyToLat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
export type Box = [x0: number, n0: number, x1: number, n1: number];
/** The Mercator tiles of zoom z that a box of the frame touches. */
export function tilesOf(f: Frame, b: Box, z: number): [number, number][] {
  const X0 = Math.floor(lonToTx(toLon(f, b[0]), z)), X1 = Math.floor(lonToTx(toLon(f, b[2]), z)), Y0 = Math.floor(latToTy(toLat(f, b[3]), z)), Y1 = Math.floor(latToTy(toLat(f, b[1]), z)), out: [number, number][] = [];
  for (let x = X0; x <= X1; x++) for (let y = Y0; y <= Y1; y++) out.push([x, y]);
  return out;
}
/** The box of one Mercator tile in the frame, metres, without the tile's buffer. */
export function boxOf(f: Frame, z: number, x: number, y: number): Box { return [toX(f, txToLon(x, z)), toN(f, tyToLat(y + 1, z)), toX(f, txToLon(x + 1, z)), toN(f, tyToLat(y, z))]; }
