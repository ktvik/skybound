"""Two ways to fly: one simple stick with help, or every control by itself with all its travel. The switch works in the air."""
import json, sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(377, 709); d.init_tele()
IDS = '() => skybound.inspect.session.craft.controls().map((c) => c.id)'
SHOWN = "() => [...document.querySelectorAll('.pad, .widget, .chip')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).length"
def up(craft, launch, free, agl=1500):
    d.setup(near='fjord', craft=craft, launch=launch, seed=5, wind=2, thermals=0, turbulence=0, aloft={'agl': agl})
    d.page.evaluate('(f) => skybound.applyPreferences({ ...skybound.data.preferences, assist: !f })', free); d.run(.3)
MODES = [('paraglider', 'hillFoot', ['bStall', 'tuckL', 'tuckR', 'holdRear', 'brakeL', 'brakeR', 'weight', 'speed', 'trimmer']), ('parachute', 'planeDrop', ['toggleL', 'toggleR', 'holdFront', 'holdRear', 'harness', 'slider']),
  ('sailplane', 'aerotow', ['rudder', 'trim', 'flaps', 'gearUp']), ('threeaxis', 'runway', ['rudder', 'trim']), ('trike', 'runway', ['pedals']), ('gyrocopter', 'runway', ['rudder', 'trim']), ('hangglider', 'hillFoot', ['vg', 'drogue']), ('wingsuit', 'planeDrop', ['armWing', 'legWing', 'hips'])]
for craft, launch, extra in MODES:
    up(craft, launch, False)
    if craft == 'parachute': d.press('pull'); d.run(7)
    few = d.page.evaluate(IDS); sticks = d.page.evaluate("() => skybound.inspect.session.craft.controls().filter((c) => c.widget === 'stick').length")
    d.page.locator('.chip.mode').dispatch_event('click'); d.run(.3); many = d.page.evaluate(IDS)
    check(f'{craft}: one stick with help, every control without', sticks == 1 and not set(extra) & set(few) and set(extra) <= set(many), f'{len(few)} -> {len(many)}')
    d.page.evaluate('skybound.advance(1/30, true)'); check(f'{craft}: all of it on the screen', d.page.evaluate(SHOWN) == 0)
check('the choice is kept', d.page.evaluate('skybound.data.preferences.assist') is False)

LOOP = '''([push, pull, speed]) => { const g = skybound, s = g.inspect.session, b = s.craft.body; let turned = 0, i = 0;
  const set = (o) => { for (const k in o) { s.controls.set(k, o[k]); s.controls.touched.add(k); s.controls.touched.add(k.replace(/[XY]$/, '')); } };
  set(push); while (b.airspeed < speed && i++ < 400) g.advance(1/30, false); set(pull); const entry = b.airspeed;
  for (i = 0; i < 500 && turned < 6.28; i++) { g.advance(1/30, false); turned += b.omega.x / 30; } return { entry, turned, seconds: i / 30 }; }'''
for craft, launch, push, pull, speed in [('sailplane', 'aerotow', {'stickY': -1}, {'stickY': 1}, 54), ('threeaxis', 'runway', {'stickY': -1, 'throttle': 1}, {'stickY': 1, 'throttle': 1}, 36)]:
    for free in (True, False):
        up(craft, launch, free); r = d.page.evaluate(LOOP, [push, pull, speed])
        check(f"{craft}: {'loops' if free else 'does not loop with help'}", (r['turned'] > 6.27) == free, {k: round(v, 1) for k, v in r.items()})

RIDE = '''(sec) => { const s = skybound.inspect.session, r = s.craft.rig, b = s.craft.body, y = b.position.y; let turn = 0, p = b.heading, low = 1, side = 0;
  for (let i = 0; i < sec * 30; i++) { skybound.advance(1/30, false); let a = b.heading - p; a -= Math.round(a / 6.2832) * 6.2832; turn += a; p = b.heading; const w = r.main; low = Math.min(low, w.pressure); side = Math.min(side, (w.centre.y - b.position.y) / w.centre.distanceTo(b.position)); }
  return { sink: (y - b.position.y) / sec, turn: turn * 57.3 / sec, low }; }'''
def ride(sec, **c): d.set(**c); return d.page.evaluate(RIDE, sec)
up('paraglider', 'hillFoot', True); ride(4)
r = ride(6, weight=1); check('weight alone turns a paraglider', 2 < r['turn'] < 15, r); ride(3, weight=0)
r = ride(5, holdRear=1, brakeL=.6); check('so does a C riser', -25 < r['turn'] < -4, r); ride(4, holdRear=0, brakeL=0)
r = ride(4, bStall=1); check('B-stall comes straight down', r['sink'] > 6 and abs(r['turn']) < 5, r); ride(7, bStall=0)
r = ride(5); check('and flies again', r['sink'] < 3 and r['low'] > .95, r)
r = ride(3, tuckR=1); check('a collapse turns to the folded side', r['turn'] > 5 and r['low'] < .85, r); ride(10, tuckR=0)
r = ride(4); check('and opens again', r['low'] > .95, r)
ride(10, brakeR=1, weight=1); r = ride(4); check('full brake and weight: a steep spiral', r['sink'] > 9 and r['turn'] > 45, r)
d.page.evaluate('skybound.applyPreferences({ ...skybound.data.preferences, assist: true })'); ride(8, brakeR=0, weight=0); r = ride(5); check('help brings it out of the spiral', r['sink'] < 3 and abs(r['turn']) < 6, r)
r = ride(5, steerX=1); check('the simple stick turns it', r['turn'] > 6, r); r = ride(5, steerX=0, steerY=-1); check('and speeds it up', r['sink'] > 1.8 and abs(r['turn']) < 6, r)
up('sailplane', 'aerotow', False); d.run(8); w = d.page.evaluate('skybound.inspect.session.craft.wheel'); d.page.evaluate('skybound.applyPreferences({ ...skybound.data.preferences, assist: false })'); d.run(4)
check('the wheel stays where help put it', w < .1 and d.page.evaluate('skybound.inspect.session.craft.wheel') < .1, w)
check('no errors', not d.errors, d.errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
