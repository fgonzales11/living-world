// The model of typical traffic (web/street/src/flow.js) is plain JavaScript; what the map takes from it is named here.
declare module '*/street/src/flow.js' {
  export interface Moment { year: number; month: number; day: number; dow: number; hour: number }
  export interface Place { lat: number; lon: number; country: string; region: string; city: string | null; known: boolean; center: { lat: number; lon: number; r: number } }
  export interface Lane { flow: number; speed: number; free: number; density: number; busy: number }
  export type Road = 'highway' | 'arterial' | 'street';
  export interface Flow extends Record<Road, Lane> { inward: number; trucks: number; buses: number; taxis: number; twowheel: number; level: 'light' | 'moderate' | 'busy' | 'heavy'; holiday: string | null; day: 'work' | 'free' | 'rest' }
  export function placeFor(p: { lat?: number; lon?: number; country?: string; tz?: string }): Place;
  export function momentAt(t: number, tz?: string): Moment;
  export function onDay(year: number, month: number, day: number, hour: number): Moment;
  export function flowAt(place: Place, w: Moment, weather?: string): Flow;
  export function roadAt(flow: Flow, road: Road, away?: number, way?: number): Lane;
  export function hireAt(flow: Flow, away?: number): { all: number; marked: number };
  export function say(flow: Flow, w: Moment): string;
}
declare module '*/street/src/town-flow.js' { export const CABS: Record<string, string>; export type Day = [year: number, month: number, day: number]; export function dayFor(date: Day, season: string | null, lat: number): Day; }
