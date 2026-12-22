/**
 * True in a standalone copy of the page (tools/export-html.mjs writes one): the city's tiles are inside the file and there
 * is no server behind it, so nothing live. The export marks the page's root element.
 */
export const OFFLINE = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-standalone');
/** Where a standalone copy keeps its tiles (web/src/standalone/pack.ts); nothing on the served site. */
export const cityPack = () => (globalThis as { cityPack?: { get(url: string): Promise<ArrayBuffer | null> } }).cityPack;
/**
 * True where the map is built in the browser as it is looked at (web/src/stream/): any place, with no bake and no server.
 * Such a page is also OFFLINE, since nothing live stands behind it.
 */
export const LIVE = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-live');
/** Who makes that page's tiles (web/src/stream/live.ts); nothing on a baked city. */
export const liveCity = () => (globalThis as { liveCity?: { tile(url: string): Promise<{ id: number; head: any; s: Record<string, any>; bytes: number }>; note: Record<string, number>; water?(x: number, z: number): number | null } }).liveCity;
/** What that page knows of the sky when it starts (the weather over the place, read once by web/src/stream/entry.ts). */
export const liveEnv = () => (globalThis as { __LIVE_ENV__?: { key: string; value: unknown; t: number; source: string; basis: 'estimated' }[] }).__LIVE_ENV__ ?? [];
