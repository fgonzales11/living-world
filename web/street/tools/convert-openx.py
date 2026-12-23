"""
A vehicle of openx-assets (ASAM OpenMATERIAL 3D layout, a .blend and its .xoma beside it) into the form the street's fleet draws: one GLB with three levels of detail,
a paint slot the game tints, glass, chrome, dark trim, front and rear lamps, one wheel drawn four times, the axles and the driver's seat in the scene's extras.

    python web/street/tools/convert-openx.py <folder>/generic_sedan_1990.blend [name of the result] [letters of its number plate] [--any]

writes web/street/models/vehicles/<name>.glb; point a kind of vehicle-kinds.js at it with file: '<name>'. Needs Blender as a Python module (pip install bpy).

What it relies on, from their README and build scripts: x forward, y to the left, z up, the origin on the ground under the middle; Grp_Wheel_<axle>_<wheel> (axle 0 the front,
wheel 1 the left) holding Grp_Wheel_Steering_Rotating_*; Grp_Light_<Type>_<Left|Right|Center>_<n> holding only what lights; Grp_License_Plate_<n>; Grp_Interior; Grp_Seat_0_0;
and materials named for what they are (Body is the paint).

The models named for a real make are refused unless --any is given: the street shows no brands. Number plates are always left out. The files are MPL-2.0 and CC-BY-4.0:
credit the authors the .xoma lists in web/street/ASSETS.md.
"""
import bpy, bmesh, sys, os, re, json, math, importlib.util
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('make_vehicles', os.path.join(here, 'make-vehicles.py')); mv = importlib.util.module_from_spec(spec); spec.loader.exec_module(mv)
AXES = np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]], float)                                                   # theirs (x forward, y left, z up) to ours (x left, y up, z forward)
BUDGET = (1.0, 0.25, 700)                                                                                   # the body at each level: a share of the source's triangles, or a count; the four wheels come on top
WHEEL = (1.0, 0.22, 0)
LAMPS = dict(Low_Beam='lampF', High_Beam='lampF', Day='lampF', Position='lampF', Park='lampF', Corner='lampF', Fog='lampF', Tail='lampB', Brake='lampB')

def ancestors(o):
    while o: yield o.name; o = o.parent

def slot(material, names):
    """Which of our materials a face is, its colour and its alpha."""
    light = next((re.match(r'Grp_Light_([A-Za-z_]+?)_(Left|Right|Center)', n) for n in names if n.startswith('Grp_Light_')), None)
    if light:
        if light.group(1) == 'Indicator': return 'trim', (1.0, 0.55, 0.05), 1
        if light.group(1) == 'Reverse': return 'trim', (0.86, 0.86, 0.84), 1
        return LAMPS.get(light.group(1), 'lampF'), (1, 1, 1), 1
    n = material.name if material else ''; base = (0.5, 0.5, 0.5, 1)
    if material and material.use_nodes:
        b = next((x for x in material.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
        if b: base = tuple(b.inputs['Base Color'].default_value); base = base[:3] + (b.inputs['Alpha'].default_value,)
    if n == 'Body' or n.startswith('Body_Paint'): return 'paint', (1, 1, 1), 1
    if n.startswith('Mirror'): return 'chrome', (0.9, 0.9, 0.92), 1
    if 'Glass' in n: return 'glass', (0.5, 0.56, 0.6), 0.5
    if n.startswith('Lens'): return 'glass', tuple(min(1, max(0.012, c)) ** (1 / 2.2) for c in base[:3]), 0.22 if 'Clear' in n else 0.62
    if n.startswith('Lamp'): return ('lampB' if base[0] > base[1] * 2 else 'lampF'), (1, 1, 1), 1
    if re.search('Chrome|Reflector|Mirror|Metal|Alumin|Steel|Rim', n): return 'chrome', (0.85, 0.85, 0.87), 1
    return 'trim', tuple(min(1, max(0.012, c)) ** (1 / 2.2) for c in base[:3]), 1                              # node colours are linear; the writer wants them as seen

def gather(objects):
    """The faces of these objects in our axes, sorted by (material, colour, alpha)."""
    deps = bpy.context.evaluated_depsgraph_get(); out = {}
    for o in objects:
        e = o.evaluated_get(deps); me = bpy.data.meshes.new_from_object(e); M = np.array(o.matrix_world); names = list(ancestors(o))
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        for f in bm.faces:
            key = slot(me.materials[f.material_index] if f.material_index < len(me.materials) else None, names)
            out.setdefault(key, []).append([AXES @ (M[:3, :3] @ np.array(v.co) + M[:3, 3]) for v in f.verts])
        bm.free(); bpy.data.meshes.remove(me)
    return out

def parts(faces, budget, shift=(0, 0, 0)):
    """The gathered faces as parts of the writer, thinned to about budget triangles in all."""
    total = sum(len(v) for v in faces.values()); out = []
    for (mat, col, a), tris in faces.items():
        P = np.array(tris, float).reshape(-1, 3) - np.array(shift); me = bpy.data.meshes.new('p'); me.from_pydata(P.tolist(), [], [(k, k + 1, k + 2) for k in range(0, len(P), 3)])
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0004); bm.to_mesh(me); bm.free()
        if budget <= 1: budget *= total
        if total > budget * 1.02: me = mv.decimated(me, max(0.02, budget / total))
        if not len(me.polygons): continue
        p = mv.part(me, mat, col, 50); p['a'] = a; out.append(p)
    return out

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; blend = args[0]; stem = os.path.splitext(os.path.basename(blend))[0]; name = args[1] if len(args) > 1 else stem; text = args[2] if len(args) > 2 else 'LW 2041'
    if not stem.startswith('generic_') and '--any' not in sys.argv: sys.exit(f'{stem} is named for a real make; the street shows none. Pass --any only for a model without badges.')
    with open(blend, 'rb') as f:
        if f.read(40).startswith(b'version https://git-lfs'): sys.exit(f'{blend} is a Git LFS pointer: fetch the file itself first (git lfs pull).')
    bpy.ops.wm.open_mainfile(filepath=blend, use_scripts=False); meta = {}
    xoma = os.path.splitext(blend)[0] + '.xoma'
    if os.path.exists(xoma): meta = json.load(open(xoma))['metadata']
    body = []; wheel = []; inside = []; centre = None; seat = None; eye = None; plates = []
    for o in bpy.data.objects:
        names = list(ancestors(o))
        if o.name.startswith('Grp_Eyepoint_0'): eye = AXES @ np.array(o.matrix_world.translation)
        if o.type == 'MESH' and any(n.startswith('Grp_License_Plate') for n in names):                     # theirs is left out; ours goes where it was
            c = np.array([AXES @ np.array(o.matrix_world @ v.co) for v in o.data.vertices]); plates.append(((c.min(axis=0) + c.max(axis=0)) / 2, c.max(axis=0)[2] if c.mean(axis=0)[2] > 0 else c.min(axis=0)[2]))
        if o.type != 'MESH' or o.hide_render or any(n.startswith('Grp_License_Plate') for n in names): continue
        w = next((re.match(r'Grp_Wheel_(\d+)_(\d+)', n) for n in names if re.match(r'Grp_Wheel_\d+_\d+', n)), None)
        if w:
            if w.group(1) == '0' and w.group(2) == '1' and any(n.startswith('Grp_Wheel_Steering_Rotating') for n in names): wheel.append(o)   # the front left one stands for all four; calipers are left out
        elif any(n.startswith('Grp_Interior') for n in names): inside.append(o)
        else: body.append(o)
    ax = (meta.get('vehicleClassData') or {}).get('axles') or {}; W = gather(wheel); pts = np.array([p for v in W.values() for t in v for p in t]) if W else np.zeros((1, 3))
    lo, hi = pts.min(axis=0), pts.max(axis=0); centre = (lo + hi) / 2; R = float(ax.get('frontAxle', {}).get('wheelDiameter', hi[1] - lo[1])) / 2
    axles = [ax[k]['positionX'] for k in ('frontAxle', 'rearAxle')] if ax else [float(centre[2]), -float(centre[2])]; track = ax['frontAxle']['trackWidth'] / 2 if ax else float(centre[0])
    B = gather(body); I = gather(inside); allp = np.array([p for v in B.values() for t in v for p in t]); groups = {}; count = []
    for lod in (0, 1, 2):
        faces = dict(B)
        if lod == 0:
            for k, v in I.items(): faces.setdefault(k, []); faces[k] = faces[k] + v
        if lod == 2: faces = {k: v for k, v in faces.items() if k[0] in ('paint', 'glass', 'lampF', 'lampB') or len(v) > 200}
        groups[f'body{lod}'] = parts(faces, BUDGET[lod])
        if lod == 2 and W:                                                                                  # far off the wheels are part of the body and do not turn
            for z in axles:
                for side in (1, -1): groups['body2'] += [dict(p, P=p['P'] * (side, 1, side) + (side * track, R, z), N=p['N'] * (side, 1, side)) for p in parts(W, 60, centre)]
        if WHEEL[lod] and W: groups[f'wheel{lod}'] = parts(W, WHEEL[lod], centre)
        count.append(mv.tris(groups[f'body{lod}']) + 4 * mv.tris(groups.get(f'wheel{lod}', [])))
    half = float(np.abs(allp[:, 0]).max()); long = float(np.abs(allp[:, 2]).max()); seat = [round(abs(float(eye[0])), 3), round(float(eye[1]) - 0.74, 3), round(float(eye[2]) + 0.1, 3)] if eye is not None else [0.36, 0.45, 0.0]
    for c, z in plates:                                                                                     # our plate, its letters a picture in the file
        for lod in (0, 1): groups[f'body{lod}'].append(mv.flat((0, c[1], z + (0.004 if z > 0 else -0.004)), (0, 0, 1 if z > 0 else -1), 0.5, 0.11, 'plate', (1, 1, 1), True))
    S = dict(seat=seat, H=float(allp[(np.abs(allp[:, 0]) < 0.3) & (np.abs(allp[:, 2] - seat[2] - 0.1) < 0.3)][:, 1].max())); groups['driver'] = mv.driver(S)
    if 'sedan' in stem: groups['sign'] = mv.taxi_sign(S)
    extras = dict(axles=[round(a, 3) for a in axles], track=round(track, 3), R=round(R, 3), long=round(long, 3), half=round(half, 3), seat=seat, triangles=count,
                  source=dict(name=meta.get('name', stem), license=meta.get('license'), copyrights=meta.get('copyrights')))
    path = os.path.join(mv.OUT, name + '.glb'); mv.write_glb(path, groups, extras, mv.plate_image(text)); print(name, 'triangles', count, 'bytes', os.path.getsize(path), 'axles', extras['axles'], 'R', extras['R'])
    print("then, in web/street/src/vehicle-kinds.js: a kind with file: '%s', long: %.2f, half: %.2f; and the credit in web/street/ASSETS.md:" % (name, long, half), meta.get('copyrights'))

if __name__ == '__main__': main()
