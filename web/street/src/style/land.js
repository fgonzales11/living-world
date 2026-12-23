// What the open ground is made of, for the ground's own finish (ground.js) and for the grass that stands on it (grass.js): one picture of the square with
// how much lawn there is (r), how tall it grows (g), how loose the bare ground is — earth, sand, gravel (b) — and how much it lies under trees (a);
// and one set of colours, worked out by the same lines of shader for the soil and for the blades, so that where the blades end nothing shows.
// Used only for a preset that naturalGround has been over: the drawn looks (storybook, 'code') keep the flat colours they had.
import * as THREE from 'three';
import { C } from '../surface.js';
import { rng, hash2 } from '../geo.js';
import { lotBlobs, lotRnd, mixHex, urbanField } from '../lot.js';
import { quality } from './quality.js';

/** Lawn as photographs have it, by season: fresh growth, what the sun has dried, the deep green of shade; bare soil and the leaves that lie on it. */
export const TONES = {
  spring: { lush: '#61793a', dry: '#878a52', deep: '#445a2c', soil: '#6d5c47', litter: '#6d5a3f' },
  summer: { lush: '#5a7434', dry: '#8d8a52', deep: '#40552a', soil: '#75634c', litter: '#6f5c40' },
  autumn: { lush: '#68713a', dry: '#8f8350', deep: '#4b542d', soil: '#66543f', litter: '#8a5a2c' },
  winter: { lush: '#6d6f45', dry: '#8b8159', deep: '#525536', soil: '#5f5040', litter: '#5f4c38' },
};
/** Takes the poster colours out of a preset's green and bare ground, in every season and weather. Last of all, on the preset as it will be drawn. */
export function naturalGround(look) {
  if (look.name === 'storybook') return look;
  const c = look.conditions || {}, t = TONES[c.season] || TONES.spring, G = look.ground = { ...look.ground };
  const wet = look.mood.wet ? (c.weather === 'rain' ? 0.13 : 0.08) : 0, snow = c.weather === 'snow' ? 0.8 : 0, dress = hex => { const h = mixHex(hex, '#1d211c', wet); return snow ? mixHex(h, '#f1f4f6', snow) : h; };
  Object.assign(G, { grass: dress(mixHex(t.lush, t.dry, 0.24)), wood: dress(mixHex(t.deep, t.litter, 0.45)), farm: dress(mixHex(t.lush, t.dry, 0.55)), weed: dress(mixHex(t.lush, t.dry, 0.6)), soil: dress(t.soil) });
  G.lot = mixHex(G.lot, dress('#786d60'), 0.8); G.sand = mixHex(G.sand, dress('#c8b893'), 0.6); if (G.play) G.play = mixHex(G.play, dress('#a68a66'), 0.6);
  look.natural = { ...t, wet, snow }; return look;
}

/** Metres of growth for a value of the picture's g; the shader has the same line. */
export const tallness = g => 0.026 + 0.09 * g + 0.62 * g * g;
/** The g for what the map calls a piece of green. A mown lawn is 3 to 6 cm, a park a little rougher, a meadow knee-high. */
export const growth = kind => ({ garden: 0.12, golf: 0.08, golf_course: 0.08, flowerbed: 0.2, village_green: 0.16, recreation_ground: 0.16, park: 0.22, dog_park: 0.24, meadow: 0.66, grassland: 0.72, scrub: 0.8, shrub: 0.74, heath: 0.74, greenfield: 0.6, wood: 0.5, forest: 0.5, orchard: 0.4, farm: 0.5, cemetery: 0.2 })[kind] ?? 0.18;

const mark = (cover, high, loose) => `rgb(${Math.round(cover * 255)},${Math.round(high * 255)},${Math.round(loose * 255)})`;
const PAVED = mark(0, 0, 0);

/** Holds the uniforms at once (the ground's materials want them); draw() fills the picture in, a generator that stops often. */
export function landField(scene, preset, surface) {
  if (!preset.natural) return null;
  const size = scene.size, half = size / 2, n = Math.min(quality.lite ? 1024 : 2048, Math.ceil(size * 4)), k = n / size, origin = scene.origin || [0, 0], t = preset.natural, colour = hex => ({ value: new THREE.Color(mixHex(hex, '#1d211c', t.wet)) });
  const data = new Uint8Array(n * n * 4), texture = new THREE.DataTexture(data, n, n); texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter;
  const uniforms = { uLand: { value: texture }, uLandAt: { value: new THREE.Vector4(size, origin[0], origin[1], t.snow) }, uLandEye: { value: new THREE.Vector4(0, -1e4, 0, 1) }, uLandDetail: { value: detailLayers() }, uLandFine: { value: 1 },
    uLush: colour(t.lush), uDry: colour(t.dry), uDeep: colour(t.deep), uSoil: colour(t.soil), uLitter: colour(t.litter), uLandWet: { value: preset.mood.wet ? (preset.conditions?.weather === 'rain' ? 1 : 0.6) : 0 } };

  function* draw() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = n; const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = mark(0, 0, 0.72); ctx.fillRect(0, 0, n, n); ctx.setTransform(k, 0, 0, k, n / 2, n / 2); ctx.lineCap = ctx.lineJoin = 'round';
    const line = (points, width, style, alpha = 1) => { ctx.globalAlpha = alpha; ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath(); points.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); ctx.stroke(); ctx.globalAlpha = 1; };
    const trace = rings => { ctx.beginPath(); for (const ring of rings) { ring.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); ctx.closePath(); } };
    const fill = (rings, style) => { trace(rings); ctx.fillStyle = style; ctx.fill('evenodd'); };
    // the same order as the painter's (ground.js): the drifts of weeds on unmarked land, steep banks, the railway's stone, the map's green, banks of water, gardens, roads
    const urban = urbanField(scene), weeds = mark(0.8, 0.34, 0.8), earth = mark(0, 0, 0.9), gravel = mark(0, 0, 1); let count = 0;
    for (const b of lotBlobs(-half - 20, -half - 20, size + 40, urban)) { ctx.fillStyle = b.gravel ? gravel : b.soil ? earth : weeds; if (++count % 60 === 0) yield 'land';
      for (const [f, al] of [[1, 0.34], [0.84, 0.45], [0.66, 0.6]]) { ctx.globalAlpha = Math.min(1, b.alpha * al * 1.5); ctx.beginPath(); ctx.ellipse(b.x, b.z, b.r * f, b.r * b.squash * f, b.turn, 0, 6.2832); ctx.fill(); } }
    { const cell = 5, y = (x, z) => surface.heightAt(x, z); ctx.fillStyle = mark(0.85, 0.5, 0.8);
      for (let j = Math.floor(-half / cell); j * cell < half; j++) { if (j % 2 === 0) yield 'land'; for (let i = Math.floor(-half / cell); i * cell < half; i++) { const x = (i + 0.5) * cell, z = (j + 0.5) * cell, slope = Math.hypot(y(x + 3, z) - y(x - 3, z), y(x, z + 3) - y(x, z - 3)) / 6; if (slope < 0.16) continue;
        const town = urban(x, z); if (town > 0.8) continue; const al = Math.min(1, (slope - 0.16) / 0.14) * (1 - town * 0.8), r = cell * (0.8 + lotRnd(i, j, 71) * 0.35);
        for (const [f, q] of [[1, 0.4], [0.75, 0.6], [0.5, 0.85]]) { ctx.globalAlpha = al * q; ctx.beginPath(); ctx.ellipse(x + (lotRnd(i, j, 72) - 0.5) * 2, z + (lotRnd(i, j, 73) - 0.5) * 2, r * f, r * f * (0.7 + lotRnd(i, j, 74) * 0.3), lotRnd(i, j, 75) * 3.14, 0, 6.2832); ctx.fill(); } } }
      ctx.globalAlpha = 1; }
    yield 'land'; for (const r of scene.roads) if (r.kind === 'rail' && !r.tram && !r.bridge && !r.elevated) { line(r.points, 26, gravel, 0.6); line(r.points, 14, gravel); }
    for (const v of scene.viaducts || []) line(v.points, 13, PAVED);
    const area = rings => { let a = 0; const p = rings[0]; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); };
    for (const a of scene.areas) { if (a.kind === 'grass' || a.kind === 'farm') { yield 'land'; trace(a.rings); ctx.strokeStyle = mark(1, growth(a.was ?? a.kind) + 0.1, 0.8); for (const [w, al] of [[3.4, 0.25], [1.6, 0.35]]) { ctx.lineWidth = w; ctx.globalAlpha = al; ctx.stroke(); } ctx.globalAlpha = 1; } }
    for (const a of scene.areas) { yield 'land'; const g = growth(a.was ?? a.kind);
      if (a.finish === 'gravel') fill(a.rings, gravel); else if (a.kind === 'grass') fill(a.rings, mark(1, g, 0.6)); else if (a.kind === 'wood') fill(a.rings, mark(0.42, 0.5, 0.9)); else if (a.kind === 'farm') fill(a.rings, mark(0.9, 0.5, 0.9)); else if (a.kind === 'cemetery') fill(a.rings, mark(0.86, g, 0.7));
      else if (a.kind === 'sand') { fill(a.rings, mark(0, 0, 1)); if (area(a.rings) > 3000) yield* dunes(ctx, a); } else if (a.kind === 'plaza') fill(a.rings, PAVED); else if (a.kind === 'play') fill(a.rings, a.was === 'pitch' && area(a.rings) > 2400 ? mark(0.95, 0.1, 0.8) : mark(0, 0, 0.6)); }   // (a pitch as big as a football field is turf; a small one is a hard court)
    const bank = mark(1, 0.5, 0.8); for (const w of scene.water) if (w.kind !== 'ocean') for (const r of w.rings) { yield 'land'; line([...r, r[0]], 13, bank); line([...r, r[0]], 2.6, PAVED); }
    for (const s of scene.streams) { line(s.points, s.width + 7, bank); line(s.points, s.width + 1.6, PAVED); }
    // round the buildings: kept ground, and in some gardens a lawn or a bed (the same draw of lots as the painter's)
    let done = 0; const shown = scene.buildings.filter(b => !b.style?.hide && !surface.courtBuildings?.has(b)), ringOf = b => [...b.rings[0], b.rings[0][0]];
    for (const b of shown) { if (++done % 12 === 0) yield 'land'; for (const r of b.rings) line([...r, r[0]], 9.5, mark(0, 0, 0.62)); }
    for (const b of shown) { if (++done % 12 === 0) yield 'land'; const kind = b.style?.kind || b.kind; if (kind === 'shed' || kind === 'warehouse') continue; const loop = ringOf(b);
      if (kind === 'house') { const dense = b.seed % 100 < 34 && b.seed % 4 !== 0 && urban(b.rings[0][0][0], b.rings[0][0][1]) > 0.75, h = dense ? 40 + b.seed % 30 : b.seed % 100, w = 4.2 + (b.seed % 7) * 0.75;
        if (h < 34) { line(loop, w + 3, mark(1, 0.13, 0.6), 0.45); line(loop, w, mark(1, 0.13, 0.6), 0.85); } else if (h < 56 || h >= 86) line(loop, w, PAVED); else if (h < 70) line(loop, w, gravel); else line(loop, w * 0.45, mark(0.7, 0.4, 0.9), 0.7); }
      else if (kind === 'temple' || kind === 'shrine') line(loop, 6, gravel); else if (kind !== 'townhouse') line(loop, 6, PAVED); }
    yield 'land';
    // where people walk the edge is worn: thin and trodden beside a path, gone on it
    const paths = scene.roads.filter(r => r.kind !== 'rail' && !r.bridge && !r.elevated);
    for (const r of paths) if (r.kind === 'footpath' || r.kind === 'steps') { if (++done % 6 === 0) yield 'land'; for (const [w, al] of [[2.2, 0.22], [1.2, 0.3], [0.6, 0.4]]) line(r.points, r.width + w, mark(0, 0.05, 0.9), al); }
    for (const r of paths) { if (++done % 12 === 0) yield 'land'; line(r.points, r.width + 2 * (r.sidewalk || 0), PAVED); }
    for (const b of scene.buildings) if (!b.style?.hide && !(b.minHeight > 0)) { if (++done % 20 === 0) yield 'land'; fill(b.rings, PAVED); }
    for (const b of surface.bridges || []) if (b.points.length > 2 && !b.deck) line(b.points.slice(1, -1).map(p => [p[0], p[1]]), b.width + 0.6, earth);
    for (const [x, z, r] of surface.bare || []) { ctx.fillStyle = earth; ctx.beginPath(); ctx.arc(x, z, r, 0, 6.2832); ctx.fill(); }

    // read it back in strips, leaving out what only the surface's own classes know: water, decks, courts, parking, a forecourt that is kept
    const grid = surface.grid, asked = new Uint8Array(grid.n * grid.n), open = (code, x, z) => { if (code === C.LOT && (surface.hardAt?.(x, z) || surface.forecourtAt?.(x, z) || surface.cycleAt?.(x, z) || surface.stationSquare?.maintained(x, z) || surface.underViaduct?.(x, z))) return 0;
      if (surface.parkAt?.(x, z) || surface.deck?.at(x, z)) return 0; return code === C.GRASS || code === C.WOOD || code === C.FARM || code === C.CEMETERY || code === C.PLAY || code === C.LOT || code === C.SAND ? 1 : 0; };
    yield 'land'; for (let y0 = 0; y0 < n; y0 += 8) { const rows = Math.min(8, n - y0), px = ctx.getImageData(0, y0, n, rows).data;
      for (let r = 0; r < rows; r++) { const z = (y0 + r + 0.5) / k - half, gr = grid.col(z) * grid.n;
        for (let c = 0; c < n; c++) { const p = (r * n + c) * 4; if (px[p] + px[p + 2] < 8) continue;
          const x = (c + 0.5) / k - half, g = gr + Math.min(grid.n - 1, ((c + 0.5) / k / grid.cell) | 0); if (!asked[g]) asked[g] = 1 + open(grid.data[g], x, z); const o = ((y0 + r) * n + c) * 4; if (asked[g] === 1) { if (grid.data[g] === C.LOT) data[o + 2] = px[p + 2]; continue; }
          data[o] = px[p]; data[o + 1] = px[p + 1]; data[o + 2] = px[p + 2]; } }
      yield 'land'; }
    canvas.width = canvas.height = 1; texture.needsUpdate = true;
  }
  /** Marram and sea oats: loose clumps behind a beach, never where the sea comes or people lie. */
  function* dunes(ctx, a) {
    const cell = 2.2, [ox, oz] = origin; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of a.rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const near = (x, z, what, reaches) => { for (const r of reaches) for (let q = 0; q < 12; q++) { const u = x + Math.cos(q * 0.5236) * r, v = z + Math.sin(q * 0.5236) * r; if (Math.abs(u) < half && Math.abs(v) < half && what(surface.classAt(u, v))) return true; } return false; };
    x0 = Math.max(x0, -half); x1 = Math.min(x1, half); z0 = Math.max(z0, -half); z1 = Math.min(z1, half);
    for (let j = Math.floor((z0 + oz) / cell); j * cell - oz < z1; j++) { yield 'dunes'; for (let i = Math.floor((x0 + ox) / cell); i * cell - ox < x1; i++) {
      const random = rng(hash2(i, j) + 3), x = (i + random()) * cell - ox, z = (j + random()) * cell - oz, roll = random(), drift = Math.sin(i * 0.21 + Math.sin(j * 0.13) * 2) + Math.sin(j * 0.17 + i * 0.06); if (roll > 0.72 || surface.classAt(x, z) !== C.SAND || near(x, z, v => v === C.WATER, [8, 18, 28])) continue;
      const inland = near(x, z, v => v !== C.SAND && v !== C.WATER, [5, 12, 20]); if (roll > (inland ? 0.3 + 0.22 * drift : 0.012)) continue;
      const r = 0.45 + random() * 0.9; ctx.fillStyle = mark(1, 0.78 + random() * 0.2, 1); for (const [f, al, off] of [[1.3, 0.3, 0.5], [1, 0.35, 0], [0.6, 0.5, -0.3]]) { ctx.globalAlpha = al; ctx.beginPath(); ctx.ellipse(x + (random() - 0.5) * r * off * 2, z + (random() - 0.5) * r * off * 2, r * f, r * f * (0.6 + random() * 0.4), random() * 3.1, 0, 6.2832); ctx.fill(); } ctx.globalAlpha = 1; } }
  }
  /** The ground under each tree: thinner grass and what has fallen from it. After the trees are planted. */
  function* shade(trees = []) {
    let q = 0; for (const t of trees) { if (++q % 40 === 0) yield 'land shade'; const r = Math.max(1, (t.crown || 3) * 0.62), c0 = Math.max(0, Math.floor((t.x - r + half) * k)), c1 = Math.min(n - 1, Math.ceil((t.x + r + half) * k)), r0 = Math.max(0, Math.floor((t.z - r + half) * k)), r1 = Math.min(n - 1, Math.ceil((t.z + r + half) * k));
      for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) { const d = Math.hypot((x + 0.5) / k - half - t.x, (y + 0.5) / k - half - t.z) / r; if (d >= 1) continue; const o = (y * n + x) * 4 + 3; data[o] = Math.max(data[o], 255 * (1 - d * d)); } }
    texture.needsUpdate = true;
  }
  return { n, size, half, origin, data, uniforms, draw, shade };
}

/** Shader lines both share. TEX: how a picture is read (a vertex has no neighbours to choose a mip level by). They want uDetail, the ground's own soft noise. */
export const LAND_GLSL = `
  uniform sampler2D uLand; uniform vec4 uLandAt, uLandEye; uniform vec3 uLush, uDry, uDeep, uSoil, uLitter; uniform float uLandWet;
  float blotch(vec2 w, float s) { return clamp((TEX(uDetail, w * s).g - 0.5) * 3.2 + 0.5, 0.0, 1.0); }
  float tallness(float g) { return 0.026 + 0.09 * g + 0.62 * g * g; }
  /* close to a trunk or under a shrub the sky is shut out */
  float rootShade(float a) { return 1.0 - 0.58 * smoothstep(0.72, 1.0, a); }
  /* half-bare ground is grass here and earth there, not a thin green veil */
  float coverAt(float c, vec2 w) { return smoothstep(0.24, 0.6, c + (blotch(w.yx, 0.093) * 0.55 + blotch(w, 0.83) * 0.45 - 0.5) * 0.6 * (1.0 - abs(2.0 * c - 1.0))); }
  /* none grows against a trunk */
  float coverOf(vec4 land, vec2 w) { return land.r > 0.02 ? coverAt(land.r, w) * (1.0 - smoothstep(0.95, 1.0, land.a + (blotch(w, 0.37) - 0.5) * 0.07)) : 0.0; }
  vec3 lawnColour(vec2 w, float g, float tree) {
    float a = blotch(w, 0.0017), b = blotch(mat2(0.8, 0.6, -0.6, 0.8) * w, 0.0113), c = blotch(mat2(0.6, -0.8, 0.8, 0.6) * w, 0.071);
    vec3 col = mix(uLush, uDry, 0.72 * smoothstep(0.46, 1.05, a * 0.42 + b * 0.38 + c * 0.24 + g * 0.24));
    col = mix(col, uDeep, 0.62 * smoothstep(0.62, 0.12, a * 0.3 + b * 0.4 + c * 0.3));
    col = mix(col, uDeep, tree * 0.3) * (0.88 + 0.24 * c);
    col = mix(col, uLitter * (0.7 + 0.5 * c), tree * smoothstep(0.35, 0.8, blotch(w, 0.19) * 0.7 + tree * 0.35) * 0.48);
    return mix(col, vec3(0.8, 0.84, 0.9), uLandAt.w * 1.12);
  }`;

/** For the ground's own shader, in the place where its colour has been read from the painted pictures. */
export const LAND_COLOUR = `
      vec4 land = TEX(uLand, vGroundXZ / uLandAt.x + 0.5); vec2 landW = vGroundXZ + uLandAt.yz; vec3 landRelief = vec3(0.0);
      landK = coverOf(land, landW); float lawn = max(smoothstep(0.08, 0.3, land.r), smoothstep(0.02, 0.07, diffuseColor.g - diffuseColor.r)) * (1.0 - smoothstep(0.92, 0.98, land.b)) * (1.0 - uLandAt.w), worn = lawn * (1.0 - landK); looseK = max(land.b * (1.0 - landK), worn);   // (a lawn without grass is earth, though the painter went on with green; between tufts in sand there is sand)
      { float away = length(vViewPosition), close = 1.0 - smoothstep(12.0, 90.0, away); vec2 dx = dFdx(landW), dy = dFdy(landW);
        if (max(looseK, lawn) > 0.02) { float soft = smoothstep(0.75, 0.95, land.b) * smoothstep(0.24, 0.5, diffuseColor.g) * smoothstep(0.05, 0.14, diffuseColor.r - diffuseColor.b), broad = blotch(landW, 0.0063), mid = blotch(landW.yx, 0.047);   // what is all loose, pale and yellow is sand; the rest earth and stone
          vec3 bare = diffuseColor.rgb * (0.82 + 0.2 * broad + 0.16 * mid); bare = mix(bare, mix(uSoil, uLitter, land.a * 0.6) * (0.75 + 0.5 * mid), lawn);
          vec4 grain = mix(landDetail(landW / 1.7, 1.0, dx / 1.7, dy / 1.7), landDetail(landW / 2.6, 2.0, dx / 2.6, dy / 2.6), soft);
          bare *= mix(1.0, 0.42 + 1.16 * grain.b, close * (1.0 - 0.45 * soft)); landRelief += vec3(grain.r - 0.5, grain.a, grain.g - 0.5) * looseK * close * (1.0 - 0.8 * uLandAt.w); diffuseColor.rgb = mix(diffuseColor.rgb, bare, max(looseK, lawn)); }
        if (landK > 0.01) { vec3 turf = lawnColour(landW, land.g, land.a); vec4 blades = landDetail(landW / 1.13, 0.0, dx / 1.13, dy / 1.13);
          float under = (1.0 - smoothstep(0.3, 0.95, distance(vec3(vGroundXZ.x, vGroundY, vGroundXZ.y), uLandEye.xyz) / uLandEye.w)) * (1.0 - uLandAt.w) * (0.45 + 0.55 * uLandFine);   // between standing blades it is dark, and the more so the more of them there are
          turf *= mix(1.0, 0.36 + 1.28 * blades.b, close * (1.0 - 0.75 * uLandAt.w) * (1.0 - 0.45 * under)) * mix(0.88, 1.0, max(uLandAt.w, uLandWet)) * (1.0 - 0.34 * under);   // (a lawn seen whole is half shade: as dark as blades and ground are together)
          landRelief = mix(landRelief, vec3(blades.r - 0.5, blades.a, blades.g - 0.5) * close * (1.0 - 0.7 * uLandAt.w), landK); diffuseColor.rgb = mix(diffuseColor.rgb, turf, landK); }
        diffuseColor.rgb *= mix(1.0, rootShade(land.a), max(landK, worn));
        landBump = landRelief.xz * (1.0 - smoothstep(6.0, 40.0, away)); }`;
export const LAND_HEAD = `#define LAND_GREEN
  #define TEX(t, u) texture2D(t, u)
  uniform highp sampler2DArray uLandDetail; uniform float uLandFine; varying float vGroundY; float landK = 0.0, looseK = 0.0; vec2 landBump = vec2(0.0);
  /* the same small picture laid over and over shows: each place takes it from one of eight offsets, and neighbours run into each other */
  vec4 landDetail(vec2 uv, float layer, vec2 dx, vec2 dy) { float k = texture2D(uDetail, uv * 0.037).g * 26.0, i = floor(k), f = fract(k); vec2 a = sin(vec2(3.0, 7.0) * i) * 0.5, b = sin(vec2(3.0, 7.0) * (i + 1.0)) * 0.5;
    vec4 p = textureGrad(uLandDetail, vec3(uv + a, layer), dx, dy); if (uLandFine < 0.5) return p; vec4 q = textureGrad(uLandDetail, vec3(uv + b, layer), dx, dy); return mix(p, q, smoothstep(0.2, 0.8, f - 0.12 * (p.b - q.b))); }
  ${LAND_GLSL}\n`;
export const LAND_NORMAL = 'normal = normalize(normal - (viewMatrix * vec4(landBump.x, 0.0, landBump.y, 0.0)).xyz * mix(1.5, 1.9, landK));';
export const LAND_ROUGH = 'roughnessFactor = mix(roughnessFactor, mix(0.96, 0.62, uLandWet), max(landK, looseK * 0.85));';

/** Grass seen from above, gravelly earth, and sand: relief (r, g), tone about its mean (b). Drawn once for all towns. */
let layers = null;
function detailLayers() {
  if (layers) return layers;
  const S = quality.lite ? 256 : 512, all = new Uint8Array(S * S * 4 * 3), u = S / 512;
  const sheet = (paint, layer, relief) => {
    const c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d', { willReadFrequently: true }), random = rng(91 + layer * 7);
    const wrapped = (x, y, r, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) { ctx.save(); ctx.translate(x + ox, y + oy); f(); ctx.restore(); } };
    paint(ctx, random, wrapped); const px = ctx.getImageData(0, 0, S, S).data, h = new Float32Array(S * S); let mean = 0; for (let i = 0; i < h.length; i++) mean += h[i] = px[i * 4] / 255; mean /= h.length;
    const at = (x, y) => h[((y + S) % S) * S + (x + S) % S];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, o = (layer * S * S + i) * 4, gx = (at(x + 1, y) - at(x - 1, y)) * relief, gy = (at(x, y + 1) - at(x, y - 1)) * relief, l = Math.hypot(gx, gy, 1);
      all[o] = 127.5 + 127 * gx / l; all[o + 1] = 127.5 + 127 * gy / l; all[o + 2] = Math.max(0, Math.min(255, 255 * (h[i] / mean * 0.5))); all[o + 3] = 255 / l; }
  };
  sheet((ctx, random, wrapped) => { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(0, 0, S, S); ctx.lineCap = 'round';
    for (let i = 0; i < 5200; i++) { const up = i / 5200, x = random() * S, y = random() * S, a = random() * 6.283, len = (18 + random() * 34) * u, bend = (random() - 0.5) * len * 0.7, v = Math.round(48 + up * 105 + random() * 62), w = (1.3 + random() * 1.9) * u;
      wrapped(x, y, len, () => { ctx.rotate(a); ctx.strokeStyle = `rgb(${v},${v},${v})`; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.quadraticCurveTo(0, bend, len / 2, bend * 0.3); ctx.stroke(); }); } }, 0, 1.5);
  sheet((ctx, random, wrapped) => { ctx.fillStyle = '#7c7c7c'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const r = (18 + random() * 50) * u, v = random() < 0.5 ? 96 : 150; wrapped(random() * S, random() * S, r, () => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${v},${v},${v},0.3)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r); }); }
    for (let i = 0; i < 2600; i++) { const r = (1.2 + random() ** 4 * 9) * u, v = Math.round(95 + random() * 110), turn = random() * 6.283, flat = 0.62 + random() * 0.3; wrapped(random() * S, random() * S, r * 2.4, () => { ctx.rotate(turn); ctx.scale(1, flat); ctx.fillStyle = 'rgba(30,30,30,0.5)'; ctx.beginPath(); ctx.arc(r * 0.22, r * 0.3, r * 1.12, 0, 6.283); ctx.fill();
      const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 0, 0, 0, r); g.addColorStop(0, `rgb(${v + 28},${v + 28},${v + 28})`); g.addColorStop(1, `rgb(${v - 34},${v - 34},${v - 34})`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill(); }); } }, 1, 1.2);
  sheet((ctx, random) => { const img = ctx.createImageData(S, S), w = (x, y) => { const p = x / S * 6.2832, q = y / S * 6.2832; return 0.5 + 0.2 * Math.sin(q * 7 + 1.3 * Math.sin(p * 2) + 0.8 * Math.sin(p * 3 + q * 2)) + 0.08 * Math.sin(q * 13 - 1.1 * Math.sin(p * 3 + 1) + p) + 0.07 * Math.sin(p * 2 + q); };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4, grain = random(), v = 255 * (w(x, y) * 0.62 + 0.19) + (grain - 0.5) * 46 + (grain > 0.992 ? 50 : grain < 0.006 ? -60 : 0); img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255; } ctx.putImageData(img, 0, 0); }, 2, 1.1);
  layers = new THREE.DataArrayTexture(all, S, S, 3); layers.wrapS = layers.wrapT = THREE.RepeatWrapping; layers.magFilter = THREE.LinearFilter; layers.minFilter = THREE.LinearMipmapLinearFilter; layers.generateMipmaps = true; layers.anisotropy = quality.lite ? 2 : 8; layers.needsUpdate = true;
  return layers;
}
