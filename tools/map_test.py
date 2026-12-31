"""Overview map: opens it by touch, sets a waypoint, and travels near and far. Pictures go to the folder given. Run `npm run build` first."""
import math, sys, time
from drive import Driver

out = sys.argv[1] if len(sys.argv) > 1 else None
d = Driver(390, 780, dpr=2); d.init_tele(); p = d.page; failed = 0
S = 'skybound.inspect.session'
def check(name, ok, info=''):
    global failed
    failed += not ok; print('ok  ' if ok else 'FAIL', name, info, flush=True)
def snap(name):
    if out: d.shot(f'{out}/{name}.jpg')
def settle():
    for _ in range(60):
        time.sleep(.25)
def open_map(): p.locator('.subrow .round').first.click(); p.wait_for_selector('.map .chart'); time.sleep(6)
def state(): return p.evaluate(f"""() => {{ const s = {S}, b = s.craft.body, f = skybound.inspect.world.field.map?.frame; return {{ mode: skybound.inspect.mode, way: s.waypoint, pivot: s.pivot ?? null, x: b.position.x, z: b.position.z, y: b.position.y, v: b.velocity.length(), agl: b.position.y - skybound.inspect.world.field.top(b.position.x, b.position.z),
  e: f ? f.east(b.position.x, b.position.z) : 0, n: f ? f.north(b.position.x, b.position.z) : 0, far: s.stats.distance, home: skybound.inspect.world.home }} }}""")
def travelled():
    for _ in range(400):
        time.sleep(.25)
        if p.evaluate("!skybound.inspect.building && skybound.inspect.mode === 'flying'"): return
FLY = dict(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5, weather='fair', wind=3)

d.setup(**FLY); open_map()
check('no travel before take-off', p.evaluate("document.querySelector('.place .secondary[disabled]') !== null || document.querySelector('.place .pair .secondary').hidden"))
p.mouse.click(250, 300); check('and it says why', 'lufta' in p.inner_text('.place'), p.inner_text('.place .note'))
p.click('.map header .round')
d.act(True); d.run(12); a = state(); open_map(); snap('map') if False else None
if out: p.screenshot(path=f'{out}/map1.jpg', type='jpeg')
for _ in range(3): p.click('.zoom .round:not([aria-pressed])')
time.sleep(5)
if out: p.screenshot(path=f'{out}/map2.jpg', type='jpeg')
p.mouse.click(120, 260); time.sleep(.5)
if out: p.screenshot(path=f'{out}/map3.jpg', type='jpeg')
# Drag and wheel move the map under the pin; the view behind answers the same gestures later on.
view = lambda: p.evaluate("document.querySelector('.chart').toDataURL().length")
v0 = view(); p.mouse.move(200, 300); p.mouse.down(); p.mouse.move(120, 380, steps=4); p.mouse.up(); time.sleep(1); v1 = view(); p.mouse.wheel(0, -500); time.sleep(1.5)
check('drag and wheel', v0 != v1 != view() and p.inner_text('.place strong') == 'Valgt punkt')
p.click('.place .primary'); d.run(.5); b = state()
check('waypoint set', bool(b['way']) and b['mode'] == 'flying', b['way']); snap('way')
open_map(); p.click('.place .secondary:not([hidden]):last-child'); travelled(); d.run(1); c = state()
check('short trip', c['pivot'] is None and c['agl'] > 120 and c['v'] > 6 and c['way'] is None and math.hypot(c['x'] - b['way']['x'], c['z'] - b['way']['z']) < 40, c); snap('near')
check('the trip is not counted as flown', abs(c['far'] - b['far']) < 60, (b['far'], c['far']))
r = d.run(20)[-1]; check('flies on', not r['td'] and 4 < r['v'] / 3.6 < 25, r)
# Far off: the origin goes along.
E, N = 9000, 5200
p.evaluate(f"([e, n]) => {{ const g = skybound, f = g.inspect.world.field.map.frame; void g.travel({{ x: f.x(e, n), z: f.z(e, n), name: 'Test' }}, {{ e, n }}); }}", [E, N])
travelled(); f = state(); check('long trip', f['pivot'] is not None and abs(f['e'] - E) < 40 and abs(f['n'] - N) < 40 and f['agl'] > 120, f); snap('far')
check('same air as before', abs(f['home'] - c['home']) < 3, (c['home'], f['home']))
t = p.evaluate("(() => { const w = skybound.inspect.world.field, m = w.map.frame, s = m; return [m.east(w.target.x, w.target.z), m.north(w.target.x, w.target.z)] })()")
r = d.run(20)[-1]; check('flies on there', not r['td'] and 4 < r['v'] / 3.6 < 25, r)
p.evaluate('async () => { const g = skybound; g.data.saved = JSON.parse(JSON.stringify(g.inspect.session.save())); await g.resumeSaved(); g.closeDialog(); g.mode = "flying"; }')
g = state(); check('can be resumed there', abs(g['e'] - f['e']) < 400 and g['agl'] > 20, g)
p.evaluate(f"([e, n]) => {{ const g = skybound, f = g.inspect.world.field.map.frame; void g.travel({{ x: f.x(e, n), z: f.z(e, n), name: '' }}, {{ e, n }}); }}", [-12630, -11300]); travelled()
b = state(); check('and back again', abs(b['e'] + 12630) < 40 and b['agl'] > 120, b)
for craft, launch, near, site in (('threeaxis', 'runway', 'hills', ''), ('balloon', 'meadow', 'voss', None)):
    d.setup(craft=craft, launch=launch, near=near, seed=7, weather='custom', wind=3, **({'site': site} if site is not None else {})); d.run(1)
    if launch == 'meadow': d.set(burner=1); d.run(80); d.set(burner=0)
    else:
        for _ in range(3): d.act(True); d.run(2.2); d.act(False); d.run(.5)
        d.set(throttle=1); d.run(45 if launch == 'runway' else 5)
    if not p.evaluate(f'!!{S}.save() && !{S}.craft.grounded'): print('     ', craft, 'not free yet', d.run(0)[-1]); continue
    open_map()
    if out: p.screenshot(path=f'{out}/map_{near}.jpg', type='jpeg')
    p.mouse.click(300, 250); p.click('.place .secondary:not([hidden]):last-child'); travelled(); r = d.run(10)[-1]
    check(f'{craft} travels in {near}', not r['td'] and r['agl'] > 40, r)
# Points of interest: a layer that is remembered, and that can be tapped.
for near, site, craft, launch, many in (('egersund', 'vardberg', 'paraglider', 'hillFoot', 12), ('rjukan', None, 'paraglider', 'hillFoot', 5), ('fjord', '', 'paraglider', 'hillFoot', 2)):
    d.setup(near=near, craft=craft, launch=launch, seed=5, weather='custom', wind=3, **({'site': site} if site is not None else {})); d.act(True); d.run(14); open_map()
    layer = p.locator('.zoom .round').first
    if near == 'egersund':
        [p.locator('.zoom .round').nth(2).click() for _ in range(3)]; check('layer is off at first', layer.get_attribute('aria-pressed') == 'false'); layer.click()
    check(f'layer is on in {near}', layer.get_attribute('aria-pressed') == 'true'); time.sleep(1)
    if out: p.screenshot(path=f'{out}/poi_{near}.jpg', type='jpeg')
    found = set()
    for y in range(150, 600, 22):
        for x in range(20, 330, 22):
            p.mouse.click(x, y); t = p.inner_text('.place'); k = t.split('\n')
            if any(' · ' in q for q in k): found.add(k[0])
    check(f'can be tapped in {near}', len(found) >= many, sorted(found)[:9])
    if found and near == 'egersund':
        p.click('.place .primary'); check('and be a waypoint', bool(state()['way']), state()['way']); open_map(); p.click('.place .secondary:not([hidden]):last-child'); travelled(); d.run(2); r = state(); check('and a place to go', r['agl'] > 60, r)
    else: p.click('.map header .round')
errors = [e for e in d.errors if 'GL Driver Message' not in e]
print('page errors:', [e[-600:] for e in errors[:2]]); d.close(); raise SystemExit(1 if failed or errors else 0)
