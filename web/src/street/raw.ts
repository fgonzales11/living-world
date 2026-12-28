/**
 * A walkable town's map, made from the same data as the map it is entered from. HakoniwaCity reads OpenFreeMap's tiles and asks the
 * Overpass API for what they leave out; here both come from Overture's archives (web/src/stream/source.ts), which one request a
 * tile answers and which hold more: every building with its id, floors, material and roof, the towers in their parts, the
 * street trees one by one, signals, crossings, bus stops, hydrants, and the shops by name. The result is HakoniwaCity's own
 * raw format (`hakoniwa-raw-v1`), so everything after it (spec.js, world.js) is unchanged.
 *
 * Coordinates: x east and z south, in metres from the centre, on the same local frame as the map (stream/frame.ts), so a
 * point on the map and the same point in the street are one.
 */
import { clipLineRect, clipPolygonRect, mergePieces, polygonArea, ringArea, pointInPolygon, type Pt } from '../../street/src/geo.js';
import { decodeTile, type Feature } from '../../street/src/mvt.js';
import { fringeCollector } from '../../street/src/style/fringe.js';
import { amend, boardwalkIn, inTheWay } from '../../street/src/boardwalk/clearing.js';
import { farCollector } from '../../street/src/style/far-green.js';
import { shopName } from '../../street/src/shop-signs.js';
import { direct } from '../stream/source.ts';
import { makeFrame, lonToTx, latToTy, txToLon, tyToLat, toX, toN } from '../stream/frame.ts';
import { survey, settle } from './terrain.ts';
import { outsideMask } from './outside.ts';
import { regionOf, type Region } from './region.ts';
import { hungAbout } from './cables.ts';
import { buildingsAround } from './around.ts';
import { planCollector } from './plan.ts';

export interface Ask { lat: number; lon: number; size?: number; name?: string; log?: (s: string) => void; /** a phone or a tablet: no more tiles than the square itself needs */ near?: boolean }
type Props = Record<string, any>;
type Read = (theme: string, z: number, x: number, y: number) => Promise<Uint8Array | null>;

const r2 = (v: number) => Math.round(v * 100) / 100;
const round = (ring: Pt[]): Pt[] => ring.map(([x, z]) => [r2(x), r2(z)]);
const json = <T>(v: unknown, none: T): T => { if (typeof v !== 'string') return none; try { return (JSON.parse(v) as T) ?? none; } catch { return none; } };
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : null; };

/** Who made the people, animals and cars that walk and drive about (web/street/ASSETS.md, which the site serves as text). Their licences want them named. */
export const MODELS = { text: 'Models: Microsoft Rocketbox · Darmstadt Graphics Group · Dogan Ulus, Daniel Zhabotinsky', link: 'street-models.txt' };
// ---------------------------------------------------------------- what Overture's words are called in HakoniwaCity
/** Overture's road classes → [class, subclass] of the OpenMapTiles schema HakoniwaCity reads. */
const ROAD: Record<string, [string, string]> = {
  motorway: ['motorway', ''], trunk: ['trunk', ''], primary: ['primary', ''], secondary: ['secondary', ''], tertiary: ['tertiary', ''], residential: ['minor', ''], unclassified: ['minor', ''], living_street: ['minor', ''], unknown: ['minor', ''],
  service: ['service', ''], track: ['track', ''], pedestrian: ['path', 'pedestrian'], footway: ['path', 'footway'], path: ['path', 'path'], bridleway: ['path', 'path'], cycleway: ['path', 'cycleway'], steps: ['path', 'steps'], busway: ['busway', ''],
};
const RAIL: Record<string, [string, string]> = { standard_gauge: ['rail', 'rail'], narrow_gauge: ['rail', 'narrow_gauge'], light_rail: ['transit', 'light_rail'], subway: ['transit', 'subway'], tram: ['transit', 'tram'], funicular: ['rail', 'funicular'], monorail: ['transit', 'monorail'] };
/** Building classes → HakoniwaCity's kinds; a class that is not here is left to the preset's rules. */
const KIND: Record<string, string> = {
  house: 'house', detached: 'house', bungalow: 'house', semidetached_house: 'house', terrace: 'townhouse', apartments: 'apartment', dormitory: 'apartment', hotel: 'apartment', office: 'office', retail: 'shop', supermarket: 'shop', kiosk: 'shop',
  industrial: 'warehouse', warehouse: 'warehouse', garages: 'shed', garage: 'shed', carport: 'shed', shed: 'shed', outbuilding: 'shed', roof: 'shed', shelter: 'shed', hut: 'shed', guardhouse: 'shed', toilets: 'shed',
  school: 'public', university: 'public', college: 'public', hospital: 'public', civic: 'public', public: 'public', government: 'public', library: 'public', fire_station: 'public', kindergarten: 'public', post_office: 'public', train_station: 'public',
  church: 'church', cathedral: 'church', chapel: 'church', synagogue: 'hall', mosque: 'hall', temple: 'temple', shrine: 'shrine', religious: 'hall',
};
const ROOF: Record<string, string> = { flat: 'flat', gabled: 'gable', hipped: 'hip', half_hipped: 'hip', mansard: 'hip', gambrel: 'gable', pyramidal: 'hip' };
const FABRIC = new Set(['brick', 'stone', 'concrete', 'glass', 'metal', 'wood', 'plaster']);
/** Land classes → the OpenMapTiles classes of the presets' areaClass and zoneClass. */
const LAND: Record<string, string> = {
  grass: 'grass', grassland: 'grass', meadow: 'meadow', village_green: 'grass', greenfield: 'grass', flowerbed: 'garden', garden: 'garden', park: 'park', dog_park: 'park', recreation_ground: 'recreation_ground', golf_course: 'golf', allotments: 'farmland',
  wood: 'wood', forest: 'wood', orchard: 'wood', scrub: 'grass', shrub: 'grass', heath: 'grass', cemetery: 'cemetery', grave_yard: 'cemetery', sand: 'sand', beach: 'beach', shingle: 'beach', pitch: 'pitch', playground: 'playground', schoolyard: 'playground', track: 'pitch', farmland: 'farmland',
  plaza: 'plaza', pedestrian: 'plaza', residential: 'residential', commercial: 'commercial', retail: 'retail', industrial: 'industrial', railway: 'industrial', school: 'school', kindergarten: 'school', university: 'university', college: 'college', education: 'school', hospital: 'hospital', clinic: 'hospital',
};
/** What is built out into the water, and stands above it though the map's water runs beneath. */
const SHORE = new Set(['pier', 'quay', 'breakwater', 'groyne', 'dam']), MOLE = new Set(['pier', 'breakwater', 'groyne']);
/** What a place is → [class, subclass], for a building's use and its front. Offices upstairs, services and the like are left out: they have no shop front. */
const PLACE: Record<string, [string, string]> = {
  restaurant: ['restaurant', ''], casual_eatery: ['restaurant', ''], food_and_drink: ['restaurant', ''], fast_food_restaurant: ['fast_food', ''], cafe: ['cafe', ''], coffee_shop: ['cafe', ''], smoothie_juice_bar: ['cafe', ''], bakery: ['bakery', ''], dessert_shop: ['ice_cream', 'confectionery'],
  bar: ['bar', 'bar'], lounge: ['bar', 'bar'], brewery: ['bar', 'pub'], pub: ['bar', 'pub'], alcoholic_beverage_venue: ['bar', 'bar'], dance_club: ['bar', 'bar'],
  fashion_and_apparel_store: ['clothing_store', 'clothes'], second_hand_store: ['clothing_store', 'clothes'], department_store: ['shop', 'supermarket'], food_and_beverage_store: ['grocery', 'grocery'], grocery_store: ['grocery', 'grocery'], supermarket: ['grocery', 'supermarket'], superstore: ['grocery', 'supermarket'], convenience_store: ['shop', 'convenience'],
  flowers_and_gifts_store: ['shop', 'florist'], books_music_and_video_store: ['shop', 'books'], toys_and_games_store: ['shop', 'toys'], office_supply_store: ['shop', 'stationery'], arts_crafts_and_hobby_store: ['shop', 'stationery'], pharmacy_and_drug_store: ['pharmacy', 'pharmacy'], personal_or_beauty_service: ['hairdresser', 'hairdresser'], laundry_service: ['shop', 'dry_cleaning'],
  bank_or_credit_union: ['bank', 'bank'], real_estate_service: ['shop', 'estate_agent'], dental_clinic: ['shop', 'dentist'], art_gallery: ['art_gallery', ''], shopping: ['shop', ''], specialty_store: ['shop', ''], electronics_store: ['shop', ''], hardware_home_and_garden_store: ['shop', ''], sporting_goods_store: ['shop', ''], personal_care_and_beauty_store: ['shop', ''], discount_store: ['shop', ''],
  hotel: ['lodging', 'hotel'], lodging: ['lodging', 'hotel'], bed_and_breakfast: ['lodging', 'guest_house'], inn: ['lodging', 'guest_house'], library: ['library', 'library'], museum: ['museum', 'museum'], theatre_venue: ['theatre', 'theatre'], hospital: ['hospital', 'hospital'], police_station: ['police', 'police'], fire_station: ['fire_station', 'fire_station'],
  elementary_school: ['school', 'school'], middle_school: ['school', 'school'], high_school: ['school', 'school'], college_university: ['college', 'university'], courthouse: ['town_hall', 'courthouse'], castle: ['castle', 'castle'],
  christian_place_of_worship: ['place_of_worship', 'christian'], jewish_place_of_worship: ['place_of_worship', 'jewish'], muslim_place_of_worship: ['place_of_worship', 'muslim'], buddhist_place_of_worship: ['place_of_worship', 'buddhist'], shinto_place_of_worship: ['place_of_worship', 'shinto'], hindu_place_of_worship: ['place_of_worship', 'hindu'], place_of_worship: ['place_of_worship', ''],
};
/** The species of a tree on the map → one the presets draw. */
function species(tags: Props): string {
  const g = `${tags.genus ?? ''} ${tags.species ?? ''} ${tags['species:en'] ?? ''} ${tags.taxon ?? ''}`.toLowerCase();
  if (/sabal|washingtonia|phoenix|cocos|roystonea|syagrus|arecaceae|palm/.test(g) || tags.leaf_type === 'palm') return 'palm';
  if (/pinus|pine|picea|abies|cedrus|cupressus|taxodium|sequoia|juniper|taxus|thuja/.test(g) || tags.leaf_type === 'needleleaved') return 'conifer';
  if (/ginkgo|populus|carpinus|pyrus/.test(g)) return 'ginkgo'; if (/prunus|cherry|lagerstroemia|cercis|magnolia/.test(g)) return 'sakura'; if (/salix|willow/.test(g)) return 'willow';
  if (/acer|maple/.test(g)) return 'maple'; if (/ulmus|zelkova|gleditsia|elm/.test(g)) return 'zelkova'; if (/quercus|platanus|oak|plane/.test(g)) return 'camphor';
  return 'broadleaf';
}

// ---------------------------------------------------------------- the pieces of lines
interface Flag { values?: string[]; value?: number; between?: [number, number] }
/**
 * Where a line cut at a tile's edge lies along its road: the fractions at its two ends, found from two points on it whose fractions are known
 * (its connectors, and an end that is not cut). Null where there are not two.
 */
export function spanOf(line: Pt[], known: { p: Pt; at: number }[]): [number, number] | null {
  const seen: [number, number][] = []; let L = 0;
  for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  for (const k of known) {
    let best = 2, d = 0, s = 0;                                   // within two metres of the line, or it is not on it
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, len = Math.hypot(dx, dz), t = len ? Math.min(1, Math.max(0, ((k.p[0] - ax) * dx + (k.p[1] - az) * dz) / (len * len))) : 0, gap = Math.hypot(ax + dx * t - k.p[0], az + dz * t - k.p[1]);
      if (gap < best) { best = gap; d = s + len * t; } s += len;
    }
    if (best < 2) seen.push([d, k.at]);
  }
  if (seen.length < 2) return null; seen.sort((a, b) => a[1] - b[1]);
  const [d0, a0] = seen[0], [d1, a1] = seen[seen.length - 1]; if (!(a1 - a0 > 1e-6) || !(d1 - d0 > 1)) return null;
  const per = (a1 - a0) / (d1 - d0); return [Math.max(0, a0 - d0 * per), Math.min(1, a0 + (L - d0) * per)];
}
/** Cuts a line where its bridges, tunnels and levels begin and end. `span` is where along its road the line lies; without it, a flag that covers most of the road is taken for all of the line. */
export function pieces(line: Pt[], span: [number, number] | null, flags: Flag[], levels: Flag[]): { points: Pt[]; bridge: boolean; tunnel: boolean; layer: number }[] {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = s[s.length - 1]; if (!(L > 0.05)) return [];
  const cuts = new Set([0, 1]); const [from, to] = span ?? [0, 1], along = (v: number) => (v - from) / (to - from || 1); if (span) for (const f of [...flags, ...levels]) if (f.between) for (const b of f.between) cuts.add(Math.min(1, Math.max(0, along(b))));
  const at = (d: number): Pt => { let i = 1; while (i < s.length - 1 && s[i] < d) i++; const t = Math.min(1, Math.max(0, (d - s[i - 1]) / (s[i] - s[i - 1] || 1))); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; };
  const c = [...cuts].sort((a, b) => a - b), out: ReturnType<typeof pieces> = [];
  for (let k = 1; k < c.length; k++) {
    const a = c[k - 1], b = c[k]; if ((b - a) * L < 0.05) continue;
    const covers = (f: Flag) => !f.between || (span ? along(f.between[0]) <= a + 1e-9 && along(f.between[1]) >= b - 1e-9 : f.between[1] - f.between[0] >= 0.5);
    const on = (v: string) => flags.some((f) => f.values?.includes(v) && covers(f)), points: Pt[] = [at(a * L), ...line.filter((_, i) => s[i] > a * L + 0.01 && s[i] < b * L - 0.01), at(b * L)];
    out.push({ points, bridge: on('is_bridge'), tunnel: on('is_tunnel') || on('is_underground'), layer: levels.find(covers)?.value ?? 0 });
  }
  return out;
}
/** 1 where only forward travel is allowed, -1 where only backward is, 0 both ways. */
export function oneway(access: unknown): number {
  const no = (h: string) => json<any[]>(access, []).some((r) => r?.access_type === 'denied' && r.when?.heading === h && !r.when.mode && !r.when.using && !r.when.during);
  return no('backward') ? 1 : no('forward') ? -1 : 0;
}

// ---------------------------------------------------------------- the town
export async function fetchTown({ lat, lon, size = 500, name = '', log = () => {}, near = false }: Ask, read: Read = direct) {
  const f = makeFrame(lat, lon, 1), half = size / 2, X = (lo: number) => toX(f, lo), Z = (la: number) => -toN(f, la);
  const raw = { buildings: [] as any[], roads: [] as any[], rails: [] as any[], water: [] as any[], waterways: [] as any[], areas: [] as any[], pois: [] as any[], trees: [] as any[] };
  const osm = { ways: [] as any[], nodes: [] as any[], towers: [] as any[], powerLines: [] as any[], businesses: [] as any[], buildingDetails: [] as any[], sites: [] as any[], source: 'Overture Maps (OpenStreetMap)', licence: 'ODbL', fetched: new Date().toISOString().slice(0, 10) };
  const reach = size > 300 ? 660 : 320, wide: Pt[][][] = [], mainland: Pt[][][] = [], decks: { points: Pt[]; width: number }[] = [];                  // the water and piers round about, past the square too, and the bridges in it
  const far = farCollector(half);                                        // the green beyond the square, for the trees that stand there (style/foliage.js)
  const fringe = fringeCollector(half), countries: Record<string, number> = {}, seen = new Set<string>();
  const plan = planCollector(half);                                      // the small round map (minimap.ts)
  const houses = buildingsAround(half, near ? 260 : 620, near ? 1100 : 5200);
  // a polygon cut at a tile's edge comes in pieces that share its id: they are cut to their own tiles and joined again
  const joined = new Map<string, { q: Props; kind: string; parts: Pt[][][] }>();
  // Santa Cruz's Boardwalk is a model of its own (web/street/src/boardwalk): the buildings the map draws over its roller coaster go, and the ground they stood on is levelled as it would be under them
  const walk = boardwalkIn(lat, lon, half + 6000) as Pt | null, bared: Pt[][][] = [];

  type Tile = { box: [number, number, number, number]; around: [number, number, number, number]; at: (p: [number, number], ext: number) => Pt; own: (x: number, z: number) => boolean };
  const tile = (z: number, tx: number, ty: number): Tile => {
    const e = [X(txToLon(tx, z)), Z(tyToLat(ty, z)), X(txToLon(tx + 1, z)), Z(tyToLat(ty + 1, z))] as const;
    const box: Tile['box'] = [Math.max(-half, e[0]), Math.max(-half, e[1]), Math.min(half, e[2]), Math.min(half, e[3])];
    const far = half + reach, around: Tile['box'] = [Math.max(-far, e[0]), Math.max(-far, e[1]), Math.min(far, e[2]), Math.min(far, e[3])];
    return { box, around, at: ([u, v], ext) => [X(txToLon(tx + u / ext, z)), Z(tyToLat(ty + v / ext, z))], own: (x, zz) => x >= box[0] && x < box[2] && zz >= box[1] && zz < box[3] };
  };
  const poly = (t: Tile, ft: Feature, ext: number, kind: string, tag: string, id?: string) => {
    for (const g of ft.geom as [number, number][][][]) {
      const c = clipPolygonRect(g.map((r) => r.map((p) => t.at(p, ext))), ...t.box); if (!c) continue;
      const k = kind + (id ?? ft.props.id) + (tag ? '/' + tag : ''), e = joined.get(k) ?? { q: ft.props, kind, parts: [] }; e.parts.push(c); joined.set(k, e);
    }
  };
  /** The same feature as far as the land round about is drawn. */
  const about = (t: Tile, ft: Feature, ext: number, to: Pt[][][]) => { for (const g of ft.geom as [number, number][][][]) { const c = clipPolygonRect(g.map((r) => r.map((p) => t.at(p, ext))), ...t.around); if (c) to.push(c); } };
  /** A line's stretch inside a tile's own square, with whether the tile holds all of the line. */
  const line = (t: Tile, g: [number, number][], ext: number): { l: Pt[]; whole: boolean } => ({ l: g.map((p) => t.at(p, ext)), whole: g.every(([u, v]) => u > 0 && v > 0 && u < ext && v < ext) });

  const jointsOf = (t: Tile, L: ReturnType<typeof decodeTile>) => { const m = new Map<string, Pt>(); for (const ft of L.connector?.features ?? []) if (ft.type === 1) m.set(ft.props.id, t.at(ft.geom[0] as [number, number], L.connector.extent)); return m; };
  const next = new Map<string, Promise<ReturnType<typeof decodeTile> | null>>();
  /** The line with its stretches in the tiles it runs on into, and where along its road that lies. */
  async function further(t: Tile, l: Pt[], q: Props, known: { p: Pt; at: number }[], tx: number, ty: number, z: number) {
    const side = (o: Tile): [number, number, number, number] => [...o.at([0, 0], 1), ...o.at([1, 1], 1)];
    const inside = clipLineRect(l, ...side(t)); if (inside.length !== 1) return null; let longest = l;                      // (a line that leaves its tile and comes back is left as it is)
    for (const front of [true, false]) {
      let base = inside[0], here = t, x = tx, y = ty; const anchors = [...known];
      for (let hop = 0; hop < 3; hop++) {
        const end = front ? base[0] : base[base.length - 1], [x0, z0, x1, z1] = side(here), near = (a: number, b: number) => Math.abs(a - b) < 0.5;
        const dx = near(end[0], x0) ? -1 : near(end[0], x1) ? 1 : 0, dy = near(end[1], z0) ? -1 : near(end[1], z1) ? 1 : 0; if (!dx && !dy) break;
        x += dx; y += dy; here = tile(z, x, y); const k = `${x}/${y}`, at = here;
        if (!next.has(k)) next.set(k, read('transportation', z, x, y).then((b) => (b ? decodeTile(b, ['segment', 'connector']) : null)));
        const L = await next.get(k), ft = L?.segment?.features.find((o) => o.props.id === q.id); if (!L || !ft) break;
        const joints = jointsOf(at, L); for (const c of json<{ connector_id: string; at: number }[]>(q.connectors, [])) { const p = joints.get(c.connector_id); if (p) anchors.push({ p, at: c.at }); }
        const touches = (m: Pt[]) => { const p = front ? m[m.length - 1] : m[0]; return Math.hypot(p[0] - end[0], p[1] - end[1]) < 2; };
        const m = (ft.geom as [number, number][][]).flatMap((g) => clipLineRect(g.map((p) => at.at(p, L.segment.extent)), ...side(at))).find(touches); if (!m) break;
        base = front ? [...m, ...base.slice(1)] : [...base, ...m.slice(1)];
        const span = spanOf(base, anchors); if (span) return { line: base, span };
      }
      longest = base.length > longest.length ? base : longest;
    }
    // one known point and no second for miles: the road is at least as long as what was followed, and as a line through a city some 12 km
    if (known.length !== 1) return null;
    const len = (p: Pt[]) => p.reduce((s, q2, i) => s + (i ? Math.hypot(q2[0] - p[i - 1][0], q2[1] - p[i - 1][1]) : 0), 0), per = 1 / Math.max(12000, len(longest)), k = known[0];
    let s = 0, d = 0, best = Infinity; for (let i = 0; i < l.length; i++) { if (i) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); const gap = Math.hypot(l[i][0] - k.p[0], l[i][1] - k.p[1]); if (gap < best) { best = gap; d = s; } }
    return { line: l, span: [Math.max(0, k.at - d * per), Math.min(1, k.at + (s - d) * per)] as [number, number] };
  }

  const themes: Record<string, { z: number; layers: string[]; need: boolean; take: (t: Tile, layers: ReturnType<typeof decodeTile>, x: number, y: number, z: number) => void | Promise<void> }> = {
    buildings: { z: 14, need: true, layers: ['building', 'building_part'], take(t, L, tx, ty, z) {
      if (walk) for (const l of [L.building, L.building_part]) if (l) l.features = l.features.filter((ft) => {
        if (ft.type !== 3) return true; const o = t.at([0, 0], l.extent), e = t.at([l.extent, l.extent], l.extent), id = l === L.building_part ? ft.props.building_id : ft.props.id; let stays = false;
        const all = ft.geom as [number, number][][][]; for (const g of all) { const rings = g.map((r) => r.map((p) => t.at(p, l.extent)));
          if (amend(ft.props, id, rings, walk, (r: Pt[]) => { g[0] = r.map(([x, zz]) => [((x - o[0]) / (e[0] - o[0])) * l.extent, ((zz - o[1]) / (e[1] - o[1])) * l.extent]); })) stays = true; else bared.push(rings); }
        return stays;
      });
      const a = t.at([0, 0], 1), b = t.at([1, 1], 1), outside = L.building ? fringe.tile(a[0], a[1], Math.min(b[0] - a[0], b[1] - a[1])) : null, off = t.box[0] >= t.box[2] || t.box[1] >= t.box[3]; houses.tile(a[0], a[1], b[0], b[1]);
      for (const l of [L.building, L.building_part]) for (const ft of l?.features ?? []) if (ft.type === 3 && !ft.props.is_underground) for (const g of ft.geom as [number, number][][][]) houses.take(g.map((r) => r.map((p) => t.at(p, l.extent))), ft.props, l === L.building_part);
      if (off) return;                                                                                                   // (a tile beside the square: only for what stands round about)
      for (const ft of L.building?.features ?? []) {
        if (ft.type !== 3 || ft.props.is_underground) continue;
        for (const g of ft.geom as [number, number][][][]) { const rings = g.map((r) => r.map((p) => t.at(p, L.building.extent))); far.building(rings); if (outside && !clipPolygonRect(rings, ...t.box)) outside(rings, num(ft.props.height) ?? (num(ft.props.num_floors) ?? 0) * 3.2); }
        poly(t, ft, L.building.extent, 'building', '');
      }
      for (const ft of L.building_part?.features ?? []) if (ft.type === 3 && !ft.props.is_underground && ft.props.building_id) poly(t, ft, L.building_part.extent, 'part', '');
    } },
    transportation: { z: 14, need: true, layers: ['segment', 'connector'], async take(t, L, tx, ty, z) {
      const joints = jointsOf(t, L);
      for (const ft of L.segment?.features ?? []) {
        const q = ft.props, road = q.subtype === 'road', cls = road ? ROAD[q.class] : q.subtype === 'rail' ? RAIL[q.class] : null; if (ft.type !== 2 || !cls) continue;
        const flags = json<Flag[]>(road ? q.road_flags : q.rail_flags, []), levels = json<Flag[]>(q.level_rules, []), one = road ? oneway(q.access_restrictions) : 0, priv = json<any[]>(q.access_restrictions, []).some((r) => r?.access_type === 'denied' && !r.when);
        const sp = json<any[]>(q.speed_limits, []).find((r) => r?.max_speed)?.max_speed, speed = sp ? sp.value * (sp.unit === 'mph' ? 1.609 : 1) : null;
        for (const g of ft.geom as [number, number][][]) {
          let { l, whole } = line(t, g, L.segment.extent);
          let span: [number, number] | null = whole ? [0, 1] : null;
          if (!whole && [...flags, ...levels].some((v) => v.between)) {
            const known = json<{ connector_id: string; at: number }[]>(q.connectors, []).flatMap((c) => { const p = joints.get(c.connector_id); return p ? [{ p, at: c.at }] : []; });
            span = spanOf(l, known);
            // a railway can run for miles without a junction: the next tile along it has the points that tell where on it this stretch lies
            if (!span && !road && clipLineRect(l, ...t.box).length) { const on = await further(t, l, q, known, tx, ty, z).catch(() => null); if (on) { l = on.line; span = on.span; } }
          }
          for (const p of pieces(l, span, flags, levels)) {
            const brunnel = p.bridge ? 'bridge' : p.tunnel ? 'tunnel' : '';
            if (road && !brunnel && !p.layer && !priv) fringe.road(round(p.points), cls[0]);
            if (!p.tunnel) far.road(p.points, road ? ({ motorway: 14, trunk: 12, primary: 11, secondary: 10, tertiary: 8, minor: 7, service: 4, path: 2 } as Record<string, number>)[cls[0]] ?? 3 : 6);
            if (!p.tunnel) { if (road) plan.road(p.points, cls[0], q.subclass, q['@name']); else plan.rail(p.points); }
            for (const part of clipLineRect(p.points, ...t.box)) {
              const points = round(part); if (p.bridge) decks.push({ points, width: 10 });
              (road ? raw.roads : raw.rails).push({ points, class: cls[0], subclass: cls[1], brunnel, layer: p.layer, oneway: one, service: q.subclass ?? '', surface: json<any[]>(q.road_surface, [])[0]?.value ?? '' });
              if (road && !p.tunnel) osm.ways.push({ id: q.id, points, highway: q.class, ...(q.subclass === 'crosswalk' ? { crosswalk: 'marked' } : {}), name: q['@name'] ?? null, lanes: null, lanesForward: null, lanesBackward: null, maxspeed: speed, oneway: one, sidewalk: null, turnLanes: null, layer: p.layer, bridge: p.bridge, steps: q.class === 'steps' });
            }
          }
        }
      }
    } },
    base: { z: 13, need: true, layers: ['land', 'land_use', 'water', 'infrastructure'], take(t, L) {
      // a tile outside the square: only where its water is, and the green beyond
      const inside = t.box[0] < t.box[2] && t.box[1] < t.box[3];
      for (const n of ['land_use', 'land']) for (const ft of L[n]?.features ?? []) {
        const q = ft.props;
        if (ft.type === 3 && LAND[q.class]) for (const g of ft.geom as [number, number][][][]) { const rings = g.map((r) => r.map((p) => t.at(p, L[n].extent))); far.land(rings, LAND[q.class]); plan.land(rings, LAND[q.class]); }
        else if (ft.type === 1 && q.class === 'tree') for (const p of ft.geom) { const [x, z] = t.at(p, L[n].extent); far.tree(x, z, species(json<Props>(q.source_tags, {})), num(q.height) ?? 0); }
        else if (ft.type === 2 && q.class === 'tree_row') for (const g of ft.geom) for (const [x, z] of along(line(t, g, L[n].extent).l, 8)) far.tree(x, z, species(json<Props>(q.source_tags, {})), 0);
        if (!inside) continue;
        if (ft.type === 3) { if (LAND[q.class] && !(q.class === 'pedestrian' && json<Props>(q.source_tags, {}).area === 'no')) poly(t, ft, L[n].extent, 'land', q.class); continue; }
        if (ft.type === 1 && q.class === 'tree') for (const p of ft.geom) { const [x, z] = t.at(p, L[n].extent); if (t.own(x, z)) { const tags = json<Props>(q.source_tags, {}); raw.trees.push([r2(x), r2(z), species(tags), num(tags.height) ?? num(q.height) ?? 0]); } }
        if (ft.type === 2 && q.class === 'tree_row') for (const g of ft.geom) for (const part of clipLineRect(line(t, g, L[n].extent).l, ...t.box)) raw.trees.push(...along(part, 8).map(([x, z]) => [r2(x), r2(z), species(json<Props>(q.source_tags, {})), 0]));
      }
      for (const ft of L.water?.features ?? []) {
        const q = ft.props; if (dry(q)) continue;
        if (ft.type === 3) { for (const g of ft.geom as [number, number][][][]) { const rings = g.map((r) => r.map((p) => t.at(p, L.water.extent))); far.water(rings); plan.water(rings); } about(t, ft, L.water.extent, wide); }
        if (!inside) continue;
        if (ft.type === 3) poly(t, ft, L.water.extent, 'water', q.class);
        else if (ft.type === 2 && ['river', 'canal', 'stream', 'ditch', 'drain'].includes(q.class)) { const tags = json<Props>(q.source_tags, {}); for (const g of ft.geom) for (const part of clipLineRect(line(t, g, L.water.extent).l, ...t.box)) raw.waterways.push({ points: round(part), class: q.class, brunnel: tags.tunnel && tags.tunnel !== 'no' ? 'tunnel' : '' }); }
      }
      if (!inside) return;
      for (const ft of L.infrastructure?.features ?? []) {
        const q = ft.props, ext = L.infrastructure.extent, tags = () => json<Props>(q.source_tags, {});
        if (ft.type === 1) for (const p of ft.geom) { const [x, z] = t.at(p, ext); if (t.own(x, z)) point(q, r2(x), r2(z), tags()); }
        else if (ft.type === 3 && SHORE.has(q.class)) { poly(t, ft, ext, 'land', 'plaza'); about(t, ft, ext, mainland); for (const g of ft.geom as [number, number][][][]) plan.pier(g.map((r) => r.map((p) => t.at(p, ext)))); }
        else if (ft.type === 2 && MOLE.has(q.class)) for (const g of ft.geom) for (const part of clipLineRect(line(t, g, ext).l, ...t.box).filter((l) => l.length > 1)) raw.areas.push({ rings: [ribbon(part, num(tags().width) ?? (q.class === 'pier' ? 2.4 : 5))], class: 'pier', subclass: q.class, layer: 'transportation', ...(tags().floating === 'yes' ? { floating: true } : {}) });      // a landing stage or a mole drawn as a line
        else if (ft.type === 3 && q.class === 'parking') { const g = tags(); if ((!g.parking || g.parking === 'surface') && !g.building && g.covered !== 'yes') for (const r of ft.geom as [number, number][][][]) { const points = round(r[0].map((p) => t.at(p, ext))), key = 'parking/' + q.id; if (!seen.has(key) && points.some(([x, z]) => Math.abs(x) < half && Math.abs(z) < half)) { seen.add(key); osm.sites.push({ id: q.id, kind: 'parking', points, height: null }); } } }
        else if (ft.type === 2 && (q.class === 'hedge' || q.class === 'power_line')) for (const g of ft.geom) { const l = round(line(t, g, ext).l); if (q.class === 'hedge') for (const part of clipLineRect(l, ...t.box)) osm.sites.push({ id: q.id, kind: 'hedge', points: round(part), height: num(q.height) }); else osm.powerLines.push({ id: q.id, points: l, voltage: null, cables: null }); }
      }
    } },
    places: { z: 14, need: false, layers: ['place'], take(t, L) {
      for (const ft of L.place?.features ?? []) {
        const q = ft.props, c = json<any[]>(q.addresses, [])[0]?.country; if (typeof c === 'string') countries[c] = (countries[c] ?? 0) + 1;
        const k = PLACE[q.basic_category]; if (!k || ft.type !== 1 || (num(q.confidence) ?? 0) < 0.6 || (q.operating_status && q.operating_status !== 'open')) continue;
        const [x, z] = t.at(ft.geom[0], L.place.extent); if (t.own(x, z)) raw.pois.push({ x: r2(x), z: r2(z), class: k[0], subclass: k[1], name: shopName(q['@name']), rank: Math.round((1 - q.confidence) * 100) });
      }
    } },
  };
  const dry = (q: Props) => q.is_intermittent || q.class === 'swimming_pool' || (num(q.level) ?? 0) < 0;
  function point(q: Props, x: number, z: number, tags: Props) {
    const key = `${q.class}/${q.id}`; if (seen.has(key)) return; seen.add(key);
    const node = (kind: string, more: Props = {}) => osm.nodes.push({ id: q.id, kind, x, z, name: q['@name'] ?? null, ...more });
    if (q.class === 'traffic_signals') node('signal'); else if (q.class === 'stop') node('stop'); else if (q.class === 'bus_station') node('bus_station');
    else if (q.class === 'crossing') node('crossing', { ...(tags.crossing === 'unmarked' || tags.crossing === 'no' || tags['crossing:markings'] === 'no' ? { unmarked: true } : {}), signals: tags.crossing === 'traffic_signals' || tags['crossing:signals'] === 'yes' });
    else if (q.class === 'bus_stop') node('bus_stop', tags.shelter ? { shelter: tags.shelter === 'yes' } : {}); else if (q.class === 'parking_entrance') node('parking_entrance');
    else if (q.class === 'subway_station' || q.class === 'railway_station') { node('station'); raw.pois.push({ x, z, class: 'railway', subclass: q.class === 'subway_station' ? 'subway' : 'station', name: shopName(q['@name']), rank: 1 }); }
    else if (q.class === 'post_box') raw.pois.push({ x, z, class: 'post_box', subclass: '', name: '', rank: 99 });
    else if (q.class === 'power_tower') osm.towers.push({ id: q.id, kind: 'pylon', x, z, height: num(q.height) }); else if (q.class === 'communication_tower' || q.class === 'mobile_phone_tower') osm.towers.push({ id: q.id, kind: q.class === 'communication_tower' ? 'tower' : 'mast', use: 'communication', x, z, height: num(q.height), name: null });
  }

  log('Reading the streets');
  const [surveyed, hung] = await Promise.all([
    survey(f, size, reach).catch(() => null),
    read === direct ? hungAbout(lat, lon, size).catch((e) => { console.warn('[street] bridges', e); return null; }) : null,
    // the buildings round about, where they lie in other tiles than the square's own: the town can do without them
    near ? null : (async () => {
      const at = (r: number) => [lonToTx(lon - r / f.mLon, 14), lonToTx(lon + r / f.mLon, 14), latToTy(lat + r / f.mLat, 14), latToTy(lat - r / f.mLat, 14)].map(Math.floor), [x0, x1, y0, y1] = at(houses.far), own = at(half), jobs: Promise<void>[] = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (x < own[0] || x > own[1] || y < own[2] || y > own[3]) jobs.push(read('buildings', 14, x, y).then((b) => { if (b) void themes.buildings.take(tile(14, x, y), decodeTile(b, themes.buildings.layers), x, y, 14); }).catch((e) => console.warn('[street] round about', e)));
      await Promise.race([Promise.all(jobs), new Promise((ok) => setTimeout(ok, 4000))]);
    })(),
    ...Object.entries(themes).map(async ([theme, d]) => {
      // (the land's own tiles are read as far as the water and the green beyond reach: at most a few more, and one that fails only leaves that side bare)
      const wideTo = theme === 'base' ? Math.max(half + reach, far.extent) : half, la0 = lat - wideTo / f.mLat, la1 = lat + wideTo / f.mLat, lo0 = lon - wideTo / f.mLon, lo1 = lon + wideTo / f.mLon, jobs: Promise<void>[] = [];
      for (let x = Math.floor(lonToTx(lo0, d.z)); x <= Math.floor(lonToTx(lo1, d.z)); x++) for (let y = Math.floor(latToTy(la1, d.z)); y <= Math.floor(latToTy(la0, d.z)); y++) {
        const t = tile(d.z, x, y), own = t.box[0] < t.box[2] && t.box[1] < t.box[3]; if (!own && theme !== 'base') continue;
        const job = read(theme, d.z, x, y).then((b) => { return b ? d.take(t, decodeTile(b, d.layers), x, y, d.z) : undefined; });
        jobs.push(own ? job : job.catch((e) => { console.warn('[street] beyond', e); }));
      }
      try { await Promise.all(jobs); } catch (e) { if (d.need) throw e; console.warn('[street]', theme, e); }
    }),
  ]);

  // ---------------------------------------------------------------- the joined polygons
  const parts = new Map<string, any[]>(), wholes: any[] = [];
  const fix = (rings: Pt[][]) => rings.map((ring, i) => { const r = round(ring); if (ringArea(r) > 0 !== (i === 0)) r.reverse(); return r; });
  for (const { q, kind, parts: ps } of joined.values()) for (const rings of ps.length > 1 ? mergePieces(ps) : ps) {
    if (polygonArea(rings) < 2) continue;
    if (hung && (kind === 'part' ? hung.towers.has(q.building_id) : hung.towers.has(String(q.id)))) continue;   // the tower of a bridge, which comes with its cables
    if (kind === 'water') raw.water.push({ rings: rings.map(round), class: q.subtype === 'ocean' ? 'ocean' : q.class ?? 'water', brunnel: '' });
    else if (kind === 'land') raw.areas.push({ rings: rings.map(round), class: SHORE.has(q.class) ? 'pier' : LAND[q.class] ?? 'plaza', subclass: q.class ?? '', layer: SHORE.has(q.class) ? 'transportation' : 'land', ...(SHORE.has(q.class) && json<Props>(q.source_tags, {}).floating === 'yes' ? { floating: true } : {}) });
    else {
      const floors = num(q.num_floors), hgt = num(q.height), b: any = { rings: fix(rings), height: hgt && hgt > 1.5 && hgt < 1000 ? hgt : null, minHeight: num(q.min_height) ?? 0, record: record(q, floors) }; if (q.id) b.seed = seedOf(String(q.id));
      if (kind === 'part') { const l = parts.get(q.building_id) ?? []; l.push(b); parts.set(q.building_id, l); } else { b.id = q.id; b.has = q.has_parts === true || q.has_parts === 'true'; wholes.push(b); }
    }
  }
  for (const w of wholes) {
    const own = w.has ? parts.get(w.id) : null, area = polygonArea(w.rings);
    // a building drawn in its parts is built from them; its own outline stays, no higher than the lowest part, where they leave much of it bare
    if (own?.length) {
      const base = own.filter((p) => !p.minHeight), cover = base.reduce((s, p) => s + polygonArea(p.rings), 0) / area, tops = own.map((p) => p.height).filter(Boolean) as number[];
      for (const p of own) { p.record = { ...w.record, ...p.record, kind: w.record?.kind === 'church' ? 'hall' : w.record?.kind ?? undefined, style: { ...w.record?.style, ...p.record?.style } }; if (p.height == null && w.height) p.height = w.height; if (p.height != null && p.height <= p.minHeight + 1) continue; raw.buildings.push(p); }
      if (cover > 0.7) continue; if (tops.length) w.height = Math.min(w.height ?? Infinity, ...tops);
    }
    raw.buildings.push(w);
  }
  for (const b of raw.buildings) { delete b.id; delete b.has; if (b.minHeight < 0) b.minHeight = 0; }
  // a tree the map stands inside a building (its crown over a roof, a point a metre out) would grow through it
  const boxed = raw.buildings.map((b) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of b.rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { b, x0, x1, z0, z1 }; });
  raw.trees = raw.trees.filter(([x, z]) => !boxed.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && pointInPolygon(x, z, q.b.rings)));

  if (walk) raw.trees = raw.trees.filter(([x, z]) => !inTheWay(x - walk[0], z - walk[1]));

  const ground = surveyed && settle(surveyed, size, { water: [...wide, ...raw.waterways.filter((w) => w.brunnel !== 'tunnel' && w.class === 'river').map((w) => [ribbon(w.points, 8)])], roofs: [...raw.buildings.filter((b) => !b.minHeight).map((b) => b.rings), ...bared.map((r) => clipPolygonRect(r, -half, -half, half, half)).filter(Boolean)], bridges: decks });
  const outside = outsideMask(half, reach, wide, mainland);
  const edge = fringe.finish(), nearby = houses.finish(), beyond = far.finish(), country = Object.entries(countries).sort((a, b) => b[1] - a[1])[0]?.[0] ?? (await countryAt(lat, lon, read).catch(() => null)), region: Region = regionOf(country);
  if (!raw.buildings.length && !raw.roads.length && !raw.water.length && !raw.areas.length && !raw.rails.length) return null;
  const credits = [{ text: 'Overture Maps Foundation · © OpenStreetMap contributors', link: 'https://www.openstreetmap.org/copyright' }]; if (ground) credits.push({ text: ground.source, link: ground.link });
  credits.push(MODELS);
  const town = { format: 'hakoniwa-raw-v1', name: name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`, center: [lat, lon], size, credits, ...raw, ...(edge ? { fringe: edge } : {}), ...(nearby ? { around: { buildings: nearby } } : {}), ...(outside ? { outside } : {}), ...(beyond ? { far: beyond } : {}), ...(hung ? { hung: hung.mesh } : {}), plan: plan.finish(), terrain: ground, osm, country, region };
  Object.defineProperty(town, 'osmReady', { enumerable: false, value: Promise.resolve(osm) });   // nothing is still to come, as it is from the Overpass API
  return town;
}

export type Town = NonNullable<Awaited<ReturnType<typeof fetchTown>>>;

/** A building's own facts, as mapped-buildings.js would have read them from OpenStreetMap. */
function record(q: Props, floors: number | null) {
  const style: Props = {}, out: Props = { id: q.id }, kind = KIND[q.class]; if (kind) out.kind = kind;
  if (floors && floors > 0 && floors <= 200) out.levels = Math.round(floors);
  if (ROOF[q.roof_shape]) style.roofShape = ROOF[q.roof_shape]; if (/^#[0-9a-f]{6}$/i.test(q.facade_color ?? '')) style.wall = q.facade_color; if (/^#[0-9a-f]{6}$/i.test(q.roof_color ?? '')) style.roof = q.roof_color;
  if (Object.keys(style).length) out.style = style; if (FABRIC.has(q.facade_material)) out.fabric = q.facade_material;
  return Object.keys(out).length > 1 ? out : undefined;
}
/** A number of a building's own, so that it is given the same floors, windows and colours in whichever square it is built. */
const seedOf = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0 || 1; };
/** Points every so many metres along a line. */
function along(l: Pt[], step: number): Pt[] {
  const out: Pt[] = []; let left = 0;
  for (let i = 1; i < l.length; i++) { const dx = l[i][0] - l[i - 1][0], dz = l[i][1] - l[i - 1][1], L = Math.hypot(dx, dz) || 1; let d = left; for (; d < L; d += step) out.push([l[i - 1][0] + (dx * d) / L, l[i - 1][1] + (dz * d) / L]); left = d - L; }
  return out;
}
/** A line as a strip of the given width. */
function ribbon(l: Pt[], width: number): Pt[] {
  const side = (s: number) => l.map((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [r2(p[0] - ((b[1] - a[1]) / L) * s), r2(p[1] + ((b[0] - a[0]) / L) * s)] as Pt; });
  return [...side(width / 2), ...side(-width / 2).reverse()];
}
/** The country a point lies in, from Overture's boundaries, where no place about it says. */
async function countryAt(lat: number, lon: number, read: Read): Promise<string | null> {
  const z = 6, tx = lonToTx(lon, z), ty = latToTy(lat, z), b = await read('divisions', z, Math.floor(tx), Math.floor(ty)); if (!b) return null;
  const l = decodeTile(b, ['division_area']).division_area, u = (tx % 1) * (l?.extent ?? 1), v = (ty % 1) * (l?.extent ?? 1);
  for (const ft of l?.features ?? []) if (ft.type === 3 && ft.props.subtype === 'country' && ft.props.country && ft.geom.some((g: Pt[][]) => pointInPolygon(u, v, g))) return ft.props.country;
  return null;
}

