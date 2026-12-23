/**
 * The suspension and cable-stayed bridges of the places the site keeps tiles of (tools/live_places.json), for the page to draw their cables from:
 * web/src/stream/hung.json. Run it when a place is added or Overture's release moves on.
 *
 *   npx tsx tools/live_bridges.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFrame } from '../web/src/stream/frame.ts';
import { Source } from '../web/src/stream/source.ts';
import { onBridge } from '../web/src/stream/cables.ts';
import { packHung, type Packed } from '../web/src/stream/hung.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), slugOf = (n: string) => n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const places: { name: string; lat: number; lon: number; half?: number }[] = JSON.parse(readFileSync(join(ROOT, 'tools/live_places.json'), 'utf8')), out: Record<string, Packed> = {};
for (const p of places) {
  const f = makeFrame(p.lat, p.lon, p.half ?? 12), h = await new Source(f, 400).hung([f.x0 - 1600, f.n0 - 1600, f.x1 + 1600, f.n1 + 1600]); if (!h.span.length) continue;
  const on = onBridge(h.span); h.prop = h.prop.filter((q) => q.pts.some(([x, n]) => on(x, n, 20)));
  out[slugOf(p.name)] = packHung(f, h); console.log(p.name, h.span.length, 'pieces', h.prop.length, 'supports', [...new Set(h.span.map((s) => s.name).filter(Boolean))].join(', '));
}
writeFileSync(join(ROOT, 'web/src/stream/hung.json'), '{\n' + Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '\n}\n');
