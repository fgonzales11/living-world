/** Reads the map of a square (raw.ts) off the page's own thread: unpacking the tiles of a city takes half a second or more, which a ride would feel. */
import { fetchTown, type Ask } from './raw.ts';

const post = postMessage as unknown as (m: unknown) => void;
onmessage = async (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data;
  try { const town = await fetchTown({ ...ask, log: (s) => post({ id, say: s }) }); post({ id, town }); } catch (err) { post({ id, error: String((err as Error)?.message ?? err) }); }
};
