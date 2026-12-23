// The kinds of vehicle there are, in numbers only (no three.js), for traffic.js and vehicles.js. long, half: half the length and the width of the room one takes
// on the road; axle: half the wheelbase; share: how many of a hundred moving vehicles are of the kind; parks: the same among parked ones (in a bay made for `fits`).
// The cars are the generic ones of openx-assets (see ASSETS.md), named for what they are and the year they are of: the older, the rarer.
export const KINDS = {
  sedan: { file: 'sedan03', long: 2.22, half: 0.95, axle: 1.32, share: 14, parks: 16, fits: 'sedan' },
  sedan99: { file: 'sedan99', long: 2.21, half: 0.93, axle: 1.29, share: 10, parks: 12, fits: 'sedan' },
  sedan98: { file: 'sedan98', long: 2.52, half: 1.05, axle: 1.4, share: 8, parks: 0 },
  sedan95: { file: 'sedan95', long: 2.11, half: 0.91, axle: 1.26, share: 6, parks: 8, fits: 'sedan' },
  sedan94: { file: 'sedan94', long: 2.27, half: 0.9, axle: 1.3, share: 6, parks: 8, fits: 'sedan' },
  sedan91: { file: 'sedan91', long: 1.99, half: 0.9, axle: 1.19, share: 4, parks: 5, fits: 'sedan' },
  sedan90: { file: 'sedan90', long: 2.58, half: 1.05, axle: 1.43, share: 3, parks: 0 },
  wagon: { file: 'wagon80', long: 2.5, half: 0.92, axle: 1.33, share: 3, parks: 4, fits: 'sedan' },
  hatch: { file: 'hatchback07', long: 2.16, half: 0.89, axle: 1.28, share: 15, parks: 17, fits: 'sedan' },
  hatch11: { file: 'hatchback11', long: 1.92, half: 0.91, axle: 1.2, share: 15, parks: 17, fits: 'sedan' },
  compact: { file: 'compact07', long: 1.35, half: 0.87, axle: 0.93, share: 5, parks: 6, fits: 'sedan' },
  suv: { file: 'suv65', long: 1.99, half: 0.86, axle: 1.33, share: 2, parks: 3, fits: 'sedan' },
  van: { file: 'van92', long: 2.47, half: 1.17, axle: 1.57, share: 7, parks: 0 },
  taxi: { file: 'sedan03', long: 2.22, half: 0.95, axle: 1.32, share: 5, parks: 0, sign: true, paint: '#e2b21c' },
  taxi99: { file: 'sedan99', long: 2.21, half: 0.93, axle: 1.29, share: 3, parks: 0, sign: true, paint: '#e2b21c' },
  bus: { file: 'bus', long: 5.3, half: 1.26, axle: 2.5, share: 4, parks: 0, paints: ['#c8372d', '#2f6db3', '#e9ecee', '#2e8a57'] },
  kei: { file: 'compact07', long: 1.35, half: 0.87, axle: 0.93, share: 0, parks: 60, fits: 'kei' },
  kei11: { file: 'hatchback11', long: 1.73, half: 0.82, axle: 1.08, share: 0, parks: 40, fits: 'kei', scale: 0.9 },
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
