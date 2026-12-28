// What the people of the street are about, as distinct from where they go (traffic.js) and how they are drawn (people.js). Arithmetic only. Everyone has an
// errand: it sets how fast they walk, what they carry, and what makes them stop. Those who stand do not repeat one movement for ever: they shift their
// weight, look about, touch their face; two who talk take turns, nod and now and then laugh; whoever sits looks round and settles again; and after a
// while they have done what they stood there for, and go. The movements are the recorded ones of tools/make-people.py, named here without the sex.
// What makes them stop at all are their needs (makeNeeds: rest, a look at the shops, company, something to see to), which grow as they walk and are met by
// things that offer it: a bench, a shop window, a bus stop, a friend. What frightens them does so by degrees (makeNerves), and is not forgotten at once.
const frac = v => v - Math.floor(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const draw = (list, k) => { let sum = 0; for (const [, w] of list) sum += w; let at = clamp(k, 0, 0.999999) * sum; for (const [name, w] of list) if ((at -= w) < 0) return name; return list.at(-1)[0]; };

/**
 * The errands. pace: metres a second, slowest and fastest (people walk at 1.2 to 1.5 on the whole, slower to look about, faster to work); carry: what is in
 * the hand; stops: what they stop for, with how often each; every: seconds between two stops, about.
 */
export const ERRANDS = {
  work: { pace: [1.4, 1.68], carry: [['bag', 5], [null, 4], ['cup', 1.5]], stops: [['phone', 4], ['look', 1]], every: 420 },
  shops: { pace: [1.05, 1.3], carry: [['bag', 6], [null, 4]], stops: [['window', 7], ['phone', 2], ['look', 1.5]], every: 120 },
  stroll: { pace: [1.0, 1.25], carry: [[null, 7], ['cup', 3]], stops: [['look', 3], ['window', 2.5], ['photo', 2], ['phone', 2]], every: 140 },
  call: { pace: [1.1, 1.35], carry: [['call', 1]], stops: [['call', 1]], every: 170 },
  text: { pace: [1.02, 1.22], carry: [['phone', 1]], stops: [['phone', 1]], every: 150 },
  home: { pace: [1.22, 1.5], carry: [[null, 6], ['bag', 4]], stops: [['phone', 2], ['look', 1]], every: 320 },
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
export const lasting = (kind, k) => ({ window: 4 + 7 * k, phone: 4 + 6 * k, look: 2.5 + 3 * k, photo: 8.2, call: 4 + 7 * k, cup: 4 + 5 * k, chat: 8 + 12 * k }[kind] ?? 3 + 3 * k);
/** How long someone who stands or sits in a place stays there. */
export const staying = (kind, k) => ({ sit: 50 + 120 * k, talk: 25 + 50 * k, listen: 25 + 50 * k, wait: 14 + 40 * k, shelter: 20 + 50 * k, phone: 10 + 20 * k, look: 6 + 10 * k, idle: 8 + 12 * k }[kind] ?? 10 + 15 * k);

// ------------------------------------------------------------------ what someone needs, and what the street offers
/** How far someone goes before they are where they were going, in metres. */
export const tripOf = (errand, k) => ({ work: 220, home: 260, shops: 150, stroll: 320, call: 200, text: 200 }[errand] ?? 200) * (0.25 + 0.75 * k);
/** What each thing of the street is good for (the need it meets), and how it shows. A thing tells whoever comes by what there is to do at it. */
export const OFFERS = { sit: 'rest', window: 'browse', wait: 'duty', shelter: 'dry', talk: 'company', phone: 'duty' };
// how fast each need grows, a minute; at 1 it is felt
const GROW = { work: { rest: 0.05, browse: 0.02, company: 0.05, duty: 0.35 }, home: { rest: 0.12, browse: 0.08, company: 0.08, duty: 0.3 }, shops: { rest: 0.22, browse: 0.7, company: 0.12, duty: 0.1 }, stroll: { rest: 0.32, browse: 0.3, company: 0.25, duty: 0.05 }, call: { rest: 0.15, browse: 0, company: 0, duty: 0.2 }, text: { rest: 0.2, browse: 0.05, company: 0.05, duty: 0.2 } };
/** The needs of one person: they grow with the time and by the errand (at midday everyone is readier to sit down), step(dt); wants(kind): how much they want what a thing offers, 0..; had(kind): they have had it. */
export function makeNeeds(look, errand, { hour = 13, weather = 'clear', up = false } = {}) {
  const grow = GROW[errand] || GROW.home, wet = weather === 'rain', now = { rest: 0.7 * frac(look * 17.9), browse: 0.8 * frac(look * 31.3), company: 0.7 * frac(look * 43.1), duty: 0.7 * frac(look * 53.7), dry: wet && !up ? 0.5 + frac(look * 61.1) : 0 }, noon = hour >= 11.5 && hour < 14 ? 1.6 : 1;
  return { now, step(dt) { for (const k of ['rest', 'browse', 'company', 'duty']) now[k] = Math.min(1.6, now[k] + (grow[k] || 0) * (k === 'rest' ? noon : 1) * dt / 60); if (wet && !up) now.dry = Math.min(1.6, now.dry + dt / 50); }, wants: kind => now[OFFERS[kind]] ?? 0, had(kind) { const n = OFFERS[kind]; if (n) now[n] = 0; } };
}
/** What someone is doing just now, in one word: working, commuting, socializing, resting, sheltering, leisure. */
export function stateOf(o, hour = 13) {
  if (o.kind === 'sit') return 'resting'; if (o.kind === 'shelter') return 'sheltering'; if (o.with || o.mate || o.act?.kind === 'chat' || o.led) return 'socializing';
  if (o.kind === 'wait' || o.errand === 'home') return 'commuting'; if (o.errand === 'work') return hour < 9.5 || hour >= 16.5 ? 'commuting' : 'working'; return 'leisure';
}

// ------------------------------------------------------------------ fear, by degrees
/** From how much fear on someone is curious, cautious, or runs. */
export const FEAR = { curious: 0.15, cautious: 0.45, fleeing: 0.8 };
/**
 * The nerves of one person. step(dt, threat): threat 0 (nothing) to 1 (run!). Fear rises towards the threat within moments, passing through curiosity (they look)
 * and caution (they stop and back away) before they run; when the threat has gone it wears off slowly, and for a while after a fright they stay nervous.
 */
export function makeNerves() {
  const n = { fear: 0, state: 'calm', nervous: 0, step(dt, threat = 0) {
    if (threat > n.fear) n.fear = Math.min(threat, n.fear + dt * 1.9); else n.fear = Math.max(threat, n.fear * Math.exp(-dt / 3.5)); if (n.fear < 0.02) n.fear = 0;
    const was = n.state, at = k => n.fear >= FEAR[k] - (was === k ? 0.12 : 0), state = at('fleeing') ? 'fleeing' : at('cautious') ? 'cautious' : at('curious') ? 'curious' : 'calm';
    if (state === 'fleeing') n.nervous = 22; else if (state === 'cautious') n.nervous = Math.max(n.nervous, 12); else n.nervous = Math.max(0, n.nervous - dt);
    n.state = state === 'calm' && n.nervous > 0 ? 'nervous' : state; return n; } };
  return n;
}
/** Whether someone nervous looks over their shoulder at this moment (for a second or so, every few). */
export const glancesBack = (n, look, clock) => n.nervous > 0 && frac(clock / (4 + 2 * frac(look * 9.7)) + look * 7) < 0.27;

// ------------------------------------------------------------------ a word when something happens
/** What is said, by the occasion: the names of the lines of models/people/voices.json. */
export const BARKS = { bump: ['excuse', 'sorry', 'hey', 'watch', 'oops'], greet: ['hi', 'hello', 'morning', 'howdy'], startle: ['whoa', 'oh', 'careful', 'jeez'], flee: ['run', 'look-out', 'getaway'], wire: ['whatsthat', 'stayback', 'seethat'] };
/** Who says something, and when: nobody twice within half a minute, the street as a whole not more often than every few seconds, and not the same words again so soon. */
export function makeBarks(random = Math.random) {
  const heard = [], last = new Map(), when = new Map(); let any = -99, serial = 0;
  return { /** those said lately: { id, who, line, kind, x, y, z, look, at } */ heard, say(o, kind, clock, hour = 13) {
    const wait = { bump: 1.6, startle: 2.5, flee: 2, greet: 6, wire: 9 }[kind] ?? 5, own = kind === 'bump' ? 7 : 28; if (clock - any < (kind === 'greet' || kind === 'wire' ? 2.5 : 0.9) || clock - (when.get(kind) ?? -99) < wait || clock - (o.said ?? -99) < own) return null;
    const list = BARKS[kind].filter(l => l !== 'morning' || (hour >= 5 && hour < 11.5)), fresh = list.filter(l => clock - (last.get(l) ?? -99) > 20), from = fresh.length ? fresh : list, line = from[Math.floor(random() * from.length) % from.length];
    any = clock; when.set(kind, clock); last.set(line, clock); o.said = clock; const b = { id: ++serial, who: o, line, kind, look: o.look, at: clock }; heard.push(b); if (heard.length > 6) heard.shift(); return b; } };
}

// ------------------------------------------------------------------ the movements of someone who is not walking
const REST = { idle: ['idle', 'shift', 'shift2'], look: ['shift', 'idle'], window: ['shift', 'idle', 'shift2'], wait: ['wait', 'wait2', 'shift2'], phone: ['phone'], call: ['call'], cup: ['cup'], photo: ['photo'], shelter: ['wait', 'shift2', 'idle'], sit: ['sit_breathe', 'sit_relax'], talk: ['talk', 'talk2', 'talk3'], listen: ['listen', 'listen2'] };
const FIDGET = { idle: [['look', 3], ['look2', 3], ['face', 1.2], ['hair', 1], ['breathe', 1], ['stretch', 0.4]], look: [['look', 4], ['look2', 4], ['face', 1]], window: [['think', 3], ['face', 1], ['look2', 1]], wait: [['look', 3], ['look2', 3], ['breathe', 1], ['hair', 0.7]],
  shelter: [['look', 4], ['look2', 3], ['breathe', 1]], sit: [['sit_look', 4], ['sit_think', 1.2], ['sit_face', 1.3]], cup: [['sip', 5], ['look2', 0]], listen: [['nod', 4], ['nod2', 4], ['laugh', 0.9]], talk: [['laugh', 0.5], ['excited', 1]] };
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
