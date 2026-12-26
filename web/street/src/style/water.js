// The look of water: waves, colour by depth, foam, rain rings and the mirror. ground.js builds the sheet (and world.js carries the sea on to the
// horizon with the same material); this file dresses its material. Everything that moves takes its phase from the common origin (scene.origin)
// and the shared clock, so the sea stays put when the walker moves into the next square. How much is drawn follows quality.water (0..3), live.
import * as THREE from 'three';
import { Grid, fillPolygon } from '../geo.js';
import { lifeTime } from '../life.js';
import { quality } from './quality.js';

/** Six waves, longest first: [direction (radians from the wind), length m, height m]. The vertex grid (2 m) carries the first four; the rest are in the normals only. */
export const WAVES = [[0, 34, 0.11], [0.55, 21, 0.07], [-0.6, 13, 0.045], [1.1, 8.2, 0.028], [-1.25, 5.1, 0.016], [0.3, 3.1, 0.01]];
const WIND = 2.2;                                                        // the wind's bearing, the same everywhere (so adjoining squares agree)
/** How rough each kind of water may get, 0..1: the open sea, down to a pond that hardly stirs. */
export const EXPOSURE = { ocean: 1, sea: 1, bay: 0.8, strait: 0.8, river: 0.2, lake: 0.16, lagoon: 0.16, water: 0.14, reservoir: 0.12, canal: 0.09, stream: 0.08, dock: 0.08, basin: 0.05, pond: 0.04, fountain: 0, swimming_pool: 0 };
const exposureOf = kind => EXPOSURE[kind] ?? 0.12;
/** Height of the swell (m) at a point of the common ground at a time, for exposure 1: what the shader draws, for anything that must float on it. */
export function waveHeight(x, z, t, waves = 4) {
  let h = 0; for (let i = 0; i < waves; i++) { const [a, L, A] = WAVES[i], k = 2 * Math.PI / L; h += A * Math.sin(k * (Math.cos(WIND + a) * x + Math.sin(WIND + a) * z) - Math.sqrt(9.81 * k) * t); }
  return h;
}
/** Water's own colours by place and kind: [deep, shallow] for salt and for fresh water. Warm seas are turquoise over sand, cold ones grey-green; rivers carry silt. */
export function waterPalette(lat = 40, sea = '#4f8dab', fresh = '#4a9aa6') {
  const c = h => new THREE.Color(h), warm = Math.min(1, Math.max(0, (36 - Math.abs(lat)) / 12)), cold = Math.min(1, Math.max(0, (Math.abs(lat) - 46) / 12));
  // (dark: these are lit by sun and sky like any surface, and the sky's reflection lies on top. Only a warm sea over sand is turquoise; a bay, a harbour,
  // a northern river or a park lake is grey-green to brown-green, the same near the quay as far out.)
  const deep = c('#172f2b').lerp(c('#064a66'), warm).lerp(c('#162823'), cold).lerp(c(sea).multiplyScalar(0.25), 0.08), shallow = c('#2b3d31').lerp(c('#3fc0b0'), warm).lerp(c('#2a372b'), cold).lerp(c(sea).multiplyScalar(0.4), 0.08);
  return { deep, shallow, freshDeep: c('#1a2a1c').lerp(c(fresh).multiplyScalar(0.25), 0.08), freshShallow: c('#343b25').lerp(c(fresh).multiplyScalar(0.4), 0.08), warm };
}

const VERT_HEAD = `
uniform mat4 uReflMatrix; uniform sampler2D uShore; uniform float uWetSize, uLifeTime, uWaveAmp; uniform vec2 uOrigin; uniform vec4 uWaves[6];
attribute vec2 aFlow; attribute float aDepth;
varying vec4 vReflCoord; varying vec2 vFlow, vWetUv, vP0; varying float vDepth; varying vec3 vWP;
`;
const VERT_BODY = `#include <begin_vertex>
  { float far = max(abs(position.x), abs(position.z)) / uWetSize; if (far > 3.5) transformed.xz *= 5200.0 / (far * uWetSize); }   // the far sea's last ring is drawn out to the horizon: from a height its end showed as a pale band under the sky
  vec4 wp0 = modelMatrix * vec4(transformed, 1.0); vP0 = wp0.xz + uOrigin; vFlow = aFlow; vDepth = aDepth;
  vReflCoord = uReflMatrix * wp0;
  if (uWaveAmp > 0.0) {
    vec2 suv = wp0.xz / uWetSize + 0.5; vec4 sh = texture2D(uShore, suv);
    float rim = max(abs(suv.x - 0.5), abs(suv.y - 0.5));                    // the swell is drawn in the square only; it lies down towards the edge, where the far sea (a few big faces) takes over
    float amp = uWaveAmp * sh.g * smoothstep(0.5, 7.0, sh.r * 63.75) * (1.0 - smoothstep(0.38, 0.485, rim));
    if (amp > 0.0) for (int i = 0; i < 4; i++) { vec4 w = uWaves[i]; float ph = w.z * dot(w.xy, vP0) - sqrt(9.81 * w.z) * uLifeTime;
      transformed.y += amp * w.w * sin(ph); transformed.xz += w.xy * (amp * w.w * 0.6 * cos(ph)); }
  }
  vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWetUv = vWP.xz;`;
const FRAG_HEAD = `
uniform sampler2D uRefl, uWetMask, uShore, uRipple, uFar; uniform vec3 uFarB; uniform float uReflStrength, uLifeTime, uWetSize, uWQ, uWaveAmp, uRain, uOpenSea, uSunUp, uClear, uAlpha0; uniform vec2 uOrigin; uniform vec4 uWaves[6];
uniform vec3 uDeep, uShallow, uFreshDeep, uFreshShallow, uFoamColor, uSkyTop, uSkyHorizon;
varying vec4 vReflCoord; varying vec2 vFlow, vWetUv, vP0; varying float vDepth; varying vec3 vWP;
float wHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }
vec2 wRing(vec2 p, float t, float cell) {                                  // one raindrop's rings in each cell, born at its own moment
  vec2 g = floor(p / cell), f = p / cell - g - 0.5; float h = wHash(g * 1.7 + 3.1), age = fract(t * 0.9 + h);
  vec2 d = f - (vec2(wHash(g + 9.2), wHash(g + 4.7)) - 0.5) * 0.5; float r = length(d), x = (r - age * 0.45) * 42.0;
  return d / max(r, 0.001) * sin(x) * exp(-x * x * 0.035) * (1.0 - age) * (1.0 - smoothstep(0.42, 0.5, r));
}
float wMirrorK = 0.0; vec3 wWorldN = vec3(0.0, 1.0, 0.0), wV = vec3(0.0, 1.0, 0.0); float wFoam = 0.0;
`;
// Replaces <normal_fragment_maps>: the surface's own normal, colour, roughness and foam. (No depth is compared here: the shore is where the ground's
// mesh comes up through the sheet, and how deep the water is comes from the surface, by vertex and by the map of distances to the bank.)
const FRAG_BODY = `
  float wOut = max(abs(vWetUv.x), abs(vWetUv.y));                           // past the square the shore is the map's own outline of the water round about, not the far sea's big faces
  float wetK = wOut > uWetSize * 0.5 ? (wOut < uFarB.y ? texture2D(uFar, vWetUv / uFarB.z + 0.5).r : 1.0) : texture2D(uWetMask, vWetUv / uWetSize + 0.5).r; if (wetK < (wOut > uWetSize * 0.5 ? 0.44 : 0.3)) discard;
  vec2 suv = vWetUv / uWetSize + 0.5; vec4 sh = texture2D(uShore, suv);
  float out0 = max(abs(suv.x - 0.5), abs(suv.y - 0.5)), outK = uOpenSea * smoothstep(0.5, 0.9, out0);      // past the square: the open sea
  float shoreD = sh.r * 63.75 + outK * 60.0 + 6.0 * clamp((wOut - uWetSize * 0.5) / 10.0, 0.0, 1.0),   /* (no surf drawn out from the square's last cells) */ kindK = mix(sh.g, 1.0, outK), salt = mix(sh.b, 1.0, outK);
  float expo = kindK * smoothstep(0.5, 7.0, shoreD);
  vec3 toEye = cameraPosition - vWP; float dist = length(toEye); vec3 V = toEye / dist; wV = V;
  float fw = max(length(dFdx(vP0)), length(dFdy(vP0)));                    // metres of water under one pixel: no wave shorter than a few of these is drawn
  float t = uLifeTime, flowLen = length(vFlow);
  // the swell
  vec2 slope = vec2(0.0); float wh = 0.0, lost = 0.0, amp = uWaveAmp * expo;
  if (uWQ > 0.5 && amp > 0.0) { int count = uWQ > 1.5 ? 6 : 4;
    for (int i = 0; i < 6; i++) { if (i >= count) break; vec4 w = uWaves[i]; float ph = w.z * dot(w.xy, vP0) - sqrt(9.81 * w.z) * t, keep = 1.0 - smoothstep(0.12, 0.45, fw * w.z * 0.159), s = amp * w.w * w.z;
      slope += w.xy * (s * cos(ph) * keep); wh += w.w * sin(ph) * keep; lost += s * s * (1.0 - keep * keep); } }
  // ripples: the same small relief at two or three sizes, each drifting its own way; along a river they ride the current (two phases, cross-faded)
  vec2 rp = vP0, drift = vec2(-0.021, 0.047) * t * 3.9; float fa = fract(t * 0.3), fb = fract(t * 0.3 + 0.5);
  vec2 n1 = mix(texture2D(uRipple, rp / 3.9 + drift - vFlow * (0.62 * fa)).xy, texture2D(uRipple, rp / 3.9 + drift - vFlow * (0.62 * fb) + 0.37).xy, flowLen > 0.0 ? abs(1.0 - 2.0 * fa) : 0.0) * 2.0 - 1.0;
  vec2 detail = n1 * 0.5;
  if (uWQ > 0.5) { vec2 q = vec2(rp.x * 0.83 - rp.y * 0.56, rp.x * 0.56 + rp.y * 0.83); detail += (texture2D(uRipple, q / 11.3 - drift * 0.31).xy * 2.0 - 1.0) * 0.6; }
  if (uWQ > 1.5) { vec2 q = vec2(rp.x * 0.39 + rp.y * 0.92, -rp.x * 0.92 + rp.y * 0.39); detail += (texture2D(uRipple, q / 41.0 + drift * 0.07).xy * 2.0 - 1.0) * 0.5; }
  float calm = 0.16 + 0.84 * smoothstep(0.0, 0.5, kindK + flowLen * 0.6);     // a pond's ripples are slight
  slope += detail * (0.21 * calm) * (uWQ > 0.5 ? 1.0 : 1.5);
  if (uRain > 0.0 && uWQ > 0.5) { float near = 1.0 - smoothstep(0.02, 0.09, fw); if (near > 0.0) { vec2 rr = wRing(rp, t, 0.9) + (uWQ > 1.5 ? wRing(rp + 5.3, t * 1.13 + 0.4, 0.57) : vec2(0.0)); slope += rr * (0.5 * near * uRain); } lost += 0.0015 * uRain; }
  wWorldN = normalize(vec3(-slope.x, 1.0, -slope.y));
  if (dot(wWorldN, V) < 0.02) wWorldN = normalize(wWorldN + V * (0.02 - dot(wWorldN, V)));   // (a far wave's back never faces away: it would mirror the sea bed)
  normal = normalize(mat3(viewMatrix) * wWorldN);
  float NdV = max(dot(wWorldN, V), 0.0), fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  // colour: what the water scatters back, by the depth light has to cross
  float od = max(vDepth, 0.0) * 0.8 + shoreD * mix(0.04, 0.16, salt) + outK * 6.0;
  float deepK = 1.0 - exp(-od * mix(1.1, uClear, salt));
  vec3 body = mix(mix(uFreshShallow, uShallow, salt), mix(uFreshDeep, uDeep, salt), deepK);
  body = mix(body, body * vec3(1.3, 1.02, 0.62), min(1.0, flowLen * 2.0) * (1.0 - salt));                     // a river carries silt: browner
  body += mix(uFreshShallow, uShallow, salt) * (0.2 * clamp(wh / 0.16, 0.0, 1.0) * expo);                // crests are thinner: lighter and greener
  float alpha = mix(mix(0.74 + 0.2 * min(1.0, flowLen * 2.5), uAlpha0, salt), 1.0,   /* (a river carries silt: its bed does not show) */ 1.0 - exp(-od * mix(1.8, uClear * 1.7, salt)));
  // foam: where the water meets wall or beach, and on breaking crests in open water
  if (uWQ > 0.5) {
    float fn = wNoise(rp * 1.9 + drift * 6.0 - vFlow * t * 0.8) * 0.65 + wNoise(rp * 5.3 - drift * 9.0) * 0.35, open = smoothstep(0.03, 0.4, kindK);
    float lap = 0.45 + 0.35 * sin(t * 0.9 + rp.x * 0.21 + rp.y * 0.17) + 0.8 * expo;
    wFoam = (1.0 - smoothstep(0.15, 0.5 + lap, shoreD + 0.7 * fn)) * smoothstep(0.25, 0.75, fn + 0.25 * open) * (0.15 + 0.85 * open);
    if (uWQ > 1.5) wFoam = max(wFoam, 0.7 * smoothstep(0.7, 1.0, wh / 0.2 + fn * 0.5 - 0.3) * smoothstep(0.35, 0.8, wNoise(rp * 11.0 + drift * 4.0) + fn * 0.4) * smoothstep(0.6, 0.95, expo) * smoothstep(1.05, 1.4, uWaveAmp) *   /* (white horses only in a wind: rain or a grey day) */ (1.0 - smoothstep(0.1, 0.5, fw)));
    wFoam = max(wFoam, smoothstep(0.72, 0.95, fn) * smoothstep(0.8, 1.0, flowLen) * (1.0 - salt) * 0.2);                                // fast water shows white streaks
    #ifdef BEACH_SURF
      float bd = texture2D(uWetMask, suv).g * 31.875;
      float swell = sin(dot(rp, vec2(0.19, 0.29)) + t * 0.71) + 0.43 * sin(dot(rp, vec2(0.77, -0.32)) - t * 0.8);
      float phase = bd * 1.34 + t * 1.83 + 1.32 * swell + fn * 1.2;
      float bfade = (1.0 - smoothstep(10.0, 26.0, bd)) * (1.0 - smoothstep(0.46, 0.51, out0));
      float crest = smoothstep(0.61, 0.99, cos(phase)) * (1.0 - smoothstep(0.35, 2.8, fwidth(phase)));
      wFoam = max(wFoam, bfade * max(1.0 - smoothstep(0.65, 2.55, bd + 0.4 * swell), crest * (0.64 + 0.32 * sin(phase * 0.45 + swell))) * clamp(0.3 + fn, 0.04, 1.0));
      body = mix(body, uShallow * 1.15, bfade * 0.45); alpha = mix(alpha, min(alpha, 0.55), bfade * (1.0 - wFoam));   // over the sand the sea is thin and clear
    #endif
    wFoam = clamp(wFoam, 0.0, 1.0);
  }
  if (uWQ > 2.5 && uSunUp > 0.0) {                                                                         // sunlight gathered by the ripples onto a shallow bed
    vec2 cq = rp * 4.3 + detail * 2.2; float ca = sin(cq.x + t * 0.9) * sin(cq.y * 1.13 - t * 0.7) + sin(cq.x * 0.61 - cq.y * 0.8 + t * 0.5);
    body += uShallow * (pow(clamp(1.0 - abs(ca) * 0.9, 0.0, 1.0), 5.0) * 0.5 * (1.0 - deepK) * (1.0 - deepK) * uSunUp * (1.0 - smoothstep(0.01, 0.04, fw)));
  }
  diffuseColor.rgb = mix(body, uFoamColor, wFoam * 0.9);
  diffuseColor.a = mix(max(alpha, fres), 1.0, wFoam) * smoothstep(0.3, 0.55, wetK);
  // what the pixel cannot show of the waves under it roughens the gloss instead (a wide, soft glitter path far out rather than sparkle)
  roughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + 3.0 * lost + (uWQ > 0.5 ? 0.0 : 0.012) + 0.3 * smoothstep(0.004, 0.25, fw) * (0.04 + 0.1 * calm)) + wFoam * 0.6, 0.04, 1.0);
  wMirrorK = uReflStrength > 0.0 ? uReflStrength * (1.0 - wFoam) : 0.0;
`;
// Replaces <aomap_fragment>, after the lights: the mirrored town, bent by the waves, takes the place of the sky map's reflection.
// Replaces <fog_fragment>: far water fades into the sky's own colour at the horizon (read from the sky map that lights the scene) rather than the
// haze colour of the land, so sea and sky meet without a line.
const FRAG_FOG = `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    vec3 haze = fogColor; float skyward = max(uOpenSea, smoothstep(500.0, 1800.0, vFogDepth));   // (far out any water goes over into the sky: in the haze of a rainy day, darker than that, the end of a lake was a dark line under it)
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
      haze = mix(haze, textureLod(envMap, envMapRotation * normalize(vec3(-wV.x, 0.012, -wV.z)), 0.0).rgb, skyward);
    #else
      haze = mix(haze, uSkyHorizon, skyward);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, fogFactor);
  #endif
`;
const FRAG_MIRROR = `
  #ifdef USE_ENVMAP
    reflectedLight.indirectSpecular /= max(envMapIntensity, 0.05);       // water mirrors the sky at its full brightness, however much the sky map is turned down as a light: or the sea is darker than the sky it meets
  #else
    { float f0 = 0.02 + 0.98 * pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 5.0);                // no sky map to mirror (the plainest finish): the sky's two colours stand in
      reflectedLight.indirectSpecular += mix(uSkyHorizon, uSkyTop, clamp(reflect(-wV, wWorldN).y * 1.6, 0.0, 1.0)) * (f0 * (1.0 - wFoam)); }
  #endif
  if (wMirrorK > 0.0) {
    vec3 mv = normalize(vViewPosition);
    vec2 bend = wWorldN.xz * (uWQ > 1.5 ? 1.0 : 0.6); float reach = 14.0 / (14.0 + length(vViewPosition));
    vec2 ruv = vReflCoord.xy / vReflCoord.w + vec2(bend.x * 0.25, abs(bend.x) + abs(bend.y)) * (0.02 + 0.09 * reach);    // (drawn out downwards, as lights are on water)
    vec3 mirrored = texture2D(uRefl, clamp(ruv, 0.002, 0.998)).rgb;
    float mf = 0.02 + 0.98 * pow(1.0 - max(dot(mv, normal), 0.0), 5.0);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, mirrored * mf, wMirrorK * (1.0 - smoothstep(0.35, 0.8, roughnessFactor)));
  }
`;

/**
 * Dresses the water mesh's material. reflection: the uniforms play.js fills each frame (uRefl, uReflMatrix, uReflStrength) with uWetMask, uWetSize;
 * surf: the beach's surf is on (uWetMask.g = metres from sand). A generator: it yields between its longer steps.
 */
export function* dressWater(mesh, { scene, preset, surface, reflection, surf, ripple }) {
  const mood = preset.mood || {}, m = mesh.material, wet = surface.wet, wn = wet.n, half = scene.size / 2;
  // a map of the water, one texel per cell: r metres from the bank (x4), g how exposed the water is, b salt (1) or fresh (0)
  const kinds = new Grid(wet.size, wet.cell * 4), salt = new Grid(wet.size, wet.cell * 4), KN = kinds.n, coarse = i => Math.min(KN - 1, (i / wn | 0) >> 2) * KN + Math.min(KN - 1, (i % wn) >> 2);   // (the kinds on a grid four times as coarse: a bay's polygon is filled in one go, and at the map's own fineness that took a frame or two)
  for (const w of [...scene.water].sort((a, b) => exposureOf(a.kind) - exposureOf(b.kind))) { yield 'water kinds'; fillPolygon(kinds, w.rings, Math.max(1, Math.round(exposureOf(w.kind) * 255))); if (exposureOf(w.kind) >= 0.8) fillPolygon(salt, w.rings, 255); }
  yield 'water kinds';
  // (each step below is cut into rows, a few thousand cells at a time: the next square is built between the frames of this one)
  const shore = new Float32Array(wn * wn), open = new Float32Array(wn * wn), tmp = new Float32Array(wn * wn), ROWS = 16, D2 = Math.SQRT2;
  yield 'water shore';
  for (let r = 0; r < wn; r++) { if (r % (ROWS * 4) === 0) yield 'water shore'; for (let i = r * wn, e = i + wn; i < e; i++) shore[i] = wet.data[i] ? 1e9 : 0; }                 // metres to the bank: geo.js distanceField, in slices
  for (let r = 0; r < wn; r++) { if (r % ROWS === 0) yield 'water shore'; for (let c = 0; c < wn; c++) { const i = r * wn + c; let v = shore[i]; if (!v) continue;
    if (c > 0) v = Math.min(v, shore[i - 1] + 1); if (r > 0) { v = Math.min(v, shore[i - wn] + 1); if (c > 0) v = Math.min(v, shore[i - wn - 1] + D2); if (c < wn - 1) v = Math.min(v, shore[i - wn + 1] + D2); } shore[i] = v; } }
  for (let r = wn - 1; r >= 0; r--) { if (r % ROWS === 0) yield 'water shore'; for (let c = wn - 1; c >= 0; c--) { const i = r * wn + c; let v = shore[i]; if (!v) continue;
    if (c < wn - 1) v = Math.min(v, shore[i + 1] + 1); if (r < wn - 1) { v = Math.min(v, shore[i + wn] + 1); if (c < wn - 1) v = Math.min(v, shore[i + wn + 1] + D2); if (c > 0) v = Math.min(v, shore[i + wn - 1] + D2); } shore[i] = v * wet.cell; } }
  for (let r = 0; r < wn; r++) { if (r % (ROWS * 2) === 0) yield 'water shore'; for (let i = r * wn, e = i + wn; i < e; i++) open[i] = wet.data[i] ? (kinds.data[coarse(i)] || 30) / 255 * Math.min(1, Math.max(0, (shore[i] - 3) / 45)) : -1; }
  // how exposed: the kind's own roughness where there is a long reach of water about, spread out so a quay on the bay gets the bay's waves and a side canal none
  // (a running sum along rows, then along columns: the same work however wide the spread)
  const R = Math.max(2, Math.round(9 / wet.cell));
  for (const [src, dst, stride] of [[open, tmp, 1], [tmp, open, wn]]) for (let a = 0; a < wn; a++) { if (a % ROWS === 0) yield 'water exposure';
    const base = stride === 1 ? a * wn : a; let sum = 0, count = 0;
    for (let k = 0; k < Math.min(R, wn); k++) { const v = src[base + k * stride]; if (v >= 0) { sum += v; count++; } }
    for (let t = 0; t < wn; t++) { const i = base + t * stride;
      if (t + R < wn) { const v = src[i + R * stride]; if (v >= 0) { sum += v; count++; } }
      if (t - R - 1 >= 0) { const v = src[i - (R + 1) * stride]; if (v >= 0) { sum -= v; count--; } }
      dst[i] = wet.data[i] === 0 ? -1 : count ? Math.max(0, sum / count) : 0; } }
  yield 'water map'; const data = new Uint8Array(wn * wn * 4);
  for (let r = 0; r < wn; r++) { if (r % (ROWS * 2) === 0) yield 'water map'; for (let i = r * wn, e = i + wn; i < e; i++) { data[i * 4] = Math.min(255, Math.round(shore[i] * 4)); data[i * 4 + 1] = Math.round(255 * Math.max(0, open[i])); data[i * 4 + 2] = salt.data[coarse(i)]; data[i * 4 + 3] = 255; } }
  // (land beside water takes its neighbour's exposure and salt, so the filtered edge does not fade them out)
  for (let pass = 0; pass < 2; pass++) for (let r = 1; r < wn - 1; r++) { if (r % (ROWS * 2) === 1) yield 'water edge'; for (let c = 1; c < wn - 1; c++) { const i = r * wn + c; if (wet.data[i] || data[i * 4 + 3] !== 255) continue; let g = 0, b = 0, hit = 0; for (const k of [i - 1, i + 1, i - wn, i + wn]) if (wet.data[k] || (pass && data[k * 4 + 3] === 254)) { g = Math.max(g, data[k * 4 + 1]); b = Math.max(b, data[k * 4 + 2]); hit = 1; } if (hit) { data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 254 - pass; } } }
  const shoreMap = new THREE.DataTexture(data, wn, wn, THREE.RGBAFormat); shoreMap.magFilter = shoreMap.minFilter = THREE.LinearFilter; shoreMap.needsUpdate = true;
  // how deep, at each corner of the sheet: the water's level less the bed's, from the surface
  yield 'water depth'; const pos = mesh.geometry.attributes.position, depth = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) { if (i % 2500 === 2499) yield 'water depth'; depth[i] = Math.max(0, pos.getY(i) - surface.heightAt(Math.max(-half, Math.min(half, pos.getX(i))), Math.max(-half, Math.min(half, pos.getZ(i))))); }
  mesh.geometry.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  const [farMap, farB] = yield* farPicture(scene, half);
  // colours, by place, hour, weather and season
  const ocean = scene.water.some(w => exposureOf(w.kind) >= 0.8), pal = paletteNow(scene, preset), warm = pal.warm, c = preset.conditions || {};
  const wind = mood.precipitation === 'rain' ? 1.45 : c.weather === 'cloudy' ? 1.2 : 1;
  const u = Object.assign(reflection, { uShore: { value: shoreMap }, uFar: { value: farMap }, uFarB: { value: farB }, uRipple: { value: ripple }, uLifeTime: lifeTime, uOrigin: { value: new THREE.Vector2(...(scene.origin || [0, 0])) },
    uWaves: { value: WAVES.map(([a, L, A]) => new THREE.Vector4(Math.cos(WIND + a), Math.sin(WIND + a), 2 * Math.PI / L, A)) }, uWQ: { value: 0 }, uWaveAmp: { value: 0 }, uRain: { value: mood.precipitation === 'rain' ? 1 : 0 },
    uOpenSea: { value: ocean ? 1 : 0 }, uClear: { value: 1.3 - 0.95 * warm }, uAlpha0: { value: 0.86 - 0.44 * warm }, uSunUp: { value: mood.night || mood.precipitation ? 0 : c.weather === 'cloudy' ? 0.3 : 1 },
    uDeep: { value: pal.deep }, uShallow: { value: pal.shallow }, uFreshDeep: { value: pal.freshDeep }, uFreshShallow: { value: pal.freshShallow }, uSkyTop: { value: new THREE.Color(mood.skyTop || '#6fa4dc') }, uSkyHorizon: { value: new THREE.Color(mood.skyHorizon || '#cfe2ee') }, uFoamColor: { value: new THREE.Color('#e9f1f2').multiplyScalar(mood.night ? 0.45 : 1) } });
  m.map?.dispose(); m.map = null; m.normalMap = null; m.color.set('#ffffff'); m.metalness = 0; m.roughness = 0.06; m.opacity = 1; m.envMapIntensity = 1.25;
  if (surf) m.defines = { ...m.defines, BEACH_SURF: 1 };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader.replace('#include <normal_fragment_maps>', FRAG_BODY).replace('#include <aomap_fragment>', FRAG_MIRROR).replace('#include <fog_fragment>', FRAG_FOG);
  };
  m.customProgramCacheKey = () => (surf ? 'water3-beach' : 'water3');
  // the level in use now (style/quality.js), read as each picture is drawn: both the town's water and the far sea share this material
  m.onBeforeRender = () => { const q = Math.min(quality.water ?? 0, quality.lite ? 1 : 3); u.uWQ.value = q; u.uWaveAmp.value = q > 0 ? wind : 0; };
  mesh.userData.saltAt = (x, z) => salt.at(x, z) > 0;
  mesh.userData.waveAt = (x, z) => { const i = wet.index(x, z), o = scene.origin || [0, 0]; return wet.data[i] ? wind * Math.max(0, open[i]) * Math.min(1, Math.max(0, (shore[i] - 0.5) / 6.5)) * waveHeight(x + o[0], z + o[1], lifeTime.value) : 0; };
}

/** The water's colours at this place, in this weather and season and at this hour. */
function paletteNow(scene, preset) {
  const pal = waterPalette(scene.center?.[0] ?? 40, preset.water?.seaColor, preset.water?.color), mood = preset.mood || {}, c = preset.conditions || {};
  const grey = (mood.precipitation === 'snow' ? 0.45 : mood.precipitation ? 0.35 : c.weather === 'cloudy' ? 0.3 : 0) + (c.season === 'winter' ? 0.15 : 0), dim = mood.night ? 0.3 : 1;
  for (const col of Object.values(pal)) { if (!col.isColor) continue; const l = col.r * 0.3 + col.g * 0.55 + col.b * 0.15; col.lerp(new THREE.Color(l, l * 1.02, l * 1.05), grey).multiplyScalar(dim); }
  return pal;
}
/** The water round about, past the square (raw.outside: one cell to 10 m), as a picture the far sea and the land beyond are both cut by, and where it holds: [texture, (from, to, width of the picture)]. */
function* farPicture(scene, half) {
  const O = scene.outside?.rows?.length === scene.outside?.n ** 2 ? scene.outside : null, far = new Uint8Array(O ? O.n * O.n : 1);
  if (O) for (let r = 0; r < O.n; r++) { if (r % 64 === 0) yield 'water beyond'; for (let i = r * O.n, e = i + O.n; i < e; i++) far[i] = O.shore?.length === O.rows.length ? Math.round((O.shore.charCodeAt(i) - 48) * 255 / 9) : O.rows.charCodeAt(i) === 49 ? 255 : 0; }
  const map = new THREE.DataTexture(far, O ? O.n : 1, O ? O.n : 1, THREE.RedFormat); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return [map, new THREE.Vector3(half, O ? half + O.reach - O.cell : 0, O ? O.n * O.cell : 1)];
}
/** Water round about a square that has none of its own: there is no town's water to carry on, so the land out there is painted as water, up to the mapped shore and, past the map's picture, in the
    faces that are all water (the attribute aWet): dark, with the sky lying on it the flatter one looks. (It was left out of the land, and the sky stood in the hole: a river beside the square was a gap in the ground.) */
export function* paintBeyond(material, scene, preset) {
  const [map, bounds] = yield* farPicture(scene, scene.size / 2), pal = paletteNow(scene, preset), mood = preset.mood || {}, before = material.onBeforeCompile; material.waterBeyond = map;   // (a texture of its own on the material goes with it: disposeSteps in world.js)
  const u = { uFar: { value: map }, uFarB: { value: bounds }, uDeep: { value: pal.deep.lerp(pal.freshDeep, 0.5) }, uSkyTop: { value: new THREE.Color(mood.skyTop || '#6fa4dc') }, uSkyHorizon: { value: new THREE.Color(mood.skyHorizon || '#cfe2ee') } };
  material.onBeforeCompile = (shader, renderer) => { before?.call(material, shader, renderer); Object.assign(shader.uniforms, u);
    shader.vertexShader = 'attribute float aWet; varying float vWet; varying vec3 vFar;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWet = aWet; vFar = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = 'uniform sampler2D uFar; uniform vec3 uFarB, uDeep, uSkyTop, uSkyHorizon; varying float vWet; varying vec3 vFar;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wetHere = max(abs(vFar.x), abs(vFar.z)) < uFarB.y ? smoothstep(0.4, 0.5, texture2D(uFar, vFar.xz / uFarB.z + 0.5).r) : smoothstep(0.45, 0.55, vWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, wetHere);`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        { float down = clamp(normalize(cameraPosition - vFar).y, 0.0, 1.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uSkyHorizon, uSkyTop, clamp(down * 1.6, 0.0, 1.0)), wetHere * (0.02 + 0.98 * pow(1.0 - down, 5.0))); }`)
      .replace(/\}\s*$/, '  gl_FragColor.a *= 1.0 - wetHere * smoothstep(500.0, 1800.0, distance(vFar, cameraPosition));\n}'); };   // (far out it thins into the real sky: in the haze of the land its end was a hard dark line under the night sky)
  material.customProgramCacheKey = () => 'land-beyond-painted'; material.needsUpdate = true;
}

/** The land beyond the square gives way where the map has water there (the far sea is drawn under it, level, and shows through): the shore is the mapped line. */
export function cutBeyond(material, water) {
  const u = water?.userData.reflection; if (!u?.uFar || !u.uFarB.value.y) return false;
  const before = material.onBeforeCompile; material.onBeforeCompile = (shader, renderer) => { before?.call(material, shader, renderer); shader.uniforms.uFar = u.uFar; shader.uniforms.uFarB = u.uFarB;
    shader.vertexShader = 'varying vec2 vFarXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFarXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = 'uniform sampler2D uFar; uniform vec3 uFarB; varying vec2 vFarXZ;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  { float o = max(abs(vFarXZ.x), abs(vFarXZ.y)); if (o > uFarB.x && o < uFarB.y && texture2D(uFar, vFarXZ / uFarB.z + 0.5).r > 0.45) discard; }'); };
  material.customProgramCacheKey = () => 'land-beyond-cut'; material.needsUpdate = true; return true;
}
