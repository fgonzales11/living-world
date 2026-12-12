"""Named areas from OpenStreetMap's own boundaries -> areas.geojson, in the form docs/NEW_CITY.md describes.

  areas.py <admin.pkl from osm_extract.py> <ocean.pkl from coast.py> <areas.geojson>

A region is many towns, and nobody has drawn its neighborhoods yet. Until someone does (cities/<id>/areas.geojson,
which the bake prefers), the cities, towns and census-designated places that OpenStreetMap holds stand in: they
label the map and mark where streets are lit and built up. Each is cut to the frame and to the land, so that a
city whose limits run out into the bay is labelled on its ground and not on the water.
bake.json "skipAreas" is a regular expression for names to leave out: boundaries that are on the map and that nobody
calls a place, such as British Columbia's "Electoral Area A"; "skipAdminLevels" leaves out whole levels of boundary."""
import sys, os, re, json, pickle, shapely
from shapely import STRtree
from shapely.geometry import box, mapping
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
src, sea, out = sys.argv[1:4]
# admin.pkl and ocean.pkl are this bake's own files, written by osm_extract.py and coast.py; nothing from outside is unpickled
A = pickle.load(open(src, 'rb')); ocean = pickle.load(open(sea, 'rb')); otree = STRtree(ocean)
F = box(X0, N0, X1, N1); best = {}
BAKE = json.load(open(os.path.join(CITY_DIR, 'bake.json'), encoding='utf8')); SKIP = BAKE.get('skipAreas')
if SKIP: A = [a for a in A if not re.search(SKIP, a[1])]
# bake.json "skipAdminLevels": levels of administrative boundary that are not places here, such as ["7"] in Ohio, whose
# townships cover every field of the state and would light every country road as a town's street
LEVELS = BAKE.get('skipAdminLevels')
if LEVELS: A = [a for a in A if not (a[2] == 'administrative' and a[3] in LEVELS)]
# a municipality before a census place of the same name, then the larger
for g, name, kind, level, place, pop in sorted(A, key=lambda a: (a[2] != 'administrative', -a[0].area)):
    if name in best: continue
    g = g.intersection(F)
    wet = [ocean[k] for k in otree.query(g, predicate='intersects')]
    if wet: g = g.difference(shapely.union_all(wet))
    g = g.simplify(20); g = g if g.is_valid else g.buffer(0)
    parts = [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 2e4]
    if sum(p.area for p in parts) < 5e5: continue
    best[name] = shapely.MultiPolygon(parts) if len(parts) > 1 else parts[0]
ll = lambda g: shapely.transform(g, lambda c: np.round(np.column_stack(inv(c[:, 0], c[:, 1])), 5))
feats = [{'type': 'Feature', 'properties': {'name': n}, 'geometry': mapping(ll(g))} for n, g in sorted(best.items(), key=lambda a: -a[1].area)]
json.dump({'type': 'FeatureCollection', 'features': feats}, open(out, 'w'), separators=(',', ':'))
print(f'{len(feats)} areas, {sum(g.area for g in best.values()) / 1e6:.0f} km2 of land:', ', '.join(f['properties']['name'] for f in feats[:12]), '...', flush=True)
