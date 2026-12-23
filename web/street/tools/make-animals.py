"""Rocketbox animals (Microsoft, MIT) -> the compact GLBs of web/street/models/animals. Needs Blender as a Python module (bpy), Pillow and numpy.
  python make-animals.py <microsoft-rocketbox folder> <output folder> [name ...]
Each file holds one skeleton, a mesh per level of detail (<name>.0 is the finest) and WebP pictures. The skeleton is made plain: every joint keeps its place
but loses its turn, so at rest all axes are those of the animal (x to its left, y up, z ahead), and gaits.js can speak of angles without knowing the rig."""
import sys, os, io, json, struct
import bpy, numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3:]
# lod: share of the triangles kept (above 1: subdivided first). size: side of the pictures. drop: joints not needed (their weights go to the parent). eyes stay with the head.
ANIMALS = {
    'horse':    dict(file='Horse_Brown_Saddle_01', tex='horse_brown_saddle', size=1024, lod=[4, 1, 0.3], drop=['Eye', 'Mouth'], lift=1.35, shine=(0.86, 1.7)),
    'shepherd': dict(file='Dog_GermanShepard_01', tex='shepherd_dog', size=1024, lod=[4, 1, 0.3], drop=['Eye'], lift=1.0, shine=(0.92, 0.7)),
    'beagle':   dict(file='Dog_Beagle_01', tex='beagle', size=1024, lod=[4, 1, 0.3], drop=['Eye'], lift=0.92, shine=(0.92, 0.6)),
    'sparrow':  dict(file='Bird_Sparrow_01', tex='sparrow', size=512, lod=[1, 0.35], drop=['Toe', 'Mouth'], lift=1.0, shine=(0.85, 0.6)),
    'pigeon':   dict(file='Bird_Sparrow_01', tex='sparrow', size=512, lod=[1, 0.35], drop=['Toe', 'Mouth'], lift=1.0, shine=(0.8, 0.5), made='pigeon'),      # (there is none in the library: the sparrow in another shape and other feathers)
    'gull':     dict(file='Bird_Sparrow_01', tex='sparrow', size=256, lod=[1, 0.35], drop=['Toe', 'Mouth'], lift=1.0, shine=(0.85, 0.3), made='gull'),
    'mallard':  dict(file='Bird_Duck_Male_01', tex='duck_male', size=512, lod=[1, 0.4], drop=['Clavicle', 'Arm', 'Hand', 'Finger', 'Mouth'], lift=1.0, shine=(0.8, 0.9)),
    'hen':      dict(file='Bird_Duck_Female_01', tex='duck_female', size=512, lod=[], drop=['Clavicle', 'Arm', 'Hand', 'Finger', 'Mouth'], lift=1.0, shine=(0.8, 0.9)),
    'goose':    dict(file='Bird_Goose_Grey_01', tex='goose_gray', size=512, lod=[1, 0.35], drop=['Clavicle', 'Arm', 'Hand', 'Mouth'], lift=1.0, shine=(0.8, 0.9)),
}

def axes(v): v = np.asarray(v, float); return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)      # Blender's (x, y, z), animal looking to -y  ->  y up, looking to +z
def srgb(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def back(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def webp(a, quality, **more): f = io.BytesIO(); Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + 0.5)).save(f, 'WEBP', quality=quality, method=6, **more); return f.getvalue()

def load(path, size=None):
    im = Image.open(path).convert('RGB'); s = size or im.size
    return np.asarray(im if im.size == tuple(s) else im.resize(s, Image.LANCZOS), np.float32) / 255
def upright(n):
    """Whether green points up the picture (OpenGL): slopes that come from one height must agree with each other, d(slope x)/dy = d(slope y)/dx."""
    v = n * 2 - 1; z = np.maximum(v[..., 2], 0.2); p, q = v[..., 0] / z, v[..., 1] / z; a = -(np.roll(p, -1, 0) - np.roll(p, 1, 0)); b = np.roll(q, -1, 1) - np.roll(q, 1, 1); return float((a * b).sum()) > 0
def pictures(folder, stem, size, lift, shine):
    """Colour (lifted: the brown horse is painted very dark), normals the right way up, and roughness from the shine picture."""
    c = load(f'{folder}/{stem}_color.tga', size); c = back(srgb(c) * lift ** 2.2) if lift != 1 else c
    n = load(f'{folder}/{stem}_bump.tga', size); full = load(f'{folder}/{stem}_bump.tga')
    if not upright(full): n[..., 1] = 1 - n[..., 1]
    v = n * 2 - 1; v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-5); n = v * 0.5 + 0.5
    s = load(f'{folder}/{stem}_specular.tga', (size[0] // 2, size[1] // 2)).max(-1); rough = np.clip(shine[0] - s * shine[1], 0.22, 1); o = np.zeros((*rough.shape, 3)); o[..., 0] = 1; o[..., 1] = rough; o[..., 2] = np.clip((s - 0.55) * 4, 0, 1)
    print('  ', stem, 'green up' if upright(full) else 'green down', 'shine', round(float(s.mean()), 3), round(float(s.max()), 3)); return c, n, o

def read(spec):
    bpy.ops.wm.read_factory_settings(use_empty=True); a = spec['file']; bpy.ops.import_scene.fbx(filepath=f'{SRC}/Assets/Animals/{a}/Export/{a}.fbx')
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); body = next(o for o in bpy.data.objects if o.type == 'MESH')
    clean = lambda n: n.split(' ', 1)[1].replace('Xtra ', '').replace('EarR', 'Ear R').replace(' ', '') if ' ' in n else n
    joints, index = [], {}
    def walk(b, parent):
        n = clean(b.name); gone = any(d in n for d in spec['drop'])
        if not gone: index[b.name] = len(joints); joints.append(dict(name=n, at=axes(rig.matrix_world @ b.head_local), parent=parent)); parent = index[b.name]
        else: index[b.name] = parent
        for c in b.children: walk(c, parent)
    for b in rig.data.bones:
        if not b.parent: walk(b, -1)
    # the studio's rig hangs the forelegs from the neck, and hind legs and tail from the first vertebra: here they hang from the chest and from the pelvis, so that a neck can bend alone
    place = {j['name']: i for i, j in enumerate(joints)}; chest = next(place[n] for n in ('Spine2', 'Spine1', 'Spine') if n in place)
    for j in joints:
        if j['name'].endswith('Clavicle'): j['parent'] = chest
        if j['name'].endswith('Thigh') or j['name'] == 'Tail': j['parent'] = place['Pelvis']
    return body, joints, index

def level(body, share, index):
    """The mesh with this share of its triangles, as arrays with one row per corner that differs."""
    for m in list(body.modifiers): body.modifiers.remove(m)
    if share > 1: m = body.modifiers.new('fine', 'SUBSURF'); m.levels = 1; m.render_levels = 1; m.boundary_smooth = 'PRESERVE_CORNERS'; m.uv_smooth = 'PRESERVE_BOUNDARIES'
    if share < 1: m = body.modifiers.new('plain', 'DECIMATE'); m.ratio = share; m.use_collapse_triangulate = True
    ob = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ob.to_mesh(preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()); me.calc_loop_triangles(); W = np.array(body.matrix_world)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = axes(co.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3])
    no = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3) @ W[:3, :3].T; no = axes(no / np.linalg.norm(no, axis=1, keepdims=True))
    uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * [1, -1] + [0, 1]
    names = [index.get(g.name, 0) for g in body.vertex_groups]; J = np.zeros((len(co), 4), int); Q = np.zeros((len(co), 4))
    for v in me.vertices:
        by = {}
        for g in v.groups:
            if g.weight > 0: by[names[g.group]] = by.get(names[g.group], 0) + g.weight
        for k, (j, w) in enumerate(sorted(by.items(), key=lambda t: -t[1])[:4]): J[v.index, k] = j; Q[v.index, k] = w
    Q /= np.maximum(Q.sum(1, keepdims=True), 1e-9); parts = {}
    for t in me.loop_triangles: parts.setdefault(me.materials[t.material_index].name if me.materials else '', []).append(list(t.loops))
    vi = np.array([l.vertex_index for l in me.loops]); out = {}
    for name, tris in parts.items():
        l = np.array(tris).reshape(-1); key = np.round(np.concatenate([co[vi[l]] * 2e4, no[l] * 60, uv[l] * 4096], 1)).astype(int)
        _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True); s = l[first]
        out[name] = dict(position=co[vi[s]], normal=no[s], uv=uv[s], joints=J[vi[s]], weights=Q[vi[s]], index=inverse.reshape(-1))
    ob.to_mesh_clear(); return out

def strands(n=256, m=512, seed=3):
    """A picture of hair: four locks side by side, root at the top, thinning out towards the tips. Colour and coverage."""
    r = np.random.default_rng(seed); a = np.zeros((m, n)); c = np.zeros((m, n)); y = np.linspace(0, 1, m); X = np.arange(n)
    for lock in range(4):
        w = n / 4; mid = w * (lock + 0.5)
        for _ in range(80):
            x0 = mid + r.uniform(-0.44, 0.44) * w; end = 0.45 + 0.55 * r.random(); bow = r.uniform(-0.1, 0.1) * w; x = x0 + (mid - x0) * 0.74 * y ** 1.5 + bow * np.sin(y * np.pi * r.uniform(0.7, 1.6)); thick = r.uniform(1.4, 3.2); tone = r.uniform(0.35, 1)
            wide = thick * np.clip((end - y) / (0.35 * end), 0, 1) ** 0.6; k = np.clip(wide[:, None] / 2 + 0.5 - np.abs(X[None] - x[:, None]), 0, 1) * (y[:, None] < end); c = np.where(k > 0.3, tone, c); a = np.maximum(a, k)
    for _ in range(3): grown = np.maximum(c, np.maximum(np.roll(c, 1, 1), np.roll(c, -1, 1))); c = np.where(c > 0, c, grown)       # (colour runs a little past the edge, so that no light seam shows)
    return c, a

def hair(body, joints):
    """The horse's tail and mane as locks of hair, besides the painted ones: strips that hang from the dock and from the crest of the neck. uv.y runs from root to tip."""
    r = np.random.default_rng(5); name = {j['name']: i for i, j in enumerate(joints)}; P, N, U, J, W, I = [], [], [], [], [], []; pos, jo, we = body['position'], body['joints'], body['weights']
    def strip(line, side, normal, lock, skin, tip=1):                                # (tip: how far down the picture the strip ends; a tail's strips run to a point themselves, the last thin hairs would only be specks)
        base = len(P); n = len(line) - 1
        for k, p in enumerate(line):
            for e in (-1, 1): P.append(p + side[k] * e); N.append(normal[k]); U.append([(lock + 0.5 + e * 0.48) / 4, k / n * tip]); q, w = skin(k / n, p); J.append(q); W.append(w)
        for k in range(n): a = base + k * 2; I.extend([a, a + 2, a + 1, a + 1, a + 2, a + 3])
    dock = joints[name['Tail']]['at']; tail = [joints[name[t]]['at'][2] for t in ('Tail', 'Tail1', 'Tail2', 'Tail3')]; ids = [name[t] for t in ('Tail', 'Tail1', 'Tail2', 'Tail3')]
    def along(_, p):
        z = p[2]; k = max(0, sum(z < t for t in tail) - 1); f = np.clip((tail[k] - z) / ((tail[k] - tail[k + 1]) if k < 3 else 0.3), 0, 1) if k < 3 else 0; f = max(0, (f - 0.35) / 0.65); return [ids[k], ids[min(3, k + 1)], 0, 0], [1 - f, f, 0, 0]
    for i in range(58):
        a = r.uniform(0, 2 * np.pi); start = r.uniform(0.02, 0.42) ** 1.2; long = r.uniform(0.62, 1.0) * (1 - start * 0.35); d = np.array([np.cos(a), np.sin(a), 0]); swell = r.uniform(0.02, 0.075); line, side, nor = [], [], []; tw = r.uniform(-0.6, 0.6)
        for k in range(8):
            t = k / 7; rad = 0.022 + swell * np.sin(min(1, t * 1.25) * np.pi * 0.62) * (1 - 0.35 * t); p = np.array([dock[0], 1.40 - 0.02 * t, dock[2] - 0.06 - start * 0.8 - long * t]) + d * rad; q = a + np.pi / 2 + tw * t; line.append(p); side.append(np.array([np.cos(q), np.sin(q), 0]) * (0.021 + 0.012 * np.sin(np.pi * t)) * (1 - 0.8 * t ** 4)); nor.append(d * 0.9 + np.array([0, 0.3, 0]))
        strip(line, side, nor, i % 4, along, 0.72)
    top = {}
    for z0 in np.arange(0.3, 1.04, 0.02):
        near = (np.abs(pos[:, 2] - z0) < 0.03) & (np.abs(pos[:, 0]) < 0.035) & (pos[:, 1] > 1.45)
        if near.any(): top[z0] = pos[near, 1].max()
    zs = np.array(sorted(top)); ys = np.array([top[z] for z in zs]); crest = lambda z: float(np.interp(z, zs, ys))
    for i in range(150):
        z0 = r.uniform(0.36, 1.03); y0 = crest(z0) - 0.014; way = np.array([0, (crest(z0 + 0.04) - crest(z0 - 0.04)) / 0.08, 1.0]); way /= np.linalg.norm(way); long = r.uniform(0.17, 0.27) * (0.65 + 0.35 * np.sin((z0 - 0.3) / 0.75 * np.pi)); away = -1 if r.random() < 0.8 else 1; lean = r.uniform(-0.05, 0.02); line, side, nor = [], [], []
        for k in range(6):
            t = k / 5; out = 0.004 + (0.1 + r.uniform(-0.004, 0.01)) * (1 - (1 - min(1, t * 1.25)) ** 2) + 0.012 * t; line.append(np.array([away * out, y0 + 0.02 * np.sin(min(1, t * 1.6) * np.pi) - long * t ** 1.25, z0 + lean * t - 0.09 * t * long / 0.2 * 0.5])); side.append((way * (1 - t) + np.array([0, 0.3, 0.95]) * t) * 0.026 * (1 - 0.5 * t ** 2)); nor.append(np.array([away * (0.35 + 0.6 * t), 0.75 - 0.5 * t, 0.0]))
        near = np.argmin(((pos - line[0]) ** 2).sum(1) + (np.abs(pos[:, 0]) > 0.05) * 1.0); strip(line, side, nor, i % 4, lambda t, p, near=near: (list(jo[near]), list(we[near])))
    for i in range(12):                                                             # the forelock, between the ears and down the brow
        x0 = r.uniform(-0.028, 0.028); long = r.uniform(0.12, 0.2); line = [np.array([x0 * (1 + t), 1.975 - long * t ** 1.1, 1.075 + 0.075 * min(1, t * 1.6) + 0.055 * t + 0.012]) for t in np.linspace(0, 1, 5)]; strip(line, [np.array([0.017 * (1 - 0.6 * t * t), 0, 0]) for t in np.linspace(0, 1, 5)], [np.array([x0 * 6, 0.45, 0.88])] * 5, i % 4, lambda t, p: ([name['Head'], 0, 0, 0], [1, 0, 0, 0]))
    N = np.array(N); return dict(position=np.array(P), normal=N / np.linalg.norm(N, axis=1, keepdims=True), uv=np.array(U), joints=np.array(J), weights=np.array(W, float), index=np.array(I))

def smooth(p, index):
    """Normals of a shape that has been bent: the mean over the faces round each place."""
    key = np.unique(np.round(p * 1e5).astype(int), axis=0, return_inverse=True)[1].reshape(-1); t = index.reshape(-1, 3); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); n = np.zeros((key.max() + 1, 3))
    for k in range(3): np.add.at(n, key[t[:, k]], f)
    n = n[key]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))
WING = ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Finger0')
def share_of(part, joints, names): ids = [i for i, j in enumerate(joints) if any(n in j['name'] for n in names)]; return (part['weights'] * np.isin(part['joints'], ids)).sum(1)

def spread(p, w, left):
    """A folded wing laid out sideways: its long edge to the side, its outside up, its lower edge ahead. Returns the places and how far out each is, 0 to 1."""
    s = 1 if left else -1; root = np.array([0.008 * s, 0.104, 0.03]); a = np.array([-0.004 * s, -0.062, -0.111]); long = np.linalg.norm(a); a /= long; n = np.array([s, 0, 0]) - a * a[0] * s; n /= np.linalg.norm(n); c = np.cross(a, n) * s; q = p - root; return q @ a / long, q @ n, q @ c, root

def reshape(kind, part, joints):
    """From a sparrow to a pigeon or a gull (wings out: it is only ever seen flying). Changes the places of the shape and of the joints."""
    p = part['position'].copy(); at = {j['name']: j for j in joints}; head = share_of(part, joints, ['Head']); H = at['Head']['at'].copy(); small, to = (0.66, [0, 0.013, 0.004]) if kind == 'pigeon' else (0.7, [0, -0.012, 0.022]); wing = share_of(part, joints, WING)
    bill = ease(0.0775, 0.083, p[:, 2]) * (head > 0.9); q = p.copy(); axis = np.array([0, 0.1135, 0.078]); thin = (0.62, 0.42, 0.95) if kind == 'pigeon' else (0.6, 0.62, 1.35); q += (np.where(True, axis + (p - axis) * thin, 0) - p) * bill[:, None]
    q = q + ((H + to + (q - H) * small) - q) * head[:, None]; p = q
    if kind == 'pigeon': p[:, 1] += 0.004 * ease(0.03, 0.06, p[:, 1]); p[:, 0] *= 1 + 0.1 * ease(0.02, 0.05, p[:, 1]) * (1 - head)
    else: tail = share_of(part, joints, ['Tail']); p[:, 2] += 0.03 * tail; p[:, 1] = p[:, 1] + (0.074 + (p[:, 1] - 0.074) * 0.86 + 0.55 * np.clip(-p[:, 2] - 0.0, 0, 0.2) - 0.16 * np.clip(p[:, 2], 0, 0.1) - p[:, 1]) * (1 - wing) * ease(0.012, 0.03, p[:, 1]); at['Tail']['at'][1] += 0.035
    at['Head']['at'] = H + to; at['Neck']['at'] = at['Neck']['at'] + np.array(to) * 0.5
    if kind == 'gull':
        q = part['position']
        for left in (True, False):
            s = 1 if left else -1; mine = share_of(part, joints, [('L' if left else 'R') + n for n in WING]); out, up, chord, root = spread(q, mine, left); o = np.clip(out, -0.1, 1.1); goal = np.stack([s * (0.012 + o * 0.30), 0.096 + up * 0.35 + 0.02 * np.sin(np.clip(o, 0, 1) * 2.4), 0.03 + chord * (1.55 - 0.75 * ease(0.45, 1, o)) + 0.035 * ease(0, 0.45, o) - 0.075 * ease(0.45, 1.05, o)], 1); k = ease(0.35, 0.75, mine)[:, None]; p = p + (goal - p) * k
            ids = [next(i for i, j in enumerate(joints) if j['name'] == ('L' if left else 'R') + n) for n in ('UpperArm', 'Forearm', 'Hand')]; sel = np.nonzero(k[:, 0] > 0.5)[0]; f = np.clip(o[sel] * 1.0, 0, 1); wa, wc = 1 - ease(0.15, 0.5, f), ease(0.4, 0.75, f); part['joints'][sel] = [*ids, 0]; part['weights'][sel] = np.stack([wa, 1 - wa - wc, wc, 0 * f], 1)
            for n, o1 in (('Clavicle', 0), ('UpperArm', 0.02), ('Forearm', 0.33), ('Hand', 0.58), ('Finger0', 0.9)): at[('L' if left else 'R') + n]['at'] = np.array([s * (0.012 + o1 * 0.3), 0.1 + 0.02 * np.sin(o1 * 2.4), 0.03 + 0.02 * ease(0, 0.45, o1)])
        legs = share_of(part, joints, ['Thigh', 'Calf', 'HorseLink', 'Foot']) > 0.3; p[legs] = np.array([0, 0.045, -0.05]) + (p[legs] - [0, 0.03, 0]) * [0.4, 0.15, 0.4]
    big = dict(pigeon=1.36, gull=1.75)[kind]; part['position'] = p * big; part['normal'] = smooth(part['position'], part['index'])
    for j in joints: j['at'] = j['at'] * big
    return part

def atlas(part, joints, size):
    """What lies under each point of the picture: its place at rest, and whether it is wing, head, leg or tail."""
    uv = part['uv'] * size; pos = np.zeros((size, size, 3)); kind = np.zeros((size, size, 4)); has = np.zeros((size, size), bool); w = np.stack([share_of(part, joints, n) for n in (WING, ['Head'], ['Calf', 'HorseLink', 'Foot'], ['Tail'])], 1)
    for t in part['index'].reshape(-1, 3):
        a, b, c = uv[t]; lo = np.maximum(np.floor(np.min([a, b, c], 0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(np.max([a, b, c], 0)).astype(int) + 2, size); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5); u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / d; v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / d; q = 1 - u - v; m = (u > -0.03) & (v > -0.03) & (q > -0.03); X, Y = (x - 0.5).astype(int)[m], (y - 0.5).astype(int)[m]; W = np.stack([u[m], v[m], q[m]], 1)
        pos[Y, X] = W @ part['position'][t]; kind[Y, X] = W @ w[t]; has[Y, X] = True
    for _ in range(10):
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)): h2 = np.roll(has, by, ax) & ~has; pos[h2] = np.roll(pos, by, ax)[h2]; kind[h2] = np.roll(kind, by, ax)[h2]; has |= h2
    return pos, kind

def feathers(kind, c, o, part, joints):
    """New feathers over the sparrow's own: the painted light and dark stay, the colours change by place. The blue of the second picture marks what shimmers."""
    size = c.shape[0]; pos, k = atlas(part, joints, size); x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]; wing, head, leg, tail = (k[..., i] for i in range(4)); lum = c @ [0.3, 0.59, 0.11]; soft = np.asarray(Image.fromarray(np.uint8(lum * 255)).filter(ImageFilter.GaussianBlur(size / 42)), float) / 255; fine = np.clip(1 + (lum - soft) * 1.7, 0.55, 1.5)[..., None]
    out = np.zeros_like(c); lay = lambda col, m: out.__setitem__(slice(None), out + (np.array(col) / 255 - out) * np.clip(m, 0, 1)[..., None]); wob = 0.004 * np.sin(z * 900 + y * 700)
    if kind == 'pigeon':
        lay((132, 140, 152), np.ones_like(x)); lay((150, 157, 168), ease(0.05, 0.03, y)); neck = ease(0.022, 0.04, z + (y - 0.08) * 0.5 + wob) * ease(0.062, 0.078, y + wob); lay((78, 90, 100), neck); lay((104, 82, 110), neck * ease(0.092, 0.08, y + wob)); lay((66, 104, 96), neck * ease(0.086, 0.094, y + wob) * 0.62); lay((82, 92, 108), ease(0.55, 0.85, head)); lay((168, 174, 182), ease(0.4, 0.6, wing)); span = 0.062 * (-(z - 0.03)) / 0.111 + (0.108 - y) * 0.0
        along = np.clip((0.03 - z) / 0.12, 0, 1.2); w = ease(0.4, 0.6, wing)
        for a, b in ((0.42, 0.52), (0.62, 0.72)): lay((44, 47, 54), w * ease(a - 0.02, a, along + (y - 0.075) * 1.4) * ease(b + 0.02, b, along + (y - 0.075) * 1.4))
        lay((70, 74, 82), w * ease(0.8, 0.95, along)); lay((118, 126, 138), ease(0.4, 0.7, tail)); lay((46, 49, 56), ease(0.4, 0.7, tail) * ease(-0.118, -0.126, z)); lay((150, 78, 74), ease(0.2, 0.4, leg) * ease(0.034, 0.028, y))
        beak = ease(0.6, 0.9, head) * ease(0.0785, 0.081, z); lay((58, 56, 58), beak); lay((206, 204, 200), ease(0.6, 0.9, head) * ease(0.0772, 0.0785, z) * ease(0.0835, 0.082, z) * ease(0.114, 0.1165, y)); mark = neck * (1 - ease(0.55, 0.85, head) * 0.5); ring = (206, 104, 42)
    else:
        lay((244, 245, 245), np.ones_like(x)); w = ease(0.4, 0.6, wing); lay((168, 176, 186), w); along = np.clip((0.03 - z) / 0.12, 0, 1.2); lay((40, 42, 46), w * ease(0.74, 0.84, along)); lay((242, 243, 243), w * ease(0.95, 1.0, along) * 0.8); beak = ease(0.6, 0.9, head) * ease(0.0785, 0.081, z); lay((226, 178, 62), beak); lay((214, 150, 120), ease(0.2, 0.4, leg) * ease(0.034, 0.028, y)); mark = 0 * x; ring = (226, 200, 90); fine = 1 + (fine - 1) * 0.5
    out = np.clip(out * fine, 0, 1); eye = np.hypot(np.hypot(y - 0.1205, z - 0.0665), (x - 0.0145) * 0.4) + (head < 0.5) * 9; m = ease(0.0042, 0.0036, eye)[..., None]; out = out + (np.array(ring) / 255 - out) * m; m = ease(0.0026, 0.0022, eye)[..., None]; out = out * (1 - m) + 0.02 * m
    o = o.copy(); q = np.asarray(Image.fromarray(np.uint8(np.clip(mark, 0, 1) * 255)).resize((size // 2, size // 2)), float) / 255; o[..., 2] = q; o[..., 1] = np.where(q > 0.3, 0.42, 0.72); e = np.asarray(Image.fromarray(np.uint8((eye < 0.0042) * 255)).resize((size // 2, size // 2)), float) / 255; o[..., 1] = np.where(e > 0.4, 0.15, o[..., 1]); return out, o

def merge(a, b): n = len(a['position']); return {k: np.concatenate([a[k], b[k] + n if k == 'index' else b[k]]) for k in a}

class Glb:
    def __init__(self): self.bin = b''; self.j = dict(asset=dict(version='2.0', generator='make-animals.py', copyright='Microsoft Rocketbox, MIT'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], skins=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], materials=[], extensionsUsed=['KHR_mesh_quantization', 'EXT_texture_webp'], extensionsRequired=['KHR_mesh_quantization', 'EXT_texture_webp'])
    def view(self, data, **more): self.bin += b'\0' * (-len(self.bin) % 4); self.j['bufferViews'].append(dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data), **more)); self.bin += data; return len(self.j['bufferViews']) - 1
    def array(self, a, kind, comp, target=None, **more):
        a = np.ascontiguousarray(a); stride = a.dtype.itemsize * (a.shape[1] if a.ndim > 1 else 1); pad = -stride % 4 if target == 34962 else 0
        if pad: a = np.concatenate([a, np.zeros((len(a), pad // a.dtype.itemsize), a.dtype)], 1)
        v = self.view(a.tobytes(), **({'target': target} if target else {}), **({'byteStride': stride + pad} if target == 34962 else {})); self.j['accessors'].append(dict(bufferView=v, componentType=comp, count=len(a), type=kind, **more)); return len(self.j['accessors']) - 1
    def texture(self, data): self.j['images'].append(dict(bufferView=self.view(data), mimeType='image/webp')); self.j['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(self.j['images']) - 1)))); return len(self.j['textures']) - 1
    def material(self, name, c, n, o, q=82): self.j['materials'].append(dict(name=name, pbrMetallicRoughness=dict(baseColorTexture=dict(index=self.texture(webp(c, q))), metallicRoughnessTexture=dict(index=self.texture(webp(o, 60)))), normalTexture=dict(index=self.texture(webp(n, q))))); return len(self.j['materials']) - 1
    def skeleton(self, joints):
        for i, b in enumerate(joints): p = b['parent']; self.j['nodes'].append(dict(name=b['name'], translation=[round(float(v), 5) for v in b['at'] - (joints[p]['at'] if p >= 0 else 0)])); (self.j['nodes'][p].setdefault('children', []) if p >= 0 else self.j['scenes'][0]['nodes']).append(i)
        inv = np.tile(np.eye(4, dtype=np.float32), (len(joints), 1, 1)); inv[:, 3, :3] = [-b['at'] for b in joints]; self.j['skins'].append(dict(joints=list(range(len(joints))), inverseBindMatrices=self.array(inv.reshape(-1, 16), 'MAT4', 5126)))
    def mesh(self, name, parts, level):
        prims = []
        for p, m in parts:
            q = np.round(p['weights'] * 255).astype(int); q[:, 0] += 255 - q.sum(1); wide = len(p['position']) > 65535
            at = dict(POSITION=self.array(p['position'].astype(np.float32), 'VEC3', 5126, 34962, min=[float(v) for v in p['position'].astype(np.float32).min(0)], max=[float(v) for v in p['position'].astype(np.float32).max(0)]),
                      NORMAL=self.array(np.round(p['normal'] * 127).astype(np.int8), 'VEC3', 5120, 34962, normalized=True), TEXCOORD_0=self.array(np.round(np.clip(p['uv'] % 1.00001, 0, 1) * 65535).astype(np.uint16), 'VEC2', 5123, 34962, normalized=True),
                      JOINTS_0=self.array(p['joints'].astype(np.uint8), 'VEC4', 5121, 34962), WEIGHTS_0=self.array(q.astype(np.uint8), 'VEC4', 5121, 34962, normalized=True))
            prims.append(dict(attributes=at, indices=self.array(p['index'].astype(np.uint32 if wide else np.uint16), 'SCALAR', 5125 if wide else 5123, 34963), material=m))
        self.j['meshes'].append(dict(name=name, primitives=prims, extras=dict(level=level))); self.j['nodes'].append(dict(name=name, mesh=len(self.j['meshes']) - 1, skin=0)); self.j['scenes'][0]['nodes'].append(len(self.j['nodes']) - 1)
    def save(self, path):
        self.bin += b'\0' * (-len(self.bin) % 4); self.j['buffers'] = [dict(byteLength=len(self.bin))]; j = json.dumps({k: v for k, v in self.j.items() if v != []}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(self.bin)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(self.bin), 0x004E4942) + self.bin)
        print('  ', os.path.basename(path), os.path.getsize(path) // 1024, 'KB')

os.makedirs(OUT, exist_ok=True)
for name, spec in ANIMALS.items():
    if ONLY and name not in ONLY: continue
    print(name); folder = f"{SRC}/Assets/Animals/{spec['file']}/Textures"; g = Glb(); s = spec['size']; c, n, o = pictures(folder, spec['tex'], (s, s), spec['lift'], spec['shine'])
    if not spec['lod']:                                                             # another coat for a body that is already there: only its colours
        open(f'{OUT}/{name}.webp', 'wb').write(webp(c, 82)); print('  ', name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB'); continue
    body, joints, index = read(spec); strap = None; bent = [level(body, k, index)['sparrow'] for k in spec['lod']] if 'made' in spec else None
    if bent:
        c, o = feathers(spec['made'], c, o, bent[0], joints); rest = [dict(j) for j in joints]
        for b in bent:
            for j, r in zip(joints, rest): j['at'] = np.array(r['at'])
            reshape(spec['made'], b, joints)
    g.skeleton(joints); hide = g.material('coat', c, n, o)
    if 'horse' in spec['tex']: strap = g.material('reins', *pictures(folder, 'horse_reins', (512, 128), 1.6, (0.8, 1.6)))
    if strap: tone, cover = strands(); t = 0.05 + 0.13 * tone[..., None]; rgba = np.concatenate([t * [1.0, 0.86, 0.8], cover[..., None]], -1); g.j['materials'].append(dict(name='hair', alphaMode='MASK', alphaCutoff=0.4, doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=g.texture(webp(rgba, 80, exact=True))), metallicFactor=0, roughnessFactor=0.78)))
    for k, share in enumerate(spec['lod']):
        parts = {'coat': bent[k]} if bent else level(body, share, index); print('   level', k, {m: (len(p['position']), len(p['index']) // 3) for m, p in parts.items()}); coat = None
        for m, p in parts.items():
            if m != 'reins': coat = merge(coat, p) if coat else p
        if strap: q = coat['position']; t = np.clip((-0.88 - q[:, 2]) / 1.08, 0, 1) * (np.abs(q[:, 0]) < 0.1) * (q[:, 1] > 1.2); q[:, 2] += t * 1.08 * 0.34; q[:, 0] *= 1 - 0.75 * t; q[:, 1] = q[:, 1] * (1 - 0.75 * t) + 1.365 * 0.75 * t       # (the painted tail becomes the core of the one made of locks)
        more = [(parts['reins'], strap)] if 'reins' in parts else []
        if strap and k < 2: locks = locks if k else hair(coat, joints); more.append((locks, strap + 1))
        g.mesh(f'{name}.{k}', [(coat, hide)] + more, k)
    g.save(f'{OUT}/{name}.glb')
