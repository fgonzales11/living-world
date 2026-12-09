"""The sea from OpenStreetMap's coastline alone -> ocean.pkl, polygons in local metres cut into pieces a few km across.

  coast.py <coast.pkl from osm_extract.py> <ocean.pkl>

OpenStreetMap draws the coast as lines (natural=coastline), each with the land on its left hand. The lines and the
frame's edge cut the frame into faces. A face is sea when more of the coast around it has it on the right than on
the left, counted in metres of coast. A gap in the coastline joins a face of land to one of sea; the count is printed
so that a face with votes on both sides is seen, and ocean.png shows the answer at 100 m a pixel.
A coastline that simply stops inside the frame, as it does where the extract ends at a border, is carried straight on
to the nearest edge of the frame, so that the sea beside it still has a shore.

The bake cuts the sea out of every tile, so it is stored in pieces: a tile meets one or two small polygons, not the
whole Gulf."""
import sys, pickle, collections, numpy as np, shapely
from shapely import STRtree
from shapely.geometry import box
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
src, out = sys.argv[1:3]
PADM, PIECE, OFF = 1500, 4000, 0.6
# coast.pkl is this bake's own file, written a step earlier by osm_extract.py; nothing from outside is unpickled
coast =[g for g in pickle.load(open(src, 'rb')) if g.length > 0]
F = box(X0 - PADM, N0 - PADM, X1 + PADM, N1 + PADM)
print(f'{len(coast)} coastline ways, {sum(g.length for g in coast) / 1000:.0f} km', flush=True)
ends = collections.Counter(tuple(np.round(p, 2)) for g in coast for p in (g.coords[0], g.coords[-1]))
inner = F.buffer(-1); carry = []
for p, k in ends.items():
    if k == 1 and inner.contains(shapely.Point(p)):
        q = F.boundary.interpolate(F.boundary.project(shapely.Point(p))); carry.append(shapely.LineString([p, (q.x, q.y)]))
        print(f'  the coastline stops at {p[0]:.0f}, {p[1]:.0f}, inside the frame: carried on {carry[-1].length:.0f} m to the edge', flush=True)

faces = np.array([p for p in shapely.get_parts(shapely.polygonize([shapely.union_all(coast + carry + [F.boundary])])) if p.representative_point().within(F)], dtype=object) if coast else np.array([F], dtype=object)
# one point a step to the left of every stretch of coast and one to the right: the first is on land, the second at sea
c = [shapely.get_coordinates(g) for g in coast]
a = np.concatenate([x[:-1] for x in c]) if c else np.zeros((0, 2)); b = np.concatenate([x[1:] for x in c]) if c else np.zeros((0, 2))
d = b - a; ln = np.hypot(d[:, 0], d[:, 1]); ok = ln > 2 * OFF; a, d, ln = a[ok], d[ok], ln[ok]
mid = a + d / 2; left = np.column_stack([-d[:, 1], d[:, 0]]) / ln[:, None] * OFF
pts = shapely.points(np.concatenate([mid + left, mid - left])); wt = np.concatenate([ln, ln]); side = np.concatenate([np.ones(len(ln), bool), np.zeros(len(ln), bool)])
land_m, sea_m = np.zeros(len(faces)), np.zeros(len(faces))
if len(pts):
    fi, pi = STRtree(pts).query(faces, predicate='contains')
    np.add.at(land_m, fi[side[pi]], wt[pi[side[pi]]]); np.add.at(sea_m, fi[~side[pi]], wt[pi[~side[pi]]])
sea = sea_m > land_m
area = shapely.area(faces); mixed = (np.minimum(land_m, sea_m) > 0.1 * np.maximum(land_m, sea_m)) & (area > 1e5)
print(f'{len(faces)} faces: {int(sea.sum())} sea ({area[sea].sum() / 1e6:.0f} km2), {int((~sea).sum())} land ({area[~sea].sum() / 1e6:.0f} km2), '
      f'{int(((land_m + sea_m) == 0).sum())} with no coast beside them (taken for land)', flush=True)
for k in np.where(mixed)[0]: print(f'  a face of {area[k] / 1e6:.1f} km2 has {land_m[k] / 1000:.1f} km of coast calling it land and {sea_m[k] / 1000:.1f} km calling it sea: look for a gap in the coastline', flush=True)

def cut(g, x0, n0, x1, n1, res):
    """Halve a polygon until each piece is plain or no wider than PIECE; the cuts fall on the tile grid."""
    if g.is_empty: return
    if max(x1 - x0, n1 - n0) <= PIECE or shapely.get_num_coordinates(g) < 48:
        res.extend(p for p in shapely.get_parts(g if g.is_valid else g.buffer(0)) if p.geom_type == 'Polygon' and p.area > 1); return
    if x1 - x0 >= n1 - n0: m = round((x0 + x1) / 2 / PIECE) * PIECE; halves = ((x0, n0, m, n1), (m, n0, x1, n1))
    else: m = round((n0 + n1) / 2 / PIECE) * PIECE; halves = ((x0, n0, x1, m), (x0, m, x1, n1))
    for h in halves: cut(shapely.clip_by_rect(g, *h), *h, res)
ocean = []
for g in faces[sea]:
    x0, n0, x1, n1 = g.bounds
    cut(g, math.floor(x0 / PIECE) * PIECE, math.floor(n0 / PIECE) * PIECE, math.ceil(x1 / PIECE) * PIECE, math.ceil(n1 / PIECE) * PIECE, ocean)
got = sum(p.area for p in ocean); want = float(area[sea].sum())
assert abs(got - want) < 1e-4 * max(want, 1) + 1e4, f'cutting the sea into pieces changed its area: {got} vs {want}'
pickle.dump(ocean, open(out, 'wb'), protocol=5)
print(f'{len(ocean)} pieces of sea, {got / 1e6:.0f} km2', flush=True)

# a picture to check by eye: sea dark, land light, north up
from rasterio.features import rasterize
from rasterio.transform import Affine
from PIL import Image
R = 100; w, h = int((X1 - X0) / R), int((N1 - N0) / R)
m = rasterize([(g, 1) for g in ocean], out_shape=(h, w), transform=Affine(R, 0, X0, 0, -R, N1), dtype='u1') if ocean else np.zeros((h, w), 'u1')
Image.fromarray(np.where(m > 0, 40, 215).astype('u1')).save(out.rsplit('.', 1)[0] + '.png')
