"""Turns CC0 models into one light GLB with real-world sizes, nose towards -Z and
flat vertex colours instead of textures. Usage: python3 build_vehicles.py CAR_KIT_DIR A320.glb OUT.glb"""
import sys, bpy, numpy as np, os
from mathutils import Matrix
kit, a320, out = sys.argv[-3:]
# name, source, real length (m), real width (m), decimate
ITEMS = [('sedan', 'sedan', 4.6, 1.85, .4), ('suv', 'suv', 4.7, 1.9, .4), ('van', 'van', 5.6, 2.0, .4),
         ('lorry', 'delivery', 9.0, 2.5, .4), ('tractor', 'tractor', 5.2, 2.6, .5)]
bpy.ops.wm.read_factory_settings(use_empty=True)
done = []
def bake(obj, name, length, width, flip):
    me = obj.data
    cols = np.ones((len(me.loops), 4), np.float32)
    cache = {}
    for p in me.polygons:
        m = me.materials[p.material_index] if me.materials else None
        c = (0.6, 0.6, 0.6)
        if m and m.use_nodes:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            inp = b.inputs['Base Color']
            if inp.is_linked and me.uv_layers:
                img = next(n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE')
                if img.name not in cache: cache[img.name] = np.array(img.pixels[:], np.float32).reshape(img.size[1], img.size[0], 4)
                px = cache[img.name]
                uv = np.mean([me.uv_layers[0].data[l].uv[:] for l in p.loop_indices], 0)
                s = px[int(uv[1] % 1 * px.shape[0]) % px.shape[0], int(uv[0] % 1 * px.shape[1]) % px.shape[1], :3]
                c = np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
            else: c = inp.default_value[:3]
        for l in p.loop_indices: cols[l, :3] = c
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    while me.color_attributes: me.color_attributes.remove(me.color_attributes[0])
    a = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); a.data.foreach_set('color', cols.ravel()); me.color_attributes.active_color = a
    P = np.array([v.co[:] for v in me.vertices]); lo, hi = P.min(0), P.max(0)
    L, W = hi[1] - lo[1], hi[0] - lo[0]
    sy = length / L; sx = width / W; sz = (sx + sy) / 2 if width else sy
    if not width: sx = sy
    me.transform(Matrix.Diagonal((sx * flip, sy * flip, sz, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    obj.name = me.name = name
    me.materials.clear()
    print(name, len(me.polygons), 'size', [round(float(v), 2) for v in (hi - lo)])
def load(path, name, length, width, flip, ratio):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH']
    for o in ms:
        o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
    for o in new:
        if o.type != 'MESH': bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    if ratio < 1:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.01); bpy.ops.object.mode_set(mode='OBJECT')
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
    bake(o, name, length, width, flip)
for n, f, l, w, r in ITEMS: load(os.path.join(kit, f + '.glb'), n, l, w, -1, r)
load(a320, 'airliner', 37.6, 0, 1, .45)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='NONE', export_texcoords=False, export_animations=False, export_vertex_color='ACTIVE')
