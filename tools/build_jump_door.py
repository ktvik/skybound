"""Gives the aeroplane a cabin: shell thickness, a door opening on the left, clear side windows,
floor and bulkheads. Usage: python3 tools/build_jump_door.py IN.glb OUT.glb [preview.png]
IN is the plain aeroplane (Zuujis aircraft pack, CC0). Needs `pip install bpy`."""
import bpy, bmesh, math, sys
from mathutils import Vector

src, out, preview = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else None)
# Game axes (forward -Z, up Y); Blender has y = -z and z = y.
DOOR_Z, DOOR_Y = (1.42, 2.58), (-0.49, 0.86)
WINDOWS = [(-0.96 + 0.9 * k, -0.45 + 0.9 * k) for k in range(5)]
FLOOR = -0.52  # just above the cargo pod

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene

def material(name, color, rough=.7, alpha=1):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Alpha'].default_value = alpha
    return m
def active(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **kw):
    active(o); m = o.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier='m')
def box(name, x, y, z, mat=None):
    """Box from game coordinate ranges."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((x[0] + (v.co.x + .5) * (x[1] - x[0]), -(z[0] + (v.co.y + .5) * (z[1] - z[0])), y[0] + (v.co.z + .5) * (y[1] - y[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o
def copy(o, name):
    c = o.copy(); c.data = o.data.copy(); c.name = name; sc.collection.objects.link(c); return c
def cut(o, tool, op):
    apply(o, 'BOOLEAN', object=tool, operation=op, solver='EXACT')

body = bpy.data.objects['airframe']; active(body); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new(); bm.from_mesh(body.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
print('open edges', sum(e.is_boundary for e in bm.edges)); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bm.to_mesh(body.data); bm.free()
solid = copy(body, 'solid')
lining = material('lining', (.62, .63, .62), .85); n = len(body.data.materials)
body.data.materials.append(lining); body.data.materials.append(lining.copy())  # one per outer colour, so the stripe stays outside
apply(body, 'SOLIDIFY', thickness=.045, offset=-1, use_even_offset=True, material_offset=n, material_offset_rim=n)

# Side windows become clear; the windscreen stays dark because nothing is modelled behind it.
glass = bpy.data.objects['glazing']; active(glass); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
def take(name, test):
    c = copy(glass, name)
    for o, keep in ((c, True), (glass, False)):
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        seen, islands = set(), []
        for f in bm.faces:
            if f in seen: continue
            st, part = [f], []; seen.add(f)
            while st:
                a = st.pop(); part.append(a)
                for e in a.edges:
                    for g in e.link_faces:
                        if g not in seen: seen.add(g); st.append(g)
            islands.append(part)
        drop = [f for p in islands for f in p if test(sum((f.calc_center_median() for f in p), Vector()) / len(p)) != keep]
        bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(o.data); bm.free()
    return c
def window_index(c): return next((i for i, (a, b) in enumerate(WINDOWS) if a - .1 < -c.y < b + .1 and abs(c.x) > .6 and c.z < .9), None)
door_glass = take('door_window', lambda c: window_index(c) == 3 and c.x < 0)
windows = take('windows', lambda c: window_index(c) is not None)
print('windows', len(windows.data.polygons), 'door', len(door_glass.data.polygons), 'rest', len(glass.data.polygons))

opening = box('opening', (-1.2, -.4), DOOR_Y, DOOR_Z)
door = copy(body, 'door'); cut(door, opening, 'INTERSECT')
cut(body, opening, 'DIFFERENCE')
for i, (a, b) in enumerate(WINDOWS):
    for side in (-1, 1):
        if side < 0 and i == 3: continue
        t = box('t', (.55, 1.2) if side > 0 else (-1.2, -.55), (.52, .79), (a + .02, b - .02)); cut(body, t, 'DIFFERENCE'); bpy.data.objects.remove(t)
t = box('t', (-1.2, -.4), (.52, .79), (WINDOWS[3][0] + .02, WINDOWS[3][1] - .02)); cut(door, t, 'DIFFERENCE'); bpy.data.objects.remove(t)

# Inside: floor and two walls trimmed to the hull.
shrink = solid
for v in shrink.data.vertices: v.co.x *= .965; v.co.z = v.co.z * .965 + .003
floor = box('cabin_floor', (-1, 1), (FLOOR - .05, FLOOR), (-1.6, 3.35), material('floor', (.13, .14, .15), .9)); cut(floor, shrink, 'INTERSECT')
for name, z in (('bulkhead_front', (-1.62, -1.58)), ('bulkhead_rear', (3.33, 3.37))):
    w = box(name, (-1, 1), (-1, 1.1), z, lining); cut(w, shrink, 'INTERSECT')
for o in (opening, solid): bpy.data.objects.remove(o)
for o in sc.objects:
    if o.type == 'MESH': print(o.name, len(o.data.polygons), [round(x, 2) for x in o.dimensions])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_animations=False, export_texcoords=False)

if preview:
    door.hide_render = door_glass.hide_render = True
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.render.resolution_x = 900; sc.render.resolution_y = 600; sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.8, .85, .9, 1)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera = c; c.data.lens = 30
    c.location = (-4.5, -.4, .5); d = Vector((-.3, -2, 0)) - c.location; c.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = preview; bpy.ops.render.render(write_still=True)
