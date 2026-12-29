/**
 * What the further feeds of a map of any place have in common: bike share, public transport, water levels, weather
 * alerts and earthquakes, air quality, roads and radar. Each is one function from a square to the entities, events or
 * picture on it. answer.ts serves them beside planes, ships and cameras, and web/src/stream/more.ts asks for them.
 */
import type { CityEvent, Entity } from '../../../../shared/model.ts';
import type { Area, Env, Get } from '../area.ts';

export interface More {
  now: number;
  entities?: Entity[];
  events?: CityEvent[];
  /** a picture laid over the map: a data: address, and its west, south, east and north */
  picture?: { url: string; bounds: [number, number, number, number]; t: number };
  /** sources that did not answer although others of this feed did */
  silent?: string[];
  /** one line for the list of layers */
  text?: string;
}
/** Bytes, for the feeds that are not JSON. */
export type GetBytes = (url: string, timeoutMs?: number) => Promise<Buffer>;
export type Feed = (area: Area, env: Env, get: Get, bytes: GetBytes) => Promise<More>;
