"""The cameras behind are square behind: in a side wind, beside a hill, in a spiral and through a loop. What the player turns stays turned until he asks."""
import sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(377, 709); d.init_tele(); p = d.page; p.set_default_timeout(200000)
def up(craft, launch, mode='chase', **k):
    d.setup(**{'near': 'fjord', 'craft': craft, 'launch': launch, 'seed': 5, 'wind': 2, 'thermals': 0, 'turbulence': 0, 'aloft': {'agl': 1500}, **k}); p.evaluate("(m) => { skybound.applyPreferences({ ...skybound.data.preferences, assist: true, camera: m }); skybound.inspect.rig.choose(m); }", mode)
# Degrees between the way the camera looks and the way the nose points, seen from above: the largest while flying.
OFF = '''([sec, skip]) => { const i = skybound.inspect, c = i.renderer.camera, b = i.session.craft.body; let most = 0, last = 0, jump = 0, was = null; for (let k = 0; k < sec * 30; k++) { skybound.advance(1/30, false); const v = c.getWorldDirection(b.position.clone()), at = Math.atan2(v.x, -v.z); let a = at - b.heading; a = Math.atan2(Math.sin(a), Math.cos(a)) * 57.3;
  if (was !== null) jump = Math.max(jump, Math.abs(Math.atan2(Math.sin(at - was), Math.cos(at - was))) * 57.3); was = at; last = a; if (k > skip * 30) most = Math.max(most, Math.abs(a)); } return { most, last, jump }; }'''
off = lambda sec, skip=0: p.evaluate(OFF, [sec, skip])
for mode in ('close', 'chase'):
    up('paraglider', 'hillFoot', mode, wind=8, windFrom=0); d.set(steerX=1); d.run(6); d.set(steerX=0); r = off(5, 2); drift = p.evaluate("() => { const b = skybound.inspect.session.craft.body, a = Math.atan2(b.velocity.x, -b.velocity.z) - b.heading; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 57.3; }")
    check(f'{mode}: behind while the wind carries it sideways', r['most'] < 8, (r, 'drift', round(drift)))
    d.setup(near='fjord', craft='paraglider', launch='hillFoot', seed=5, wind=3, thermals=.3, turbulence=.3); d.act(True); d.run(8); r = off(25); check(f'{mode}: behind beside the hill', r['most'] < 14, r)
up('sailplane', 'aerotow', aloft=None); r = off(1); check('behind before take-off', r['most'] < 8, r)
up('paraglider', 'hillFoot'); p.evaluate("skybound.applyPreferences({ ...skybound.data.preferences, assist: false })"); d.run(.1); d.set(brakeR=1, weight=1); d.run(12); r = off(4); check('nearly behind in a steep spiral', r['jump'] > 1.5 and r['most'] < 45, r); d.set(brakeR=0, weight=0)
up('sailplane', 'aerotow'); p.evaluate("skybound.applyPreferences({ ...skybound.data.preferences, assist: false })"); d.run(.1); d.set(stickY=-1); d.run(9.2); d.set(stickY=1); low, span = p.evaluate("() => { let low = 1, span = 0; const i = skybound.inspect, b = i.session.craft.body, at = () => { const v = i.renderer.camera.getWorldDirection(b.position.clone()); return Math.atan2(v.x, -v.z); }, was = at(); for (let k = 0; k < 330; k++) { skybound.advance(1/30, false); low = Math.min(low, b.up.y); const a = at() - was; span = Math.max(span, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 57.3); } return [low, span]; }"); check('no whirling round through a loop', low < -.9 and span < 15, (low, span)); d.set(stickY=0)
for mode in ('close', 'chase', 'side', 'top', 'pilot'):
    up('sailplane', 'aerotow', mode); d.run(1); p.evaluate("skybound.inspect.rig.drag(-180, 20)"); a = p.evaluate('[skybound.inspect.rig.yaw, skybound.inspect.rig.pitch]'); d.run(12); b = p.evaluate('[skybound.inspect.rig.yaw, skybound.inspect.rig.pitch]'); check(f'{mode}: turned, it stays', max(abs(x - y) for x, y in zip(a, b)) < .02 and a[0] > .9, (a, b))
CAM = p.locator('.round[aria-label="Bytt kamera"], .subrow .round').nth(2)
CAM.dispatch_event('click'); d.run(2); check('the button brings it back', p.evaluate('Math.abs(skybound.inspect.rig.yaw)') < .01 and p.locator('.views').is_hidden())
CAM.dispatch_event('click'); check('and then lists the views', p.locator('.views').is_visible())
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
