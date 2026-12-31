"""Cuts real, separately hinged control surfaces out of the CC0 "Glider Flying"
mesh and exports a compact GLB. Usage: python3 build_sailplane.py FFGL.blend out.glb"""
import sys, bpy, bmesh
from mathutils import Vector

src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src)
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o)
for o in bpy.data.objects:
    o.parent = None
    o.modifiers.clear()

glider = bpy.data.objects['GLIDER']
bpy.context.view_layer.objects.active = glider

# name, x range, (hinge y at x0, hinge y at x1). Blender axes: nose = -Y, up = +Z.
PARTS = [
    ('flap', 0.62, 4.62, -0.795, -0.845),
    ('aileron', 4.66, 7.2, -0.85, -0.875),
]
bm = bmesh.new(); bm.from_mesh(glider.data)

def cut(co, no):
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, dist=1e-5)

for side in (1, -1):
    for _, x0, x1, *_r in PARTS:
        cut(Vector((side * x0, 0, 0)), Vector((1, 0, 0)))
        cut(Vector((side * x1, 0, 0)), Vector((1, 0, 0)))

tag = bm.faces.layers.int.new('part')
names = {}
idx = 1
for side, suffix in ((1, 'A'), (-1, 'B')):
    for name, x0, x1, y0, y1 in PARTS:
        def in_span(f):
            c = f.calc_center_median()
            return x0 < side * c.x < x1 and c.y < 0.2 and c.z > 0
        faces = [f for f in bm.faces if in_span(f)]
        d = Vector((side * (x1 - x0), y1 - y0, 0))
        n = Vector((-d.y, d.x, 0)).normalized()
        if n.y < 0: n = -n
        co = Vector((side * x0, y0, 0))
        geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=n, dist=1e-5)
        for f in bm.faces:
            if in_span(f) and (f.calc_center_median() - co).dot(n) > 0:
                f[tag] = idx
        names[idx] = name + '_' + suffix
        idx += 1

# The tail plane trailing part and rudder are already loose islands.
bm.faces.ensure_lookup_table()
def islands():
    seen = set()
    for f in bm.faces:
        if f in seen: continue
        st, isl = [f], []
        seen.add(f)
        while st:
            g = st.pop(); isl.append(g)
            for v in g.verts:
                for h in v.link_faces:
                    if h not in seen: seen.add(h); st.append(h)
        yield isl
for isl in islands():
    vs = {v for f in isl for v in f.verts}
    xs = [v.co.x for v in vs]; ys = [v.co.y for v in vs]
    if min(ys) > 2.3:
        name = 'elevator' if max(xs) > 0.5 else 'rudder'
        names[idx] = name
        for f in isl: f[tag] = idx
        idx += 1
bm.to_mesh(glider.data)

def extract(part_idx, name):
    b = bm.copy()
    t = b.faces.layers.int['part']
    bmesh.ops.delete(b, geom=[f for f in b.faces if f[t] != part_idx], context='FACES')
    holes = [e for e in b.edges if e.is_boundary]
    if holes and part_idx: bmesh.ops.holes_fill(b, edges=holes, sides=0)
    me = bpy.data.meshes.new(name)
    b.to_mesh(me); b.free()
    for m in glider.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    ys = [v.co.y for v in me.vertices]
    print(name, len(me.vertices), 'hinge y', round(min(ys), 3))
    return o

for i, n in names.items(): extract(i, n)
extract(0, 'body')
bpy.data.objects.remove(glider)
for o in bpy.data.objects:
    if o.name == 'PILOT' or o.name == 'SEAT':
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = 0.45
    for p in o.data.polygons: p.use_smooth = True
    for uv in list(o.data.uv_layers): o.data.uv_layers.remove(uv)
bpy.ops.object.select_all(action='SELECT')
for o in bpy.data.objects:
    bpy.context.view_layer.objects.active = o
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_materials='EXPORT',
                          export_texcoords=False, export_animations=False)
