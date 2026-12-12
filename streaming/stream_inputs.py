"""Everything the Tampa recipe's bake reads, for one frame, streamed from Overture Maps in place of an OpenStreetMap
extract and a table of footprints.

  stream_inputs.py <G>        (CITY names the place; geo.py gives its frame)

Writes what osm_extract.py, coast.py and buildings.py would have written, in the same shapes:
  G/osm/layers.pkl      roads, rails, areas, water, waterways, piers, trees, street lamps, places, runways
  G/osm/admin.pkl       towns and neighbourhoods, for areas.py
  G/osm/ocean.pkl       the sea, cut into pieces of at most 4 km
  G/buildings/building.parquet and extents.json
  G/stream.json         how many rows, files and seconds each layer took

Overture's base theme keeps the OpenStreetMap tags each feature came from (source_tags), so land use, water and piers
are sorted by the very tables cities/tampa/bake/osm_extract.py uses, read from that file. Roads come from Overture's
transportation segments: a segment is cut where its bridge or tunnel begins and ends (road_flags), as OpenStreetMap
cuts its ways. Overture's own ocean polygons are the sea, so there is no coastline to close."""
import ast, json, math, os, pickle, sys, time
import numpy as np, shapely, shapely.ops
from shapely.geometry import box
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *   # tools/bake/geo.py, on PYTHONPATH: the frame of cities/<CITY>
import overture

G = sys.argv[1]
for d in ('osm', 'buildings'): os.makedirs(f'{G}/{d}', exist_ok=True)
PAD = 0.015
w, s, e, n = W - PAD, S - PAD, E + PAD, N + PAD
FRAME = box(*map(float, fwd(w, s)), *map(float, fwd(e, n)))

# the recipe's own tag tables, taken from its file so that the two cannot drift apart
_src = open(os.path.join(ROOT, 'cities/tampa/bake/osm_extract.py'), encoding='utf8').read()
_T = {t.id: ast.literal_eval(node.value) for node in ast.parse(_src).body if isinstance(node, ast.Assign) for t in node.targets
      if isinstance(t, ast.Name) and t.id in ('ROAD', 'AREA', 'POI')}
ROAD, AREA, POI = _T['ROAD'], _T['AREA'], _T['POI']
ROAD.update({'unknown': 5, 'bridleway': 8, 'sidewalk': 8, 'crosswalk': 8})

stats = {}
def query(t, cols, where='true', clip=False):
    """Rows of one Overture type inside the frame; geometry comes last, as WKB in longitude and latitude."""
    t0 = time.time(); c = overture.connect()
    geom = f'ST_AsWKB(ST_Intersection(geometry, ST_MakeEnvelope({w}, {s}, {e}, {n})))' if clip else 'ST_AsWKB(geometry)'
    sql, nf, nrg = overture.select(c, t, f'{cols}, {geom} as wkb', w, s, e, n, where)
    rows = c.execute(sql).fetchall() if sql else []
    stats[t if t not in stats else t + '+'] = dict(rows=len(rows), files=nf, row_groups=nrg, s=round(time.time() - t0, 2))
    return rows

def local(wkbs):
    g = shapely.from_wkb([bytes(b) for b in wkbs]) if len(wkbs) else np.array([], dtype=object)
    return shapely.transform(g, lambda c: np.column_stack(fwd(c[:, 0], c[:, 1]))) if len(g) else g

# the index is made once, before the layers are asked for together
if not all(os.path.exists(overture.index_path(t)) for t in overture.TYPES): overture.build_index()
T0 = time.time()
# The layers are independent: ask for them together. DuckDB releases the GIL while it reads.
jobs = {
    'seg': ('segment', "subtype, class, subclass, names.primary, road_flags, rail_flags, level_rules, speed_limits, routes"),
    'water': ('water', "subtype, class, names.primary, source_tags, is_salt, is_intermittent, ST_GeometryType(geometry)", "subtype != 'ocean'"),
    'ocean': ('water', "subtype", "subtype = 'ocean'", True),
    'land': ('land', "subtype, class, names.primary, source_tags"),
    'lu': ('land_use', "subtype, class, names.primary, source_tags"),
    'infra': ('infrastructure', "subtype, class, names.primary, source_tags"),
    'div': ('division', "subtype, class, names.primary, population", "subtype in ('locality', 'localadmin', 'borough', 'macrohood', 'neighborhood', 'microhood')"),
    'area': ('division_area', "subtype, class, names.primary", "subtype in ('locality', 'localadmin', 'borough', 'neighborhood') and class = 'land'", True),
}
with ThreadPoolExecutor(len(jobs) + 1) as ex:
    fut = {k: ex.submit(query, *v) for k, v in jobs.items()}
    # buildings go straight from Overture to building.parquet, in the columns cities/tampa/bake/buildings.py writes
    def buildings():
        t0 = time.time(); c = overture.connect()
        sql, nf, nrg = overture.select(c, 'building', """id, height, num_floors, min_height, roof_shape, subtype, class, has_parts,
            names.primary as name, sources[1].dataset as ds, ST_AsWKB(geometry) as wkb, 'overture' as tbl""", w, s, e, n,
            "not coalesce(is_underground, false) and ST_GeometryType(geometry) in ('POLYGON', 'MULTIPOLYGON')")
        c.execute(f"copy ({sql}) to '{G}/buildings/building.parquet.part' (format parquet)")
        k = c.execute(f"select count(*) from read_parquet('{G}/buildings/building.parquet.part')").fetchone()[0]
        os.replace(f'{G}/buildings/building.parquet.part', f'{G}/buildings/building.parquet')
        json.dump([[w, s, e, n]], open(f'{G}/buildings/extents.json', 'w'))
        stats['building'] = dict(rows=k, files=nf, row_groups=nrg, s=round(time.time() - t0, 2))
    fb = ex.submit(buildings)
    R = {k: f.result() for k, f in fut.items()}; fb.result()
log_q = round(time.time() - T0, 1)

L = {k: [] for k in ('road', 'rail', 'area', 'water', 'waterway', 'pier', 'tree', 'lamp', 'place', 'poi', 'runway', 'barrier', 'named_building', 'osm_building', 'part')}
def tags(m): return dict(m) if m else {}

# ---------------------------------------------------------------- roads and rails
def pieces(line, flags):
    """Cut a line where a flag begins or ends. flags: [(values, between or None)]. Yields (piece, set of flags on it)."""
    cuts = {0.0, 1.0}
    for vals, btw in flags:
        if btw: cuts.update(min(1.0, max(0.0, float(x))) for x in btw)
    cuts = sorted(cuts)
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-6: continue
        on = set()
        for vals, btw in flags:
            if not btw or (btw[0] <= a + 1e-9 and btw[1] >= b - 1e-9): on.update(vals or [])
        g = line if (a, b) == (0.0, 1.0) else shapely.ops.substring(line, a, b, normalized=True)
        if g.geom_type == 'LineString' and g.length > 0.5: yield g, on

def level_at(rules, a=0.5):
    for r in rules or []:
        btw = r.get('between')
        if not btw or btw[0] <= a <= btw[1]: return str(r.get('value') or 0)
    return '0'

seg = R['seg']; sg = local([r[-1] for r in seg])
RAIL = {'standard_gauge': 'rail', 'subway': 'subway', 'light_rail': 'light_rail', 'tram': 'tram', 'narrow_gauge': 'narrow_gauge', 'funicular': 'rail', 'monorail': 'light_rail'}
for (sub, cls, subcls, name, rflags, railflags, lv, speed, routes, _), g in zip(seg, sg):
    if g is None or g.is_empty: continue
    for line in (shapely.get_parts(g) if g.geom_type == 'MultiLineString' else [g]):
        if line.geom_type != 'LineString': continue
        if sub == 'road' and cls in ROAD:
            link = subcls == 'link'; hw = cls + ('_link' if link and cls in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary') else '')
            ref = next((r.get('ref') for r in routes or [] if r.get('ref')), '') or ''
            ms = next((f"{x['max_speed']['value']} {x['max_speed'].get('unit') or ''}".strip() for x in speed or [] if x.get('max_speed')), '')
            svc = {'parking_aisle': 'parking_aisle', 'driveway': 'driveway', 'alley': 'alley'}.get(subcls or '', '')
            sw = 'separate' if subcls == 'sidewalk' else ''
            for p, on in pieces(line, [(f.get('values'), f.get('between')) for f in rflags or []]):
                L['road'].append((p, ROAD[cls], link, 'is_bridge' in on, 'is_tunnel' in on, level_at(lv), name or '', '', '', svc, ref, sw, hw, ms, ''))
        elif sub == 'rail' and cls in RAIL:
            for p, on in pieces(line, [(f.get('values'), f.get('between')) for f in railflags or []]):
                L['rail'].append((p, RAIL[cls], 'is_bridge' in on, 'is_tunnel' in on, level_at(lv), name or '', '', ''))

# ---------------------------------------------------------------- land, water, piers, trees, lamps, runways
def area_class(t):
    for (k, v), c in AREA.items():
        if t.get(k) == v: return c
    return None
for rows in (R['lu'], R['land']):
    gs = local([r[-1] for r in rows])
    for (sub, cls, name, st, _), g in zip(rows, gs):
        t = tags(st)
        if g is None or g.is_empty: continue
        if g.geom_type == 'Point':
            if cls == 'tree': L['tree'].append((g.x, g.y, t.get('leaf_type', ''), t.get('height', '')))
            continue
        if g.geom_type not in ('Polygon', 'MultiPolygon'): continue
        c = area_class(t)
        if c is None and cls == 'pedestrian' and t.get('area') == 'yes': c = 'plaza'
        if c: L['area'].append((g if g.is_valid else g.buffer(0), c, name or '', t.get('sport', '')))

wr = R['water']; wg = local([r[-1] for r in wr])
for (sub, cls, name, st, salt, inter, gt, _), g in zip(wr, wg):
    t = tags(st)
    if g is None or g.is_empty or inter: continue
    if g.geom_type in ('LineString', 'MultiLineString'):
        ww = t.get('waterway') or ('river' if sub == 'river' else 'canal' if sub == 'canal' else 'stream' if sub == 'stream' else None)
        if ww in ('river', 'stream', 'canal'):
            for p in shapely.get_parts(g): L['waterway'].append((p, ww, name or '', t.get('tunnel') not in (None, 'no')))
        continue
    if g.geom_type not in ('Polygon', 'MultiPolygon'): continue
    if not g.is_valid: g = g.buffer(0)
    c = area_class(t)
    if c == 'pool': L['area'].append((g, c, name or '', '')); continue
    if t.get('natural') == 'water' or t.get('waterway') in ('riverbank', 'dock') or t.get('landuse') in ('reservoir', 'basin') or (not t and sub in ('lake', 'pond', 'reservoir', 'river', 'canal', 'water')):
        L['water'].append((g, t.get('water', ''), name or '', 'yes' if salt else t.get('salt', ''), t.get('tidal', '')))

ir = R['infra']; ig = local([r[-1] for r in ir])
for (sub, cls, name, st, _), g in zip(ir, ig):
    t = tags(st)
    if g is None or g.is_empty: continue
    if g.geom_type == 'Point':
        if cls == 'street_lamp' or t.get('highway') == 'street_lamp': L['lamp'].append((g.x, g.y))
        continue
    mm = t.get('man_made')
    if mm in ('pier', 'breakwater', 'quay', 'groyne') and g.geom_type in ('Polygon', 'MultiPolygon'):
        L['pier'].append((g if g.is_valid else g.buffer(0), mm, t.get('floating', '')))
    elif t.get('aeroway') in ('runway', 'taxiway') and g.geom_type == 'LineString':
        L['runway'].append((g, t['aeroway'], t.get('ref', ''), t.get('width', '')))
    elif sub == 'airport' and cls in ('runway', 'taxiway') and g.geom_type == 'LineString':
        L['runway'].append((g, cls, name or '', ''))

# ---------------------------------------------------------------- places and named areas
KIND = {'locality': 'town', 'localadmin': 'town', 'borough': 'suburb', 'macrohood': 'suburb', 'neighborhood': 'neighbourhood', 'microhood': 'quarter'}
dr = R['div']; dg = local([r[-1] for r in dr])
for (sub, cls, name, pop, _), g in zip(dr, dg):
    if g is None or g.is_empty or g.geom_type != 'Point' or not name: continue
    k = KIND[sub]
    if sub == 'locality': k = 'city' if (pop or 0) >= 100000 else 'town' if (pop or 0) >= 5000 else 'village'
    L['place'].append((g.x, g.y, k, name, str(pop or '')))
ADMIN = []
ar = R['area']; ag = local([r[-1] for r in ar])
LEVEL = {'locality': '8', 'localadmin': '7', 'borough': '9', 'neighborhood': '10'}
for (sub, cls, name, _), g in zip(ar, ag):
    if g is None or g.is_empty or not name or g.geom_type not in ('Polygon', 'MultiPolygon'): continue
    ADMIN.append((g if g.is_valid else g.buffer(0), name, 'administrative', LEVEL[sub], '', ''))

# ---------------------------------------------------------------- the sea, in pieces no wider than 4 km (as coast.py stores it)
PIECE = 4000
def cut(g, x0, n0, x1, n1, res):
    if g.is_empty: return
    if max(x1 - x0, n1 - n0) <= PIECE or shapely.get_num_coordinates(g) < 48:
        res.extend(p for p in shapely.get_parts(g if g.is_valid else g.buffer(0)) if p.geom_type == 'Polygon' and p.area > 1); return
    if x1 - x0 >= n1 - n0: m = round((x0 + x1) / 2 / PIECE) * PIECE; halves = ((x0, n0, m, n1), (m, n0, x1, n1))
    else: m = round((n0 + n1) / 2 / PIECE) * PIECE; halves = ((x0, n0, x1, m), (x0, m, x1, n1))
    for h in halves: cut(shapely.clip_by_rect(g, *h), *h, res)
ocean = []
og = [g for g in local([r[-1] for r in R['ocean']]) if g is not None and not g.is_empty]
if og:
    sea = shapely.union_all([g if g.is_valid else g.buffer(0) for g in og]).intersection(FRAME)
    for p in shapely.get_parts(sea):
        if p.geom_type != 'Polygon': continue
        x0, n0, x1, n1 = p.bounds
        cut(p, math.floor(x0 / PIECE) * PIECE, math.floor(n0 / PIECE) * PIECE, math.ceil(x1 / PIECE) * PIECE, math.ceil(n1 / PIECE) * PIECE, ocean)

pickle.dump(L, open(f'{G}/osm/layers.pkl', 'wb'), protocol=5)
pickle.dump(ADMIN, open(f'{G}/osm/admin.pkl', 'wb'), protocol=5)
pickle.dump(ocean, open(f'{G}/osm/ocean.pkl', 'wb'), protocol=5)
out = dict(release=overture.RELEASE, frame=[W, S, E, N], query_s=log_q, total_s=round(time.time() - T0, 1), layers=stats,
           counts={k: len(v) for k, v in L.items()}, admin=len(ADMIN), sea_pieces=len(ocean), sea_km2=round(sum(p.area for p in ocean) / 1e6, 1))
json.dump(out, open(f'{G}/stream.json', 'w'), indent=1)
print(json.dumps(out), flush=True)
