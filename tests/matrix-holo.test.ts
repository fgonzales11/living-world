import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dress } from '../web/src/engine/futuristic.ts';
import { edges, wire } from '../web/src/engine/holo.ts';
import { SIGNS } from '../web/src/engine/matrix.ts';
import { BASEMAPS, BASEMAP_NAME, BASEMAP_NOTE, isBasemap } from '../web/src/engine/modes.ts';
import { BMesh, STYLES } from '../web/src/stream/mesh.ts';

/** A box of a building, its walls and roof written as separate faces, as a tile holds them. */
function box(H: number, r = 0.5, w = 40, d = 30) {
  const b = new BMesh(0, 0), c = [[0, 0], [w, 0], [w, d], [0, d]], v: number[] = [], i: number[] = [];
  for (let a = 0; a < 4; a++) { const p = c[a], q = c[(a + 1) % 4], o = v.length / 3; v.push(...p, -4, ...q, -4, ...q, H, ...p, H); i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const o = v.length / 3; for (const p of c) v.push(...p, H); i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  b.add(v, 0, STYLES.indexOf('modern'), r, i, H); return b.secs();
}
const segments = (l: Int16Array) => Array.from({ length: l.length / 8 }, (_, k) => [...l.subarray(k * 8, k * 8 + 8)].map((x, i) => (i % 4 === 3 ? x : x / 16)));

describe('the Matrix and Holo basemaps', () => {
  it('are offered with a name and a note', () => {
    for (const b of ['matrix', 'holo'] as const) { expect(BASEMAPS).toContain(b); expect(isBasemap(b)).toBe(true); expect(BASEMAP_NAME[b]).toBeTruthy(); expect(BASEMAP_NOTE[b]).toBeTruthy(); }
  });
  it('draws a box by its four corners and four roof edges, without diagonals or a line along the ground', () => {
    const { lines, nodes } = edges(box(60)), s = segments(lines); expect(s).toHaveLength(8);
    const up = s.filter((e) => e[1] !== e[5]), level = s.filter((e) => e[1] === e[5]); expect(up).toHaveLength(4); expect(level).toHaveLength(4);
    for (const e of up) { expect(e[0]).toBeCloseTo(e[4], 1); expect(e[2]).toBeCloseTo(e[6], 1); }
    for (const e of level) { expect(e[1]).toBeCloseTo(60, 1); expect(Math.abs(e[0] - e[4]) < 0.1 || Math.abs(e[2] - e[6]) < 0.1).toBe(true); }
    expect(Math.floor(lines[3] / 64)).toBe(60); expect(nodes).toHaveLength(16); for (let k = 1; k < 16; k += 4) expect(nodes[k] / 16).toBeCloseTo(60, 1);
  });
  it('puts points only on tall buildings', () => { const e = edges(box(9)); expect(e.lines).toHaveLength(64); expect(e.nodes).toHaveLength(0); expect(wire(box(9)).map((o) => o.userData.look)).toEqual(['wire', 'ghost']); });
  it('shows code where the futuristic basemap shows pictures, and plants no gardens', () => {
    const tree = new THREE.IcosahedronGeometry(1, 0); let n = 0;
    for (let r = 0; r < 256; r++) { const s = box(60, (r + 0.5) / 255), kinds = (code: boolean) => dress(s, tree, code).map((o) => o.userData.look), m = kinds(true); expect(m).toEqual(kinds(false).filter((k) => k === 'screen').map(() => 'code')); n += m.length; }
    expect(n).toBeGreaterThan(20);
  });
  it('has sixteen different signs that fit five by six points', () => { expect(new Set(SIGNS).size).toBe(16); for (const s of SIGNS) { expect(s).toBeGreaterThan(0); expect(s).toBeLessThan(2 ** 30); } });
});
