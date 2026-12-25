// The grass that stands on the lawns: single blades, bent, tapered, dark at the root, lit through when the sun is behind them, with gusts running over them.
// Nothing is planted. The land is a lattice of 2 m tiles counted from a point common to all squares (scene.origin), and a blade is worked out in the vertex
// shader from its tile's and its own number: where it stands, how tall, how bent. So it is the same blade in every square, on every visit, and walking
// costs nothing but choosing the tiles that are in view: four draw calls, blades of 4 bends, of 2, and twice of one triangle, each set the first part of
// the finer one. With distance blades sink away one after another (by their number) while those left grow wider, down to nothing at quality.grass metres, where
// the ground (land.js), in the same colour from the same lines of shader, has taken over. Flowers, clover and fallen leaves are a fifth call.
import * as THREE from 'three';
import { quality } from './quality.js';
import { LAND_GLSL } from './land.js';
import { lifeTime, leafMark } from '../life.js';
import { rng, pacer } from '../geo.js';
import { mixHex } from '../lot.js';
import { climateOf } from './wild.js';

export const TILE = 2;
/** Blades to a tile of the finest set, and what share of them the plainer sets hold; by level, how many of them are drawn at all. */
const MOST = 4800, MID = 0.34, OFF = 0.14, FAR = 0.05, AMOUNT = { ultra: 1, high: 0.7, medium: 0.4, low: 0.22 };
const FULL = 3, FALL = 1.5;                                                          // metres to which they all stand, and how fast they thin out beyond
/** The share of a full lawn that stands at a distance. The shader has the same line. */
export const thinning = d => Math.min(1, (FULL / Math.max(d, 0.01)) ** FALL);
/** The distance at which no more than this share is left. */
const reachOf = (share, amount) => share >= amount ? 0 : FULL * (amount / share) ** (1 / FALL);

/** Blades one after another: x the blade's number, y how far along it, z which edge. */
function bladeSet(count, bends) {
  const rows = bends, per = rows * 2 + 1, tris = rows * 2 - 1, pos = new Float32Array(count * per * 3), index = new (count * per > 65535 ? Uint32Array : Uint16Array)(count * tris * 3);
  for (let i = 0, p = 0, q = 0; i < count; i++) { const o = i * per;
    for (let r = 0; r < rows; r++) for (const s of [-1, 1]) { pos[p++] = i; pos[p++] = r / rows; pos[p++] = s; } pos[p++] = i; pos[p++] = 1; pos[p++] = 0;
    for (let r = 0; r + 1 < rows; r++) { const a = o + r * 2; index[q++] = a; index[q++] = a + 1; index[q++] = a + 2; index[q++] = a + 2; index[q++] = a + 1; index[q++] = a + 3; }
    index[q++] = o + per - 3; index[q++] = o + per - 2; index[q++] = o + per - 1; }
  return { pos, index, tris };
}
const shared = {};
const setOf = (name, count, bends) => shared[name] ||= bladeSet(count, bends);

/** What both the blades and the flowers need to know of their place. */
const PLACE = `
  attribute vec2 aTile; uniform sampler2D uDetail, uHeights, uLux; uniform vec4 uGround, uGrass; uniform vec2 uHigh; uniform float uLifeTime, uNightDim, uClouds, uLuxOn; varying vec4 vBlade; varying vec3 vLux, vStands;
  #define TEX(t, u) textureLod(t, u, 0.0)
  ${LAND_GLSL}
  uvec3 dice(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
  vec3 unit(uvec3 v) { return vec3(v) * (1.0 / 4294967295.0); }
  float heightOf(ivec2 c) { return uHigh.x + uHigh.y * dot(floor(texelFetch(uHeights, c, 0).rg * 255.0 + 0.5), vec2(256.0, 1.0)) / 65535.0; }
  /* the ground is a mesh of triangles two metres wide: the blade stands on that, not on a curve through its corners */
  float groundAt(vec2 xz) { vec2 u = clamp((xz + uGround.x) / uGround.y, vec2(0.0), vec2(uGround.z - 1.001)); ivec2 c = ivec2(u); vec2 f = u - vec2(c); float tr = heightOf(c + ivec2(1, 0)), bl = heightOf(c + ivec2(0, 1));
    if (f.x + f.y <= 1.0) { float tl = heightOf(c); return tl + (tr - tl) * f.x + (bl - tl) * f.y; } float br = heightOf(c + ivec2(1, 1)); return br + (bl - br) * (1.0 - f.x) + (tr - br) * (1.0 - f.y); }
  /* what the ground's shader does to its colour by night and under a cloud (ground.js) */
  vec3 underSky(vec3 c, vec2 xz) { if (uNightDim > 0.0) { float nl = dot(c, vec3(0.3, 0.5, 0.2)); c = mix(c, vec3(nl) * vec3(0.86, 0.94, 1.08), 0.62 * uNightDim) * mix(1.0, 0.42 + 0.58 * (1.0 - smoothstep(0.12, 0.55, nl)), uNightDim); }
    if (uClouds > 0.0) { vec2 drift = vec2(uLifeTime * 1.6, uLifeTime * 0.7); c *= 1.0 - uClouds * smoothstep(0.525, 0.6, TEX(uDetail, (xz + drift) * 0.0016).g * 0.65 + TEX(uDetail, (xz + drift * 1.3) * 0.0043 + 0.4).g * 0.35); } return c; }
  /* waves of wind crossing the land, each a front with calmer air behind it */
  float gustAt(vec2 w) { float a = sin(dot(w, vec2(0.105, 0.062)) - uLifeTime * 1.25 + 1.9 * sin(dot(w, vec2(-0.031, 0.047)) + uLifeTime * 0.21)), b = sin(dot(w, vec2(0.31, 0.22)) - uLifeTime * 2.3 + sin(w.y * 0.13) * 1.5); return clamp(0.36 + 0.5 * a * abs(a) + 0.2 * b, 0.0, 1.0); }
`;
const BLADE = `
  float id = position.x, t = position.y, side = position.z; bool gone = true; vec3 bladeAt = vec3(0.0); vec3 objectNormal = vec3(0.0, 1.0, 0.0); vBlade = vec4(0.0); vLux = vec3(0.0);
  { uvec3 cell = uvec3(uint(int(aTile.x) + 1048576), uint(int(aTile.y) + 1048576), 7u), h1 = dice(uvec3(cell.xy, uint(id) + 64u)); vec3 r1 = unit(h1), r2 = unit(dice(h1)), rt = unit(dice(cell));
    vec2 w = (aTile + fract(vec2(id * 0.7548776662, id * 0.5698402910) + rt.xy + r1.xy * 0.03)) * ${TILE.toFixed(1)}, xz = w - uLandAt.yz;
    vec4 land = TEX(uLand, xz / uLandAt.x + 0.5); float cover = coverOf(land, w);
    if (cover > r2.z) { float y = groundAt(xz), away = distance(vec3(xz.x, y, xz.y), uLandEye.xyz), g = land.g, wild = smoothstep(0.3, 0.75, g);
      float share = min(1.0, pow(${FULL.toFixed(1)} / max(away, 0.01), ${FALL.toFixed(1)})), keep = uGrass.x * share * mix(1.0, 0.62, wild) * mix(1.0, 0.3, uLandAt.w * 1.25), rank = (id + 0.5) / ${MOST.toFixed(1)};
      float up = clamp((keep - rank) / (keep * 0.3), 0.0, 1.0) * (1.0 - smoothstep(0.7, 1.0, away / uLandEye.w));
      if (up > 0.02) { gone = false;
        float clump = blotch(w, 0.115), drift = blotch(w.yx, 0.021), stalk = step(0.93, r2.y) * wild, tall = tallness(g) * (0.55 + 0.75 * r1.z) * (0.62 + 0.76 * clump) * (0.8 + 0.4 * drift) * (1.0 - 0.3 * land.a) * uGrass.z * (1.0 + 0.45 * stalk) * up;
        float turn = 6.2832 * (r1.x * 0.62 + blotch(w, 0.047) * 0.9), c = cos(turn), s = sin(turn); vec2 dir = vec2(c, s);
        float gust = gustAt(w), sway = sin(uLifeTime * (3.1 + 2.0 * r1.y) + r1.z * 6.28 + dot(w, vec2(1.7, 1.1)));
        vec2 bend = dir * (0.22 + 0.75 * r2.x * r2.x + 0.18 * uLandWet) * mix(1.0, 0.55, stalk) + uGrass.w * vec2(0.86, 0.51) * (gust * 0.62 + sway * (0.05 + 0.1 * gust)) * mix(0.55, 1.0, wild);
        float lean = min(length(bend), 1.15), drop = 0.36 * lean * lean; bend *= lean / max(length(bend), 0.001);
        vec3 T = normalize(vec3(bend.x * 2.0 * t, 1.0 - drop * 2.0 * t, bend.y * 2.0 * t)), S = normalize(vec3(-bend.y, 0.0, bend.x) + vec3(-s, 0.0, c) * 0.35);
        // fewer blades, so wider ones; and never thinner than the screen can show, or they sparkle
        float wide = mix(0.0029, 0.0042, wild) * (0.7 + 0.6 * r2.y) * min(11.0, pow(max(share, 0.004) * uGrass.x, -0.62)); wide = max(wide, away * 0.00052) * min(1.0, up * 1.6);
        wide *= mix(1.0 - t * t * 0.85, 0.42 + 0.85 * smoothstep(0.7, 0.8, t), stalk);
        bladeAt = vec3(xz.x, y - 0.006, xz.y) + vec3(bend.x, 0.0, bend.y) * tall * t * t + vec3(0.0, tall * t * (1.0 - drop * t), 0.0) + S * side * wide;
        vec3 N = cross(S, T); N *= sign(N.y + 0.0001); objectNormal = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.46) + S * side * 0.35);
        // its colour is the ground's at its foot, a little its own; the root stands in the shade of its neighbours
        vec3 tone = lawnColour(w, g, land.a, land.b) * (0.95 + 0.7 * r1.y) * mix(1.0, 0.8, uLandAt.w) * rootShade(land.a); float straw = max(step(0.955 - 0.1 * wild, r2.y), stalk) * (1.0 - uLandAt.w);
        tone = mix(tone, uDry * vec3(1.2, 1.14, 1.0), straw * 0.62); tone *= mix(vec3(1.0), vec3(1.16, 1.09, 0.82), t * 0.6);
        float shade = mix(mix(0.3, 0.22, wild), 1.66 + 0.12 * gust * wild, smoothstep(0.0, 0.95, t)); shade = mix(shade, 0.78, smoothstep(0.35, 0.9, away / uLandEye.w) * 0.85);
        vBlade = vec4(underSky(tone * shade, xz), t * (0.4 + 0.6 * up)); if (uLuxOn > 0.5) vLux = TEX(uLux, xz / uLandAt.x + 0.5).rgb * (0.35 + 0.65 * t); } } }
`;
/** Flat things among the blades: clover, daisies, dandelions, and in autumn the leaves that have come down. Each is one square of a small sheet of pictures. */
const SCATTER = `
  float id = position.x; vec2 at = position.yz; bool gone = true; vec3 bladeAt = vec3(0.0); vec3 objectNormal = vec3(0.0, 1.0, 0.0); vBlade = vec4(0.0); vLux = vec3(0.0); vSheet = vec4(0.0);
  { uvec3 cell = uvec3(uint(int(aTile.x) + 1048576), uint(int(aTile.y) + 1048576), 11u), h1 = dice(uvec3(cell.xy, uint(id) + 9000u)); vec3 r1 = unit(h1), r2 = unit(dice(h1)), r3 = unit(dice(dice(h1)));
    vec2 w = (aTile + r1.xy) * ${TILE.toFixed(1)}, xz = w - uLandAt.yz; vec4 land = TEX(uLand, xz / uLandAt.x + 0.5); float cover = coverOf(land, w), wild = smoothstep(0.3, 0.75, land.g);
    float leaf = uLeaf.x * (land.a * 1.3 + 0.05 * step(0.3, land.r)) * (0.5 + blotch(w, 0.13)), clover = uLeaf.y * smoothstep(0.62, 0.85, blotch(w.yx, 0.029)) * cover * (1.0 - wild), daisy = uLeaf.z * smoothstep(0.6, 0.9, blotch(w, 0.037)) * cover * 0.5, sun = uLeaf.w * smoothstep(0.55, 0.95, blotch(w + 7.0, 0.023)) * cover * 0.14;
    float kind = r2.x < leaf ? 4.0 + floor(r3.x * 3.999) : r2.y < clover ? 0.0 : r2.y < clover + daisy ? 1.0 : r2.y < clover + daisy + sun ? 2.0 + floor(r3.x * 1.999) : -1.0;
    if (kind >= 0.0) { float y = groundAt(xz), away = distance(vec3(xz.x, y, xz.y), uLandEye.xyz), up = 1.0 - smoothstep(0.55, 1.0, away / uGrass.y); if (up > 0.02) { gone = false; bool fallen = kind > 3.5;
        float lawn = tallness(land.g) * uGrass.z * step(0.1, cover), lift = fallen ? 0.012 + lawn * 0.55 * r3.y : lawn * (kind < 0.5 ? 0.62 : 0.95) + 0.008, size = (fallen ? 0.035 + 0.035 * r3.z : kind < 0.5 ? 0.017 + 0.012 * r3.z : kind < 1.5 ? 0.0115 + 0.004 * r3.z : 0.016) * up;
        float turn = r1.z * 6.2832, c = cos(turn), s = sin(turn); vec3 N = normalize(vec3((r2.z - 0.5) * (fallen ? 1.1 : 0.7), 1.0, (r3.y - 0.5) * (fallen ? 1.1 : 0.7))), X = normalize(cross(N, vec3(c, 0.0, s))), Z = cross(X, N);
        float curl = fallen ? (abs(at.x) + abs(at.y)) * 0.18 * size : 0.0; bladeAt = vec3(xz.x, y + lift + curl, xz.y) + (X * at.x + Z * at.y) * size; bladeAt.xz += vec2(0.86, 0.51) * gustAt(w) * lift * 0.4 * uGrass.w * (fallen ? 0.0 : 1.0); objectNormal = N;
        vec3 tone = vec3(1.0); if (fallen) { tone = mix(mix(vec3(0.5, 0.17, 0.03), vec3(0.62, 0.36, 0.06), smoothstep(0.2, 0.7, r3.z)), mix(vec3(0.42, 0.08, 0.03), vec3(0.2, 0.1, 0.045), step(0.6, r3.y)), step(0.62, r1.z)) * (0.6 + 0.6 * r2.z); tone = mix(tone, uLitter, 1.0 - uLeaf.x); } else if (kind < 0.5) tone = mix(uLush, uDeep, 0.35) * 1.25;
        vBlade = vec4(underSky(tone * (1.0 - 0.25 * uLandWet), xz), 0.6); vSheet = vec4(at * 0.5 + 0.5, mod(kind, 4.0), floor(kind / 4.0)); if (uLuxOn > 0.5) vLux = TEX(uLux, xz / uLandAt.x + 0.5).rgb; } } }
`;

/** Lit from behind, a blade glows: what the sun gives it from above, given again through it, yellower. The shadow that falls on it holds for both. */
const GLOW = `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  { float behind = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0); reflectedLight.directDiffuse += reflectedLight.directDiffuse * vec3(2.1, 1.9, 0.5) * behind * vBlade.a; }
  #endif`;

function sheetOf() {                                                                  // four flowers above, four leaves below
  if (shared.sheet) return shared.sheet;
  const S = 64, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2; const ctx = c.getContext('2d'), random = rng(5), cell = (i, j, f) => { ctx.save(); ctx.translate((i + 0.5) * S, (j + 0.5) * S); f(); ctx.restore(); };
  const dot = (x, y, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill(); };
  cell(0, 0, () => { for (let k = 0; k < 3; k++) { ctx.save(); ctx.rotate(k * 2.094); const g = ctx.createRadialGradient(0, -15, 2, 0, -13, 16); g.addColorStop(0, '#fff'); g.addColorStop(1, '#b4b4b4'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -1); ctx.bezierCurveTo(-17, -8, -16, -29, -2, -27); ctx.lineTo(0, -25); ctx.lineTo(2, -27); ctx.bezierCurveTo(16, -29, 17, -8, 0, -1); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, -15); ctx.quadraticCurveTo(0, -22, 9, -15); ctx.stroke(); ctx.restore(); } });
  cell(1, 0, () => { for (let k = 0; k < 21; k++) { ctx.save(); ctx.rotate(k * 0.2992); ctx.fillStyle = k % 2 ? '#f4f3ee' : '#dcdcd8'; ctx.beginPath(); ctx.ellipse(0, -18, 3.4, 11, 0, 0, 6.3); ctx.fill(); ctx.restore(); } dot(0, 0, 8.5, '#c99a1c'); dot(-1, -1.5, 6, '#e6bb34'); });
  cell(2, 0, () => { for (let k = 0; k < 90; k++) { const a = k * 2.4, r = 3 + Math.sqrt(k) * 2.4; ctx.save(); ctx.rotate(a); ctx.fillStyle = ['#e0ae14', '#f0c62a', '#d39b10'][k % 3]; ctx.fillRect(-1.7, -r - 3, 3.4, 9); ctx.restore(); } });
  cell(3, 0, () => { for (let k = 0; k < 5; k++) { ctx.save(); ctx.rotate(k * 1.2566); ctx.fillStyle = '#e9c93a'; ctx.beginPath(); ctx.ellipse(0, -14, 9, 12, 0, 0, 6.3); ctx.fill(); ctx.restore(); } dot(0, 0, 6, '#a98b1c'); });
  const vein = (x, y) => { ctx.strokeStyle = 'rgba(70,40,20,0.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(x, y); ctx.stroke(); }, tinted = r => { const g = ctx.createRadialGradient(4, 6, 2, 0, 0, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a8a8a8'); return g; };
  cell(0, 1, () => { ctx.fillStyle = tinted(30); ctx.beginPath(); ctx.moveTo(0, 26); for (const [x, y] of [[-10, 20], [-24, 22], [-19, 10], [-29, -2], [-16, -4], [-15, -17], [-6, -10], [0, -29], [6, -10], [15, -17], [16, -4], [29, -2], [19, 10], [24, 22], [10, 20]]) ctx.lineTo(x, y); ctx.fill(); vein(0, -24); vein(-24, 0); vein(24, 0); });
  cell(1, 1, () => { ctx.fillStyle = tinted(30); ctx.beginPath(); ctx.moveTo(0, 28); ctx.bezierCurveTo(-24, 12, -16, -16, 0, -29); ctx.bezierCurveTo(16, -16, 24, 12, 0, 28); ctx.fill(); vein(0, -26); });
  cell(2, 1, () => { ctx.fillStyle = tinted(30); ctx.beginPath(); ctx.moveTo(0, 28); for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(-20 + k * 3, 18 - k * 14, -7, 12 - k * 13); ctx.quadraticCurveTo(0, -36, 7, -27); for (let k = 3; k >= 0; k--) ctx.quadraticCurveTo(20 - k * 3, 18 - k * 14, k ? 7 : 0, k ? 25 - k * 13 : 28); ctx.fill(); vein(0, -26); });
  cell(3, 1, () => { ctx.fillStyle = tinted(30); ctx.beginPath(); ctx.moveTo(0, 26); ctx.bezierCurveTo(-34, 14, -24, -22, 0, -24); ctx.bezierCurveTo(24, -22, 34, 14, 0, 26); ctx.fill(); vein(0, -20); for (const x of [-15, 15]) vein(x, -8); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (shared.sheet = t);
}

/** The heights of the ground as the vertex shader reads them: two bytes each, so that a phone's chip may read them too. */
function heightPicture({ n, heights }) {
  let low = Infinity, high = -Infinity; for (const h of heights) { if (h < low) low = h; if (h > high) high = h; } const span = Math.max(1, high - low), px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const v = Math.round((heights[i] - low) / span * 65535); px[i * 4] = v >> 8; px[i * 4 + 1] = v & 255; }
  const t = new THREE.DataTexture(px, n, n); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return { t, low, span };
}

/** The tiles of a square that have something on them, and how high they lie. A generator. (Exported for the test.) */
export function* tileMap(field, surface) {
  const { n, size, half, data, origin } = field, k = n / size, i0 = Math.floor((origin[0] - half) / TILE), j0 = Math.floor((origin[1] - half) / TILE), m = Math.ceil(size / TILE) + 1, on = new Uint8Array(m * m), y = new Float32Array(m * m), late = pacer(); yield 'grass tiles';
  for (let r = 0; r < n; r++) { const j = Math.floor(((r + 0.5) / k - half + origin[1]) / TILE) - j0; for (let c = 0; c < n; c++) { const p = (r * n + c) * 4; if (data[p] > 40 || data[p + 3] > 30) { const t = j * m + Math.floor(((c + 0.5) / k - half + origin[0]) / TILE) - i0; on[t] |= data[p] > 40 ? 3 : 2; } } if (r % 8 === 0 && late()) yield 'grass tiles'; }
  for (let j = 0; j < m; j++) { if (late()) yield 'grass tiles'; for (let i = 0; i < m; i++) if (on[j * m + i]) y[j * m + i] = surface.heightAt((i0 + i + 0.5) * TILE - origin[0], (j0 + j + 0.5) * TILE - origin[1]); }
  return { i0, j0, m, on, y };
}

/** Under a plant lies a dark picture, a flat sheet over the ground (contactShadows in mesh.js). Where grass stands the slope cuts it off in a straight line and
 *  blades stick out of it: those on a lawn are taken away, and returned as places for the ground's own shade. (Exported for the test.) */
export function liftShade(sheets, { n, size, half, data }) {
  const gone = []; if (!sheets?.isInstancedMesh) return gone; const e = sheets.instanceMatrix.array, k = n / size, cell = v => Math.min(n - 1, Math.max(0, Math.floor((v + half) * k))); let kept = 0;
  for (let i = 0; i < sheets.count; i++) { const o = i * 16, x = e[o + 12], z = e[o + 14];
    if (data[(cell(z) * n + cell(x)) * 4] > 100) gone.push({ x, z, crown: Math.hypot(e[o], e[o + 1], e[o + 2]) * 2 }); else { if (kept !== i) e.copyWithin(kept * 16, o, o + 16); kept++; } }
  if (kept < sheets.count) { sheets.count = kept; sheets.visible = kept > 0; sheets.instanceMatrix.needsUpdate = true; } return gone;
}

export function* grassSteps(scene, preset, surface, ground, lightField = null, trees = null) {
  const field = ground?.land; if (!field) return null;
  const roots = liftShade(trees?.getObjectByName('Contact shadows (plants)'), field); yield 'grass'; yield* field.shade([...(surface.treeList || []), ...roots]); const tiles = yield* tileMap(field, surface), high = heightPicture(surface.terrain); yield 'grass';
  const group = new THREE.Group(); group.name = 'Grass'; const c = preset.conditions || {}, night = preset.mood.night, snow = c.weather === 'snow', leafy = { spring: [0, 1, 1, 1], summer: [0, 1, 0.8, 0.35], autumn: [1, 0.55, 0.12, 0.05], winter: [0.35, 0.2, 0, 0] }[c.season] || [0, 1, 1, 1];
  const U = { ...field.uniforms, uDetail: { value: ground.landNoise }, uHeights: { value: high.t }, uHigh: { value: new THREE.Vector2(high.low, high.span) }, uGround: { value: new THREE.Vector4(field.half, surface.terrain.step, surface.terrain.n, 0) },
    uGrass: { value: new THREE.Vector4(1, 14, (c.season === 'winter' ? 0.78 : 1) * (snow ? 0.72 : 1), (snow ? 0.4 : 1) * Math.min(2.2, c.wind ?? 1)) }, uLifeTime: lifeTime, uNightDim: { value: night ? 1 : 0 }, uClouds: { value: ground.landClouds || 0 }, uLux: { value: lightField }, uLuxOn: { value: lightField ? 1 : 0 }, uLeafMark: leafMark, uLeaf: { value: new THREE.Vector4(...(snow ? [0, 0, 0, 0] : leafy)) }, uSheet: { value: null } };
  const finish = (body, extra = '') => { const m = new THREE.MeshStandardMaterial({ roughness: preset.mood.wet ? 0.42 : 0.82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: preset.mood.wet ? 0.9 : 0.75 });
    m.onBeforeCompile = shader => { Object.assign(shader.uniforms, U);
      shader.vertexShader = extra + PLACE + shader.vertexShader.replace('#include <beginnormal_vertex>', body).replace('#include <begin_vertex>', 'vec3 transformed = bladeAt; vStands = normalMatrix * objectNormal;').replace('#include <project_vertex>', '#include <project_vertex>\n  if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      shader.fragmentShader = `uniform float uLeafMark; varying vec4 vBlade; varying vec3 vLux, vStands;\n${extra ? 'uniform sampler2D uSheet;\n' + extra.replace(/uniform vec4 uLeaf;/, '') : ''}` + shader.fragmentShader
        .replace('#include <map_fragment>', extra ? 'vec4 picked = texture2D(uSheet, (vSheet.zw + clamp(vSheet.xy, 0.02, 0.98)) / vec2(4.0, 2.0)); if (picked.a < 0.5) discard; diffuseColor.rgb = vBlade.rgb * picked.rgb;' : 'diffuseColor.rgb = vBlade.rgb;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vStands); vec3 nonPerturbedNormal = normal;')                      // (both faces of a blade are lit as its upper one)
        .replace('#include <lights_fragment_end>', GLOW).replace('#include <opaque_fragment>', 'outgoingLight += vLux * (diffuseColor.rgb * 1.42 + 0.01);\n#include <opaque_fragment>')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = uLeafMark;'); };
    m.customProgramCacheKey = () => extra ? 'grass-scatter-1' : 'grass-blade-1'; return m; };
  const blade = finish(BLADE); blade.userData.detail = high.t;                                                                                 // (freed with the town: disposeSteps in world.js)
  const layer = (name, set, material, room, per) => { const g = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.BufferAttribute(set.pos, 3)); g.setIndex(new THREE.BufferAttribute(set.index, 1)); g.setAttribute('aTile', a); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material); mesh.name = name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; group.add(mesh);
    // the pictures in the water and in wet streets do without: they are drawn from another place than the eye
    const l = { mesh, a, room, count: 0, tris: set.tris, per }; mesh.onBeforeRender = (renderer, scene3, camera) => { const e = field.uniforms.uLandEye.value; const own = camera.isPerspectiveCamera && Math.abs(camera.position.x - e.x) + Math.abs(camera.position.y - e.y) + Math.abs(camera.position.z - e.z) < 2; if (own) seen = camera; g.instanceCount = own ? l.count : 0; }; return l; };
  let seen = null; const lite = quality.lite;
  const fine = layer('Grass near', setOf('fine', MOST, 4), blade, 260, MOST), mid = layer('Grass', setOf('mid', Math.round(MOST * MID), 2), blade, 900, Math.round(MOST * MID)), off = layer('Grass off', setOf('off', Math.round(MOST * OFF), 1), blade, 1400, Math.round(MOST * OFF)), far = layer('Grass far', setOf('far', Math.round(MOST * FAR), 1), blade, 3400, Math.round(MOST * FAR));
  let bits = null; if (!snow) { const N = lite ? 90 : 260, pos = new Float32Array(N * 12), index = new Uint16Array(N * 6); for (let i = 0; i < N; i++) { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z], v) => pos.set([i, x, z], (i * 4 + v) * 3)); index.set([0, 2, 1, 0, 3, 2].map(v => v + i * 4), i * 6); }
    U.uSheet.value = sheetOf(); bits = layer('Flowers and leaves', { pos, index, tris: 2 }, finish(SCATTER, 'uniform vec4 uLeaf; varying vec4 vSheet;\n'), 420, N); }
  const planes = Array.from({ length: 5 }, () => new THREE.Vector4()), at = new THREE.Vector3(), view = new THREE.Matrix4(), all = [fine, mid, off, far, bits].filter(Boolean);
  const put = (l, i, j) => { if (l.count < l.room) { const a = l.a.array, k = l.count++ * 2; a[k] = i; a[k + 1] = j; } };

  /** Chooses the tiles in view and the set each is drawn with. eye: the camera's place. */
  group.userData.update = eye => {
    if (!eye) return; const reach = Math.max(4, quality.grass), amount = AMOUNT[quality.level] ?? 1; field.uniforms.uLandEye.value.set(eye.x, eye.y, eye.z, reach); field.uniforms.uLandFine.value = amount; U.uGrass.value.x = amount; U.uGrass.value.y = Math.min(16, reach * 0.8);
    for (const l of all) l.count = 0; const d1 = reachOf(MID, amount) + 0.2, d2 = reachOf(OFF, amount) + 0.2, d3 = reachOf(FAR, amount) + 0.2, dF = U.uGrass.value.y, { i0, j0, m, on, y } = tiles, [ox, oz] = field.origin, r = reach + TILE * 0.71;
    let cut = false; if (seen && at.copy(seen.position).sub(eye).lengthSq() < 1) { cut = true; seen.updateMatrixWorld(); const e = view.multiplyMatrices(seen.projectionMatrix, seen.matrixWorldInverse).elements;
      for (let q = 0; q < 4; q++) { const s = q % 2 ? 1 : -1, o = q >> 1, p = planes[q].set(e[3] + s * e[o], e[7] + s * e[4 + o], e[11] + s * e[8 + o], e[15] + s * e[12 + o]); p.multiplyScalar(1 / Math.hypot(p.x, p.y, p.z)); } }
    const a0 = Math.max(0, Math.floor((eye.x - r + ox) / TILE) - i0), a1 = Math.min(m - 1, Math.floor((eye.x + r + ox) / TILE) - i0), b0 = Math.max(0, Math.floor((eye.z - r + oz) / TILE) - j0), b1 = Math.min(m - 1, Math.floor((eye.z + r + oz) / TILE) - j0);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const what = on[b * m + a]; if (!what) continue; const x = (i0 + a + 0.5) * TILE - ox, z = (j0 + b + 0.5) * TILE - oz, h = y[b * m + a], away = Math.hypot(x - eye.x, h - eye.y, z - eye.z) - TILE * 0.75; if (away > reach) continue;
      if (cut && away > 1) { let out = false; for (let q = 0; q < 4 && !out; q++) { const p = planes[q]; out = p.x * x + p.y * h + p.z * z + p.w < -2.6; } if (out) continue; }
      if (what & 1) put(away >= d3 ? far : away >= d2 ? off : away >= d1 ? mid : fine, i0 + a, j0 + b); if (bits && away < dF) put(bits, i0 + a, j0 + b); }
    for (const l of all) { l.mesh.visible = l.count > 0; if (!l.count) continue; l.a.clearUpdateRanges(); l.a.addUpdateRange(0, l.count * 2); l.a.needsUpdate = true;
      // no blade beyond the level's own number stands anywhere: leave them out of the call altogether
      l.mesh.geometry.setDrawRange(0, (l === bits ? l.per : Math.min(l.per, Math.ceil(MOST * amount))) * l.tris * 3); }
  };
  group.userData.triangles = () => all.reduce((s, l) => s + (l.mesh.visible ? l.count * l.mesh.geometry.drawRange.count / 3 : 0), 0);
  return group;
}

/** A colour of the ground as the weather and the hour have it: darker when wet, white under snow, and drained by night (ground.js has the same line). */
function dressed(hex, preset) {
  const t = preset.natural, h = mixHex(hex, '#1d211c', t.wet), c = new THREE.Color(t.snow ? mixHex(h, '#f1f4f6', t.snow) : h); if (!preset.mood?.night) return c;
  const l = 0.3 * c.r + 0.5 * c.g + 0.2 * c.b, k = 0.42 + 0.58 * (1 - THREE.MathUtils.smoothstep(l, 0.12, 0.55)); return c.lerp(new THREE.Color(0.86 * l, 0.94 * l, 1.08 * l), 0.62).multiplyScalar(k);
}
/** Open country past the edge of the square, in one tone: what wild.js lays on land the map says nothing about, seen from afar. Null for a look that keeps its flat colours. */
export function openTone(scene, preset) {
  const t = preset.natural; if (!t) return null; const K = climateOf(scene), parch = K.parch[preset.conditions?.season] ?? 0.1;
  return dressed(mixHex(K.earth, mixHex(mixHex(mixHex(t.lush, t.dry, 0.24), t.deep, 0.5), K.gold, parch), Math.min(1, K.grown * 1.5)), preset);
}
/** The ground between the houses of a town past the edge of the square, in one tone: the paving and worn earth that wild.js lays there, and the gardens among them, which somebody waters. */
export function townTone(scene, preset) {
  const t = preset.natural; if (!t) return null; const K = climateOf(scene), parch = (K.parch[preset.conditions?.season] ?? 0.1) * 0.5, garden = mixHex(mixHex(mixHex(t.lush, t.dry, 0.24), t.deep, 0.5), K.gold, parch);
  return dressed(mixHex(mixHex(mixHex(K.earth, K.stone, 0.5), mixHex('#7f7c75', '#6a6967', 0.4), 0.55), garden, 0.2 * Math.min(1, K.grown * 1.5)), preset);
}
/** The bed of the water past the edge of the square, which shows as a strip along its shore: sand by the sea; along a river or a lake the earth of its banks, damp. It was dry sand
    in every weather and by night, and stood out as a white band. */
export function bankTone(scene, preset) {
  if (!preset.natural) return null; const K = climateOf(scene), sea = (scene.water || []).some(w => w.kind === 'ocean');
  return dressed(sea ? preset.ground.sand : mixHex(mixHex(K.earth, K.stone, 0.35), '#3d3a31', 0.25), preset);
}
/** Gives the green beyond the square (foliage.js) the lawn's own colours, so that a park runs on over the square's edge: the tones land.js gives the square,
    halfway to the deep green a lawn has under and between trees (measured from 250 m up over Central Park). */
export function matchBeyond(root, preset) {
  const carpet = preset.natural && root?.getObjectByName?.('Green beyond'); if (!carpet) return; const t = preset.natural, m = carpet.material, before = m.onBeforeCompile;
  const lawn = dressed(mixHex(mixHex(t.lush, t.dry, 0.24), t.deep, 0.5), preset), wood = dressed(mixHex(t.deep, t.litter, 0.45), preset);
  m.onBeforeCompile = (shader, renderer) => { before.call(m, shader, renderer); if (shader.uniforms.uGrass) shader.uniforms.uGrass.value = lawn; if (shader.uniforms.uWood) shader.uniforms.uWood.value = wood; };
}
