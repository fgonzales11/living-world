/** Where there is water round about a square, past its edge: one letter for every ten metres, so that nothing is built in the sea out there and the shore runs on as it does on the map. */
import { Grid, fillPolygon, type Pt } from '../../street/src/geo.js';

/** rows: '1' where the middle of a cell lies in water; shore: how much of each cell is water, from '0' to '9', so that the shoreline out there can be drawn as a line and not in steps of ten metres. */
export interface Outside { cell: number; n: number; reach: number; rows: string; shore?: string }
export function outsideMask(half: number, reach: number, water: Pt[][][], built: Pt[][][], cell = 10): Outside | null {
  if (!water.length) return null;
  const g = new Grid((half + reach) * 2, cell); for (const w of water) fillPolygon(g, w, 1); for (const b of built) fillPolygon(g, b, 0);
  let any = false, rows = ''; for (let r = 0; r < g.n; r++) { let s = ''; for (let c = 0; c < g.n; c++) { const v = g.data[r * g.n + c]; if (v) any = true; s += v ? '1' : '0'; } rows += s; }
  if (!any) return null;
  const F = 4, fine = new Grid((half + reach) * 2, cell / F); for (const w of water) fillPolygon(fine, w, 1); for (const b of built) fillPolygon(fine, b, 0);
  let shore = ''; for (let r = 0; r < g.n; r++) { let s = ''; for (let c = 0; c < g.n; c++) { let sum = 0; for (let j = r * F; j < Math.min(fine.n, r * F + F); j++) for (let i = c * F; i < Math.min(fine.n, c * F + F); i++) sum += fine.data[j * fine.n + i]; s += Math.round(9 * sum / (F * F)); } shore += s; }
  return { cell, n: g.n, reach, rows, shore };
}
