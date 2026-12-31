"""The view button: a tap puts the view back, holding it lists the views. The fly-by is one pass of a drone, never the same twice running, and then the view from before."""
import sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(377, 709); d.init_tele(); p = d.page; p.set_default_timeout(200000)
def up(craft, launch, mode='chase', **k):
    d.setup(**{'near': 'fjord', 'craft': craft, 'launch': launch, 'seed': 5, 'wind': 2, 'thermals': 0, 'turbulence': 0, 'aloft': {'agl': 1500}, **k}); p.evaluate("(m) => { skybound.applyPreferences({ ...skybound.data.preferences, assist: true, camera: m }); skybound.inspect.rig.choose(m); }", mode); d.run(.3)
rig = lambda: p.evaluate("(() => { const r = skybound.inspect.rig; return { mode: r.mode, yaw: r.yaw, pitch: r.pitch, zoom: r.zoom }; })()")
B = p.locator('.subrow .round[aria-haspopup]'); listed = lambda: p.locator('.views').is_visible()
def finger(sec): B.dispatch_event('pointerdown', {'button': 0, 'pointerType': 'touch'}); p.wait_for_timeout(int(sec * 1000)); B.dispatch_event('pointerup', {'button': 0}); B.dispatch_event('click')
def choose(name): finger(.8); p.get_by_role('menuitemradio', name=name).dispatch_event('click'); d.run(.05)

up('sailplane', 'aerotow')
p.evaluate("skybound.inspect.rig.drag(-200, 40); skybound.inspect.rig.pinch(1.6)"); a = rig(); finger(.05); d.run(2); b = rig()
check('a tap puts angle and distance back', a['yaw'] > 1 and a['zoom'] > 1.5 and abs(b['yaw']) < .01 and b['zoom'] == 1 and not listed(), (a, b))
finger(.05); check('a tap with nothing to put back says how to choose', not listed() and p.get_by_text('Hold inne for å velge visning').count() > 0)
finger(.8); check('held down it lists the views, and they stay when let go', listed())
p.get_by_role('menuitemradio', name='Fra siden').dispatch_event('click'); d.run(.1); check('one of them is chosen', rig()['mode'] == 'side' and not listed())

# How the picture moves during a pass: the craft on the screen, the horizon, the drone's own steps, and how near it comes.
PASS = '''() => { const i = skybound.inspect, r = i.rig, k = r.camera, o = { sec: 0, off: 0, tilt: 0, near: 1e9, far: 0, jolt: 0, low: 1e9, index: -1, path: [] }; let a = null, b = null;
  for (let n = 0; n < 900 && r.mode === 'flyby'; n++) { skybound.advance(1 / 60, false); if (r.mode !== 'flyby') break; if (r.shot) o.index = r.shot.index; const p = i.session.craft.object.position; k.updateMatrixWorld(); const q = p.clone().project(k), rel = k.position.clone().sub(p), e = k.matrixWorld.elements;
    o.sec += 1 / 60; o.off = Math.max(o.off, Math.abs(q.x), Math.abs(q.y)); o.tilt = Math.max(o.tilt, Math.abs(e[1])); const l = rel.length(); o.near = Math.min(o.near, l); o.far = Math.max(o.far, l); o.low = Math.min(o.low, k.position.y - i.world.field.top(k.position.x, k.position.z));
    if (a) o.jolt = Math.max(o.jolt, rel.clone().sub(b).sub(b.clone().sub(a)).length()); a = b; b = rel; }
  return o; }'''
seen = []
for craft, launch in (('sailplane', 'aerotow'), ('paraglider', 'hillFoot'), ('balloon', 'meadow')):
    up(craft, launch, 'close'); p.evaluate("skybound.inspect.rig.drag(-100, 0)"); before = rig()
    for _ in range(3):
        p.evaluate("skybound.inspect.rig.choose('flyby')"); r = p.evaluate(PASS); seen.append(r['index']); after = rig()
        check(f"{craft}: pass {r['index']}", 6 < r['sec'] < 11 and r['off'] < .9 and r['tilt'] < .01 and r['far'] > 1.6 * r['near'] and r['low'] > .4 and r['jolt'] < .05 * r['near'], {k: round(v, 3) for k, v in r.items() if k != 'path'})
        check('   and back, turned as before', after['mode'] == 'close' and abs(after['yaw'] - before['yaw']) < .01, after)
        d.run(2)
check('never the same twice running, and varied', all(a != b for a, b in zip(seen, seen[1:])) and len(set(seen)) >= 4, seen)
up('sailplane', 'aerotow', 'chase'); choose('Forbiflyging (drone)'); check('chosen from the list', rig()['mode'] == 'flyby' and p.evaluate('skybound.data.preferences.camera') == 'chase'); d.run(2)
finger(.05); d.run(.1); check('a tap ends it early', rig()['mode'] == 'chase')
STEP = '''() => { const i = skybound.inspect, k = i.rig.camera; let a = null, b = null, most = 0; for (let n = 0; n < 120; n++) { skybound.advance(1 / 60, false); const c = k.position.clone().sub(i.session.craft.object.position); if (b) most = Math.max(most, c.distanceTo(b)); b = c; } return most; }'''
r = p.evaluate(STEP); check('and glides over', r < 3, r)
up('sailplane', 'aerotow', 'pilot'); p.evaluate("skybound.inspect.rig.choose('flyby')"); p.evaluate(PASS); d.run(.1); check('back in the pilot\'s eyes', rig()['mode'] == 'pilot' and p.evaluate('skybound.inspect.rig.gaze !== null'))
up('paraglider', 'hillFoot', 'chase', aloft=None); d.act(True); d.run(6); lows = []
for _ in range(4): p.evaluate("skybound.inspect.rig.choose('flyby')"); r = p.evaluate(PASS); lows.append(round(r['low'], 1)); d.act(False)
check('stays out of the hillside', min(lows) > .4, lows)
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
