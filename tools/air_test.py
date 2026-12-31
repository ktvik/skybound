"""Starts every craft in the middle of the air, over a point chosen on the map too, and changes time, wind and weather while paused."""
import sys, time
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(390, 780); p = d.page; d.init_tele(); S = 'skybound.inspect.session'; W = 'skybound.inspect.world'
AGL = dict(balloon=300, gyrocopter=300, hangglider=600, parachute=2000, paraglider=600, sailplane=800, threeaxis=400, trike=300, wingsuit=2000)
CRAFT = dict(balloon='meadow', gyrocopter='runway', hangglider='hillFoot', parachute='planeDrop', paraglider='hillFoot', sailplane='aerotow', threeaxis='runway', trike='runway', wingsuit='cliff')
for near in ('egersund', 'fjord'):
    for craft, launch in CRAFT.items():
        d.setup(near=near, site='', craft=craft, launch=launch, seed=5, wind=3, windFrom=-1, aloft={'agl': AGL[craft], 'at': None})
        a = d.run(.1)[-1]; r = d.run(20)[-1]; fall = craft in ('parachute', 'wingsuit')
        check(f'{craft} starts in the air, {near}', abs(a['agl'] - AGL[craft]) < 160 and not r['gr'] and not r['td'] and (fall or r['agl'] > 40 and abs(r['bk']) < 25), (a['agl'], r['agl'], r['v'], r['ph'], r['bk']))
        if near == 'egersund' and craft in ('paraglider', 'threeaxis', 'balloon'): d.shot(f'/tmp/aloft-{craft}.jpg')
at = {'e': -11600, 'n': -9500, 'name': 'Eie'}
d.setup(near='egersund', site='', craft='paraglider', launch='hillFoot', seed=5, aloft={'agl': 700, 'at': at})
q = p.evaluate(f"(() => {{ const b = {S}.craft.body.position, f = {W}.field.map.frame; return [f.east(b.x, b.z), f.north(b.x, b.z), {S}.save() !== null] }})()"); check('over the point on the map', abs(q[0] - at['e']) < 20 and abs(q[1] - at['n']) < 20 and q[2], q)
# From the menu, by hand.
p.evaluate("skybound.manual = false; void skybound.toMenu()"); p.wait_for_selector('.menu'); time.sleep(1)
p.get_by_role('radio', name='I lufta').click(); time.sleep(1); d.wait()
p.locator('.menu .plain').first.scroll_into_view_if_needed(); p.screenshot(path='/tmp/air-menu.png')
p.locator('.menu .plain').first.click(); p.wait_for_selector('.map .chart'); time.sleep(3); p.mouse.click(120, 420); time.sleep(.5); p.screenshot(path='/tmp/air-map.png')
p.locator('.map .place .primary').click(); time.sleep(1); d.wait(); chosen = p.evaluate('skybound.data.setup.aloft'); check('chosen on the map', bool(chosen['at']), chosen)
p.locator('.start .primary').click(); p.wait_for_function("skybound.inspect.mode === 'flying'", timeout=60000); time.sleep(1)
q = p.evaluate(f"(() => {{ const b = {S}.craft.body.position, f = {W}.field.map.frame; return [f.east(b.x, b.z), f.north(b.x, b.z), {S}.agl] }})()"); check('and flown from there', abs(q[0] - chosen['at']['e']) < 80 and abs(q[1] - chosen['at']['n']) < 80 and q[2] > 200, q)
# Paused: time, wind, weather.
now = lambda: p.evaluate(f"(() => {{ const w = {W}, f = w.forecast, b = {S}.craft.body.position; return {{ hour: f.hour, kind: f.kind, wind: f.air.wind, rain: f.air.rain, sun: w.sky.sun.y, day: f.day, x: b.x, z: b.z, y: b.y, to: [w.weather.heading.x, w.weather.heading.z], head: w.field.map.frame.site.heading, clock: f.time }} }})()")
def pause(): p.locator('.hud .round[aria-label=Pause], .round[aria-label=Pause]').first.click(); p.wait_for_selector('.dialog')
def put(id, v): p.evaluate("([id, v]) => { const e = document.getElementById('f-' + id); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }", [id, str(v)]); time.sleep(.3)
pause(); p.get_by_role('button', name='Tid og vær').click(); p.wait_for_selector('.dialog #f-hour'); a = now(); p.screenshot(path='/tmp/air-pause.png')
put('hour', 21.5); put('wind', 8); put('windFrom', 270); b = now()
check('time of day', abs(b['hour'] - 21.5) < .02 and abs(b['clock'] - 77400) < 60, b); check('wind', abs(b['wind'] - 8) < .1)
import math
h = math.radians(270 + 180 - b['head']); check('wind from the west', abs(b['to'][0] - math.sin(h)) < .02 and abs(b['to'][1] + math.cos(h)) < .02)
check('the flight stays where it was', math.dist([a[k] for k in 'xyz'], [b[k] for k in 'xyz']) < .5)
kinds = p.eval_on_selector('#f-weather', 'e => [...e.options].map((o) => o.value)'); put('weather', next(k for k in kinds if k not in ('random', 'custom', 'cumulus'))); check('another kind of weather', now()['kind'] not in ('custom',), now()['kind']); p.screenshot(path='/tmp/air-pause2.png')
put('month', 1); put('hour', 12); p.locator('.dialog .stack .primary').click(); p.wait_for_function("skybound.inspect.mode === 'paused' && !skybound.inspect.building", timeout=90000); time.sleep(.5); c = now()
check('season changes under the same flight', c['day'] < 32 and math.dist([a[k] for k in 'xyz'], [c[k] for k in 'xyz']) < 2, c)
p.locator('.dialog .primary').first.click(); time.sleep(2); check('and flies on', p.evaluate("skybound.inspect.mode") == 'flying'); p.screenshot(path='/tmp/air-winter.png')
print('page errors:', d.errors[:5]); d.close(); sys.exit(bool(FAILED or d.errors))
