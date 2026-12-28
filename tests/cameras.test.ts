import { describe, expect, it } from 'vitest';
import { nearCalifornia } from '../shared/cameras.ts';
import { answer } from '../server/src/feeds/answer.ts';
import { CATALOG, checkRoads, type Head } from '../server/src/feeds/cams.ts';
import { listed } from '../web/src/stream/cams.ts';

const stamp = (t: number) => new Date(t).toISOString().replace(/:/g, '-').replace(/\.\d+Z/, '_000Z');
/** Every camera answers with a picture this old. */
const all = (age = 60e3): Head => async (url) => url.includes('alertcalifornia')
  ? new Response(null, { status: 302, headers: { location: `https://cameras.alertcalifornia.org/x/${stamp(Date.now() - age)}.jpg` } })
  : new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
const ask = async (at: string, head: Head) => { const r = await answer('cams', new URLSearchParams(`at=${at}&half=12`), {}, undefined, head); return { ...r, d: JSON.parse(r.body) }; };

describe('cameras in California', () => {
  it('every city has its own, under addresses the owners publish', async () => {
    for (const [at, least] of [['37.79,-122.40', 40], ['34.05,-118.24', 100], ['32.72,-117.16', 60], ['38.58,-121.49', 60], ['36.74,-119.79', 20], ['37.34,-121.89', 20], ['36.97,-122.03', 8]] as const) {
      const { status, d } = await ask(at, all()); expect(status).toBe(200); expect(d.entities.length, at).toBeGreaterThan(least); expect(d.silent).toEqual([]);
      for (const e of d.entities) { expect(e.props.image).toMatch(/^https:\/\/(cwwp2\.dot\.ca\.gov\/data\/d\d+\/cctv\/image\/|cameras\.alertcalifornia\.org\/public-camera-data\/)/); expect(e.props.refresh).toBeGreaterThan(0); if (e.props.video) expect(e.props.video).toMatch(/^https:\/\/wzmedia\.dot\.ca\.gov\/.+\.m3u8$/); }
      expect(new Set(d.entities.map((e: any) => e.id)).size).toBe(d.entities.length);
    }
  });
  it('asks nothing for a place that has none', async () => { let n = 0; const { d } = await ask('40.71,-74.01', async () => { n++; return undefined; }); expect(d.entities).toEqual([]); expect(d.silent).toEqual([]); expect(n).toBe(0); });
  it('leaves out a camera whose picture has stopped or is gone', async () => {
    const rows = CATALOG.caltrans.rows.slice(0, 3), ages = [60e3, 5 * 3600e3]; let i = 0;
    const { ok, shown } = await checkRoads(rows, AbortSignal.timeout(5000), async (u, s, r) => (i < 2 ? all(ages[i++])(u, s, r) : new Response(null, { status: 404 })));
    expect(ok).toBe(2); expect(shown.map((e) => e.id)).toEqual(['caltrans-cameras:' + rows[0][0]]);
  });
  it('keeps a camera that could not be reached, when others could', async () => { let n = 0; const rows = CATALOG.caltrans.rows.slice(0, 10), { ok, shown } = await checkRoads(rows, AbortSignal.timeout(5000), async (u, s, r) => (n++ % 2 ? undefined : all()(u, s, r))); expect(ok).toBe(5); expect(shown).toHaveLength(10); });
  it('says which owner did not answer, and does not have that kept for long', async () => { const { d, headers } = await ask('37.80,-122.27', async (u, s, r) => (u.includes('alertcalifornia') ? undefined : all()(u, s, r))); expect(d.silent).toEqual(['alertcalifornia-cameras']); expect(d.entities.length).toBeGreaterThan(30); expect(headers['cache-control']).toContain('s-maxage=30'); });
  it('shows those there was no time to ask, once some have answered', async () => { const stop = new AbortController(), rows = CATALOG.caltrans.rows.slice(0, 40); let n = 0; const { ok, shown } = await checkRoads(rows, stop.signal, async (u, s, r) => { if (++n === 10) stop.abort(); return all()(u, s, r); }); expect(ok).toBeLessThan(20); expect(shown).toHaveLength(40); });
  it('has the same cameras to show with no feed behind the page', async () => { const w = { lat: 34.05, lon: -118.24, half: 12 }, { d } = await ask('34.05,-118.24', all()), ids = new Set(d.entities.map((e: any) => e.id)), l = listed(CATALOG, w); expect(l.length).toBeGreaterThan(100); for (const e of l) expect(ids.has(e.id)).toBe(true); });
  it('knows where to look for them', () => { expect(nearCalifornia(32.55, -117.04, 12)).toBe(true); expect(nearCalifornia(41.93, -124.2, 12)).toBe(true); expect(nearCalifornia(40.71, -74.01, 12)).toBe(false); expect(nearCalifornia(45.5, -122.7, 12)).toBe(false); for (const r of [...CATALOG.caltrans.rows.map((x) => [x[2], x[3]]), ...CATALOG.alertcalifornia.rows.map((x) => [x[2], x[3]])]) expect(nearCalifornia(r[0], r[1], 1)).toBe(true); });
});
