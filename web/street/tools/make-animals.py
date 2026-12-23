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
    body, joints, index = read(spec); g.skeleton(joints); hide = g.material('coat', c, n, o); strap = None
    if 'horse' in spec['tex']: strap = g.material('reins', *pictures(folder, 'horse_reins', (512, 128), 1.6, (0.8, 1.6)))
    for k, share in enumerate(spec['lod']):
        parts = level(body, share, index); print('   level', k, {m: (len(p['position']), len(p['index']) // 3) for m, p in parts.items()}); coat = None
        for m, p in parts.items():
            if m != 'reins': coat = merge(coat, p) if coat else p
        g.mesh(f'{name}.{k}', [(coat, hide)] + ([(parts['reins'], strap)] if 'reins' in parts else []), k)
    g.save(f'{OUT}/{name}.glb')
