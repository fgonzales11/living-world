// How the motorcycle goes: arithmetic only, so that it can be tested without a picture. heading as everywhere in play.js: x = sin, z = cos.
export const RIDE = { top: 14, boost: 20, reverse: 2.6, push: 8, brake: 15, roll: 1.6, radius: 3.1, grip: 8.5, spin: 1.9, lean: 0.62 };
export const makeRide = (heading = 0) => ({ v: 0, heading, steer: 0, lean: 0 });

/** input: { throttle: -1..1, steer: -1 left .. 1 right, boost, stop, limit: no faster than this under power }. free(x, z): whether the machine can stand there. Returns the new place, and whether it struck something. */
export function stepRide(ride, input, dt, at, free) {
  const c = RIDE, { throttle = 0, steer = 0, boost = false, stop = false, limit = Infinity } = input; let v = ride.v;
  const slow = (a) => { v = Math.sign(v) * Math.max(0, Math.abs(v) - a * dt); };
  if (stop) slow(c.brake * 1.2);
  else if (throttle > 0) { if (v < 0) slow(c.brake); else { const top = Math.min(boost ? c.boost : c.top, limit); if (v > top) slow(limit < c.top ? c.push : c.roll * 2); else v = Math.min(top, v + c.push * (1.15 - v / top) * throttle * dt); } }
  else if (throttle < 0) { if (v > 0.2) slow(c.brake); else v = Math.max(-c.reverse, v - 4 * dt); }
  else slow(c.roll);
  ride.steer += (steer - ride.steer) * (1 - Math.exp(-dt * 7));
  // tight at a walking pace, wide at speed: never more sideways than the tyres hold
  const speed = Math.abs(v), turn = ride.steer * Math.min(speed / c.radius, c.grip / Math.max(speed, 0.1), c.spin) * Math.sign(v);
  ride.heading -= turn * dt;
  ride.lean += (Math.max(-c.lean, Math.min(c.lean, Math.atan(v * turn / 9.8))) - ride.lean) * (1 - Math.exp(-dt * 8));
  let { x, z } = at, struck = false; const dir = Math.sign(v) || 1, n = Math.max(1, Math.ceil(speed * dt / 0.25)), d = v * dt / n;
  const clear = (px, pz, h) => free(px, pz) && free(px + Math.sin(h) * 0.85 * dir, pz + Math.cos(h) * 0.85 * dir);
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
