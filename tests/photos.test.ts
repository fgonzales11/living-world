import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTOS, photosFor, sourcesAt, square, topOf } from '../web/src/stream/photos.ts';
import { isBlank } from '../web/src/stream/imagery.ts';
import { latToTy, lonToTx } from '../web/src/stream/frame.ts';

// read, not imported: the server's image is type-checked without tools/
const places = JSON.parse(readFileSync(new URL('../tools/live_places.json', import.meta.url), 'utf8')) as { name: string; lat: number; lon: number }[];
const ids = (lat: number, lon: number) => photosFor(lat, lon).map((p) => p.id);
describe('aerial photographs', () => {
  it('has a source at every zoom the map draws, in every place the site keeps', () => {
    for (const p of places) { const l = photosFor(p.lat, p.lon); for (const z of [12, 14]) expect(sourcesAt(l, z).length, `${p.name} ${z}`).toBeGreaterThan(0); expect(topOf(l, 18), p.name).toBeGreaterThanOrEqual(16); }
  });
  it('takes the closest pictures from the nearest publisher', () => {
    expect(ids(40.7128, -74.006)).toEqual(['usgs', 'naip']); expect(ids(42.36, -71.06)[0]).toBe('massgis'); expect(ids(41.88, -87.63)).toEqual(['usgs', 'naip']);
    expect(ids(48.8566, 2.3522)).toEqual(['ign-fr', 'eox']); expect(ids(35.68, 139.77)).toEqual(['gsi', 'eox']); expect(ids(38.7139, -9.1394)[0]).toBe('portugal'); expect(ids(51.5, -0.12)).toEqual(['eox']);
  });
  it('never mixes tiles with pictures drawn on request in one picture', () => {
    const ny = photosFor(40.7128, -74.006); expect(sourcesAt(ny, 18).map((p) => p.id)).toEqual(['naip']); expect(sourcesAt(ny, 16).map((p) => p.id)).toEqual(['usgs']);
    const li = photosFor(38.7139, -9.1394); expect(sourcesAt(li, 12).map((p) => p.id)).toEqual(['eox']); expect(sourcesAt(li, 14).map((p) => p.id)).toEqual(['portugal']);
  });
  it('asks for the square of the tile', () => {
    const z = 14, x = Math.floor(lonToTx(13.4, z)), y = Math.floor(latToTy(52.52, z)), [w, s, e, n] = square(z, x, y), X = (13.4 * 20037508.342789244) / 180, Y = Math.log(Math.tan(Math.PI / 4 + (52.52 * Math.PI) / 360)) * 6378137;
    expect(X).toBeGreaterThanOrEqual(w); expect(X).toBeLessThan(e); expect(Y).toBeGreaterThan(s); expect(Y).toBeLessThanOrEqual(n); expect(e - w).toBeCloseTo(n - s, 3);
  });
  it('credits every source and says on what terms', () => { for (const p of PHOTOS) { expect(p.credit[0]).toBeTruthy(); expect(p.credit[1]).toMatch(/^https:/); expect(p.terms).toBeTruthy(); expect(p.url(16, 1, 2, 256)).toMatch(/^https:/); } });
  it('knows an empty tile from a picture', () => { expect(isBlank([255, 255, 255, 255])).toBe(true); expect(isBlank([0, 0, 0, 0])).toBe(true); expect(isBlank([1, 2, 1, 255])).toBe(true); expect(isBlank([255, 255, 255, 255, 90, 100, 80, 255])).toBe(false); });
});
