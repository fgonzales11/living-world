/**
 * True in a standalone copy of the page (tools/export-html.mjs writes one): the city's tiles are inside the file and there
 * is no server behind it, so nothing live. The export marks the page's root element.
 */
export const OFFLINE = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-standalone');
/** Where a standalone copy keeps its tiles (web/src/standalone/pack.ts); nothing on the served site. */
export const cityPack = () => (globalThis as { cityPack?: { get(url: string): Promise<ArrayBuffer | null> } }).cityPack;
