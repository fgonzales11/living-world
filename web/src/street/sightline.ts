/**
 * Where a plane is seen from the street, in arithmetic only: its place from what the feed says of it, which way one looks for it, whether a building stands
 * before it, and what is said of it. Drawn by overhead.ts.
 */
import type { Entity } from '../../../shared/model.ts';
import { toN, toX, type Frame } from '../stream/frame.ts';

const RAD = Math.PI / 180;
export interface Spot { x: number; y: number; z: number }
/** Where it is `age` seconds after it was heard, going on as it was: metres east, up and south in the town's frame. `base` is the height above the sea of the town's zero. */
export function spotOf(e: Entity, f: Frame, base: number, age: number): Spot {
  const v = e.speed ?? 0, h = (e.heading ?? 0) * RAD, s = Math.max(0, Math.min(25, age));
  return { x: toX(f, e.lon) + Math.sin(h) * v * s, y: (e.alt ?? 0) - base + (Number(e.props.vr ?? 0) || 0) * s, z: -toN(f, e.lat) - Math.cos(h) * v * s };
}

/** Things farther than this are drawn at this distance and as much smaller, which looks the same: what the view can draw ends at 6 km, and a plane may be 30 km away. */
export const SHELL = 3000;
export function onShell(p: Spot, eye: Spot): Spot & { k: number; far: number } {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, far = Math.hypot(dx, dy, dz), k = Math.min(1, SHELL / Math.max(1, far));
  return { x: eye.x + dx * k, y: eye.y + dy * k, z: eye.z + dz * k, k, far };
}

/** A building that may stand in the way: how high its top is, and its outline. */
export interface Wall { top: number; ring: ArrayLike<readonly number[]> }
/** Whether something stands between the eye and a plane: a wall the line of sight goes through below its top, or the ground's own horizon. */
export function hidden(p: Spot, eye: Spot, walls: readonly Wall[]): boolean {
  const dx = p.x - eye.x, dz = p.z - eye.z, flat = Math.hypot(dx, dz), rise = (p.y - eye.y) / Math.max(1, flat); if (rise < 0.008) return true;
  const ux = dx / Math.max(1, flat), uz = dz / Math.max(1, flat);
  for (const { top, ring } of walls) {
    const reach = (top - eye.y) / rise; if (reach <= 0) continue;                       // beyond this the line of sight is over its roof
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], ax = a[0] - eye.x, az = a[1] - eye.z, bx = b[0] - eye.x, bz = b[1] - eye.z, sa = ax * uz - az * ux, sb = bx * uz - bz * ux;
      if (sa > 0 === sb > 0) continue; const t = sa / (sa - sb), along = (ax + (bx - ax) * t) * ux + (az + (bz - az) * t) * uz; if (along > 0 && along < reach && along < flat) return true;
    }
  }
  return false;
}

const WAYS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const wayTo = (p: Spot, eye: Spot) => WAYS[((Math.round(Math.atan2(p.x - eye.x, eye.z - p.z) / RAD / 45) % 8) + 8) % 8];
/** What is said of a plane: its flight, its make, what it is doing or its route (from the timetable, not heard from the plane), and where to look for it. */
export function tell(e: Entity, p: Spot, eye: Spot): { name: string; more: string } {
  const q = e.props as Record<string, string | number | undefined>, km = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) / 1000, ft = Math.round((e.alt ?? 0) / 0.3048 / 100) * 100, more: string[] = [];
  if (q.typeName && q.typeName !== e.label) more.push(String(q.typeName));
  if (q.phase) more.push(String(q.phase)); else if (q.from && q.to) more.push(`${q.from} to ${q.to}`);
  if (!q.onGround) more.push(`${ft.toLocaleString('en-US')} ft`);
  more.push(`${km < 10 ? km.toFixed(1) : Math.round(km)} km to the ${wayTo(p, eye)}`);
  return { name: e.label, more: more.join(' · ') };
}

/** Which planes are drawn when there are more than `most`: only those near enough to be seen at all, the one being watched before all others, then those in the air, nearest first. One on the ground is no more than a speck beyond 2.5 km. */
export function drawn<T extends { far: number; e: { id: string; props: { onGround?: unknown } } }>(list: T[], sight: number, most: number, watched: string | null): T[] {
  const down = (t: T) => t.e.props.onGround === true, turn = (t: T) => (t.e.id === watched ? 0 : down(t) ? 2 : 1);
  return list.filter((t) => t.far < sight * 1.3 && !(down(t) && t.far > 2500)).sort((a, b) => turn(a) - turn(b) || a.far - b.far).slice(0, most);
}
