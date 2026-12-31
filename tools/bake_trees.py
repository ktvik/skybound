"""Bakes CC0 Poly Haven tree meshes into a multi-elevation impostor atlas.
Rows = view elevation (0, 30, 60, 90 degrees), columns = species.
Usage: python3 bake_trees.py SOURCE_ROOT OUT_DIR [samples]"""
import sys, os, math, json, bpy, numpy as np
from mathutils import Vector
src, out = sys.argv[1:3]
samples = int(sys.argv[3]) if len(sys.argv) > 3 else 24
os.makedirs(out, exist_ok=True)
SPECIES = [('fir', 'n2/fir_tree_01', '_a_LOD0'), ('firB', 'n2/fir_tree_01', '_b_LOD0'), ('pine', 'n3/pine_sapling_medium', '_a_LOD0'),
           ('broad', 'n3/jacaranda_tree', '_LOD0'), ('gnarled', 'n2/island_tree_01', '_LOD0')]
meta = {}
for name, path, node in SPECIES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    n = os.path.basename(path)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{path}/1k/{n}_1k.gltf')
    keep = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith(n + node)]
    for o in list(bpy.data.objects):
        if o not in keep: bpy.data.objects.remove(o)
    def points(o):
        a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', a)
        m = np.array(o.matrix_world); return a.reshape(-1, 3)[::50] @ m[:3, :3].T + m[:3, 3]
    pts = np.concatenate([points(o) for o in keep])
    lo, hi = pts.min(0), pts.max(0); c = (lo + hi) / 2; h = hi[2]
    size = max(h, hi[0] - lo[0], hi[1] - lo[1]) * 1.04
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 24
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 320
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 2.2; sun.data.angle = .6; sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(28), 0, math.radians(20))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = size; cam.data.clip_end = 500
    sc.collection.objects.link(cam); sc.camera = cam
    target = Vector((c[0], c[1], size / 2))
    for i, el in enumerate((0, 30, 60, 90)):
        e = math.radians(el)
        cam.location = target + Vector((0, -math.cos(e), math.sin(e))) * 100
        cam.rotation_euler = (math.radians(90 - el), 0, 0)
        sc.render.filepath = f'{out}/{name}_{i}.png'
        bpy.ops.render.render(write_still=True)
    meta[name] = dict(height=round(float(h), 2), size=round(float(size), 2))
    print('BAKED', name, meta[name], flush=True)
json.dump(meta, open(f'{out}/meta.json', 'w'))
