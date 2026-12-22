/** Display modes. A mode is plain data: what the last image pass does and what the page wears around it. */
export type ModeId = 'default' | 'wireframe';
export interface EdgeLook {
  /** line and backdrop colours, as shown on screen (0..1) */
  line: [number, number, number]; back: [number, number, number];
  /** how much of the lit scene still shows through the lines */
  keep: number;
}
export interface RenderMode {
  id: ModeId;
  /** draw surface edges from the depth buffer in place of the shaded image */
  edges: EdgeLook | null;
  /** scanlines over the page */
  overlay: boolean;
  /** fixed-width type in the details panel */
  mono: boolean;
}
export const MODES: Record<ModeId, RenderMode> = {
  default: { id: 'default', edges: null, overlay: false, mono: false },
  wireframe: { id: 'wireframe', edges: { line: [0.2, 1, 0.42], back: [0, 0.016, 0.006], keep: 0.22 }, overlay: true, mono: true },
};
/** Seconds to fade a mode in and out. */
export const MODE_FADE = { in: 0.7, out: 0.45 };
/**
 * Basemaps: how the map itself is drawn. 'cyberpunk' is the same city at night in neon, whatever the hour. 'futuristic' is a night
 * city too: amber windows and streets under a navy sky, with gardens on the roofs, screens on the towers and a raised line of light
 * through the streets (futuristic.ts builds those three). 'matrix' is black and green, its walls written in falling code (matrix.ts).
 * 'holo' is a projection of the city: dark glass with every edge a line of cyan light (holo.ts).
 */
export const BASEMAPS = ['natural', 'cyberpunk', 'futuristic', 'matrix', 'holo'] as const;
export type Basemap = (typeof BASEMAPS)[number];
export const BASEMAP_NAME: Record<Basemap, string> = { natural: 'Natural', cyberpunk: 'Cyberpunk', futuristic: 'Futuristic', matrix: 'Matrix', holo: 'Holo' };
/** What the settings panel says about each. */
export const BASEMAP_NOTE: Record<Basemap, string> = {
  natural: 'The city as it looks, by the real sun and weather.',
  cyberpunk: 'The same city in neon. It is night here at every hour; weather still shows.',
  futuristic: 'The same streets and buildings on a night to come. The roof gardens, the screens and the raised transit line are imagined.',
  matrix: 'The same city in black and green, its towers written in falling code. It is night here at every hour.',
  holo: 'The same city as a hologram: every building drawn in its own edges, on dark ground. It is night here at every hour.',
};
export const isBasemap = (v: unknown): v is Basemap => BASEMAPS.includes(v as Basemap);
