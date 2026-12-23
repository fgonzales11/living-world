"""
A studio look at one vehicle of web/street/models/vehicles, path traced (Cycles, on the processor), to judge its form apart from the game: three quarter front, side, three quarter
rear, side by side in one picture.

    python web/street/tools/render-vehicle.py sedan.glb out.png [r,g,b paint] [samples] [width of one view]

Needs Blender as a Python module (pip install bpy) and Pillow.
"""
import bpy, sys, math, json, struct, os
from mathutils import Vector, Matrix
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
paint = tuple(float(v) for v in sys.argv[3].split(',')) if len(sys.argv) > 3 else (0.55, 0.06, 0.05)
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 48; wide = int(sys.argv[5]) if len(sys.argv) > 5 else 640

with open(src, 'rb') as f:
    f.read(12); n = struct.unpack('<I', f.read(4))[0]; f.read(4); doc = json.loads(f.read(n))
x = doc['scenes'][0].get('extras') or {}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

def material(name, colour, rough=0.5, metal=0.0, coat=0.0, alpha=1.0, glow=None, vertex=False, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.03
    if vertex:
        v = m.node_tree.nodes.new('ShaderNodeVertexColor'); mix = m.node_tree.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        mix.inputs['A'].default_value = (*colour, 1); m.node_tree.links.new(v.outputs['Color'], mix.inputs['B']); m.node_tree.links.new(mix.outputs['Result'], b.inputs['Base Color'])
        if alpha < 1: m.node_tree.links.new(v.outputs['Alpha'], b.inputs['Alpha'])
        if glow: m.node_tree.links.new(v.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
    if image: t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = image; m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    return m

plate = next((i for i in bpy.data.images if i.size[0] > 0), None)
M = dict(paint=material('paint', paint, 0.42, 0.55, 1.0, vertex=True), glass=material('glass', (1, 1, 1), 0.03, 0, 0, 0.5, vertex=True), chrome=material('chrome', (0.8, 0.8, 0.82), 0.2, 1, vertex=True),
         trim=material('trim', (1, 1, 1), 0.55, vertex=True), lampF=material('lampF', (1, 1, 1), 0.2, vertex=True, glow=1.5), lampB=material('lampB', (0.8, 0.03, 0.02), 0.25, glow=0.25),
         plate=material('plate', (1, 1, 1), 0.5, image=plate))
keep = []
for o in list(bpy.data.objects):
    if o.type != 'MESH': continue
    part, _, mat = o.name.partition('_'); mat = mat.split('.')[0]
    if part not in ('body0', 'wheel0', 'driver') or mat not in M: bpy.data.objects.remove(o); continue
    o.data.materials.clear(); o.data.materials.append(M[mat]); keep.append((part, o))
    for p in o.data.polygons: p.use_smooth = True
# the importer turns the model to z up: x stays, the model's z (forward) becomes -y. One wheel is drawn; it goes to its four places here.
for part, o in keep:
    if part != 'wheel0': continue
    for i, z in enumerate(x.get('axles', [])):
        for side in (1, -1):
            c = o.copy(); bpy.context.scene.collection.objects.link(c); c.matrix_world = Matrix.Translation((side * x['track'], -z, x['R'])) @ Matrix.Rotation(0 if side > 0 else math.pi, 4, 'Z') @ Matrix.Rotation(0.3 if i == 0 else 0, 4, 'Z')
    bpy.data.objects.remove(o)

scene = bpy.context.scene; scene.render.engine = 'CYCLES'; scene.cycles.samples = samples; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 5; scene.render.threads_mode = 'FIXED'; scene.render.threads = 3
scene.render.resolution_x = wide; scene.render.resolution_y = int(wide * 0.6); scene.view_settings.view_transform = 'AgX'
try: scene.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: scene.cycles.use_denoising = False
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True; nt = world.node_tree; bg = nt.nodes['Background']; sky = nt.nodes.new('ShaderNodeTexSky')
try: sky.sky_type = 'HOSEK_WILKIE'; sky.sun_direction = Vector((0.5, -0.6, 0.55)).normalized()
except Exception: pass
nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.6
bpy.ops.mesh.primitive_plane_add(size=80); g = bpy.context.object; g.data.materials.append(material('ground', (0.2, 0.2, 0.21), 0.75))
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = 0.12; so = bpy.data.objects.new('sun', sun); scene.collection.objects.link(so); so.rotation_euler = (math.radians(52), 0, math.radians(-38))
for at, size in (((0, 0, 5.5), 7),):                                                                       # a long soft box overhead draws the highlights along the body
    a = bpy.data.lights.new('box', 'AREA'); a.energy = 900; a.shape = 'RECTANGLE'; a.size = 2.2; a.size_y = size; ao = bpy.data.objects.new('box', a); scene.collection.objects.link(ao); ao.location = at
cam = bpy.data.cameras.new('cam'); cam.lens = 70; co = bpy.data.objects.new('cam', cam); scene.collection.objects.link(co); scene.camera = co
L = x.get('long', 2.4) * 2; shots = []
for k, (turn, up) in enumerate(((35, 13), (90, 6), (148, 14))):                                             # degrees round from straight ahead, and above the ground
    a = math.radians(turn); d = L * 2.25; e = math.radians(up); co.location = (math.sin(a) * d * math.cos(e), -math.cos(a) * d * math.cos(e), 0.55 + d * math.sin(e))
    co.rotation_euler = (Vector((0, 0, 0.55)) - co.location).to_track_quat('-Z', 'Y').to_euler(); scene.render.filepath = f'{dst}.{k}.png'; bpy.ops.render.render(write_still=True); shots.append(scene.render.filepath)
ims = [Image.open(s).convert('RGB') for s in shots]; out = Image.new('RGB', (sum(i.width for i in ims), ims[0].height)); at = 0
for i in ims: out.paste(i, (at, 0)); at += i.width
out.save(dst)
for s in shots: os.remove(s)
