/**
 * How large each plane and ship really is, in metres, and which miniature stands for it. Everything here is drawn at this
 * size: a ship is as long and as wide as it reports, a plane as its type is built.
 */

/** [length, wingspan or rotor], by ICAO type designator, from the manufacturers' figures. */
const TYPES: Record<string, [number, number]> = {
  A318: [31.4, 34.1], A319: [33.8, 35.8], A320: [37.6, 35.8], A321: [44.5, 35.8], A19N: [33.8, 35.8], A20N: [37.6, 35.8], A21N: [44.5, 35.8], BCS1: [35, 35.1], BCS3: [38.7, 35.1],
  A306: [54.1, 44.8], A310: [46.7, 43.9], A332: [58.8, 60.3], A333: [63.7, 60.3], A338: [58.8, 64], A339: [63.7, 64], A342: [59.4, 60.3], A343: [63.7, 60.3], A345: [67.9, 63.5], A346: [75.4, 63.5], A359: [66.8, 64.8], A35K: [73.8, 64.8], A388: [72.7, 79.8],
  B712: [37.8, 28.4], B733: [33.4, 28.9], B734: [36.4, 28.9], B735: [31, 28.9], B736: [31.2, 34.3], B737: [33.6, 35.8], B738: [39.5, 35.8], B739: [42.1, 35.8], B37M: [35.6, 35.9], B38M: [39.5, 35.9], B39M: [42.2, 35.9], B3XM: [43.8, 35.9],
  B742: [70.7, 59.6], B744: [70.7, 64.4], B748: [76.3, 68.4], B752: [47.3, 38.1], B753: [54.4, 38.1], B762: [48.5, 47.6], B763: [54.9, 47.6], B764: [61.4, 51.9], B772: [63.7, 60.9], B77L: [63.7, 64.8], B773: [73.9, 60.9], B77W: [73.9, 64.8], B779: [76.7, 71.8], B788: [56.7, 60.1], B789: [62.8, 60.1], B78X: [68.3, 60.1],
  MD11: [61.2, 51.7], DC10: [55.5, 50.4], MD82: [45.1, 32.9], MD83: [45.1, 32.9], MD88: [45.1, 32.9],
  E170: [29.9, 26], E75L: [31.7, 28.7], E75S: [31.7, 26], E190: [36.2, 28.7], E195: [38.7, 28.7], E290: [36.2, 33.7], E295: [41.5, 35.1], E135: [26.3, 20], E145: [29.9, 20], E45X: [29.9, 20], CRJ1: [26.8, 21.2], CRJ2: [26.8, 21.2], CRJ7: [32.5, 23.2], CRJ9: [36.4, 24.9], CRJX: [39.1, 26.2],
  AT43: [22.7, 24.6], AT45: [22.7, 24.6], AT46: [22.7, 24.6], AT72: [27.2, 27.1], AT75: [27.2, 27.1], AT76: [27.2, 27.1], DH8A: [22.3, 25.9], DH8B: [22.3, 25.9], DH8C: [25.7, 27.4], DH8D: [32.8, 28.4], SF34: [19.7, 21.4], B190: [17.6, 17.7], C208: [12.7, 15.9], PC12: [14.4, 16.3], BE20: [13.3, 16.6], B350: [14.2, 17.7], BE9L: [10.8, 15.3], C402: [11.1, 13.4], DHC6: [15.8, 19.8],
  GLF4: [26.9, 23.7], GLF5: [29.4, 28.5], GLF6: [30.4, 30.4], GL5T: [29.5, 28.7], GLEX: [30.3, 28.7], GL7T: [33.8, 31.7], CL30: [20.9, 19.5], CL35: [20.9, 21], CL60: [20.9, 19.6], C25A: [14.5, 15.2], C25B: [15.6, 16.3], C25C: [16.3, 15.5], C510: [12.4, 13.2], C525: [13, 14.3], C550: [14.4, 15.9], C560: [14.9, 15.9], C56X: [16, 17.2], C680: [19.4, 19.3], C68A: [19, 22], C700: [22.3, 21], C750: [22, 19.4],
  E50P: [12.8, 12.3], E55P: [15.6, 16.2], F2TH: [20.2, 21.4], F900: [20.2, 21.4], FA7X: [23.4, 26.2], FA8X: [24.5, 26.3], H25B: [15.6, 15.7], LJ45: [17.6, 14.6], LJ60: [17.9, 13.3], LJ75: [17.7, 15.5], BE40: [14.8, 13.3], PC24: [16.9, 17], HDJT: [13, 12.1], SF50: [9.4, 11.8],
  E545: [19.7, 21.5], E550: [20.7, 21.5], GLID: [6.8, 15], C152: [7.3, 10.2], C172: [8.3, 11], C182: [8.8, 11], C206: [8.6, 11], SR20: [7.9, 11.7], SR22: [7.9, 11.7], P28A: [7.3, 10.7], DA40: [8.1, 11.9], DA42: [8.6, 13.4], BE36: [8.4, 10.2], BE58: [9.1, 11.5], PA46: [8.8, 13.1], M20P: [7.5, 11],
  R22: [8.7, 7.7], R44: [11.7, 10.1], R66: [11.7, 10.1], B06: [11.9, 10.2], B407: [12.7, 10.7], B429: [12.7, 11], EC30: [12.6, 10.7], AS50: [12.9, 10.7], EC35: [12.2, 10.2], EC45: [13, 11], A109: [13, 11], A139: [16.7, 13.8], S76: [16, 13.4], S92: [20.9, 17.2], H60: [19.8, 16.4],
};
const ICAO_W = /^(B76|B77|B78|A33|A34|A35|A30|A31[0]|MD11|DC10|B74|A38|IL96)/, ICAO_R = /^(E1[0-9]|E7|E9[0]|CRJ|E45|E135|E145|E170|E75)/, ICAO_P = /^(DH8|AT[4-7]|DHC|SF34|C402|TECN|P212|PC12|C208|B190|B350|BE[129]|SW4|JS|E120)/, ICAO_B = /^(GL|CL[36]|C25|C5[0-9]|C6[0-9]|C7[0-9]|LJ|F2T|F9|FA|E5|H25|G[A1-9]|GA|ASTR|BE40|HDJT|PRM|PC24|SF50|EA50)/;
export function aircraftModel(type = '', cat = ''): string { if (type === 'GLID' || cat === 'B1') return 'ga'; if (/^B74|A38|A34/.test(type)) return 'quad'; if (ICAO_W.test(type) || cat === 'A5') return 'wide'; if (/^E(29|19)/.test(type)) return 'narrow'; if (ICAO_R.test(type)) return 'regional'; if (ICAO_P.test(type)) return 'prop'; if (ICAO_B.test(type)) return 'bizjet'; if (cat === 'A7' || /^(H60|EC|AS3|AS50|B40|B06|R44|R22|R66|S76|S92|A109|A139|B429)/.test(type)) return 'heli'; if (cat === 'A1' || /^(C1|P28|SR2|DA|BE3|BE5|M20|PA|C82)/.test(type)) return 'ga'; return cat === 'A2' ? 'bizjet' : 'narrow'; }
/** A plane's length and wingspan; nothing for a type not listed, which is drawn at its miniature's own size, that of a common plane of its kind. */
export const aircraftSize = (type = ''): { len: number; span: number } | undefined => { const t = TYPES[type]; return t && { len: t[0], span: t[1] }; };

export interface Hull { model: string; len: number; beam: number; /** the ship reported its length, and this is it */ told: boolean }
/** What a ship that has not said its size is taken to be: [length, beam], a common one of its class. */
const USUAL: Record<string, [number, number]> = { cargo: [110, 17], container: [260, 37], tanker: [140, 22], tug: [28, 10], pilot: [15, 4.8], passenger: [30, 8], ferry: [36, 10], cruise: [260, 32], sailing: [12, 3.8], pleasure: [12, 4], fishing: [20, 6.5], research: [45, 11], other: [18, 5.5] };
/** Beam in proportion to length, for a ship that gives only its length: large ships are finer than small boats. */
const beamOf = (cls: string, L: number) => { const [l, b] = USUAL[cls] ?? USUAL.other; return b * Math.pow(L / l, L > l ? 0.85 : 0.75); };
export function hullOf(cls = 'other', length?: number, beam?: number): Hull {
  const told = !!length && length > 0, L = told ? length! : (USUAL[cls] ?? USUAL.other)[0], W = Math.min(L / 1.6, beam && beam > 0 ? beam : beamOf(cls, L));
  const model = cls === 'cargo' ? 'bulk' : cls === 'container' ? 'container' : cls === 'tanker' ? 'tanker' : cls === 'tug' ? 'tug' : cls === 'cruise' ? 'cruise' : cls === 'sailing' ? 'sail'
    : cls === 'passenger' || cls === 'ferry' ? (L >= 60 ? 'ropax' : 'ferry') : cls === 'fishing' || cls === 'research' ? (L >= 60 ? 'ship' : 'fishing') : L >= 45 && cls !== 'pleasure' ? 'ship' : 'boat';
  return { model, len: L, beam: W, told };
}

/** Planes keep their true height up to here above the ground: every approach and climb that crosses a map 30 km wide. */
export const TRUE_SKY = 1500;
/** The height a plane is drawn at, in the engine's metres. Above TRUE_SKY it is drawn closer than it is, so that one passing over at 11 km can still be seen. `ground` is the general level of the place. */
export const skyY = (alt: number, ground = 0) => { const top = ground + TRUE_SKY; return alt < top ? alt : top + (alt - top) * 0.22; };
