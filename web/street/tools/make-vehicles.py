# Models the street's vehicles in Blender's Python API and writes them as GLB: python web/street/tools/make-vehicles.py [kind ...]  (needs Blender as a Python module: pip install bpy; and Pillow)
# All of it is this project's own work: generic, brandless shapes. A body is a cage of cross-sections (front to rear) under a subdivision surface with
# creased edges; wheel arches are cut out of it; lamps, grille, shut lines, seals and trim are laid on the surface by ray casting; the cabin has a floor,
# seats, a dashboard and a steering wheel behind the glass. Three levels of detail per vehicle, parts split by material (see vehicles.js).
# Axes as in three.js: x to the vehicle's left, y up, z forward; the origin is on the ground under the middle of the body.
import bpy, bmesh, numpy as np, json, struct, math, sys, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models', 'vehicles')
WHITE, BLACK, DARK, RUBBER = (1, 1, 1), (0.035, 0.037, 0.04), (0.1, 0.105, 0.11), (0.05, 0.05, 0.052)
SILVER, STEEL, GLASS, AMBER, RED = (0.78, 0.8, 0.82), (0.3, 0.31, 0.33), (0.1, 0.13, 0.15), (0.95, 0.5, 0.08), (0.75, 0.05, 0.04)

# ------------------------------------------------------------------ meshes to arrays
def arrays(me, angle=38):
    """A mesh as corners: positions, normals, triangles of corner numbers, and each triangle's material slot."""
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle)); me.calc_loop_triangles()
    nl = len(me.loops); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn)
    nt = len(me.loop_triangles); tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl); tm = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', tm)
    return co[vi], cn.reshape(-1, 3).copy(), tl.reshape(-1, 3), tm

def part(me, mat, col, angle=38, keep=None, M=None):
    P, N, T, tm = arrays(me, angle); bpy.data.meshes.remove(me)
    if keep is not None: T = T[tm == keep]
    if M is not None: M = np.array(M); P = P @ M[:3, :3].T + M[:3, 3]; N = N @ np.linalg.inv(M[:3, :3]); N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
    return dict(P=P, N=N, T=T, mat=mat, col=col)

def pydata(verts, faces):
    me = bpy.data.meshes.new('m'); me.from_pydata([tuple(v) for v in verts], [], faces); me.update(); return me

def bm_mesh(fn, fix=True):
    bm = bmesh.new(); fn(bm)
    if fix: bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free(); return me

def TRS(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    from mathutils import Euler
    return Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))

def box(size, loc, mat, col, rot=(0, 0, 0), bevel=0, seg=2):
    def f(bm):
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect='EDGES')
        bmesh.ops.transform(bm, matrix=TRS(loc, rot), verts=bm.verts[:])
    return part(bm_mesh(f), mat, col, 50)

def cyl(r, depth, loc, mat, col, axis='x', seg=16, r2=None, rot=None):
    R = rot if rot is not None else {'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0), 'z': (0, 0, 0)}[axis]
    return part(bm_mesh(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth, matrix=TRS(loc, R))), mat, col, 50)

def ball(r, loc, mat, col, scale=(1, 1, 1), seg=12, rot=(0, 0, 0)):
    return part(bm_mesh(lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(4, seg * 2 // 3), radius=r, matrix=TRS(loc, rot, scale))), mat, col, 80)

def rod(a, b, r, mat, col, seg=8):
    a, b = Vector(a), Vector(b); d = b - a; q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return part(bm_mesh(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length, matrix=Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4())), mat, col, 50)

def grid(pts, mat, col, wrap_u=False, wrap_v=False, angle=38, fix=False):
    """A sheet through pts[u][v]."""
    nu, nv = len(pts), len(pts[0]); verts = [p for row in pts for p in row]; faces = []
    for i in range(nu if wrap_u else nu - 1):
        for j in range(nv if wrap_v else nv - 1):
            a, b, c, d = i * nv + j, i * nv + (j + 1) % nv, ((i + 1) % nu) * nv + (j + 1) % nv, ((i + 1) % nu) * nv + j; faces.append((a, b, c, d))
    me = pydata(verts, faces)
    if fix:
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
    return part(me, mat, col, angle)

def lathe(profile, seg, mat, col, angle=38):
    """Turned round the x axis: profile of (x, r), outward normals when x runs up along the outside."""
    return grid([[(x, r * math.cos(a), r * math.sin(a)) for x, r in profile] for a in [2 * math.pi * k / seg for k in range(seg)]], mat, col, wrap_u=True, angle=angle)

def torus(R, r, loc, mat, col, rot=(0, 0, 0), seg=24, tube=8, scale=(1, 1, 1)):
    p = grid([[((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)) for b in [2 * math.pi * k / tube for k in range(tube)]] for a in [2 * math.pi * k / seg for k in range(seg)]], mat, col, True, True, 80)
    M = np.array(TRS(loc, rot, scale)); p['P'] = p['P'] @ M[:3, :3].T + M[:3, 3]; p['N'] = p['N'] @ np.linalg.inv(M[:3, :3]); p['N'] /= np.linalg.norm(p['N'], axis=1, keepdims=True); return p

def moved(p, M):
    M = np.array(M); q = dict(p); q['P'] = p['P'] @ M[:3, :3].T + M[:3, 3]; n = p['N'] @ np.linalg.inv(M[:3, :3]); q['N'] = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
    if np.linalg.det(M[:3, :3]) < 0: q['T'] = p['T'][:, ::-1]
    return q

def tris(parts): return sum(len(p['T']) for p in parts)

# ------------------------------------------------------------------ the body
def ring(st, S):
    z, w, yb, belt, top, cab = st[:6]; o = st[6] if len(st) > 6 else {}
    bf, ro, ri, d6, d7 = (o.get(k, S.get(k, v)) for k, v in (('bf', 0.95), ('ro', 0.8), ('ri', 0.73), ('d6', 0.1), ('d7', 0.04)))
    low = [(0, yb), (w * 0.78, yb), (w * 0.97, yb + 0.05), (w, yb + (belt - yb) * 0.42), (w * (bf + 1) / 2 + 0.004, belt - 0.1), (w * bf, belt)]
    if cab: up = [(w * ro, top - d6), (w * ri, top - d7), (w * ri * 0.55, top - 0.008), (0, top)]
    else: up = [(w * (bf - 0.045), belt + (top - belt) * 0.5), (w * (bf - 0.11), belt + (top - belt) * 0.78), (w * 0.45, top - 0.003), (0, top)]
    return low + up

def body(S, level, ratio=None):
    st = S['stations']; verts = []; faces = []; fmat = []; n = 18
    for s in st:
        r = ring(s, S); full = [r[0]] + r[1:9] + [r[9]] + [(-x, y) for x, y in reversed(r[1:9])]; verts += [(x, y, s[0]) for x, y in full]
    band = lambda p: p if p < 9 else 17 - p
    for k in range(len(st) - 1):
        seg = st[k][6].get('seg', 'body') if len(st[k]) > 6 else 'body'
        for p in range(n):
            b = band(p); a0, a1 = k * n + p, k * n + (p + 1) % n; faces.append((a0, a1, a1 + n, a0 + n))
            m = 2 if b <= 1 else 0
            if seg in ('ws', 'rs') and b in (5, 7, 8): m = 1
            if seg == 'cab' and b == 5: m = 1
            if seg == 'rs2' and b in (7, 8): m = 1
            if seg == 'open' and b >= 6: m = 4
            if seg == 'open5' and b >= 5: m = 4
            fmat.append(m)
    faces.append(tuple(range(n))); fmat.append(0); faces.append(tuple(range((len(st) - 1) * n, len(st) * n))); fmat.append(0)
    me = pydata(verts, faces); me.polygons.foreach_set('material_index', fmat)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); cl = bm.edges.layers.float.new('crease_edge'); bm.verts.ensure_lookup_table()
    for e in bm.edges:
        i, j = sorted((e.verts[0].index, e.verts[1].index)); ki, pi, kj, pj = i // n, i % n, j // n, j % n
        if ki == kj:                                                     # along a section
            o = st[ki][6] if len(st[ki]) > 6 else {}
            if 'cr' in o and min(band(pi), band(pj)) >= o.get('crfrom', 5): e[cl] = o['cr']
            if 'crall' in o: e[cl] = o['crall']
        elif pi == pj:                                                   # along the body
            r = pi if pi <= 9 else 18 - pi
            if r == 5: e[cl] = S.get('beltcr', 0.35)
            if r == 2: e[cl] = 0.5
            if r in (6, 7) and st[ki][5] and st[kj][5]: e[cl] = S.get('railcr', 0.3)
    bm.to_mesh(me); bm.free()
    for _ in range(5): me.materials.append(bpy.data.materials.new('m'))
    ob = bpy.data.objects.new('body', me); bpy.context.scene.collection.objects.link(ob)
    if level: ob.modifiers.new('s', 'SUBSURF').levels = level
    # the wheel arches: cylinders across the body, whose walls stay as the dark of the wheel housing
    def cut(bm):
        for z in S['axles']:
            for s in (1, -1): bmesh.ops.create_cone(bm, cap_ends=True, segments=36 if level > 1 else 20 if level else 12, radius1=S['R'] + S.get('gap', 0.05), radius2=S['R'] + S.get('gap', 0.05), depth=0.9, matrix=TRS((s * (S['track'] - S['tw'] / 2 - 0.05 + 0.45), S['R'] + 0.012, z), (0, math.pi / 2, 0)))
        for f in bm.faces: f.material_index = 3
    cm = bm_mesh(cut)
    for _ in range(5): cm.materials.append(bpy.data.materials.new('m'))
    co = bpy.data.objects.new('cut', cm); bpy.context.scene.collection.objects.link(co)
    b = ob.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = co; b.solver = 'EXACT'
    if ratio: ob.modifiers.new('d', 'DECIMATE').ratio = ratio
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob); bpy.data.objects.remove(co); return out

class Surface:
    """The finished body, to lay things on."""
    def __init__(self, me, h):
        self.h = h; bm = bmesh.new(); bm.from_mesh(me); self.bvh = BVHTree.FromBMesh(bm); bm.free()
    def hit(self, o, d):
        d = Vector(d).normalized(); loc, nrm, idx, dist = self.bvh.ray_cast(Vector(o), d); return (np.array(loc), np.array(nrm), np.array(d)) if loc is not None else None
    def view(self, v, a, b, skew=0.0):
        """A ray for the point (a, b) of a drawing seen from the front, the rear, a side or the top."""
        if v in ('front', 'rear'):
            for k in range(12):
                x = a * (1 - 0.04 * k); h = self.hit((x + skew * np.sign(a) * (9 - self.h), b, 9 if v == 'front' else -9), (-skew * np.sign(a), 0, -1 if v == 'front' else 1))
                if h is not None: return h
            return None
        if v == 'left': return self.hit((5, b, a), (-1, 0, 0))
        if v == 'right': return self.hit((-5, b, a), (1, 0, 0))
        return self.hit((a, 6, b), (0, -1, 0))
    def patch(self, v, corners, mat, col, nu=6, nv=4, off=0.004, skew=0.0, angle=60):
        """A four-cornered piece of the drawing, laid on the body. corners: (a, b) at u0v0, u1v0, u1v1, u0v1."""
        c = np.array(corners, float); pts = []; nrm = []
        for i in range(nu + 1):
            row = []
            for j in range(nv + 1):
                u, t = i / nu, j / nv; q = (c[0] * (1 - u) + c[1] * u) * (1 - t) + (c[3] * (1 - u) + c[2] * u) * t; h = self.view(v, q[0], q[1], skew)
                if h is None: return None
                row.append(h[0] + h[1] * off); nrm.append(h[1])
            pts.append(row)
        p = grid(pts, mat, col, angle=angle); want = np.mean(nrm, axis=0)
        if np.mean(p['N'] @ want) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
        return p
    def line(self, v, pts, width, mat, col, off=0.003, step=0.05, skew=0.0):
        """A ribbon along a line of the drawing."""
        pts = np.array(pts, float); fine = []
        for a, b in zip(pts[:-1], pts[1:]):
            k = max(1, int(np.linalg.norm(b - a) / step)); fine += [a + (b - a) * i / k for i in range(k)]
        fine.append(pts[-1]); hits = [self.view(v, q[0], q[1], skew) for q in fine]; hits = [h for h in hits if h is not None]
        if len(hits) < 2: return None
        C = np.array([h[0] for h in hits]); Nn = np.array([h[1] for h in hits]); Tn = np.gradient(C, axis=0); S_ = np.cross(Tn, Nn); S_ /= np.maximum(1e-9, np.linalg.norm(S_, axis=1, keepdims=True))
        rows = [[tuple(C[i] + Nn[i] * off - S_[i] * width / 2), tuple(C[i] + Nn[i] * off + S_[i] * width / 2)] for i in range(len(C))]
        p = grid(rows, mat, col, angle=60)
        if np.mean(np.sum(p['N'] * np.repeat(Nn, 2, axis=0)[:len(p['N'])], axis=1)) < 0 if len(p['N']) == len(Nn) * 2 else np.mean(p['N'] @ Nn.mean(axis=0)) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
        return p

def seals(P, N, T, tm, width=0.016, off=0.003):
    """A dark seal along every edge where glass meets the body."""
    key = lambda v: tuple(np.round(v * 2000).astype(int)); edges = {}
    for t, m in zip(T, tm):
        if m not in (0, 1): continue
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            k = tuple(sorted((key(P[a]), key(P[b])))); edges.setdefault(k, []).append((m, a, b))
    V = []; F = []; NN = []
    for k, use in edges.items():
        if {u[0] for u in use} != {0, 1}: continue
        _, a, b = use[0]; n = N[a] + N[b] + N[use[1][1]] + N[use[1][2]]; n /= np.linalg.norm(n) or 1; e = P[b] - P[a]; s = np.cross(e, n); s /= np.linalg.norm(s) or 1; i = len(V)
        V += [P[a] + n * off - s * width / 2 - e * 0.08, P[b] + n * off - s * width / 2 + e * 0.08, P[b] + n * off + s * width / 2 + e * 0.08, P[a] + n * off + s * width / 2 - e * 0.08]; NN += [n] * 4; F += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
    if not V: return None
    V = np.array(V, np.float32); NN = np.array(NN, np.float32); F = np.array(F)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); flip = np.sum(fn * NN[F[:, 0]], axis=1) < 0; F[flip] = F[flip][:, ::-1]
    return dict(P=V, N=NN, T=F, mat='trim', col=BLACK)

# ------------------------------------------------------------------ wheels
def wheel(R, tw, lod, steel=False):
    """A wheel on the x axis, its outer face towards +x."""
    h = tw / 2; rr = R * (0.6 if steel else 0.63); out = []
    if lod == 0:
        prof = [(-h * 0.78, rr - 0.004), (-h * 0.96, rr + 0.02), (-h * 1.03, R * 0.84), (-h * 0.97, R * 0.955), (-h * 0.82, R)]
        for g in (-0.5, 0, 0.5): prof += [(h * g - 0.011, R), (h * g - 0.009, R - 0.011), (h * g + 0.009, R - 0.011), (h * g + 0.011, R)]
        prof += [(h * 0.82, R), (h * 0.97, R * 0.955), (h * 1.03, R * 0.84), (h * 0.96, rr + 0.02), (h * 0.78, rr - 0.004)]
        out.append(lathe(prof, 44, 'trim', RUBBER, 30))
        out.append(lathe([(-h * 0.8, rr), (h * 0.78, rr), (h * 0.86, rr + 0.012), (h * 0.9, rr + 0.004), (h * 0.84, rr - 0.012)], 32, 'chrome', SILVER, 40)); out.append(lathe([(h * 0.84, rr - 0.012), (h * 0.5, rr - 0.02), (-h * 0.6, rr - 0.03)], 32, 'trim', (0.2, 0.2, 0.21), 40))
        out.append(cyl(rr - 0.02, 0.01, (-h * 0.55, 0, 0), 'trim', BLACK, seg=20))                                       # the back of the wheel
        out.append(cyl(rr * 0.86, 0.022, (h * 0.12, 0, 0), 'trim', (0.33, 0.33, 0.35), seg=28)); out.append(cyl(rr * 0.4, 0.05, (h * 0.14, 0, 0), 'trim', (0.16, 0.16, 0.17), seg=16))   # brake disc and its bell
        if steel:
            out.append(lathe([(h * 0.5, rr - 0.02), (h * 0.2, rr * 0.8), (h * 0.25, rr * 0.5), (h * 0.62, rr * 0.42), (h * 0.66, rr * 0.2), (h * 0.66, 0.001)], 24, 'trim', (0.46, 0.47, 0.49), 40))
            for k in range(8): a = 2 * math.pi * k / 8; out.append(cyl(0.016, 0.03, (h * 0.66, rr * 0.33 * math.cos(a), rr * 0.33 * math.sin(a)), 'chrome', STEEL, seg=6))
            for k in range(8): a = 2 * math.pi * (k + 0.5) / 8; out.append(cyl(0.03, 0.012, (h * 0.235, rr * 0.66 * math.cos(a), rr * 0.66 * math.sin(a)), 'trim', BLACK, seg=8))
        else:
            for k in range(5):                                                                                            # five split spokes, dished towards the hub
                a = 2 * math.pi * k / 5
                for da in (-0.2, 0.2):
                    r0, r1 = 0.05, rr - 0.012; a0, a1 = a + da * 0.35, a + da; p0 = np.array((h * 0.52, r0 * math.cos(a0), r0 * math.sin(a0))); p1 = np.array((h * 0.72, r1 * math.cos(a1), r1 * math.sin(a1))); d = p1 - p0; L = np.linalg.norm(d)
                    q = Vector((0, 0, 1)).rotation_difference(Vector(d / L)); M = Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4() @ Matrix.Rotation(-a, 4, 'Z')
                    def f(bm, M=M, L=L):
                        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((0.034, 0.028, L, 1))); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.007, segments=1, affect='EDGES'); bmesh.ops.transform(bm, matrix=M, verts=bm.verts[:])
                    out.append(part(bm_mesh(f), 'chrome', SILVER, 50))
            out.append(lathe([(h * 0.4, 0.075), (h * 0.56, 0.07), (h * 0.62, 0.045), (h * 0.63, 0.001)], 16, 'chrome', SILVER, 50))
            for k in range(5): a = 2 * math.pi * (k + 0.5) / 5; out.append(cyl(0.011, 0.02, (h * 0.58, 0.052 * math.cos(a), 0.052 * math.sin(a)), 'chrome', STEEL, seg=6))
    else:
        seg = 18 if lod == 1 else 10
        out.append(lathe([(-h, rr), (-h, R * 0.93), (-h * 0.8, R), (h * 0.8, R), (h, R * 0.93), (h, rr), (h * 0.55, rr * 0.9)], seg, 'trim', RUBBER, 50))
        out.append(lathe([(h * 0.55, rr * 0.9), (h * 0.7, rr * 0.3), (h * 0.7, 0.001)], seg, 'chrome' if lod == 1 else 'trim', (0.6, 0.62, 0.64) if steel or lod == 2 else SILVER, 50))
        if lod == 1:
            out.append(cyl(rr * 0.9, 0.01, (-h * 0.5, 0, 0), 'trim', BLACK, seg=seg))
            if not steel:
                for k in range(5): a = 2 * math.pi * (k + 0.5) / 5; out.append(box((0.01, rr * 0.5, rr * 0.36), (h * 0.66, rr * 0.55 * math.cos(a), rr * 0.55 * math.sin(a)), 'trim', DARK, (a - math.pi / 2, 0, 0)))
    return out

# ------------------------------------------------------------------ the body, second manner: from profile curves
def pchip(pts):
    """A smooth line through (z, value) points that never overshoots them."""
    pts = sorted(pts); pts = [p for k, p in enumerate(pts) if k == 0 or p[0] - pts[k - 1][0] > 1e-6]; x = np.array([p[0] for p in pts], float); y = np.array([p[1] for p in pts], float); h = np.diff(x); d = np.diff(y) / h; m = np.zeros(len(x)); m[0], m[-1] = d[0], d[-1]
    for k in range(1, len(x) - 1):
        if d[k - 1] * d[k] > 0: w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]; m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])
    def f(z):
        z = min(max(z, x[0]), x[-1]); k = int(min(len(x) - 2, max(0, np.searchsorted(x, z) - 1))); t = (z - x[k]) / h[k]
        return (2 * t ** 3 - 3 * t ** 2 + 1) * y[k] + (t ** 3 - 2 * t ** 2 + t) * h[k] * m[k] + (-2 * t ** 3 + 3 * t ** 2) * y[k + 1] + (t ** 3 - t ** 2) * h[k] * m[k + 1]
    return f

def stations2(S):
    """Where the sections stand, front to rear: [z, cabin?, what the stretch behind it is, crease]."""
    h = S['L'] / 2; out = []
    for dz in (0, 0.03, 0.085, 0.17, 0.3): out.append([h - dz, 0, 'body', 0.0])
    out.append([S['cowl'], 0, 'ws', S.get('cowlcr', 0.8)]); out.append([S['header'], 1, 'cab', 0.5])
    for pz in S.get('pillars', []): out += [[pz + 0.05, 1, 'pillar', 0], [pz - 0.05, 1, 'cab', 0]]
    for a, b in S.get('solid', []): out += [[a, 1, 'solid', 0], [b, 1, 'cab', 0]]
    out.append([S['rearz'], 1, S.get('rsseg', 'rs'), 0.5]); out.append([S['deck'], 0, 'body', 0.8])
    for dz in (0.3, 0.17, 0.085, 0.03, 0): out.append([-h + dz, 0, 'body', 0.0])
    out = sorted([o for o in out if not (o[2] == 'body' and o[3] == 0 and (S['cowl'] + 0.12 > o[0] > S['deck'] - 0.12))], key=lambda o: -o[0]); full = []
    for a, b in zip(out[:-1], out[1:]):
        full.append(a); gap = a[0] - b[0]
        if a[2] not in ('ws', 'rs', 'rs2', 'pillar') and gap > 0.3:
            n = int(gap / 0.24)
            for i in range(1, n + 1): full.append([a[0] - gap * i / (n + 1), a[1], a[2], 0.0])
    full.append(out[-1]); return full

def ring2(S, z, cab):
    w = S['wf'](z); bot = S['botf'](z); belt = S['beltf'](z); top = S['topf'](z); fl = S['flare'] * sum(math.exp(-((z - a) / 0.34) ** 2) for a in S['axles']); k = w / S['w']
    low = [(0, bot + 0.02), (w * 0.7, bot + 0.02), (w * 0.9, bot), (w * 0.95 + fl * 0.3, bot + 0.1), (w * 0.968 + fl, bot + (belt - bot) * 0.3), (w + fl, bot + (belt - bot) * 0.62), (w * 0.988 + fl * 0.7, belt - 0.085), (w * 0.925, belt)]   # sill, the line above it, the widest, the shoulder, the belt
    if cab: r = S['rail'] * k; up = [(r, top - S.get('d8', 0.085)), (r - 0.055, top - 0.03), (r * 0.5, top - 0.006), (0, top)]
    else: up = [(w * 0.86, belt + 0.002), (w * 0.76, belt + (top - belt) * 0.45), (w * 0.42, belt + (top - belt) * 0.9), (0, top)]
    return low + up

def cage2(S, level):
    """The body before anything is cut out of it, as a mesh under a subdivision surface."""
    st = stations2(S); n = 22; verts = []; faces = []; fmat = []; band = lambda p: p if p < 11 else 21 - p; h = S['L'] / 2
    for z, cab, seg, cr in st:
        r = ring2(S, z, cab); verts += [(x, y, z) for x, y in [r[0]] + r[1:11] + [r[11]] + [(-x, y) for x, y in reversed(r[1:11])]]
    for k in range(len(st) - 1):
        seg = st[k][2]
        for p in range(n):
            b = band(p); a0, a1 = k * n + p, k * n + (p + 1) % n; faces.append((a0, a1, a1 + n, a0 + n)); m = 2 if b <= 1 or (b == 2 and S.get('clad')) else 0
            if seg in ('ws', 'rs') and b in (7, 9, 10): m = 1
            if seg == 'rs2' and b in (9, 10): m = 1
            if seg == 'cab' and b == 7: m = 1
            if seg == 'pillar' and b == 7 and S.get('gloss', True): m = 5
            if seg == 'cab' and b in (9, 10) and S.get('glassroof') and S['glassroof'][0] > st[k][0] > S['glassroof'][1]: m = 5
            fmat.append(m)
    faces.append(tuple(range(n))); fmat.append(0); faces.append(tuple(range((len(st) - 1) * n, len(st) * n))); fmat.append(0)
    me = pydata(verts, faces); me.polygons.foreach_set('material_index', fmat); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); cl = bm.edges.layers.float.new('crease_edge'); bm.verts.ensure_lookup_table()
    for e in bm.edges:
        i, j = sorted((e.verts[0].index, e.verts[1].index)); ki, pi, kj, pj = i // n, i % n, j // n, j % n
        if ki == kj:
            if st[ki][3] and min(band(pi), band(pj)) >= 7: e[cl] = st[ki][3]
        elif pi == pj:
            r = pi if pi <= 11 else 22 - pi; zm = (st[ki][0] + st[kj][0]) / 2; fade = max(0.0, 1 - (abs(zm) / (h * 0.86)) ** 4)
            if r == 6: e[cl] = S.get('shoulder', 0.88) * fade
            if r == 7: e[cl] = 0.45 * fade
            if r == 2: e[cl] = 0.6 * fade
            if r == 4: e[cl] = S.get('lowline', 0.7) * fade
            if r in (8, 9) and st[ki][1] and st[kj][1]: e[cl] = 0.35
    bm.to_mesh(me); bm.free()
    for _ in range(9): me.materials.append(bpy.data.materials.new('m'))
    ob = bpy.data.objects.new('body', me); bpy.context.scene.collection.objects.link(ob)
    if level: ob.modifiers.new('s', 'SUBSURF').levels = level
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    for _ in range(9): out.materials.append(bpy.data.materials.new('m'))
    return out

class Cutter:
    """Pieces to take out of the body: each a slab that follows the surface, from a little before it to a depth behind it. What is left of its walls keeps the slab's material."""
    def __init__(self, surf): self.surf = surf; self.V = []; self.F = []; self.M = []
    def slab(self, v, pts, depth, mat, skew=0.0, front=0.04):
        """pts: a grid [u][v] of points of the drawing."""
        nu, nv = len(pts), len(pts[0]); P = []; base = len(self.V)
        for row in pts:
            for a, b in row:
                h = self.surf.view(v, a, b, skew)
                if h is None: return False
                P.append((h[0], h[2]))
        self.V += [tuple(p - d * front) for p, d in P] + [tuple(p + d * depth) for p, d in P]; q = lambda i, j, back: base + (nu * nv if back else 0) + i * nv + j
        for i in range(nu - 1):
            for j in range(nv - 1): self.F += [(q(i, j, 0), q(i + 1, j, 0), q(i + 1, j + 1, 0), q(i, j + 1, 0)), (q(i, j, 1), q(i, j + 1, 1), q(i + 1, j + 1, 1), q(i + 1, j, 1))]
        for i in range(nu - 1): self.F += [(q(i, 0, 0), q(i, 0, 1), q(i + 1, 0, 1), q(i + 1, 0, 0)), (q(i, nv - 1, 0), q(i + 1, nv - 1, 0), q(i + 1, nv - 1, 1), q(i, nv - 1, 1))]
        for j in range(nv - 1): self.F += [(q(0, j, 0), q(0, j + 1, 0), q(0, j + 1, 1), q(0, j, 1)), (q(nu - 1, j, 0), q(nu - 1, j, 1), q(nu - 1, j + 1, 1), q(nu - 1, j + 1, 0))]
        self.M += [mat] * (len(self.F) - len(self.M)); return True
    def quad(self, v, corners, depth, mat, nu=6, nv=3, skew=0.0):
        c = np.array(corners, float); return self.slab(v, [[tuple((c[0] * (1 - i / nu) + c[1] * i / nu) * (1 - j / nv) + (c[3] * (1 - i / nu) + c[2] * i / nu) * j / nv) for j in range(nv + 1)] for i in range(nu + 1)], depth, mat, skew)
    def groove(self, v, line, width=0.012, depth=0.016, mat=7, step=0.07):
        pts = np.array(line, float); fine = []
        for a, b in zip(pts[:-1], pts[1:]):
            k = max(1, int(np.linalg.norm(b - a) / step)); fine += [a + (b - a) * i / k for i in range(k)]
        fine.append(pts[-1]); fine = np.array(fine); t = np.gradient(fine, axis=0); t /= np.maximum(1e-9, np.linalg.norm(t, axis=1, keepdims=True)); nrm = np.stack([-t[:, 1], t[:, 0]], axis=1)
        return self.slab(v, [[tuple(p - q * width / 2), tuple(p + q * width / 2)] for p, q in zip(fine, nrm)], depth, mat, 0.0, 0.02)
    def apply(self, me, S, level):
        ob = bpy.data.objects.new('body', me); bpy.context.scene.collection.objects.link(ob); extra = []
        def arches(bm):
            for z in S['axles']:
                for s in (1, -1): bmesh.ops.create_cone(bm, cap_ends=True, segments=40 if level > 1 else 20, radius1=S['R'] + S['gap'], radius2=S['R'] + S['gap'], depth=0.9, matrix=TRS((s * (S['track'] - S['tw'] / 2 - 0.06 + 0.45), S['R'] + 0.01, z), (0, math.pi / 2, 0)))
            for f in bm.faces: f.material_index = 3
        jobs = [bm_mesh(arches)]
        if self.F:
            cm = pydata(self.V, self.F); cm.polygons.foreach_set('material_index', self.M); bm = bmesh.new(); bm.from_mesh(cm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(cm); bm.free(); jobs.append(cm)
        for cm in jobs:
            for _ in range(9): cm.materials.append(bpy.data.materials.new('m'))
            co = bpy.data.objects.new('cut', cm); bpy.context.scene.collection.objects.link(co); extra.append(co); b = ob.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = co; b.solver = 'EXACT'; b.use_self = True
        out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
        for co in extra: bpy.data.objects.remove(co)
        return out

def decimated(me, ratio):
    ob = bpy.data.objects.new('d', me); bpy.context.scene.collection.objects.link(ob); ob.modifiers.new('d', 'DECIMATE').ratio = ratio
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); return out

def bowl(c, n, r, mat, col, seg=12):
    """A reflector: half a sphere that opens towards n."""
    n = np.array(n, float); n /= np.linalg.norm(n); u = np.cross(n, (0, 1, 0)); u /= np.linalg.norm(u); v = np.cross(n, u); pts = [[tuple(np.array(c) + r * (math.cos(f) * (math.cos(t) * u + math.sin(t) * v) - math.sin(f) * n * 0.7)) for f in np.linspace(0, math.pi / 2, 5)] for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    p = grid(pts, mat, col, wrap_u=True, angle=80)
    if np.mean(p['N'] @ n) < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
    return p

def flat(c, n, w, h, mat, col, uv=False):
    """An upright rectangle facing n."""
    n = np.array(n, float); n[1] *= 0.5; n /= np.linalg.norm(n); r = np.cross((0, 1, 0), n); r /= np.linalg.norm(r); u = np.cross(n, r); c = np.array(c); P = np.array([c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2], np.float32)
    p = dict(P=P, N=np.tile(n.astype(np.float32), (4, 1)), T=np.array([(0, 1, 2), (0, 2, 3)]), mat=mat, col=col)
    if uv: p['UV'] = np.array([(0, 1), (1, 1), (1, 0), (0, 0)], np.float32)
    return p

def details2(S, lod, surf, cut, out):
    """Everything on and in the body of the second manner. With `cut`, what is to be taken out of it is drawn; otherwise what is put in and on."""
    add = lambda p: out.append(p) if p is not None else None; w = S['w']; h = S['L'] / 2; f = S['front']; r = S['rear']; off = (0.0015, 0.012, 0.035)[lod]; fine = lod == 0
    Lf = lambda s: [(s * f['lamp'][0][0], f['lamp'][0][1]), (s * f['lamp'][1][0], f['lamp'][1][1]), (s * f['lamp'][2][0], f['lamp'][2][1]), (s * f['lamp'][3][0], f['lamp'][3][1])]
    Lr = lambda s: [(s * r['lamp'][0][0], r['lamp'][0][1]), (s * r['lamp'][1][0], r['lamp'][1][1]), (s * r['lamp'][2][0], r['lamp'][2][1]), (s * r['lamp'][3][0], r['lamp'][3][1])]
    sub = lambda c, u0, u1, v0, v1: [tuple((np.array(c[0]) * (1 - u) + np.array(c[1]) * u) * (1 - t) + (np.array(c[3]) * (1 - u) + np.array(c[2]) * u) * t) for u, t in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
    fs, rs = f.get('skew', 0.35), r.get('skew', 0.35)
    if cut is not None:
        for s in (1, -1): cut.quad('front', Lf(s), 0.05, 6, 8, 3, fs); cut.quad('rear', Lr(s), 0.04, 8, 8, 3, rs)
        for x0, x1, y0, y1 in f.get('grilles', []): cut.quad('front', [(-x0, y0), (x0, y0), (x1, y1), (-x1, y1)], 0.035, 2, 12, 3)
        for v, o in (('front', f), ('rear', r)): cut.quad(v, [(-0.27, o['plate'] - 0.07), (0.27, o['plate'] - 0.07), (0.27, o['plate'] + 0.07), (-0.27, o['plate'] + 0.07)], 0.014, 0, 4, 2)
        for v in ('left', 'right'):
            for line in S.get('shut', []): cut.groove(v, line)
        for line in S.get('toplines', []): cut.groove('top', line)
        for line in r.get('lines', []): cut.groove('rear', line)
        for v, corners, depth, mat in S.get('cuts', []): cut.quad(v, corners, depth, mat, 6, 8)   # such as the bed of a pickup
        return
    lamp = lambda v, c, mat, col, a=1.0, o=off, n=(8, 3), sk=0.35: (lambda p: (p.update(a=a) or p) if p is not None else None)(surf.patch(v, c, mat, col, n[0] if fine else 2, n[1] if fine else 1, o, sk))
    for s in (1, -1):
        if fine:
            add(lamp('front', Lf(s), 'glass', (0.9, 0.95, 1.0), 0.16, 0.0005, sk=fs)); add(lamp('front', sub(Lf(s), 0.03, 0.97, 0.78, 0.93), 'lampF', (1, 1, 1), 1, -0.014, (8, 1), fs))                       # the lens, a strip of light under its upper edge
            add(lamp('front', sub(Lf(s), 0.8, 0.97, 0.1, 0.4), 'trim', AMBER, 1, -0.02, (2, 1), fs))
            for u in f.get('eyes', (0.3, 0.6)):
                c = np.mean(sub(Lf(s), u - 0.01, u + 0.01, 0.36, 0.4), axis=0); hgt = abs(Lf(s)[3][1] - Lf(s)[0][1]); hit = surf.view('front', c[0], c[1], fs)
                if hit is not None: add(bowl(hit[0] - hit[2] * 0.012, -hit[2], hgt * 0.36, 'chrome', (0.75, 0.77, 0.8))); add(ball(hgt * 0.17, tuple(hit[0] - hit[2] * (0.012 + hgt * 0.16)), 'lampF', (1, 1, 1), (1, 1, 1), 8))
            add(lamp('rear', Lr(s), 'glass', (0.75, 0.03, 0.03), 0.62, 0.0005, sk=rs))
            for v0, v1 in ((0.62, 0.86), (0.16, 0.36)): add(lamp('rear', sub(Lr(s), 0.05, 0.95 if v0 > 0.5 else 0.6, v0, v1), 'lampB', (1, 1, 1), 1, -0.016, (6, 1), rs))
            add(lamp('rear', sub(Lr(s), 0.66, 0.95, 0.14, 0.4), 'trim', AMBER, 1, -0.02, (2, 1), rs)); add(lamp('rear', sub(Lr(s), 0.05, 0.3, 0.14, 0.4), 'trim', (0.9, 0.9, 0.88), 1, -0.03, (2, 1), rs))
        else:
            add(lamp('front', Lf(s), 'lampF', (1, 1, 1), sk=fs)); add(lamp('rear', Lr(s), 'lampB', (1, 1, 1), sk=rs))
    for x0, x1, y0, y1 in f.get('grilles', []):
        if not fine:
            if lod == 1: add(surf.patch('front', [(-x0, y0), (x0, y0), (x1, y1), (-x1, y1)], 'trim', (0.03, 0.03, 0.033), 2, 1, off))
            continue
        n = max(2, int(round((y1 - y0) / 0.028)))
        for k in range(n): t = (k + 0.5) / n; xx = x0 + (x1 - x0) * t; add(surf.line('front', [(-xx + 0.015, y0 + (y1 - y0) * t), (xx - 0.015, y0 + (y1 - y0) * t)], 0.011, 'glass' if f.get('gloss') else 'trim', (0.02, 0.02, 0.022) if f.get('gloss') else (0.1, 0.1, 0.105), -0.014, 0.06))
        if f.get('bright'): add(surf.line('front', [(-x0, y0), (x0, y0), (x1, y1), (-x1, y1), (-x0, y0)], 0.012, 'chrome', SILVER, 0.002, 0.05))
    for fx, fy in f.get('fog', []):
        for s in (1, -1):
            if fine: add(surf.patch('front', [(s * fx, fy), (s * (fx + 0.13), fy + 0.004), (s * (fx + 0.13), fy + 0.024), (s * fx, fy + 0.02)], 'lampF', (1, 1, 1), 2, 1, 0.003, 0.2))
    for v, o in (('front', f), ('rear', r)):
        if 'dark' in o and lod < 2:
            x0, y0, y1 = o['dark']; add(surf.patch(v, [(-x0, y0), (x0, y0), (x0 * 0.94, y1), (-x0 * 0.94, y1)], 'trim', (0.04, 0.04, 0.045), 10 if fine else 2, 2 if fine else 1, 0.004 if fine else off))
        hit = surf.view(v, 0, o['plate'])
        if hit is not None and lod < 2: add(flat(hit[0] + hit[1] * (-0.008 if fine else off), hit[1], 0.48, 0.105, 'plate', (1, 1, 1), True))
    for s, v in ((1, 'left'), (-1, 'right')):
        if fine:
            for hz, hy in S.get('handles', []):
                hit = surf.view(v, hz, hy)
                if hit is not None: add(box((0.02, 0.026, 0.19), tuple(hit[0] + hit[1] * 0.012), 'chrome' if S.get('bright') else 'paint', SILVER if S.get('bright') else WHITE, (0, 0, 0), 0.009, 2)); add(surf.patch(v, [(hz - 0.11, hy - 0.03), (hz + 0.11, hy - 0.03), (hz + 0.11, hy + 0.03), (hz - 0.11, hy + 0.03)], 'trim', (0.025, 0.025, 0.028), 2, 1, 0.0015))
            if S.get('bright'): add(surf.line(v, S['beltline'], 0.016, 'chrome', SILVER, 0.004, 0.1))
            # the lip round each wheel arch: a rolled edge standing a little proud of the body
            for z in S['axles']:
                Ra = S['R'] + S['gap']; rows = []
                for a in np.linspace(-0.25, math.pi + 0.25, 30):
                    hit = surf.view(v, z + (Ra + 0.03) * math.cos(a), S['R'] + 0.01 + (Ra + 0.03) * math.sin(a))
                    if hit is None or abs(hit[0][0]) < w * 0.6: continue
                    x = hit[0][0]; lipw = S.get('lip', 0.03); rows.append([(x + s * dx, S['R'] + 0.01 + (Ra + dr) * math.sin(a), z + (Ra + dr) * math.cos(a)) for dr, dx in ((lipw + 0.014, -0.004), (lipw, 0.02), (0.008, 0.024), (-0.002, 0.008), (-0.004, -0.03))])
                if len(rows) > 3:
                    p = grid(rows, 'trim' if S.get('clad') else 'paint', (0.05, 0.05, 0.055) if S.get('clad') else WHITE, angle=50)
                    if np.mean(p['N'][:, 0]) * s < 0: p['N'] = -p['N']; p['T'] = p['T'][:, ::-1]
                    add(p)
        if lod < 2 and 'mirror' in S:
            mz, my = S['mirror']; hit = surf.view(v, mz, my)
            if hit is not None:
                c = hit[0] + np.array((s * 0.15, 0.045, -0.03)); big = S.get('bigmirror')
                def shell(bm, c=c, s=s, big=big):
                    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((0.2, 0.125 if not big else 0.27, 0.085, 1)))
                    for vv in bm.verts:
                        if vv.co.z > 0: vv.co.x *= 0.7; vv.co.y *= 0.62
                    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.022, segments=3 if fine else 1, profile=0.6, affect='EDGES'); bmesh.ops.transform(bm, matrix=TRS(tuple(c), (0, s * 0.18, 0)), verts=bm.verts[:])
                add(part(bm_mesh(shell), 'paint', WHITE, 50)); add(box((0.09, 0.025, 0.05), tuple((hit[0] + c) / 2 + np.array((0, -0.03, 0))), 'trim', BLACK, (0, 0, s * 0.25), 0.008 if fine else 0, 1))
                if fine: add(box((0.165, 0.095 if not big else 0.23, 0.004), tuple(c + np.array((0, 0, -0.044))), 'chrome', (0.55, 0.6, 0.65), (0, s * 0.18, 0)))
    if fine:
        for a, b2 in S.get('wipers', []):
            ha, hb = surf.view('top', *a), surf.view('top', *b2)
            if ha is not None and hb is not None: add(rod(tuple(ha[0] + ha[1] * 0.014), tuple(hb[0] + hb[1] * 0.014), 0.006, 'trim', BLACK, 5)); add(box((0.03, 0.025, 0.03), tuple(ha[0] + ha[1] * 0.01), 'trim', BLACK))
        for ex in S.get('exhaust', []): add(cyl(0.034, 0.14, (ex, S['botf'](-h + 0.2) + 0.03, -h + 0.1), 'chrome', SILVER, 'z', 12)); add(cyl(0.028, 0.142, (ex, S['botf'](-h + 0.2) + 0.03, -h + 0.098), 'trim', BLACK, 'z', 10))
        if 'fin' in S:
            hit = surf.view('top', 0, S['fin'])
            if hit is not None: add(box((0.035, 0.05, 0.15), tuple(hit[0] + np.array((0, 0.016, 0))), 'trim', BLACK, (0.3, 0, 0), 0.014, 2))
    for p in S.get('extra', lambda S, lod, surf: [])(S, lod, surf): add(p)

# ------------------------------------------------------------------ a whole vehicle
def build(S, lod):
    if 'own' in S: return S['own'](S, lod)
    v2 = S.get('v2'); out = []
    if v2:
        level = (2, 1, 1)[lod]; cage = cage2(S, level); surf = S['surface'] = Surface(cage, S['L'] / 2); cut = Cutter(surf)
        if lod == 0: details2(S, lod, surf, cut, None)
        me = cut.apply(cage, S, level); bpy.data.meshes.remove(cage)
        if lod == 2: far = decimated(me, S.get('far', 0.3)); bpy.data.meshes.remove(me); me = far
        P, N, T, tm = arrays(me, 40 if lod < 2 else 60); bpy.data.meshes.remove(me)
        for m, mat, col, al in ((0, 'paint', WHITE, 1), (1, 'glass' if lod < 2 else 'trim', (0.5, 0.56, 0.6) if lod < 2 else GLASS, 0.5 if lod < 2 else 1), (2, 'trim', BLACK, 1), (3, 'trim', (0.02, 0.02, 0.022), 1), (5, 'glass' if lod < 2 else 'trim', (0.02, 0.02, 0.025), 1),
                                 (6, 'chrome', (0.32, 0.33, 0.35), 1), (7, 'trim', (0.012, 0.012, 0.013), 1), (8, 'trim', (0.22, 0.02, 0.02), 1)):
            if (tm == m).any(): out.append(dict(P=P, N=N, T=T[tm == m], mat=mat, col=col, a=al))
    else:
        me = body(S, (2, 1, 1)[lod], (None, None, S.get('far', 0.3))[lod]); surf = S.setdefault('surface', Surface(me, S['L'] / 2)) if lod == 0 else S['surface']
        P, N, T, tm = arrays(me, 42 if lod < 2 else 60); bpy.data.meshes.remove(me)
        for m, mat, col in ((0, 'paint', WHITE), (1, 'glass' if lod < 2 else 'trim', (0.5, 0.56, 0.6) if lod < 2 else GLASS), (2, 'trim', BLACK), (3, 'trim', (0.02, 0.02, 0.022))):
            if (tm == m).any(): out.append(dict(P=P, N=N, T=T[tm == m], mat=mat, col=col, a=0.5 if mat == 'glass' else 1))
    add = lambda p: out.append(p) if p is not None else None; off = (0.004, 0.012, 0.035)[lod]; w = S['w']; belt = S['belt']; zc0, zc1 = S['cabin']; yf = S['floor']
    if lod == 0:
        add(seals(P, N, T, tm))
        cabin = (tm == 0) & (P[T].min(axis=1)[:, 1] > belt - 0.09) & (P[T].mean(axis=1)[:, 2] < zc0 + 0.3) & (P[T].mean(axis=1)[:, 2] > zc1 - 0.5)   # the lining of roof and pillars
        if not S.get('open'): out.append(dict(P=P - N * 0.012, N=-N, T=T[cabin][:, ::-1], mat='trim', col=(0.2, 0.2, 0.21)))
    # ---- the cabin
    if lod < 2 and not S.get('nocabin'):
        iw = w - 0.1; trimc = S.get('trimc', (0.09, 0.09, 0.1)); seatc = S.get('seatc', (0.13, 0.13, 0.15))
        def tub(bm):
            bmesh.ops.create_cube(bm, size=1, matrix=TRS((0, (yf + belt - 0.03) / 2, (zc0 + zc1) / 2), (0, 0, 0), (iw * 2, belt - 0.03 - yf, zc0 - zc1)))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.5], context='FACES'); bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        add(part(bm_mesh(tub, False), 'trim', trimc, 50))
        if not S.get('open'): add(box((iw * 2, 0.02, S['L'] / 2 + zc1 - 0.25), (0, belt - 0.04, (zc1 - S['L'] / 2 + 0.25) / 2), 'trim', trimc))       # the shelf behind the seats
        dz = zc0 - 0.2; add(box((iw * 2, 0.26, 0.42), (0, belt - 0.15, dz), 'trim', (0.07, 0.07, 0.075), (0.18, 0, 0), 0.04 if lod == 0 else 0))        # the dashboard
        sy = S['seat'][1]; sz = S['seat'][2]; sx = S['seat'][0]; b = 0.035 if lod == 0 else 0
        for s in (1, -1):
            add(box((0.5, 0.13, 0.5), (s * sx, sy - 0.065, sz + 0.12), 'trim', seatc, (-0.08, 0, 0), b)); add(box((0.48, 0.62, 0.12), (s * sx, sy + 0.3, sz - 0.2), 'trim', seatc, (-0.22, 0, 0), b))
            add(box((0.26, 0.17, 0.09), (s * sx, sy + 0.7, sz - 0.3), 'trim', seatc, (-0.1, 0, 0), b * 0.8))
        if lod == 0:
            for r in S.get('rows', []): add(box((iw * 2 - 0.1, 0.14, 0.48), (0, sy - 0.05, r + 0.1), 'trim', seatc, (-0.08, 0, 0), b)); add(box((iw * 2 - 0.1, 0.6, 0.12), (0, sy + 0.3, r - 0.2), 'trim', seatc, (-0.2, 0, 0), b))
            add(box((0.2, 0.2, 1.0), (0, yf + 0.12, sz + 0.3), 'trim', (0.07, 0.07, 0.075), (0, 0, 0), 0.03))                                         # the console between the seats
            wz, wy = S.get('swheel', (sz + 0.42, sy + 0.37)); add(rod((sx, wy, wz), (sx, wy - 0.07, wz + 0.2), 0.02, 'trim', BLACK))
            if 'swheel' not in S:
                for q in steering(S): add(moved(q, TRS((sx, wy, wz), (0.42, 0, 0))))
            add(box((0.3, 0.1, 0.16), (sx, belt + 0.0, dz + 0.02), 'trim', (0.05, 0.05, 0.055), (0.2, 0, 0), 0.02))                                      # the hood over the dials
            if not S.get('open'): add(box((0.2, 0.06, 0.02), (0, S['H'] - 0.2, zc0 - S.get('rake', 0.65) + 0.08), 'trim', BLACK))                       # the mirror at the top of the screen
    if v2: details2(S, lod, surf, None, out)
    if not v2:
        # ---- lamps, grille, plates
        f = S['front']; r = S['rear']; n4 = (6, 4) if lod == 0 else (3, 2) if lod == 1 else (1, 1)
        for s in (1, -1):
            x0, x1, y0, y1 = f['lamp']; add(surf.patch('front', [(s * x0, y0), (s * x1, y0 + f.get('rise', 0.02)), (s * x1, y1 + f.get('rise', 0.02)), (s * x0, y1)], 'lampF', (1, 1, 1), *n4, off, f.get('skew', 0.3)))
            x0, x1, y0, y1 = r['lamp']; add(surf.patch('rear', [(s * x0, y0), (s * x1, y0), (s * x1, y1), (s * x0, y1)], 'lampB', (1, 1, 1), *n4, off, r.get('skew', 0.3)))
            if lod == 0:
                x0, x1, y0, y1 = f['lamp']; rise = f.get('rise', 0.02)
                add(surf.line('front', [(s * x0, y0), (s * x1, y0 + rise), (s * x1, y1 + rise), (s * x0, y1), (s * x0, y0)], 0.012, 'trim', BLACK, off + 0.002, 0.04, f.get('skew', 0.3)))
                add(surf.patch('front', [(s * (x1 - 0.1), y0 + rise), (s * x1, y0 + rise), (s * x1, y0 + rise + (y1 - y0) * 0.32), (s * (x1 - 0.1), y0 + rise + (y1 - y0) * 0.32)], 'trim', AMBER, 3, 2, off + 0.003, f.get('skew', 0.3)))
                for k in range(f.get('eyes', 2)):                                                                              # the projectors behind the lens
                    h = surf.view('front', s * (x0 + (x1 - x0) * (0.25 + 0.4 * k)), (y0 + y1) / 2 + rise * 0.5, f.get('skew', 0.3))
                    if h is not None:
                        q = Vector((0, 0, 1)).rotation_difference(Vector(h[1])); e = q.to_euler('XYZ'); rr = min(0.045, (y1 - y0) * 0.36)
                        add(torus(rr, 0.006, tuple(h[0] + h[1] * (off + 0.004)), 'chrome', SILVER, tuple(e), 14, 5)); add(ball(rr * 0.8, tuple(h[0] + h[1] * (off - 0.004)), 'lampF', (1, 1, 1), (1, 1, 0.45), 10, tuple(e)))
                x0, x1, y0, y1 = r['lamp']
                add(surf.line('rear', [(s * x0, y0), (s * x1, y0), (s * x1, y1), (s * x0, y1), (s * x0, y0)], 0.01, 'trim', BLACK, off + 0.002, 0.04, r.get('skew', 0.3)))
                add(surf.patch('rear', [(s * x0, y0), (s * (x0 + (x1 - x0) * 0.3), y0), (s * (x0 + (x1 - x0) * 0.3), y0 + (y1 - y0) * 0.4), (s * x0, y0 + (y1 - y0) * 0.4)], 'trim', (0.9, 0.9, 0.88), 2, 2, off + 0.003, r.get('skew', 0.3)))
                add(surf.patch('rear', [(s * (x1 - (x1 - x0) * 0.25), y0), (s * x1, y0), (s * x1, y0 + (y1 - y0) * 0.4), (s * (x1 - (x1 - x0) * 0.25), y0 + (y1 - y0) * 0.4)], 'trim', AMBER, 2, 2, off + 0.003, r.get('skew', 0.3)))
                for fx, fy in f.get('fog', []): add(surf.patch('front', [(s * fx, fy), (s * (fx + 0.12), fy), (s * (fx + 0.12), fy + 0.035), (s * fx, fy + 0.035)], 'lampF', (1, 1, 1), 2, 1, off + 0.003))
        if lod < 2:
            for x0, x1, y0, y1, slats in f.get('grilles', []):
                add(surf.patch('front', [(-x0, y0), (x0, y0), (x1, y1), (-x1, y1)], 'trim', (0.03, 0.03, 0.033), 8 if lod == 0 else 2, 3 if lod == 0 else 1, off))
                if lod == 0:
                    for k in range(slats): t = (k + 0.5) / slats; xx = x0 + (x1 - x0) * t; add(surf.line('front', [(-xx + 0.02, y0 + (y1 - y0) * t), (xx - 0.02, y0 + (y1 - y0) * t)], 0.012, 'chrome' if f.get('bright') else 'trim', SILVER if f.get('bright') else (0.12, 0.12, 0.125), off + 0.004))
                    if f.get('bright'): add(surf.line('front', [(-x0, y0), (x0, y0), (x1, y1), (-x1, y1), (-x0, y0)], 0.014, 'chrome', SILVER, off + 0.005))
            for v, o in (('front', f), ('rear', r)):
                if 'dark' in o:
                    x0, y0, y1 = o['dark']; add(surf.patch(v, [(-x0, y0), (x0, y0), (x0, y1), (-x0, y1)], 'trim', (0.045, 0.045, 0.05), 8 if lod == 0 else 2, 2 if lod == 0 else 1, off))
                py = o['plate']; h = surf.view(v, 0, py)
                if h is not None:
                    zz = h[0][2] + (0.012 if v == 'front' else -0.012); add(box((0.5, 0.125, 0.012), (0, py, zz), 'trim', BLACK)); add(flat((0, py, zz + (0.008 if v == 'front' else -0.008)), (0, 0, 1 if v == 'front' else -1), 0.48, 0.105, 'plate', (1, 1, 1), True))
        # ---- along the sides
        for s, v in ((1, 'left'), (-1, 'right')):
            if lod == 0:
                for line in S.get('shut', []): add(surf.line(v, line, 0.007, 'trim', (0.02, 0.02, 0.022), 0.002, 0.04))
                for hz, hy in S.get('handles', []):
                    h = surf.view(v, hz, hy)
                    if h is not None: add(box((0.022, 0.028, 0.17), tuple(h[0] + h[1] * 0.008), 'chrome' if S.get('bright') else 'paint', SILVER if S.get('bright') else WHITE, (0, 0, 0), 0.008, 1)); add(box((0.006, 0.05, 0.2), tuple(h[0] + h[1] * 0.002), 'trim', (0.03, 0.03, 0.033)))
                for line in S.get('strips', []): add(surf.line(v, line, 0.05, 'trim', (0.05, 0.05, 0.055), 0.004, 0.08))
            if lod < 2 and 'mirror' in S:
                mz, my = S['mirror']; h = surf.view(v, mz, my)
                if h is not None:
                    c = h[0] + np.array((s * 0.13, 0.05, -0.02)); add(ball(0.1, tuple(c), 'paint', WHITE, (1.0, 0.66, 0.5) if not S.get('bigmirror') else (0.7, 1.5, 0.5), 10 if lod == 0 else 6)); add(rod(tuple(h[0]), tuple(c), 0.016, 'trim', BLACK, 6))
                    if lod == 0: add(box((0.15 if not S.get('bigmirror') else 0.11, 0.09 if not S.get('bigmirror') else 0.24, 0.004), tuple(c + np.array((0, 0, -0.047))), 'chrome', (0.5, 0.55, 0.6)))
        if lod == 0:
            for line in S.get('toplines', []): add(surf.line('top', line, 0.007, 'trim', (0.02, 0.02, 0.022), 0.002, 0.05))
            for a, b2 in S.get('wipers', []):
                ha, hb = surf.view('front', *a, 0), surf.view('front', *b2, 0)
                if ha is not None and hb is not None: add(rod(tuple(ha[0] + ha[1] * 0.012), tuple(hb[0] + hb[1] * 0.012), 0.007, 'trim', BLACK, 5)); add(box((0.03, 0.03, 0.03), tuple(ha[0] + ha[1] * 0.01), 'trim', BLACK))
            for ex in S.get('exhaust', []): add(cyl(0.032, 0.14, (ex, S['clear'] + 0.05, -S['L'] / 2 + 0.06), 'chrome', SILVER, 'z', 10)); add(cyl(0.026, 0.142, (ex, S['clear'] + 0.05, -S['L'] / 2 + 0.058), 'trim', BLACK, 'z', 8))
            if 'fin' in S: h = surf.view('top', 0, S['fin']); add(box((0.035, 0.05, 0.14), tuple(h[0] + np.array((0, 0.018, 0))), 'trim', BLACK, (0.25, 0, 0), 0.012, 1))
        for p in S.get('extra', lambda S, lod, surf: [])(S, lod, surf): add(p)
    wheels = [] if lod == 2 else wheel(S['R'], S['tw'], lod, S.get('steel', False))
    if lod == 2:                                                            # far away the wheels are part of the body
        base = wheel(S['R'], S['tw'], 2, S.get('steel', False))
        for z in S['axles']:
            for s in (1, -1):
                for p in base: out.append(moved(p, TRS((s * (S['track'] - S['tw'] / 2), S['R'], z), (0, 0 if s > 0 else math.pi, 0))))
    return out, wheels

def steering(S):
    """The steering wheel, about its own middle, facing -z."""
    return [torus(0.18, 0.015, (0, 0, 0), 'trim', BLACK, (0, 0, 0), 20, 6), cyl(0.045, 0.03, (0, 0, 0), 'trim', DARK, 'z', 10)] + [rod((0, 0, 0), (0.17 * math.cos(a), 0.17 * math.sin(a), 0), 0.011, 'trim', DARK, 6) for a in (-0.25, 3.39, 4.71)]

def driver(S):
    """Someone at the wheel, as a plain seated shape (on the left; mirrored where one drives on the right-hand seat)."""
    sx, sy, sz = S['seat']; coat = (0.17, 0.2, 0.26); skin = (0.72, 0.55, 0.44); out = []
    out.append(box((0.38, 0.52, 0.2), (sx, sy + 0.3, sz - 0.08), 'trim', coat, (-0.2, 0, 0), 0.06)); out.append(box((0.34, 0.15, 0.42), (sx, sy + 0.05, sz + 0.14), 'trim', (0.12, 0.13, 0.16), (-0.1, 0, 0), 0.05))
    out.append(ball(0.105, (sx, sy + 0.7, sz - 0.12), 'trim', skin, (0.9, 1.1, 1), 10)); out.append(ball(0.11, (sx, sy + 0.725, sz - 0.14), 'trim', (0.1, 0.08, 0.07), (0.92, 1, 1), 8)); out.append(cyl(0.05, 0.1, (sx, sy + 0.58, sz - 0.13), 'trim', skin, 'y', 8))
    for s in (1, -1):
        sh = (sx + s * 0.2, sy + 0.5, sz - 0.1); el = (sx + s * 0.23, sy + 0.32, sz + 0.14); ha = (sx + s * 0.15, sy + 0.4, sz + 0.4)
        out.append(rod(sh, el, 0.05, 'trim', coat, 6)); out.append(rod(el, ha, 0.042, 'trim', coat, 6)); out.append(ball(0.045, ha, 'trim', skin, (1, 1, 1), 6))
    return out

# ------------------------------------------------------------------ writing
def write_glb(path, groups, extras, image=None):
    """groups: name -> parts. One mesh a group and material, corners welded, normals and colours as bytes. A part may have C: a shade (r, g, b, a) for each of its corners."""
    buf = bytearray(); views = []; accs = []; meshes = []; nodes = []; mats = {}
    def view(data, target):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(data), target=target)); buf.extend(data); return len(views) - 1
    total = 0
    for name, parts in groups.items():
        by = {}
        for p in parts: by.setdefault(p['mat'], []).append(p)
        for mat, ps in by.items():
            Ps = []; Ns = []; Cs = []; Ts = []; Us = []; base = 0
            for p in ps:
                used = np.unique(p['T']); re = np.full(len(p['P']), -1); re[used] = np.arange(len(used)); Ps.append(p['P'][used]); Ns.append(p['N'][used]); Cs.append((p['C'][used] if 'C' in p else 1) * np.tile(np.array((*p['col'], p.get('a', 1)), np.float32), (len(used), 1))); Us.append(p['UV'][used] if 'UV' in p else np.zeros((len(used), 2), np.float32)); Ts.append(re[p['T']] + base); base += len(used)
            P = np.concatenate(Ps).astype(np.float32); N = np.concatenate(Ns); C = np.concatenate(Cs); T = np.concatenate(Ts); U = np.concatenate(Us); A = C[:, 3:]; C = C[:, :3]
            if not len(T): continue
            Nb = np.round(np.clip(N, -1, 1) * 127).astype(np.int8); Cb = np.maximum(np.round(np.clip(C, 0, 1) ** 2.2 * 255), (C.max(axis=1, keepdims=True) > 0) * 1).astype(np.uint8)   # colours are given as seen and stored linear, as glTF wants them
            Ab = np.round(np.clip(A, 0, 1) * 255).astype(np.uint8); key = np.concatenate([np.round(P * 5000).astype(np.int64), Nb.astype(np.int64) // 6, Cb.astype(np.int64), Ab.astype(np.int64), np.round(U * 512).astype(np.int64)], axis=1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            P, Nb, Cb, Ab, U, T = P[first], Nb[first], Cb[first], Ab[first], U[first], inv.reshape(-1)[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; total += len(T)
            n4 = np.zeros((len(P), 4), np.int8); n4[:, :3] = Nb; c4 = np.full((len(P), 4), 255, np.uint8); c4[:, :3] = Cb; c4[:, 3:] = Ab; big = len(P) > 65535; idx = T.astype(np.uint32 if big else np.uint16)
            a = len(accs); accs.append(dict(bufferView=view(P.tobytes(), 34962), componentType=5126, count=len(P), type='VEC3', min=P.min(axis=0).tolist(), max=P.max(axis=0).tolist()))
            views[-1]['byteStride'] = 12; accs.append(dict(bufferView=view(n4.tobytes(), 34962), componentType=5120, normalized=True, count=len(P), type='VEC3')); views[-1]['byteStride'] = 4
            accs.append(dict(bufferView=view(c4.tobytes(), 34962), componentType=5121, normalized=True, count=len(P), type='VEC4')); views[-1]['byteStride'] = 4
            accs.append(dict(bufferView=view(idx.tobytes(), 34963), componentType=5125 if big else 5123, count=idx.size, type='SCALAR'))
            att = dict(POSITION=a, NORMAL=a + 1, COLOR_0=a + 2)
            if mat == 'plate': accs.append(dict(bufferView=view(U.astype(np.float32).tobytes(), 34962), componentType=5126, count=len(P), type='VEC2')); att['TEXCOORD_0'] = len(accs) - 1
            mats.setdefault(mat, len(mats)); meshes.append(dict(name=f'{name}_{mat}', primitives=[dict(attributes=att, indices=a + 3, material=mats[mat])])); nodes.append(dict(name=f'{name}_{mat}', mesh=len(meshes) - 1))
    more = {}
    if image is not None and 'plate' in mats:
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(image))); buf.extend(image); more = dict(images=[dict(bufferView=len(views) - 1, mimeType='image/png')], samplers=[dict(magFilter=9729, minFilter=9987)], textures=[dict(source=0, sampler=0)])
    while len(buf) % 4: buf.append(0)
    gltf = dict(**more, asset=dict(version='2.0', generator='living-world make-vehicles.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=meshes,
                materials=[dict(name=m, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0))) if m == 'plate' and more else dict(name=m) for m in mats], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    js = json.dumps(gltf, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(buf))); fh.write(struct.pack('<II', len(js), 0x4E4F534A)); fh.write(js); fh.write(struct.pack('<II', len(buf), 0x004E4942)); fh.write(buf)
    return total

def plate_image(text):
    """A number plate with plain letters: no country, no emblem."""
    from PIL import Image, ImageDraw, ImageFont
    import io
    im = Image.new('RGB', (256, 56), (236, 236, 230)); d = ImageDraw.Draw(im); d.rounded_rectangle((2, 2, 253, 53), 6, outline=(20, 20, 22), width=3)
    font = next((ImageFont.truetype(p, 38) for p in ('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(p)), None) or ImageFont.load_default()
    box_ = d.textbbox((0, 0), text, font=font); d.text(((256 - box_[2] + box_[0]) / 2 - box_[0], (56 - box_[3] + box_[1]) / 2 - box_[1]), text, fill=(18, 18, 22), font=font); out = io.BytesIO(); im.save(out, 'PNG', optimize=True); return out.getvalue()

def make(name, S):
    groups = {}; count = []
    for lod in (0, 1, 2):
        b, wh = build(S, lod); groups[f'body{lod}'] = b; count.append(tris(b) + 4 * tris(wh))
        if wh: groups[f'wheel{lod}'] = wh
    if not S.get('nodriver'): groups['driver'] = driver(S)
    for k, fn in S.get('options', {}).items(): groups[k] = fn(S)
    if 'swheel' in S: groups['steer'] = steering(S)
    extras = dict(steer=[S['seat'][0], S['swheel'][1], S['swheel'][0], 0.42] if 'swheel' in S else None, axles=S['axles'], track=round(S['track'] - S['tw'] / 2, 3), R=S['R'], long=S['L'] / 2, half=S['w'], seat=S['seat'], triangles=count, **({k: S[k] for k in ('rows', 'low')} if 'own' in S else {}))
    os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, name + '.glb'); write_glb(path, groups, extras, plate_image(S.get('plate', 'LW 2041'))); print(name, 'triangles', count, 'bytes', os.path.getsize(path)); S.pop('surface', None)

# ------------------------------------------------------------------ the designs
def st(z, w, yb, belt, top, cab=0, **o): return (z, w, yb, belt, top, cab, o)

def car(L, W, H, wb, R, tw, clear, nose, cowl, header, rear, tail, deck=None, hood=None, belt=None, fo=None, **more):
    """A car from its main measures. nose/tail: heights of the ends' upper edge; cowl, header, rear: z of the foot and head of the windscreen and of the rear screen's head."""
    w = W / 2; h = L / 2; belt = belt or H * 0.63; hood = hood or belt - 0.03; fa = h - (fo or L * 0.19); ra = fa - wb; zA = min(h - 0.36, max(min(fa, h - 0.45), cowl + 0.24)); S = dict(L=L, W=W, H=H, w=w, R=R, tw=tw, clear=clear, belt=belt, axles=[round(fa, 3), round(ra, 3)], track=w - 0.015, floor=clear + 0.1)
    s = [st(h, w * 0.8, clear + 0.08, nose - 0.05, nose - 0.03, crall=0.55), st(h - 0.05, w * 0.92, clear + 0.04, nose, nose + 0.03, cr=0.3, crfrom=3), st(h - 0.3, w * 0.985, clear + 0.01, nose + 0.09, nose + 0.14),
         st(zA, w, clear, hood - 0.04, hood + 0.04), st((zA + cowl) / 2, w, clear, hood, hood + 0.065), st(cowl, w, clear, belt, hood + 0.07, cr=more.get('cowlcr', 0.75), seg='ws'),
         st(header, w, clear, belt + 0.01, H - 0.012, 1, cr=0.45, seg='cab')]
    for pz in more.get('pillars', []): s += [st(pz + 0.045, w, clear, belt + 0.015, H, 1, seg='pillar'), st(pz - 0.045, w, clear, belt + 0.015, H, 1, seg='cab')]
    if deck is not None:                                                    # a boot behind the rear screen
        s += [st(rear, w, clear, belt + 0.015, H - 0.03, 1, cr=0.4, seg='rs'), st(deck, w, clear, belt + 0.01, tail + 0.07, cr=0.7), st(-h + 0.3, w * 0.985, clear + 0.02, tail + 0.03, tail + 0.06), st(-h + 0.05, w * 0.93, clear + 0.06, tail - 0.03, tail - 0.01, cr=0.3, crfrom=3), st(-h, w * 0.82, clear + 0.15, tail - 0.1, tail - 0.09, crall=0.55)]
    else:                                                                   # the rear screen runs down into the tail
        s += [st(rear, w, clear, belt + 0.015, H - 0.035, 1, cr=0.5, seg=more.get('rsseg', 'rs')), st(-h + more.get('slope', 0.22), w * 0.975, clear + 0.02, belt - 0.02, tail + 0.05, cr=0.6), st(-h + 0.05, w * 0.94, clear + 0.06, tail - 0.1, tail - 0.07, cr=0.3, crfrom=3), st(-h, w * 0.84, clear + 0.15, tail - 0.22, tail - 0.2, crall=0.55)]
    S['stations'] = s; S['cabin'] = (cowl - 0.08, more.get('cabend', rear + 0.1)); S['rake'] = cowl - header
    sy = more.get('seaty', clear + 0.33); S['seat'] = [0.37 if w > 0.8 else 0.33, sy, (cowl + header) / 2 - 0.82]; S['rows'] = [S['seat'][2] - 0.85] if more.get('back', True) else []
    d0 = cowl - 0.1; d1 = S['seat'][2] - 0.38; d2 = min(ra + R + 0.12, d1 - 0.75); yl = clear + 0.09; S['handles'] = [(d1 + 0.14, belt - 0.11)] + ([(d2 + 0.16, belt - 0.11)] if more.get('doors', 4) == 4 else [])
    S['shut'] = [[(d0, yl), (d0, belt - 0.01)], [(d1, yl), (d1, belt + 0.0)], [(d0, yl), (d1, yl)]] + ([[(d2, yl + 0.25), (d2, belt)], [(d1, yl), (d2 + 0.25, yl), (d2, yl + 0.25)]] if more.get('doors', 4) == 4 else [])
    S['strips'] = [[(ra + R + 0.1, clear + 0.045), (fa - R - 0.1, clear + 0.045)]]
    S['toplines'] = [[(-w * 0.8, cowl + 0.04), (-w * 0.82, fa), (-w * 0.7, h - 0.25), (w * 0.7, h - 0.25), (w * 0.82, fa), (w * 0.8, cowl + 0.04)]]
    S['mirror'] = (cowl - 0.2, belt + 0.03); S['wipers'] = [((0.32, hood + 0.1), (-0.25, hood + 0.14)), ((-0.42, hood + 0.1), (-w * 0.62, hood + 0.2))]; S['fin'] = rear + 0.25; S['exhaust'] = [-w * 0.55]
    S['front'] = dict(lamp=(w * 0.5, w * 0.96, nose - 0.15, nose - 0.04), grilles=[(w * 0.42, w * 0.46, nose - 0.21, nose - 0.05, 4), (w * 0.7, w * 0.76, clear + 0.07, clear + 0.17, 2)], plate=nose - 0.33, fog=[(w * 0.74, clear + 0.2)])
    S['rear'] = dict(lamp=(w * 0.46, w * 0.97, tail - 0.21, tail - 0.07), plate=tail - 0.36, dark=(w * 0.74, clear + 0.08, clear + 0.19))
    S.update(more); return S

def car2(L, W, H, wb, R, tw, fo, ny, hc, cowl, header, rear, deck, ty, cl=0.17, peak=None, hatch=False, **more):
    """A car of the second manner from its main measures. ny: height of the bonnet's leading edge; hc: of its rear edge, at the foot of the screen (cowl); header, rear: z of the
    head of the windscreen and of the rear screen; deck: z of the rear screen's foot; ty: height of the tail's upper edge; cl: ground clearance."""
    w = W / 2; h = L / 2; fa = h - fo; ra = fa - wb; S = dict(v2=True, L=L, W=W, H=H, w=w, R=R, tw=tw, axles=[round(fa, 3), round(ra, 3)], cowl=cowl, header=header, rearz=rear, deck=deck, gap=0.04, flare=0.04, clear=cl)
    S.update(more); end = (0, 0.03, 0.085, 0.17, 0.3); ft = (-0.055, -0.025, -0.008, 0, 0.015); fb = (0.015, 0.02, 0.025, 0.03, 0.035); bb = (0.11, 0.075, 0.048, 0.028, 0.012); dk = more.get('deckh', ty + 0.07)
    top = [(h - d, ny + t) for d, t in zip(end, ft)] + ([(fa, ny + (hc - ny) * 0.8)] if fa < h - 0.45 and fa > cowl + 0.3 else []) + [(cowl, hc), (header, H - 0.045), (peak if peak is not None else (header + rear) / 2 - 0.1, H), (rear, H - 0.055), (deck, dk)] + [(-h + d, ty + t * 0.9) for d, t in zip(end[::-1], ft[::-1])]
    bcab = more.get('beltc', hc - 0.02); brear = more.get('beltr', bcab + 0.045)
    belt = [(h - d, ny + t - b) for d, t, b in zip(end, ft, fb)] + ([(fa, ny + (hc - ny) * 0.8 - 0.035)] if fa < h - 0.45 and fa > cowl + 0.3 else []) + [(cowl, bcab), (rear, brear), (deck, min(brear + 0.01, dk - 0.02))] + [(-h + d, ty + t * 0.9 - b) for d, t, b in zip(end[::-1], ft[::-1], fb[::-1])]
    bot = [(h - d, cl + b) for d, b in zip(end, bb)] + [(fa - R - 0.2, cl), (ra + R + 0.2, cl)] + [(-h + d, cl + b + 0.02) for d, b in zip(end[::-1], bb[::-1])]
    S['topf'] = pchip(top); S['beltf'] = pchip(belt); S['botf'] = pchip(bot); tipf, tipr, rc, barrel = more.get('tipf', 0.76), more.get('tipr', 0.8), more.get('rc', 0.55), more.get('barrel', 0.04)
    def wf(z):
        base = w * (1 - barrel * ((z - 0.1) / h) ** 2); t = (abs(z) - (h - rc)) / rc
        return base * ((tipf if z > 0 else tipr) + (1 - (tipf if z > 0 else tipr)) * math.sqrt(max(0.0, 1 - t * t))) if t > 0 else base
    S['wf'] = wf; S['track'] = wf(fa) + S['flare'] * 0.8 - 0.012; S['belt'] = S['beltf'](0.0); S['rail'] = w * 0.935 - more.get('tumble', 0.42) * (H - S['belt']); S['floor'] = cl + 0.1
    S['cabin'] = (cowl - 0.1, more.get('cabend', rear + 0.1)); S['rake'] = cowl - header; S['seat'] = [0.37 if w > 0.8 else 0.33, more.get('seaty', cl + 0.33), (cowl + header) / 2 - 0.82]; S['rows'] = [S['seat'][2] - 0.85] if more.get('back', True) else []
    by = lambda z: S['beltf'](z) - 0.012; yl = cl + 0.115; Ra = R + S['gap']; d0 = min(cowl - 0.14, fa - Ra - 0.12) if cowl < fa else cowl - 0.14; d1 = S['pillars'][0] if S.get('pillars') else S['seat'][2] - 0.4; d2 = more.get('doorend', rear + 0.32); da = ra + Ra + 0.08
    S['shut'] = [[(d0, yl), (d0, by(d0))], [(d1, yl), (d1, by(d1))], [(d0, yl), (min(d2, da) if more.get('doors', 4) == 4 else d1, yl)]]
    if more.get('doors', 4) == 4: S['shut'] += [[(d2, by(d2)), (d2 - 0.015, by(d2) - 0.22), (max(d2 - 0.03, da) if d2 > da else da, yl + 0.36), (da, yl + 0.16), (da, yl)]] if d2 < da + 0.4 else [[(d2, by(d2)), (d2, yl)]]
    fz, fy = ra + 0.1, S['beltf'](ra) - 0.2; S['shut'].append([(fz - 0.07, fy - 0.06), (fz + 0.07, fy - 0.06), (fz + 0.07, fy + 0.06), (fz - 0.07, fy + 0.06), (fz - 0.07, fy - 0.06)])       # the filler flap
    S['handles'] = [(d1 + 0.17, by(d1) - 0.09)] + ([(d2 + 0.19, by(d2) - 0.09)] if more.get('doors', 4) == 4 else [])
    hx = lambda z: wf(z) * 0.845; zn = h - 0.2
    S['toplines'] = [[(-hx(cowl), cowl + 0.035), (-hx(fa), (cowl + zn) / 2), (-hx(zn) * 0.93, zn), (0, zn + 0.02), (hx(zn) * 0.93, zn), (hx(fa), (cowl + zn) / 2), (hx(cowl), cowl + 0.035)]] if cowl < h - 0.7 else []
    S['beltline'] = [(z, S['beltf'](z) + 0.003) for z in np.linspace(cowl - 0.32, rear + 0.02, 9)]
    S['mirror'] = (cowl - 0.3, S['beltf'](cowl - 0.3) + 0.02); S['wipers'] = [((0.3, cowl - 0.03), (-0.22, cowl - 0.34)), ((-0.36, cowl - 0.03), (-wf(cowl) * 0.6, cowl - 0.3))]; S['fin'] = rear + 0.22; S['exhaust'] = [-w * 0.55]
    fy0 = ny - 0.105; nb = cl + 0.135
    S['front'] = dict(lamp=[(w * 0.4, fy0), (w * 0.9, fy0 + 0.03), (w * 0.93, fy0 + 0.1), (w * 0.4, fy0 + 0.055)], grilles=[(w * 0.24, w * 0.34, ny - 0.215, fy0 + 0.04), (w * 0.6, w * 0.64, nb + 0.02, nb + 0.085)], plate=(ny - 0.215 + nb + 0.085) / 2, fog=[(w * 0.66, nb + 0.06)], bright=more.get('bright'))
    ry = more.get('lampy', ty - 0.02)
    S['rear'] = dict(lamp=[(w * 0.42, ry - 0.15), (w * 0.93, ry - 0.14), (w * 0.95, ry - 0.045), (w * 0.42, ry - 0.07)], plate=ry - 0.3, dark=(w * 0.72, cl + 0.215, cl + 0.3))
    xt = w * 0.8
    if not hatch: S['toplines'].append([(-xt, deck - 0.05), (-xt * 0.98, -h + 0.17)]); S['toplines'].append([(xt, deck - 0.05), (xt * 0.98, -h + 0.17)]); S['toplines'].append([(-xt + 0.05, deck - 0.035), (xt - 0.05, deck - 0.035)]); S['rear']['lines'] = [[(-xt * 0.96, ry - 0.03), (-xt * 0.9, ry - 0.42), (xt * 0.9, ry - 0.42), (xt * 0.96, ry - 0.03)]]
    else: S['rear']['lines'] = [[(-w * 0.7, S['beltf'](deck) + 0.05), (-w * 0.74, ry - 0.2), (-w * 0.66, ry - 0.5), (w * 0.66, ry - 0.5), (w * 0.74, ry - 0.2), (w * 0.7, S['beltf'](deck) + 0.05)]]
    return S

def taxi_sign(S):
    y = S['H'] - 0.005; z = S['seat'][2] + 0.1
    return [box((0.36, 0.11, 0.13), (0, y + 0.07, z), 'lampF', (1, 0.82, 0.25), (0, 0, 0), 0.03), box((0.42, 0.03, 0.17), (0, y + 0.01, z), 'trim', BLACK, (0, 0, 0), 0.01, 1), box((0.2, 0.05, 0.004), (0, y + 0.075, z + 0.066), 'trim', (0.08, 0.08, 0.09)), box((0.2, 0.05, 0.004), (0, y + 0.075, z - 0.066), 'trim', (0.08, 0.08, 0.09))]

def bed(S, lod, surf):
    """The load bed of a pickup: an open box behind the cab."""
    w = S['w']; z0 = S['bed'][0]; z1 = S['bed'][1]; y0 = S['clear'] + 0.42; y1 = S['belt'] - 0.01; out = []
    def tub(bm):
        bmesh.ops.create_cube(bm, size=1, matrix=TRS((0, (y0 + y1) / 2, (z0 + z1) / 2), (0, 0, 0), ((w - 0.09) * 2, y1 - y0, z0 - z1))); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.5], context='FACES'); bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    out.append(part(bm_mesh(tub, False), 'trim', (0.06, 0.06, 0.065), 50))
    if lod == 0:
        for k in range(9): out.append(box((0.05, 0.012, z0 - z1 - 0.06), ((k - 4) * (w - 0.14) / 4.2, y0 + 0.006, (z0 + z1) / 2), 'trim', (0.09, 0.09, 0.095)))
    return out

# ------------------------------------------------------------------ the bus: a low-floor city bus, modelled as a coach builder does it
# A box with rounded corners and roof edges, cut along the lines of its panes and panels so that every face is one of them: glazing flush with the black band
# that surrounds it, a screen that wraps into the corners, glazed double doors on the kerb side, a display with a plain number. Inside: floor, wheel housings,
# seats in rows, rails, the driver's place; lit from its ceiling at night (the parts named `cabin` glow with the head lamps, see vehicles.js).
DOTS = {'4': ('...1.', '..11.', '.1.1.', '1..1.', '11111', '...1.', '...1.'), '2': ('.111.', '1...1', '....1', '...1.', '..1..', '.1...', '11111'), '7': ('11111', '....1', '...1.', '..1..', '..1..', '.1...', '.1...')}
def dots(text, at, right, up, n, pitch, col=(1, 0.62, 0.12), off=0.006):
    """A number in lit dots, its middle at `at`, on a face whose normal is n."""
    at, right, up, n = (np.array(v, float) for v in (at, right, up, n)); P = []; T = []; x0 = -(len(text) * 6 - 1) / 2
    for k, ch in enumerate(text):
        for r, row in enumerate(DOTS[ch]):
            for c, on in enumerate(row):
                if on != '1': continue
                m = at + right * (x0 + k * 6 + c + 0.5) * pitch + up * (3 - r) * pitch + n * off; i = len(P); d = pitch * 0.4
                P += [m - right * d - up * d, m + right * d - up * d, m + right * d + up * d, m - right * d + up * d]; T += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
    P = np.array(P, np.float32); T = np.array(T); N = np.tile(n.astype(np.float32), (len(P), 1))
    if np.cross(P[1] - P[0], P[2] - P[0]) @ n < 0: T = T[:, ::-1]
    return dict(P=P, N=N, T=T, mat='lampF', col=col)

def bus_spans(S):
    """Where the panes are along each side: (left, right, doors) as lists of (z from, z to), the doors being on the right."""
    h = S['L'] / 2; split = lambda a, b, n, gap=0.09: [(a + (b - a) * k / n + gap / 2, a + (b - a) * (k + 1) / n - gap / 2) for k in range(n)]
    doors = [(h - 1.75, h - 0.5), (-0.75, 0.5)]
    return split(-h + 0.4, h - 1.95, 6) + [(h - 1.82, h - 0.46)], split(0.56, h - 1.82, 2) + split(-h + 0.4, -0.81, 3), doors

def bus_seats(S):
    """The seats: (x, the cushion's top, z) each. Pairs along both walls, none where a door or the driver is, the rear ones on the step over the engine."""
    h = S['L'] / 2; out = []; step = S['floor'] + 0.24
    for z in np.arange(-h + 1.42, h - 2.3, 0.8):
        top = (step if z < -h + 2.4 else S['floor']) + 0.46; arch = any(abs(z - a) < 0.62 for a in S['axles'])
        for side in (1, -1):
            if side < 0 and any(d1 - 0.35 < z < d0 + 0.3 for d1, d0 in bus_spans(S)[2]): continue
            for x in (0.5, 0.93): out.append((side * x, S['floor'] + 0.84 if arch else top, float(z)))                    # (over a wheel the seats stand on its housing)
    for x in (-0.86, -0.43, 0, 0.43, 0.86): out.append((x, step + 0.46, -h + 0.68))                                  # the bench across the back
    return out

def bus_shell(S, lod):
    w = S['w']; h = S['L'] / 2; H = S['H']; yb = S['clear']; belt = S['belt']; wt = S['wtop']; seg = (8, 4, 2)[lod]; cf, cr_ = 0.3, 0.2
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=TRS((0, (H + yb) / 2, 0), (0, 0, 0), (2 * w, H - yb, 2 * h)))
    up = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 1]
    bmesh.ops.bevel(bm, geom=[e for e in up if e.verts[0].co.z > 0], offset=cf, segments=seg, profile=0.5, affect='EDGES')
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 1 and e.verts[0].co.z < -h + 0.01 or (abs(e.verts[0].co.y - e.verts[1].co.y) > 1 and e.verts[0].co.z < 0 and abs(e.verts[0].co.x) > w - 0.01 and abs(e.verts[0].co.z + h) < 1e-4)], offset=cr_, segments=seg, profile=0.5, affect='EDGES')
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if min(e.verts[0].co.y, e.verts[1].co.y) > H - 1e-4], offset=0.17, segments=(6, 3, 1)[lod], profile=0.5, affect='EDGES')
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if max(e.verts[0].co.y, e.verts[1].co.y) < yb + 1e-4], offset=0.05, segments=(2, 1, 1)[lod], profile=0.5, affect='EDGES')
    left, right, doors = bus_spans(S); zs = set(); xs = (0.45, 0.95, -0.45, -0.95) + ((0.22, 0.7, -0.22, -0.7, 0) if lod == 0 else ())
    ys = [0.46, 0.62, 0.92, belt, 1.5, wt, 2.74] + ([1.25, 1.75, 2.1] if lod == 0 else [])
    if lod < 2:
        for a, b in left + right + doors: zs |= {round(a, 3), round(b, 3)}
        for d1, d0 in doors: m = (d1 + d0) / 2; zs |= {round(d1 + 0.07, 3), round(m - 0.035, 3), round(m + 0.035, 3), round(d0 - 0.07, 3)}
    cutp = lambda co, no: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co, plane_no=no)
    for y in ys: cutp((0, y, 0), (0, 1, 0))
    for z in sorted(zs): cutp((0, 0, z), (0, 0, 1))
    for x in xs: cutp((x, 0, 0), (1, 0, 0))
    inside = lambda z, spans: any(a - 1e-4 < z < b + 1e-4 for a, b in spans); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:                                                      # every face is a pane, a panel or a part of the black band
        c = f.calc_center_median(); n = f.normal; x, y, z = c; ax = abs(x); m = 0
        front = z > h - cf - 1e-3 and (n.z > 0.2 or z > h - 1e-3); rear = z < -h + cr_ + 1e-3 and (n.z < -0.2 or z < -h + 1e-3)
        if n.y > 0.9 and y > H - 0.01: m = 9
        elif y > H - 0.171: m = 0
        elif n.y < -0.5 or y < 0.46: m = 2
        elif front:
            if belt < y < wt: m = 1 if n.z > 0.72 else 5
            elif wt < y < 2.74: m = 5 if n.z > 0.72 else 0
            elif 0.62 < y < 0.92 and (ax < 0.95 or n.z > 0.5): m = 5
            elif y < 0.62: m = 2
        elif rear:
            if 1.5 < y < wt: m = 1 if ax < 0.95 and n.z < -0.9 else 5
            elif wt < y < 2.74 and ax < 0.45: m = 5
            elif y < 0.62 or (y < 0.92 and ax < 0.95): m = 2
        else:
            door = x < 0 and inside(z, doors)
            if door and y < wt: m = 1 if y > 0.62 and any(inside(z, [(d1 + 0.07, (d1 + d0) / 2 - 0.035), ((d1 + d0) / 2 + 0.035, d0 - 0.07)]) for d1, d0 in doors) else 5
            elif belt < y < wt: m = 1 if lod < 2 and inside(z, left if x > 0 else right) else 5
        f.material_index = m
    for v in bm.verts:                                                      # the screen leans back and is bowed in plan, the sides lean in above the waist
        x, y, z = v.co
        if z > h - 0.6: k = min(1, (z - h + 0.6) / 0.3); v.co.z -= k * (0.2 * max(0, (y - 0.95) / (H - 0.95)) ** 1.7 + 0.07 * (x / w) ** 2 + 0.03 * max(0, (0.95 - y) / 0.6) ** 2)
        if z < -h + 0.5: k = min(1, (-h + 0.5 - z) / 0.3); v.co.z += k * (0.05 * max(0, (y - 1.4) / (H - 1.4)) ** 1.7 + 0.03 * (x / w) ** 2)
        if y > belt: v.co.x *= 1 - 0.03 * ((y - belt) / (H - belt)) ** 1.4
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free()
    for _ in range(10): me.materials.append(bpy.data.materials.new('m'))
    ob = bpy.data.objects.new('body', me); bpy.context.scene.collection.objects.link(ob); Ra = S['R'] + S['gap']
    def cut(bm):
        for z in S['axles']:
            for s in (1, -1):
                bmesh.ops.create_cone(bm, cap_ends=True, segments=(40, 22, 12)[lod], radius1=Ra, radius2=Ra, depth=1.0, matrix=TRS((s * (w - 0.42 + 0.5), S['R'] + 0.012, z), (0, math.pi / 2, 0)))
        for f in bm.faces: f.material_index = 3
    cm = bm_mesh(cut)
    for _ in range(10): cm.materials.append(bpy.data.materials.new('m'))
    co = bpy.data.objects.new('cut', cm); bpy.context.scene.collection.objects.link(co); b = ob.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = co; b.solver = 'EXACT'
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.objects.remove(co); return out

def bus_build(S, lod):
    w = S['w']; h = S['L'] / 2; H = S['H']; belt = S['belt']; wt = S['wtop']; fl = S['floor']; out = []; add = lambda p: out.append(p) if p is not None else None
    me = bus_shell(S, lod); surf = Surface(me, h); P, N, T, tm = arrays(me, 40 if lod < 2 else 60); bpy.data.meshes.remove(me); far = lod == 2
    for m, mat, col, al in ((0, 'paint', WHITE, 1), (1, 'trim' if far else 'glass', GLASS if far else (0.42, 0.5, 0.54), 1 if far else 0.42), (2, 'trim', (0.06, 0.062, 0.066), 1), (3, 'trim', (0.02, 0.02, 0.022), 1),
                             (5, 'trim' if far else 'glass', (0.03, 0.03, 0.035) if far else (0.012, 0.013, 0.016), 1), (9, 'trim', (0.8, 0.81, 0.82), 1)):
        if (tm == m).any(): out.append(dict(P=P, N=N, T=T[tm == m], mat=mat, col=col, a=al))
    left, right, doors = bus_spans(S); seats = bus_seats(S); B = (0.03, 0.03, 0.033); CAB = 'cabin'; wall = (0.62, 0.63, 0.62); blue = (0.09, 0.2, 0.4); yel = (0.92, 0.74, 0.08); step = fl + 0.24
    lampsF = [(0.86, 0.77, 0.2, 0.11), (0.62, 0.77, 0.2, 0.11)]
    for s in (1, -1):
        for cx, cy, ww, hh in lampsF: add(surf.patch('front', [(s * (cx - ww / 2), cy - hh / 2), (s * (cx + ww / 2), cy - hh / 2), (s * (cx + ww / 2), cy + hh / 2), (s * (cx - ww / 2), cy + hh / 2)], 'lampF', (1, 1, 1), 2, 1, 0.006 if lod == 0 else 0.03, 0.12))
        add(surf.patch('rear', [(s * 0.98, 1.0), (s * 1.12, 1.0), (s * 1.12, 1.42), (s * 0.98, 1.42)], 'lampB', (1, 1, 1), 1, 2, 0.006 if lod == 0 else 0.03, 0.1))
    if lod < 2:
        lining = np.isin(tm, (0, 5, 9, 2)) & (P[T].mean(axis=1)[:, 1] > 0.47); out.append(dict(P=P - N * 0.03, N=-N, T=T[lining][:, ::-1], mat=CAB, col=wall))   # the lining of walls and ceiling
        add(box((2 * w - 0.1, 0.04, 2 * h - 0.5), (0, fl - 0.02, 0), CAB, (0.2, 0.21, 0.23))); add(box((2 * w - 0.12, step - fl, 2.3), (0, (fl + step) / 2, -h + 1.33), CAB, (0.2, 0.21, 0.23)))
        for z in S['axles']:
            for s in (1, -1): add(box((0.2, 0.72, 1.26), (s * (w - 0.54), fl + 0.36, z), CAB, (0.3, 0.31, 0.33))); add(box((0.6, 0.04, 1.26), (s * (w - 0.34), fl + 0.72, z), CAB, (0.3, 0.31, 0.33)))   # the wheel housings: a wall and a lid, inside of what is cut out for the wheel
        for sx in (-0.5, 0.5): add(box((0.14, 0.02, 2 * h - 2.4), (sx, H - 0.12, -0.3), 'lampF', (0.5, 0.48, 0.42)))                 # the lights along the ceiling, on when the head lamps are
        bv = 0.03 if lod == 0 else 0
        for x, top, z in seats:
            add(box((0.41, 0.09, 0.42), (x, top - 0.045, z + 0.04), CAB, blue, (-0.05, 0, 0), bv, 1)); add(box((0.41, 0.56, 0.06), (x, top + 0.3, z - 0.2), CAB, blue, (-0.12, 0, 0), bv, 1))
            if lod == 0: add(box((0.3, 0.03, 0.03), (x, top + 0.61, z - 0.24), CAB, yel)); add(box((0.05, top - fl, 0.05), (x, (top + fl) / 2 - 0.05, z), CAB, (0.25, 0.25, 0.27)))
        sx, sy, sz = S['seat']                                              # the driver's place: a platform, the seat, the dashboard under the screen, the wheel, a pane behind
        add(box((1.02, 0.2, 1.75), (sx + 0.02, fl + 0.1, h - 1.25), CAB, (0.17, 0.17, 0.19))); add(box((0.46, 0.1, 0.44), (sx, sy - 0.05, sz + 0.04), CAB, (0.1, 0.1, 0.12), (-0.05, 0, 0), bv, 1)); add(box((0.46, 0.7, 0.08), (sx, sy + 0.36, sz - 0.24), CAB, (0.1, 0.1, 0.12), (-0.12, 0, 0), bv, 1))
        add(box((1.5, 0.34, 0.46), (0.3, belt - 0.1, h - 0.62), CAB, (0.07, 0.07, 0.08), (0.2, 0, 0), 0.05 if lod == 0 else 0)); add(box((0.04, 0.75, 1.1), (sx - 0.5, fl + 0.55, h - 1.5), CAB, (0.25, 0.26, 0.28)))
        add(dict(flat((sx - 0.05, 1.45, sz - 0.42), (0, 0, 1), 1.0, 1.2, 'glass', (0.4, 0.46, 0.5)), a=0.3))
        add(dots('42', (0.0, (wt + 2.74) / 2, surf.view('front', 0, (wt + 2.74) / 2)[0][2]), (1, 0, 0), (0, 1, -0.12), (0, 0.12, 1), 0.034))
        add(dots('42', (0, (wt + 2.74) / 2, surf.view('rear', 0, (wt + 2.74) / 2)[0][2]), (-1, 0, 0), (0, 1, 0), (0, 0, -1), 0.03))
        for s in (1, -1):                                                   # the mirrors, hung from the corners of the roof
            a = (s * (w - 0.1), 2.7, h - 0.28); b = (s * (w + 0.2), 2.62, h + 0.12); c = (s * (w + 0.2), 2.2, h + 0.14)
            add(rod(a, b, 0.022, 'trim', B, 6)); add(rod(b, (c[0], c[1] + 0.2, c[2]), 0.022, 'trim', B, 6)); add(box((0.2, 0.44, 0.08), c, 'trim', B, (0, 0, 0), 0.03 if lod == 0 else 0, 2)); add(flat((c[0], c[1], c[2] - 0.042), (0, 0, -1), 0.16, 0.38, 'chrome', (0.5, 0.55, 0.6)))
        add(box((1.7, 0.2, 2.5), (0, H + 0.08, -h + 2.4), 'trim', (0.76, 0.77, 0.79), (0, 0, 0), 0.07 if lod == 0 else 0, 2)); add(box((1.5, 0.16, 1.5), (0, H + 0.06, h - 2.6), 'trim', (0.76, 0.77, 0.79), (0, 0, 0), 0.06 if lod == 0 else 0, 2))   # the units on the roof
        for v, py in (('front', 0.54), ('rear', 0.76)):
            hp = surf.view(v, 0, py); k = 1 if v == 'front' else -1; add(box((0.5, 0.125, 0.012), (0, py, hp[0][2] + k * 0.008), 'trim', BLACK)); add(flat((0, py, hp[0][2] + k * 0.016), (0, 0, k), 0.48, 0.105, 'plate', (1, 1, 1), True))
    if lod == 0:
        add(seals(P, N, T, np.where(tm == 5, 0, np.where(tm == 0, 7, tm)), 0.02, 0.002))                                       # rubber between pane and band
        for s, v, spans in ((1, 'left', left), (-1, 'right', right)):
            for a, b in spans[:6 if s > 0 else 9]: add(surf.line(v, [(a + 0.02, 2.05), (b - 0.02, 2.05)], 0.035, 'trim', B, 0.003, 0.4))   # the opening lights at the top of the panes
            for z in np.arange(-h + 0.9, h - 0.6, 1.36):                    # the flaps of the skirt, and a strip to rub against
                if not (s < 0 and any(d1 - 0.05 < z < d0 + 0.05 for d1, d0 in doors)) and not any(abs(z - a) < 0.66 for a in S['axles']): add(surf.line(v, [(z, 0.47), (z, belt - 0.03)], 0.008, 'trim', (0.02, 0.02, 0.022), 0.002, 0.2))
            add(surf.line(v, [(-h + 0.25, 0.66), (h - 0.35, 0.66)] if s > 0 else [(-h + 0.25, 0.66), (doors[1][0] - 0.02, 0.66)], 0.05, 'trim', (0.05, 0.05, 0.055), 0.006, 0.5))
            for z in (h - 2.0, -h + 0.8): hs = surf.view(v, z, 0.86); add(box((0.012, 0.05, 0.11), tuple(hs[0] + hs[1] * 0.004), 'trim', AMBER, (0, 0, 0), 0.004, 1))
            for z in S['axles']:                                            # a lip round each wheel arch
                Ra = S['R'] + S['gap'] + 0.012; a0 = math.asin((S['clear'] + 0.02 - S['R']) / Ra); xw = s * (w + 0.004)
                add(grid([[(xw + s * dx, S['R'] + 0.012 + (Ra + dr) * math.sin(a), z + (Ra + dr) * math.cos(a)) for dr, dx in ((0.05, -0.004), (0.045, 0.014), (0.0, 0.016), (-0.012, -0.02))] for a in np.linspace(a0, math.pi - a0, 28)], 'trim', (0.05, 0.05, 0.055), angle=60, fix=True))
            add(surf.patch('front', [(s * 0.99, 0.72), (s * 1.08, 0.72), (s * 1.08, 0.82), (s * 0.99, 0.82)], 'trim', AMBER, 1, 1, 0.007, 0.12)); add(surf.patch('front', [(s * 0.74, 0.5), (s * 0.94, 0.5), (s * 0.94, 0.56), (s * 0.74, 0.56)], 'lampF', (1, 1, 1), 1, 1, 0.006, 0.12))
            add(surf.patch('rear', [(s * 0.98, 1.46), (s * 1.12, 1.46), (s * 1.12, 1.6), (s * 0.98, 1.6)], 'trim', AMBER, 1, 1, 0.007, 0.1)); add(surf.patch('rear', [(s * 0.98, 0.84), (s * 1.12, 0.84), (s * 1.12, 0.96), (s * 0.98, 0.96)], 'trim', (0.9, 0.9, 0.88), 1, 1, 0.007, 0.1))
            for cx, cy, ww, hh in lampsF: add(surf.line('front', [(s * (cx - ww / 2), cy - hh / 2), (s * (cx + ww / 2), cy - hh / 2), (s * (cx + ww / 2), cy + hh / 2), (s * (cx - ww / 2), cy + hh / 2), (s * (cx - ww / 2), cy - hh / 2)], 0.012, 'chrome', SILVER, 0.008, 0.2, 0.12))
            wa, wb = surf.view('front', s * 0.5 - 0.18, belt + 0.04, 0), surf.view('front', s * 0.5 + 0.22, belt + 0.7, 0); add(rod(tuple(wa[0] + wa[1] * 0.02), tuple(wb[0] + wb[1] * 0.02), 0.009, 'trim', BLACK, 5))
            for sx2 in (0.42,): add(rod((s * sx2, H - 0.42, -h + 0.7), (s * sx2, H - 0.42, h - 2.2), 0.016, CAB, yel, 6))            # rails to hold on to
        add(surf.patch('rear', [(-0.5, 2.82), (0.5, 2.82), (0.5, 2.87), (-0.5, 2.87)], 'lampB', (1, 1, 1), 1, 1, 0.006))
        for k in range(6): add(surf.line('rear', [(-0.8, 0.66 + k * 0.045), (0.8, 0.66 + k * 0.045)], 0.014, 'trim', (0.16, 0.16, 0.17), 0.004, 0.4))                                # the louvres over the engine
        add(surf.line('rear', [(-0.9, 1.0), (0.9, 1.0), (0.9, 1.44), (-0.9, 1.44), (-0.9, 1.0)], 0.008, 'trim', (0.02, 0.02, 0.022), 0.002, 0.3))
        for d1, d0 in doors:                                                # a post at each side of a door and a rail on each leaf, the rubber where the leaves meet
            m = (d1 + d0) / 2
            for z in (d1 + 0.12, d0 - 0.12, m - 0.2, m + 0.2): add(rod((-w + 0.14, fl + 0.5, z), (-w + 0.14, fl + 1.5, z), 0.014, CAB, yel, 6))
            for z in (d1 - 0.06, d0 + 0.06): add(rod((-w + 0.2, fl, z), (-w + 0.2, H - 0.2, z), 0.018, CAB, yel, 6))
            add(surf.line('right', [(m, 0.5), (m, wt - 0.02)], 0.03, 'trim', (0.02, 0.02, 0.022), 0.004, 0.4))
        for z in np.arange(-h + 2.2, h - 2.4, 1.6): add(rod((0.42, H - 0.42, z), (0.42, H - 0.2, z), 0.012, CAB, yel, 5)); add(rod((-0.42, H - 0.42, z), (-0.42, H - 0.2, z), 0.012, CAB, yel, 5))
        wy = sy - 0.05 + 0.3; wz = sz - 0.06 + 0.42; add(rod((sx, wy - 0.02, wz), (sx, belt - 0.2, wz + 0.3), 0.022, CAB, BLACK))
        for q in steering(S): add(moved(dict(q, mat=CAB), TRS((sx, wy, wz), (0.95, 0, 0), (1.22, 1.22, 1.22))))
        for hz in (-h + 3.6, h - 3.4): add(box((0.7, 0.03, 0.7), (0, H + 0.012, hz), 'trim', (0.7, 0.71, 0.73), (0, 0, 0), 0.012, 1))                                             # hatches in the roof
    wheels = [] if far else wheel(S['R'], S['tw'], lod, True)
    if far:
        base = wheel(S['R'], S['tw'], 2, True)
        for z in S['axles']:
            for s in (1, -1):
                for q in base: out.append(moved(q, TRS((s * (S['track'] - S['tw'] / 2), S['R'], z), (0, 0 if s > 0 else math.pi, 0))))
    return out, wheels

def designs():
    D = {}
    D['sedan'] = car2(4.7, 1.83, 1.45, 2.76, 0.34, 0.225, 0.88, 0.84, 1.0, 1.06, 0.28, -0.98, -1.66, 1.01, pillars=[-0.32], bright=True, plate='LW 2041', options=dict(sign=taxi_sign))
    D['hatch'] = car2(4.08, 1.77, 1.48, 2.58, 0.325, 0.205, 0.8, 0.86, 1.02, 1.02, 0.32, -1.36, -1.74, 1.02, cl=0.16, pillars=[-0.2], hatch=True, deckh=1.06, plate='KT 705', tipr=0.84, doorend=-1.0)
    D['suv'] = car2(4.62, 1.88, 1.68, 2.72, 0.385, 0.24, 0.86, 0.99, 1.15, 1.0, 0.3, -1.62, -2.0, 1.2, cl=0.21, pillars=[-0.22, -1.16], hatch=True, deckh=1.2, seaty=0.62, gap=0.05, flare=0.03, clad=True, lip=0.05, plate='RN 3186', tipr=0.86, tumble=0.36, doorend=-1.02)
    D['van'] = car2(5.2, 1.98, 2.0, 3.2, 0.35, 0.225, 0.98, 0.98, 1.16, 1.98, 1.3, -2.26, -2.4, 1.2, cl=0.19, pillars=[0.42], solid=[(0.3, -2.2)], hatch=True, deckh=1.22, lampy=1.2, beltc=1.16, beltr=1.18, seaty=0.74, back=False, doors=2, cabend=0.5, steel=True, tumble=0.14, d8=0.12,
                    plate='DL 5520', tipf=0.86, tipr=0.92, rc=0.4, barrel=0.01, gloss=False, peak=-0.5, cowlcr=0.7)
    p = car2(5.3, 1.92, 1.8, 3.25, 0.395, 0.25, 0.92, 1.06, 1.24, 1.2, 0.62, -0.56, -0.78, 1.16, cl=0.25, pillars=[-0.1], hatch=True, deckh=1.17, beltc=1.16, beltr=1.16, seaty=0.66, back=False, doors=2, cabend=-0.45, gap=0.06, flare=0.05, lip=0.05,
             clad=True, tumble=0.3, tipr=0.93, rc=0.3, barrel=0.01, plate='HB 6614', doorend=-0.6)
    p['cuts'] = [('top', [(-0.83, -0.95), (0.83, -0.95), (0.83, -2.5), (-0.83, -2.5)], 0.46, 2)]; p['fin'] = 0.0; p['shut'].append([(-0.86, 0.4), (-0.86, 1.14)]); D['pickup'] = p
    # the bus
    Lb = 10.6; h = Lb / 2; fl = 0.36
    D['bus'] = dict(L=Lb, W=2.52, H=3.0, w=1.26, R=0.48, tw=0.3, clear=0.3, gap=0.07, belt=1.0, wtop=2.4, floor=fl, axles=[h - 2.5, -h + 3.1], track=1.215, seat=[0.62, fl + 0.2 + 0.5, h - 1.45], low=fl + 0.22, own=bus_build, plate='BN 4127')
    D['bus']['rows'] = [[round(x, 3), round(top + 0.02, 3), round(z, 3), round(top - 0.08 if any(abs(z - a) < 0.62 for a in D['bus']['axles']) else top - 0.44, 3)] for x, top, z in bus_seats(D['bus'])]    # (the last: below this nothing of who sits there is kept; over a wheel that is the housing's lid)
    return D

if __name__ == '__main__':
    D = designs()
    for name in sys.argv[1:] or D: make(name, D[name])
