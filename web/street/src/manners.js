// What the people of the street are about, as distinct from where they go (traffic.js) and how they are drawn (people.js). Arithmetic only. Everyone has an
// errand: it sets how fast they walk, what they carry, and what makes them stop. Those who stand do not repeat one movement for ever: they shift their
// weight, look about, touch their face; two who talk take turns, nod and now and then laugh; whoever sits looks round and settles again; and after a
// while they have done what they stood there for, and go. The movements are the recorded ones of tools/make-people.py, named here without the sex.
const frac = v => v - Math.floor(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const draw = (list, k) => { let sum = 0; for (const [, w] of list) sum += w; let at = clamp(k, 0, 0.999999) * sum; for (const [name, w] of list) if ((at -= w) < 0) return name; return list.at(-1)[0]; };

/**
 * The errands. pace: metres a second, slowest and fastest (people walk at 1.2 to 1.5 on the whole, slower to look about, faster to work); carry: what is in
 * the hand; stops: what they stop for, with how often each; every: seconds between two stops, about.
 */
export const ERRANDS = {
  work: { pace: [1.4, 1.68], carry: [['bag', 5], [null, 4], ['cup', 1.5]], stops: [['phone', 4], ['look', 1]], every: 150 },
  shops: { pace: [1.05, 1.3], carry: [['bag', 6], [null, 4]], stops: [['window', 7], ['phone', 2], ['look', 1.5]], every: 48 },
  stroll: { pace: [1.0, 1.25], carry: [[null, 7], ['cup', 3]], stops: [['look', 3], ['window', 2.5], ['photo', 2], ['phone', 2]], every: 55 },
  call: { pace: [1.1, 1.35], carry: [['call', 1]], stops: [['call', 1]], every: 70 },
  text: { pace: [1.02, 1.22], carry: [['phone', 1]], stops: [['phone', 1]], every: 60 },
  home: { pace: [1.22, 1.5], carry: [[null, 6], ['bag', 4]], stops: [['phone', 2], ['look', 1]], every: 110 },
};
const RUSH = [['work', 6], ['home', 1.5], ['shops', 1], ['stroll', 1], ['call', 0.9], ['text', 1]], DAY = [['work', 2], ['home', 2], ['shops', 3.5], ['stroll', 3], ['call', 0.9], ['text', 1]], EVENING = [['home', 4], ['stroll', 3], ['shops', 1.5], ['work', 1], ['call', 0.8], ['text', 1]], NIGHT = [['home', 7], ['stroll', 1], ['text', 0.8], ['call', 0.6]];
const abroad = hour => (hour < 5 || hour >= 22 ? NIGHT : hour < 9.5 || (hour >= 16.5 && hour < 18.5) ? RUSH : hour < 17 ? DAY : EVENING);
/** How much of the usual number is out at an hour and in a weather (sunny days 1; without an hour nothing is known, and it is 1). */
export function crowd(hour, weather) {
  if (hour == null) return 1; const H = [[0, 0.35], [2, 0.25], [5, 0.3], [7, 0.8], [8, 1], [19, 1], [21, 0.8], [23, 0.55], [24, 0.35]]; let k = 0.35;
  for (let i = 1; i < H.length; i++) if (hour <= H[i][0]) { const [a, u] = H[i - 1], [b, v] = H[i]; k = u + (v - u) * (hour - a) / (b - a); break; }
  return k * (weather === 'rain' ? 0.75 : weather === 'snow' ? 0.7 : 1);
}
/** Someone's errand, from one number of their own (0..1), the hour and the weather: { errand, pace, carry, every, up }. up: the umbrella is up (the call or the phone waits, then). */
export function errandOf(look, { hour = 13, weather = 'clear' } = {}) {
  const errand = draw(abroad(hour), frac(look * 13.37)), E = ERRANDS[errand], wet = weather === 'rain'; let carry = draw(E.carry, frac(look * 5.91)), pace = E.pace[0] + (E.pace[1] - E.pace[0]) * frac(look * 21.7);
  const up = wet && frac(look * 47.3) < 0.72; if (up) carry = 'umbrella'; else if (wet) { pace *= 1.16; if (carry === 'phone' || carry === 'cup') carry = null; }          // (without one, one hurries)
  if (weather === 'snow') pace *= 0.9;          // (and on snow one takes care)
  return { errand, pace, carry, every: E.every * (wet ? 3 : 1), up };
}
/** What someone stops for this time. k: a number 0..1. */
export function stopFor(p, k, wet = false) { if (p.carry === 'umbrella' || wet) return 'look'; const kind = draw(ERRANDS[p.errand]?.stops || [['look', 1]], k); return p.carry === 'call' ? 'call' : p.carry === 'cup' && kind !== 'window' ? 'cup' : p.carry === 'bag' && kind === 'photo' ? 'look' : kind; }
/** For how long, in seconds. */
export const lasting = (kind, k) => ({ window: 5 + 9 * k, phone: 4 + 9 * k, look: 2.5 + 4 * k, photo: 8.2, call: 5 + 12 * k, cup: 5 + 7 * k, chat: 9 + 16 * k }[kind] ?? 3 + 4 * k);
/** How long someone who stands or sits in a place stays there. */
export const staying = (kind, k) => ({ sit: 90 + 260 * k, talk: 50 + 130 * k, listen: 50 + 130 * k, wait: 14 + 40 * k, phone: 25 + 70 * k, look: 12 + 35 * k, idle: 25 + 60 * k }[kind] ?? 30 + 50 * k);

// ------------------------------------------------------------------ the movements of someone who is not walking
const REST = { idle: ['idle', 'shift', 'shift2'], look: ['shift', 'idle'], window: ['shift', 'idle', 'shift2'], wait: ['wait', 'wait2', 'shift2'], phone: ['phone'], call: ['call'], cup: ['cup'], photo: ['photo'], sit: ['sit_breathe', 'sit_relax'], talk: ['talk', 'talk2', 'talk3'], listen: ['listen', 'listen2'] };
const FIDGET = { idle: [['look', 3], ['look2', 3], ['face', 1.2], ['hair', 1], ['breathe', 1], ['stretch', 0.4]], look: [['look', 4], ['look2', 4], ['face', 1]], window: [['think', 3], ['face', 1], ['look2', 1]], wait: [['look', 3], ['look2', 3], ['breathe', 1], ['hair', 0.7]],
  sit: [['sit_look', 4], ['sit_think', 1.2], ['sit_face', 1.3]], cup: [['sip', 5], ['look2', 0]], listen: [['nod', 4], ['nod2', 4], ['laugh', 0.9]], talk: [['laugh', 0.5], ['excited', 1]] };
const HANDS = new Set(['face', 'hair', 'stretch', 'think', 'yawn', 'laugh', 'photo', 'phone', 'call', 'excited', 'sit_think', 'sit_face']);          // movements that need the hands
/** The names of all movements used here (without the sex), for a check that they are all there. */
export const MOVES = [...new Set([...Object.values(REST).flat(), ...Object.values(FIDGET).flat().map(([n]) => n), 'yawn', 'wave', 'umbrella', 'bag', 'cup'])];
/**
 * The mood of one person: which movement goes on (rest) and which one is done once on top of it (once). step(kind, dt, how) is asked every picture; how: { hands: whether
 * the hands are free, hour, seconds(name): how long a movement takes }. Both fields are names; once is null for most of the time.
 */
export function makeMood(look, random = Math.random) {
  let kind = null, left = 0, next = 2 + 9 * frac(look * 3.3);
  const pickRest = k => { const list = REST[k] || REST.idle; return list[Math.floor(random() * list.length) % list.length]; };
  const mood = { rest: null, once: null, /** the movement done once now, over the other */ ask(name, seconds) { mood.once = name; left = seconds; },
    step(now, dt, { hands = true, hour = 12, seconds = () => 5 } = {}) {
      if (now !== kind) { const list = REST[now] || REST.idle; kind = now; mood.once = null; mood.rest = list[Math.floor(frac(look * 7.7 + (mood.rest ? random() : 0)) * list.length)]; next = Math.min(next, now === 'look' ? 0.3 : now === 'window' || now === 'cup' ? 1.5 : 8); }
      if (mood.once) { if ((left -= dt) <= 0) { mood.once = null; mood.rest = pickRest(kind); next = (kind === 'listen' ? 3 : kind === 'sit' ? 9 : 5) + random() * (kind === 'sit' ? 22 : 12); } return mood; }
      if ((next -= dt) <= 0) { const list = FIDGET[kind]; next = 6; if (list) { let name = draw(list, random()); if (kind === 'idle' && (hour >= 22 || hour < 7) && random() < 0.25) name = 'yawn'; if (hands || !HANDS.has(name)) mood.ask(name, seconds(name)); } }
      return mood;
    } };
  return mood;
}
/** Two who talk: one has the word for a while, then the other. speaks(a): whether the one named has it now. */
export function makeTalk(first, random = Math.random) {
  let who = first, left = 3 + random() * 6; return { get who() { return who; }, step(dt, a, b) { if ((left -= dt) <= 0) { who = who === a ? b : a; left = 2.5 + random() * random() * 14; } return who; } };
}
/** How far a place is from something dangerous (a wire that has come down): danger is a list of points [x, z], a line; without one, infinitely far. */
export function fromDanger(danger, x, z) {
  let best = Infinity; for (let i = 0; i < (danger?.length || 0); i++) { const a = danger[i], b = danger[i + 1] || a, dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, 0, 1) : 0; best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); }
  return best;
}
export const nearDanger = (danger, x, z, reach) => fromDanger(danger, x, z) < reach;
/** How far people keep from a wire on the ground (metres; utilities ask for ten), and from how far they stop and look at it. */
export const KEEP_OFF = 10, STARE = 32;
