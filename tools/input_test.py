"""Keyboard, gamepad and compass: the controls leave the screen when something else steers, every input can be chosen anew, and the band points the right way."""
import json, math, sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(377, 709); d.init_tele(); p = d.page; p.set_default_timeout(200000)
def free(on): p.evaluate('(f) => skybound.applyPreferences({ ...skybound.data.preferences, assist: !f })', on); d.run(.1)
def up(craft, launch, agl=1500, **k): d.setup(**{'near': 'fjord', 'craft': craft, 'launch': launch, 'seed': 5, 'wind': 4, 'windFrom': 270, 'thermals': 0, 'turbulence': 0, 'aloft': {'agl': agl}, **k})
get = lambda i: p.evaluate('(i) => skybound.inspect.session.controls.get(i)', i)
shown = lambda: p.evaluate("() => { const e = document.querySelector('.controls'); return !!e && e.offsetHeight > 0; }")
# A gamepad made of plain numbers.
p.evaluate('''() => { window.fake = null; navigator.getGamepads = () => [window.fake]; window.plug = (on) => { window.fake = on ? { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) } : null; };
  window.push = (i, v) => { fake.buttons[i] = { value: v, pressed: v > .5 }; }; window.tilt = (i, v) => { fake.axes[i] = v; }; }''')
def push(i, v=1): p.evaluate('([i, v]) => push(i, v)', [i, v])
def tilt(i, v): p.evaluate('([i, v]) => tilt(i, v)', [i, v])
def tap(i): push(i); d.run(.1); push(i, 0); d.run(.1)

up('sailplane', 'aerotow'); free(False); d.run(.2)
check('touch: controls on the screen', shown())
p.keyboard.down('ArrowRight'); d.run(.6); check('a key steers', get('stickX') > .9, get('stickX')); check('and takes the controls away', not shown() and p.locator('.readout').is_visible(), p.inner_text('.readout')); p.keyboard.up('ArrowRight'); d.run(.6)
check('let go it centres', get('stickX') == 0)
p.touchscreen.tap(180, 300); d.run(.1); check('a touch brings them back', shown())
p.evaluate('plug(true)'); d.run(.1); check('a gamepad takes them away', not shown())
p.touchscreen.tap(180, 300); d.run(.1); check('and a touch then only looks around', not shown())
tilt(0, .57); d.run(.6); half = get('stickX'); tilt(0, 0); d.run(.5); check('the stick counts by degrees', .4 < half < .6, half)
yaw = p.evaluate('skybound.inspect.rig.yaw'); tilt(2, 1); d.run(.5); tilt(2, 0); d.run(.1); check('the other stick looks round', abs(p.evaluate('skybound.inspect.rig.yaw') - yaw) > .3)
free(True); yaw = p.evaluate('skybound.inspect.rig.yaw'); tilt(2, 1); d.run(.4); r = get('rudder'); tilt(2, 0); d.run(.3); check('in free mode it is the rudder', r > .9, r)
push(12); d.run(.5); push(12, 0); d.run(.1); check('a lever stays', get('trim') > .4, p.inner_text('.readout'))
tap(9); check('Menu pauses', p.evaluate('skybound.inspect.mode') == 'paused'); tap(9); check('and goes on', p.evaluate('skybound.inspect.mode') == 'flying')
up('paraglider', 'hillFoot'); free(True); push(6, .5); d.run(.6); a = get('brakeL'), get('brakeR'); push(6, 0); d.run(.6); check('each trigger is a brake', .45 < a[0] < .55 and a[1] == 0, a)
p.evaluate('plug(false)'); d.run(.1); check('unplugged: paused, controls back', p.evaluate('skybound.inspect.mode') == 'paused'); p.locator('.dialog .primary').first.dispatch_event('click'); d.run(.1); check('on the screen', shown())

# No two controls that are there together share an input unless the craft says so.
p.evaluate('plug(true)'); d.run(.1)
for craft, launch in [('paraglider', 'hillFoot'), ('parachute', 'planeDrop'), ('sailplane', 'aerotow'), ('threeaxis', 'runway'), ('trike', 'runway'), ('gyrocopter', 'runway'), ('hangglider', 'hillFoot'), ('wingsuit', 'planeDrop'), ('balloon', 'meadow')]:
    up(craft, launch)
    for f in (False, True):
        free(f)
        if f and craft == 'parachute': d.press('pull'); d.run(6)
        twice = p.evaluate('''async () => { const s = skybound.inspect.session, c = s.controls, out = []; const codes = [...Array(16).keys()].map((i) => 'Pad' + i).concat([0, 1, 2, 3].flatMap((i) => ['Axis' + i + '-', 'Axis' + i + '+']));
          const B = skybound.bindings; for (const code of codes) { const who = s.craft.controls().filter((d) => B.parts(d).some((q) => B.table.codes(d, q, 'pad').includes(code))).map((d) => d.id); if (B.table.find(code)) who.push(B.table.find(code)); if (who.length > 1) out.push([code, ...who]); }
          const none = s.craft.controls().filter((d) => B.parts(d).some((q) => !B.table.codes(d, q, 'pad').length)).map((d) => d.id); return { out, none }; }''')
        check(f"{craft} {'free' if f else 'assisted'}: a gamepad reaches everything once", not twice['out'] and not twice['none'], twice if twice['out'] or twice['none'] else '')

# Choosing anew.
up('sailplane', 'aerotow'); free(True); tap(9); p.get_by_role('button', name='Innstillinger').click(); p.get_by_role('button', name='Taster og knapper').click(); p.wait_for_selector('.binds')
p.screenshot(path='/tmp/binds.png')
cell = lambda name, side: p.get_by_role('button', name=f'{name}, {side}')
cell('Stikke →', 'Tastatur').click(); p.keyboard.press('KeyJ'); check('a new key is shown', cell('Stikke →', 'Tastatur').inner_text() == 'J')
cell('Hjulbrems', 'Spillkontroller').click(); push(5); d.run(.1); push(5, 0); d.run(.1); check('and a new button', cell('Hjulbrems', 'Spillkontroller').inner_text() == 'RB', cell('Hjulbrems', 'Spillkontroller').inner_text())
cell('Hjul inn', 'Tastatur').click(); p.keyboard.press('Escape'); check('Esc changes nothing', cell('Hjul inn', 'Tastatur').inner_text() == 'L')
cell('Hjul inn', 'Tastatur').click(); p.keyboard.press('KeyP'); check('a key the game uses is pointed out', 'clash' in cell('Hjul inn', 'Tastatur').get_attribute('class'))
p.locator('.dialog header .round').click(); check('back to the settings', p.locator('#f-device').count() == 1); p.screenshot(path='/tmp/settings.png'); p.locator('.dialog header .round').click(); p.locator('.dialog .primary').first.click(); d.run(.1)
p.keyboard.down('KeyJ'); d.run(.5); a = get('stickX'); p.keyboard.up('KeyJ'); p.keyboard.down('ArrowRight'); d.run(.6); b = get('stickX'); p.keyboard.up('ArrowRight'); check('the new key steers, the old one not', a > .9 and b == 0, (a, b))
p.reload(); d.wait(); check('kept for next time', p.evaluate("skybound.data.preferences.bindings['stick.right'].key[0]") == 'KeyJ'); p.evaluate("skybound.manual = true; skybound.applyPreferences({ ...skybound.data.preferences, bindings: {}, assist: true })"); d.init_tele(); d.run(1); d.errors.clear()  # The first pictures after a reload warn about shadow textures, with or without all this.

# The band.
MARK = "(k) => { const e = document.querySelector('.mark.' + k), b = document.querySelector('.compass').getBoundingClientRect(), r = e.getBoundingClientRect(); return e.hidden ? null : { deg: (r.left + r.width / 2 - b.left - b.width / 2) / 3.2, off: /left|right/.test(e.className) }; }"
read = lambda: int(p.inner_text('.compass output').strip('°'))
for near, site in (('fjord', ''), ('voss', None)):
    up('paraglider', 'hillFoot', agl=100, near=near, **({'site': site} if site is not None else {})); p.wait_for_timeout(300); d.run(.3)
    head = p.evaluate("() => { const g = skybound.inspect, f = g.world.field.map?.frame, v = g.renderer.camera.getWorldDirection(g.session.craft.body.position.clone()); if (!f) return (Math.atan2(v.x, -v.z) * 180 / Math.PI + 360) % 360; const e = f.east(v.x, v.z) - f.east(0, 0), n = f.north(v.x, v.z) - f.north(0, 0); /* the grid of the map leans a little from true north */ return ((Math.atan2(e, n) - f.turn) * 180 / Math.PI + f.site.heading + 720) % 360; }")
    check(f'{near}: the band shows the way one looks', abs((read() - head + 180) % 360 - 180) < 1.5, (read(), round(head, 1)))
    w = p.evaluate(MARK, 'wind'); check(f'{near}: wind from the west stands at west', w['off'] or abs((read() + w['deg'] - 270 + 180) % 360 - 180) < 20, w)
    p.evaluate("() => { const s = skybound.inspect.session, v = skybound.inspect.renderer.camera.getWorldDirection(s.craft.body.position.clone()), b = s.craft.body.position; s.waypoint = { x: b.x + v.x * 4000, z: b.z + v.z * 4000, name: 'x' }; }"); d.run(.05); m = p.evaluate(MARK, 'waypoint'); check(f'{near}: a waypoint ahead is in the middle', not m['off'] and abs(m['deg']) < 4, m)
    p.evaluate("() => { const s = skybound.inspect.session, v = skybound.inspect.renderer.camera.getWorldDirection(s.craft.body.position.clone()), b = s.craft.body.position; s.waypoint = { x: b.x - v.z * 4000 - v.x * 900, z: b.z + v.x * 4000 - v.z * 900, name: 'x' }; }"); d.run(.05); m = p.evaluate(MARK, 'waypoint'); check(f'{near}: one to the right waits at the right end', m['off'] and m['deg'] > 40, m)
    p.evaluate("skybound.inspect.session.waypoint = null")
    d.shot(f'/tmp/compass_{near}.jpg')
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
