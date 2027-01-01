// Where the sun and the moon stand and how far the year has come (web/street/src/almanac.js) is plain JavaScript; what the map takes from it is named here.
declare module '*/street/src/almanac.js' {
  export interface Year { leaf: number; autumn: number; spring: number; grass: number }
  export const LOWEST: number; export const CHOSEN: Record<string, Year>;
  export function ramp(a: number, b: number, x: number): number;
  export function sunMoon(ms: number, lat: number, lon: number): { sun: { alt: number; az: number }; moon: { alt: number; az: number }; phase: number; illum: number };
  export function lampsAt(alt: number, gloom?: boolean): number;
  export function phenology(ms: number, lat?: number): Year;
  export function seasonOf(y: Year): 'spring' | 'summer' | 'autumn' | 'winter';
  export function momentOf(date: [number, number, number], hour: number, at?: { tz?: string | null; lon?: number }): number;
  export function clockAt(ms: number, at?: { tz?: string | null; lon?: number }): { date: [number, number, number]; hour: number };
  export interface Sky { alt: number; az: number; light: number; phase: 'night' | 'morning' | 'day' | 'evening'; dusk: number; lamps: number; gloomy: number; direction: number[] | null; sun: number[]; moon: number; moonUp: boolean }
  export function skyAt(hour: number, place: { lat: number; lon: number; date: [number, number, number]; tz?: string | null }): Sky;
}
