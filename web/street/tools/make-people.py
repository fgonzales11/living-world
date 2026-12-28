# The people of the street, from Microsoft Rocketbox (MIT): a few adults in everyday and business dress, and the walks, runs and idles they share.
#
#   /home/user/bpyenv/bin/python web/street/tools/make-people.py <rocketbox checkout> [web/street/models/people] [only ids...]
#   node web/street/tools/pack-people.mjs          (then: packs the shapes, about a third of their size)
#
# With `clips` in place of ids only clips.bin and the clips of people.json are written; the bodies stay as they are.
#
# Needs Blender as a module (bpy), numpy and Pillow. The checkout only has to hold the files named in AVATARS and CLIPS
# (Assets/Avatars/<group>/<name>/Export/<name>.fbx and Textures/*.tga; Assets/Animations/<set>/<clip>.max.fbx).
#
# Written per person: <id>.glb (three skinned shapes LOD0..2 on 22 bones: no fingers, no face; metres, y up, facing +z; no pictures inside) and
# <id>_body.webp (alpha: 1 where it is cloth, 0 where skin), <id>_head.webp, <id>_hair.webp (alpha: the strands), <id>_body_n.webp and <id>_head_n.webp
# (r, g: the normal's x and y; b: roughness, from the specular map). For all: people.json and clips.bin, see write_clips.
#
# The FBX files are in centimetres, z up, facing -y, with the whole motion on the armature object 'Bip01'. An animation file has no bind pose (its rest
# pose is its first frame), so nothing here is relative to a rest pose: a clip holds each bone's turn relative to its parent, which is what a glTF joint
# holds, and that fits every body of the library, whose bones differ only in length.
import bpy, sys, os, json, struct, glob, math
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image

AVATARS = [  # id, path under Assets/Avatars, sex
    ('m08', 'Adults/Male_Adult_08', 'm'), ('f08', 'Adults/Female_Adult_08', 'f'), ('m04', 'Adults/Male_Adult_04', 'm'), ('f01', 'Adults/Female_Adult_01', 'f'),
    ('bm02', 'Professions/Business_Male_02', 'm'), ('bf01', 'Professions/Business_Female_01', 'f'), ('m12', 'Adults/Male_Adult_12', 'm'), ('f13', 'Adults/Female_Adult_13', 'f'),
    ('m06', 'Adults/Male_Adult_06', 'm'), ('f02', 'Adults/Female_Adult_02', 'f'), ('m03', 'Adults/Male_Adult_03', 'm'), ('bf03', 'Professions/Business_Female_03', 'f'),
    ('m01', 'Adults/Male_Adult_01', 'm'), ('bm04', 'Professions/Business_Male_04', 'm'),
    ('m02', 'Adults/Male_Adult_02', 'm'), ('f06', 'Adults/Female_Adult_06', 'f'), ('dm01', 'Professions/Delivery_Male_01', 'm'), ('f11', 'Adults/Female_Adult_11', 'f'), ('m15', 'Adults/Male_Adult_15', 'm'), ('bf02', 'Professions/Business_Female_02', 'f'),
]
XY, ST = 'all_animations_max_motextr_xy', 'all_animations_max_motextr_static'
CLIPS = [  # name, set, file, kind, frames kept a second
    ('m_walk', XY, 'm_walk_neutral_01', 'walk', 30), ('m_stroll', XY, 'm_walk_stroll_01', 'walk', 30), ('m_brisk', XY, 'm_walk_fast_01', 'walk', 30), ('m_run', XY, 'm_run_neutral_01', 'run', 30),
    ('m_sprint', XY, 'm_run_fast_01', 'run', 30), ('m_talk', ST, 'm_gestic_talk_neutral_01', 'idle', 6), ('m_listen', ST, 'm_gestic_listen_neutral_01', 'idle', 6), ('m_phone', ST, 'm_cell_phone_textmessage', 'idle', 6), ('m_wait', ST, 'm_idle_waiting_01', 'idle', 6),
    ('m_idle', ST, 'm_idle_neutral_01', 'idle', 10), ('m_look', ST, 'm_idle_look_around_01', 'idle', 10), ('m_sit', ST, 'm_sit_chair_idle_neutral_01', 'sit', 0),
    ('f_walk', XY, 'f_walk_neutral_01', 'walk', 30), ('f_stroll', XY, 'f_walk_stroll_01', 'walk', 30), ('f_brisk', XY, 'f_walk_fast_01', 'walk', 30), ('f_run', XY, 'f_run_neutral_01', 'run', 30),
    ('f_sprint', XY, 'f_run_fast_01', 'run', 30), ('f_talk', ST, 'f_gestic_talk_neutral_01', 'idle', 6), ('f_listen', ST, 'f_gestic_listen_neutral_01', 'idle', 6), ('f_phone', ST, 'f_cell_phone_textmessage', 'idle', 6), ('f_wait', ST, 'f_idle_waiting_01', 'idle', 6),
    ('f_idle', ST, 'f_idle_neutral_01', 'idle', 10), ('f_look', ST, 'f_idle_look_around_01', 'idle', 10), ('f_sit', ST, 'f_sit_chair_idle_neutral_01', 'sit', 0),
]
# What people do besides (manners.js): name without the sex, the file without it (or one for each sex), kind. Where the library has a movement for one sex only, both take that one.
MORE = [
    ('talk2', 'gestic_talk_neutral_02', 'idle'), ('talk3', 'gestic_talk_relaxed_01', 'idle'), ('excited', 'gestic_talk_excited_01', 'idle'), ('nod', 'gestic_listen_accept_01', 'idle'), ('nod2', 'gestic_listen_accept_02', 'idle'),
    ('listen2', 'gestic_listen_relaxed_01', 'idle'), ('laugh', 'gestic_laugh_low', 'idle'), ('think', 'gestic_thoughtful_01', 'idle'), ('breathe', 'idle_breathe_01', 'idle'), ('shift', 'idle_neutral_02', 'idle'),
    ('shift2', 'idle_neutral_05', 'idle'), ('look2', 'idle_look_around_02', 'idle'), ('wait2', ('idle_waiting_02', 'idle_nervous_01'), 'idle'), ('face', 'idle_touch_face_01', 'idle'), ('hair', 'idle_touch_hair_01', 'idle'),
    ('stretch', 'idle_stretch_arms_01', 'idle'), ('yawn', 'idle_yawn_01', 'idle'), ('photo', 'take_picture', 'idle'), ('umbrella', 'umbrella_idle_01', 'idle'), ('bag', ('hold_bag_idle', 'hold_bag_idle_01'), 'idle'),
    ('cup', 'drink_idle', 'idle'), ('sip', 'drink_drinking', 'idle'), ('wave', 'wave_01', 'idle'), ('call', ('cell_phone_talk_01', 'm:cell_phone_talk_01'), 'idle'),
    ('sit_breathe', 'sit_chair_breathe_01', 'seat'), ('sit_look', 'sit_chair_idle_look_around', 'seat'), ('sit_relax', 'sit_chair_idle_relaxed_01', 'seat'), ('sit_think', 'sit_chair_gestic_thoughtful', 'seat'), ('sit_face', 'sit_chair_idle_touch_face', 'seat'),
    ('walk2', 'walk_neutral_02', 'walk'), ('slow', 'walk_slow_01', 'walk'),
]
for _name, _file, _kind in MORE:
    for _i, _s in enumerate('mf'):
        _f = _file if isinstance(_file, str) else _file[_i]; CLIPS.append((f'{_s}_{_name}', XY if _kind == 'walk' else ST, _f.replace(':', '_') if ':' in _f else f'{_s}_{_f}', _kind, 30 if _kind == 'walk' else 6))
BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0')]
LODS = [10000, 3000, 900]            # most triangles of each shape
SIZES = {'body': 1024, 'body_n': 1024, 'head': 1024, 'head_n': 512, 'hair': 512}
FLIP_GREEN = False                   # green is bright on what faces the top of the picture (seen on a collar's edge); people.js turns it for the flipped v of a glTF
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))          # z up, facing -y  ->  y up, facing +z


def rigid(m):
    loc, rot, _ = m.decompose(); return Matrix.Translation(loc) @ rot.to_matrix().to_4x4()


def import_fbx(path):
    before = set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=path); return [o for o in bpy.data.objects if o not in before]


def forget(objects):
    bpy.data.batch_remove(objects)
    for kind in (bpy.data.actions, bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
        for x in list(kind):
            if x.users == 0: kind.remove(x)


def kept_parent(bone):
    """The nearest bone above that is kept, by its short name."""
    p = bone.parent
    while p and p.name[6:] not in BONES: p = p.parent
    return p.name[6:] if p else None


# ---------------------------------------------------------------------------------------------------------------- clips
def read_clip(path, kind, rate):
    """Every frame of a file: where the hips are and how each kept bone is turned relative to its parent. Returns (pos [n,3], quat [n,22,4] as w,x,y,z, feet [n,2,3], fingers)."""
    objs = import_fbx(path); arm = next(o for o in objs if o.type == 'ARMATURE'); act = arm.animation_data.action
    f0, f1 = (int(round(v)) for v in act.frame_range); sc = bpy.context.scene; names = {b.name[6:]: b.name for b in arm.data.bones}; parent = {n: kept_parent(arm.data.bones[names[n]]) for n in BONES}
    pos, quat, feet, fingers = [], [], [], {}
    for f in range(f0, f1 + 1):
        sc.frame_set(f); bpy.context.view_layer.update(); W = {n: rigid(arm.matrix_world @ arm.pose.bones[names[n]].matrix) for n in BONES}
        G = C @ W['Pelvis']; pos.append(tuple(G.translation)); row = [G.to_quaternion()]
        for n in BONES[1:]: row.append((W[parent[n]].inverted() @ W[n]).to_quaternion())
        quat.append([tuple(q) for q in row]); feet.append([tuple((C @ W[s + b]).translation) for b in (' Foot', ' Toe0') for s in 'LR'])
        if f == f0:   # how the fingers are held, for baking into the hands (see make_avatar)
            for b in arm.data.bones:
                if 'Finger' in b.name and b.parent: fingers[b.name] = tuple(((arm.matrix_world @ arm.pose.bones[b.parent.name].matrix).inverted() @ (arm.matrix_world @ arm.pose.bones[b.name].matrix)).to_quaternion())
    forget(objs)
    return np.array(pos), np.array(quat), np.array(feet), fingers


def slerp(a, b, t):
    qa, qb = Quaternion(a), Quaternion(b); return np.array(qa.slerp(qb, t))


def loop_clip(pos, quat, feet, kind, rate):
    """Takes the travel out, closes the loop (the last frame is made the first again, the difference spread over the whole), starts it where the left foot comes down, and keeps `rate` frames a second."""
    n = len(pos) - 1; dur = n / 30
    if kind == 'sit' or n < 2: return pos[:1] - [pos[0][0], 0, pos[0][2]], quat[:1], 0.0, 0.0, None
    travel = (pos[n] - pos[0]) * [1, 0, 1]; speed = float(np.hypot(travel[0], travel[2]) / dur); t = np.arange(n + 1)[:, None] / n
    if kind in ('walk', 'run'):
        pos = pos - travel * t; feet = feet - (travel * t)[:, None, :]
        if abs(travel[0]) > 0.12 * abs(travel[2]) or travel[2] < 0: print('  !! does not go straight ahead', travel)
    else: speed = 0.0
    pos = pos + (pos[0] - pos[n]) * t; pos = pos - [pos[:, 0].mean(), 0, pos[:, 2].mean() if kind != 'idle' else pos[:, 2].mean()]
    worst = 0
    for b in range(quat.shape[1]):
        gap = Quaternion(quat[n, b]).inverted() @ Quaternion(quat[0, b]); worst = max(worst, math.degrees(gap.angle if gap.angle < math.pi else 2 * math.pi - gap.angle))
        for i in range(n + 1): quat[i, b] = tuple(Quaternion(quat[i, b]) @ Quaternion().slerp(gap, i / n))
    pos, quat, feet = pos[:n], quat[:n], feet[:n]; pace = None
    if kind in ('walk', 'run'):
        s = int(np.argmax(feet[:, 0, 2] - pos[:, 2])); pos, quat, feet = np.roll(pos, -s, 0), np.roll(quat, -s, 0), np.roll(feet, -s, 0)
        # how fast the ground goes by under whatever stands on it, frame by frame, against the average: played at that rate the standing foot stays put
        back = -(np.roll(feet[:, :, 2], -1, 0) - feet[:, :, 2]); high = feet[:, :, 1] - feet[:, :, 1].min(0); mean = float(np.hypot(travel[0], travel[2])) / n; pace = np.ones(n)
        for i in range(n):
            k = int(np.argmin(high[i]))
            if high[i, k] < 0.035: pace[i] = np.clip(back[i, k] / mean, 0.45, 2.2)
        for _ in range(2): pace = (np.roll(pace, 1) + 2 * pace + np.roll(pace, -1)) / 4
        pace = pace / pace.mean()
    m = max(1, round(dur * rate))
    if m != n:
        P, Q = np.empty((m, 3)), np.empty((m, quat.shape[1], 4))
        for i in range(m):
            x = i * n / m; a = int(x) % n; b = (a + 1) % n; k = x - int(x); P[i] = pos[a] * (1 - k) + pos[b] * k
            for j in range(quat.shape[1]): Q[i, j] = slerp(quat[a, j], quat[b, j], k)
        pos, quat = P, Q
    print(f'  {n} frames, {dur:.2f} s, {speed:.2f} m/s, loop closed over {worst:.1f} deg, kept {len(pos)}', '' if pace is None else f'pace {pace.min():.2f}..{pace.max():.2f}')
    return pos, quat, dur, speed, pace


def write_clips(root, out):
    """clips.bin: int16, per frame the hips (x, y above standing, z; 1e-4 m) and 22 turns (x, y, z, w; 1/32767), bones in the order of BONES. people.json lists where each clip starts."""
    clips, data, stand, fingers = [], [], {}, None
    for name, folder, file, kind, rate in CLIPS:
        print('clip', name); pos, quat, feet, fing = read_clip(f'{root}/Assets/Animations/{folder}/{file}.max.fbx', kind, rate)
        if name == 'm_idle': fingers = fing
        if kind == 'idle' and name[0] not in stand: stand[name[0]] = float(pos[0][1])
        pos, quat, dur, speed, pace = loop_clip(pos, quat, feet, kind, rate)
        frames = np.zeros((len(pos), 3 + len(BONES) * 4), np.int16); last = None
        for i in range(len(pos)):
            q = quat[i][:, [1, 2, 3, 0]].copy()
            if last is not None: q[np.sum(q * last, 1) < 0] *= -1
            last = q; frames[i, :3] = np.round((pos[i] - [0, stand.get(name[0], pos[i][1]), 0]) * 1e4); frames[i, 3:] = np.round(q.reshape(-1) * 32767)
        clips.append({'name': name, 'sex': name[0], 'kind': kind, 'frames': len(pos), 'seconds': round(dur, 4), 'speed': round(speed, 4), 'at': sum(len(d) for d in data) // 2, **({} if pace is None else {'pace': [round(float(v), 3) for v in pace]})}); data.append(frames.tobytes())
    with open(f'{out}/clips.bin', 'wb') as f: f.write(b''.join(data))
    return clips, stand, fingers


# ---------------------------------------------------------------------------------------------------------------- bodies
def textures(folder, out, pid):
    def find(part): hits = glob.glob(f'{folder}/Textures/*_{part}.tga'); return Image.open(hits[0]) if hits else None
    def small(im, size): return im.resize((size, size), Image.LANCZOS)
    def packed(normal, spec, size, floor=None, eye=False):          # r, g: normal; b: roughness
        n = np.asarray(small(normal.convert('RGB'), size)).copy(); s = np.asarray(small(spec.convert('L'), size)).astype(np.float32) / 255
        if FLIP_GREEN: n[..., 1] = 255 - n[..., 1]
        rough = np.clip(0.95 - 1.6 * s, 0.27, 0.95)
        if floor is not None: rough = np.maximum(rough, np.asarray(floor.resize((size, size))).astype(np.float32) / 255 * 0.6)       # cloth does not glint
        if eye:        # the eyeball's patch of the head's picture (the same place in every head of the library): wet
            v, u = np.mgrid[0:size, 0:size] / size; wet = np.hypot((u - 0.26) / 0.05, (v - 0.935) / 0.05) < 1; rough[wet] = 0.06; n[wet, 0] = 128; n[wet, 1] = 128
        n[..., 2] = (rough * 255).astype(np.uint8); return Image.fromarray(n)
    head, body, hair = find('head_color'), find('body_color'), find('opacity_color')
    # what of the body is skin: close to the colour of the face in hue, whatever the light. The rest is cloth, and may be tinted.
    face = np.asarray(small(head.convert('RGB'), 256)).astype(np.float32)[70:120, 105:150].reshape(-1, 3); tone = np.median(face, 0); tone = tone / tone.sum()
    b = np.asarray(small(body.convert('RGB'), SIZES['body'])).astype(np.float32); total = b.sum(2) + 1e-3; far = np.hypot(b[..., 0] / total - tone[0], b[..., 1] / total - tone[1])
    cloth = np.clip((far - 0.022) / 0.02, 0, 1); cloth[total < 60] = 1
    mask = Image.fromarray((cloth * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(1.5))
    rgba = small(body.convert('RGB'), SIZES['body']).convert('RGBA'); rgba.putalpha(mask); rgba.save(f'{out}/{pid}_body.webp', quality=80, method=6, exact=True)
    small(head.convert('RGB'), SIZES['head']).save(f'{out}/{pid}_head.webp', quality=84, method=6)
    packed(find('body_normal'), find('body_specular'), SIZES['body_n'], floor=mask).save(f'{out}/{pid}_body_n.webp', quality=80, method=6)
    packed(find('head_normal'), find('head_specular'), SIZES['head_n'], eye=True).save(f'{out}/{pid}_head_n.webp', quality=86, method=6)
    if hair is not None: small(hair.convert('RGBA'), SIZES['hair']).save(f'{out}/{pid}_hair.webp', quality=78, method=6, exact=True)
    return hair is not None, float(cloth.mean())


def shape(ob, arm, target, names):
    """The mesh as it stands (fingers curled), with at most `target` triangles: per material, arrays ready for a glTF primitive."""
    for m in [m for m in ob.modifiers if m.type == 'DECIMATE']: ob.modifiers.remove(m)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > target: d = ob.modifiers.new('Fewer', 'DECIMATE'); d.ratio = target / tris; d.use_collapse_triangulate = True
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles(); M = C @ ev.matrix_world; R = M.to_3x3().normalized()
    nv, nl, nt = len(me.vertices), len(me.loops), len(me.loop_triangles)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ np.array(M.to_3x3()).T + np.array(M.translation)
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv); ln = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', ln); ln = ln.reshape(-1, 3) @ np.array(R).T
    uv = np.empty(nl * 2, np.float32); me.uv_layers[0].uv.foreach_get('vector', uv); uv = uv.reshape(-1, 2); uv[:, 1] = 1 - uv[:, 1]
    if uv.min() < -0.001 or uv.max() > 1.001: print('  !! uv outside 0..1', uv.min(), uv.max())
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl); tm = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', tm)
    # weights: fingers go to the hand, the face to the head; the four heaviest
    group = {g.index: names.get(g.name) for g in ob.vertex_groups}; W = np.zeros((nv, len(BONES)), np.float32)
    for v in me.vertices:
        for g in v.groups:
            if group.get(g.group) is not None: W[v.index, group[g.group]] += g.weight
    top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w = w / np.maximum(w.sum(1, keepdims=True), 1e-9); w8 = np.round(w * 255).astype(np.int32); w8[:, 0] += 255 - w8.sum(1); top[w8 == 0] = 0
    n8 = np.round(ln / np.maximum(np.linalg.norm(ln, axis=1, keepdims=True), 1e-9) * 127).astype(np.int8); uv16 = np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)
    parts = []
    for mi, slot in enumerate(ob.material_slots):
        loops = tl.reshape(-1, 3)[tm == mi].reshape(-1)
        if not len(loops): continue
        key = np.concatenate([lv[loops, None], n8[loops].astype(np.int32), uv16[loops].astype(np.int32)], 1); _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True); pick = loops[first]
        mat = slot.material.name.lower(); parts.append({'material': 'hair' if 'opacity' in mat else 'head' if 'head' in mat else 'body', 'pos': co[lv[pick]].astype(np.float32), 'normal': n8[pick], 'uv': uv16[pick], 'joints': top[lv[pick]].astype(np.uint8), 'weights': w8[lv[pick]].astype(np.uint8), 'index': inverse.reshape(-1).astype(np.uint16 if len(pick) < 65536 else np.uint32)})
    ev.to_mesh_clear(); return parts


def write_glb(path, joints, lods):
    """joints: [(name, parent index or -1, local matrix, world matrix)]; lods: [[part]]. KHR_mesh_quantization: normals are bytes, uv and weights normalized integers."""
    buf, views, accessors = bytearray(), [], []
    def add(array, kind, comp, normalized=False, stride=None, target=None, bounds=False):
        while len(buf) % 4: buf.append(0)
        raw = array.tobytes(); view = {'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(raw)}
        if stride: view['byteStride'] = stride
        if target: view['target'] = target
        buf.extend(raw); views.append(view); acc = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(array), 'type': kind}
        if normalized: acc['normalized'] = True
        if bounds: acc['min'] = [float(v) for v in array.min(0)]; acc['max'] = [float(v) for v in array.max(0)]
        accessors.append(acc); return len(accessors) - 1
    nodes = [{'name': 'Person', 'children': []}]; materials, names = [], []
    for name, parent, local, world in joints:
        loc, rot, _ = local.decompose(); nodes.append({'name': name, 'translation': [loc.x, loc.y, loc.z], 'rotation': [rot.x, rot.y, rot.z, rot.w]})
        nodes[parent + 1].setdefault('children', []).append(len(nodes) - 1)
    inverse = np.array([np.array(world.inverted()).T.reshape(-1) for _, _, _, world in joints], np.float32)       # column-major
    skin = {'joints': list(range(1, len(joints) + 1)), 'skeleton': 1, 'inverseBindMatrices': add(inverse, 'MAT4', 5126)}; meshes = []
    for i, parts in enumerate(lods):
        prims = []
        for p in parts:
            if p['material'] not in names: names.append(p['material']); materials.append({'name': p['material'], 'doubleSided': p['material'] == 'hair', 'alphaMode': 'MASK' if p['material'] == 'hair' else 'OPAQUE', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.7}})
            normal = np.zeros((len(p['normal']), 4), np.int8); normal[:, :3] = p['normal']
            prims.append({'material': names.index(p['material']), 'indices': add(p['index'], 'SCALAR', 5123 if p['index'].dtype == np.uint16 else 5125, target=34963), 'attributes': {
                'POSITION': add(p['pos'], 'VEC3', 5126, target=34962, bounds=True), 'NORMAL': add(normal, 'VEC3', 5120, True, stride=4, target=34962), 'TEXCOORD_0': add(p['uv'], 'VEC2', 5123, True, target=34962),
                'JOINTS_0': add(p['joints'], 'VEC4', 5121, target=34962), 'WEIGHTS_0': add(p['weights'], 'VEC4', 5121, True, target=34962)}})
        meshes.append({'name': f'LOD{i}', 'primitives': prims}); nodes.append({'name': f'LOD{i}', 'mesh': i, 'skin': 0}); nodes[0]['children'].append(len(nodes) - 1)
    while len(buf) % 4: buf.append(0)
    doc = {'asset': {'version': '2.0', 'generator': 'make-people.py', 'copyright': 'Microsoft Rocketbox Avatar Library, MIT'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
           'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'meshes': meshes, 'materials': materials, 'skins': [skin], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(buf)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))


def make_avatar(root, out, pid, path, sex, fingers):
    folder = f'{root}/Assets/Avatars/{path}'; objs = import_fbx(f'{folder}/Export/{os.path.basename(path)}.fbx'); arm = next(o for o in objs if o.type == 'ARMATURE'); ob = next(o for o in objs if o.type == 'MESH')
    arm.animation_data_clear(); bpy.context.scene.frame_set(1)
    for pb in arm.pose.bones: pb.matrix_basis = Matrix()
    # the fingers as a clip holds them (curled a little), baked into the shape: they then hang on the hand alone
    for b in arm.data.bones:
        if b.name in fingers and b.parent:
            rest = b.parent.matrix_local.inverted() @ b.matrix_local; arm.pose.bones[b.name].matrix_basis = rest.inverted() @ (Matrix.Translation(rest.translation) @ Quaternion(fingers[b.name]).to_matrix().to_4x4())
    bpy.context.view_layer.update()
    bone = {n: arm.data.bones['Bip01 ' + n] for n in BONES}; world = {n: C @ rigid(arm.matrix_world @ bone[n].matrix_local) for n in BONES}; joints = []
    for n in BONES: p = kept_parent(bone[n]); joints.append((n, BONES.index(p) if p else -1, (world[p].inverted() @ world[n]) if p else world[n], world[n]))
    names = {}
    for b in arm.data.bones:      # every bone of the file -> the kept bone that carries its weight
        k = b
        while k and k.name[6:] not in BONES: k = k.parent
        if k: names[b.name] = BONES.index(k.name[6:])
    lods = [shape(ob, arm, t, names) for t in LODS]; write_glb(f'{out}/{pid}.glb', joints, lods)
    top = max(p['pos'][:, 1].max() for p in lods[0]); low = min(p['pos'][:, 1].min() for p in lods[0]); hair, cloth = textures(folder, out, pid)
    info = {'id': pid, 'source': path, 'sex': sex, 'height': round(float(top), 3), 'hip': round(float(world['Pelvis'].translation.y), 4), 'hair': hair, 'triangles': [sum(len(p['index']) // 3 for p in l) for l in lods]}
    print(' ', info, 'feet at', round(float(low), 3), 'cloth', round(cloth, 2), 'bytes', os.path.getsize(f'{out}/{pid}.glb')); forget(objs); return info


def main():
    root = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'models', 'people'); only = sys.argv[3:]; os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True); clips, stand, fingers = write_clips(root, out); people = []
    old = {p['id']: p for p in json.load(open(f'{out}/people.json'))['people']} if only and os.path.exists(f'{out}/people.json') else {}
    for pid, path, sex in AVATARS:
        if only and pid not in only:
            if pid in old: people.append(old[pid])
            continue
        print('person', pid, path); people.append(make_avatar(root, out, pid, path, sex, fingers))
    json.dump({'source': 'Microsoft Rocketbox Avatar Library (MIT), https://github.com/microsoft/Microsoft-Rocketbox', 'bones': BONES, 'stand': stand, 'people': people, 'clips': clips}, open(f'{out}/people.json', 'w'), separators=(',', ':'))
    print('total', sum(os.path.getsize(f) for f in glob.glob(f'{out}/*')) / 1e6, 'MB')


main()
