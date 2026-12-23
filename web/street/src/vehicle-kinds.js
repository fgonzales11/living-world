// The kinds of vehicle there are, in numbers only (no three.js), for traffic.js and vehicles.js. long, half: half the length and the width of the room one takes
// on the road; axle: half the wheelbase; share: how many of a hundred moving vehicles are of the kind; parks: the same among parked ones (in a bay made for `fits`).
export const KINDS = {
  sedan: { file: 'sedan', long: 2.36, half: 0.92, axle: 1.39, share: 30, parks: 34, fits: 'sedan' },
  hatch: { file: 'hatch', long: 2.03, half: 0.88, axle: 1.28, share: 22, parks: 24, fits: 'sedan' },
  suv: { file: 'suv', long: 2.3, half: 0.94, axle: 1.35, share: 20, parks: 26, fits: 'sedan' },
  van: { file: 'van', long: 2.6, half: 0.99, axle: 1.6, share: 9, parks: 6, fits: 'sedan' },
  pickup: { file: 'pickup', long: 2.65, half: 0.96, axle: 1.62, share: 6, parks: 10, fits: 'sedan' },
  taxi: { file: 'sedan', long: 2.36, half: 0.92, axle: 1.39, share: 8, parks: 0, sign: true, paint: '#e2b21c' },
  bus: { file: 'bus', long: 5.3, half: 1.26, axle: 2.5, share: 5, parks: 0, paints: ['#c8372d', '#2f6db3', '#e9ecee', '#2e8a57'] },
  kei: { file: 'hatch', long: 1.72, half: 0.75, axle: 1.09, share: 0, parks: 100, fits: 'kei', scale: 0.85 },
  roadster: { file: 'roadster', long: 2.05, half: 0.89, axle: 1.25, share: 0, parks: 0 },
};
/** What cars are painted, as often as one sees it: mostly white, black, grey and silver, some blue and red. */
export const PAINTS = ['#eef0f1', '#eef0f1', '#eef0f1', '#e4e6e8', '#0e0f11', '#0e0f11', '#16181b', '#5d6266', '#5d6266', '#8f9498', '#b9bdc1', '#b9bdc1', '#c9ccce', '#2a3138', '#1f3f6e', '#27598f', '#8c1d1f', '#a8282a', '#3d4a42', '#6b5a48'];
export const NIGHT_PAINTS = ['#2a2e31', '#3c4246', '#1d2022', '#565d61', '#23302b'];
const frac = v => v - Math.floor(v);
/** The kind for a number in [0, 1): by `share` on the road, by `parks` in a bay of the given size. */
export function kindFor(r, bay = null) {
  const list = Object.entries(KINDS).filter(([, k]) => bay ? k.fits === bay && k.parks : k.share), sum = list.reduce((s, [, k]) => s + (bay ? k.parks : k.share), 0); let at = r * sum;
  for (const [name, k] of list) if ((at -= bay ? k.parks : k.share) < 0) return name; return list[0][0];
}
/** The paint of a vehicle of a kind for a number in [0, 1). */
export function paintFor(kind, tint, night = false) { const k = KINDS[kind], list = night ? NIGHT_PAINTS : k.paint ? [k.paint] : k.paints || PAINTS; return list[Math.min(list.length - 1, Math.floor(frac(tint * 7.31 + 0.137) * list.length))]; }
