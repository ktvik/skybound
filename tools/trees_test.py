"""Woods: close by they are dense, further off they thin out, from high up the thicket is not there at all; and they move with the wind, only with the wind."""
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
TIERS = "skybound.inspect.world.trees.tiers.map((t) => ({ visible: t.visible, trees: t.trees, slots: t.geometry.instanceCount, area: (t.plan.window * 2) ** 2, reach: t.reach.value.y }))"
moved = {}
for wind in (0, 4, 13):
    look('voss', wind, 25, -.35); a = picture(); b = picture(.6); moved[wind] = float((np.abs(a - b)[200:] > 9).mean())   # the lower third is all wood, the sky moves by itself
check('still air: the wood stands still', moved[0] < .01, moved[0])
check('the stronger the wind the more it moves', moved[0] < moved[4] < moved[13] and moved[13] > .1, moved)
near, wide, mid = p.evaluate(TIERS); per = [t['trees'] / t['area'] for t in (near, wide, mid)]
check('close by the wood is denser than far off', per[0] > 2 * per[1], [round(x * 1e4, 1) for x in per])
p.evaluate("skybound.inspect.world.density = 0"); low = p.evaluate(TIERS); check('short of time the thicket draws in', low[0]['reach'] < .5 * near['reach'] and low[2]['reach'] < mid['reach'], (near['reach'], low[0]['reach']))
look('voss', 6, 700, -.6); t = p.evaluate(TIERS); check('from high up it is not drawn', not t[0]['visible'] and t[1]['visible'], sum(x['slots'] for x in t if x['visible']))
s = look('fjord', 6, 20, -.3)
HIT = '''() => { const t = skybound.inspect.world.trees, n = t.near, a = n.place.array, V = skybound.inspect.session.craft.body.position.clone(); for (let o = 0; o < a.length; o += 4) if (a[o + 3] > 6) { V.set(a[o], a[o + 1] + a[o + 3] * .5, a[o + 2]); return t.hit(V, .3); } return null; }'''
check('one can run into what grows there', p.evaluate(HIT) is True)
look('voss', 13, 25, -.35, month=1, hour=12); check('winter and gale', picture().std() > 5)
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
