# Models the street's vehicles in Blender's Python API and writes them as GLB: /home/user/bpyenv/bin/python web/street/tools/make-vehicles.py [kind ...]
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
        loc, nrm, idx, dist = self.bvh.ray_cast(Vector(o), Vector(d).normalized()); return (np.array(loc), np.array(nrm)) if loc is not None else None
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
            out.append(lathe([(h * 0.5, rr - 0.02), (h * 0.2, rr * 0.8), (h * 0.25, rr * 0.5), (h * 0.62, rr * 0.42), (h * 0.66, rr * 0.2), (h * 0.66, 0.001)], 24, 'chrome', (0.62, 0.64, 0.66), 40))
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

# ------------------------------------------------------------------ a whole vehicle
def build(S, lod):
    me = body(S, (2, 1, 1)[lod], (None, None, S.get('far', 0.3))[lod]); surf = S.setdefault('surface', Surface(me, S['L'] / 2)) if lod == 0 else S['surface']
    P, N, T, tm = arrays(me, 42 if lod < 2 else 60); bpy.data.meshes.remove(me); out = []
    for m, mat, col in ((0, 'paint', WHITE), (1, 'glass' if lod < 2 else 'trim', GLASS), (2, 'trim', BLACK), (3, 'trim', (0.02, 0.02, 0.022))):
        if (tm == m).any(): out.append(dict(P=P, N=N, T=T[tm == m], mat=mat, col=col))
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
                zz = h[0][2] + (0.012 if v == 'front' else -0.012); add(box((0.5, 0.115, 0.012), (0, py, zz), 'trim', (0.93, 0.93, 0.9)))
                if lod == 0:
                    add(box((0.52, 0.135, 0.008), (0, py, zz - (0.004 if v == 'front' else -0.004)), 'trim', BLACK))
                    for i, cx in enumerate((-0.19, -0.13, -0.07, 0.01, 0.07, 0.13, 0.19)): add(box((0.038, 0.06 if i % 3 else 0.045, 0.004), (cx, py - (0 if i % 3 else 0.007), zz + (0.007 if v == 'front' else -0.007)), 'trim', (0.08, 0.08, 0.09)))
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
def write_glb(path, groups, extras):
    """groups: name -> parts. One mesh a group and material, corners welded, normals and colours as bytes."""
    buf = bytearray(); views = []; accs = []; meshes = []; nodes = []; mats = {}
    def view(data, target):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(data), target=target)); buf.extend(data); return len(views) - 1
    total = 0
    for name, parts in groups.items():
        by = {}
        for p in parts: by.setdefault(p['mat'], []).append(p)
        for mat, ps in by.items():
            Ps = []; Ns = []; Cs = []; Ts = []; base = 0
            for p in ps:
                used = np.unique(p['T']); re = np.full(len(p['P']), -1); re[used] = np.arange(len(used)); Ps.append(p['P'][used]); Ns.append(p['N'][used]); Cs.append(np.tile(np.array(p['col'], np.float32), (len(used), 1))); Ts.append(re[p['T']] + base); base += len(used)
            P = np.concatenate(Ps).astype(np.float32); N = np.concatenate(Ns); C = np.concatenate(Cs); T = np.concatenate(Ts)
            if not len(T): continue
            Nb = np.round(np.clip(N, -1, 1) * 127).astype(np.int8); Cb = np.maximum(np.round(np.clip(C, 0, 1) ** 2.2 * 255), (C.max(axis=1, keepdims=True) > 0) * 1).astype(np.uint8)   # colours are given as seen and stored linear, as glTF wants them
            key = np.concatenate([np.round(P * 5000).astype(np.int64), Nb.astype(np.int64) // 6, Cb.astype(np.int64)], axis=1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            P, Nb, Cb, T = P[first], Nb[first], Cb[first], inv.reshape(-1)[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; total += len(T)
            n4 = np.zeros((len(P), 4), np.int8); n4[:, :3] = Nb; c4 = np.full((len(P), 4), 255, np.uint8); c4[:, :3] = Cb; big = len(P) > 65535; idx = T.astype(np.uint32 if big else np.uint16)
            a = len(accs); accs.append(dict(bufferView=view(P.tobytes(), 34962), componentType=5126, count=len(P), type='VEC3', min=P.min(axis=0).tolist(), max=P.max(axis=0).tolist()))
            views[-1]['byteStride'] = 12; accs.append(dict(bufferView=view(n4.tobytes(), 34962), componentType=5120, normalized=True, count=len(P), type='VEC3')); views[-1]['byteStride'] = 4
            accs.append(dict(bufferView=view(c4.tobytes(), 34962), componentType=5121, normalized=True, count=len(P), type='VEC4')); views[-1]['byteStride'] = 4
            accs.append(dict(bufferView=view(idx.tobytes(), 34963), componentType=5125 if big else 5123, count=idx.size, type='SCALAR'))
            mats.setdefault(mat, len(mats)); meshes.append(dict(name=f'{name}_{mat}', primitives=[dict(attributes=dict(POSITION=a, NORMAL=a + 1, COLOR_0=a + 2), indices=a + 3, material=mats[mat])])); nodes.append(dict(name=f'{name}_{mat}', mesh=len(meshes) - 1))
    while len(buf) % 4: buf.append(0)
    gltf = dict(asset=dict(version='2.0', generator='living-world make-vehicles.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=meshes,
                materials=[dict(name=m) for m in mats], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    js = json.dumps(gltf, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(buf))); fh.write(struct.pack('<II', len(js), 0x4E4F534A)); fh.write(js); fh.write(struct.pack('<II', len(buf), 0x004E4942)); fh.write(buf)
    return total

def make(name, S):
    groups = {}; count = []
    for lod in (0, 1, 2):
        b, wh = build(S, lod); groups[f'body{lod}'] = b; count.append(tris(b) + 4 * tris(wh))
        if wh: groups[f'wheel{lod}'] = wh
    if not S.get('nodriver'): groups['driver'] = driver(S)
    for k, fn in S.get('options', {}).items(): groups[k] = fn(S)
    if 'swheel' in S: groups['steer'] = steering(S)
    extras = dict(steer=[S['seat'][0], S['swheel'][1], S['swheel'][0], 0.42] if 'swheel' in S else None, axles=S['axles'], track=round(S['track'] - S['tw'] / 2, 3), R=S['R'], long=S['L'] / 2, half=S['w'], seat=S['seat'], triangles=count)
    os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, name + '.glb'); write_glb(path, groups, extras); print(name, 'triangles', count, 'bytes', os.path.getsize(path)); S.pop('surface', None)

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

def bus_extra(S, lod, surf):
    w = S['w']; h = S['L'] / 2; out = []; add = lambda p: out.append(p) if p is not None else None
    if lod < 2:
        add(surf.patch('front', [(-w * 0.8, S['H'] - 0.42), (w * 0.8, S['H'] - 0.42), (w * 0.8, S['H'] - 0.14), (-w * 0.8, S['H'] - 0.14)], 'trim', (0.02, 0.02, 0.024), 6, 2, 0.008 if lod == 0 else 0.02))   # the destination box
        for i, cx in enumerate(np.linspace(-0.6, 0.6, 9)):
            if lod == 0: add(surf.patch('front', [(cx - 0.05, S['H'] - 0.36), (cx + 0.05, S['H'] - 0.36), (cx + 0.05, S['H'] - (0.2 if i % 4 else 0.26)), (cx - 0.05, S['H'] - (0.2 if i % 4 else 0.26))], 'lampF', (1, 0.6, 0.15), 1, 1, 0.012))
        for z0 in S['doors']:                                              # doors on the kerb side: two glazed leaves
            for v in ('right',) if S.get('doorside', 'right') == 'right' else ('left',):
                for dz in (0, 0.62):
                    add(surf.patch(v, [(z0 - dz, 0.42), (z0 - dz - 0.58, 0.42), (z0 - dz - 0.58, 2.2), (z0 - dz, 2.2)], 'trim', (0.03, 0.035, 0.04), 1, 2, 0.01 if lod == 0 else 0.02))
                    if lod == 0: add(surf.line(v, [(z0 - dz, 0.4), (z0 - dz - 0.58, 0.4), (z0 - dz - 0.58, 2.22), (z0 - dz, 2.22), (z0 - dz, 0.4)], 0.03, 'trim', (0.12, 0.12, 0.13), 0.013, 0.3))
        for s in (1, -1): add(box((0.3, 0.13, S['L'] * 0.55), (s * (w - 0.45), S['H'] + 0.02, -0.5), 'trim', (0.75, 0.76, 0.78), (0, 0, 0), 0.03 if lod == 0 else 0))
        add(box((1.5, 0.2, 2.2), (0, S['H'] + 0.05, -h + 2.2), 'trim', (0.7, 0.71, 0.73), (0, 0, 0), 0.05 if lod == 0 else 0))                               # the air conditioning on the roof
        iw = w - 0.12
        if lod == 0:                                                       # rows of seats and the rails to hold on to
            for z in np.arange(S['cabin'][1] + 0.9, S['cabin'][0] - 1.6, 0.82):
                for sx in (-iw + 0.5, iw - 0.5): add(box((0.86, 0.1, 0.42), (sx, 0.82, z), 'trim', (0.12, 0.2, 0.32), (0, 0, 0), 0.03, 1)); add(box((0.86, 0.5, 0.07), (sx, 1.12, z - 0.2), 'trim', (0.12, 0.2, 0.32), (-0.1, 0, 0), 0.03, 1))
            for sx in (-0.4, 0.4): add(rod((sx, S['H'] - 0.35, S['cabin'][1] + 0.6), (sx, S['H'] - 0.35, S['cabin'][0] - 1.5), 0.016, 'chrome', (0.8, 0.7, 0.2), 6))
    return out

def designs():
    D = {}
    D['sedan'] = car(4.72, 1.83, 1.45, 2.78, 0.335, 0.225, 0.17, 0.75, 0.92, 0.12, -1.02, 0.93, deck=-1.72, pillars=[-0.33], bright=True, options=dict(sign=taxi_sign))
    D['hatch'] = car(4.05, 1.76, 1.47, 2.56, 0.315, 0.205, 0.16, 0.78, 0.98, 0.3, -1.42, 0.98, pillars=[-0.18], hood=0.93, slope=0.2, fo=0.8)
    D['suv'] = car(4.6, 1.87, 1.68, 2.7, 0.37, 0.235, 0.21, 0.84, 0.98, 0.3, -1.72, 1.12, pillars=[-0.2, -1.15], belt=1.08, hood=1.04, slope=0.16, seaty=0.6, gap=0.07, fo=0.86,
                   strips=[[(-2.25, 0.3), (2.25, 0.3)]])
    v = car(5.2, 1.98, 2.02, 3.2, 0.35, 0.225, 0.19, 0.9, 1.95, 1.45, -2.38, 1.3, belt=1.12, hood=1.06, slope=0.07, fo=0.95, seaty=0.72, back=False, doors=2, cabend=0.55, ro=0.9, ri=0.84, d6=0.14, d7=0.05, steel=True, bigmirror=True, cowlcr=0.6, rsseg='rs2')
    v['stations'] = [s if not (s[5] and s[0] < 0.6 and s[6].get('seg') == 'cab') else (*s[:6], {**s[6], 'seg': 'pillar'}) for s in v['stations']]   # no windows along the load space
    i = next(k for k, s in enumerate(v['stations']) if s[6].get('seg') == 'cab'); h0 = v['stations'][i]; v['stations'][i + 1:i + 1] = [st(0.62, h0[1], h0[2], h0[3] + 0.005, 2.02, 1, seg='pillar')]
    v['shut'] += [[(0.5, 0.3), (0.5, 1.9)], [(-0.75, 0.3), (-0.75, 1.9)], [(0.5, 1.9), (-0.75, 1.9)]]; v['handles'] = [(v['handles'][0][0], 1.0), (0.38, 1.0)]; v['fin'] = 0; v.pop('fin'); v['mirror'] = (1.75, 1.2)
    v['rear']['lamp'] = (0.78, 0.96, 0.66, 1.08); v['rear']['plate'] = 0.75; v['toplines'] = []; v['wipers'] = [((0.35, 1.2), (-0.2, 1.5)), ((-0.35, 1.2), (-0.8, 1.45))]; D['van'] = v
    p = car(5.3, 1.92, 1.8, 3.25, 0.39, 0.25, 0.24, 0.92, 1.25, 0.6, -0.72, 1.12, deck=-0.98, belt=1.14, hood=1.1, seaty=0.66, gap=0.08, fo=0.92, back=False, doors=2, cabend=-0.62, extra=bed, strips=[[(-2.6, 0.34), (2.6, 0.34)]])
    k = next(i for i, s in enumerate(p['stations']) if s[0] == -0.98); p['stations'][k] = st(-0.98, 0.96, 0.24, 1.15, 1.16, 0, crall=0.8, seg='open'); p['stations'][k + 1:] = [st(-2.5, 0.96, 0.26, 1.15, 1.16, 0, crall=0.8), st(-2.62, 0.93, 0.3, 1.12, 1.13, 0, crall=0.5), st(-2.65, 0.8, 0.42, 0.9, 0.92, crall=0.3)]
    p['bed'] = (-1.05, -2.45); p['rear'] = dict(lamp=(0.72, 0.92, 0.72, 1.08), plate=0.62, dark=(0.9, 0.34, 0.5)); p['fin'] = 0.0; p['toplines'] = p['toplines'][:1]; p['shut'] += [[(-1.0, 0.36), (-1.0, 1.12)]]; D['pickup'] = p
    # the bus: a long box with a deep screen, low floor, doors on the kerb side
    w = 1.26; Lb = 10.6; h = Lb / 2; zs = [h - 1.3 - 1.45 * k for k in range(6)]
    s = [st(h, w * 0.86, 0.5, 0.9, 0.95, crall=0.3), st(h - 0.06, w * 0.97, 0.33, 1.02, 1.06, cr=0.8, seg='ws'), st(h - 0.26, w, 0.3, 1.05, 3.0, 1, cr=0.6, seg='cab')]
    for z in zs: s += [st(z + 0.05, w, 0.3, 1.05, 3.02, 1, seg='pillar'), st(z - 0.05, w, 0.3, 1.05, 3.02, 1, seg='cab')]
    s += [st(-h + 0.5, w, 0.3, 1.05, 3.0, 1, cr=0.5, seg='pillar'), st(-h + 0.12, w, 0.34, 1.05, 2.96, 1, cr=0.6, seg='rs'), st(-h + 0.02, w * 0.96, 0.4, 1.4, 1.5, cr=0.8), st(-h, w * 0.85, 0.55, 1.2, 1.25, crall=0.3)]
    D['bus'] = dict(L=Lb, W=2.52, H=3.02, w=w, R=0.48, tw=0.3, clear=0.3, belt=1.05, axles=[h - 2.5, -h + 3.1], track=w - 0.01, floor=0.42, stations=s, cabin=(h - 0.5, -h + 0.6), seat=[0.62, 0.95, h - 1.5], rows=[], bf=0.985, ro=0.955, ri=0.9, d6=0.3, d7=0.1, beltcr=0.2, railcr=0.5, steel=True, gap=0.07, rake=0.3,
                    front=dict(lamp=(0.72, 1.14, 0.62, 0.78), rise=0, skew=0.1, grilles=[(0.5, 0.5, 0.45, 0.6, 3)], plate=0.75), rear=dict(lamp=(0.9, 1.12, 0.8, 1.25), skew=0.1, plate=0.7, dark=(0.8, 1.6, 2.5)),
                    shut=[], strips=[[(-h + 0.3, 0.42), (h - 0.3, 0.42)]], mirror=(h - 0.35, 2.3), bigmirror=True, wipers=[((0.5, 1.12), (0.15, 1.9)), ((-0.5, 1.12), (-0.85, 1.9))], doors=[h - 0.6, -0.3], extra=bus_extra, far=0.45)
    # the open car one drives oneself: two seats, a screen in a frame, a roll hoop behind each seat
    r = car(4.1, 1.78, 1.26, 2.5, 0.33, 0.225, 0.15, 0.7, 0.72, 0.22, -0.9, 0.86, deck=-1.0, belt=0.84, hood=0.8, seaty=0.48, back=False, doors=2, open=True, cabend=-0.78, nodriver=True, bright=True, fo=0.78)
    k = next(i for i, s in enumerate(r['stations']) if s[5]); hd = r['stations'][k]; cl = hd[2]
    r['stations'][k:k + 2] = [st(0.22, 0.89, cl, 0.85, 1.25, 1, cr=0.9, seg='pillar', d6=0.07, d7=0.03), st(0.17, 0.89, cl, 0.85, 1.25, 1, cr=0.9, seg='open5', d6=0.07, d7=0.03), st(0.1, 0.89, cl, 0.85, 0.86, 0, cr=0.9, crfrom=5, seg='open'), st(-0.85, 0.89, cl, 0.86, 0.87, 0, cr=0.8, seg='body')]
    r['rows'] = []; r.pop('fin'); r['exhaust'] = [-0.5, 0.5]; r['seat'][2] = -0.38; r['swheel'] = (0.26, 0.93)
    def hoops(S, lod, surf):
        out = []
        if lod < 2:
            for s in (1, -1): out.append(torus(0.17, 0.022, (s * S['seat'][0], 0.9, -0.84), 'chrome', SILVER, (0, 0, 0), 14 if lod == 0 else 8, 6 if lod == 0 else 4, (1, 1.35, 1)))
        return out
    r['extra'] = hoops; D['roadster'] = r
    return D

if __name__ == '__main__':
    D = designs()
    for name in sys.argv[1:] or D: make(name, D[name])
