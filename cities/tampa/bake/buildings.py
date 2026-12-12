"""Building footprints for the city, from tables in a DuckDB database -> building.parquet in the columns the bake reads.

  buildings.py <database> <table[,table...]> <out folder>

Each table is a clip of Overture Maps buildings (data/load_building_footprints.sql makes one per region):
id, height, primary_name, primary_source, geometry in WGS 84. The database is opened read-only and is not changed.
The result is checked against the frame in geo.py, as tools/bake/fetch_overture.py checks its own clip: buildings that
fall outside the tile grid are drawn nowhere, and the bake would still "succeed".
Beside the footprints goes extents.json: the box each table covers, west south east north. The bake reads it when
bake.json asks for OpenStreetMap's buildings outside those boxes."""
import sys, os, json, duckdb
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import S, W, N, E
db, tables, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
for table in tables:
    if not table.replace('_', '').isalnum(): raise SystemExit(f'not a table name: {table}')
if not os.path.exists(db): raise SystemExit(f'{db} is missing: it holds the building footprints (see data/load_building_footprints.sql)')
os.makedirs(out, exist_ok=True)
c = duckdb.connect(db, read_only=True)
c.execute('install spatial; load spatial')
# the frame, a little wider: a building that crosses the edge keeps its whole shape
bb = f'ST_XMin(geometry) < {E + 0.01} and ST_XMax(geometry) > {W - 0.01} and ST_YMin(geometry) < {N + 0.01} and ST_YMax(geometry) > {S - 0.01}'
def clip(table):
    have = {r[0] for r in c.execute(f"select column_name from (describe {table})").fetchall()}
    col = lambda name, alt='null': name if name in have else alt
    return f"""select id, height, {col('num_floors')} as num_floors, {col('min_height')} as min_height, {col('roof_shape')} as roof_shape,
    {col('subtype')} as subtype, {col('class')} as class, {col('has_parts')} as has_parts, {col('primary_name', col('name'))} as name,
    {col('primary_source', col('ds'))} as ds, ST_AsWKB(geometry) as wkb, '{table}' as tbl
  from {table} where geometry is not null and ST_GeometryType(geometry) in ('POLYGON', 'MULTIPOLYGON') and {bb}"""
c.execute(f"copy ({' union all '.join(clip(t) for t in tables)}) to '{out}/building.parquet.part' (format parquet)")
total = {t: c.execute(f'select count(*) from {t}').fetchone()[0] for t in tables}
extents = [[round(v, 5) for v in c.execute(f'select min(ST_XMin(geometry)), min(ST_YMin(geometry)), max(ST_XMax(geometry)), max(ST_YMax(geometry)) from {t}').fetchone()] for t in tables]
c.close()

c = duckdb.connect(); c.execute('load spatial')
for t in tables:
    k = c.execute(f"select count(*) from read_parquet('{out}/building.parquet.part') where tbl = '{t}'").fetchone()[0]
    assert k > 300, f'only {k} buildings from {t} fall in the frame {W}..{E} / {S}..{N}: is this the table for this city?'
n, lo, hi, slo, shi, nh, nn = c.execute(f"""select count(*), min(ST_XMin(g)), max(ST_XMax(g)), min(ST_YMin(g)), max(ST_YMax(g)), count(height), count(name)
  from (select ST_GeomFromWKB(wkb) g, height, name from read_parquet('{out}/building.parquet.part'))""").fetchone()
print(f'{", ".join(tables)}: {sum(total.values())} footprints, {n} in the frame ({nh} with a height, {nn} with a name)', flush=True)
print(f'extent lon {lo:.4f}..{hi:.4f} lat {slo:.4f}..{shi:.4f}; frame {W}..{E} {S}..{N}', flush=True)
assert lo >= W - 0.03 and hi <= E + 0.03 and slo >= S - 0.03 and shi <= N + 0.03, 'the clip is not inside the bake frame'
for src, k in c.execute(f"select ds, count(*) from read_parquet('{out}/building.parquet.part') group by 1 order by 2 desc").fetchall(): print(f'  {k:>9} {src}', flush=True)
json.dump(extents, open(f'{out}/extents.json', 'w'))
os.replace(f'{out}/building.parquet.part', f'{out}/building.parquet')
