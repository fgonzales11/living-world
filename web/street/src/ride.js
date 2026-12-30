// How a mount goes, the motorcycle, the car and the horse: arithmetic only, so that it can be tested without a picture. heading as everywhere in play.js: x = sin, z = cos.
export const RIDE = { top: 14, boost: 20, reverse: 2.6, push: 8, brake: 15, roll: 1.6, radius: 3.1, grip: 8.5, spin: 1.9, lean: 0.62 };
/** The others: `reach` and `rear` are how far the body goes before and behind the middle, `half` half its width, `pivot` how fast it turns on the spot, `jump` its spring. */
export const RIDES = {
  motorcycle: RIDE,
  car: { top: 15, boost: 20, reverse: 4, push: 6.5, brake: 13, roll: 1.4, radius: 4.8, grip: 7.5, spin: 1.3, lean: 0.045, tilt: -0.08, reach: 1.95, rear: 1.9, half: 0.72 },
  horse: { top: 6.5, boost: 13, reverse: 1, push: 5, brake: 7, roll: 3.6, radius: 1.5, grip: 7, spin: 1.7, lean: 0.12, tilt: 0.3, reach: 1.25, rear: 0.8, half: 0.12, pivot: 1.2, jump: 5.6 },
};
/** Those that fly are in flight.js; here is only the room they need on the ground. */
RIDES.spacecar = { top: 22, boost: 34, reach: 2.75, rear: 2.75, half: 1.35 };
export const makeRide = (heading = 0) => ({ v: 0, heading, steer: 0, lean: 0 });

/** input: { throttle: -1..1, steer: -1 left .. 1 right, boost, stop, limit: no faster than this under power }. free(x, z): whether the machine can stand there. c: how it goes, one of RIDES. Returns the new place, and whether it struck something. */
export function stepRide(ride, input, dt, at, free, c = RIDE) {
  const { throttle = 0, steer = 0, boost = false, stop = false, limit = Infinity } = input; let v = ride.v;
  const slow = (a) => { v = Math.sign(v) * Math.max(0, Math.abs(v) - a * dt); };
  if (stop) slow(c.brake * 1.2);
  else if (throttle > 0) { if (v < 0) slow(c.brake); else { const top = Math.min(boost ? c.boost : c.top, limit); if (v > top) slow(limit < c.top ? c.push : c.roll * 2); else v = Math.min(top, v + c.push * (1.15 - v / top) * throttle * dt); } }
  else if (throttle < 0) { if (v > 0.2) slow(c.brake); else v = Math.max(-c.reverse, v - 4 * dt); }
  else slow(c.roll);
  ride.steer += (steer - ride.steer) * (1 - Math.exp(-dt * 7));
  // tight at a walking pace, wide at speed: never more sideways than the tyres hold
  const speed = Math.abs(v), turn = ride.steer * Math.min(speed / c.radius, c.grip / Math.max(speed, 0.1), c.spin) * Math.sign(v);
  ride.heading -= turn * dt; if (c.pivot && speed < 1.2) ride.heading -= ride.steer * c.pivot * (1 - speed / 1.2) * dt;
  ride.lean += (Math.max(-c.lean, Math.min(c.lean, Math.atan(v * turn / 9.8) * (c.tilt ?? 1))) - ride.lean) * (1 - Math.exp(-dt * 8));
  let { x, z } = at, struck = false; const dir = Math.sign(v) || 1, n = Math.max(1, Math.ceil(speed * dt / 0.25)), d = v * dt / n;
  const clear = (px, pz, h) => fits(c, px, pz, h, dir, free);
  for (let i = 0; i < n && v; i++) {
    const nx = x + Math.sin(ride.heading) * d, nz = z + Math.cos(ride.heading) * d;
    if (clear(nx, nz, ride.heading)) { x = nx; z = nz; continue; }
    // glance off along whatever is in the way, if that needs only a small turn and leads clear of it; met head on, it is a stop
    const open = (h, far) => clear(x + Math.sin(h) * far, z + Math.cos(h) * far, h), side = [0.12, -0.12, 0.3, -0.3].find((a) => open(ride.heading + a, d) && open(ride.heading + a, 1.2 * dir));
    if (side === undefined) { struck = speed > 3; v = 0; break; }
    ride.heading += side; x += Math.sin(ride.heading) * d; z += Math.cos(ride.heading) * d; v *= 1 - Math.abs(side) * 0.3;
  }
  ride.v = v; return { x, z, struck };
}
/** Whether the body of a mount has room at a place, looking the way it goes (dir 1 forward, -1 back; 0 both). */
export function fits(c, x, z, heading, dir, free) {
  if (!free(x, z)) return false; const sin = Math.sin(heading), cos = Math.cos(heading), { reach = 0.85, rear = 0.85, half = 0 } = c;
  for (const way of dir ? [dir] : [1, -1]) for (const side of half ? [-half, 0, half] : [0]) { const l = way > 0 ? reach : -rear; if (!free(x + sin * l + cos * side, z + cos * l - sin * side)) return false; }
  return true;
}
