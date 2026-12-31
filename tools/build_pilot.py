"""Builds the pilot from the CC0 MakeHuman base mesh: gloved hands, boots, neck and a
loose flight suit whose folds come from a cloth simulation and are baked to a normal map.
Usage: python3 build_pilot.py MAKEHUMAN_DATA_DIR OUT_DIR [preview.png]"""
import sys, json, math, collections, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector, Quaternion
src, out = sys.argv[1:3]
preview = sys.argv[3] if len(sys.argv) > 3 else None

# ---- base mesh, shaped into a fit adult -------------------------------------------------
V, UV, faces, group = [], [], collections.defaultdict(list), ''
for line in open(f'{src}/3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(a) for a in p[1:4]])
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f': faces[group].append([int(a.split('/')[0]) - 1 for a in p[1:]])
V = np.array(V)
T = f'{src}/targets/macrodetails'
for name, w in [('caucasian-male-young', 1), ('universal-male-young-averagemuscle-averageweight', .75), ('universal-male-young-maxmuscle-averageweight', .25),
                ('height/male-young-averagemuscle-averageweight-maxheight', .22), ('proportions/male-young-averagemuscle-averageweight-idealproportions', .6)]:
    for line in open(f'{T}/{name}.target'):
        p = line.split()
        if len(p) == 4 and p[0] != '#': V[int(p[0])] += w * np.array([float(a) for a in p[1:]])
V *= .1 * .92  # decimetres to metres, 1.76 m tall; still Y up, facing +Z
joint = {g[6:]: V[sorted({i for f in fs for i in f})].mean(0) for g, fs in faces.items() if g.startswith('joint-')}
rig = json.load(open(f'{src}/rigs/default.mhskel'))
W0 = json.load(open(f'{src}/rigs/default_weights.mhw'))['weights']

# ---- relax the fingers into a loose grip ------------------------------------------------
def rotation(axis, a, about):
    m = np.eye(4); m[:3, :3] = np.array(Matrix.Rotation(a, 3, Vector(axis))); m[:3, 3] = about - m[:3, :3] @ about
    return m
hand_moves = {}
for s in 'lr':
    wrist, i1, i5 = joint[f'{s}-hand'], joint[f'{s}-finger-2-1'], joint[f'{s}-finger-5-1']
    palm = np.cross(i1 - wrist, i5 - wrist); palm /= np.linalg.norm(palm)
    # The palm faces the thigh side: pick the normal pointing at the body.
    if palm[0] * (1 if s == 'l' else -1) > 0: palm = -palm
    for f in range(1, 6):
        m = np.eye(4)
        for k, a in zip((1, 2, 3), (.35, .45, .4) if f == 1 else (.95, 1.15, .8)):
            q, r = joint[f'{s}-finger-{f}-{k}'], joint[f'{s}-finger-{f}-{k + 1}']
            axis = np.cross(r - q, palm); axis /= np.linalg.norm(axis)
            m = m @ rotation(axis, a, q)
            hand_moves[f'finger{f}-{k}.{s.upper()}'] = m.copy()
R = np.zeros_like(V); total = np.zeros(len(V))
for b, lst in W0.items():
    m = hand_moves.get(b)
    for i, w in lst:
        p = V[i] if m is None else m[:3, :3] @ V[i] + m[:3, 3]
        R[i] += w * p; total[i] += w
V = np.where(total[:, None] > .5, R / np.maximum(total, 1e-6)[:, None], V)

# ---- weights on the game's own bones ----------------------------------------------------
BONES = ['pelvis', 'torso', 'head', 'shoulderL', 'elbowL', 'hipL', 'kneeL', 'ankleL', 'shoulderR', 'elbowR', 'hipR', 'kneeR', 'ankleR']
MAP = {'root': {'pelvis': 1}, 'pelvis': {'pelvis': 1}, 'spine05': {'pelvis': .7, 'torso': .3}, 'spine04': {'pelvis': .3, 'torso': .7}, 'spine03': {'torso': 1}, 'spine02': {'torso': 1},
       'spine01': {'torso': 1}, 'breast': {'torso': 1}, 'clavicle': {'torso': .85, 'shoulder': .15}, 'shoulder01': {'torso': .5, 'shoulder': .5}, 'upperarm01': {'shoulder': 1}, 'upperarm02': {'shoulder': 1},
       'lowerarm01': {'elbow': 1}, 'lowerarm02': {'elbow': 1}, 'wrist': {'elbow': 1}, 'metacarpal': {'elbow': 1}, 'finger': {'elbow': 1}, 'neck01': {'torso': .8, 'head': .2}, 'neck02': {'torso': .4, 'head': .6},
       'neck03': {'head': 1}, 'upperleg01': {'hip': 1}, 'upperleg02': {'hip': 1}, 'lowerleg': {'knee': 1}, 'foot': {'ankle': 1}, 'toe': {'ankle': 1}}
W = np.zeros((len(V), len(BONES)))
for b, lst in W0.items():
    base, side = (b[:-2], b[-1]) if b[-2:] in ('.L', '.R') else (b, '')
    key = max((k for k in MAP if base.startswith(k)), key=len, default=None)
    for t, w in (MAP[key] if key else {'head': 1}).items():
        c = BONES.index(t if t in BONES else t + side)
        for i, x in lst: W[i, c] += w * x
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

def mesh(name, pos, fs):
    used = sorted({i for f in fs for i in f}); m = {v: k for k, v in enumerate(used)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p[0], -p[2], p[1]) for p in pos[used]], [], [[m[i] for i in f] for f in fs]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o, used
def active(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **kw):
    active(o); m = o.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier='m')
coords = lambda o: np.array([v.co[:] for v in o.data.vertices])

bpy.ops.wm.read_factory_settings(use_empty=True)
body_faces = faces['body']
elbow = W[:, 4] + W[:, 9]; ankle = W[:, 7] + W[:, 12]
y = V[:, 1]
tights = faces['helper-tights']
ti = sorted({i for f in tights for i in f})

# ---- hard parts: gloves, boots, neck -----------------------------------------------------
finger = np.zeros(len(V))
for b, lst in W0.items():
    if b.startswith(('finger', 'metacarpal', 'wrist')):
        for i, w in lst: finger[i] += w
pick = lambda test: [f for f in body_faces if all(test(i) for i in f)]
gloves, gi = mesh('gloves', V, pick(lambda i: finger[i] > .35 and elbow[i] > .5))
apply(gloves, 'DISPLACE', strength=.0025, mid_level=0)
apply(gloves, 'DECIMATE', ratio=.5)
ankle_y = joint['l-ankle'][1]
boots, bi = mesh('boots', V, pick(lambda i: y[i] < ankle_y + .13 and y[i] < 0))
apply(boots, 'DISPLACE', strength=.008, mid_level=0)
bm = bmesh.new(); bm.from_mesh(boots.data)  # a hull around each foot turns toes into a toe cap
for side in (-1, 1):
    foot = [bm.verts.new(v.co) for v in list(bm.verts) if v.co.x * side > 0 and v.co.z < ankle_y + .005]
    r = bmesh.ops.convex_hull(bm, input=foot)
    bmesh.ops.delete(bm, geom=list({g for g in r['geom_interior'] if isinstance(g, bmesh.types.BMVert)}), context='VERTS')
bm.to_mesh(boots.data); bm.free()
bm = bmesh.new(); bm.from_mesh(boots.data)  # close the shafts so the voxel remesh gets solid boots
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bm.to_mesh(boots.data); bm.free()
apply(boots, 'REMESH', mode='VOXEL', voxel_size=.009)
P = coords(boots); sole = V[:13380, 1].min() - .012
for v in boots.data.vertices:  # flat sole with a slight heel
    if v.co.z < sole + .02: v.co.z = sole + (.004 if abs(v.co.y) < .02 else 0)
apply(boots, 'SMOOTH', factor=.5, iterations=5)
apply(boots, 'DECIMATE', ratio=1500 / max(1, len(boots.data.polygons)))
neck_y = joint['neck'][1]
neck, ni = mesh('neck', V, pick(lambda i: neck_y - .05 < y[i] < neck_y + .1 and abs(V[i, 0]) < .12))
apply(neck, 'DECIMATE', ratio=.35)

# ---- flight suit -------------------------------------------------------------------------
suit_faces = [f for f in tights if all(y[i] > ankle_y + .035 and y[i] < neck_y + .035 for i in f)]
# The helper has two shells; keep the larger connected one.
suit, si = mesh('suit', V, suit_faces)
bm = bmesh.new(); bm.from_mesh(suit.data)
left = set(bm.verts); parts = []
while left:
    st = [left.pop()]; part = list(st)
    while st:
        for e in st.pop().link_edges:
            for v in e.verts:
                if v in left: left.remove(v); st.append(v); part.append(v)
    parts.append(part)
print('suit shells', [len(p) for p in parts])
keep = set(max(parts, key=len))
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')
bm.to_mesh(suit.data); bm.free()
apply(suit, 'SUBSURF', levels=2, render_levels=2)
from scipy.spatial import cKDTree
B = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)     # Blender axes
tree = cKDTree(B[:13380])
def loose(P):
    """0 where the suit is held (cuffs, collar, harness), 1 where it hangs free."""
    d, k = tree.query(P, k=4)
    w = W[k].mean(1); arm = w[:, 3] + w[:, 4] + w[:, 8] + w[:, 9]; leg = w[:, [5, 6, 7, 10, 11, 12]].sum(1)
    wrist = np.minimum(*[np.linalg.norm(P - np.array([joint[f'{s}-hand'][0], -joint[f'{s}-hand'][2], joint[f'{s}-hand'][1]]), axis=1) for s in 'lr'])
    ank = np.abs(P[:, 2] - (ankle_y + .035)); collar = np.abs(P[:, 2] - (neck_y + .03))
    def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
    f = np.where(arm > .5, 1, np.where(leg > .5, .95, .6))
    return f * sm(.02, .13, wrist) * sm(.01, .12, ank) * sm(.01, .10, collar)
P = coords(suit); L = loose(P)
no = np.array([v.normal[:] for v in suit.data.vertices])
for v, l, n in zip(suit.data.vertices, L, no): v.co += Vector(n) * (.004 + .016 * float(l))
body, _ = mesh('collider', V, [f for f in body_faces if all(y[i] < neck_y + .05 for i in f)])
active(body); body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = .003
active(suit)
g = suit.vertex_groups.new(name='pin')
for i, l in enumerate(L): g.add([i], float(1 - min(1, l * 6)), 'REPLACE')
c = suit.modifiers.new('cloth', 'CLOTH'); cs = c.settings
# Negative shrink grows the cloth, and the surplus settles into folds.
cs.quality = 7; cs.mass = .25; cs.vertex_group_mass = 'pin'; cs.shrink_min = -.105
cs.tension_stiffness = cs.compression_stiffness = 25; cs.shear_stiffness = 8; cs.bending_stiffness = .12; cs.air_damping = 2
c.collision_settings.distance_min = .003; c.collision_settings.use_self_collision = False
sc = bpy.context.scene; sc.frame_end = 70
for f in range(1, 71): sc.frame_set(f)
bpy.ops.object.modifier_apply(modifier='cloth')
bpy.data.objects.remove(body)
high = suit; high.name = 'high'
apply(high, 'SUBSURF', levels=1, render_levels=1)
print('high', len(high.data.vertices))

# ---- tailoring raised on the detailed suit: straps, zip, seams, pockets ------------------
P = coords(high); no = np.array([v.normal[:] for v in high.data.vertices])
J = {k: np.array([v[0], -v[2], v[1]]) for k, v in joint.items()}
sig = lambda x: 1 / (1 + np.exp(np.clip(x, -60, 60)))
band = lambda d, w: sig((np.abs(d) - w) * 1400)
def detail(P):
    x, f, z = np.abs(P[:, 0]), -P[:, 1], P[:, 2]   # f: towards the front
    torso_top, hip = J['neck'][2], J['l-upper-leg'][2]
    torso = sig((x - .20) * 300)
    # Shoulder straps run down both sides of the chest, a chest strap joins them.
    chest = torso_top - .17
    s = band(x - (.088 + np.clip(chest - z, -.2, .3) * .16), .021) * (z > hip + .02) * torso
    s = np.maximum(s, band(z - chest, .019) * (x < .09) * (f > 0))
    s = np.maximum(s, band(z - (hip + .035 + .015 * np.sign(f)), .022) * (x < .24) * torso)
    # Leg loops slope down towards the outside.
    s = np.maximum(s, band(z - (hip - .085 - (x - .10) * .55), .024) * (x < .26) * (x > .01))
    zipper = band(x, .006) * (f > 0) * (z > hip - .02) * (1 - s)
    side = np.interp(z, [J['l-ankle'][2], hip, J['l-shoulder'][2]], [J['l-ankle'][1], J['l-upper-leg'][1], J['l-shoulder'][1]])
    piping = band(P[:, 1] - side, .0035) * (1 - s) * (x > .06)
    cx, cz = J['l-upper-leg'][0] * 1.1 + .02, (hip + J['l-knee'][2]) / 2 - .02
    pocket = np.minimum(sig((np.abs(x - cx) - .055) * 900), sig((np.abs(z - cz) - .075) * 900)) * (f > -J['l-knee'][1])
    return s, zipper, piping, pocket
s, zipper, piping, pocket = detail(P)
D = s * .0065 + zipper * .003 - piping * .0025 + pocket * .003
for v, d, n in zip(high.data.vertices, D, no): v.co += Vector(n) * float(d)

# ---- light version that carries the baked detail -----------------------------------------
low = high.copy(); low.data = high.data.copy(); low.name = 'suit'; sc.collection.objects.link(low)
apply(low, 'SMOOTH', factor=.5, iterations=9)
apply(low, 'DECIMATE', ratio=9000 / len(low.data.polygons) / 2)
for q in low.data.polygons: q.use_smooth = True
for q in high.data.polygons: q.use_smooth = True
while low.data.uv_layers: low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name='UVMap')
active(low); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
print('low', len(low.data.vertices), len(low.data.polygons))

sc.render.engine = 'CYCLES'; sc.cycles.samples = 24
mat = bpy.data.materials.new('bake'); mat.use_nodes = True; nt = mat.node_tree
low.data.materials.clear(); low.data.materials.append(mat)
def bake(kind, **kw):
    img = bpy.data.images.new(kind, 1024, 1024, float_buffer=kind == 'EMIT'); node = nt.nodes.new('ShaderNodeTexImage'); node.image = img; nt.nodes.active = node; node.select = True
    active(low)
    if kw.get('use_selected_to_active'): high.select_set(True)
    bpy.ops.object.bake(type=kind, margin=6, **kw)
    a = np.array(img.pixels[:], np.float32).reshape(1024, 1024, 4)[::-1]; nt.nodes.remove(node); return a
hm = bpy.data.materials.new('h'); high.data.materials.clear(); high.data.materials.append(hm)
kw = dict(use_selected_to_active=True, cage_extrusion=.02, max_ray_distance=.05)
import cv2
N = bake('NORMAL', **kw); AO = bake('AO', **kw)
# Position of every texel, so masks can be painted with crisp edges.
geo = nt.nodes.new('ShaderNodeNewGeometry'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(geo.outputs['Position'], em.inputs[0]); nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs[0])
sc.cycles.samples = 1; POS = bake('EMIT')[..., :3].reshape(-1, 3)
s, zipper, piping, pocket = (a.reshape(1024, 1024) for a in detail(POS))
# Accent panels: shoulders, forearms and a stripe down each leg.
x, z = np.abs(POS[:, 0]), POS[:, 2]
A = np.stack([x, POS[:, 1], z], 1); sh, el = J['l-shoulder'], J['l-elbow']
along = ((A - sh) @ (el - sh)) / ((el - sh) @ (el - sh))    # 0 at the shoulder, 1 at the elbow
yoke = z > J['neck'][2] - .075 - .25 * np.clip(x - .1, 0, .2)
leg_z = [J['l-ankle'][2], J['l-knee'][2], J['l-upper-leg'][2]]
cx = np.interp(z, leg_z, [J['l-ankle'][0], J['l-knee'][0], J['l-upper-leg'][0]])
cy = np.interp(z, leg_z, [J['l-ankle'][1], J['l-knee'][1], J['l-upper-leg'][1]])
stripe = (z < J['l-upper-leg'][2] - .06) & (np.abs(POS[:, 1] - cy) < .024) & (x > cx) & (x < .36)
wr = J['l-hand']; t = np.clip(((A - el) @ (wr - el)) / ((wr - el) @ (wr - el)), 0, 1.3)
fore = (along > .86) & (np.linalg.norm(A - el - t[:, None] * (wr - el), axis=1) < .12)
accent = ((yoke & (along < .34)) | stripe | fore).reshape(1024, 1024).astype(np.float32)
accent = cv2.GaussianBlur(accent, (0, 0), .8)
paint = np.stack([np.clip(AO[..., 0], 0, 1), np.clip(np.maximum(s, zipper), 0, 1), accent], -1)   # BGR on disk: B=AO, G=webbing, R=accent
# Rays that hit a neighbouring fold give nonsense; fade those texels to the plain surface.
keep = np.clip((N[..., 2:3] - .72) / .12, 0, 1); N[..., :3] = N[..., :3] * keep + np.array([.5, .5, 1]) * (1 - keep)
cv2.imwrite(f'{out}/suit_n.jpg', (np.clip(N[..., :3], 0, 1) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 86])
cv2.imwrite(f'{out}/suit_p.jpg', (paint * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])

# ---- export: origin at the pelvis, facing -Z, four weights per vertex ---------------------
origin = np.array([0, joint['l-upper-leg'][1] + .05, joint['l-upper-leg'][2]])
game = lambda p: (np.asarray(p) - origin) * np.array([-1, 1, -1])
bin_, meta = bytearray(), dict(meshes={}, joints={k: game(v).round(4).tolist() for k, v in joint.items() if 'finger' not in k and 'toe' not in k and not k.endswith('lid') and 'tongue' not in k}, bones=BONES)
def push(a):
    while len(bin_) % 4: bin_.append(0)
    o = len(bin_); bin_.extend(a.tobytes()); return [o, a.size]
for o in (low, gloves, boots, neck):
    me = o.data; me.calc_loop_triangles(); has_uv = o is low
    P = coords(o); G = game(np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1))
    d, k = tree.query(P, k=6); q = 1 / (d + .004) ** 2; w = (W[k] * (q / q.sum(1, keepdims=True))[..., None]).sum(1)
    if o is low:  # even out jumps between left and right, or the seat tears when the legs part
        e = np.array([d.vertices[:] for d in me.edges]); n = np.bincount(e.ravel(), minlength=len(P))[:, None]
        for _ in range(14):
            a = np.zeros_like(w); np.add.at(a, e[:, 0], w[e[:, 1]]); np.add.at(a, e[:, 1], w[e[:, 0]]); w = .4 * w + .6 * a / n
    if o in (gloves,): w[:] = 0; w[np.arange(len(P)), np.where(P[:, 0] > 0, 4, 9)] = 1
    no = np.array([v.normal[:] for v in me.vertices]); no = np.stack([-no[:, 0], no[:, 2], no[:, 1]], 1)
    lo = loose(P) if has_uv else np.zeros(len(P))
    keys, idx, rows = {}, [], []
    uv = me.uv_layers[0].data if has_uv else None
    for t in me.loop_triangles:
        for li, vi in zip(t.loops, t.vertices):
            u = tuple(round(c, 5) for c in uv[li].uv) if uv else (0, 0)
            if (vi, u) not in keys: keys[vi, u] = len(rows); rows.append((vi, *u))
            idx.append(keys[vi, u])
    vi = np.array([r[0] for r in rows]); top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True)
    tb = np.round(tw * 255).astype(int); tb[:, 0] += 255 - tb.sum(1)
    meta['meshes'][o.name] = dict(count=len(rows), position=push(np.round(G[vi] * 8000).astype(np.int16)), normal=push(np.round(no[vi] * 127).astype(np.int8)),
        uv=push(np.round(np.array([[r[1], r[2]] for r in rows]) * 65535).astype(np.uint16)), skinIndex=push(top[vi].astype(np.uint8)), skinWeight=push(tb[vi].astype(np.uint8)),
        loose=push(np.round(np.clip(lo[vi], 0, 1) * 255).astype(np.uint8)), index=push(np.array(idx, np.uint16)))
    print(o.name, len(rows), len(idx) // 3)
open(f'{out}/pilot.bin', 'wb').write(bin_); json.dump(meta, open(f'{out}/pilot.json', 'w'))
print('bytes', len(bin_))

if preview:
    bpy.data.objects.remove(high)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(f'{out}/suit_n.jpg'); tx.image.colorspace_settings.name = 'Non-Color'
    pm = nt.nodes.new('ShaderNodeTexImage'); pm.image = bpy.data.images.load(f'{out}/suit_p.jpg')
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tx.outputs[0], nm.inputs[1]); bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); bs.inputs['Roughness'].default_value = .8
    nt.links.new(nm.outputs[0], bs.inputs['Normal']); nt.links.new(pm.outputs[0], bs.inputs[0]); nt.links.new(bs.outputs[0], nt.nodes['Material Output'].inputs[0])
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.6, .7, .8, 1)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.9, .3, .5); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.8
    sc.render.resolution_x = 700; sc.render.resolution_y = 900; sc.cycles.samples = 16; sc.view_settings.view_transform = 'Standard'
    for i, a in enumerate((0, 2.4)):
        cam.location = (math.sin(a) * 5, -math.cos(a) * 5, .05); cam.rotation_euler = (math.pi / 2, 0, a)
        sc.render.filepath = f'{preview}_{i}.png'; bpy.ops.render.render(write_still=True)
