"""A great lake from its outline -> ocean.pkl, polygons in local metres cut into pieces a few km across, as coast.py writes the sea.

  lake.py <outline.parquet> <ocean.pkl>

OpenStreetMap draws the sea as coastline, which coast.py reads from the extract. A great lake is one relation of thousands
of ways on both sides of a border, and no state's extract holds it whole, so its water is in none of the bake's layers.
bake.json "lake": {"name", "outline"} names a Parquet file with the lake's polygon instead (column wkb, WGS 84;
data/load_lake_erie.sql makes one from Overture Maps). This step stands in for coast.py: the lake within the frame is
written where the sea would be, and bake.py, told by the same "lake", draws it as inland water at its own height."""
import sys, math, pickle, duckdb, shapely
from shapely.geometry import box
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
src, out = sys.argv[1:3]
PADM, PIECE = 1500, 4000
F = box(X0 - PADM, N0 - PADM, X1 + PADM, N1 + PADM)
rows = duckdb.connect().execute(f"select wkb from '{src}'").fetchall()
def cut(g, x0, n0, x1, n1, res):
    """Halve a polygon until each piece is plain or no wider than PIECE; the cuts fall on the tile grid (coast.py's own way)."""
    if g.is_empty: return
    if max(x1 - x0, n1 - n0) <= PIECE or shapely.get_num_coordinates(g) < 48:
        res.extend(p for p in shapely.get_parts(g if g.is_valid else g.buffer(0)) if p.geom_type == 'Polygon' and p.area > 1); return
    if x1 - x0 >= n1 - n0: m = round((x0 + x1) / 2 / PIECE) * PIECE; halves = ((x0, n0, m, n1), (m, n0, x1, n1))
    else: m = round((n0 + n1) / 2 / PIECE) * PIECE; halves = ((x0, n0, x1, m), (x0, m, x1, n1))
    for h in halves: cut(shapely.clip_by_rect(g, *h), *h, res)
pieces = []; want = 0.0
for (w,) in rows:
    g = shapely.from_wkb(bytes(w)); g = shapely.clip_by_rect(g, W - 0.05, S - 0.05, E + 0.05, N + 0.05)   # in degrees first: the lake is far wider than a chunk
    if g.is_empty: continue
    g = to_local(g); g = g if g.is_valid else g.buffer(0); g = g.intersection(F)
    if g.is_empty: continue
    want += g.area; x0, n0, x1, n1 = g.bounds
    cut(g, math.floor(x0 / PIECE) * PIECE, math.floor(n0 / PIECE) * PIECE, math.ceil(x1 / PIECE) * PIECE, math.ceil(n1 / PIECE) * PIECE, pieces)
got = sum(p.area for p in pieces)
assert abs(got - want) < 1e-4 * max(want, 1) + 1e4, f'cutting the lake into pieces changed its area: {got} vs {want}'
pickle.dump(pieces, open(out, 'wb'), protocol=5)
print(f'{len(pieces)} pieces of lake, {got / 1e6:.0f} km2 of the frame', flush=True)
