// What one hears in the street: quietly, and made here out of noise and tones (Web Audio), so there is nothing to fetch and nobody's recording to credit;
// but for the few words people say when something happens (manners.js BARKS), which a speech model has spoken beforehand (tools/make-voices.py).
// It follows what is on screen: the traffic that is there, how hard it blows and through how many trees, rain, water near by, birds by the hour and the season,
// crickets on a warm evening, people who talk, footsteps on the ground there is, and whatever one rides. hear() is arithmetic (what is loud, from what is known of
// the place; tests/sound.mjs); createSoundscape() plays it. A browser lets a page be heard only after a touch or a key: until then there is no sound and no cost.
import { C } from './surface.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), hyp = Math.hypot, ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const GREEN = new Set([C.GRASS, C.WOOD, C.FARM, C.CEMETERY]), LOOSE = new Set([C.SAND, C.FOOTPATH, C.LOT]);
/** How loud each layer is at most (1 = full scale). Everything is subtle: together they stay some 30 dB below full scale. */
const LEVEL = 0.62;          // (the limiter after it adds some 8 dB of its own)
export const LOUD = { hum: 0.065, wash: 0.036, wind: 0.07, leaves: 0.017, water: 0.05, rain: 0.04, crickets: 0.007, voices: 0.024, car: 0.075, tram: 0.09, step: 0.14, bird: 0.06, ride: 0.05, coaster: 0.15, arc: 0.16, words: 0.3, plane: 0.09 };

/** What lies round a place: trees near (0..1), green ground (0..1), how near water is (0..1) and how much of it (0..1), how near a busy road is (0..1). ears: { x, z }. */
export function around(surface, ears) {
  const half = surface.half ?? Infinity, inside = (x, z) => Math.abs(x) < half - 1 && Math.abs(z) < half - 1; let trees = 0, green = 0, wet = 0, near = 0, road = 0, n = 0;
  for (const t of surface.treeList || []) { const dx = t.x - ears.x, dz = t.z - ears.z; if (Math.abs(dx) < 32 && Math.abs(dz) < 32) trees += Math.max(0, 1 - hyp(dx, dz) / 32); }
  for (const r of [4, 10, 20, 34, 55]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + r, x = ears.x + Math.sin(a) * r, z = ears.z + Math.cos(a) * r; if (!inside(x, z)) continue; n++;
    if (surface.wet?.at(x, z)) { wet++; near = Math.max(near, 1 - r / 70); } else { const c = surface.classAt(x, z); if (GREEN.has(c) && r < 40) green++; if (c === C.ARTERIAL) road = Math.max(road, 1 - r / 90); else if (c === C.STREET) road = Math.max(road, 0.55 - r / 130); } }
  return { trees: clamp(trees / 5), green: clamp(green / 16), near, wet: n ? wet / n : 0, road };
}
/**
 * How loud each lasting layer is, 0..1 of its LOUD. place: see around(); hour, weather, season, wind (1: the usual breeze), gust (0..1.4, now), high (metres above the ground).
 */
export function hear({ place, hour = 12, weather = 'clear', season = 'summer', wind = 1, gust = 0.7, high = 0, cars = 0, talking = 0 }) {
  const awake = 0.28 + 0.72 * ramp(4.5, 8, hour) * (1 - 0.75 * ramp(19.5, 24, hour)), wet = weather === 'rain', snow = weather === 'snow', up = ramp(15, 90, high), bare = season === 'winter', warm = season === 'summer' || season === 'autumn', night = hour > 19 || hour < 5;
  return {
    hum: (0.45 + 0.4 * place.road + 0.03 * Math.min(6, cars)) * awake * (snow ? 0.55 : 1) * (1 - 0.35 * place.green), wash: (0.25 + 0.75 * place.road) * awake * (wet ? 1.5 : snow ? 0.4 : 1) * (1 - 0.3 * place.green) * (1 - 0.4 * up),
    wind: clamp((0.16 + 0.5 * Math.max(0, wind - 0.6)) * gust + up * 0.35), leaves: clamp(place.trees * (bare ? 0.2 : 1) * wind * gust * gust * 0.9) * (1 - up),
    water: place.near * (0.35 + 0.65 * clamp(place.wet * 3)) * (0.8 + 0.2 * wind) * (1 - 0.6 * up), rain: wet ? 0.9 : 0, crickets: warm && night && !wet && !snow ? clamp(place.green * 0.8 + place.trees * 0.4) * (1 - 0.4 * clamp(wind - 1)) * (1 - up) * (season === 'summer' ? 1 : 0.5) : 0,
    voices: clamp(talking) * (1 - up),
    /** songs a minute */ birds: wet || snow || wind > 2.5 ? 0 : (place.trees * 0.7 + place.green * 0.3 + 0.08) * (bare ? 0.35 : season === 'spring' ? 1.3 : 1) * (26 * ramp(4.2, 5.2, hour) * (1 - ramp(7, 10, hour)) + 11 * ramp(6, 8, hour) * (1 - ramp(18, 20.5, hour))) * (1 - up),
  };
}
/** What a foot makes of the ground: 'hard', 'grass', 'loose' or 'boards', and whether it splashes. */
export const footing = (k, weather) => ({ on: weather === 'snow' ? 'snow' : GREEN.has(k) || k === C.PLAY ? 'grass' : LOOSE.has(k) ? 'loose' : k === C.PROMENADE ? 'boards' : 'hard', wet: weather === 'rain' });
/** Metres from one step to the next at a pace. */
export const pacing = v => (v < 2.2 ? 0.42 + 0.24 * v : Math.min(1.9, 0.72 + 0.16 * v));

// ------------------------------------------------------------------ the raw material
function noises(ctx, random) {
  const rate = ctx.sampleRate, make = (seconds, fill, channels = 1) => { const n = Math.round(rate * seconds), lap = Math.round(rate * 0.25), b = ctx.createBuffer(channels, n, rate);
    for (let c = 0; c < channels; c++) { const raw = fill(n + lap), out = b.getChannelData(c); for (let i = 0; i < n; i++) out[i] = raw[i]; for (let i = 0; i < lap; i++) { const k = i / lap; out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); } } return b; };          // (its end leads into its beginning)
  const level = a => { let s = 0; for (const v of a) s += v * v; const k = 0.25 / Math.sqrt(s / a.length || 1); for (let i = 0; i < a.length; i++) a[i] *= k; return a; };
  const white = n => level(Float32Array.from({ length: n }, () => random() * 2 - 1));
  const pink = n => { const a = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; a[i] = b0 + b1 + b2 + w * 0.1848; } return level(a); };
  const brown = n => { const a = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v = v * 0.997 + (random() * 2 - 1) * 0.05; a[i] = v; } return level(a); };
  // people who talk some way off: a few voices with their own pitch and vowels, in syllables, without a word in them
  const babble = n => { const a = new Float32Array(n), r = rate; for (let who = 0; who < 4; who++) { const base = [112, 128, 196, 214][who]; let ph = 0, env = 0, goal = 0, left = 0, f1 = 500, f2 = 1400, t1 = 500, t2 = 1400, pitch = base, y1 = 0, y2 = 0, z1 = 0, z2 = 0, rest = Math.floor(random() * r * 2), c1 = 0, c2 = 0, last = 0;
      for (let i = 0; i < n; i++) { if (rest > 0) { rest--; goal = 0; } else if (--left <= 0) { left = Math.floor(r * (0.11 + random() * 0.16)); goal = random() < 0.2 ? 0 : 0.5 + random() * 0.5; t1 = 300 + random() * 450; t2 = 900 + random() * 1200; if (random() < 0.07) rest = Math.floor(r * (0.4 + random() * 1.6)); }
        env += (goal - env) * 25 / r; if (i % 64 === 0) { f1 += (t1 - f1) * 0.05; f2 += (t2 - f2) * 0.05; pitch += (base * (0.92 + 0.22 * env) - pitch) * 0.02; c1 = 2 * Math.cos(2 * Math.PI * f1 / r) * 0.985; c2 = 2 * Math.cos(2 * Math.PI * f2 / r) * 0.98; }
        ph += pitch / r; if (ph > 1) ph -= 1; const breath = (ph < 0.12 ? 1 - ph / 0.12 : 0) + (random() - 0.5) * 0.05, x = breath - last * 0.97; last = breath; const u = x * 0.03 + c1 * y1 - 0.970225 * y2, w = x * 0.05 + c2 * z1 - 0.9604 * z2; y2 = y1; y1 = u; z2 = z1; z1 = w; a[i] += (u + w * 0.7) * env; } } return level(a); };
  // crickets: a trill of short pulses at 4 to 5 kHz, two of them out of step
  const chirr = n => { const a = new Float32Array(n), r = rate; for (const [f, beat, off] of [[4150, 0.62, 0], [4720, 0.71, 0.3]]) for (let i = 0; i < n; i++) { const t = i / r + off, u = t % beat; if (u < 0.24) { const p = (u % 0.03) / 0.03; a[i] += Math.sin(2 * Math.PI * f * t) * (p < 0.6 ? Math.sin(Math.PI * p / 0.6) : 0) * Math.sin(Math.PI * u / 0.24); } } return level(a); };
  // rain: a hiss of drops, some of them near
  const patter = n => { const a = white(n); for (let i = 0; i < n; i++) a[i] *= 0.35; for (let k = 0; k < n / rate * 260; k++) { const at = Math.floor(random() * (n - 400)), g = random() ** 3 * 3, f = 1800 + random() * 4200, d = 60 + random() * 200; for (let i = 0; i < d; i++) a[at + i] += Math.sin(2 * Math.PI * f * i / rate) * g * Math.exp(-6 * i / d) * 0.4; } return level(a); };
  return { white: make(2.5, white), pink: make(5, pink, 2), brown: make(6, brown, 2), babble: make(9, babble), chirr: make(4.4, chirr), patter: make(4, patter, 2) };
}

/**
 * The sound of the street view. lite: a phone (fewer things heard at once). context: makes an audio context (a check passes one of its own); listen: whether to wait for a touch or a key.
 * update(dt, state) once a picture: { world, me: { x, y, z, v, heading }, camera, cars, people, standing, ride: null | 'motorcycle' | 'car' | 'horse' | 'spacecar', push, climb: how hard the last works and how fast it rises, above: metres over what lies below it, grounded, wind, time, blowsAt(x, z) }.
 */
export function createSoundscape({ lite = false, volume = 0.6, context = null, listen = true, random = Math.random } = {}) {
  let ctx = null, N = null, master = null, beds = null, movers = [], tram = null, engine = null, craft = null, arc = null, coaster = null, jet = null, clack = 0, place = null, look = 0, bird = 4, on = volume, was = null, walked = 0, foot = 1, blown = 0.7, awake = false; const feet = new Map(), panel = new WeakMap();
  const S = { get on() { return Boolean(ctx) && awake; }, levels: {}, steps: 0, songs: 0 };
  const put = (param, v, slow = 0.12) => { if (Math.abs((panel.get(param) ?? 1e9) - v) < Math.max(1e-5, Math.abs(v) * 0.01)) return; panel.set(param, v); param.setTargetAtTime(v, ctx.currentTime, slow); };
  const gain = (v = 0, to = master) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filter = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, pan = to => { const p = ctx.createStereoPanner(); p.connect(to); return p; };
  const loop = (buffer, to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, random() * buffer.duration); return s; }, tone = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  function begin(c) {
    ctx = c; N = noises(ctx, random); const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 12; out.attack.value = 0.004; out.release.value = 0.2; out.knee.value = 6; out.connect(ctx.destination);
    master = gain(0, out); master.gain.setTargetAtTime(on * LEVEL, ctx.currentTime + 0.1, 1.1); const bed = (buffer, chain, rate) => { const g = gain(0); let to = g; for (const [type, f, q] of chain.slice().reverse()) to = filter(type, f, q, to); loop(buffer, to, rate); return { g, first: to }; };
    beds = { hum: bed(N.brown, [['lowpass', 170, 0.4], ['highpass', 38, 0.5]]), wash: bed(N.pink, [['bandpass', 640, 0.5]], 0.9), wind: bed(N.pink, [['lowpass', 380, 0.6], ['highpass', 60, 0.4]]), leaves: bed(N.white, [['highpass', 2300, 0.4], ['lowpass', 7600, 0.4]]), water: bed(N.pink, [['bandpass', 760, 0.45]], 1.15), rain: bed(N.patter, [['highpass', 500, 0.4], ['lowpass', 7200, 0.3]]), crickets: bed(N.chirr, []), voices: bed(N.babble, [['lowpass', 1900, 0.4], ['highpass', 180, 0.4]]) };
    movers = Array.from({ length: lite ? 2 : 4 }, () => { const p = pan(master), g = gain(0, p), roll = filter('bandpass', 800, 0.55, g), hum = gain(0.35, g), low = filter('lowpass', 210, 0.7, hum), tyres = loop(N.pink, roll), motor = tone('sawtooth', 52, low); return { p, g, roll, hum, tyres, motor, of: null }; });
    awake = true;
  }
  const lasting = { /* the space car: two fans that hum a little out of tune, the air they push, and a high thin whine that comes with speed */ craft: () => { const g = gain(0), low = filter('lowpass', 520, 0.6, g), a = tone('triangle', 92, gain(0.42, low)), b = tone('triangle', 93.4, gain(0.42, low)), c = tone('sawtooth', 46, gain(0.12, low)), whine = gain(0.02, g), o = tone('sine', 740, whine), air = gain(0.1, g), wide = filter('bandpass', 620, 0.45, air); loop(N.pink, wide); return { g, low, a, b, c, o, whine, air, wide }; }, tram: () => { const p = pan(master), g = gain(0, p); loop(N.brown, filter('lowpass', 420, 0.5, g), 1.6); const whine = gain(0.05, g), o = tone('triangle', 310, whine); return { p, g, o }; }, engine: () => { const g = gain(0), f = filter('lowpass', 260, 0.9, g), beat = gain(0.5, f), a = tone('sawtooth', 40, beat), b = tone('square', 20, gain(0.25, f)), n = gain(0, g); loop(N.pink, filter('bandpass', 520, 0.5, n)); return { g, f, a, b, n }; },
    coaster: () => { const p = pan(master), g = gain(0, p), low = filter('lowpass', 190, 0.8, g); loop(N.brown, low, 1.3); const clatter = gain(0, g), wood = filter('bandpass', 900, 0.8, clatter); loop(N.pink, wood); const air = gain(0, master); loop(N.white, filter('bandpass', 1400, 0.4, air)); return { p, g, low, clatter, wood, air }; },
    plane: () => { const p = pan(master), g = gain(0, p), low = filter('lowpass', 300, 0.3, g); loop(N.brown, low, 1.1); const hiss = gain(0.3, low); loop(N.pink, hiss); const blades = gain(0, low); tone('sawtooth', 88, blades); return { p, g, low, blades }; },
    arc: () => { const p = pan(master), g = gain(0, p), f = filter('bandpass', 1900, 0.5, g); tone('sawtooth', 120, gain(0.35, f)); const spit = gain(0, f); loop(N.white, spit); return { p, g, spit }; } };
  /** One short sound: noise through a filter, dying away. */
  function hit(to, { f, q = 0.8, type = 'bandpass', loud, long, at = 0, rate = 1 }) { const t = ctx.currentTime + at + 0.005, g = ctx.createGain(), b = ctx.createBiquadFilter(), s = ctx.createBufferSource(); b.type = type; b.frequency.value = f; b.Q.value = q; s.buffer = N.white; s.playbackRate.value = rate; s.connect(b); b.connect(g); g.connect(to); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud * 4, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + long); s.start(t, random() * 2, long + 0.05); s.onended = () => { g.disconnect(); }; }
  function step(way, loud, side, ground, heavy = 1) {
    S.steps++; const p = ctx.createStereoPanner(); p.pan.value = clamp(side, -0.9, 0.9); p.connect(master); setTimeout(() => p.disconnect(), 700); const v = loud * (0.8 + 0.4 * random()) * LOUD.step, r = 0.9 + random() * 0.2;
    if (way === 'hoof') { hit(p, { f: 620 * r, q: 5, loud: v * 1.7, long: 0.07 }); hit(p, { f: 1500 * r, q: 3, loud: v * 0.5, long: 0.03 }); return; }
    if (ground.on === 'hard' || ground.on === 'boards') { const wood = ground.on === 'boards'; hit(p, { f: (wood ? 260 : 1700) * r, q: wood ? 3 : 1.1, loud: v * 0.5, long: wood ? 0.09 : 0.035 }); hit(p, { f: 150 * r, q: 1.2, loud: v * 1.5 * heavy, long: 0.07 }); hit(p, { f: 2600 * r, q: 0.7, loud: v * 0.16, long: 0.05, at: 0.085 }); }          // (the heel, the weight, then the ball of the foot)
    else if (ground.on === 'snow') hit(p, { f: 900 * r, q: 0.6, loud: v * 0.8, long: 0.16 });
    else if (ground.on === 'grass') { hit(p, { f: 1100 * r, q: 0.4, loud: v * 0.4, long: 0.13 }); hit(p, { f: 120, q: 1, loud: v * 0.9, long: 0.08 }); }
    else for (let k = 0; k < 4; k++) hit(p, { f: (1500 + random() * 2200) * r, q: 0.9, loud: v * (0.25 + random() * 0.35), long: 0.04 + random() * 0.04, at: k * 0.022 });
    if (ground.wet) hit(p, { f: 3300 * r, q: 0.5, loud: v * 0.35, long: 0.11, at: 0.01 });
  }
  // what people say (manners.js): each line kept once it has been heard. Where English is not what is spoken only what is an exclamation anywhere
  let lines = null; const cut = new Map(), last = { id: 0 }, ANYWHERE = { startle: 'oh', flee: 'whoa', bump: 'oh', wire: 'hm' };
  const words = () => (lines ??= Promise.all(['voices.json', 'voices.bin'].map((n, i) => fetch(new URL(`../models/people/${n}`, import.meta.url)).then(r => r.ok ? i ? r.arrayBuffer() : r.json() : Promise.reject(new Error(`${n} ${r.status}`))))).catch(() => null));
  async function speak(b, h, sex, english) {
    const at = ctx.currentTime, line = english ? b.line : ANYWHERE[b.kind]; if (!line) return; const got = await words(); if (!got) return; const [info, bin] = got, list = info.clips.filter(c => c.line === line && c.sex === sex); if (!list.length) return; const own = v => v - Math.floor(v), clip = list[Math.floor(own((b.look || 0) * 19.7) * list.length)];
    let sound = cut.get(clip); if (!sound) cut.set(clip, sound = ctx.decodeAudioData(bin.slice(clip.at, clip.at + clip.size)).catch(() => null)); sound = await sound; if (!sound || !awake || ctx.currentTime - at > 0.9) return;          // (too late to be an answer: the next time it is ready)
    const s = ctx.createBufferSource(), p = pan(master), g = gain(h.loud * LOUD.words * 4, p), dull = filter('lowpass', 1500 + 6500 * h.loud, 0.4, g); p.pan.value = clamp(h.side, -0.9, 0.9); s.buffer = sound; s.playbackRate.value = 0.95 + 0.1 * own((b.look || 0) * 37.1); s.connect(dull); s.start(); s.onended = () => { p.disconnect(); }; S.said = (S.said || 0) + 1;
  }
  /** A bird somewhere in the trees: a sparrow's chirps, a thrush's few whistled notes, or a pigeon. */
  function sing(green) {
    S.songs++; const kind = random(), far = 0.3 + random() * 0.7, p = pan(master); p.pan.value = random() * 1.6 - 0.8; const g = gain(LOUD.bird * far, p), t0 = ctx.currentTime + 0.02; let t = t0;
    const note = (f0, f1, long, loud = 1, type = 'sine') => { const o = ctx.createOscillator(), e = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + long); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(loud, t + long * 0.25); e.gain.exponentialRampToValueAtTime(0.001, t + long); o.connect(e); e.connect(g); o.start(t); o.stop(t + long + 0.02); };
    if (kind < 0.55) { const n = 2 + Math.floor(random() * 6), f = 3300 + random() * 1100; for (let i = 0; i < n; i++) { note(f * (1.05 + random() * 0.2), f * 0.82, 0.05 + random() * 0.04, 0.6 + random() * 0.4); t += 0.12 + random() * 0.2; } }
    else if (kind < 0.85 && green > 0.15) { const n = 3 + Math.floor(random() * 4); let f = 1900 + random() * 900; for (let i = 0; i < n; i++) { const next = clamp(f * [0.75, 0.84, 1, 1.19, 1.33][Math.floor(random() * 5)], 1600, 3600), long = 0.1 + random() * 0.17; note(f, next, long, 0.8); f = next; t += long + 0.03 + random() * 0.07; } note(f * 1.7, f * 2.2, 0.08, 0.3); t += 0.1; }
    else { const f = 330 + random() * 60; for (const [k, long] of [[1, 0.24], [1.12, 0.42], [0.97, 0.3]]) { note(f * k, f * k * 0.94, long, 1.5, 'triangle'); t += long + 0.05; } }
    setTimeout(() => { g.disconnect(); p.disconnect(); }, (t - t0) * 1000 + 800);
  }

  /** Where something is heard: how loud for its distance (1 at arm's length), and from which side. */
  const right = { x: 1, z: 0 }; const hearAt = (o, ears, reach) => { const dx = o.x - ears.x, dz = o.z - ears.z, d = hyp(dx, dz, (o.y ?? ears.y) - ears.y); return { d, loud: 1 / (1 + (d / reach) ** 2), side: (dx * right.x + dz * right.z) / Math.max(4, d) * 0.85 }; };
  function update(dt, q) {
    if (!ctx || !awake || !(dt > 0) || !q.world) return S; const { camera, world } = q, aboard = q.coaster, me = aboard ? { x: aboard.at[0], y: aboard.at[1] - 1.6, z: aboard.at[2], v: 0 } : q.me, surface = world.surface, c = world.preset?.conditions || {}, ears = { x: me.x, y: me.y + 1.6, z: me.z }, weather = c.weather || 'clear';
    { const e = camera.matrixWorld.elements, l = hyp(e[0], e[2]) || 1; right.x = e[0] / l; right.z = e[2] / l; }          // (left and right are those of the picture)
    const high = Math.max(0, camera.position.y - me.y - 6) + (q.above || 0), all = [...q.people, ...q.standing], down = 1 - ramp(20, 120, high); if ((look -= dt) <= 0 || !place) { look = 0.5; place = around(surface, ears); }
    // the wind as the trees feel it here (life.js)
    const t = q.time, sway = 0.55 + 0.45 * Math.sin(t * 0.55 - ears.x * 0.045 - ears.z * 0.03) + 0.35 * Math.max(0, Math.sin(t * 0.21 - ears.x * 0.012)); blown += (sway - blown) * Math.min(1, dt * 2);
    let talking = 0; for (const o of all) if (o.talk || o.with || o.carry === 'call') talking += 0.5 * hearAt(o, ears, 4.5).loud;
    const L = S.levels = hear({ place, hour: c.hour ?? 12, weather, season: c.season || 'summer', wind: q.wind ?? 1, gust: blown, high, cars: q.cars.length, talking });
    for (const k of Object.keys(beds)) put(beds[k].g.gain, L[k] * LOUD[k] * 4, k === 'wind' || k === 'leaves' ? 0.35 : 0.8); put(beds.wind.first.frequency, 240 + 300 * blown * Math.min(2, q.wind ?? 1), 0.4);
    if (L.water > 0.01) put(beds.water.g.gain, L.water * LOUD.water * 4 * (0.62 + 0.38 * Math.sin(t * 0.8) * Math.sin(t * 0.31 + 1)), 0.5);          // (it comes and goes, as small waves do)
    // the nearest cars that move, each with a voice of its own for as long as it is near
    const near = q.cars.filter(o => hyp(o.x - ears.x, o.z - ears.z) < 75).sort((a, b) => hyp(a.x - ears.x, a.z - ears.z) - hyp(b.x - ears.x, b.z - ears.z)).slice(0, movers.length); for (const m of movers) if (m.of && !near.includes(m.of)) { m.of = null; put(m.g.gain, 0, 0.25); }
    for (const o of near) { let m = movers.find(m => m.of === o); if (!m) { m = movers.find(m => !m.of && !(m.busy > ctx.currentTime)); if (!m) continue; m.of = o; m.busy = ctx.currentTime + 0.5; m.last = null; }
      const h = hearAt(o, ears, 6.5), v = Math.abs(o.v || 0), away = m.last == null ? 0 : (h.d - m.last) / dt; m.last = h.d; const bend = clamp(1 - away / 343, 0.94, 1.06), large = (o.long || 2.2) > 2.8 ? 1.4 : 1;
      put(m.g.gain, h.loud * (0.12 + 0.88 * clamp(v / 11)) * large * (weather === 'rain' ? 1.25 : 1) * LOUD.car * 4 * down); put(m.p.pan, clamp(h.side, -0.9, 0.9)); put(m.roll.frequency, (520 + 60 * v) * (weather === 'rain' ? 1.9 : 1) * bend); put(m.tyres.playbackRate, (0.7 + 0.03 * v) * bend); put(m.motor.frequency, (38 + (v % 5.5) * 7 + v * 1.6) / Math.sqrt(large) * bend, 0.2); put(m.hum.gain, 0.5 - 0.025 * Math.min(12, v)); }
    // a tram or a train
    let best = null; for (const m of surface.solids?.movers || []) if (!m.off) { const o = { x: (m.ax + m.bx) / 2, z: (m.az + m.bz) / 2 }, h = hearAt(o, ears, 11); if (!best || h.d < best.h.d) best = { h, o, m }; }
    if (best && best.h.d < 120) { tram ??= lasting.tram(); const v = tram.of === best.m && tram.at ? Math.min(25, hyp(best.o.x - tram.at.x, best.o.z - tram.at.z) / dt) : tram.v || 0; tram.v = (tram.v || 0) + (v - (tram.v || 0)) * Math.min(1, dt * 3); tram.of = best.m; tram.at = best.o; put(tram.g.gain, best.h.loud * (0.08 + 0.92 * clamp(tram.v / 9)) * LOUD.tram * 4 * down, 0.25); put(tram.p.pan, clamp(best.h.side, -0.9, 0.9), 0.2); put(tram.o.frequency, 180 + 34 * tram.v, 0.3); } else if (tram) { put(tram.g.gain, 0, 0.5); tram.at = null; }
    // one's own feet, or whatever carries one
    const went = was ? hyp(me.x - was.x, me.z - was.z) : 0, pace = went / dt; was = { x: me.x, z: me.z }; const ground = footing(surface.classAt(me.x, me.z), weather);
    if (went < 3 && q.grounded !== false && !aboard) { const horse = q.ride === 'horse', far = horse ? (pace < 3 ? 0.42 : pace < 7 ? 0.95 : 1.15) : pacing(pace); if ((!q.ride || horse) && pace > 0.35) { walked += went; if (walked > far) { walked %= far; foot = -foot; step(horse ? 'hoof' : 'foot', horse ? 1 : clamp(0.55 + pace * 0.1, 0, 1.1), foot * 0.12, ground, pace > 3 ? 1.3 : 1); } } else walked = 0.3; }
    if (q.ride === 'motorcycle' || q.ride === 'car') { engine ??= lasting.engine(); const v = Math.abs(me.v || 0), big = q.ride === 'motorcycle', gear = v < 5 ? v / 5 : v < 11 ? (v - 5) / 6 * 0.75 + 0.2 : clamp((v - 11) / 14) * 0.7 + 0.3; put(engine.g.gain, (big ? 0.55 + 0.45 * gear : 0.3 + 0.35 * gear) * LOUD.ride * 4, 0.15); put(engine.a.frequency, (big ? 44 : 34) + gear * (big ? 74 : 48), 0.12); put(engine.b.frequency, ((big ? 44 : 34) + gear * (big ? 74 : 48)) / 2, 0.12); put(engine.f.frequency, 190 + gear * 330, 0.15); put(engine.n.gain, 0.06 + 0.5 * clamp(v / 22)); } else if (engine) put(engine.g.gain, 0, 0.3);
    if (q.ride === 'spacecar') { craft ??= lasting.craft(); const v = Math.abs(me.v || 0), fast = clamp(v / 34), work = clamp(0.35 + 0.35 * fast + 0.25 * (q.push || 0) + 0.03 * Math.abs(q.climb || 0)), f = 84 + 58 * work + 26 * fast; put(craft.g.gain, (0.4 + 0.6 * work) * LOUD.ride * 4, 0.25); put(craft.a.frequency, f, 0.3); put(craft.b.frequency, f * 1.013 + 0.6, 0.3); put(craft.c.frequency, f / 2, 0.3); put(craft.low.frequency, 380 + 700 * work, 0.3); put(craft.o.frequency, 620 + 520 * fast + 90 * work, 0.4); put(craft.whine.gain, 0.012 + 0.03 * fast, 0.4); put(craft.air.gain, 0.12 + 0.75 * fast * fast + 0.12 * work, 0.3); put(craft.wide.frequency, 420 + 1100 * fast, 0.3); } else if (craft) put(craft.g.gain, 0, 0.5);
    // the footsteps of the two nearest who walk
    const close = q.people.filter(o => o.v > 0.4 && hyp(o.x - ears.x, o.z - ears.z) < 9).sort((a, b) => hyp(a.x - ears.x, a.z - ears.z) - hyp(b.x - ears.x, b.z - ears.z)).slice(0, lite ? 1 : 3); for (const id of feet.keys()) if (!close.some(o => o.id === id)) feet.delete(id);
    if (down > 0.5) for (const o of close) { let m = (feet.get(o.id) ?? random() * 0.6) + o.v * dt; if (m > pacing(o.v)) { m = 0; const h = hearAt(o, ears, 2.6); step('foot', h.loud * 0.75, h.side, footing(surface.classAt(o.x, o.z), weather)); } feet.set(o.id, m); }
    if (!lines && q.barks && close.length) void words();          // (fetched when the first of them comes near, so that the word is there when it is wanted)
    // a word from someone who is startled, bumped into or greets
    for (const b of q.barks || []) if (b.id > last.id) { last.id = b.id; if (q.now - b.at > 0.7) continue;          /* (said while the sound was off: too late now) */ const h = hearAt(b.who, ears, 3.2); if (h.d < 24 && down > 0.5) { const region = world.scene?.region; void speak(b, h, q.sexOf?.(b.who) || (b.look > 0.5 ? 'm' : 'f'), !!region && (!region.words || region.words === 'en')); } }
    if ((bird -= dt * L.birds / 60) <= 0) { bird = 0.35 + random() * 1.3; if (L.birds > 0) sing(place.green + place.trees); }
    // the roller coaster: wheels on rails and timber that answers them, the click of the chain's dogs on the lift, and the wind of it for those aboard
    let rail = null; if (aboard) rail = { h: { loud: 1, side: 0 }, v: aboard.v, lift: aboard.lift }; else for (const o of q.trains || []) { const h = hearAt(o, ears, 16); if (!rail || h.loud * (o.v + 1) > rail.h.loud * (rail.v + 1)) rail = { h, v: o.v, lift: o.lift }; }
    if (rail) { coaster ??= lasting.coaster(); const v = rail.v, k = clamp(v / 18); put(coaster.g.gain, rail.h.loud * (v > 0.1 ? 0.12 + 0.88 * k : 0) * LOUD.coaster * 4 * (aboard ? 1 : down), 0.12); put(coaster.p.pan, clamp(rail.h.side, -0.9, 0.9)); put(coaster.low.frequency, 110 + 16 * v, 0.15); put(coaster.clatter.gain, 0.25 + 0.4 * k * (0.6 + 0.4 * Math.sin(t * v * 2.6)), 0.03); put(coaster.wood.frequency, 500 + 45 * v, 0.15); put(coaster.air.gain, aboard ? k * k * 0.05 : 0, 0.2);
      if (rail.lift && (clack -= dt) <= 0) { clack = 0.24; if (rail.h.loud > 0.05) step('hoof', rail.h.loud * 0.7, rail.h.side); } }
    else if (coaster) { put(coaster.g.gain, 0, 0.2); put(coaster.air.gain, 0, 0.2); }
    // the nearest plane overhead: a rumble that rolls over the roofs, deeper the farther off it is; propellers and rotors hum
    const plane = q.plane, over = plane && !aboard ? hearAt(plane, ears, 700) : null; if (over && over.d < 7000) { jet ??= lasting.plane(); put(jet.g.gain, over.loud * LOUD.plane * 4 * (plane.prop ? 0.5 : 1), 0.6); put(jet.p.pan, clamp(over.side, -0.9, 0.9), 0.5); put(jet.low.frequency, 170 + 1500 * over.loud, 0.6); put(jet.blades.gain, plane.prop ? 0.25 : 0, 0.5); }
    else if (jet) put(jet.g.gain, 0, 0.8);
    // a line that has come down: a buzz of the mains and the spit of the arc
    const lay = world.incident, level = lay ? q.arc ?? 0 : 0; if (lay && (level > 0.01 || arc)) { arc ??= lasting.arc(); const h = hearAt({ x: lay.tip[0], y: lay.tip[1], z: lay.tip[2] }, ears, 9); put(arc.g.gain, h.loud * (level > 0.01 ? 0.12 + 0.88 * Math.min(1, level) : 0) * LOUD.arc * 4 * down, 0.02); put(arc.p.pan, clamp(h.side, -0.9, 0.9)); put(arc.spit.gain, random() < 0.4 ? 0.9 : 0.2, 0.01); }
    else if (arc) put(arc.g.gain, 0, 0.1);          // (the next town has none)
    return S;
  }
  /** Starts on the first touch or key (or at once, where the page has been touched before), sleeps while the page is hidden. */
  const Audio = () => globalThis.AudioContext || globalThis.webkitAudioContext, gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
  const still = () => { for (const g of gestures) removeEventListener(g, wake, true); }, wait = () => { for (const g of gestures) addEventListener(g, wake, { capture: true, passive: true }); }; let raw = null;          // (raw: a context the browser has not let run yet; nothing is built in it before it does)
  function wake() {
    if (!(on > 0) || document.hidden) return;
    try { const A = Audio(); if (!A) return still(); raw ??= ctx || new A({ latencyHint: 'balanced' }); const go = () => { if (raw.state !== 'running' || document.hidden || !(on > 0)) return; if (!ctx) begin(raw); was = null; awake = true; still(); }; if (raw.state === 'running') go(); else void raw.resume().then(go, () => {}); }
    catch (error) { console.warn('No sound here:', error?.message || error); awake = false; still(); }
  }
  if (context) begin(context); else if (listen && typeof window !== 'undefined') { wait(); if (navigator.userActivation?.hasBeenActive) setTimeout(wake, 0);
    document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) { awake = false; void ctx.suspend(); } else if (on > 0) { wait(); wake(); } }); }
  return Object.defineProperties(S, Object.getOwnPropertyDescriptors({ update,
    /** 0 (silent, and nothing is worked out) to 1. */
    get volume() { return on; }, set volume(v) { on = clamp(v); if (context || !listen) { master?.gain.setTargetAtTime(on * LEVEL, ctx.currentTime, 0.15); return; } if (ctx) master.gain.setTargetAtTime(on * LEVEL, ctx.currentTime, 0.15);
      if (on > 0) { if (!awake) { wait(); if (ctx || navigator.userActivation?.isActive) wake(); } } else { awake = false; if (ctx) setTimeout(() => { if (on === 0) void ctx.suspend(); }, 900); } },
    get context() { return ctx; } }));
}
