"""Distance-to-land field for the sea shader (uint8, 0..1800 m), from the sea coast.py made.

tools/bake/shore.py with two changes: the sea is OpenStreetMap's, and the cell grows from 25 m until the field is
no more than 4096 cells on a side, the largest texture every WebGL 2 device must take. A region 127 km long needs 50 m."""
import sys, gzip, struct, pickle, numpy as np
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy import ndimage
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
GEO, OUT = sys.argv[1], sys.argv[2]
# ocean.pkl is this bake's own file, written by coast.py; nothing from outside is unpickled
oc = pickle.load(open(GEO + '/osm/ocean.pkl', 'rb'))
R = 25
while max((GW - 1) * CELL, (GH - 1) * CELL) / R > 4096: R *= 2
x0, n1, w, h = GX0, (TY1 + 1) * TILE, int((GW - 1) * CELL / R), int((GH - 1) * CELL / R)
m = rasterize([(g, 1) for g in oc], out_shape=(h, w), transform=Affine(R, 0, x0, 0, -R, n1), dtype='u1') if oc else np.zeros((h, w), 'u1')
d = ndimage.distance_transform_edt(m) * R; d = ndimage.gaussian_filter(d, 25 / R)
a = np.clip(d / 1800 * 255, 0, 255).astype('u1')
head = struct.pack('<6f', x0, -n1, w * R, h * R, w, h)
open(OUT + '/shore.bin.gz', 'wb').write(gzip.compress(head + a.tobytes(), 6)); print('shore', w, h, f'{R} m cells, sea {m.mean():.2f} of the frame', flush=True)
