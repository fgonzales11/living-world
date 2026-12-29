/** Weather alerts in force over a place in the United States, from the National Weather Service. Public domain. */
import type { CityEvent } from '../../../../shared/model.ts';
import { ts } from '../../core/plain.ts';
import { Failed, Kept, type Area } from '../area.ts';
import type { Feed } from './kinds.ts';

export const ALERTS = 'nws-alerts';
const RANK: Record<string, 0 | 1 | 2 | 3> = { Extreme: 3, Severe: 3, Moderate: 2, Minor: 1, Unknown: 1 };
const tidy = (s: unknown, most: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > most ? t.slice(0, t.lastIndexOf(' ', most)) + '…' : t; };
/** The Service writes "* WHAT...South winds. * WHERE...The Bay Area.": made plain, without the where and when, which the panel gives on their own. */
export const plainly = (s: unknown, event = '') => {
  // one text can serve several alerts ("For the High Surf Advisory, large waves. For the Coastal Flood Watch, ..."): each is told its own part
  const own = (t: string) => { const all = t.split(/(?:^| )For the (?=[A-Z][A-Za-z ]+, )/).map((x) => x.trim()), mine = all.find((x) => x.startsWith(event + ', ')); return event && mine ? mine.slice(event.length + 2) : t.trim(); };
  const parts = String(s ?? '').replace(/\s+/g, ' ').split(/\* ([A-Z][A-Z /&-]+)\.\.\./); let out = parts[0].trim(); for (let i = 1; i < parts.length; i += 2) if (!/^(WHERE|WHEN)$/.test(parts[i])) out += (out ? ' ' : '') + (parts[i] === 'WHAT' ? '' : parts[i][0] + parts[i].slice(1).toLowerCase() + ': ') + own(parts[i + 1]); return out;
};

export function alerts(d: any, area: Area, now: number): CityEvent[] {
  if (!Array.isArray(d?.features)) throw new Failed(502, 'The Weather Service sent something unexpected');
  const out = new Map<string, CityEvent>();
  for (const f of d.features) {
    const p = f?.properties; if (!p?.event || p.status !== 'Actual' || p.messageType === 'Cancel') continue;
    const end = ts(p.ends) ?? ts(p.expires), start = ts(p.onset) ?? ts(p.effective); if (end && end <= now) continue;
    const e: CityEvent = {
      id: `${ALERTS}:${p.id ?? f.id}`, kind: /flood/i.test(p.event) ? 'flood' : 'weather-alert', source: ALERTS, title: String(p.event), detail: tidy(plainly(p.description, p.event), 700) + (p.instruction ? ' ' + tidy(p.instruction, 300) : ''),
      // it holds for a county or a forecast zone, so it stands over the middle of the map and says where it holds
      lat: area.lat, lon: area.lon, place: tidy(p.areaDesc, 160), t: ts(p.sent) ?? now, start, end, severity: RANK[p.severity] ?? 1, basis: p.certainty === 'Observed' ? 'observed' : 'estimated', url: 'https://www.weather.gov/', expires: end, props: { certainty: p.certainty },
    };
    // the same alert for the next county over is one alert here
    const k = e.title + '|' + e.start + '|' + e.end; if ((out.get(k)?.t ?? 0) < e.t) out.set(k, e);
  }
  // several in force stand side by side, half a kilometre apart, the most severe in the middle
  return [...out.values()].sort((a, b) => b.severity - a.severity).map((e, i) => ({ ...e, lon: area.lon + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5) / (111.2 * Math.cos((area.lat * Math.PI) / 180)) }));
}
const kept = new Kept<any>(2 * 60e3, 20 * 60e3);
export const hazards: Feed = async (area, _env, get) => {
  const now = Date.now(), at = `${area.lat},${area.lon}`, events = alerts(await kept.of(at, () => get(`https://api.weather.gov/alerts/active?point=${at}`, { accept: 'application/geo+json' })), area, now);
  return { now, events, text: events.length ? [...new Set(events.map((e) => e.title))].join(' · ') : 'No alerts in force here' };
};
