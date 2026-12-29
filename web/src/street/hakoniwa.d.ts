// HakoniwaCity (web/street/) is plain JavaScript with no types of its own; what the bridge takes from it is named here.
declare module '*/street/src/geo.js' {
  export type Pt = [number, number];
  export function clipPolygonRect(rings: Pt[][], x0: number, z0: number, x1: number, z1: number): Pt[][] | null;
  export function clipLineRect(points: Pt[], x0: number, z0: number, x1: number, z1: number): Pt[][];
  export function mergePieces(pieces: Pt[][][]): Pt[][][];
  export function polygonArea(rings: Pt[][]): number;
  export function ringArea(ring: Pt[]): number;
  export function centroid(ring: Pt[]): Pt;
  export function pointInPolygon(x: number, z: number, rings: Pt[][]): boolean;
  export class Grid { constructor(size: number, cell: number); size: number; cell: number; n: number; data: Uint8Array; at(x: number, z: number): number; }
  export function fillPolygon(grid: Grid, rings: Pt[][], value: number): void;
  export function strokeLine(grid: Grid, points: Pt[], width: number, value: number): void;
}
declare module '*/street/src/mvt.js' {
  export interface Feature { type: 1 | 2 | 3; props: Record<string, any>; geom: any[] }
  export function decodeTile(bytes: Uint8Array, layers?: string[]): Record<string, { extent: number; features: Feature[] }>;
}
declare module '*/street/src/style/fringe.js' { export function fringeCollector(half: number): any; }
declare module '*/street/src/style/far-green.js' { export function farCollector(half: number, reach?: number): any; }
declare module '*/street/src/fetch.js' { export function makeTerrain(count: number, values: number[], source: string, link: string): any; }
declare module '*/street/src/shop-signs.js' { export function shopName(v: unknown): string; }
declare module '*/street/src/app.js' { export function boot(): Promise<void>; }
declare module '*/street/src/i18n.js' { export function getLanguage(): string; }
declare module '*/street/src/landmarks.js' { export function registerLandmarks(list: unknown[]): void; }
declare module '*/street/src/dress.js' {
  export function setDress(preset: { dress?: string } | null, region?: object): object;
  export function dress(): { japanese: boolean; side: string; words: string; country: string; mast: boolean };
  export function hand(): 1 | -1;
  export function trades(): { cell: number; words: string[] }[];
  export function words(): Record<string, unknown> | null;
}
declare module '*/street/src/boardwalk/clearing.js' {
  type P = [number, number];
  export function boardwalkIn(lat: number, lon: number, reach?: number): P | null;
  export function inTheWay(x: number, z: number): boolean;
  export function amend(props: Record<string, any>, id: unknown, rings: P[][], at: P, write?: (ring: P[]) => void): boolean;
}
declare module '*/street/src/boardwalk/model.js' {
  import type * as THREE from 'three';
  export function buildModel(o: { paint: (color: string, look: { name?: string; rough?: number; metal?: number; glow?: number }) => THREE.Material; fine?: number; night?: boolean; people?: boolean }): { group: THREE.Group; clock: number; update(dt: number): void };
}
declare module '*/street/src/boardwalk/parts.js' { export function surveyedGround(x: number, z: number): number; }
declare module '*/street/src/style/screen-pictures.js' { export const SCREEN_PICTURES: string; }
