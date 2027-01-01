"""Woods: trees stand still in the land, never grow, all of them are there close by and few far off, and they come in only where they are tiny."""
import io, sys
import numpy as np
from PIL import Image
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(480, 300); d.init_tele(); p = d.page; p.set_default_timeout(280000)
FIND = '''() => { const f = skybound.inspect.world.field, o = { forest: 0, farm: 0, sand: 0, snowline: 0 }; let b = null, m = 0; for (let x = -1500; x <= 1500; x += 150) for (let z = -1500; z <= 1500; z += 150) { let s = 0;
  for (const [a, c] of [[0, 0], [60, 0], [0, -60], [0, -150], [60, -150], [-60, -150]]) { const h = f.height(x + a, z + c); f.surface(x + a, z + c, h, .05, o); s += h > 3 ? o.forest : -1; } if (s > m) { m = s; b = [x, z]; } } return b; }'''
CAM = '''([x, z, up, pitch]) => { const i = skybound.inspect, w = i.world, c = i.renderer.camera; i.rig.update = () => { const y = w.field.top(x, z) + up; c.position.set(x, y, z); c.fov = 60; c.updateProjectionMatrix(); c.lookAt(x, y + Math.sin(pitch), z - Math.cos(pitch)); c.updateMatrixWorld(); }; i.session.update = () => {}; w.clouds.update = () => {}; document.querySelector('.hud').style.visibility = 'hidden'; }'''
STEP = "(n) => { const i = skybound.inspect, w = i.world, c = i.renderer.camera.position; i.rig.update(); for (let k = 0; k < n; k++) w.update(1 / 30, c, c, 1, true); }"
def look(near, wind, up, pitch, **k):
    d.setup(near=near, craft='paraglider', launch='hillFoot', seed=5, wind=wind, windFrom=270, turbulence=.5, thermals=0, cover=0, rain=0, base=2500, **{'weather': 'custom', 'month': 7, 'hour': 13, **k}); s = p.evaluate(FIND); p.evaluate(CAM, [*s, up, pitch])
    for _ in range(80):
        p.evaluate(STEP, 10)
        if p.evaluate("skybound.inspect.world.trees.pending") < 2: break
    return s
def picture(sec=0):
    if sec: p.evaluate(STEP, int(sec * 30))
    p.evaluate("skybound.advance(1/30, true)"); return np.asarray(Image.open(io.BytesIO(p.screenshot())).convert('L'), 'f4')
CELLS = """() => { const t = skybound.inspect.world.trees, c = skybound.inspect.renderer.camera.position; return [...t.cells.values()].map((q) => { const g = q.crowns.geometry; return { d: g.boundingSphere ? g.boundingSphere.center.distanceTo(c) : 0, r: g.boundingSphere.radius, trees: q.trees, sets: q.sets, drawn: q.drawn }; }); }"""
moved = {}
for wind in (0, 4, 13):
    look('voss', wind, 25, -.35); a = picture(); b = picture(1 / 30); c = picture(.6)
    moved[wind] = [float((np.abs(a - b)[200:] > 9).mean()), float((np.abs(a - c)[200:] > 9).mean())]   # the lower third is all wood, the sky moves by itself
check('still air: the wood stands still', max(moved[0]) < .01, moved[0])
check('no trembling: from one picture to the next hardly a dot changes, even in a gale', moved[13][0] < .06, moved[13][0])
check('but in half a second the gale can be seen', moved[13][1] > 2 * moved[0][1] + .01, moved)
q = p.evaluate(CELLS); near = [c for c in q if c['d'] < 260 and c['trees']]; far = [c for c in q if c['d'] - c['r'] > 1700 and c['trees']]
check('close by every tree is drawn', near and all(c['drawn'] == c['trees'] and c['sets'] == 3 for c in near), len(near))
check('far off only a few of them', far and sum(c['drawn'] for c in far) < .5 * sum(c['trees'] for c in far), (sum(c['drawn'] for c in far), sum(c['trees'] for c in far)))
check('none come in where they are large', p.evaluate("() => { const s = skybound.inspect.world.trees.seen, tall = [20, 20, 13]; return s.map(([a], i) => tall[i] / (a * .84) * 709 / (2 * Math.tan(Math.PI / 6))); }") and max(p.evaluate("() => { const s = skybound.inspect.world.trees.seen, tall = [20, 20, 10]; return s.map(([a, b], i) => tall[i] / b * 709 / 1.155); }")) < 20)
# Fly past: what stands within 200 m is the same, at the same spot and of the same size, all the way.
GRAB = """([x, z]) => { const o = []; for (const c of skybound.inspect.world.trees.cells.values()) for (let k = 0; k < c.drawn; k++) { const a = c.place.subarray(k * 4, k * 4 + 4); if (Math.hypot(a[0] - x, a[2] - z) < 200) o.push([...a].map((v) => Math.round(v * 10)).join()); } return o.sort(); }"""
s = look('voss', 8, 30, -.2); first = p.evaluate(GRAB, s); same = []
for k in range(1, 7):
    p.evaluate(CAM, [s[0] + k * 25, s[1] - k * 15, 30 + k * 20, -.2]); p.evaluate(STEP, 15); same.append(p.evaluate(GRAB, s) == first)
check('flying past changes nothing about them', len(first) > 50 and all(same), (len(first), same))
s = look('fjord', 6, 20, -.3)
HIT = '''() => { const t = skybound.inspect.world.trees, V = skybound.inspect.session.craft.body.position.clone(); for (const c of t.cells.values()) for (let o = 0; o < c.trees * 4; o += 4) { const a = c.place; if (a[o + 3] > 6) { V.set(a[o], a[o + 1] + a[o + 3] * .5, a[o + 2]); return t.hit(V, .3); } } return null; }'''
check('one can run into what grows there', p.evaluate(HIT) is True)
look('voss', 13, 25, -.35, month=1, hour=12); check('winter and gale', picture().std() > 5)
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
