/**
 * California's public cameras as the maps show them: the road cameras of Caltrans and the lookout cameras of
 * ALERTCalifornia. The inventory (server/src/adapters/streets/_california-cameras.json, made by tools/camera-catalog.mjs)
 * says where each stands; this turns a line of it into what is put on a map. Nothing here asks anything of anyone, so
 * the server, the feed for any place and the page share it.
 */
import type { Entity } from './model.ts';

export type Road = [id: string, name: string, lat: number, lon: number, looking: string, still: string, video: string, road: string, place: string];
export type Lookout = [key: string, name: string, lat: number, lon: number];
export interface Catalog { caltrans: { indexedAt: string; rows: Road[] }; alertcalifornia: { indexedAt: string; attribution: string; refreshSeconds: number; rows: Lookout[] } }

export const ROADS = 'caltrans-cameras', LOOKOUTS = 'alertcalifornia-cameras';
/** Where the road cameras' video comes from, named by a map that plays it ("media"). */
export const VIDEO = 'https://wzmedia.dot.ca.gov';
const HEADING: Record<string, number> = { North: 0, East: 90, South: 180, West: 270 };

/** Could a map of this square hold any of them? The box round the state, so parts of Nevada and Oregon pass too. */
export const nearCalifornia = (lat: number, lon: number, halfKm: number) => { const a = halfKm / 111.2, o = a / Math.cos((lat * Math.PI) / 180); return lat + a > 32.5 && lat - a < 42.02 && lon + o > -124.5 && lon - o < -114.1; };

export const roadStill = ([id, , , , , still]: Road) => `https://cwwp2.dot.ca.gov/data/${id.slice(0, id.indexOf('-'))}/cctv/image/${still}/${still}.jpg`;
export const lookoutStill = ([key]: Lookout) => `https://cameras.alertcalifornia.org/public-camera-data/${key}/latest-frame.jpg`;

export function roadCamera(r: Road, t: number, expires?: number): Entity {
  const [id, name, lat, lon, looking, , video, road, place] = r;
  const props: Record<string, unknown> = { image: roadStill(r), refresh: 60, attribution: 'Caltrans', url: `https://quickmap.dot.ca.gov/?view=${lat}%2C${lon}%2C15&layers=cameras` };
  // not every camera sends video at every hour: whoever opens it tries the video and keeps the still when there is none
  if (video) props.video = `${VIDEO}/${video}/playlist.m3u8`;
  if (road) props.road = road; if (place) props.place = place; if (looking && !/looking/i.test(name)) props.looking = looking;
  return { id: `${ROADS}:${id}`, kind: 'camera', source: ROADS, basis: 'observed', label: name, lat, lon, heading: HEADING[looking], t, expires, props };
}
export function lookoutCamera(r: Lookout, by: { attribution: string; refreshSeconds: number }, t: number, expires?: number): Entity {
  const [key, name, lat, lon] = r;
  return { id: `${LOOKOUTS}:${key}`, kind: 'camera', source: LOOKOUTS, basis: 'observed', label: name, lat, lon, t, expires, props: { image: lookoutStill(r), refresh: by.refreshSeconds, attribution: by.attribution, url: 'https://cameras.alertcalifornia.org/?id=' + encodeURIComponent(key) } };
}
