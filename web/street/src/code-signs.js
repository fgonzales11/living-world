// Lit signs for the 'code' style: narrow boxes that stand out from the fronts of buildings, with trades nobody in particular carries on and small
// pictures. All invented here, and drawn by the browser. They are in the surroundings, not the town: no collision, and not in the exported model.
import * as THREE from 'three';
import { hash2 } from './geo.js';

const DESIGNS = [['NOODLES', '#ff5a36', 'bowl'], ['RADIO', '#ffb84a', 'waves'], ['LAUNDRY', '#6fe8ff', 'drop'], ['ROOMS', '#ffd9a0', 'moon'], ['REPAIRS', '#7dff9a', 'key'], ['OPEN LATE', '#ff7a4a', 'star'], ['TEA', '#9cffc0', 'cup'], ['FISH', '#58c8ff', 'fish']];
const PICTURES = {
  bowl: c => { c.arc(64, 60, 34, 0, Math.PI); c.closePath(); c.moveTo(48, 44); c.lineTo(48, 24); c.moveTo(66, 44); c.lineTo(66, 18); c.moveTo(84, 44); c.lineTo(84, 26); },
  waves: c => { for (const r of [12, 26, 40]) { c.moveTo(64 + r * Math.cos(-2.5), 84 + r * Math.sin(-2.5)); c.arc(64, 84, r, -2.5, -0.64); } },
  drop: c => { c.moveTo(64, 20); c.quadraticCurveTo(100, 66, 64, 92); c.quadraticCurveTo(28, 66, 64, 20); },
  moon: c => { c.arc(64, 56, 34, 0.6, 5.0); c.quadraticCurveTo(50, 50, 92, 75); },
  key: c => { c.arc(64, 36, 17, 0, 7); c.moveTo(64, 53); c.lineTo(64, 94); c.lineTo(80, 94); c.moveTo(64, 78); c.lineTo(76, 78); },
  star: c => { for (let i = 0; i <= 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 15 : 37; c[i ? 'lineTo' : 'moveTo'](64 + r * Math.cos(a), 58 + r * Math.sin(a)); } },
  cup: c => { c.rect(36, 44, 44, 44); c.moveTo(80, 54); c.arc(82, 65, 12, -1.5, 1.5); c.moveTo(48, 34); c.lineTo(52, 20); c.moveTo(66, 34); c.lineTo(70, 20); },
  fish: c => { c.ellipse(56, 58, 32, 18, 0, 0, 7); c.moveTo(88, 58); c.lineTo(108, 40); c.lineTo(108, 76); c.closePath(); c.moveTo(42, 54); c.lineTo(43, 54); },
};
function face([word, color, picture]) {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 512; const c = canvas.getContext('2d');
  c.fillStyle = '#050706'; c.fillRect(0, 0, 128, 512); c.lineJoin = c.lineCap = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const step = Math.min(74, 372 / word.length); c.font = `700 ${Math.round(step * 0.88)}px "Instrument Sans Variable", system-ui, sans-serif`;
  // a tube of light: a wide soft stroke of the colour, then a thin pale one
  for (const [width, style, blur] of [[9, color, 16], [3, '#fffaf0', 0]]) { c.lineWidth = width; c.strokeStyle = style; c.shadowColor = color; c.shadowBlur = blur;
    c.beginPath(); c.roundRect(9, 9, 110, 494, 16); c.stroke(); c.beginPath(); PICTURES[picture](c); c.stroke();
    c.lineWidth = width * 0.8; [...word].forEach((letter, i) => { c.fillStyle = color; if (blur) c.fillText(letter, 64, 122 + step * (i + 0.5)); else { c.globalAlpha = 0.55; c.fillStyle = style; c.fillText(letter, 64, 122 + step * (i + 0.5)); c.globalAlpha = 1; } }); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return map;
}

/** Where signs hang: on about half of the fronts that are tall and wide enough, never two within nine metres. The same town always gets the same signs. */
export function signPlaces(lots, buildings, limit = 150) {
  const out = [];
  for (const lot of lots) {
    const f = lot.front, tall = buildings[lot.index]?.height || 0; if (!f || tall < 7 || f.len < 4 || out.length >= limit) continue;
    const h = hash2(Math.round(f.x * 4), Math.round(f.z * 4)); if (h % 100 >= 55) continue;
    const t = ((h >>> 8) % 2 ? 1 : -1) * (f.len / 2 - 0.9), x = f.x + f.dx * t, z = f.z + f.dz * t; if (out.some(p => Math.hypot(p.x - x, p.z - z) < 9)) continue;
    const high = Math.min(3.6, tall - 4.2); out.push({ x, z, y: f.y + 3.9 + high / 2, high, nx: f.nx, nz: f.nz, design: (h >>> 12) % DESIGNS.length });
  }
  return out;
}
export function buildCodeSigns(lots, buildings) {
  const group = new THREE.Group(), places = signPlaces(lots, buildings); group.name = 'Code signs';
  const box = new THREE.BoxGeometry(1, 1, 1), sheet = new THREE.PlaneGeometry(1, 1), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const cases = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: '#1c2220', roughness: 0.6 }), Math.max(1, places.length)); cases.count = places.length; group.add(cases);
  DESIGNS.forEach((design, k) => {
    const mine = places.filter(p => p.design === k); if (!mine.length) return;
    const faces = new THREE.InstancedMesh(sheet, new THREE.MeshBasicMaterial({ map: face(design), color: new THREE.Color(1, 1, 1).multiplyScalar(1.7) }), mine.length * 2);
    mine.forEach((p, i) => { const wide = p.high / 4, x = p.x + p.nx * (wide / 2 + 0.2), z = p.z + p.nz * (wide / 2 + 0.2), a = Math.atan2(-p.nz, p.nx);       // the face stands square to the wall
      Q.setFromAxisAngle(Y, a); cases.setMatrixAt(places.indexOf(p), M.compose(V(x, p.y, z), Q, V(wide + 0.06, p.high + 0.06, 0.14)));
      for (const s of [0, 1]) { const b = a + s * Math.PI; Q.setFromAxisAngle(Y, b); faces.setMatrixAt(i * 2 + s, M.compose(V(x + Math.sin(b) * 0.08, p.y, z + Math.cos(b) * 0.08), Q, V(wide, p.high, 1))); } });
    group.add(faces);
  });
  for (const m of group.children) { m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; }
  return group;
}
