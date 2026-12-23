/**
 * The towers and cables of suspension and cable-stayed bridges.
 *
 * The map says how a bridge is built (OpenStreetMap's bridge:structure), where its supports stand and, for most of the great ones, how tall
 * its towers are and what color it is painted. It has no cables. They are worked out here from the towers and from the deck, whose heights
 * deck.ts has given it:
 *
 *   suspension     between two towers the cable hangs in a parabola whose lowest point is just over the deck; outside them it comes
 *                  down to the anchorage the map marks, or as far as such a cable usually reaches; hangers hold the deck from it
 *   cable-stayed   straight stays from the upper part of each tower to the deck on both sides of it, half way to the next tower
 *
 * Where the map has no tower for a bridge that carries traffic, the supports either side of its widest gap stand in, and where it has none of
 * those either, nothing is drawn: the tag alone is too often wrong (it is on some truss bridges).
 * Heights are above the sea, distances in metres of the frame.
 */
type P2 = [number, number];
/** A bridge, or a piece of one, that hangs from cables: an outline (area) or a line. */
export interface HungSpan { id: string; kind: 'susp' | 'stay'; name: string; col: string; area: boolean; /** it goes on past the edge of the tile it was read from */ cut: boolean; pts: P2[] }
/** A support of a bridge: a pier, a tower or an anchorage. h is its height over the ground, where the map has it. */
export interface HungProp { id: string; h: number; pylon: boolean; col: string; pts: P2[] }
export interface Hung { span: HungSpan[]; prop: HungProp[] }
/** A building that may be a tower. top is over the sea; whole says that the map gives its parts, so that it can be drawn as it is. */
export interface Tall { id: string; top: number; whole: boolean; /** the map calls it part of a bridge */ tower: boolean; col: string; pts: P2[] }
/** A point of a deck: where, how high, half the width there, which way it runs, and whether it carries traffic. */
export interface DeckPoint { x: number; n: number; z: number; hw: number; ux: number; un: number; car: boolean }
export type Paint = 'steel' | 'vermilion' | 'amber' | 'skyblue' | 'palegreen' | 'offwhite' | 'granite' | 'darksteel';
export interface Tower { x: number; n: number; /** along the bridge */ ux: number; un: number; top: number; deck: number; /** half its size across and along the bridge */ across: number; along: number; paint: Paint; /** the buildings it is made of, drawn as they are; none: it is drawn plain */ of: string[]; /** left to the buildings' own drawing */ asIs: boolean }
export interface Cable { p: [number, number, number][]; main: boolean }
export interface Rig { name: string; kind: 'susp' | 'stay'; paint: Paint | null; towers: Tower[]; cables: Cable[]; hangers: [x: number, n: number, z0: number, z1: number][]; /** what the cables carry: from, to and half the width */ held: [P2, P2, number][]; bb: [number, number, number, number]; on(x: number, n: number, m?: number): boolean; /** the points of its decks that are over one another or side by side, by how far along the bridge they are */ way(x: number, n: number): DeckPoint | null; /** the line of its cables from end to end */ from: P2; to: P2 }

const NAMED: Record<string, string> = { orange: '#e8622a', red: '#c0392b', yellow: '#e0b13a', gold: '#d8a93a', blue: '#7fa6c9', lightblue: '#8eb4d2', green: '#7f9f86', darkgreen: '#5f7d68', white: '#f0efeb', grey: '#a5a8a8', gray: '#a5a8a8', silver: '#b5b8b8', lightgrey: '#c4c6c6', lightgray: '#c4c6c6', darkgrey: '#6a6d70', darkgray: '#6a6d70', black: '#3a3c3e', beige: '#d6cbb0', brown: '#8a7258', tan: '#cdbb98', sandstone: '#cdbb98' };
const TONES: [Paint, number, number, number][] = [['steel', 169, 173, 173], ['darksteel', 84, 88, 92], ['offwhite', 236, 234, 228], ['granite', 205, 195, 172], ['vermilion', 214, 74, 30], ['vermilion', 178, 52, 42], ['amber', 224, 177, 58], ['skyblue', 142, 180, 210], ['skyblue', 90, 130, 180], ['palegreen', 127, 159, 134], ['palegreen', 70, 110, 85]];
/** The nearest paint the engine has to a color as the map gives it, or none for none. */
export function paintOf(col: string): Paint | null {
  const c = col.trim().toLowerCase().replace(/[\s_-]/g, ''), m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(NAMED[c] ?? c); if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((q) => q + q).join('') : m[1], r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4), 16); let best: Paint = 'steel', at = Infinity;
  for (const [p, a, d, e] of TONES) { const q = (a - r) ** 2 + (d - g) ** 2 + (e - b) ** 2; if (q < at) { at = q; best = p; } }
  return best;
}
/** What the map has wrong or cannot say, by name. */
const KNOWN: [RegExp, { kind?: 'susp' | 'stay'; paint?: Paint; /** no cables that hold it up */ open?: boolean; /** the lengths of the spans, and how high the towers stand */ spans?: [number, number, number]; top?: number; /** where its only tower stands, as a part of its length from its western end */ lone?: number }][] = [
  [/^Hammersmith Bridge/i, { paint: 'palegreen', spans: [45, 122, 45], top: 27 }], [/^Margaret Hunt Hill/i, { paint: 'offwhite', lone: 0.52, top: 250 }],
  [/^(Golden Gate Bridge|Ponte 25 de Abril)/i, { paint: 'vermilion' }], [/^(Roberto Clemente|Andy Warhol|Rachel Carson) Bridge/i, { paint: 'amber' }], [/^Lions Gate Bridge/i, { paint: 'palegreen' }], [/^Tacoma Narrows Bridge/i, { paint: 'palegreen', spans: [335, 853, 335], top: 155 }], [/^Benjamin Franklin Bridge/i, { paint: 'skyblue' }], [/^Tower Bridge$|drawbridge/i, { open: true }], [/^Anzac Bridge/i, { kind: 'stay', top: 120 }], [/^Erasmusbrug/i, { kind: 'stay', lone: 0.62, top: 139 }], [/^Humber Bridge/i, { spans: [530, 1410, 280], top: 155 }],
];

const key = (a: number, b: number) => a + '_' + b, CELL = 12;
const dense = (q: P2[], shut: boolean, step: number) => { const o: P2[] = []; for (let i = shut ? 0 : 1; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < m; k++) o.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m]); } if (!shut && q.length) o.push(q[q.length - 1]); return o; };
const within = (P: P2[], x: number, y: number) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
const middle = (q: P2[]): P2 => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of q) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [(a + c) / 2, (b + d) / 2]; };

/** Great bridges whose towers the map has, but not that they are hung: where the middle of the main span is. */
export const UNSAID: { name: string; at: [lat: number, lon: number] }[] = [
  { name: 'Brooklyn Bridge', at: [40.7057, -73.9964] }, { name: 'Williamsburg Bridge', at: [40.7136, -73.9721] }, { name: 'Verrazzano-Narrows Bridge', at: [40.6063, -74.0454] },
];
/** Those of them that these supports belong to, each as a line through its towers and past them. */
export function unsaid(prop: HungProp[], place: (lat: number, lon: number) => P2): HungSpan[] {
  const hi = prop.filter((p) => p.h > 60).map((p) => ({ p, m: middle(p.pts) })), out: HungSpan[] = [];
  for (const u of UNSAID) {
    const [x, n] = place(...u.at); let best: [P2, P2, string] | null = null, at = 120;
    for (let i = 0; i < hi.length; i++) for (let j = 0; j < i; j++) { const a = hi[i], b = hi[j], q = Math.hypot((a.m[0] + b.m[0]) / 2 - x, (a.m[1] + b.m[1]) / 2 - n); if (q < at && Math.abs(a.p.h - b.p.h) < 5) { at = q; best = [a.m, b.m, a.p.col]; } }
    if (!best) continue; const [a, b, col] = best, k = 0.42, w = 14, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = (-dy / L) * w, ny = (dx / L) * w, A: P2 = [a[0] - dx * k, a[1] - dy * k], B: P2 = [b[0] + dx * k, b[1] + dy * k];
    out.push({ id: u.name, kind: 'susp', name: u.name, col, area: true, cut: false, pts: [[A[0] + nx, A[1] + ny], [B[0] + nx, B[1] + ny], [B[0] - nx, B[1] - ny], [A[0] - nx, A[1] - ny]] });
  }
  return out;
}

/** The pieces that belong to one bridge: those that touch, or nearly. */
export function bridges(span: HungSpan[]): HungSpan[][] {
  const up = span.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]))), grid = new Map<string, number>(), byId = new Map<string, number>();
  span.forEach((s, i) => {
    const o = byId.get(s.id); if (o === undefined) byId.set(s.id, i); else up[root(i)] = root(o);
    for (const [x, y] of dense(s.pts, s.area, CELL * 0.8)) { const a = Math.floor(x / CELL), b = Math.floor(y / CELL); for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) { const j = grid.get(key(u, v)); if (j !== undefined && root(j) !== root(i)) up[root(i)] = root(j); } grid.set(key(a, b), i); }
  });
  const by = new Map<number, HungSpan[]>(); span.forEach((s, i) => { const r = root(i), l = by.get(r); if (l) l.push(s); else by.set(r, [s]); }); return [...by.values()];
}
/** Is a point on a bridge, or within m metres of the line of one the map has no outline of? */
export function onBridge(g: HungSpan[]) {
  const areas = g.filter((s) => s.area).map((s) => s.pts), near = new Map<string, P2[]>(); for (const s of g) for (const p of dense(s.pts, s.area, 4)) { const k = key(Math.floor(p[0] / 32), Math.floor(p[1] / 32)), l = near.get(k); if (l) l.push(p); else near.set(k, [p]); }
  return (x: number, n: number, m = 9) => { for (const a of areas) if (within(a, x, n)) return true; const a = Math.floor(x / 32), b = Math.floor(n / 32); for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const p of near.get(key(u, v)) ?? []) if (Math.hypot(p[0] - x, p[1] - n) < m) return true; return false; };
}

/** One bridge's towers and cables, or nothing where too little is known of it. */
export function rig(g: HungSpan[], props: HungProp[], talls: Tall[], deck: DeckPoint[]): Rig | null {
  if (deck.length < 4) return null; const on = onBridge(g), name = g.find((s) => s.name)?.name ?? '', known = KNOWN.find(([re]) => g.some((s) => re.test(s.name)))?.[1] ?? {}; if (known.open) return null;
  const long = { susp: 0, stay: 0 }; for (const s of g) for (let i = 1; i < s.pts.length; i++) long[s.kind] += Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]); const kind = known.kind ?? (long.susp >= long.stay ? 'susp' : 'stay');
  const tally = new Map<Paint, number>(); for (const s of g) { const p = paintOf(s.col); if (p) tally.set(p, (tally.get(p) ?? 0) + 1); } const paint = known.paint ?? [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const car = deck.some((d) => d.car), nearest = (x: number, n: number, r: number) => { let b: DeckPoint | null = null, at = r; for (const d of deck) { const q = Math.hypot(d.x - x, d.n - n); if (q < at) { at = q; b = d; } } return b; };
  const deckAt = (x: number, n: number) => { const b = nearest(x, n, 120); if (!b) return NaN; let z = b.z; for (const d of deck) if (d.z > z && d.z - z < 14 && Math.hypot(d.x - x, d.n - n) < 22) z = d.z; return z; };

  // ---- the line of the bridge: from its middle, the way its decks run there
  let [cx, cn] = middle(deck.map((d) => [d.x, d.n] as P2)), ux = 0, un = 0; { const m = nearest(cx, cn, Infinity)!; for (const d of deck) { const s = Math.sign(d.ux * m.ux + d.un * m.un) || 1; ux += d.ux * s; un += d.un * s; } }
  interface At { t: number; x: number; n: number; top: number; across: number; along: number; col: string; of: string[]; whole: boolean; big: number }
  const line = (a: P2, b: P2) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; cx = a[0]; cn = a[1]; ux = (b[0] - a[0]) / L; un = (b[1] - a[1]) / L; };
  { const L = Math.hypot(ux, un) || 1; ux /= L; un /= L; }
  const T = (x: number, n: number) => (x - cx) * ux + (n - cn) * un;
  /** What stands at one place along the bridge, taken together: the two legs of a tower may be two buildings. */
  const stations = (l: { id: string; pts: P2[]; top: number; col: string; whole: boolean; bld: boolean }[], gap: number): At[] => {
    const all = l.map((o) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, n] of o.pts) { const t = T(x, n), s = -(x - cx) * un + (n - cn) * ux; a = Math.min(a, t); b = Math.max(b, t); c = Math.min(c, s); d = Math.max(d, s); } return { o, a, b, c, d }; }).sort((p, q) => p.a + p.b - q.a - q.b), out: At[] = [];
    let run: typeof all = []; const shut = () => {
      if (!run.length) return; const top = Math.max(...run.map((r) => r.o.top)), best = run.filter((r) => r.o.top > top - 12 || !(top > -Infinity)), use = best.length ? best : run, a = Math.min(...use.map((r) => r.a)), b = Math.max(...use.map((r) => r.b)), c = Math.min(...use.map((r) => r.c)), d = Math.max(...use.map((r) => r.d)), t = (a + b) / 2, s = (c + d) / 2;
      out.push({ t, x: cx + ux * t - un * s, n: cn + un * t + ux * s, top, across: (d - c) / 2, along: (b - a) / 2, col: use.find((r) => r.o.col)?.o.col ?? '', of: run.filter((r) => r.o.bld).map((r) => r.o.id), whole: run.some((r) => r.o.whole), big: (b - a) * (d - c) }); run = [];
    };
    for (const q of all) { if (run.length && (q.a + q.b) / 2 - (run[0].a + run[0].b) / 2 > gap) shut(); run.push(q); } shut(); return out;
  };
  const sup = props.filter((p) => { const [x, n] = middle(p.pts); return on(x, n, 16); }), cand = talls.filter((b) => { const [x, n] = middle(b.pts); return on(x, n, 16); });
  const base = (q: P2[]) => { const [x, n] = middle(q); return deckAt(x, n); };
  const tall = () => {
    const ok = (top: number, pts: P2[]) => { const z = base(pts); return Number.isFinite(z) && top > z + Math.max(7, z * 0.18); };
    const b = cand.filter((q) => ok(q.top, q.pts)).map((q) => ({ id: q.id, pts: q.pts, top: q.top, col: q.col, whole: q.whole, bld: true })), s = sup.filter((q) => ok(q.h, q.pts)).map((q) => ({ id: q.id, pts: q.pts, top: q.h, col: q.col, whole: false, bld: false }));
    // what is far lower than the tallest is an anchorage or a gatehouse
    const l = stations([...b, ...s], 26).filter((q) => q.along < 38 && q.across < 60), up = (q: At) => q.top - (deckAt(q.x, q.n) || 0), most = Math.max(0, ...l.map(up)); return l.filter((q) => up(q) > most * 0.5);
  };
  let tw = tall(); if (tw.length > 1) { line([tw[0].x, tw[0].n], [tw[tw.length - 1].x, tw[tw.length - 1].n]); tw = tall(); }
  else if (tw.length === 1) { const d = nearest(tw[0].x, tw[0].n, Infinity)!; cx = tw[0].x; cn = tw[0].n; ux = d.ux; un = d.un; tw = tall(); }
  const ts = deck.map((d) => T(d.x, d.n)); let t0 = Math.min(...ts), t1 = Math.max(...ts);
  { let a = Infinity, b = -Infinity; for (const s of g) for (const p of s.pts) { const t = T(...p); a = Math.min(a, t); b = Math.max(b, t); } if (t1 - t0 < (b - a) * 0.3) return null; }   // most of its roads are not in the map as a bridge
  if (tw.length === 1 && (known.spans || Math.min(tw[0].t - t0, t1 - tw[0].t) < (t1 - t0) * 0.08)) tw = [];   // a house at its end
  const z = (t: number) => deckAt(cx + ux * t, cn + un * t), stand = (l: typeof sup) => stations(l.map((p) => ({ id: p.id, pts: p.pts, top: -Infinity, col: p.col, whole: false, bld: false })), 26);
  // ---- how wide the decks are that hang there, and how far from the middle of the tower the cables are
  const wide = (w: P2) => { let a = 0, b = 0; for (const d of deck) { const t = T(d.x, d.n) - T(w[0], w[1]); if (Math.abs(t) > 25) continue; const s = -(d.x - w[0]) * un + (d.n - w[1]) * ux; if (Math.abs(s) > 45) continue; a = Math.max(a, -s + d.hw); b = Math.max(b, s + d.hw); } return Math.max(2, (a + b) / 2); };
  // ---- no towers in the map: its supports, or what is known of it
  const plain = (t: number): At => { const x = cx + ux * t, n = cn + un * t, d = nearest(x, n, 80), w = d ? wide([d.x, d.n]) + 1.6 : 8; return { t, x: d ? d.x : x, n: d ? d.n : n, top: known.top ?? NaN, across: w, along: 3, col: '', of: [], whole: false, big: 0 }; };
  if (!tw.length && known.lone) tw = [plain(ux > 0 ? t0 + (t1 - t0) * known.lone : t1 - (t1 - t0) * known.lone)];
  // the pylons of a cable-stayed bridge are often drawn as far as its deck only
  if (!tw.length && kind === 'stay') { const st = stand(sup.filter((p) => p.pylon)), low = st.length ? st : stations(cand.filter((b) => b.tower).map((b) => ({ ...b, top: -Infinity, whole: false, bld: true })), 26); if (low.length > 1) tw = low.map((w, i) => ({ ...w, across: w.across > 6 ? w.across : 1.6, along: Math.min(w.along, 3), of: [], top: known.top ?? deckAt(w.x, w.n) + 4 + 0.24 * Math.min(i ? w.t - low[i - 1].t : Infinity, i < low.length - 1 ? low[i + 1].t - w.t : Infinity) })); }
  if (!tw.length) {
    if (!car && !known.spans) return null; const pyl = sup.filter((p) => p.pylon), st = stand(pyl.length > 1 ? pyl : kind === 'susp' ? sup : []); let k = -1, gap = 40; for (let i = 1; i < st.length; i++) if (st[i].t - st[i - 1].t > gap) { gap = st[i].t - st[i - 1].t; k = i; }
    const s = known.spans && t1 - t0 > known.spans[1] ? known.spans : null; if (s) k = -1; else if (k < 0) return null;
    if (k > 0 && gap > 0.25 * (t1 - t0)) tw = [st[k - 1], st[k]];
    else {
      if (!s) return null; const a = t0 + (t1 - t0 - s[0] - s[1] - s[2]) / 2 + (un < 0 ? s[2] : s[0]), b = a + s[1]; gap = s[1];
      tw = [a, b].map(plain);
      line([tw[0].x, tw[0].n], [tw[1].x, tw[1].n]); tw[0].t = 0; tw[1].t = T(tw[1].x, tw[1].n); const q = deck.map((d) => T(d.x, d.n)); t0 = Math.min(...q); t1 = Math.max(...q);
    }
    for (const w of tw) w.top = known.top ?? deckAt(w.x, w.n) + 4 + gap * (kind === 'susp' ? 0.105 : 0.24);
  }

  const towers: Tower[] = tw.map((w) => { const own = paintOf(w.col); return { x: w.x, n: w.n, ux, un, top: w.top, deck: deckAt(w.x, w.n), across: w.across, along: w.along, paint: known.paint ?? own ?? paint ?? 'steel', of: w.of, asIs: w.whole && !paint && !own }; });
  const half = tw.map((w) => wide([w.x, w.n])), mast = tw.map((w, i) => w.across < half[i] * 0.6), leg = tw.map((w, i) => (mast[i] ? 0 : Math.min(Math.max(half[i], w.across * 0.6), Math.max(1, w.across - 1.2))));
  const cables: Cable[] = [], hangers: Rig['hangers'] = [], held: Rig['held'] = [];
  /** A place on the deck line, t metres along and s to its left. The line runs through the towers, so between them it is straight. */
  const at = (t: number, s: number, i: number): P2 => { const o = tw[i], c = -(o.x - cx) * un + (o.n - cn) * ux; return [cx + ux * t - un * (s + c), cn + un * t + ux * (s + c)]; };
  const curve = (i: number, ta: number, za: number, sa: number, tb: number, zb: number, sb: number, sag: number, main: boolean) => {
    const L = Math.abs(tb - ta), n = Math.max(4, Math.min(120, Math.ceil(L / 14))), sides = sa || sb ? [-1, 1] : [1]; held.push([at(ta, 0, i), at(tb, 0, i), Math.max(sa, sb) + 6]);
    const h = (u: number) => za + (zb - za) * u - sag * 4 * u * (1 - u);
    for (const sg of sides) {
      const p: [number, number, number][] = []; for (let k = 0; k <= n; k++) { const u = k / n, [x, y] = at(ta + (tb - ta) * u, sg * (sa + (sb - sa) * u), i); p.push([x, y, h(u)]); } cables.push({ p, main });
      const m = Math.floor(L / 15); for (let k = 1; k < m; k++) { const u = k / m, t = ta + (tb - ta) * u, zd = z(t), zc = h(u); if (!(zc - zd > 2.2)) continue; const [x, y] = at(t, sg * (sa + (sb - sa) * u), i); hangers.push([x, y, zd - 0.4, zc]); }
    }
  };
  const tt = tw.map((w) => T(w.x, w.n)), anch = stand(sup.filter((p) => !(p.h > base(p.pts) + 14))).concat(stations(cand.filter((b) => { const d = base(b.pts); return b.top < d + 14; }).map((b) => ({ id: b.id, pts: b.pts, top: b.top, col: '', whole: false, bld: true })), 26));
  if (kind === 'susp') {
    const spans = tt.slice(1).map((t, i) => t - tt[i]), sagOf = (i: number, L: number) => { const t = (tt[i] + tt[i + 1]) / 2; return { L, sag: Math.max(1, Math.min(tw[i].top, tw[i + 1].top) - 1.5 - (z(t) + 2.5)) }; };
    let main: { L: number; sag: number } | null = null;
    spans.forEach((L, i) => {
      if (L < 25) return; const mid = (tt[i] + tt[i + 1]) / 2, block = anch.find((a) => a.big > 700 && Math.abs(a.t - mid) < L * 0.2 && L > 300);
      if (block) { for (const [q, w] of [[i, i], [i + 1, i + 1]] as const) { const Lq = Math.abs(block.t - tt[q]); curve(w, tt[q], tw[q].top - 1.5, leg[q], block.t, z(block.t) + 2, leg[q], Math.max(1, (tw[q].top - z(tt[q])) * (Lq / Math.max(L, 2 * Lq)) ** 2), false); } return; }
      const m = sagOf(i, L); if (!main || L > main.L) main = m; curve(i, tt[i], tw[i].top - 1.5, leg[i], tt[i + 1], tw[i + 1].top - 1.5, leg[i + 1], m.sag, true);
    });
    // the ends: to the first support that can be an anchorage, or as far as is usual
    const L0 = main ? (main as { L: number }).L : spans.length ? Math.max(...spans) : 0;
    for (const [i, sg] of tw.length > 1 ? ([[0, -1], [tw.length - 1, 1]] as const) : ([[0, -1], [0, 1]] as const)) {
      const room = sg < 0 ? tt[i] - t0 : t1 - tt[i], up = tw[i].top - towers[i].deck, lone = !L0, far = Math.min(room, lone ? up * 3.5 : L0 * 0.62), l = anch.map((a) => (a.t - tt[i]) * sg).filter((d) => d > (lone ? up * 1.2 : L0 * 0.14) && d < far + 30).sort((a, b) => a - b), L = l[0] ?? (lone ? far : Math.min(room, L0 * 0.3)); if (L < 12) continue;
      const t = tt[i] + sg * L, zd = z(t); if (!Number.isFinite(zd)) continue; const sag = main ? (main as { L: number; sag: number }).sag * (L / L0) ** 2 : up * 0.18, end = lone && mast[i] ? half[i] : leg[i] || half[i];
      curve(i, tt[i], tw[i].top - 1.5, leg[i], t, zd + 1, end, Math.min(sag, (tw[i].top - zd) * 0.24), false);
    }
  } else tw.forEach((w, i) => {
    const zd = towers[i].deck, up = w.top - zd, back = i ? (tt[i] - tt[i - 1]) / 2 : Infinity, fwd = i < tw.length - 1 ? (tt[i + 1] - tt[i]) / 2 : Infinity, usual = up * 2.3, r1 = Math.min(back < Infinity ? back : fwd < Infinity ? fwd : usual, tt[i] - t0 + 4, up * 3.4), r2 = Math.min(fwd < Infinity ? fwd : back < Infinity ? back : usual, t1 - tt[i] + 4, up * 3.4);
    for (const [sg, R] of [[-1, r1], [1, r2]] as const) {
      const n = Math.max(3, Math.min(20, Math.round(R / 13))); if (R < 15) continue; held.push([at(tt[i], 0, i), at(tt[i] + sg * R, 0, i), half[i] + 6]);
      for (let k = 1; k <= n; k++) { const f = k / n, t = tt[i] + sg * (R * (0.1 + 0.88 * f)), ze = z(t), za = w.top - 2 - (1 - f) * up * 0.42; if (!Number.isFinite(ze)) continue; for (const s of [-1, 1]) { const a = at(tt[i], s * leg[i], i), b = at(t, s * half[i], i); cables.push({ p: [[...a, za], [...b, ze + 0.4]], main: false }); } }
    }
  });
  if (!cables.length) return null;
  let bb: Rig['bb'] = [Infinity, Infinity, -Infinity, -Infinity]; const add = (x: number, n: number) => { bb = [Math.min(bb[0], x), Math.min(bb[1], n), Math.max(bb[2], x), Math.max(bb[3], n)]; }; for (const c of cables) for (const [x, n] of c.p) add(x, n); for (const w of towers) { add(w.x - 60, w.n - 60); add(w.x + 60, w.n + 60); }
  // the deck beside a place on the bridge: the nearest to the line of the towers, a carriageway rather than a track or a path
  // (of two decks one over the other always the upper: taken by turns, they made whatever stands on them go up and down by the ten metres between)
  const side = (d: DeckPoint) => -(d.x - cx) * un + (d.n - cn) * ux;
  const way = (x: number, n: number) => { const t = T(x, n); let b: DeckPoint | null = null, at = 60; for (const d of deck) { const q = Math.abs(T(d.x, d.n) - t) * 2 + Math.abs(-(d.x - cx) * un + (d.n - cn) * ux) + (d.car ? 0 : 20); if (q < at) { at = q; b = d; } }
    let top = b; if (b) for (const d of deck) if (d.car && d.z > top!.z && d.z > b.z + 3 && Math.abs(T(d.x, d.n) - t) < 12 && Math.abs(side(d) - side(b)) < 8) top = d; return top; };
  const ends = held.flatMap(([a, b]) => [a, b]).sort((a, b) => T(...a) - T(...b));
  return { name, kind, paint, towers, cables, hangers, held, bb, on, way, from: ends[0], to: ends[ends.length - 1] };
}
/** What the cables and hangers are painted: a bridge with stone towers has steel cables. */
export const cablePaint = (r: Rig): Paint => (!r.paint || r.paint === 'granite' ? 'steel' : r.paint);
/** Do a rig's cables carry the deck at a point? */
export function carried(r: Rig, x: number, n: number): boolean { for (const [a, b, w] of r.held) { const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1, t = ((x - a[0]) * dx + (n - a[1]) * dy) / q; if (t > 0 && t < 1 && Math.abs((x - a[0]) * dy - (n - a[1]) * dx) / Math.sqrt(q) < w) return true; } return false; }

// ---------------------------------------------------------------- what is drawn of it
export interface Shape { v: number[]; i: number[] }
/** An upright block about a point: la along the bridge and lb across it. */
export function block(x: number, n: number, ux: number, un: number, la: number, lb: number, z0: number, z1: number, taper = 1): Shape {
  const v: number[] = []; for (const [zz, k] of [[z0, 1], [z1, taper]]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(x + (ux * a * la * k) / 2 - (un * b * lb * k) / 2, n + (un * a * la * k) / 2 + (ux * b * lb * k) / 2, zz);
  const i = [4, 5, 6, 4, 6, 7, 0, 2, 1, 0, 3, 2]; for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; i.push(j, k, 4 + j, k, 4 + k, 4 + j); } return { v, i };
}
/** A cable through its points, square in section, r metres from its middle to an edge. */
export function tube(p: [number, number, number][], r: number): Shape {
  const v: number[] = [], i: number[] = [], N = p.length; for (let k = 0; k < N; k++) { const a = p[Math.max(0, k - 1)], b = p[Math.min(N - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, [x, n, z] = p[k]; v.push(x + nx * r, n + ny * r, z, x, n, z + r, x - nx * r, n - ny * r, z, x, n, z - r); if (k) for (let j = 0; j < 4; j++) { const o = 4 * (k - 1) + j, q = 4 * (k - 1) + ((j + 1) % 4); i.push(o, q, o + 4, q, q + 4, o + 4); } }
  return { v, i };
}
/** A tower the map gives no parts of: two legs joined over and under the deck, or one mast. */
export function portal(w: Tower, foot: number): Shape[] {
  const H = w.top - foot, stone = w.paint === 'granite', S = Math.max(1.4, w.across), la = Math.min(2 * w.along, Math.max(2.2, H / 20) * (stone ? 2.4 : 1)) || Math.max(2.2, H / 20), lb = Math.min(S * 0.8, stone ? S * 0.5 : Math.max(1.6, H / 28)), out: Shape[] = [];
  if (S < 5) return [block(w.x, w.n, w.ux, w.un, Math.max(1.6, Math.min(2 * w.along, H / 9)), 2 * S, foot, w.top, 0.7)];
  const o = S - lb / 2; for (const s of [-1, 1]) out.push(block(w.x - w.un * o * s, w.n + w.ux * o * s, w.ux, w.un, la, lb, foot, w.top, stone ? 1 : 0.86));
  const beam = (z0: number, z1: number) => out.push(block(w.x, w.n, w.ux, w.un, la * 0.72, 2 * S - lb, z0, z1)), up = w.top - w.deck, bh = Math.max(1.6, up / 16);
  if (stone) { beam(foot, w.deck - 2); beam(w.deck + up * 0.62, w.top); out.push(block(w.x, w.n, w.ux, w.un, la * 0.9, lb * 0.7, w.deck - 2, w.deck + up * 0.64)); } else { beam(w.deck - 3 - bh, w.deck - 3); for (const f of up > 60 ? [0.36, 0.68] : [0.5]) beam(w.deck + up * f - bh / 2, w.deck + up * f + bh / 2); beam(w.top - bh * 1.3, w.top - 0.4); }
  return out;
}
