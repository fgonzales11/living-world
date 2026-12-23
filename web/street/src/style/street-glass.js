// The street seen in shop windows is one extra picture, taken for one wall at a time (play.js, reflectStreet). When another wall takes over, the first would lose its
// reflection and the second gain one from one frame to the next, which reads as a blink. Here the change is made by degrees: the wall in hand fades out, then the next fades in.
export const FADE = 0.3;   // seconds each way
const same = (a, b) => Math.abs(a.constant - b.constant) < 0.12 && a.normal.dot(b.normal) > 0.999;
/** @param held { plane, on, at, has } kept between frames; `wanted`: the best wall now, or null; `eye`: the camera; `now` in ms. Returns how strongly to show held.plane (0: nothing to draw). */
export function holdWall(held, wanted, eye, now) {
  const dt = held.at == null ? 0 : Math.min(0.1, Math.max(0, (now - held.at) / 1000)); held.at = now;
  if (held.has && held.plane.distanceToPoint(eye) < 0.3) held.has = false;                     // walked past it or through it: nothing of it is seen any more
  if (held.has && wanted && same(held.plane, wanted)) { held.on = Math.min(1, held.on + dt / FADE); return held.on; }
  if (held.has) held.on = Math.max(0, held.on - dt / FADE);
  if (held.has && held.on > 0) return held.on;
  held.has = !!wanted; held.on = 0; if (wanted) held.plane.copy(wanted); return 0;
}
