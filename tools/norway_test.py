"""The coarse map of Norway: looks at all of it, travels to a place with no map of its own and on to one that has, and flies across the borders between maps."""
import sys, time
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(390, 780); p = d.page
WHERE = "(() => { const i = skybound.inspect, m = i.world.field.map, b = i.session.craft.body, f = m.frame, s = m.module.survey, h = b.velocity; return { near: i.session.setup.near, pack: m.module.pack, e: f.east(b.position.x, b.position.z) + s.e, n: f.north(b.position.x, b.position.z) + s.n, y: b.position.y, agl: i.session.agl, speed: h.length(), course: Math.atan2(f.east(h.x, h.z) - f.east(0, 0), f.north(h.x, h.z) - f.north(0, 0)), mode: i.mode, true: s.north } })()"
where = lambda: p.evaluate(WHERE)
def ready(): p.wait_for_function("skybound.inspect.mode === 'flying' && !skybound.inspect.building", timeout=90000)
PACK = "skybound.inspect.world.field.map.module.pack"
def hop(near, e, n, agl):
    """Begins near the border between two maps, and lets the game notice."""
    d.setup(near=near, site='', craft='trike', launch='runway', seed=5, aloft={'agl': agl, 'at': {'e': e, 'n': n, 'name': ''}}); p.evaluate("skybound.manual = false; skybound.fly()"); ready()
    old, a = p.evaluate(PACK), where(); p.evaluate('skybound.nextLook = 0'); p.wait_for_function(f"skybound.inspect.mode === 'flying' && !skybound.inspect.building && {PACK} !== '{old}'", timeout=90000); b = where()
    check('altitude, place and course stay', abs(a['y'] - b['y']) < 60 and abs(a['e'] - b['e']) < 400 and abs(a['n'] - b['n']) < 400 and abs((a['course'] - b['course'] + 3.14159) % 6.28318 - 3.14159) < .25, (a, b)); return b
def go(e, n, name=''):
    p.evaluate("([e, n, name]) => { const i = skybound.inspect, m = i.world.field.map, f = m.frame, s = m.module.survey, u = e - s.e, v = n - s.n; void skybound.travel({ x: f.x(u, v), z: f.z(u, v), name }, { e: u, n: v }) }", [e, n, name]); time.sleep(.3); ready(); return where()

d.setup(near='egersund', site='vardberg', craft='trike', launch='runway', seed=5, aloft={'agl': 400, 'at': None}); p.evaluate("skybound.manual = false; skybound.fly()"); ready()
# Drawing in software takes a second a frame, and loading would wait for each.
p.evaluate("(() => { const r = skybound.inspect.renderer; r.render = () => undefined; })()")
p.evaluate('skybound.openMap()'); p.wait_for_selector('.map .chart'); time.sleep(3)
out = p.locator('.map .round[aria-label="Zoom ut"]')
for _ in range(14): out.click(); time.sleep(.05)
time.sleep(4); check('the map keeps up', p.evaluate("new Promise((r) => { let n = 0; const t = performance.now(), f = () => { if (++n < 30) requestAnimationFrame(f); else r((performance.now() - t) / 30); }; requestAnimationFrame(f); })") < 60); p.screenshot(path='/tmp/no-all.png')
inn = p.locator('.map .round[aria-label="Zoom inn"]')
p.locator('.map .round[aria-label="Vis hvor jeg er"]').click()
for _ in range(6): inn.click(); time.sleep(.05)
time.sleep(5); p.screenshot(path='/tmp/no-south.png')
for _ in range(3): inn.click(); time.sleep(.05)
p.mouse.move(200, 500); p.mouse.down(); p.mouse.move(330, 610, steps=6); p.mouse.up(); time.sleep(5); p.screenshot(path='/tmp/no-near.png')
p.locator('.map header .round').click(); ready()
a = where(); b = go(-32000, 6732800, 'Bergen'); check('to country without a map of its own', b['near'] == 'norge' and abs(b['e'] + 32000) < 300 and abs(b['n'] - 6732800) < 300 and b['agl'] > 200, b)
check('course and speed are kept', abs((a['course'] - b['course'] + 3.14159) % 6.28318 - 3.14159) < .2 and abs(a['speed'] - b['speed']) < 4, (a['course'], b['course']))
c = go(29500, 6752500, 'Voss'); check('and on to one that has', c['near'] == 'voss', c)
# Over the edge of a detailed map, and into one.
s = p.evaluate("(() => { const s = skybound.inspect.world.field.map.module.survey; return [s.e, s.n, s.side] })()")
e = hop('voss', 0, s[2] / 2 + 1500, 900); check('flies on where the detailed map ends', e['near'] == 'norge')
f = hop('norge', s[0] + 1000, s[1] + s[2] / 2 - 3200, 900); check('and into the next that begins', f['near'] == 'voss')
go(478000, 7580000, 'Svolvær'); h = go(478000 + 20500, 7580000); check('grown country goes on and on', h['near'] == 'norge' and h['pack'] == 'norge@499200_7580160', h['pack'])
saved = p.evaluate("(() => { const s = skybound.inspect.session.save(); return [s.setup.near, s.pivot] })()"); check('is saved with its place', saved[0] == 'norge' and saved[1] and abs(saved[1]['e'] - h['e']) < 2000, saved)
print('page errors:', d.errors[:5]); d.close(); sys.exit(bool(FAILED or d.errors))
