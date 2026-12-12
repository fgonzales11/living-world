"""The ground's height from Mapterhorn's open terrain tiles -> ras/dtm10.npy, on the grid cities/tampa/bake/usgs_dem.py writes.

  mapterhorn_dem.py <ras folder> [zoom, 14 when left out]

Mapterhorn (tiles.mapterhorn.com, Terrarium encoding in 512 px WebP, CORS open, no key) gathers national surveys, the
USGS 3D Elevation Program among them, into one worldwide tileset. The tiles are static files on a CDN, so a frame
comes in a few seconds, where the 3DEP service renders each request and takes 10 to 20 s for the same frame. A cell
left empty (a failed tile) is filled by tools/bake/fill_dtm.py from the Terrarium tiles, as after usgs_dem.py.
With COMPARE=1 and a dtm10.npy from usgs_dem.py already there, it prints how far the two differ and writes nothing."""
import io, math, os, sys, time, numpy as np, requests, concurrent.futures as cf
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *

R = sys.argv[1]; Z = int(sys.argv[2]) if len(sys.argv) > 2 else 14; TS = 512
os.makedirs(R, exist_ok=True)
N_END = (TY1 + 1) * TILE
w, h = int(round(((TX1 - TX0 + 1) * TILE) / 10)), int(round(((TY1 - TY0 + 1) * TILE) / 10))
lon, lat = inv(GX0 + (np.arange(w) + .5) * 10, N_END - (np.arange(h) + .5) * 10)
px = (lon + 180) / 360 * 2 ** Z * TS
la = np.radians(lat); py = (1 - np.log(np.tan(la) + 1 / np.cos(la)) / math.pi) / 2 * 2 ** Z * TS
tx0, tx1, ty0, ty1 = int(px.min() // TS), int(px.max() // TS), int(py.min() // TS), int(py.max() // TS)
tiles = [(x, y) for x in range(tx0, tx1 + 1) for y in range(ty0, ty1 + 1)]
M = np.full(((ty1 - ty0 + 1) * TS, (tx1 - tx0 + 1) * TS), np.nan, 'f4')
t0 = time.time(); got = [0, 0]
s = requests.Session()
def get(t):
    x, y = t
    for a in range(3):
        try:
            r = s.get(f'https://tiles.mapterhorn.com/{Z}/{x}/{y}.webp', timeout=60)
            if r.status_code == 404: return
            r.raise_for_status(); got[1] += len(r.content)
            a_ = np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB'), 'f4')
            M[(y - ty0) * TS:(y - ty0 + 1) * TS, (x - tx0) * TS:(x - tx0 + 1) * TS] = a_[..., 0] * 256 + a_[..., 1] + a_[..., 2] / 256 - 32768
            got[0] += 1; return
        except Exception:
            if a == 2: print(f'  tile {Z}/{x}/{y} could not be had: left for the Terrarium tiles', flush=True)
            else: time.sleep(2 * (a + 1))
with cf.ThreadPoolExecutor(16) as ex: list(ex.map(get, tiles))
D = ndimage.map_coordinates(M, np.meshgrid(py - ty0 * TS - .5, px - tx0 * TS - .5, indexing='ij'), order=1, mode='nearest', cval=np.nan).astype('f4')
print(f'Mapterhorn z{Z}: {got[0]} of {len(tiles)} tiles, {got[1] / 1e6:.1f} MB in {time.time() - t0:.1f} s for a {w}x{h} grid', flush=True)
if os.environ.get('COMPARE'):
    U = np.load(R + '/dtm10.npy'); ok = np.isfinite(U) & np.isfinite(D); d = D[ok] - U[ok]
    print(f'against 3DEP: median {np.median(d):+.2f} m, mean abs {np.abs(d).mean():.2f} m, 95th pct abs {np.percentile(np.abs(d), 95):.2f} m, worst {np.abs(d).max():.1f} m', flush=True)
else:
    np.save(R + '/dtm10.npy', D)
