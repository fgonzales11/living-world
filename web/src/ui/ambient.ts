/**
 * What ambient mode shows, and in what order. It is the one way to be shown around: the place's landmarks, each with a few words
 * about it, in turn with what is moving or happening there now, a plane, a train, a ship, an event. This file only decides what
 * comes next and for how long; the camera, the words on the screen and the buttons are in app.ts.
 */
import type { Pose } from '../engine/camera.ts';
import type { Track } from '../live/fleet.ts';

/** A view of the place: its name, how the camera looks at it, and what to know of it, when that is written down. */
export type Spot = [name: string, pose: Partial<Pose>, text?: string];
export type Now = 'plane' | 'train' | 'boat' | 'obs' | 'venue';
export type Shot = { k: 'spot'; i: number } | { k: Now; id: string };
const NOW: Now[] = ['plane', 'train', 'boat', 'obs', 'venue'];
/** How many of the last things shown are not shown again, and how many steps back are kept. */
const SEEN = 8, KEPT = 40;

/** Milliseconds a shot is held: the flight there, then time to look and to read. */
export const dwell = (s: Shot, text = '') => (s.k !== 'spot' ? 26000 : text ? 6000 + Math.max(9000, text.length * 70) : 22000);

/** The landmarks with something to say come first, in their own order, then the plain views. */
export const inTurn = (spots: Spot[]): Spot[] => [...spots.filter((s) => s[2]), ...spots.filter((s) => !s[2])];

/** The plane worth following of those reported: in the air and over the map (reach: metres from its middle to its edge), and best one landing or taking off, low and near. */
export function pickPlane<T extends Pick<Track, 'kind' | 'x' | 'y' | 'z' | 'e'>>(tracks: Iterable<T>, reach: number): T | null {
  let best: T | null = null, bs = Infinity;
  for (const t of tracks) {
    if (t.kind !== 'aircraft' || t.e.props.onGround === true || t.y < 8 || Math.max(Math.abs(t.x), Math.abs(t.z)) > reach) continue;
    const s = t.y + Math.hypot(t.x, t.z) / 10 - (/^(Landing|Taking off)/.test(String(t.e.props.phase ?? '')) ? 1500 : 0); if (s < bs) { bs = s; best = t; }
  }
  return best;
}

export class Programme {
  here: Shot | null = null; private past: Shot[] = []; private at = 0; private last: Now | null = null; private seen: string[] = [];
  /** find: something of this kind that is there now and is not among those just shown, or null */
  constructor(readonly spots: Spot[], private find: (k: Now, seen: string[]) => string | null, private rnd: () => number = Math.random) {}
  /** After a landmark something live, when there is anything; after that the next landmark, round and round. */
  next(): Shot | null {
    const s = this.here?.k === 'spot' || !this.spots.length ? this.live() ?? this.spot() : this.spot();
    if (s) { if (this.here) this.past = [...this.past, this.here].slice(-KEPT); this.here = s; } return s;
  }
  /** The shot before this one, passing over what is no longer there. The landmarks go on from the last one shown by then. */
  back(there: (s: Shot) => boolean): Shot | null {
    while (this.past.length) { const s = this.past.pop()!; if (s.k !== 'spot' && !there(s)) continue; this.here = s; const l = [...this.past, s].reverse().find((q) => q.k === 'spot'); if (l?.k === 'spot') this.at = l.i + 1; return s; }
    return null;
  }
  get canBack() { return this.past.length > 0; }
  private spot(): Shot | null { return this.spots.length ? { k: 'spot', i: this.at++ % this.spots.length } : null; }
  private live(): Shot | null {
    // in a random order, with the kind shown last only when there is no other
    const ks = NOW.map((k) => ({ k, r: this.rnd() + (k === this.last ? 1 : 0) })).sort((a, b) => a.r - b.r);
    for (const { k } of ks) { const id = this.find(k, this.seen); if (id == null) continue; this.last = k; this.seen = [...this.seen, id].slice(-SEEN); return { k, id }; }
    return null;
  }
}
