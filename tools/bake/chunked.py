"""A place too wide to bake in one piece (a state), baked in chunks and joined.

  chunked.py [prep|bake|merge|all] [chunk,chunk,...]      run by a city's bake.sh, through `npm run bake`

The recipe is Tampa Bay's (cities/tampa/bake.sh), which holds a whole region in memory at once: fine for 15,000 km2, not for
ten times that. Here the frame is cut into chunks of bake.json "chunk" kilometres a side (a multiple of 32, the side of a
region tile; 96 when left out), and each is baked by that recipe as a frame of its own about the place's one centre, so
that its tiles carry the numbers they would in a single bake. A chunk reads a margin of 2 km past its own tiles
(BAKE_BOUNDS), which is what the tiles at its edge are drawn from, and writes only its own (BAKE_CORE).

  prep    for each chunk: OpenStreetMap layers, the coast, named areas, footprints, the ground's height. Several at once.
  bake    for each chunk: its tiles, one chunk at a time (the bake itself uses every processor)
  merge   the chunks' tiles into one folder, with one meta.json, places.json and height grid, then the steps that
          take the whole frame: the shore field, the codec, and the power lines bake.json asks for

Every step keeps what it made (.geo/<CITY>/chunks/<chunk>/ and .geo/<CITY>/tiles/<chunk>/) and is skipped when that is there.
A chunk is named by its column and row, "2_1"; with a list of them only those are prepared, baked and merged, which is
how a part of the place is tried before all of it is baked.

bake.json, besides what cities/tampa/bake.sh describes:
  "osm"        a list of extracts; "osmBoxes" may give each one's box, { "ohio-latest.osm.pbf": [west, south, east, north] },
               and a chunk then reads only the extracts whose boxes it meets
  "lake"       {"name", "outline", "level"}: the place lies on a great lake and not on the sea (cities/tampa/bake/lake.py and bake.py)
  "mid"        false: the simplified buildings of the middle distance (m/) are left out of the joined place, which is a tenth
               smaller for it; the page draws the full ones there instead
  "region"     true: 32 km tiles above the 4 km ones (bake.py), which a place of this size needs
  "heightCell" how many of the bake's 31.25 m height cells make one cell of the page's height grid (2 when left out):
               the page holds that grid whole, in memory and as a texture
"""
import os, sys, json, math, gzip, glob, shutil, pickle, subprocess, time, concurrent.futures as cf
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *

G, OUT = os.environ['G'], os.environ['OUT']; B = os.path.join(ROOT, 'cities', 'tampa', 'bake'); PY = sys.executable
BAKE = json.load(open(os.path.join(CITY_DIR, 'bake.json'), encoding='utf8'))
STAGE = sys.argv[1] if len(sys.argv) > 1 else 'all'; ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None
K = max(1, int(BAKE.get('chunk', 96)) // 32); MARGIN = 2; HC = int(BAKE.get('heightCell', 2))
t0 = time.time()
def log(*a): print(f'[{time.time() - t0:7.0f}]', *a, flush=True)

def split(lo, hi):
    """Region tiles lo..hi in runs of at most K, as even as they come."""
    n = hi - lo + 1; k = math.ceil(n / K); out = []; a = lo
    for i in range(k): b = a + (n - (a - lo)) // (k - i) + (1 if (n - (a - lo)) % (k - i) else 0) - 1; out.append((a, b)); a = b + 1
    return out
CHUNKS = {}
for i, (vx0, vx1) in enumerate(split(math.floor(TX0 / 32), math.floor(TX1 / 32))):
    for j, (vy0, vy1) in enumerate(split(math.floor(TY0 / 32), math.floor(TY1 / 32))):
        core = (max(TX0, vx0 * 32), max(TY0, vy0 * 32), min(TX1, vx1 * 32 + 31), min(TY1, vy1 * 32 + 31))
        w, s = (float(v) for v in inv((core[0] - MARGIN) * TILE + 0.5, (core[1] - MARGIN) * TILE + 0.5))
        e, n = (float(v) for v in inv((core[2] + 1 + MARGIN) * TILE - 0.5, (core[3] + 1 + MARGIN) * TILE - 0.5))
        CHUNKS[f'{i}_{j}'] = dict(id=f'{i}_{j}', core=core, bounds=(s, w, n, e), g=f'{G}/chunks/{i}_{j}', out=f'{G}/tiles/{i}_{j}')
WANT = [CHUNKS[c] for c in (ONLY or CHUNKS)]

def env(c): return {**os.environ, 'BAKE_BOUNDS': ','.join(f'{v:.8f}' for v in c['bounds']), 'BAKE_CORE': ','.join(map(str, c['core'])), 'OBJC_DISABLE_INITIALIZE_FORK_SAFETY': 'YES'}
def run(c, what, *args, e=None):
    """One step of a chunk, its output kept in the chunk's log."""
    os.makedirs(c['g'], exist_ok=True)
    with open(f"{c['g']}/log.txt", 'a') as f:
        f.write(f'\n== {what} {time.strftime("%H:%M:%S")}\n'); f.flush()
        r = subprocess.run([PY, *args], env=e or env(c), stdout=f, stderr=subprocess.STDOUT, cwd=ROOT)
    if r.returncode: raise SystemExit(f"chunk {c['id']}: {what} failed, see {c['g']}/log.txt")
def have(p): return os.path.exists(p) and os.path.getsize(p) > 0

def pbfs(c):
    s, w, n, e = c['bounds']; boxes = BAKE.get('osmBoxes') or {}; out = []
    for u in BAKE['osm'] if isinstance(BAKE['osm'], list) else [BAKE['osm']]:
        b = boxes.get(os.path.basename(u))
        if b is None or (b[0] < e + 0.05 and b[2] > w - 0.05 and b[1] < n + 0.05 and b[3] > s - 0.05): out.append(f'{ROOT}/.geo/osm/{os.path.basename(u)}')
    return ','.join(out)

def prep_osm(c):
    g = c['g']
    for d in ('osm', 'buildings', 'ras', 'misc'): os.makedirs(f'{g}/{d}', exist_ok=True)
    if not have(f'{g}/osm/layers.pkl'): run(c, 'osm_extract', f'{B}/osm_extract.py', pbfs(c), f'{g}/osm/layers.pkl')
    lake = (BAKE.get('lake') or {}).get('outline')   # a great lake's water is not in the extracts: its outline stands where the sea would
    if not have(f'{g}/osm/ocean.pkl'): run(c, *(('lake', f'{B}/lake.py', os.path.join(ROOT, lake)) if lake else ('coast', f'{B}/coast.py', f'{g}/osm/coast.pkl')), f'{g}/osm/ocean.pkl')
    if not have(f'{g}/osm/areas.geojson'): run(c, 'areas', f'{B}/areas.py', f'{g}/osm/admin.pkl', f'{g}/osm/ocean.pkl', f'{g}/osm/areas.geojson')
    b = BAKE['buildings']
    if not have(f'{g}/buildings/building.parquet'): run(c, 'buildings', f'{B}/buildings.py', b['db'], ','.join(b['tables']) if 'tables' in b else b['table'], f'{g}/buildings')
    log('chunk', c['id'], 'layers and footprints ready'); return c['id']
def prep_dem(c):
    g = c['g']; os.makedirs(f'{g}/ras', exist_ok=True)
    if BAKE.get('elevation') == '3dep' and not have(f'{g}/ras/dtm10.npy') and not have(f'{g}/ras/dtm10f.npy'): run(c, 'usgs_dem', f'{B}/usgs_dem.py', f'{g}/ras')
    if not have(f'{g}/ras/dtm10f.npy'): run(c, 'fill_dtm', f'{ROOT}/tools/bake/fill_dtm.py', f'{g}/ras')
    log('chunk', c['id'], 'ground ready'); return c['id']
def bake(c):
    if have(f"{c['out']}/meta.json"): return
    shutil.rmtree(c['out'], ignore_errors=True); os.makedirs(c['out'])
    run(c, 'bake', f'{B}/bake.py', c['g'], c['out'])
    n = sum(len(os.listdir(f"{c['out']}/{k}")) for k in 'gfbmltv'); mb = sum(os.path.getsize(f) for f in glob.glob(f"{c['out']}/*/*.gz")) / 1e6
    log('chunk', c['id'], 'baked:', n, 'tiles,', round(mb), 'MB')

def merge(chunks):
    for k in 'gfbmltv': shutil.rmtree(f'{OUT}/{k}', ignore_errors=True); os.makedirs(f'{OUT}/{k}')
    man = {k: [] for k in 'gfbmltv'}; hoods = []; decks = []; places, poi, streets = [], [], []; sea = []; first = None
    gw, gh, cell = (TX1 - TX0 + 1) * (32 // HC) + 1, (TY1 - TY0 + 1) * (32 // HC) + 1, CELL * HC; H = np.zeros((gh, gw), '<i2')
    for c in chunks:
        m = json.load(open(f"{c['out']}/meta.json")); first = first or m; x0, y0, x1, y1 = c['core']
        for k, v in m['tiles'].items():
            if k == 'm' and BAKE.get('mid') is False: continue
            for x, y in v: shutil.copyfile(f"{c['out']}/{k}/{x}_{y}.bin.gz", f'{OUT}/{k}/{x}_{y}.bin.gz')
            man[k] += v
        # the height grid: the chunk's own cells, every HC-th, edges included (a neighbour writes the same numbers there)
        hc = np.frombuffer(gzip.open(f"{c['out']}/height.bin.gz").read(), '<i2').reshape(m['gh'], m['gw'])
        ci0, cj0 = round((x0 * TILE - m['gx0']) / CELL), round((y0 * TILE - m['gn0']) / CELL); fi0, fj0 = (x0 - TX0) * (32 // HC), (y0 - TY0) * (32 // HC)
        nx, ny = (x1 - x0 + 1) * (32 // HC) + 1, (y1 - y0 + 1) * (32 // HC) + 1
        H[fj0:fj0 + ny, fi0:fi0 + nx] = hc[cj0:cj0 + (ny - 1) * HC + 1:HC, ci0:ci0 + (nx - 1) * HC + 1:HC]
        # a town two chunks hold is cut differently by each: the larger piece stands for it
        for h in m['hoods']:
            same = next((o for o in hoods if o['n'] == h['n'] and math.hypot(o['x'] - h['x'], o['y'] - h['y']) < 15000), None)
            if same is None: hoods.append(h)
            elif h['a'] > same['a']: same.update(h)
        decks += m.get('decks') or []
        inside = lambda x, y: x0 * TILE <= x < (x1 + 1) * TILE and y0 * TILE <= y < (y1 + 1) * TILE
        p = json.load(open(f"{c['out']}/places.json"))
        places += [q for q in p['places'] if inside(q['x'], q['y'])]; poi += [q for q in p['poi'] if inside(q['x'], q['y'])]; streets += [q for q in p['streets'] if inside(q[1], q[2])]
        if not BAKE.get('lake'): sea += pickle.load(open(f"{c['g']}/osm/ocean.pkl", 'rb'))   # this bake's own file, written by coast.py
        log('merged chunk', c['id'])
    if not man['v']: del man['v']
    hoods.sort(key=lambda h: -h['a'])
    meta = dict(lat0=LAT0, lon0=LON0, mLat=M_LAT, mLon=M_LON, tile=TILE, cell=cell, gx0=GX0, gn0=GN0, gw=gw, gh=gh, mats=first['mats'], styles=first['styles'], tiles=man, hoods=hoods, built=time.strftime('%Y-%m-%d'), city=CITY_ID, decks=decks)
    json.dump(meta, open(f'{OUT}/meta.json', 'w'), separators=(',', ':'))
    json.dump(dict(places=places, poi=poi, streets=streets), open(f'{OUT}/places.json', 'w'), separators=(',', ':'))
    json.dump(dict(rail={}, bus={}), open(f'{OUT}/shapes.json', 'w'), separators=(',', ':'))   # no transit lines yet, as in cities/tampa/bake.sh
    open(f'{OUT}/height.bin.gz', 'wb').write(gzip.compress(H.tobytes(), 6))
    for f in ('meta.json.gz', 'places.json.gz', 'shapes.json.gz'):
        if os.path.exists(f'{OUT}/{f}'): os.remove(f'{OUT}/{f}')
    log('tiles', {k: len(v) for k, v in man.items()}, 'areas', len(hoods), 'height grid', gw, 'x', gh, 'at', cell, 'm')
    # the steps that take the whole frame
    whole = dict(id='whole', g=G); e = {k: v for k, v in os.environ.items() if k not in ('BAKE_BOUNDS', 'BAKE_CORE')}
    os.makedirs(f'{G}/osm', exist_ok=True); pickle.dump(sea, open(f'{G}/osm/ocean.pkl', 'wb'), protocol=5)
    run(whole, 'shore', f'{B}/shore.py', G, OUT, e=e)
    run(whole, 'codec', f'{ROOT}/tools/bake/codec.py', OUT, e=e)
    u = BAKE.get('utilities')
    if u: run(whole, 'utilities', f'{B}/utilities.py', ','.join(f'{ROOT}/.geo/osm/{os.path.basename(x)}' for x in BAKE['osm']), G, OUT, 'True' if u is True else ','.join(u), e=e)
    log('merged into', OUT, round(sum(os.path.getsize(f) for f in glob.glob(f'{OUT}/**/*.gz', recursive=True)) / 1e6), 'MB')

if __name__ == '__main__':
    log(len(CHUNKS), 'chunks:', ' '.join(f"{c['id']}[{c['core'][0]}..{c['core'][2]},{c['core'][1]}..{c['core'][3]}]" for c in CHUNKS.values()))
    if STAGE in ('prep', 'all'):
        with cf.ThreadPoolExecutor(int(os.environ.get('PREP_PROCS', 4))) as a, cf.ThreadPoolExecutor(2) as b:
            for f in cf.as_completed([a.submit(prep_osm, c) for c in WANT] + [b.submit(prep_dem, c) for c in WANT]): f.result()
    if STAGE in ('bake', 'all'):
        for c in WANT: bake(c)
    if STAGE in ('merge', 'all'): merge([c for c in WANT if have(f"{c['out']}/meta.json")])
