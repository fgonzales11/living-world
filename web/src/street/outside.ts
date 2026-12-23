/** Where there is water round about a square, past its edge: one letter for every ten metres, so that nothing is built in the sea out there and the shore runs on as it does on the map. */
import { Grid, fillPolygon, type Pt } from '../../street/src/geo.js';

export interface Outside { cell: number; n: number; reach: number; rows: string }
export function outsideMask(half: number, reach: number, water: Pt[][][], built: Pt[][][], cell = 10): Outside | null {
  if (!water.length) return null;
  const g = new Grid((half + reach) * 2, cell); for (const w of water) fillPolygon(g, w, 1); for (const b of built) fillPolygon(g, b, 0);
  let any = false, rows = ''; for (let r = 0; r < g.n; r++) { let s = ''; for (let c = 0; c < g.n; c++) { const v = g.data[r * g.n + c]; if (v) any = true; s += v ? '1' : '0'; } rows += s; }
  return any ? { cell, n: g.n, reach, rows } : null;
}
