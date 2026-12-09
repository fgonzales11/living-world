import { defineAdapter, distM, localTime, plain } from '../../../../server/src/core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import { BOUNDS, inBounds, type CityEvent } from '../../../../shared/model.ts';

/**
 * Power outages on Duke Energy's distribution lines, from the feature service the company publishes for local operation
 * centres ("Public, please cite Duke Energy. Data not for resale."). It rewrites the whole table about every 20 minutes:
 * a point for each outage with the customers affected, the cause, the crew's status and the time power is expected back;
 * an outline of the area for some; and a count for each county. Times are wall-clock Eastern, which is this city's zone.
 *
 * Most outages are one or two customers, so a point would stand on somebody's house: every outage is placed to about a
 * block (three decimals), and its outline is drawn only when ten customers or more are out.
 */
const BASE = 'https://services3.arcgis.com/oX5r75R7mapdoI2F/arcgis/rest/services/Duke_Energy_Distribution_Outages_Public/FeatureServer';
const BOX = `geometry=${BOUNDS.west},${BOUNDS.south},${BOUNDS.east},${BOUNDS.north}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outSR=4326&f=json`;
const COUNTIES = ['PICKENS', 'OCONEE', 'ANDERSON'], HOUR = 3600e3, SOURCE = 'duke-outages', MAX = 300, AREA_FROM = 10, COUNTY_FROM = 50;
const CREW: Record<string, string> = { assigned: 'A crew is assigned', dispatched: 'A crew has been sent', enroute: 'A crew is on the way', onsite: 'A crew is on site', arrived: 'A crew is on site' };
const clock = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, hour: 'numeric', minute: '2-digit' }), day = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'long' });
const n = (v: number) => v.toLocaleString('en-US'), customers = (v: number) => `${n(v)} customer${v === 1 ? '' : 's'}`;
/** "6:45 PM", with the day when it is not today. */
const when = (t: number, now: number) => (day.format(t) === day.format(now) && Math.abs(t - now) < 24 * HOUR ? '' : day.format(t) + ' ') + clock.format(t);
/** "Planned Outage / OH - Distribution System Upgrades" → "distribution system upgrades"; "Planned (IEEE)" says no more than planned. */
function cause(v: unknown): { planned: boolean; text: string } {
  const s = plain(v, 120), planned = /^planned/i.test(s);
  const text = s.split(' / ').at(-1)!.replace(/^(OH|UG) - /, '').replace(/^planned( outage)?\s*(\(IEEE\))?$/i, '').replace(/^(unknown|other) cause$/i, '').trim();
  return { planned, text: text.toLowerCase() };
}
interface Row { attributes: Record<string, any>; geometry?: { x?: number; y?: number; rings?: number[][][] } }

export default defineAdapter({
  id: SOURCE,
  intervalMs: 10 * 60e3,
  staleAfterMs: 75 * 60e3,
  async poll(ctx) {
    const [pts, areas, counties] = await Promise.all([
      ctx.json<{ features?: Row[]; error?: { message?: string } }>(`${BASE}/0/query?where=1%3D1&outFields=START_TIME,ETR,CAUSE,CREW_STATUS,AFFECTED_CUSTOMERS,last_edited_date&${BOX}`),
      ctx.json<{ features?: Row[] }>(`${BASE}/2/query?where=AFFECTED_CUSTOMERS%3E%3D${AREA_FROM}&outFields=START_TIME,AFFECTED_CUSTOMERS&geometryPrecision=4&${BOX}`),
      ctx.json<{ features?: Row[] }>(`${BASE}/1/query?where=${encodeURIComponent(`STATE_NAME='SOUTH CAROLINA' AND COUNTY_NAME IN (${COUNTIES.map((c) => `'${c}'`).join(',')})`)}&outFields=COUNTY_NAME,CUSTOMER_SERVED,CUSTOMER_OUT,PERCENT_OUT,last_edited_date&returnGeometry=false&f=json`),
    ]);
    if (!pts.features || !counties.features) throw new Error('Duke Energy outage service: ' + (pts.error?.message ?? 'no features in the answer'));
    const now = Date.now(), asOf = Math.max(0, ...[...pts.features, ...counties.features].map((f) => Number(f.attributes.last_edited_date) || 0));
    if (!asOf || now - asOf > 2 * HOUR) { ctx.setEvents([]); throw new Error(`Duke Energy has not refreshed its outages since ${asOf ? new Date(asOf).toISOString() : 'an unknown time'}`); }
    const out: CityEvent[] = [], seen = new Set<string>();
    const rows = pts.features.filter((f) => f.attributes.AFFECTED_CUSTOMERS >= 1 && f.geometry && inBounds(f.geometry.y!, f.geometry.x!)).sort((a, b) => b.attributes.AFFECTED_CUSTOMERS - a.attributes.AFFECTED_CUSTOMERS).slice(0, MAX);
    for (const { attributes: a, geometry: g } of rows) {
      const lat = +g!.y!.toFixed(3), lon = +g!.x!.toFixed(3), k: number = a.AFFECTED_CUSTOMERS, start = localTime(String(a.START_TIME ?? '')), etr = localTime(String(a.ETR ?? ''));
      const id = `${SOURCE}:${String(a.START_TIME ?? '').replace(/\D/g, '')}:${lat},${lon}`; if (seen.has(id)) continue; seen.add(id);
      const c = cause(a.CAUSE), crew = CREW[String(a.CREW_STATUS ?? '').toLowerCase()];
      // the outline Duke drew for this outage: same start, same count, and it lies around the point
      const ring = k >= AREA_FROM ? (areas.features ?? []).find((f) => f.attributes.START_TIME === a.START_TIME && f.attributes.AFFECTED_CUSTOMERS === k && f.geometry?.rings?.[0]?.some(([x, y]) => distM(y, x, g!.y!, g!.x!) < 2000))?.geometry?.rings?.[0] : undefined;
      const bits = [c.planned ? (c.text ? `Planned work: ${c.text}` : 'Planned work') : c.text && `Cause: ${c.text}`, crew, etr && (etr > now ? `Duke Energy expects power back by ${when(etr, now)}` : `Power was expected back by ${when(etr, now)}`)].filter(Boolean);
      out.push({
        id, kind: 'power-outage', source: SOURCE, basis: 'observed', t: asOf, start, lat, lon,
        title: `${c.planned ? 'Planned outage' : 'Power outage'}: ${customers(k)} without power`, detail: bits.length ? bits.join('. ') + '.' : undefined,
        severity: k >= 2000 ? 3 : k >= 200 ? 2 : k >= 20 ? 1 : 0, expires: asOf + 90 * 60e3, url: 'https://outagemap.duke-energy.com/',
        props: { customers: k, utility: 'Duke Energy', ...(c.text ? { cause: c.text } : {}), ...(crew ? { status: crew } : {}), ...(etr ? { restore: when(etr, now) } : {}), ...(ring ? { polygon: ring.map(([x, y]) => [y, x]) } : {}) },
      });
    }
    for (const { attributes: a } of counties.features) {
      const k: number = a.CUSTOMER_OUT, served: number = a.CUSTOMER_SERVED, name = String(a.COUNTY_NAME).toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()); if (!(k >= COUNTY_FROM)) continue;
      out.push({
        id: `${SOURCE}:county:${name}`, kind: 'power-outage', source: SOURCE, basis: 'observed', t: asOf, place: `${name} County`,
        title: `${name} County: ${customers(k)} of Duke Energy without power`, detail: served ? `${(100 * k / served).toFixed(k / served < 0.1 ? 1 : 0)}% of the ${n(served)} customers Duke Energy serves in the county.` : undefined,
        severity: k > 20000 ? 3 : k > 2000 ? 2 : k > 200 ? 1 : 0, expires: asOf + 90 * 60e3, url: 'https://outagemap.duke-energy.com/', props: { customers: k, utility: 'Duke Energy' },
      });
    }
    ctx.setEvents(out);
  },
});
