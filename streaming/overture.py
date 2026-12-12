"""Overture Maps, read in place: which files and row groups hold a box, and a DuckDB query over only those.

  overture.py index [release]       writes streaming/index/<release>/<type>.json for the United States (about 20 s, 1 MB)

Overture publishes each theme as GeoParquet on S3 (s3://overturemaps-us-west-2, open, CORS allowed): buildings alone are
512 files of about 500 MB. A query that names all of them first reads every file's footer, which takes 9 s or more. Each
row group's footer records the box its features cover, so the index keeps those boxes for the row groups in the United
States (11,000 of 80,000 for buildings, in 56 files). A query then opens the one or few files that hold the box and,
through the same statistics, reads only the row groups inside it: about 1.5 s cold for a city's buildings.
The same index serves DuckDB-WASM in a browser, which reads the same files by the same range requests.
"""
import json, os, sys, time
import duckdb

HERE = os.path.dirname(os.path.abspath(__file__))
RELEASE = os.environ.get('OVERTURE_RELEASE', '2026-11-18.0')
BUCKET = 'overturemaps-us-west-2'
TYPES = {'building': 'buildings', 'segment': 'transportation', 'water': 'base', 'land': 'base', 'land_use': 'base',
         'infrastructure': 'base', 'division': 'divisions', 'division_area': 'divisions'}
# the United States and its territories, generously: Alaska, Hawaii, Puerto Rico; not Guam
US = (-180.0, 15.0, -64.0, 72.0)


def connect():
    c = duckdb.connect()
    c.execute("install httpfs; load httpfs; install spatial; load spatial; set s3_region='us-west-2'")
    return c


def prefix(t, release=RELEASE): return f's3://{BUCKET}/release/{release}/theme={TYPES[t]}/type={t}'


def index_path(t, release=RELEASE): return os.path.join(HERE, 'index', release, f'{t}.json')


def build_index(release=RELEASE):
    c = connect(); os.makedirs(os.path.dirname(index_path('building', release)), exist_ok=True)
    for t in TYPES:
        t0 = time.time()
        rows = c.execute(f"""select file_name, row_group_id,
            min(case when path_in_schema = 'bbox, xmin' then stats_min::double end), max(case when path_in_schema = 'bbox, xmax' then stats_max::double end),
            min(case when path_in_schema = 'bbox, ymin' then stats_min::double end), max(case when path_in_schema = 'bbox, ymax' then stats_max::double end),
            any_value(row_group_num_rows)
          from parquet_metadata('{prefix(t, release)}/*') group by 1, 2""").fetchall()
        us = [r for r in rows if None not in r[2:6] and r[3] > US[0] and r[2] < US[2] and r[5] > US[1] and r[4] < US[3]]
        files = sorted({r[0].rsplit('/', 1)[1] for r in us}); k = {f: i for i, f in enumerate(files)}
        idx = {'release': release, 'type': t, 'files': files,
               'rg': [[k[r[0].rsplit('/', 1)[1]], r[1], round(r[2], 4), round(r[4], 4), round(r[3], 4), round(r[5], 4), r[6]] for r in us]}
        json.dump(idx, open(index_path(t, release), 'w'), separators=(',', ':'))
        print(f'{t}: {len(us)} of {len(rows)} row groups in the United States, {len(files)} files ({time.time() - t0:.1f} s)', flush=True)


def files_for(t, w, s, e, n, release=RELEASE):
    """The files whose row groups meet the box, from the index (made on first use)."""
    p = index_path(t, release)
    if not os.path.exists(p): build_index(release)
    ix = json.load(open(p))
    hit = [r for r in ix['rg'] if r[2] < e and r[4] > w and r[3] < n and r[5] > s]
    return [f"{prefix(t, release)}/{ix['files'][f]}" for f in sorted({r[0] for r in hit})], len(hit)


def select(c, t, cols, w, s, e, n, where='true', release=RELEASE):
    """`select <cols> from <type> where <the box> and <where>`, reading only the files the index names. Returns (sql, files, row groups)."""
    files, rgs = files_for(t, w, s, e, n, release)
    if not files: return None, 0, 0
    src = 'read_parquet([' + ', '.join(f"'{f}'" for f in files) + '])'
    return (f'select {cols} from {src} where bbox.xmin < {e} and bbox.xmax > {w} and bbox.ymin < {n} and bbox.ymax > {s} and ({where})',
            len(files), rgs)


if __name__ == '__main__':
    if sys.argv[1:2] == ['index']: build_index(sys.argv[2] if len(sys.argv) > 2 else RELEASE)
    else: print(__doc__)
