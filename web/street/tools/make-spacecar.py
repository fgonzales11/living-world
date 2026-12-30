# Models the space car of the futuristic streets in Blender's Python API: python web/street/tools/make-spacecar.py [out.glb]   (pip install bpy pillow; then pack-spacecar.mjs, see ASSETS.md)
# This project's own design, of no make: the craft that src/future-city.js had flying over the streets as a few boxes and balls (a dark hull, a pale canopy, two pods lit from below, white
# lamps before and a red bar behind), drawn out. The hull is a cage of cross-sections under a subdivision surface, out of which the cockpit, the lamps, the vents and the shut lines are cut; the
# pods are turned shapes with a fan before and a ring of light behind; under the glass there is a seat, a panel and a yoke. What lies in a corner is darker: that is worked out here, corner by
# corner, and kept in the colours. Levels: 0 is flown, 1 and 2 are the traffic, near and far.
# Axes as in three.js: x to the left, y up, z forward; the origin is on the ground below the middle.
import bpy, bmesh, numpy as np, math, os, sys, importlib.util
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
_s = importlib.util.spec_from_file_location('mv', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'make-vehicles.py')); mv = importlib.util.module_from_spec(_s); _s.loader.exec_module(mv)
box, cyl, ball, rod, grid, lathe, torus, moved, TRS, pchip, part, pydata, bm_mesh = (getattr(mv, k) for k in 'box cyl ball rod grid lathe torus moved TRS pchip part pydata bm_mesh'.split())

WHITE, BLACK, DARK, CARBON = (1, 1, 1), (0.05, 0.05, 0.055), (0.13, 0.13, 0.14), (0.2, 0.2, 0.215)
SILVER, STEEL, HIDE, HIDE2 = (0.82, 0.83, 0.86), (0.42, 0.43, 0.46), (0.78, 0.66, 0.58), (0.2, 0.165, 0.18)
CYAN, WARM, RED, ROSE = (0.42, 0.88, 1.0), (1.0, 0.96, 0.9), (1.0, 0.16, 0.24), (1.0, 0.5, 0.62)

# ------------------------------------------------------------------ the hull
#      z      half  bottom chine  deck
HULL = [(2.80, 0.20, 0.500, 0.555, 0.600), (2.70, 0.42, 0.445, 0.553, 0.655), (2.45, 0.66, 0.385, 0.553, 0.725), (2.05, 0.82, 0.340, 0.560, 0.805), (1.60, 0.915, 0.315, 0.572, 0.875), (1.10, 0.97, 0.300, 0.588, 0.930),
        (0.55, 1.00, 0.292, 0.602, 0.965), (0.00, 1.00, 0.290, 0.614, 0.985), (-0.55, 0.985, 0.294, 0.624, 0.995), (-1.10, 0.94, 0.306, 0.636, 0.990), (-1.65, 0.865, 0.335, 0.650, 0.970), (-2.10, 0.775, 0.385, 0.664, 0.940), (-2.36, 0.715, 0.432, 0.673, 0.915), (-2.50, 0.675, 0.470, 0.678, 0.895), (-2.555, 0.655, 0.485, 0.680, 0.882), (-2.575, 0.60, 0.515, 0.681, 0.850)]
deck = pchip([(s[0], s[4]) for s in HULL]); chine = pchip([(s[0], s[3]) for s in HULL]); wide = pchip([(s[0], s[1]) for s in HULL]); under = pchip([(s[0], s[2]) for s in HULL])
def section(w, yb, yc, yt):
    h = yt - yc; return [(0, yb), (w * 0.42, yb + 0.004), (w * 0.76, yb + (yc - yb) * 0.22), (w * 0.955, yc - (yc - yb) * 0.30), (w, yc), (w * 0.955, yc + h * 0.16), (w * 0.86, yc + h * 0.52), (w * 0.72, yc + h * 0.86), (w * 0.40, yt - 0.006), (0, yt)]
def hull(level):
    n = 18; verts = []; faces = []; mats = []; band = lambda p: p if p < 9 else 17 - p
    for z, *s in HULL:
        r = section(*s); verts += [(x, y, z) for x, y in r + [(-x, y) for x, y in reversed(r[1:9])]]
    for k in range(len(HULL) - 1):
        for p in range(n): a, b = k * n + p, k * n + (p + 1) % n; faces.append((a, b, b + n, a + n)); mats.append(2 if band(p) <= 3 else 0)
    faces.append(tuple(range(n))); mats.append(0); faces.append(tuple(range((len(HULL) - 1) * n, len(HULL) * n))); mats.append(0)
    me = pydata(verts, faces); me.polygons.foreach_set('material_index', mats); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); cl = bm.edges.layers.float.new('crease_edge')
    for e in bm.edges:
        i, j = sorted(v.index for v in e.verts); pi, pj = i % n, j % n
        if pi == pj and i // n != j // n:
            r = pi if pi <= 9 else 18 - pi; e[cl] = {4: 0.95, 3: 0.35, 7: 0.55, 1: 0.2}.get(r, 0)
        elif i // n == len(HULL) - 1: e[cl] = 0.0
    bm.to_mesh(me); bm.free()
    for _ in range(9): me.materials.append(bpy.data.materials.new('m'))
    ob = bpy.data.objects.new('hull', me); bpy.context.scene.collection.objects.link(ob); ob.modifiers.new('s', 'SUBSURF').levels = level
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
    while len(out.materials) < 9: out.materials.append(bpy.data.materials.new('m'))
    return out

def carve(me, cutters):
    ob = bpy.data.objects.new('hull', me); bpy.context.scene.collection.objects.link(ob); extra = []
    for cm in cutters:
        while len(cm.materials) < 9: cm.materials.append(bpy.data.materials.new('m'))
        co = bpy.data.objects.new('cut', cm); bpy.context.scene.collection.objects.link(co); extra.append(co); b = ob.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = co; b.solver = 'EXACT'; b.use_self = True
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    for o in [ob, *extra]: bpy.data.objects.remove(o)
    return out

# ------------------------------------------------------------------ the canopy: a drop of glass that runs out into the spine of the hull
FRONT, HOOP, BOW, END = 1.62, -0.58, 0.86, -2.2
cw = pchip([(1.62, 0.015), (1.54, 0.15), (1.36, 0.285), (1.05, 0.405), (0.6, 0.52), (0.1, 0.585), (-0.45, 0.575), (-1.0, 0.485), (-1.5, 0.34), (-1.95, 0.165), (-2.2, 0.03)])
ch = pchip([(1.62, 0.0), (1.4, 0.082), (1.05, 0.235), (0.7, 0.372), (0.3, 0.485), (-0.05, 0.525), (-0.4, 0.51), (-0.9, 0.4), (-1.4, 0.235), (-1.85, 0.085), (-2.2, 0.0)])
class Canopy:
    def __init__(self, surf): self.foot = {}; self.surf = surf
    def edge(self, z):
        k = round(z, 4)
        if k not in self.foot: h = self.surf.view('top', min(cw(z), wide(z) * 0.8), z); self.foot[k] = h[0][1]
        return self.foot[k]
    def at(self, z, a, out=0.0):
        """a: from 0 on the left edge over the top to pi on the right."""
        w, e = cw(z) + out, self.edge(z); top = deck(z) + ch(z) + out; c, s = math.cos(a), math.sin(a)
        return (math.copysign(abs(c) ** 0.88, c) * w, e - 0.012 + (top - e + 0.012) * s ** 0.86, z)
    def sheet(self, z0, z1, mat, col, nz, na, a=1.0, out=0.0, a0=0.0, a1=math.pi):
        zs = np.linspace(z0, z1, nz + 1)
        if z0 == FRONT: zs = FRONT + (z1 - FRONT) * np.linspace(0, 1, nz + 1) ** 1.35
        p = grid([[self.at(z, t, out) for t in np.linspace(a0, a1, na + 1)] for z in zs], mat, col, angle=80); p['a'] = a
        C = np.array([0, 0.7, 0.0]); d = p['P'] - np.array([0, 0.7, 0]) * [1, 1, 0] - np.array([0, 0, 1]) * p['P']
        if np.mean(np.sum(p['N'] * d, axis=1)) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
        return p
    def band(self, z, width, mat, col, out, na=28, a0=0.0, a1=math.pi, thick=0.02):
        """A hoop over the glass, with a rounded edge."""
        prof = [(-width / 2, -thick), (-width / 2, out * 0.6), (-width / 2 + 0.008, out), (width / 2 - 0.008, out), (width / 2, out * 0.6), (width / 2, -thick)]
        return grid([[self.at(z + dz, t, o) for dz, o in prof] for t in np.linspace(a0, a1, na + 1)], mat, col, angle=40, fix=False)
    def sill(self, z0, z1, width, mat, col, side, up=0.012, step=0.05):
        """The frame along the foot of the glass."""
        zs = np.concatenate([FRONT - 0.012 - np.linspace(0, 1, 14) ** 2 * 0.3, np.linspace(FRONT - 0.33, z1, max(6, int((FRONT - z1) / step)))]) if z0 is None else np.linspace(z0, z1, int(abs(z1 - z0) / step) + 1); rows = []
        for i, z in enumerate(zs):
            x = min(cw(z), wide(z) * 0.8); e = 0.004; thin = min(1.0, max(0.25, (z - END) / 0.5)); t = np.array([cw(z + e) - cw(z - e), 2 * e]); t /= np.linalg.norm(t); nx, nz = t[1], -t[0]; row = []
            if i == 0 and z0 is None: x, nx, nz = 0.0, 0.0, 1.0
            if i == len(zs) - 1 and z0 is None: x, nx, nz = 0.0, 0.0, -1.0          # (n: out of the glass, seen from above)
            for d, h in ((-0.35, 0.05 * thin), (-0.2, 0.046 * thin), (0.0, up + 0.012 * thin), (0.45, up), (0.72, 0.003), (0.74, -0.02)):
                px, pz = max(0.0, x + nx * d * width), z + nz * d * width * (1 if thin == 1 else thin); y = self.surf.view('top', px, min(2.7, pz)); row.append((side * px, (y[0][1] if d > 0 and y is not None else self.edge(z)) + h, pz))
            rows.append(row)
        return grid(rows, mat, col, angle=50)
def facing(p, way):
    """Turned so that it looks away from the point or line that `way` gives for each corner."""
    d = p['P'] - way(p['P'])
    if np.mean(np.sum(p['N'] * d, axis=1)) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
    return p
core = lambda y=0.7: (lambda P: np.stack([np.zeros(len(P)), np.full(len(P), y), P[:, 2]], axis=1))

# ------------------------------------------------------------------ the pods
PX, PY, PZ0, PZ1 = 1.24, 0.615, 0.42, -2.36          # where a pod's axis lies, its lip and its end
def pod(s, lod):
    """One pod: its shell, lip, the fan's duct, the ring of light behind, the light under it."""
    out = []; seg = (40, 20, 10)[lod]; add = out.append
    def shell(prof, mat, col, angle=40, sq=1.0, part_=None, seg=seg):
        """Turned round the pod's axis, a little flattened: prof of (z, r)."""
        a = [2 * math.pi * k / seg for k in range(seg)]
        return grid([[(s * PX + r * 1.08 * math.cos(t), PY + r * 0.96 * math.sin(t), z) for z, r in prof] for t in a], mat, col, wrap_u=True, angle=angle)
    rf = pchip([(0.42, 0.235), (0.3, 0.262), (0.0, 0.285), (-0.5, 0.297), (-1.1, 0.285), (-1.7, 0.245), (-2.05, 0.212)]); axis = lambda P: np.stack([np.full(len(P), s * PX), np.full(len(P), PY), P[:, 2]], axis=1)
    if lod < 2:
        zs = [0.36, 0.3, 0.2] + list(np.linspace(0.05, -2.05, 20 if lod == 0 else 7))
        gaps = (0.12, -1.55) if lod == 0 else ()
        prof = [];
        for z in zs: prof.append((z, rf(z)))
        for g in gaps:                                # shut lines round the pod
            prof += [(g + 0.006, rf(g)), (g + 0.004, rf(g) - 0.012), (g - 0.004, rf(g) - 0.012), (g - 0.006, rf(g))]
        prof.sort(key=lambda p: -p[0]); add(facing(shell(prof, 'paint', WHITE, 35), axis))
        lip = [(0.36, 0.249), (0.40, 0.245), (0.425, 0.232), (0.428, 0.218), (0.41, 0.206), (0.36, 0.2)]
        add(facing(shell(lip, 'chrome', SILVER, 60), lambda P: axis(P) * [1, 1, 0] + np.array([0, 0, 0.36]) + (P - axis(P)) * [0.92, 0.92, 0]))
        p = facing(shell([(0.36, 0.2), (0.2, 0.196), (0.04, 0.205)], 'trim', DARK, 50), axis); p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]; add(p)
        add(moved(cyl(0.21, 0.012, (0, 0, 0), 'trim', BLACK, 'z', seg), TRS((s * PX, PY, 0.05))))
        g = shell([(0.058, 0.2), (0.075, 0.185), (0.075, 0.172), (0.058, 0.165)], 'glowC', CYAN, 80); g['N'][:] = (0, 0, 1); fixz(g); add(g)              # a ring of light behind the fan
        # behind: a bright collar, then petals round the ring of light
        add(facing(shell([(-2.05, 0.213), (-2.07, 0.219), (-2.1, 0.219), (-2.12, 0.21)], 'chrome', STEEL, 50), axis)); add(facing(shell([(-2.12, 0.208), (-2.26, 0.196), (-2.345, 0.18), (-2.36, 0.172), (-2.345, 0.165)], 'dark', CARBON, 45), axis))
        p = facing(shell([(-2.345, 0.165), (-2.2, 0.16), (-2.08, 0.13)], 'trim', DARK, 50), axis); p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]; add(p)
        ring_ = shell([(-2.225, 0.158), (-2.235, 0.15), (-2.235, 0.122), (-2.225, 0.114)], 'glowC', CYAN, 80); ring_['N'][:] = (0, 0, -1); fixz(ring_); add(ring_)
        add(facing(moved(cyl(0.114, 0.05, (0, 0, 0), 'trim', BLACK, 'z', seg, 0.06), TRS((s * PX, PY, -2.215), (0, 0, 0))), axis))
        if lod == 0:
            for k in range(10): t = 2 * math.pi * k / 10; r = 0.196; add(moved(box((0.006, 0.02, 0.2), (0, 0, 0), 'trim', BLACK), TRS((s * PX + 1.08 * r * math.cos(t), PY + 0.96 * r * math.sin(t), -2.24), (0, 0, t - math.pi / 2 + math.pi / 2)) @ Matrix.Rotation(0.0, 4, 'Y')))
            for k in range(8): t = 2 * math.pi * (k + 0.5) / 8; add(rod((s * PX + 0.05 * math.cos(t), PY + 0.05 * math.sin(t), -2.2), (s * PX + 0.155 * math.cos(t), PY + 0.15 * math.sin(t), -2.16), 0.005, 'chrome', STEEL, 5))
    else:
        p = facing(shell([(0.42, 0.02), (0.4, 0.23), (0.0, 0.285), (-1.1, 0.285), (-2.05, 0.212), (-2.34, 0.17), (-2.34, 0.02)], 'paint', (0.8, 0.8, 0.8), 60), axis); add(p)
        g = shell([(-2.36, 0.15), (-2.36, 0.02)], 'glowC', CYAN, 80); g['N'][:] = (0, 0, -1); fixz(g); add(g)
    # the light beneath: a trough of dark with a strip in it, along the pod's keel
    n = (14, 5, 2)[lod]; zz = np.linspace(-0.05, -1.75, n + 1); y = lambda z, o: PY - 0.96 * rf(z) - o
    for w0, o, mat, col in ((0.105, 0.004, 'dark', BLACK), (0.062, 0.012, 'glowC', CYAN)):
        if lod == 2 and mat == 'dark': continue
        rows = [[(s * PX + d * w0 * min(1, 0.35 + 6 * min(i, n - i) / n), y(z, o) + (abs(d) * 0.02 if mat == 'dark' else 0.0), z) for d in (-1, -0.5, 0.5, 1)] for i, z in enumerate(zz)]; p = grid(rows, mat, col, angle=80)
        if np.mean(p['N'][:, 1]) > 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
        add(p)
    return out
def fixz(p):
    """The faces turned the way their corners look."""
    fn = np.cross(p['P'][p['T'][:, 1]] - p['P'][p['T'][:, 0]], p['P'][p['T'][:, 2]] - p['P'][p['T'][:, 0]]); f = np.sum(fn * p['N'][p['T'][:, 0]], axis=1) < 0; p['T'] = p['T'].copy(); p['T'][f] = p['T'][f][:, ::-1]
def fan(lod=0):
    """The fan in a pod's mouth, about its own axis (z)."""
    out = [facing(lathe_z([(0.1, 0.001), (0.092, 0.02), (0.06, 0.042), (0.0, 0.055), (-0.04, 0.056)], 18, 'chrome', SILVER), lambda P: np.array([0, 0, -0.05]))]
    for k in range(13):
        a = 2 * math.pi * k / 13; rows = []
        for r, tw, c in ((0.045, 0.5, 0.045), (0.1, 0.8, 0.06), (0.15, 1.0, 0.07), (0.19, 1.15, 0.066)):
            sw = a + (r - 0.045) * 1.6; e = np.array([math.cos(sw), math.sin(sw), 0]); t = np.array([-math.sin(sw), math.cos(sw), 0]); rows.append([tuple(e * r + (t * math.sin(tw) + np.array([0, 0, 1]) * math.cos(tw)) * c * v) for v in (-0.5, 0, 0.5)])
        p = grid(rows, 'fan', (0.7, 0.71, 0.74), angle=80); q = dict(p); q['N'] = -p['N']; q['T'] = p['T'][:, ::-1]; out += [p, q]
    return out
def lathe_z(prof, seg, mat, col, angle=40): return grid([[(r * math.cos(t), r * math.sin(t), z) for z, r in prof] for t in [2 * math.pi * k / seg for k in range(seg)]], mat, col, wrap_u=True, angle=angle)
def wing(a, b, mat, col, n=14, tip=False):
    """A wing between two sections (x, y, z of the leading edge, chord, thickness), leading edge forward."""
    t = np.linspace(0, 1, n + 1) ** 1.6; th = lambda u: 2.6 * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4) / 0.5
    prof = [(u, th(u)) for u in t[::-1]] + [(u, -th(u) * 0.7) for u in t[1:]]; rows = []
    for (x, y, z, c, k, nx, ny) in (a, b): rows.append([(x + nx * h * k, y + ny * h * k, z - u * c) for u, h in prof])
    if tip: (x, y, z, c, k, nx, ny) = b; rows.append([(x + (b[0] - a[0]) * 0.03, y + (b[1] - a[1]) * 0.03, z - (0.04 + u * 0.92) * c) for u, h in prof])
    p = grid(rows, mat, col, angle=50); mid = np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]); axis = lambda P: a_axis(P, a, b)
    return facing(p, axis)
def a_axis(P, a, b):
    A, B = np.array(a[:3]) - [0, 0, a[3] * 0.4], np.array(b[:3]) - [0, 0, b[3] * 0.4]; d = B - A; u = np.clip(((P - A) @ d) / (d @ d), 0, 1); q = A + u[:, None] * d; q[:, 2] = P[:, 2]; return q

# ------------------------------------------------------------------ all of it
def build(lod):
    out = []; add = lambda p: out.append(p) if p is not None else None; fine = lod == 0; me = hull((2, 1, 1)[lod] if lod else 3); surf = mv.Surface(me, 2.8); can = Canopy(surf)
    LAMP = [(0.155, 0.578), (0.60, 0.592), (0.64, 0.622), (0.165, 0.612)]; lampof = lambda s: [(s * x, y) for x, y in LAMP]; BAR = [(-0.57, 0.735), (0.57, 0.735), (0.55, 0.79), (-0.55, 0.79)]
    if fine:
        cut = mv.Cutter(surf); jobs = []
        # the cockpit: the outline of the glass a little within, straight down to the floor
        zs = list(np.linspace(1.3, -0.5, 25)); rim = [(max(0.02, cw(z) - 0.045), z) for z in zs]; loop = [(x, z) for x, z in rim] + [(-x, z) for x, z in reversed(rim)]; m = len(loop)
        floor_ = lambda z: 0.375 + 0.30 * max(0, (z - 0.75) / 0.55) ** 1.4; V = [(x, 1.2, z) for x, z in loop] + [(x * 0.94, floor_(z), z) for x, z in loop]
        F = [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)] + [(i, i + 1, m - 2 - i, m - 1 - i) for i in range(m // 2 - 1)] + [(m + i, 2 * m - 1 - i, 2 * m - 2 - i, m + i + 1) for i in range(m // 2 - 1)]
        cm = pydata(V, F); bm = bmesh.new(); bm.from_mesh(cm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(cm); bm.free()
        for _ in range(9): cm.materials.append(bpy.data.materials.new('m'))
        cm.polygons.foreach_set('material_index', [8] * len(cm.polygons)); jobs.append(cm)
        for s in (1, -1):
            cut.quad('front', lampof(s), 0.07, 7, 12, 3, 0.35)
            cut.quad('front', [(s * 0.16, 0.468), (s * 0.55, 0.455), (s * 0.60, 0.535), (s * 0.18, 0.538)], 0.12, 7, 10, 3, 0.3)          # the intakes under the lamps
            cut.quad('top', [(s * 0.60, -1.12), (s * 0.69, -1.12), (s * 0.60, -1.72), (s * 0.52, -1.72)], 0.05, 7, 3, 8)                     # vents beside the spine
            v = 'left' if s > 0 else 'right'
            cut.groove(v, [(1.36, 0.60), (1.30, 0.70), (1.24, 0.80)], 0.009, 0.014)
            cut.groove(v, [(1.24, 0.655), (0.62, 0.667), (-0.02, 0.678)], 0.009, 0.014)
            cut.groove('top', [(s * 0.13, 2.60), (s * 0.30, 2.1), (s * 0.44, 1.68), (s * 0.60, 1.25), (s * 0.665, 0.9), (s * 0.70, 0.3), (s * 0.70, -0.4), (s * 0.66, -0.98)], 0.009, 0.014)         # along the shoulder
            cut.groove('top', [(s * 0.66, -0.98), (s * 0.80, -0.98)], 0.009, 0.014)
            cut.groove('top', [(s * 0.36, -1.98), (s * 0.60, -1.98)], 0.009, 0.014)
            cut.quad('front', [(s * 0.02, 0.485), (s * 0.12, 0.482), (s * 0.12, 0.515), (s * 0.02, 0.515)], 0.03, 7, 3, 2)
        cut.groove('top', [(-0.302, 2.1), (-0.1, 2.14), (0.1, 2.14), (0.302, 2.1)], 0.009, 0.014)
        cut.quad('rear', BAR, 0.05, 7, 14, 3, 0.1); cut.quad('rear', [(-0.42, 0.555), (0.42, 0.555), (0.47, 0.665), (-0.47, 0.665)], 0.12, 7, 12, 3)
        cm = pydata(cut.V, cut.F); cm.polygons.foreach_set('material_index', cut.M); bm = bmesh.new(); bm.from_mesh(cm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(cm); bm.free(); jobs.append(cm)
        work = carve(hull(3), jobs)
    else: work = me if lod == 1 else mv.decimated(me, 0.22)
    P, N, T, tm = mv.arrays(work, 34 if fine else 50)
    for m, mat, col in ((0, 'paint', WHITE), (2, 'dark', CARBON), (7, 'trim', BLACK), (8, 'trim', HIDE2)):
        if (tm == m).any(): add(dict(P=P, N=N, T=T[tm == m], mat=mat, col=col))
    # the canopy: glass before the hoop, the hull's paint behind it, down the spine
    na = (36, 14, 8)[lod]; g = (0.80, 0.52, 0.60)
    if lod < 2:
        add(can.sheet(FRONT, HOOP, 'glass', g, (30, 8)[lod], na, 0.36 if fine else 0.9)); add(can.sheet(HOOP, END + 0.02, 'paint', WHITE, (28, 5)[lod], (48, 14)[lod], out=0.004)); add(facing(can.band(HOOP, 0.10 if fine else 0.12, 'paint', WHITE, 0.014, na), core()))
        if fine:
            for dz in (0.058, -0.058): add(facing(can.band(HOOP + dz, 0.014, 'trim', BLACK, 0.008, na), core()))
            add(facing(can.band(BOW, 0.03, 'dark', CARBON, 0.007, na), core()))
        for s in (1, -1): add(facing(can.sill(None, -2.2, 0.05, 'dark', CARBON, s, 0.010, 0.05 if fine else 0.4), lambda P: np.stack([P[:, 0], P[:, 1] - 1, P[:, 2]], axis=1)))
    else: add(can.sheet(FRONT, HOOP, 'glass', g, 3, na, 1.0)); add(can.sheet(HOOP, END, 'paint', WHITE, 3, na))
    if fine:                                           # three ribs of light down the spine, and an aerial
        for k in range(5): z = -0.9 - k * 0.12; add(facing(can.band(z, 0.030, 'trim', BLACK, 0.011, 24, math.pi * 0.36, math.pi * 0.64), core())); add(facing(can.band(z, 0.010, 'glowC', CYAN, 0.0135, 24, math.pi * 0.375, math.pi * 0.625), core()))
        add(wing((0, deck(-1.85) + 0.05, -1.72, 0.2, 0.012, 1, 0), (0, deck(-1.85) + 0.2, -1.84, 0.08, 0.008, 1, 0), 'dark', CARBON, 8, True))
    for s in (1, -1):
        out.extend(pod(s, lod))
        n = (14, 6, 3)[lod]
        # the wing that carries the pod, and the small one before the door
        add(wing((s * 0.82, 0.655, -0.12, 1.92, 0.085, 0, 1), (s * 1.10, 0.63, -0.26, 1.62, 0.07, 0, 1), 'paint', WHITE, n))
        add(wing((s * 0.80, 0.545, 2.02, 0.62, 0.035, 0, 1), (s * 1.18, 0.505, 1.72, 0.30, 0.022, 0, 1), 'dark', CARBON, n, True))
        # the fins on the pods, leaning outwards, a red light down the back of each
        r = (s * 1.27, 0.86, -1.36, 0.86, 0.045, s * 0.97, -0.26); t = (s * 1.41, 1.33, -1.92, 0.42, 0.028, s * 0.97, -0.26); add(wing(r, t, 'paint', WHITE, n, True))
        a, b = np.array((r[0], r[1], r[2] - r[3] + 0.004)), np.array((t[0], t[1], t[2] - t[3] + 0.004)); add(rod(tuple(a + (b - a) * 0.22), tuple(a + (b - a) * 0.95), 0.011 if fine else 0.016, 'glowR', RED, 8 if fine else 4))
        if lod < 2:                                    # a thread of light along the chine, and the pads that carry the nose
            v = 'left' if s > 0 else 'right'; zs = np.linspace(1.85, 0.52, 20 if fine else 6)
            rows = [[(s * (wide(z) + o), chine(z) + d, z) for d, o in ((-0.013, -0.004), (-0.007, 0.009), (0.007, 0.009), (0.013, -0.004))] for z in zs]; add(facing(grid(rows, 'glowC', CYAN, angle=80), core(0.58)))
            for z in (1.72,): add(moved(cyl(0.12, 0.03, (0, 0, 0), 'dark', BLACK, 'y', 24 if fine else 10), TRS((s * 0.42, under(z) + 0.006, z)))); add(moved(cyl(0.085, 0.034, (0, 0, 0), 'glowC', CYAN, 'y', 24 if fine else 10), TRS((s * 0.42, under(z) + 0.002, z))))
        # lamps
        L = lampof(s); sub = lambda u0, u1, v0, v1: [tuple((np.array(L[0]) * (1 - u) + np.array(L[1]) * u) * (1 - t_) + (np.array(L[3]) * (1 - u) + np.array(L[2]) * u) * t_) for u, t_ in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
        if fine:
            add(surf.patch('front', sub(0.02, 0.98, 0.62, 0.9), 'glowW', WARM, 14, 1, -0.022, 0.35)); g_ = surf.patch('front', sub(0.0, 1.0, 0.0, 1.0), 'glass', (0.9, 0.95, 1), 12, 2, 0.001, 0.35); g_['a'] = 0.12; add(g_)
            for u in (0.2, 0.42, 0.64, 0.86):
                c = np.mean(sub(u - 0.01, u + 0.01, 0.28, 0.32), axis=0); h = surf.view('front', c[0], c[1], 0.35); add(ball(0.0125, tuple(h[0] + h[2] * 0.02), 'glowW', WARM, (1.5, 1, 1), 12)); add(torus(0.017, 0.004, tuple(h[0] + h[2] * 0.016), 'chrome', SILVER, (0, 0, 0), 16, 6))
            for k in range(3): y = 0.475 + k * 0.022; add(surf.line('front', [(s * 0.18, y), (s * 0.57, y - 0.002)], 0.007, 'dark', STEEL, -0.03, 0.06, 0.3))
            for k in range(7): z = -1.17 - k * 0.082; q = 1 - k * 0.0; x0, x1 = 0.60 - 0.08 * k / 6.6, 0.69 - 0.09 * k / 6.6; add(surf.line('top', [(s * (x0 + 0.004), z), (s * (x1 - 0.004), z)], 0.024, 'dark', CARBON, -0.012, 0.03))
        else: add(surf.patch('front', L, 'glowW', WARM, 3, 1, 0.01, 0.35))
    # behind: a bar of red from side to side, louvres under it
    add(surf.patch('rear', [(-0.54, 0.75), (0.54, 0.75), (0.53, 0.778), (-0.53, 0.778)] if fine else BAR, 'glowR', RED, 20 if fine else 2, 1, -0.02 if fine else 0.012, 0.1))
    if fine:
        q = surf.patch('rear', BAR, 'glass', (1, 0.5, 0.55), 14, 2, 0.001, 0.1); q['a'] = 0.16; add(q)
        for k in range(5): x = -0.36 + k * 0.18; add(box((0.012, 0.115, 0.13), (x, 0.61, -2.5), 'dark', CARBON, (0, 0, 0), 0.004, 1))
        for k in range(3): add(box((0.86, 0.008, 0.09), (0, 0.582 + k * 0.028, -2.49), 'dark', STEEL, (0.25, 0, 0), 0.002, 1))
        for x in (-0.27, 0.27): add(cyl(0.032, 0.05, (x, 0.612, -2.44), 'glowC', CYAN, 'z', 16)); add(torus(0.04, 0.008, (x, 0.612, -2.46), 'chrome', SILVER, (0, 0, 0), 20, 8))
        # below: a keel, ribs, a hatch
        add(box((0.16, 0.03, 3.0), (0, 0.287, -0.3), 'dark', DARK, (0, 0, 0), 0.012, 2))
        for k in range(9): add(box((0.62, 0.014, 0.05), (0, 0.291, 0.9 - k * 0.27), 'dark', BLACK, (0, 0, 0), 0.005, 1))
        cockpit(add, can)
    return out

def cockpit(add, can):
    """What is under the glass. Whoever sits there has the hips at SEAT."""
    x, y, z = SEAT; T = lambda *a, **k: add(box(*a, **k))
    T((0.46, 0.09, 0.50), (0, y - 0.115, z + 0.12), 'trim', HIDE, (-0.16, 0, 0), 0.04, 3)
    for k in range(4): T((0.27, 0.022, 0.085), (0, y - 0.062 + 0.018 * k, z + 0.0 + k * 0.10), 'trim', HIDE, (-0.16, 0, 0), 0.010, 2)
    lean = 0.42
    for k in range(6): h = 0.06 + k * 0.085; T((0.30 - 0.008 * k, 0.082, 0.045), (0, y + h * math.cos(lean), z - 0.165 - h * math.sin(lean)), 'trim', HIDE, (-lean, 0, 0), 0.014, 2)
    T((0.44, 0.60, 0.09), (0, y + 0.23, z - 0.295), 'trim', HIDE2, (-lean, 0, 0), 0.04, 3)
    for s in (1, -1):
        T((0.075, 0.13, 0.46), (s * 0.225, y - 0.055, z + 0.10), 'trim', HIDE2, (-0.16, 0, 0), 0.032, 3); T((0.075, 0.46, 0.13), (s * 0.205, y + 0.24, z - 0.235), 'trim', HIDE2, (-lean, 0, 0), 0.032, 3)
        add(rod((s * 0.085, y + 0.50, z - 0.355), (s * 0.075, y + 0.30, z - 0.265), 0.012, 'trim', (0.75, 0.2, 0.25), 6))
        # a console at each hand: a pale top, a slide, keys that glow
        T((0.11, 0.16, 0.80), (s * 0.40, y - 0.06, z + 0.32), 'dark', CARBON, (0, 0, 0), 0.02, 2); T((0.085, 0.010, 0.62), (s * 0.40, y + 0.024, z + 0.34), 'trim', HIDE, (0, 0, 0), 0.004, 1)
        for k in range(6): T((0.02, 0.012, 0.028), (s * 0.40 + (k % 2 - 0.5) * 0.035, y + 0.032, z + 0.46 + (k // 2) * 0.05), 'glowS', (CYAN, ROSE, WARM)[(k + (s > 0)) % 3], (0, 0, 0), 0.003, 1)
        add(cyl(0.012, 0.09, (s * 0.40, y + 0.06, z + 0.27), 'chrome', SILVER, 'y', 10)); add(ball(0.024, (s * 0.40, y + 0.11, z + 0.27), 'trim', BLACK, (1, 0.8, 1.2), 12))
    T((0.34, 0.12, 0.10), (0, y + 0.61, z - 0.385), 'trim', HIDE, (-0.30, 0, 0), 0.04, 3)
    # the panel: a hood in hide over a screen that bends round, and what it shows
    zc = 0.93; r = 0.62; arc = np.linspace(-0.62, 0.62, 25); face = lambda a, h, o=0.0: (math.sin(a) * (r - o), y + 0.10 + h * 0.96, zc - 0.62 + math.cos(a) * (r - o) + h * 0.32)
    hood = grid([[face(a, h, o) for h, o in ((-0.17, 0.0), (-0.02, 0.0), (-0.01, 0.03), (0.17, 0.03), (0.185, 0.045), (0.205, 0.03), (0.215, -0.05), (0.13, -0.16), (0.0, -0.2))] for a in arc], 'trim', HIDE2, angle=35); add(facing(hood, lambda P: np.tile([0, y + 0.13, zc + 0.12], (len(P), 1))))
    def shown(a0, a1, h0, h1, col, o=0.034, n=6):
        p = grid([[face(a, h, o) for h in (h0, h1)] for a in np.linspace(a0, a1, n + 1)], 'glowS', col, angle=80); d = np.array([0, 0.3, -1.0])
        if np.mean(p['N'] @ d) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
        add(p)
    shown(-0.56, 0.56, 0.0, 0.16, (0.10, 0.16, 0.24), 0.032, 20); shown(-0.56, 0.56, 0.0, 0.004, CYAN, 0.035, 20); shown(-0.56, 0.56, 0.156, 0.16, CYAN, 0.035, 20)
    for k in range(11): h = 0.03 + 0.09 * abs(math.sin(k * 1.7 + 0.4)); shown(-0.52 + k * 0.026, -0.505 + k * 0.026, 0.02, 0.02 + h, ROSE if k in (6, 7) else CYAN, 0.036, 1)
    for k in range(5): shown(0.26, 0.26 + 0.09 + 0.15 * abs(math.cos(k * 2.1)), 0.022 + k * 0.026, 0.032 + k * 0.026, (CYAN, WARM, CYAN, ROSE, CYAN)[k], 0.036, 3)
    for k in range(28): a = 2 * math.pi * k / 28; c = (0.052 * math.cos(a), 0.08 + 0.055 * math.sin(a)); shown(c[0] / r - 0.005, c[0] / r + 0.005, c[1] - 0.003, c[1] + 0.003, ROSE if k < 9 else CYAN, 0.036, 1)
    shown(-0.045, 0.045, 0.078, 0.082, WARM, 0.036, 2); shown(-0.17, -0.12, 0.05, 0.11, CYAN, 0.036, 1); shown(0.12, 0.17, 0.05, 0.085, WARM, 0.036, 1)
    add(rod((0, y - 0.05, zc - 0.02), YOKE, 0.022, 'dark', CARBON, 12))

SEAT = (0, 0.56, -0.06); YOKE = (0, 0.80, 0.545)                             # the hips of whoever sits in it; the hub of the yoke
def yoke():
    """The yoke about its hub, facing the one who holds it (-z): two grips, a bar, a small screen."""
    out = [box((0.13, 0.075, 0.03), (0, 0, 0), 'dark', CARBON, (0, 0, 0), 0.012, 2), box((0.10, 0.05, 0.004), (0, 0, -0.016), 'glowS', (0.12, 0.2, 0.3)), box((0.06, 0.006, 0.004), (0, 0.006, -0.018), 'glowS', CYAN), box((0.035, 0.006, 0.004), (-0.01, -0.008, -0.018), 'glowS', ROSE)]
    for s in (1, -1):
        out += [rod((s * 0.05, -0.005, 0), (s * 0.155, -0.01, 0), 0.014, 'dark', CARBON, 10), rod((s * 0.16, -0.055, 0.006), (s * 0.165, 0.055, -0.012), 0.019, 'trim', HIDE2, 12), ball(0.019, (s * 0.165, 0.056, -0.012), 'chrome', SILVER, (1, 0.7, 1), 12), ball(0.019, (s * 0.16, -0.056, 0.006), 'trim', HIDE2, (1, 0.7, 1), 12), ball(0.007, (s * 0.163, 0.035, -0.028), 'glowS', RED if s > 0 else CYAN, (1, 1, 1), 8)]
    return out
def leg(s, front):
    """A leg to stand on, let down (its foot on the ground)."""
    x, z = (0, 1.35) if front else (s * 0.62, -1.15); top = 0.36; f = 0.018
    out = [rod((x, top, z + 0.03), (x, 0.13, z), 0.026, 'chrome', SILVER, 14), rod((x, 0.17, z), (x, 0.05, z - 0.01), 0.017, 'chrome', STEEL, 12), rod((x, 0.33, z - 0.2), (x, 0.14, z - 0.01), 0.013, 'dark', CARBON, 8), box((0.15, 0.03, 0.26), (x, f, z - 0.01), 'dark', DARK, (0, 0, 0), 0.012, 2), box((0.11, 0.012, 0.21), (x, 0.004, z - 0.01), 'trim', BLACK, (0, 0, 0), 0.003, 1), cyl(0.026, 0.07, (x, 0.055, z - 0.01), 'chrome', STEEL, 'x', 12)]
    return out

# ------------------------------------------------------------------ what lies in a corner is darker
def shade(groups, solid, far=0.75, rays=40, least=0.3):
    P = []; F = []; n = 0
    for p in solid:
        if p['mat'] == 'glass': continue
        P += [tuple(v) for v in p['P']]; F += [tuple(int(i) + n for i in t) for t in p['T']]; n += len(p['P'])
    tree = BVHTree.FromPolygons(P, F); k = np.arange(rays) + 0.5; ph = np.arccos(1 - k / rays); th = math.pi * (1 + 5 ** 0.5) * k; dirs = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], axis=1); w = np.cos(ph)
    for p in groups:
        if p['mat'].startswith('glow') or p['mat'] == 'glass': continue
        used = np.unique(p['T']); C = np.ones((len(p['P']), 4), np.float32); key = {}
        for i in used:
            kk = (*np.round(p['P'][i] * 700).astype(int), *np.round(p['N'][i] * 5).astype(int))
            if kk not in key:
                nn = p['N'][i]; nn = nn / (np.linalg.norm(nn) or 1); u = np.cross(nn, (0, 1, 0) if abs(nn[1]) < 0.9 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(nn, u); D = dirs @ np.array([u, v, nn]); o = Vector(p['P'][i] + nn * 0.004); s = 0.0
                for d, q in zip(D, w):
                    h = tree.ray_cast(o, Vector(d), far)[3]
                    if h is not None: s += q * (1 - (h / far) ** 0.7)
                key[kk] = least + (1 - least) * (1 - s / w.sum()) ** 1.25
            C[i, :3] = key[kk]
        p['C'] = C

if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/spacecar-raw.glb'; body = [build(l) for l in (0, 1, 2)]
    for l in (0, 1): shade(body[l], body[l], rays=40 if l == 0 else 24)
    G = {'body0': body[0], 'body1': body[1], 'body2': body[2], 'fan0': fan(), 'steer0': yoke(), 'legf0': leg(0, True), 'legl0': leg(1, False), 'legr0': leg(-1, False)}
    ex = dict(seat=SEAT, steer=YOKE, fan=[PX, PY, 0.17], jet=[PX, PY, PZ1], long=2.8, half=1.5, triangles=[mv.tris(b) for b in body])
    mv.write_glb(path, G, ex); print(ex['triangles'], {k: mv.tris(v) for k, v in G.items()}, os.path.getsize(path))
