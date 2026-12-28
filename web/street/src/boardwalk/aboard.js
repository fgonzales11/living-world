// A seat on the Giant Dipper: the view from the front bench, or from beside the train, from the platform round to the platform again.
// The train's own timetable (track.js) moves it; here the eye goes along. play.js holds one of these and asks it for the camera.
import * as THREE from 'three';
import { CYCLE, TRAIN, inTunnel, onLift, trackAt, wrap } from './track.js';
import { seatAt } from './model.js';

/** Seconds: from sitting down to the train's leaving; from its standing still to getting off. */
export const WAIT = { before: 4, after: 1.8 };

export function createCoasterRide({ camera, canvas }) {
  let on = false, model = null, group = null, left = false, stood = 0, outside = false, yaw = 0, pitch = 0, orbit = 0.7, high = 0.22, held = null, idle = 9, shake = 0, onEnd = () => {}, away = 17;
  const eye = new THREE.Vector3(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), m = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), at = new THREE.Vector3(), smooth = new THREE.Vector3();
  canvas.addEventListener('pointerdown', e => { if (on && held === null) { held = e.pointerId; api.x = e.clientX; api.y = e.clientY; } });
  const move = e => { if (!on || e.pointerId !== held) return; const dx = (e.clientX - api.x) / Math.max(320, canvas.clientWidth) * 2.6, dy = (e.clientY - api.y) / Math.max(320, canvas.clientHeight) * 1.6; api.x = e.clientX; api.y = e.clientY; idle = 0;
    if (outside) { orbit -= dx * 1.4; high = Math.max(-0.12, Math.min(1.3, high + dy)); } else { yaw = Math.max(-2.7, Math.min(2.7, yaw + dx)); pitch = Math.max(-1.1, Math.min(1.1, pitch + dy)); } };
  const drop = e => { if (e.pointerId === held) held = null; }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop);
  canvas.addEventListener('wheel', e => { if (on && outside) { e.preventDefault(); away = Math.max(6, Math.min(60, away * Math.exp(e.deltaY * 0.001))); } }, { passive: false });
  const api = {
    x: 0, y: 0, get on() { return on; }, get outside() { return outside; }, get model() { return model; }, set onEnd(f) { onEnd = f; },
    /** Sits down in the front bench of the train that is, from now on, the one at the platform. `where` is the group the model stands in. */
    board(boardwalk, where) { if (on || !boardwalk) return false; model = boardwalk; group = where; on = model.aboard = model.driven = true; left = outside = false; stood = yaw = pitch = shake = 0; idle = 9; model.clock = CYCLE - WAIT.before; smooth.set(0, 0, 0); return true; },
    /** The same ride in the town that takes this one's place. */
    carry(boardwalk, where) { if (!on) return; if (!boardwalk) return api.leave(); boardwalk.clock = model.clock; boardwalk.aboard = !outside; boardwalk.driven = true; model = boardwalk; group = where; },
    leave() { if (!on) return; on = false; held = null; if (model) model.aboard = model.driven = false; model = group = null; onEnd(); },
    view(next = !outside) { outside = next; yaw = pitch = 0; smooth.set(0, 0, 0); if (model) model.aboard = !outside; return outside; },
    /** Puts the camera where the rider's eyes are. Returns { v, lift, tunnel, at }, or null once the ride is over. */
    update(dt) {
      if (!on) return null; const t = model.train(); if (t.riding) { left = true; stood = 0; } else if (left && (stood += dt) > WAIT.after) { api.leave(); return null; }
      idle += dt; const seat = seatAt(t.s, { row: 0, side: 0 }), ahead = trackAt(seat.s + 3 + t.v * 0.35), base = group.position;
      if (outside) {
        const mid = trackAt(t.s).p; at.set(mid[0] + base.x, mid[1] + 1.4 + base.y, mid[2] + base.z); if (idle > 3) orbit += dt * 0.05;
        smooth.lengthSq() ? smooth.lerp(at, 1 - Math.exp(-dt * 9)) : smooth.copy(at); const a = orbit, c = Math.cos(high); camera.position.set(smooth.x + Math.sin(a) * c * away, Math.max(base.y + 5, smooth.y + Math.sin(high) * away), smooth.z + Math.cos(a) * c * away); camera.up.set(0, 1, 0); camera.lookAt(smooth); camera.userData.reach = away;
      } else {
        // one looks where the train is going, a little before it gets there, and leans with it
        Z.set(...seat.f).multiplyScalar(0.55); Z.x += ahead.f[0] * 0.45; Z.y += ahead.f[1] * 0.45 - 0.09; Z.z += ahead.f[2] * 0.45; Z.normalize(); Y.set(...seat.u); X.crossVectors(Z, Y).normalize(); Y.crossVectors(X, Z); m.makeBasis(X, Y, Z.negate()); q.setFromRotationMatrix(m);
        if (held === null && idle > 2.5) { yaw *= Math.exp(-dt * 1.6); pitch *= Math.exp(-dt * 1.6); } turn.setFromEuler(E.set(pitch, yaw, 0)); q.multiply(turn);
        shake += dt * t.v * 5; const rough = Math.min(1, t.v / 18) * 0.008; eye.set(seat.eye[0] + base.x, seat.eye[1] + base.y + Math.sin(shake) * rough + Math.sin(shake * 2.7) * rough * 0.5, seat.eye[2] + base.z); camera.position.copy(eye); camera.quaternion.copy(q); camera.userData.reach = 5;
      }
      camera.updateMatrixWorld(); return Object.assign(api.now, { v: t.v, lift: onLift(t.s + TRAIN.pitch * 3) && t.riding, tunnel: inTunnel(wrap(t.s)), at: [camera.position.x, camera.position.y, camera.position.z], left });
    },
    now: { v: 0, lift: false, tunnel: false, at: [0, 0, 0], left: false },
  };
  return api;
}
