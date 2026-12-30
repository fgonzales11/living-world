// How the space car flies: arithmetic only, as ride.js is for what keeps to the ground. `ride` is the same record { v, heading, steer, lean, pitch, … }, with climb (metres a second upwards) added.
/** top and boost: metres a second; rise, dash: how fast it climbs, and with boost; hover: how high over what lies below it keeps by itself; ceiling: over the highest roof or the ground. */
export const FLIGHT = { top: 22, boost: 34, reverse: 6, push: 9, brake: 14, glide: 3.2, spin: 1.25, grip: 17, bank: 0.5, rise: 8, dash: 13, lift: 3.4, hover: 1.5, ceiling: 170, reach: 2.75, rear: 2.75, half: 1.35 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (rate, dt) => 1 - Math.exp(-dt * rate);
/**
 * One step. input: { throttle: -1..1, steer: -1 left .. 1 right, lift: -1..1, boost, limit: no faster than this }. at: { x, y, z }. air: what is in the way (airspace.js). low: how near to what lies below it may come (for landing; else c.hover).
 * Returns { x, y, z, struck, floor: the height of what lies below }.
 */
export function stepFlight(ride, input, dt, at, air, c = FLIGHT, low = c.hover) {
  const { throttle = 0, steer = 0, lift = 0, boost = false, limit = Infinity } = input; let v = ride.v; const before = v;
  const slow = a => { v = Math.sign(v) * Math.max(0, Math.abs(v) - a * dt); };
  if (throttle > 0) { if (v < 0) slow(c.brake); else { const top = Math.min((boost ? c.boost : c.top) * throttle, limit); if (v > top) slow(limit < v ? c.brake : c.glide * 2); else v = Math.min(top, v + c.push * (boost ? 1.35 : 1) * (1.12 - v / Math.max(top, 1)) * dt); } }
  else if (throttle < 0) { if (v > 0.2) slow(c.brake); else v = Math.max(-c.reverse, v - 6 * dt); }
  else { slow(c.glide + Math.abs(v) * 0.12); if (v > limit) slow(c.brake); }
  ride.steer += (steer - ride.steer) * ease(5.5, dt);
  const speed = Math.abs(v), turn = ride.steer * Math.min(c.spin, c.grip / Math.max(speed, 0.1)); const was = ride.heading; ride.heading -= turn * dt * (v < -0.5 ? -1 : 1);
  // it banks into a bend as a plane does, a little even on the spot
  ride.lean += (clamp(Math.atan(speed * turn / 9.8) * 0.8 + ride.steer * 0.07, -c.bank, c.bank) - ride.lean) * ease(4.2, dt);
  // up and down: eased in and out; near what lies below it is borne up
  let { x, y, z } = at; { const s = air.half - 0.7, a = Math.max(0, s - Math.abs(Math.sin(ride.heading)) * 1.5), b = Math.max(0, s - Math.abs(Math.cos(ride.heading)) * 1.5); x = clamp(x, -a, a); z = clamp(z, -b, b); }          // (at the edge of what there is it can still turn round)
  let floor = air.floor(x, z, y), stuck = !air.clear(x, y, z, ride.heading); if (stuck && ride.heading !== was && air.clear(x, y, z, was)) { ride.heading = was; stuck = false; }      // (it does not turn its tail into a wall)
  const most = Math.max(air.highest || 0, floor) + c.ceiling, up = boost ? c.dash : c.rise; let want = lift * (lift < 0 ? Math.min(up, 2 + Math.max(0, y - floor - low) * 1.6) : up);
  if (stuck) { want = Math.max(want, 5); v = clamp(v, -2, 2); }              // (put down in a narrow place, or a car drove under it: upwards there is room)
  if (y > most) want = Math.min(want, -2); const under = floor + low - y; if (under > 0) want = Math.max(want, Math.min(12, under * 4 + (lift > 0 ? up : 0)));
  ride.climb = (ride.climb || 0) + (want - (ride.climb || 0)) * ease(under > 0 ? 9 : c.lift, dt);
  let struck = false; const dir = Math.sign(v) || 1, n = Math.max(1, Math.ceil(speed * dt / 0.4)), d = v * dt / n, open = (h, far, over = 0) => air.clear(x + Math.sin(h) * far, y + over, z + Math.cos(h) * far, h);
  for (let i = 0; i < n && v; i++) {
    if (stuck || open(ride.heading, d)) { const nx = x + Math.sin(ride.heading) * d, nz = z + Math.cos(ride.heading) * d; if (stuck && (Math.abs(nx) > air.half - 0.5 || Math.abs(nz) > air.half - 0.5)) { v = 0; break; } x = nx; z = nz; continue; }
    // over a low thing it lifts itself; along a wall it glances off; met head on it stops short
    const hop = [0.5, 1, 1.8, 2.8].find(o => open(ride.heading, d, o) && open(ride.heading, 1.2 * dir, o)); if (hop) { const by = Math.min(hop, 9 * dt); if (air.clear(x, y + by, z, ride.heading)) y += by; ride.climb = Math.max(ride.climb, 4); v *= 1 - 2.2 * dt; if (open(ride.heading, d)) { x += Math.sin(ride.heading) * d; z += Math.cos(ride.heading) * d; } continue; }
    // (a little to the side as well: turned beside a wall, its tail would swing into it)
    let side, px = 0, pz = 0; search: for (const a of [0.08, -0.08, 0.2, -0.2, 0.4, -0.4, 0.65, -0.65]) for (const push of [0, 0.05, 0.12]) { const h = ride.heading + a, ox = Math.cos(ride.heading) * push * Math.sign(a) * dir, oz = -Math.sin(ride.heading) * push * Math.sign(a) * dir, ok = far => air.clear(x + ox + Math.sin(h) * far, y, z + oz + Math.cos(h) * far, h); if (ok(d) && ok(1.2 * dir)) { side = a; px = ox; pz = oz; break search; } }
    if (side === undefined) { if (air.body(x + Math.sin(ride.heading) * d, y, z + Math.cos(ride.heading) * d, ride.heading) === 'edge') { v = 0; break; } struck = speed > 4; v = -dir * Math.min(2.4, speed * 0.12); break; }
    x += px + Math.sin(ride.heading + side) * d; z += pz + Math.cos(ride.heading + side) * d; { const h = ride.heading + side * Math.min(1, 14 * dt + 0.25); ride.heading = air.clear(x, y, z, h) ? h : ride.heading + side; } v *= 1 - Math.abs(side) * 0.12;
  }
  let ny = y + ride.climb * dt; floor = air.floor(x, z, y);
  if (ny < floor + Math.min(low, y - floor) && ride.climb < 0) { ny = Math.max(ny, floor + Math.min(low, Math.max(0, y - floor))); ride.climb = 0; }
  if (ride.climb > 0 && !stuck && !air.clear(x, ny, z, ride.heading)) { ny = y; ride.climb = 0; } else if (ride.climb < 0 && !stuck && !air.clear(x, ny, z, ride.heading)) { ny = y; ride.climb = 0; }
  y = Math.max(ny, floor);
  const gain = dt > 0 ? clamp((v - before) / dt, -16, 16) : 0, nose = clamp(gain * 0.009 - Math.atan2(ride.climb, Math.max(9, speed)) * 0.55, -0.42, 0.34);
  ride.pitch = (ride.pitch || 0) + (nose - (ride.pitch || 0)) * ease(3.4, dt); ride.push = throttle > 0 ? (boost ? 1 : 0.5) : 0; ride.v = v; return { x, y, z, struck, floor };
}

const SOLID = new Set(['wall', 'deck', 'cable', 'post', 'ground', 'edge']);        // (a car or a person in the way goes on)
/**
 * How to get from a place to one where it can stand, to [x, y, z, heading]: { over: the height at which it crosses, via: null or [x, z], where it goes first, level, because something is above it here };
 * null: there is no way out upwards within reach.
 */
export function landingRoute(ride, to, at, air) {
  const { x, y, z } = at, free = (px, py, pz, h) => !SOLID.has(air.body(px, py, pz, h));
  const over = (px, pz) => { const dx = to[0] - px, dz = to[2] - pz, far = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(far / 1.5)); if (far < 0.6) return y; let top = Math.max(to[1], air.floor(px, pz, y)) + 2.5; for (let i = 0; i <= n; i++) top = Math.max(top, air.top(px + dx * i / n, pz + dz * i / n, 4) + 1.5); return Math.max(top, Math.min(y, top + 6)); };
  const upwards = (px, pz, h, high) => { for (let q = y + 0.7; q < high; q += 0.7) if (!free(px, q, pz, h)) return false; return free(px, high, pz, h); };
  const here = over(x, z); if (y >= here - 1.2 || !free(x, y, z, ride.heading) || upwards(x, z, ride.heading, here)) return { over: here, via: null };
  const rays = Array.from({ length: 24 }, (_, i) => { const h = ride.heading + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 12, a = Math.atan2(Math.sin(h - ride.heading), Math.cos(h - ride.heading)), n = Math.ceil(Math.abs(a) / 0.15); for (let k = 1; k <= n; k++) if (!free(x, y, z, ride.heading + a * k / n)) return null; return h; });
  for (let d = 0.5; d <= 70; d += 0.5) for (let i = 0; i < rays.length; i++) { const h = rays[i]; if (h === null) continue; const px = x + Math.sin(h) * d, pz = z + Math.cos(h) * d; if (!free(px, y, pz, h)) { rays[i] = null; continue; } if (d % 1) continue; const high = over(px, pz); if (upwards(px, pz, h, high)) return { over: high, via: [px, pz] }; }
  return null;
}

/** The way down to a place where it can stand, [x, y, z, heading]: over what lies between, then straight down. Each call says what to fly next: calls nothing itself. done: it stands. */
export function stepLanding(ride, to, dt, at, air, c = FLIGHT) {
  let { x, y, z } = at; const dx = to[0] - x, dz = to[2] - z, far = Math.hypot(dx, dz); let climb = 0;
if (to.over === undefined) { const way = landingRoute(ride, to, at, air); to.over = way ? way.over : y; to.via = way?.via; }
  if (to.via) {          // out from under a bridge first: it turns, then goes level, and only then climbs
    const vx = to.via[0] - x, vz = to.via[1] - z, left = Math.hypot(vx, vz), a = left > 0.05 ? Math.atan2(vx, vz) - ride.heading : 0, b = Math.atan2(Math.sin(a), Math.cos(a)), still = Math.abs(ride.climb || 0) < 0.05;
    ride.climb = 0; ride.heading += Math.abs(b) < 0.02 ? b : clamp(b * 2.2, -1.5, 1.5) * dt; ride.steer += (clamp(-b, -1, 1) - ride.steer) * ease(4, dt); ride.lean += (clamp(ride.steer * 0.22, -0.25, 0.25) - ride.lean) * ease(4, dt); ride.pitch = (ride.pitch || 0) * (1 - ease(3, dt)); ride.push = 0;
    const go = Math.abs(b) < 0.04 && still ? Math.min(left, dt * Math.min(12, left * 1.3 + 0.25, (to.pace = Math.min(12, (to.pace || 1) + 9 * dt)))) : 0; if (go) { x += vx / left * go; z += vz / left * go; } ride.v = dt > 0 ? go / dt : 0; if (left - go < 0.05) { to.via = null; to.pace = 2; }
    return { x, y, z, done: false, floor: air.floor(x, z, y) };
  }
  const off = far > 0.05, turnTo = far > 4 ? Math.atan2(dx, dz) : to[3], a = Math.atan2(Math.sin(turnTo - ride.heading), Math.cos(turnTo - ride.heading)), turn = clamp(a * 2.2, -1.5, 1.5);
  const high = Math.abs(y - to.over) < 1.2 || y > to.over; ride.v = Math.abs(ride.v) > 1.5 && !high ? ride.v * (1 - Math.min(1, dt * 3)) : ride.v;
  if (off && !high) climb = clamp((to.over - y) * 2, 1.5, c.dash);
  let go = 0; if (off && high) { go = Math.min(far, dt * Math.min(16, far * 1.3 + 0.25, (to.pace = Math.min(16, (to.pace || 2) + 9 * dt)))); x += dx / far * go; z += dz / far * go; }
  const level = Math.abs(Math.atan2(Math.sin(to[3] - ride.heading), Math.cos(to[3] - ride.heading))) < 0.12;
  if (far < 0.12 && level) { x = to[0]; z = to[2]; climb = -clamp((y - to[1]) * 1.1, 0.35, 9); } else if (off && high && y > to.over + 0.3) climb = -clamp(y - to.over, 0.5, 6);
  const rising = off && !high, next = ride.heading + turn * dt; if (!rising || !SOLID.has(air.body(x, y, z, next)) || SOLID.has(air.body(x, y, z, ride.heading))) ride.heading = next;          // (it does not turn into what is beside it on the way up)
  ride.steer += (clamp(-a, -1, 1) * (go ? 1 : 0.4) - ride.steer) * ease(4, dt); ride.climb = (ride.climb || 0) + (climb - (ride.climb || 0)) * ease(4.5, dt); ride.lean += (clamp(ride.steer * 0.22, -0.25, 0.25) - ride.lean) * ease(4, dt);
  y += ride.climb * dt; ride.v = dt > 0 ? go / dt : 0; ride.pitch = (ride.pitch || 0) + (clamp(-ride.climb * 0.012, -0.12, 0.1) - (ride.pitch || 0)) * ease(3, dt); ride.push = 0;
  const done = far < 0.12 && level && y <= to[1] + 0.03; if (done) { y = to[1]; ride.climb = ride.v = ride.steer = 0; } return { x, y, z, done, floor: air.floor(x, z, y) };
}
