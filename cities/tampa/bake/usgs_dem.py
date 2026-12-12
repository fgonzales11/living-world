"""The ground's height in the United States, from the USGS 3D Elevation Program (bare earth) -> ras/dtm10.npy, 10 m a cell.

  usgs_dem.py <ras folder>

The open Terrarium tiles (tools/bake/fill_dtm.py) are a mosaic of many surveys, and in places they hold roofs and
treetops and not the ground: north of downtown Miami a block 4 km by 9 km stands 6 m too high. The 3DEP service gives
the ground itself. A cell it cannot give (across a border, or when a request fails five times) is left empty (NaN),
and fill_dtm.py, which runs after this, fills the empty cells from the Terrarium tiles.

The grid is the one fill_dtm.py makes. The local frame is linear in longitude and latitude, so a box asked for in
degrees comes back cell for cell on that grid, and nothing is resampled here."""
import sys, os, io, math, time, numpy as np, requests, concurrent.futures as cf, rasterio
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *

R = sys.argv[1]
os.makedirs(R, exist_ok=True)
URL = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'
N_END = (TY1 + 1) * TILE
w = int(round(((TX1 - TX0 + 1) * TILE) / 10))
h = int(round(((TY1 - TY0 + 1) * TILE) / 10))
STEP = 2000  # cells a side in one request; the service gives at most 8000
boxes = [(r, min(r + STEP, h), c, min(c + STEP, w)) for r in range(0, h, STEP) for c in range(0, w, STEP)]
print(f'asking the USGS 3DEP service for a {w}x{h} grid in {len(boxes)} pieces', flush=True)
D = np.full((h, w), np.nan, 'f4')

def get(b):
    r0, r1, c0, c1 = b
    west, south = (float(v) for v in inv(GX0 + c0 * 10, N_END - r1 * 10)); east, north = (float(v) for v in inv(GX0 + c1 * 10, N_END - r0 * 10))
    q = {'bbox': f'{west:.8f},{south:.8f},{east:.8f},{north:.8f}', 'bboxSR': 4326, 'imageSR': 4326, 'size': f'{c1 - c0},{r1 - r0}', 'adjustAspectRatio': 'false',
         'format': 'tiff', 'pixelType': 'F32', 'interpolation': 'RSP_BilinearInterpolation', 'compression': 'LZ77', 'f': 'image'}
    for attempt in range(5):
        try:
            r = requests.get(URL, params=q, timeout=180); r.raise_for_status()
            with rasterio.MemoryFile(r.content) as m, m.open() as src:
                a = src.read(1).astype('f4'); bb = src.bounds
            if a.shape != (r1 - r0, c1 - c0) or max(abs(bb.left - west), abs(bb.right - east), abs(bb.bottom - south), abs(bb.top - north)) > 1e-6: raise ValueError(f'asked for {q["bbox"]} at {q["size"]}, got {tuple(bb)} at {a.shape}')
            a[~np.isfinite(a) | (a < -500) | (a > 9000)] = np.nan
            D[r0:r1, c0:c1] = a; return True
        except Exception as e:
            if attempt < 4: time.sleep(8 * (attempt + 1))   # the service answers 502 while it is busy: wait, then ask again
            else: print(f'  piece {b} could not be had ({str(e)[:120]}): left for the Terrarium tiles', flush=True); return False

with cf.ThreadPoolExecutor(4) as ex:
    ok = sum(ex.map(get, boxes))
have = np.isfinite(D)
if not have.any(): raise SystemExit('the USGS service gave nothing for this frame: is the place in the United States? Take "elevation" out of bake.json to use the Terrarium tiles alone.')
np.save(R + '/dtm10.npy', D)
print(f'dtm10 saved: {ok} of {len(boxes)} pieces, {100 * have.mean():.1f}% of cells, min/max m: {float(np.nanmin(D)):.1f} {float(np.nanmax(D)):.1f}', flush=True)
