/** The page's side of town.worker.ts. Where a worker cannot be had, the map is read on the page as before. */
import { fetchTown, type Ask, type Town } from './raw.ts';

type Reply = { id: number; say?: string; town?: Town | null; error?: string };
type Wait = { log?: (s: string) => void; ok: (t: Town | null) => void; no: (e: unknown) => void };
class Broken extends Error {}
let worker: Worker | null = null, broken = false, count = 0; const waiting = new Map<number, Wait>();
function start(): Worker {
  const w = new Worker(new URL('./town.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<Reply>) => {
    const j = waiting.get(data.id); if (!j) return; if (data.say !== undefined) { j.log?.(data.say); return; }
    waiting.delete(data.id); if (data.error !== undefined) { j.no(new Error(data.error)); return; }
    if (data.town) Object.defineProperty(data.town, 'osmReady', { enumerable: false, value: Promise.resolve(data.town.osm) }); j.ok(data.town ?? null);      // (a promise does not cross from a worker)
  };
  w.onerror = w.onmessageerror = () => { broken = true; w.terminate(); worker = null; for (const j of waiting.values()) j.no(new Broken()); waiting.clear(); };
  return w;
}
export async function readTown({ log, ...ask }: Ask): Promise<Town | null> {
  if (!broken) try {
    worker ??= start(); const id = ++count; return await new Promise<Town | null>((ok, no) => { waiting.set(id, { log, ok, no }); worker!.postMessage({ id, ask }); });
  } catch (e) { if (!(e instanceof Broken) && worker) throw e; broken = true; }
  return fetchTown({ ...ask, log });
}
